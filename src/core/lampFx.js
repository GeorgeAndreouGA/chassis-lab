import * as THREE from 'three';
import { SPOTS } from './spill.js';

/**
 * Head and tail lamps that read in the dark (the lamp textures themselves already glow,
 * see car/model.js createLamps). Three cheap layers, none of them a real light:
 *
 *  1. Room light: the four spill spots of core/spill.js, which the garage's walls, floor
 *     and furniture (and the rain) pick up. Pools on the floor, light on the walnut slats,
 *     a red wash behind the car under braking. It follows the body (pitch, roll) and the
 *     turntable.
 *  2. Glare: one additive sprite per lamp with a hot core and a thin horizontal streak,
 *     facing the camera, only visible from the front of a head lamp (rear of a tail lamp).
 *     It stands in for bloom on every tier; the ultra tier's real bloom comes on top.
 *  3. Beam shells: two open pyramids from the head lamps whose fragments evaluate the same
 *     beam pattern, faded where the surface is seen edge-on. Haze and rain make them show.
 *
 * Lamp positions come from the model's lamp materials (car/model.js `lampPoints`), so every
 * car is handled with no per-car entry. Without them a sensible default sits on the nose.
 */

// pitch: how far each beam is aimed below the car's horizontal, in radians
const LOW = { a: [0.1, 0.55, -0.42, -0.07], b: 0.045, k: 0.042, gain: 1.4, pitch: 0.05 };
const HIGH = { a: [0.12, 0.5, -0.3, -0.02], b: 0.15, k: 0.016, gain: 2.0, pitch: 0.012 };
const TAIL = { a: [0.5, 1.7, -1.3, -0.35], b: 0.4, k: 0.35, gain: 0.32, pitch: 0.12 };
const HEAD_COLOUR = new THREE.Color(0.97, 0.98, 1.0);
const TAIL_COLOUR = new THREE.Color(1.0, 0.035, 0.02);
const DEFAULT_POINTS = {
  head: [{ x: 2.0, y: 0.68, z: -0.62 }, { x: 2.0, y: 0.68, z: 0.62 }],
  tail: [{ x: -2.1, y: 0.82, z: -0.6 }, { x: -2.1, y: 0.82, z: 0.6 }],
};

