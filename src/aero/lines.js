import * as THREE from 'three';

/**
 * AERO step 3: the streamlines as one mesh.
 *
 * Every line becomes a camera-facing ribbon (so it is a few pixels wide on any screen,
 * unlike GL lines), all of them in ONE draw call with a tiny shader:
 *
 *   colour   from the air's speed at that point (blue slow, cyan = the car's own speed,
 *            yellow and red fast)
 *   motion   bright dashes that travel along each line. The dash phase follows the
 *            time the air takes to arrive (`tau`), so the dashes run at the real local
 *            speed: they speed up over the roof and crawl at the nose and in the wake.
 *
 * Nothing is rebuilt per frame: only `uTime` changes.
 */

/** Speed ramp: [speed relative to the car, colour]. Used by the shader and the legend in the card. */
export const RAMP = [
  [0.0, '#2b3cff'],
  [0.55, '#2f8cff'],
  [0.95, '#22e0d0'],
  [1.15, '#9bf05a'],
  [1.4, '#ffd23a'],
  [1.8, '#ff4a2e'],
];
export const RAMP_MAX = 1.8;

const FLOATS = 12; // position 3, tangent 3, side, speed, tau, seed, u, width

/**
 * @param lines  [{ pts, speed, tau, mirror, wake }] in car space (z ≥ 0; `mirror` lines are drawn twice)
 * @param opts   { maxLines }
 */
