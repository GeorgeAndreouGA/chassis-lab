import * as THREE from 'three';
import { DIM } from './dimensions.js';
import { clamp, damp, lerp } from '../core/math.js';

/**
 * LIGHTS — owner: "lights & animations" thread.
 *
 * Every lamp is a thin "decal" mesh projected onto the painted body with rays, so
 * the lamps hug whatever shape the body thread gives the car. Nothing here is a
 * real-time light: lamps are emissive materials (values > 1 bloom on ultra) and the
 * light they throw is faked with additive floor decals. Cost: ~30 draw calls, no
 * extra shader programs beyond one small variant for the sweeping indicators.
 *
 *   headlamp (per side)  black housing, 2 projector lenses, DRL light guide,
 *                        sequential amber indicator, clear outer lens
 *   tail lamp            full-width light bar, brake blocks, sequential indicators
 *   third brake light    on the trunk lid trailing edge (moves with the trunk)
 *   side repeaters       amber, on the front fenders
 *   floor effects        low/high beam light pool (asymmetric ECE pattern), red tail
 *                        glow, puddle lights under the mirrors when a door opens
 *
 * State: headlights, highBeam, drl, brakeLights, hazards, indicator, sequentialIndicators,
 * ambientLight, ambientColor. The animations module publishes `ctx.vehicle`
 * (speed, deceleration, steering) which drives automatic brake lights and
 * self-cancelling indicators.
 */

const BLINK_HZ = 1.5; // 90 flashes per minute (UN ECE R48 allows 60–120)
const SWEEP_TIME = 0.42; // fraction of the "on" phase a sequential indicator takes to fill
const I = { low: 2.4, high: 3.6, drl: 1.8, tail: 0.8, tailDim: 0.06, brake: 1.7, amber: 2.0 };