export function createLampFx({ scene, camera, state, car, spill, device, invalidate }) {
  const group = new THREE.Group();
  group.name = 'lampFx';
  group.visible = false;
  scene.add(group);
  const U = spill.uniforms;
  const lowEnd = !!device?.touch; // phones: heads only, shorter beams
  let pts = DEFAULT_POINTS;
  let level = { head: 0, tail: 0, high: 0, brake: 0 };
  let shown = false;
  let ready = false; // the car model is in (nothing to light on the landing page)
  const mood = { spill: 1, glare: 1, haze: 0.06 }; // set by core/atmosphere.js
  const hide = { mode: false };
  let suspended = false; // AR: the glare and beams are drawn for the garage, not for the room the camera sees

  // ---------- glare sprites ----------
  const glareTex = paintGlare();
  const sprites = [];
  for (let i = 0; i < SPOTS; i++) {
    const m = new THREE.SpriteMaterial({
      map: glareTex, color: i < 2 ? HEAD_COLOUR : TAIL_COLOUR, blending: THREE.AdditiveBlending,
      transparent: true, depthWrite: false, depthTest: false, opacity: 0, // facing fade below stands in for occlusion
    });
    const s = new THREE.Sprite(m);
    s.name = 'lampGlare';
    s.raycast = () => {};
    s.renderOrder = 5;
    s.visible = false;
    group.add(s);
    sprites.push(s);
  }

  // ---------- beam volumes ----------
  // Each head lamp's beam is a pyramid proxy (back faces only); every pixel it covers clips the
  // view ray against the beam's bounding planes, the floor and the room, then adds up the beam
  // pattern (core/spill.js) at a few jittered steps: a soft, lit haze with no hard edges. The
  // car body does not occlude it (no depth test), so rays that start behind the lamp and cross
  // the nose are skipped by hand, which keeps the beams from glowing through the car.
  const L = lowEnd ? 8 : 11;
  const LAT = 0.6;
  const TOP = 0.16;
  const BOT = 0.45;
  const shellGeo = pyramid(L, LAT, -BOT, TOP);
  const cones = [];
  const steps = device?.lowMemory || lowEnd ? 6 : 10;
  for (let i = 0; i < 2; i++) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...U, uLamp: { value: i }, uAmount: { value: 0 }, uAxis: { value: 0 } },
      transparent: true, depthWrite: false, depthTest: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        varying vec3 vWP;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWP = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: /* glsl */ `
        #define SPOTS ${SPOTS}
        #define STEPS ${steps}
        ${spill.glsl.split('\n').slice(1).join('\n')}
        uniform int uLamp;
        uniform float uAmount, uAxis;
        varying vec3 vWP;
        // clip the ray interval [t0, t1] by c0 + c1 t <= 0
        bool clipRay(float c0, float c1, inout float t0, inout float t1) {
          if (abs(c1) < 1e-6) return c0 <= 0.0;
          float t = -c0 / c1;
          if (c1 > 0.0) t1 = min(t1, t); else t0 = max(t0, t);
          return t0 < t1;
        }
        void main() {
          vec3 C = cameraPosition;
          vec3 D = normalize(vWP - C);
          vec3 P0 = uSpotPos[uLamp].xyz;
          vec3 f = uSpotDir[uLamp].xyz;
          vec3 r = normalize(cross(f, uCarUp));
          vec3 u = cross(r, f);
          vec3 O = C - P0;
          vec3 o = vec3(dot(O, f), dot(O, u), dot(O, r));
          vec3 d = vec3(dot(D, f), dot(D, u), dot(D, r));
          // a ray coming from behind the lamp that crosses the nose is inside the car: no beam
          if (o.x < 0.0 && d.x > 0.0) {
            vec3 p = o + d * (-o.x / d.x);
            if (abs(p.z - uAxis) < 1.0 && p.y < 0.2) discard;
          }
          float t0 = 0.0;
          float t1 = 60.0;
          bool ok = clipRay(0.3 - o.x, -d.x, t0, t1)
            && clipRay(o.x - ${L.toFixed(1)}, d.x, t0, t1)
            && clipRay(o.z - ${LAT} * o.x, d.z - ${LAT} * d.x, t0, t1)
            && clipRay(-o.z - ${LAT} * o.x, -d.z - ${LAT} * d.x, t0, t1)
            && clipRay(o.y - ${TOP} * o.x, d.y - ${TOP} * d.x, t0, t1)
            && clipRay(-o.y - ${BOT} * o.x, -d.y - ${BOT} * d.x, t0, t1)
            && clipRay(-C.y + 0.01, -D.y, t0, t1)          // the floor
            && clipRay(C.y - 5.3, D.y, t0, t1)              // the ceiling
            && clipRay(C.x - 12.9, D.x, t0, t1) && clipRay(-C.x - 12.9, -D.x, t0, t1)
            && clipRay(C.z - 9.9, D.z, t0, t1) && clipRay(-C.z - 9.9, -D.z, t0, t1);
          if (!ok) discard;
          float dt = (t1 - t0) / float(STEPS);
          float j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
          float sum = 0.0;
          for (int k = 0; k < STEPS; k++) {
            vec3 p = C + D * (t0 + (float(k) + j) * dt);
            float x = dot(p - P0, f);
            sum += spotProfile(uLamp, p) * smoothstep(0.3, 2.2, x) * (1.0 - smoothstep(${(L*0.5).toFixed(1)}, ${L.toFixed(1)}, x));
          }
          sum *= dt;
          // light scatters forwards: strongest when you look into the lamp
          float phase = 0.3 + 0.7 * pow(max(0.0, dot(D, -f)), 3.0);
          // soft saturation: looking straight into a beam from close by must glow, not white out
          vec3 c = uSpotCol[uLamp].rgb;
          c /= max(max(c.r, c.g), max(c.b, 1e-3));
          gl_FragColor = vec4(c * (0.4 * (1.0 - exp(-sum * phase * uAmount * 4.0))), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const m = new THREE.Mesh(shellGeo, mat);
    m.name = 'lampBeam';
    m.matrixAutoUpdate = false;
    m.frustumCulled = false;
    m.raycast = () => {};
    m.renderOrder = 4;
    m.visible = false;
    group.add(m);
    cones.push(m);
  }

  // ---------- per frame ----------
  const body = car.anchors.body;
  const f = new THREE.Vector3();
  const up = new THREE.Vector3();
  const r = new THREE.Vector3();
  const pos = new THREE.Vector3();
  const toCam = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const _rot = new THREE.Matrix4();
  const camPos = new THREE.Vector3();

  const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

  function setSpot(i, p, dir, colour, gain, shape) {
    U.uSpotPos.value[i].set(p.x, p.y, p.z, 0);
    U.uSpotDir.value[i].set(dir.x, dir.y, dir.z, 0);
    U.uSpotCol.value[i].set(colour.r * gain, colour.g * gain, colour.b * gain, shape.k);
    U.uSpotA.value[i].set(...shape.a);
    U.uSpotB.value[i].set(shape.b, 0, 0, 0);
  }

  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

  /** @returns true while something changes on screen by itself (lamps fading) */
  function update(dt) {
    const head = state.get('headlights');
    const drl = state.get('drl');
    const high = head && state.get('highBeam');
    const braking = state.get('brakeLights') || car.vehicle?.braking;
    const want = {
      head: head ? 1 : drl ? 0.07 : 0,
      tail: head ? 0.4 : drl ? 0.16 : 0,
      high: high ? 1 : 0,
      brake: braking ? 1 : 0,
    };
    let moving = false;
    for (const k of Object.keys(level)) {
      const t = want[k];
      if (Math.abs(level[k] - t) < 0.003) {
        level[k] = t;
        continue;
      }
      level[k] = damp(level[k], t, k === 'high' ? 14 : 9, dt);
      moving = true;
    }
    const tailLevel = Math.max(level.tail, level.brake * 1.0);
    const any = level.head > 0.003 || tailLevel > 0.003;
    // not on the landing page (no car), and not while the car is taken apart: the lamps are no
    // longer where the model's lamp materials were found
    const off = hide.mode || !ready || state.get('explode') > 0.05;
    U.uSpillOn.value = any && !off ? mood.spill : 0;
    const wantShow = any && !off;
    if (wantShow !== shown) {
      shown = wantShow;
      group.visible = shown && !suspended;
      invalidate();
    }
    if (!shown) return moving;

    // body frame (pitch / roll follow the suspension; yaw and hoist follow the turntable)
    body.updateWorldMatrix(true, false);
    const m = body.matrixWorld;
    f.setFromMatrixColumn(m, 0).normalize();
    up.setFromMatrixColumn(m, 1).normalize();
    U.uCarUp.value.copy(up);
    const hb = level.high;
    const headShape = {
      a: mix(LOW.a, HIGH.a, hb),
      b: LOW.b + (HIGH.b - LOW.b) * hb,
      k: LOW.k + (HIGH.k - LOW.k) * hb,
    };
    const headPitch = LOW.pitch + (HIGH.pitch - LOW.pitch) * hb;
    const headGain = (LOW.gain + (HIGH.gain - LOW.gain) * hb) * level.head * (lowEnd ? 0.9 : 1);
    const dirHead = f.clone().multiplyScalar(Math.cos(headPitch)).addScaledVector(up, -Math.sin(headPitch));
    const dirTail = f.clone().multiplyScalar(-Math.cos(TAIL.pitch)).addScaledVector(up, -Math.sin(TAIL.pitch));

    camera.getWorldPosition(camPos);
    for (let i = 0; i < SPOTS; i++) {
      const isHead = i < 2;
      const p = (isHead ? pts.head : pts.tail)[i % 2] ?? (isHead ? pts.head : pts.tail)[0];
      pos.set(p.x, p.y, p.z).applyMatrix4(m);
      const dir = isHead ? dirHead : dirTail;
      const lvl = isHead ? level.head : tailLevel;
      // a lamp that is off contributes nothing; phones drop the tail lamps' room light
      if (isHead) setSpot(i, pos, dir, HEAD_COLOUR, headGain * (lvl > 0 ? 1 : 0), headShape);
      else setSpot(i, pos, dir, TAIL_COLOUR, lowEnd ? 0 : TAIL.gain * lvl * (0.5 + 0.9 * level.brake), TAIL);

      // glare sprite: only seen from in front of a head lamp (behind a tail lamp), so the body
      // never has to hide it (no depth test: a depth-tested quad is sliced by the bodywork)
      const s = sprites[i];
      const forward = isHead ? f : f.clone().negate();
      const d = toCam.copy(camPos).sub(pos);
      const dist = Math.max(0.5, d.length());
      d.divideScalar(dist);
      const facing = THREE.MathUtils.smoothstep(forward.dot(d), 0.12, 0.75);
      const base = isHead ? level.head * (0.55 + 0.7 * hb) : tailLevel * (0.4 + 1.4 * level.brake);
      const o = base * facing * mood.glare * (isHead ? 1 : 0.8);
      s.visible = o > 0.004;
      if (s.visible) {
        s.material.opacity = Math.min(1, o);
        s.position.copy(pos).addScaledVector(d, 0.05);
        const size = (isHead ? 0.2 : 0.15) * Math.pow(THREE.MathUtils.clamp(dist, 1.2, 14), 0.55) * (0.6 + 0.4 * Math.min(1, base));
        s.scale.set(size * 1.6, size, 1);
      }
    }

    // beam shells (head lamps only)
    for (let i = 0; i < 2; i++) {
      const c = cones[i];
      const amount = level.head * mood.haze * (0.45 + 0.9 * hb);
      c.visible = amount > 0.004;
      if (!c.visible) continue;
      c.material.uniforms.uAmount.value = amount;
      c.material.uniforms.uAxis.value = -(pts.head[i % 2] ?? pts.head[0]).z; // the car's centre line, in lamp-local z
      const dir = U.uSpotDir.value[i];
      f.set(dir.x, dir.y, dir.z);
      r.crossVectors(f, up).normalize();
      const u = new THREE.Vector3().crossVectors(r, f);
      basis.makeBasis(f, u, r);
      basis.setPosition(U.uSpotPos.value[i].x, U.uSpotPos.value[i].y, U.uSpotPos.value[i].z);
      c.matrix.copy(basis);
      c.matrixWorldNeedsUpdate = true;
    }
    return moving;
  }

  return {
    group,
    mood,
    update,
    /** wanted lamp spill / glare / haze for the current time of day and weather */
    setMood(m) {
      Object.assign(mood, m);
    },
    /** hide everything in the clay and blueprint views (they override every material) */
    setSuppressed(v) {
      hide.mode = v;
    },
    /** AR puts the car in a real room and stops the frame loop that places the glare: hide it meanwhile */
    setSuspended(v) {
      suspended = v;
      group.visible = shown && !v;
    },
    /** once the car model is in, place the lamps from its real lamp positions */
    refresh() {
      ready = true;
      const p = car.model?.lampPoints;
      if (p) pts = { head: p.head, tail: p.tail?.length ? p.tail : DEFAULT_POINTS.tail };
      invalidate();
    },
    get active() {
      return shown;
    },
  };
}

/** Open pyramid from the origin along +X: half-width `lat` × L and heights ver0..ver1 × L at x = L. */
function pyramid(L, lat, ver0, ver1) {
  const o = [0, 0, 0];
  const c = [
    [L, ver0 * L, -lat * L],
    [L, ver0 * L, lat * L],
    [L, ver1 * L, lat * L],
    [L, ver1 * L, -lat * L],
  ];
  const pos = [];
  for (let i = 0; i < 4; i++) pos.push(...o, ...c[i], ...c[(i + 1) % 4]);
  pos.push(...c[0], ...c[2], ...c[1], ...c[0], ...c[3], ...c[2]); // base cap
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

/** Hot core, a soft halo and a thin horizontal streak: a headlamp seen through a lens. */
function paintGlare() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, S, S);
  g.globalCompositeOperation = 'lighter';
  const radial = (r, stops) => {
    const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, r);
    for (const [t, a] of stops) gr.addColorStop(t, `rgba(255,255,255,${a})`);
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
  };
  radial(S * 0.5, [[0, 0.55], [0.18, 0.28], [0.5, 0.07], [1, 0]]); // halo
  radial(S * 0.09, [[0, 1], [0.5, 0.75], [1, 0]]); // core
  // streak
  const sg = g.createLinearGradient(0, 0, S, 0);
  sg.addColorStop(0, 'rgba(255,255,255,0)');
  sg.addColorStop(0.5, 'rgba(255,255,255,0.55)');
  sg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = sg;
  g.save();
  g.translate(0, S / 2);
  g.scale(1, 0.035);
  g.beginPath();
  g.arc(S / 2, 0, S / 2, 0, Math.PI * 2);
  g.fill();
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