export function createLines(lines, { width = 0.0062 } = {}) {
  // ---- count ----
  let verts = 0;
  let tris = 0;
  const all = [];
  for (const L of lines) {
    for (const side of L.mirror ? [1, -1] : [1]) all.push([L, side]);
  }
  for (const [L] of all) {
    verts += (L.speed.length) * 2;
    tris += (L.speed.length - 1) * 2;
  }
  const data = new Float32Array(verts * FLOATS);
  const index = new Uint32Array(tris * 3);
  let v = 0;
  let ti = 0;
  let seed = 0;
  for (const [L, mz] of all) {
    const n = L.speed.length;
    const s = (seed++ * 0.6180339887) % 1;
    const w = L.wake ? width * 0.8 : width;
    const total = L.tau[n - 1] || 1;
    for (let p = 0; p < n; p++) {
      const a = Math.max(0, p - 1);
      const b = Math.min(n - 1, p + 1);
      let tx = L.pts[b * 3] - L.pts[a * 3];
      let ty = L.pts[b * 3 + 1] - L.pts[a * 3 + 1];
      let tz = (L.pts[b * 3 + 2] - L.pts[a * 3 + 2]) * mz;
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl;
      ty /= tl;
      tz /= tl;
      for (const side of [-1, 1]) {
        const o = (v + (side > 0 ? 1 : 0)) * FLOATS;
        data[o] = L.pts[p * 3];
        data[o + 1] = L.pts[p * 3 + 1];
        data[o + 2] = L.pts[p * 3 + 2] * mz;
        data[o + 3] = tx;
        data[o + 4] = ty;
        data[o + 5] = tz;
        data[o + 6] = side;
        data[o + 7] = L.speed[p];
        data[o + 8] = L.tau[p];
        data[o + 9] = s;
        data[o + 10] = p / (n - 1);
        data[o + 11] = w;
      }
      if (p < n - 1) {
        const q = v;
        index.set([q, q + 1, q + 2, q + 1, q + 3, q + 2], ti);
        ti += 6;
      }
      v += 2;
    }
  }
  const geo = new THREE.BufferGeometry();
  const buf = new THREE.InterleavedBuffer(data, FLOATS);
  geo.setAttribute('position', new THREE.InterleavedBufferAttribute(buf, 3, 0));
  geo.setAttribute('aTan', new THREE.InterleavedBufferAttribute(buf, 3, 3));
  geo.setAttribute('aSide', new THREE.InterleavedBufferAttribute(buf, 1, 6));
  geo.setAttribute('aSpeed', new THREE.InterleavedBufferAttribute(buf, 1, 7));
  geo.setAttribute('aTau', new THREE.InterleavedBufferAttribute(buf, 1, 8));
  geo.setAttribute('aSeed', new THREE.InterleavedBufferAttribute(buf, 1, 9));
  geo.setAttribute('aU', new THREE.InterleavedBufferAttribute(buf, 1, 10));
  geo.setAttribute('aWidth', new THREE.InterleavedBufferAttribute(buf, 1, 11));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(-0.5, 0.8, 0), 7);

  const mat = lineMaterial();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'aeroLines';
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  mesh.raycast = () => {}; // a tap goes through the smoke to the car
  return {
    mesh,
    count: all.length,
    triangles: tris,
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

function lineMaterial() {
  const ramp = RAMP.map(([, c]) => new THREE.Color(c));
  return new THREE.ShaderMaterial({
    name: 'aeroLines',
    uniforms: {
      uTime: { value: 0 },
      uCam: { value: new THREE.Vector3(5, 1.5, 4) }, // camera in car space: lines between it and the car fade
      uOpacity: { value: 1 },
      uPeriod: { value: 1.0 },
      uRamp: { value: ramp },
      uStops: { value: RAMP.map(([s]) => s) },
    },
    vertexShader: /* glsl */ `
      uniform vec3 uCam;
      attribute vec3 aTan;
      attribute float aSide;
      attribute float aSpeed;
      attribute float aTau;
      attribute float aSeed;
      attribute float aU;
      attribute float aWidth;
      varying float vSide;
      varying float vSpeed;
      varying float vTau;
      varying float vSeed;
      varying float vU;
      varying float vNear;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vec3 t = normalize(mat3(modelViewMatrix) * aTan);
        vec3 view = normalize(-mv.xyz);
        vec3 s = cross(t, view);
        float l = length(s);
        s = l > 1e-3 ? s / l : vec3(0.0, 1.0, 0.0);
        // a little wider far away, so the lines stay readable on a small screen
        float w = aWidth * (1.0 + 0.05 * length(mv.xyz));
        mv.xyz += s * aSide * w;
        gl_Position = projectionMatrix * mv;
        vSide = aSide;
        vSpeed = aSpeed;
        vTau = aTau;
        vSeed = aSeed;
        vU = aU;
        // lines between the camera and the car would hide it: from the side the near-side lines
        // fade (the far side stays), from above the lines over the roof do
        float sz = clamp(uCam.z / 1.2, -1.0, 1.0);
        float sy = clamp((uCam.y - 1.8) / 1.2, 0.0, 1.0);
        float nz = position.z * sz;
        float ny = (position.y - 0.7) * sy;
        vNear = 1.0 - 0.93 * max(smoothstep(0.25, 0.75, nz), smoothstep(0.1, 0.5, ny));
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      uniform float uPeriod;
      uniform vec3 uRamp[${RAMP.length}];
      uniform float uStops[${RAMP.length}];
      varying float vSide;
      varying float vSpeed;
      varying float vTau;
      varying float vSeed;
      varying float vU;
      varying float vNear;
      vec3 ramp(float s) {
        vec3 c = uRamp[0];
        for (int i = 1; i < ${RAMP.length}; i++) {
          float a = uStops[i - 1];
          float b = uStops[i];
          c = mix(c, uRamp[i], smoothstep(a, b, s));
        }
        return c;
      }
      void main() {
        float across = 1.0 - abs(vSide);
        // soft round edge, only mildly feathered
        float edge = smoothstep(0.0, 0.55, across);
        // dashes: a bright head and a tail that fades behind it, moving with the air
        float ph = fract(vTau / uPeriod - uTime + vSeed * 7.0);
        float comet = pow(1.0 - ph, 2.6);
        float ends = smoothstep(0.0, 0.05, vU) * (1.0 - smoothstep(0.93, 1.0, vU));
        float a = (0.2 + 0.8 * comet) * edge * ends * vNear * uOpacity;
        vec3 col = ramp(vSpeed) * (0.75 + 0.6 * comet);
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
}