export function createLights(ctx) {
  const { anchors, materials: M, state, parts, ui } = ctx;
  const detail = ctx.quality?.settings?.detail ?? 1;
  const res = (n) => Math.max(4, Math.round(n * detail));
  anchors.root.updateMatrixWorld(true);
  const surf = createSurface(anchors, M);

  const sweepL = { value: 1 };
  const sweepR = { value: 1 };
  addSweep(M.lampAmberL, sweepL);
  addSweep(M.lampAmberR, sweepR);

  // ---------------- headlamps ----------------
  const projGeo = new THREE.CircleGeometry(0.024, 24);
  const ringGeo = new THREE.TorusGeometry(0.027, 0.0045, 8, 28);
  const headlamps = [];
  for (const side of [1, -1]) {
    const g = new THREE.Group();
    g.name = side > 0 ? 'headlampR' : 'headlampL';
    const C = new THREE.Vector3(1.55, 0, 0);
    const deg = THREE.MathUtils.degToRad;
    const shape = (s, t) => {
      const th = deg(lerp(14, 50, s));
      const yb = 0.565 + 0.05 * s * s;
      const yt = 0.636 + 0.016 * s;
      return radial(C, th, lerp(yb, yt, t), side, 1);
    };
    const sub = (s0, s1, t0, t1) => (s, t) => shape(lerp(s0, s1, s), lerp(t0, t1, t));
    g.add(
      surf.patch(shape, res(18), 6, 0.002, M.blackGloss, 'housing'),
      surf.patch(sub(0.02, 0.98, 0.8, 0.93), res(24), 2, 0.0045, M.lampDrl, 'drl'),
      surf.patch(sub(0.42, 0.98, 0.07, 0.24), res(14), 2, 0.0045, side > 0 ? M.lampAmberR : M.lampAmberL, 'indicator'),
      surf.patch(shape, res(18), 6, 0.009, M.lampLens, 'lens'),
    );
    for (const s of [0.16, 0.36]) {
      const hit = surf.cast(...shape(s, 0.5));
      if (!hit) continue;
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), hit.normal);
      const lamp = new THREE.Mesh(projGeo, M.lampWhite);
      lamp.position.copy(hit.point).addScaledVector(hit.normal, 0.004);
      lamp.quaternion.copy(q);
      const ring = new THREE.Mesh(ringGeo, M.chrome);
      ring.position.copy(hit.point).addScaledVector(hit.normal, 0.004);
      ring.quaternion.copy(q);
      g.add(lamp, ring);
    }
    anchors.body.add(g);
    parts.register(g, { id: 'headlamp', explode: [0.7, 1.9, side * 0.45], delay: 0.2 });
    headlamps.push(g);
  }

  // ---------------- tail lamp (full-width bar) ----------------
  const tail = new THREE.Group();
  tail.name = 'tailLamp';
  {
    const C = new THREE.Vector3(-1.75, 0, 0);
    const PHI = THREE.MathUtils.degToRad(64);
    // s: 0 = far left .. 1 = far right
    const shape = (s, t) => {
      const phi = lerp(-PHI, PHI, s);
      const edge = Math.abs(s - 0.5) * 2; // 0 centre .. 1 corner
      const yb = 0.735 - 0.01 * edge ** 4;
      const yt = 0.785 + 0.006 * edge;
      return radialRear(C, phi, lerp(yb, yt, t));
    };
    const sub = (s0, s1, t0, t1) => (s, t) => shape(lerp(s0, s1, s), lerp(t0, t1, t));
    const subR = (s0, s1, t0, t1) => (s, t) => shape(lerp(s1, s0, s), lerp(t0, t1, t)); // u runs centre → out
    tail.add(
      surf.patch(shape, res(60), 4, 0.002, M.blackGloss, 'tail-housing'),
      surf.patch(sub(0.12, 0.88, 0.42, 0.62), res(50), 2, 0.0042, M.lampRed, 'tail-bar'),
      surf.patch(sub(0.08, 0.2, 0.18, 0.86), res(10), 3, 0.0045, M.lampBrake, 'brake'),
      surf.patch(sub(0.8, 0.92, 0.18, 0.86), res(10), 3, 0.0045, M.lampBrake, 'brake'),
      surf.patch(subR(0.0, 0.075, 0.2, 0.84), res(10), 2, 0.0045, M.lampAmberL, 'indicator'),
      surf.patch(sub(0.925, 1.0, 0.2, 0.84), res(10), 2, 0.0045, M.lampAmberR, 'indicator'),
    );
  }
  anchors.body.add(tail);
  parts.register(tail, { id: 'tail-lamp', explode: [-0.8, 1.9, 0], delay: 0.2 });

  // third brake light on the trunk lid trailing edge
  {
    const lidX = DIM.trunkX[0] + 0.05;
    const chmsl = surf.patch(
      (s, t) => [new THREE.Vector3(lerp(lidX - 0.012, lidX + 0.012, t), 3, lerp(-0.26, 0.26, s)), new THREE.Vector3(0, -1, 0)],
      12, 2, 0.003, M.lampBrake, 'third-brake-light',
    );
    if (chmsl) {
      chmsl.geometry.translate(...anchors.trunk.position.clone().negate().toArray());
      anchors.trunk.add(chmsl);
    }
  }

  // side repeaters on the front fenders
  const repeaters = new THREE.Group();
  repeaters.name = 'sideRepeaters';
  for (const side of [1, -1]) {
    const x0 = DIM.doorX[1] + 0.12;
    const m = surf.patch(
      (s, t) => {
        const y = 0.705 + (t - 0.5) * 0.022 * Math.sin(Math.PI * s) * 1.4;
        return [new THREE.Vector3(x0 + s * 0.075, y, side * 3), new THREE.Vector3(0, 0, -side)];
      },
      8, 3, 0.003, side > 0 ? M.lampAmberR : M.lampAmberL, 'side-repeater',
    );
    if (m) repeaters.add(m);
  }
  anchors.body.add(repeaters);
  parts.register(repeaters, { id: 'indicator', explode: [0, 1.9, 0], delay: 0.2 });

  // ---------------- floor effects (fake light) ----------------
  const floorFx = new THREE.Group();
  floorFx.name = 'lightFloorFx';
  anchors.root.add(floorFx);
  const decal = (tex, w, h, color, order = 2) => {
    const mat = new THREE.MeshBasicMaterial({
      map: tex, color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.rotation.x = -Math.PI / 2;
    m.renderOrder = order;
    m.visible = false;
    m.raycast = () => {};
    floorFx.add(m);
    return m;
  };
  const lowPool = decal(beamTexture(false), 9, 6, '#fff3e0');
  lowPool.position.set(DIM.halfLength + 4.5 - 0.15, 0.004, 0);
  const highPool = decal(beamTexture(true), 14, 7, '#eef4ff');
  highPool.position.set(DIM.halfLength + 7 - 0.15, 0.0042, 0);
  const tailGlow = decal(glowTexture(), 1.4, 2.2, '#ff1a1a');
  tailGlow.position.set(-DIM.halfLength - 0.35, 0.0044, 0);
  const puddleTex = puddleTexture();
  const puddles = [1, -1].map((side) => {
    const m = decal(puddleTex, 0.9, 0.9, '#dfe9ff', 3);
    m.userData.side = side;
    // mirror position in door-pivot space (doors are closed while the car is built)
    const door = side > 0 ? anchors.doorR : anchors.doorL;
    m.userData.mirrorLocal = new THREE.Vector3(DIM.dashX, 0, side * (DIM.halfWidth + 0.12)).sub(door.position);
    return m;
  });
  // cabin ambient strips (geometry belongs to the interior; the colour is driven here)
  const syncAmbient = () => M.ambientStrip.color.set(state.get('ambientColor')).multiplyScalar(state.get('ambientLight') ? 1 : 0.05);
  state.on('ambientColor', syncAmbient);
  state.on('ambientLight', syncAmbient, true);

  // Car.js turns on shadows for every mesh after the modules are built; decals must not cast any
  queueMicrotask(() => floorFx.traverse((o) => (o.castShadow = o.receiveShadow = false)));
  const fxOn = { mode: true };
  state.on('renderMode', (mode) => (fxOn.mode = mode === 'realistic' || mode === 'xray'), true);

  // ---------------- UI (added after main.js has built its own sections) ----------------
  queueMicrotask(() => {
    ui.section('Lights', 'Signals')
      .segmented('indicator', [['left', '◀ Left'], ['off', 'Off'], ['right', 'Right ▶']], 'Indicator')
      .toggle('sequentialIndicators', 'Sequential (sweeping) indicators')
      .toggle('highBeam', 'High beam')
      .note('Indicators cancel themselves once the steering returns to centre, like a real column switch. Brake lights also come on by themselves when the car slows down.');
  });
  const onKey = (e) => {
    if (e.target instanceof HTMLInputElement || e.repeat) return;
    if (e.key === ',') state.set('indicator', state.get('indicator') === 'left' ? 'off' : 'left');
    if (e.key === '.') state.set('indicator', state.get('indicator') === 'right' ? 'off' : 'right');
    if (e.key === 'b') state.set('brakeLights', e.type === 'keydown');
  };
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', (e) => e.key === 'b' && onKey(e));

  // ---------------- runtime ----------------
  let blinkStart = 0;
  let blinkWas = false;
  let steerPeak = 0;
  state.on('indicator', () => (steerPeak = 0));
  const cur = { low: 0, high: 0, drl: 0, tail: 0, brake: 0, L: 0, R: 0, puddleL: 0, puddleR: 0 };
  const _p = new THREE.Vector3();

  return {
    update(dt, time) {
      const v = ctx.vehicle; // published by animations.js (may be absent)

      // self-cancelling indicator: once steered past ~1/4 lock in the signalled
      // direction, cancel when the wheel comes back near centre
      const ind = state.get('indicator');
      if (ind !== 'off' && v) {
        const dir = ind === 'right' ? 1 : -1;
        steerPeak = Math.max(steerPeak, v.steer * dir);
        if (steerPeak > 0.25 && v.steer * dir < 0.06) state.set('indicator', 'off');
      }

      const hazards = state.get('hazards');
      const blinking = hazards || ind !== 'off';
      if (blinking && !blinkWas) blinkStart = time;
      blinkWas = blinking;
      const phase = blinking ? ((time - blinkStart) * BLINK_HZ) % 1 : 1;
      const on = phase < 0.5;
      const sweep = state.get('sequentialIndicators') ? clamp(phase / 0.5 / SWEEP_TIME, 0, 1) * 1.06 : 1.06;
      const wantL = on && (hazards || ind === 'left');
      const wantR = on && (hazards || ind === 'right');

      const head = state.get('headlights');
      const autoBrake = v ? v.braking : false;
      const target = {
        low: head ? I.low : 0,
        high: head && state.get('highBeam') ? I.high : 0,
        drl: state.get('drl') || head ? I.drl : 0,
        tail: head || state.get('drl') ? I.tail : I.tailDim,
        brake: state.get('brakeLights') || autoBrake ? I.brake : 0,
        L: wantL ? I.amber : 0,
        R: wantR ? I.amber : 0,
        puddleL: state.get('doorL') > 0.05 ? 1 : 0,
        puddleR: state.get('doorR') > 0.05 ? 1 : 0,
      };
      let changed = false;
      for (const k in cur) {
        if (cur[k] === target[k]) continue;
        // LEDs: fast attack, slightly slower decay; puddle lights fade gently
        const rate = k.startsWith('puddle') ? 4 : target[k] > cur[k] ? 40 : 22;
        cur[k] = damp(cur[k], target[k], rate, dt);
        if (Math.abs(cur[k] - target[k]) < 0.01) cur[k] = target[k];
        changed = true;
      }
      const sL = wantL ? sweep : 1.06;
      const sR = wantR ? sweep : 1.06;
      if (sweepL.value !== sL || sweepR.value !== sR) changed = true;
      sweepL.value = sL;
      sweepR.value = sR;

      M.lampWhite.emissiveIntensity = cur.low + cur.high;
      M.lampDrl.emissiveIntensity = cur.drl;
      M.lampRed.emissiveIntensity = cur.tail + cur.brake * 0.35;
      M.lampBrake.emissiveIntensity = Math.max(cur.brake, cur.tail * 0.45);
      M.lampAmberL.emissiveIntensity = cur.L;
      M.lampAmberR.emissiveIntensity = cur.R;

      // floor effects follow the car down when hoisted and fade as it rises
      const lift = anchors.root.position.y;
      const fade = clamp(1 - lift * 2.2, 0, 1);
      const show = fxOn.mode && state.get('explode') < 0.02;
      floorFx.position.y = -lift;
      setDecal(lowPool, show, (cur.low / I.low) * 0.5 * fade);
      setDecal(highPool, show, (cur.high / I.high) * 0.42 * fade);
      setDecal(tailGlow, show, ((cur.tail - I.tailDim) / I.tail) * 0.12 * fade + (cur.brake / I.brake) * 0.3 * fade);
      for (const p of puddles) {
        const k = p.userData.side > 0 ? cur.puddleR : cur.puddleL;
        const door = p.userData.side > 0 ? anchors.doorR : anchors.doorL;
        if (k > 0) {
          // follow the mirror as the door swings
          _p.copy(p.userData.mirrorLocal).applyMatrix4(door.matrixWorld);
          anchors.root.worldToLocal(_p);
          p.position.set(_p.x, 0.0046, _p.z);
        }
        setDecal(p, show, k * 0.85 * fade);
      }

      return changed;
    },
  };
}

function setDecal(m, show, opacity) {
  const o = Math.max(0, opacity);
  m.visible = show && o > 0.003;
  m.material.opacity = o;
}

// ---------------------------------------------------------------------------
// Surface projection helpers
// ---------------------------------------------------------------------------

/** Horizontal ray aimed at a point on the vertical axis through C (front lamps). */
function radial(C, theta, y, side) {
  const dir = new THREE.Vector3(Math.cos(theta), 0, side * Math.sin(theta));
  return [new THREE.Vector3(C.x, y, C.z).addScaledVector(dir, 3), dir.negate()];
}

/** Same for the tail, phi measured from -X (negative = left side). */
function radialRear(C, phi, y) {
  const dir = new THREE.Vector3(-Math.cos(phi), 0, Math.sin(phi));
  return [new THREE.Vector3(C.x, y, C.z).addScaledVector(dir, 3), dir.negate()];
}

/**
 * Ray-casts against the painted body (shell + closing panels) and builds thin
 * conformal patches from a grid of rays. Geometry is in car (root) space.
 */
function createSurface(anchors, M) {
  const targets = [];
  anchors.body.traverse((o) => o.isMesh && o.material === M.paint && targets.push(o));
  const rc = new THREE.Raycaster();
  const toCar = anchors.root.matrixWorld.clone().invert();
  const nm = new THREE.Matrix3();

  function cast(origin, dir) {
    const o = origin.clone().applyMatrix4(anchors.root.matrixWorld);
    const d = dir.clone().transformDirection(anchors.root.matrixWorld);
    rc.set(o, d);
    const hit = rc.intersectObjects(targets, false)[0];
    if (!hit) return null;
    const normal = hit.face.normal.clone().applyMatrix3(nm.getNormalMatrix(hit.object.matrixWorld)).normalize();
    normal.transformDirection(toCar);
    if (normal.dot(dir) > 0) normal.negate();
    return { point: hit.point.applyMatrix4(toCar), normal };
  }

  /**
   * shape(s, t) -> [origin, dir] for s,t in [0,1]. u = s, v = t in the UVs.
   */
  function patch(shape, ns, nt, offset, material, name) {
    const pos = [];
    const nor = [];
    const uv = [];
    const ok = [];
    for (let j = 0; j <= nt; j++) {
      for (let i = 0; i <= ns; i++) {
        const s = i / ns;
        const t = j / nt;
        const hit = cast(...shape(s, t));
        ok.push(!!hit);
        const p = hit ? hit.point.addScaledVector(hit.normal, offset) : new THREE.Vector3();
        const n = hit ? hit.normal : new THREE.Vector3(0, 1, 0);
        pos.push(p.x, p.y, p.z);
        nor.push(n.x, n.y, n.z);
        uv.push(s, t);
      }
    }
    if (!ok.some(Boolean)) return null;
    const idx = [];
    const row = ns + 1;
    const _a = new THREE.Vector3();
    const _b = new THREE.Vector3();
    const _c = new THREE.Vector3();
    const _n = new THREE.Vector3();
    for (let j = 0; j < nt; j++) {
      for (let i = 0; i < ns; i++) {
        const a = j * row + i;
        const b = a + 1;
        const c = a + row;
        const d = c + 1;
        if (!(ok[a] && ok[b] && ok[c] && ok[d])) continue;
        // orient each quad so its face normal agrees with the surface normal
        _a.fromArray(pos, a * 3);
        _b.fromArray(pos, b * 3).sub(_a);
        _c.fromArray(pos, c * 3).sub(_a);
        _n.fromArray(nor, a * 3);
        if (_b.cross(_c).dot(_n) >= 0) idx.push(a, b, c, b, d, c);
        else idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = name;
    return mesh;
  }

  return { cast, patch };
}

/** Sequential indicator: emissive only where uv.x < uSweep. */
function addSweep(material, uniform) {
  material.defines = { ...material.defines, USE_UV: '' };
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uSweep = uniform;
    sh.fragmentShader = `uniform float uSweep;\n${sh.fragmentShader}`.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= 1.0 - smoothstep(uSweep - 0.05, uSweep, vUv.x);',
    );
  };
  material.customProgramCacheKey = () => 'lamp-sweep';
  material.needsUpdate = true;
}

// ---------------------------------------------------------------------------
// Canvas textures for the floor decals (generated once)
// ---------------------------------------------------------------------------
/*
 * Plane UVs: canvas x → plane local x (car +X forward, left edge = near the car),
 * canvas y → plane local -Y → after the -90° X rotation, world +Z. So canvas top
 * is the car's left (-Z) and canvas bottom the right (+Z).
 */
function beamTexture(high) {
  const W = 512;
  const H = 320;
  const c = canvasOf(W, H);
  const g = c.getContext('2d');
  g.globalCompositeOperation = 'lighter';
  const lampZ = [0.62, -0.62];
  const zToY = (z) => H / 2 + (z / 3) * (H / 2); // plane is 6 m wide (low) / 7 m (high), close enough
  for (const z of lampZ) {
    // one soft elongated cone per lamp
    const y0 = zToY(z);
    const grad = g.createRadialGradient(0, y0, 0, 0, y0, W * (high ? 1.0 : 0.82));
    grad.addColorStop(0, 'rgba(255,255,255,0.0)');
    grad.addColorStop(0.06, 'rgba(255,255,255,0.55)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.32)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.save();
    g.beginPath();
    const spread = high ? 0.2 : 0.26;
    // ECE low beam: flat cut-off on the oncoming (left) side, 15° kick-up to the right
    const leftSpread = high ? spread : spread * 0.8;
    const rightSpread = high ? spread : spread * 1.3;
    g.moveTo(0, y0);
    g.lineTo(W, y0 - W * leftSpread);
    g.lineTo(W, y0 + W * rightSpread);
    g.closePath();
    g.clip();
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    g.restore();
  }
  // soften the hard wedge edges
  const blurred = canvasOf(W, H);
  const bg = blurred.getContext('2d');
  bg.filter = 'blur(10px)';
  bg.drawImage(c, 0, 0);
  // fade the near edge so the pool starts under the bumper without a seam
  bg.filter = 'none';
  bg.globalCompositeOperation = 'destination-in';
  const fade = bg.createLinearGradient(0, 0, W, 0);
  fade.addColorStop(0, 'rgba(0,0,0,0)');
  fade.addColorStop(0.06, 'rgba(0,0,0,1)');
  fade.addColorStop(0.75, 'rgba(0,0,0,0.9)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  bg.fillStyle = fade;
  bg.fillRect(0, 0, W, H);
  return tex(blurred);
}

function glowTexture() {
  const c = canvasOf(128, 128);
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.3)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return tex(c);
}

function puddleTexture() {
  const S = 256;
  const c = canvasOf(S, S);
  const g = c.getContext('2d');
  const r = S / 2;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, 'rgba(255,255,255,0.55)');
  grad.addColorStop(0.7, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  // projected logo: ring + wordmark (punched darker so it reads as a gobo)
  g.globalCompositeOperation = 'destination-out';
  g.strokeStyle = 'rgba(0,0,0,0.75)';
  g.lineWidth = 5;
  g.beginPath();
  g.arc(r, r, r * 0.5, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = 'rgba(0,0,0,0.75)';
  g.font = '600 26px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  // the text reads correctly when standing beside the car looking down
  g.translate(r, r);
  g.rotate(Math.PI / 2);
  g.fillText('CHASSIS', 0, -12);
  g.fillText('LAB', 0, 18);
  return tex(c);
}

function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function tex(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
