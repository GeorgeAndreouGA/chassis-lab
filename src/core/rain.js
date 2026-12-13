import * as THREE from 'three';
import { SPOTS } from './spill.js';

/**
 * Rain, and what it does to the car and the floor (driven by core/atmosphere.js).
 *
 *  - Streaks: one instanced draw of camera-facing quads that fall entirely on the GPU
 *    (position from a time uniform, nothing is updated on the CPU). Each streak is lit by
 *    the room's baseline plus whatever the car's headlights put on it (core/spill.js), so
 *    rain glitters in the beams and is nearly invisible away from them.
 *  - Wet paint: water beads and slow rivulets on the paint and glass, as a normal
 *    perturbation in the shared paint / glass shaders (triplanar, car space, so the drops
 *    stay on the car when it turns). Patched in the first time the car gets wet: the dry
 *    car keeps its original shaders and pays nothing.
 *  - Wet floor: the tiles get darker (atmosphere.js) and rings spread where drops land.
 *    Never a reflection: the floor stays matte, as george asked.
 */

const RAIN_HEIGHT = 5.1; // streaks are born at the ceiling's hex light and fall to the floor
const RAIN_RADIUS = 5.2;

export function createRain({ scene, camera, renderer, anchors, materials, device, gpu, spill, invalidate }) {
  const weak = !!(gpu?.isPi || device?.lowMemory || device?.phone);
  const group = new THREE.Group();
  group.name = 'rainFx';
  group.visible = false;
  scene.add(group);

  // ---------------- streaks ----------------
  const COUNT = weak ? 650 : 1700;
  const streakUniforms = {
    ...spill.uniforms,
    uTime: { value: 0 },
    uAmount: { value: 0 },
    uSpeed: { value: 9 },
    uWind: { value: new THREE.Vector2(0.18, 0.05) },
    uLight: { value: new THREE.Vector3(0.5, 0.6, 0.75) },
    uBeam: { value: 1 },
    uPx: { value: 0.0012 },
    uOpacity: { value: 0.6 },
  };
  const quad = new THREE.InstancedBufferGeometry();
  quad.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0.5, 0, 0.5, 1, -0.5, 1], 3));
  quad.setIndex([0, 1, 2, 0, 2, 3]);
  const rand = new Float32Array(COUNT * 4);
  const rank = new Float32Array(COUNT);
  // a fixed low-discrepancy sequence: the same rain every time, and a thinning of the rain
  // (rank < amount) stays evenly spread instead of leaving holes
  for (let i = 0; i < COUNT; i++) {
    rank[i] = (i + 0.5) / COUNT;
    rand[i * 4] = frac(i * 0.61803398875 + 0.13);
    rand[i * 4 + 1] = frac(i * 0.7548776662 + 0.37);
    rand[i * 4 + 2] = frac(i * 0.5698402909 + 0.71);
    rand[i * 4 + 3] = frac(Math.sin(i * 12.9898) * 43758.5453);
  }
  quad.setAttribute('aRand', new THREE.InstancedBufferAttribute(rand, 4));
  quad.setAttribute('aRank', new THREE.InstancedBufferAttribute(rank, 1));
  quad.instanceCount = COUNT;
  const streakMat = new THREE.ShaderMaterial({
    uniforms: streakUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec4 aRand;
      attribute float aRank;
      uniform float uTime, uSpeed, uAmount, uPx;
      uniform vec2 uWind;
      varying vec2 vUv;
      varying vec3 vWP;
      varying float vFade;
      void main() {
        if (aRank > uAmount) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        float H = ${RAIN_HEIGHT.toFixed(2)};
        float R = ${RAIN_RADIUS.toFixed(2)};
        float ang = aRand.x * 6.2831853;
        float rad = sqrt(aRand.y) * R;
        float speed = uSpeed * (0.85 + 0.3 * fract(aRand.w * 7.31));
        float fall = fract(aRand.z - uTime * speed / H);
        vec3 c;
        c.y = fall * H;
        c.xz = vec2(cos(ang), sin(ang)) * rad + uWind * (H - c.y) * 0.45;
        vec3 vel = normalize(vec3(uWind.x, -1.0, uWind.y));
        float len = 0.5 + 0.35 * aRand.w;
        vec4 h4 = viewMatrix * vec4(c, 1.0);
        vec4 t4 = viewMatrix * vec4(c - vel * len, 1.0);
        vec3 mid = mix(h4.xyz, t4.xyz, position.y);
        vec3 axis = normalize(t4.xyz - h4.xyz);
        vec3 side = normalize(cross(axis, normalize(mid)));
        // at least ~1.3 px wide, with the energy kept when it is widened
        float dist = length(mid);
        float w0 = 0.0045 * (0.7 + 0.6 * aRand.w);
        float w = max(w0, uPx * dist * 1.3);
        mid += side * position.x * w;
        gl_Position = projectionMatrix * vec4(mid, 1.0);
        vUv = vec2(position.x + 0.5, position.y);
        vWP = c;
        float h = c.y / H;
        vFade = smoothstep(0.0, 0.05, h) * (1.0 - smoothstep(0.8, 1.0, h)) * smoothstep(0.55, 1.8, dist) * (w0 / w);
      }`,
    fragmentShader: /* glsl */ `
      #define SPOTS ${SPOTS}
      ${spill.glsl.split('\n').slice(1).join('\n')}
      uniform vec3 uLight;
      uniform float uBeam, uOpacity;
      varying vec2 vUv;
      varying vec3 vWP;
      varying float vFade;
      void main() {
        float across = smoothstep(0.0, 0.5, 1.0 - abs(vUv.x * 2.0 - 1.0));
        float along = smoothstep(0.0, 0.2, vUv.y) * (1.0 - smoothstep(0.45, 1.0, vUv.y));
        vec3 light = uLight;
        if (uSpillOn > 0.0) light += spotLight(vWP, vec3(0.0), 0.0) * uBeam * uSpillOn;
        float a = across * along * vFade * uOpacity;
        gl_FragColor = vec4(light * a, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const streaks = new THREE.Mesh(quad, streakMat);
  streaks.name = 'rainStreaks';
  streaks.frustumCulled = false;
  streaks.raycast = () => {};
  streaks.renderOrder = 6;
  group.add(streaks);

  // ---------------- floor rings ----------------
  const ringUniforms = { uTime: streakUniforms.uTime, uAmount: { value: 0 }, uTint: { value: new THREE.Vector3(0.6, 0.7, 0.85) } };
  const rings = new THREE.Mesh(
    new THREE.CircleGeometry(RAIN_RADIUS, 48).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: ringUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        varying vec2 vXZ;
        void main() {
          vXZ = position.xz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uAmount;
        uniform vec3 uTint;
        varying vec2 vXZ;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float layer(vec2 p, float scale, float seed) {
          vec2 g = p * scale;
          vec2 id = floor(g);
          vec2 f = fract(g) - 0.5;
          float h = hash(id + seed);
          float phase = fract(uTime * (0.55 + 0.5 * hash(id + seed + 7.0)) + h);
          vec2 at = (vec2(hash(id + seed + 3.1), hash(id + seed + 8.7)) - 0.5) * 0.5;
          float d = length(f - at);
          float r = phase * 0.45;
          float ring = smoothstep(0.022, 0.0, abs(d - r)) * (1.0 - phase) * (1.0 - phase);
          return ring * step(1.0 - uAmount, hash(id + seed + 1.7));
        }
        void main() {
          float v = layer(vXZ, 3.2, 0.0) + layer(vXZ, 5.5, 11.0) * 0.8;
          float fade = 1.0 - smoothstep(3.2, ${RAIN_RADIUS.toFixed(1)}, length(vXZ));
          gl_FragColor = vec4(uTint * v * fade * 0.07, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  rings.name = 'rainRings';
  rings.position.y = 0.006;
  rings.raycast = () => {};
  rings.renderOrder = 2;
  rings.visible = !weak;
  group.add(rings);

  // ---------------- wet paint and glass ----------------
  const wetUniforms = {
    uWet: { value: 0 },
    uDrops: { value: null },
    uTrails: { value: null },
    uCarInv: { value: new THREE.Matrix4() },
    uBodyRot: { value: new THREE.Matrix3() },
    uWetTime: streakUniforms.uTime,
  };
  const wetState = { patched: false, saved: new Map() };
  const patchMaterial = (mat, glass) => {
    const previous = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, r) => {
      previous?.call(mat, shader, r);
      Object.assign(shader.uniforms, wetUniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWetP;\nvarying vec3 vWetN;\nuniform mat4 uCarInv;')
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
          vWetP = (uCarInv * (modelMatrix * vec4(transformed, 1.0))).xyz;
          vWetN = normalize(mat3(uCarInv) * (mat3(modelMatrix) * objectNormal));`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vWetP;
          varying vec3 vWetN;
          uniform float uWet, uWetTime;
          uniform sampler2D uDrops, uTrails;
          uniform mat3 uBodyRot;`,
        )
        .replace(
          '#include <clearcoat_normal_fragment_maps>',
          `#include <clearcoat_normal_fragment_maps>
          if (uWet > 0.001) {
            vec3 pc = vWetP * 2.6; // one tile = 0.38 m
            vec3 w = pow(abs(vWetN), vec3(5.0));
            w /= (w.x + w.y + w.z + 1e-4);
            vec4 tx = texture2D(uDrops, pc.zy);
            vec4 ty = texture2D(uDrops, pc.xz);
            vec4 tz = texture2D(uDrops, pc.xy);
            // a bead shows once the surface is wet enough: each has its own threshold in .b
            float cut = 1.0 - uWet;
            vec3 vis = vec3(smoothstep(cut - 0.06, cut, tx.b), smoothstep(cut - 0.06, cut, ty.b), smoothstep(cut - 0.06, cut, tz.b));
            vec3 off = w.x * vis.x * vec3(0.0, tx.g - 0.5, tx.r - 0.5)
                     + w.y * vis.y * vec3(ty.r - 0.5, 0.0, ty.g - 0.5)
                     + w.z * vis.z * vec3(tz.r - 0.5, tz.g - 0.5, 0.0);
            float bead = w.x * vis.x + w.y * vis.y + w.z * vis.z;
            // slow rivulets on near-vertical surfaces (sides, nose, tail, glass)
            float vert = 1.0 - w.y;
            vec2 tuv = mix(pc.xy, pc.zy, step(w.z, w.x)) * vec2(0.5, 0.25) + vec2(0.0, uWetTime * 0.004);
            vec4 tr = texture2D(uTrails, tuv);
            float tvis = smoothstep(0.35 - 0.2 * uWet, 0.6 - 0.2 * uWet, tr.b) * vert * smoothstep(0.25, 0.6, uWet);
            vec3 sideDir = mix(vec3(1.0, 0.0, 0.0), vec3(0.0, 0.0, 1.0), step(w.z, w.x));
            off += sideDir * (tr.r - 0.5) * tvis * 1.6;
            bead = max(bead, tvis * 0.8);
            // drops that shrink below a few pixels would only shimmer: fade them out with distance,
            // the general wet gloss (roughness, darker colour) stays
            float near = 1.0 - smoothstep(1.2, 4.5, length(fwidth(pc)) * 512.0);
            off *= near;
            bead *= near;
            vec3 offV = mat3(viewMatrix) * (uBodyRot * off) * 1.7;
            normal = normalize(normal + offV);
            #ifdef USE_CLEARCOAT
              clearcoatNormal = normalize(clearcoatNormal + offV);
            #endif
            roughnessFactor = mix(roughnessFactor, 0.04, min(1.0, bead * 0.85));
            diffuseColor.rgb *= 1.0 - 0.16 * uWet - 0.1 * bead;
            roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.6, uWet * (1.0 - near));
            ${glass ? 'diffuseColor.a = mix(diffuseColor.a, 0.85, bead * 0.6);' : ''}
          }`,
        );
    };
    const key = mat.customProgramCacheKey?.bind(mat);
    mat.customProgramCacheKey = () => `${key ? key() : ''}|wet${glass ? 'G' : 'P'}`;
    mat.needsUpdate = true;
  };
  function ensureWet() {
    if (wetState.patched) return;
    wetState.patched = true;
    const t = paintWetTextures();
    wetUniforms.uDrops.value = t.drops;
    wetUniforms.uTrails.value = t.trails;
    patchMaterial(materials.paint, false);
    patchMaterial(materials.glass, true);
    wetState.paintEnv = materials.paint.envMapIntensity;
    renderer.compile?.(scene, camera);
  }

  // ---------------- per frame ----------------
  const _m = new THREE.Matrix4();
  let on = false;
  const look = { amount: 0, wet: 0, light: 0.5, beam: 1, flash: 0, wind: 0.2, animate: true, tint: [0.55, 0.65, 0.8] };

  /** @returns true while the rain is animating (the app must keep drawing frames) */
  function update(dt) {
    const raining = look.amount > 0.001;
    if (look.wet > 0.001) ensureWet();
    if (wetState.patched) {
      wetUniforms.uWet.value = look.wet;
      materials.paint.envMapIntensity = wetState.paintEnv * (1 + 0.18 * look.wet);
      if (look.wet > 0.001) {
        const body = anchors.body;
        body.updateWorldMatrix(true, false);
        _m.copy(body.matrixWorld);
        wetUniforms.uBodyRot.value.setFromMatrix4(_m);
        wetUniforms.uCarInv.value.copy(_m).invert();
      }
    }
    if (raining !== on) {
      on = raining;
      group.visible = on && !group.userData.suppressed;
      invalidate();
    }
    if (!on) return false;
    if (look.animate) streakUniforms.uTime.value += dt;
    streakUniforms.uAmount.value = look.amount;
    streakUniforms.uLight.value.set(look.tint[0], look.tint[1], look.tint[2]).multiplyScalar(look.light * (1 + look.flash * 2.5));
    streakUniforms.uBeam.value = look.beam;
    streakUniforms.uWind.value.set(look.wind, look.wind * 0.3);
    ringUniforms.uAmount.value = look.amount;
    // world size of one pixel at one metre: keeps far streaks from vanishing between pixels
    const h = renderer.domElement.height || 1;
    streakUniforms.uPx.value = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / h;
    return look.animate;
  }

  return {
    group,
    look,
    update,
    get active() {
      return on;
    },
    setSuppressed(v) {
      group.userData.suppressed = v;
      group.visible = on && !v;
    },
    /** the car has dried off: nothing to draw, but the patched shaders stay */
    get patched() {
      return wetState.patched;
    },
  };
}

const frac = (x) => x - Math.floor(x);

/**
 * Procedural water textures (RGBA8, no canvas, so no premultiplied-alpha damage):
 *  drops   (512²) bead normals in R,G, a per-bead wetness threshold in B (0 = no bead)
 *  trails  (256 × 1024) vertical rivulets: sideways normal in R, threshold in B
 * Tileable: everything wraps around the edges.
 */
function paintWetTextures() {
  const rng = mulberry(7);
  // ----- beads -----
  const S = 512;
  const d = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S; i++) {
    d[i * 4] = 128;
    d[i * 4 + 1] = 128;
  }
  const bead = (cx, cy, r, level) => {
    const R = Math.ceil(r);
    for (let y = -R; y <= R; y++) {
      for (let x = -R; x <= R; x++) {
        const rr = Math.hypot(x, y) / r;
        if (rr >= 1) continue;
        const px = (((cx + x) % S) + S) % S;
        const py = (((cy + y) % S) + S) % S;
        const k = (py * S + px) * 4;
        if (d[k + 2] > 0 && d[k + 2] > level * 255) continue; // overlap: keep the lower threshold
        // dome: normal tilts outwards, steepest at the rim
        const slope = Math.pow(rr, 1.4);
        d[k] = 128 + (x / (r * Math.max(rr, 1e-3))) * slope * 127 * (rr > 1e-3 ? 1 : 0);
        d[k + 1] = 128 + (y / (r * Math.max(rr, 1e-3))) * slope * 127 * (rr > 1e-3 ? 1 : 0);
        d[k + 2] = Math.max(8, Math.round(level * 255));
      }
    }
  };
  for (let i = 0; i < 620; i++) {
    const big = rng() < 0.08;
    const r = big ? 11 + rng() * 10 : 3.4 + rng() * 6.5;
    // small beads appear first as the surface gets wetter: low threshold = early
    bead(Math.floor(rng() * S), Math.floor(rng() * S), r, rng());
  }
  const drops = dataTex(d, S, S);

  // ----- rivulets -----
  const W = 256;
  const Hh = 1024;
  const t = new Uint8Array(W * Hh * 4);
  for (let i = 0; i < W * Hh; i++) {
    t[i * 4] = 128;
    t[i * 4 + 1] = 128;
  }
  for (let n = 0; n < 26; n++) {
    const cx = Math.floor(rng() * W);
    const w = 2 + rng() * 3.5;
    const y0 = Math.floor(rng() * Hh);
    const len = 140 + rng() * 520;
    const level = rng();
    for (let y = 0; y < len; y++) {
      const along = y / len;
      const fadeEnds = Math.min(1, along * 14) * Math.min(1, (1 - along) * 4);
      const ww = w * (0.55 + 0.45 * Math.sin(along * 14 + n) * 0.5 + 0.4) * (0.4 + 0.6 * fadeEnds);
      for (let x = -Math.ceil(ww); x <= Math.ceil(ww); x++) {
        const rr = x / ww;
        if (Math.abs(rr) >= 1) continue;
        const px = (((cx + x) % W) + W) % W;
        const py = (y0 + y) % Hh;
        const k = (py * W + px) * 4;
        t[k] = 128 + Math.round(rr * Math.abs(rr) * 120);
        t[k + 2] = Math.max(t[k + 2], Math.round((0.15 + level * 0.85) * 255 * (0.35 + 0.65 * fadeEnds)));
      }
    }
  }
  const trails = dataTex(t, W, Hh);
  return { drops, trails };
}

function dataTex(data, w, h) {
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function mulberry(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
