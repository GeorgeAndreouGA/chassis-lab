import * as THREE from 'three';

/**
 * AERO: surface pressure painted on the body, like a CFD plot.
 *
 * The solver's pressure coefficient (Cp = 1 − (v/U)²) is a 3D texture around the car. Every
 * mesh of the car swaps to one shader that looks up the air right next to its surface
 * (a point pushed a cell out along the normal) and colours it: red where the air piles up
 * (nose, base of the windscreen, front of the wheels), blue where it is fast and the
 * pressure is low (roof, sills, over the wing). Only `mesh.material` is swapped (the
 * originals are kept and put back), the same way the ghost cutaway does it.
 *
 * Lighting is a simple headlight-plus-sky shade: it is a diagram, not paint.
 */

/** Cp colour map: [Cp, colour]. The card draws the same bar. */
export const CP_RAMP = [
  [-1.6, '#3b2bd6'],
  [-1.0, '#2c6bff'],
  [-0.4, '#37d4e6'],
  [0.0, '#cfe8c8'],
  [0.35, '#ffe04a'],
  [0.7, '#ff8a2e'],
  [1.0, '#ff2d2d'],
];

const SKIP = new Set(['learnGlow', 'aeroFx']);

export function createPressure({ anchors, parts }) {
  const saved = new Map(); // mesh → its own material(s)
  let tex = null;
  let mat = null;

  const uniforms = {
    uCp: { value: null },
    uToCar: { value: new THREE.Matrix4() },
    uGrid: { value: new THREE.Vector4(0, 0.05, 1, 1) }, // x0, h, (unused)
    uDims: { value: new THREE.Vector3(1, 1, 1) },
    uRamp: { value: CP_RAMP.map(([, c]) => new THREE.Color(c)) },
    uStops: { value: CP_RAMP.map(([c]) => c) },
    uTint: { value: 1 },
  };

  function build(res) {
    dispose();
    const { nx, ny, nz, h, x0 } = res.grid;
    tex = new THREE.Data3DTexture(res.cp, nx, ny, nz);
    tex.format = THREE.RedFormat;
    tex.type = THREE.UnsignedByteType;
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.wrapS = tex.wrapT = tex.wrapR = THREE.ClampToEdgeWrapping;
    tex.unpackAlignment = 1;
    tex.needsUpdate = true;
    uniforms.uCp.value = tex;
    uniforms.uGrid.value.set(x0, h, 0, 0);
    uniforms.uDims.value.set(nx, ny, nz);
    mat = new THREE.ShaderMaterial({
      name: 'aeroPressure',
      uniforms,
      vertexShader: /* glsl */ `
        uniform mat4 uToCar;
        varying vec3 vP;
        varying vec3 vN;
        varying vec3 vVN;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vP = (uToCar * wp).xyz;
          vec3 wn = normalize(mat3(modelMatrix) * normal);
          vN = normalize(mat3(uToCar) * wn);
          vVN = normalize(mat3(viewMatrix) * wn);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler3D uCp;
        uniform vec4 uGrid;
        uniform vec3 uDims;
        uniform vec3 uRamp[${CP_RAMP.length}];
        uniform float uStops[${CP_RAMP.length}];
        varying vec3 vP;
        varying vec3 vN;
        varying vec3 vVN;
        vec3 ramp(float cp) {
          vec3 c = uRamp[0];
          for (int i = 1; i < ${CP_RAMP.length}; i++) c = mix(c, uRamp[i], smoothstep(uStops[i - 1], uStops[i], cp));
          return c;
        }
        void main() {
          float h = uGrid.y;
          vec3 n = normalize(vN);
          if (!gl_FrontFacing) n = -n;
          // the air next to the surface: a cell out along the normal
          vec3 p = vP + n * h * 1.1;
          vec3 g = vec3((uGrid.x - p.x) / h, p.y / h, abs(p.z) / h) / uDims;
          float cp = texture(uCp, clamp(g, vec3(0.002), vec3(0.998))).r * 3.5 - 2.5;
          vec3 base = ramp(cp);
          vec3 vn = normalize(gl_FrontFacing ? vVN : -vVN);
          float shade = 0.5 + 0.5 * vn.y; // sky from above
          float head = max(vn.z, 0.0); // light from the camera
          vec3 col = base * (0.42 + 0.34 * shade + 0.5 * head);
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
  }

  const swap = (mesh) => {
    if (!saved.has(mesh)) saved.set(mesh, mesh.material);
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(() => mat) : mat;
  };

  function eachMesh(fn) {
    const walk = (o) => {
      if (SKIP.has(o.name) || o === anchors.mechanical || o === anchors.interior) return;
      if ((o.isMesh || o.isInstancedMesh) && !o.isSkinnedMesh) fn(o);
      for (const c of o.children) walk(c);
    };
    walk(anchors.root);
  }

  function dispose() {
    restore();
    tex?.dispose();
    mat?.dispose();
    tex = mat = null;
    uniforms.uCp.value = null;
  }

  function restore() {
    for (const [mesh, m] of saved) mesh.material = m;
    saved.clear();
  }

  return {
    get ready() {
      return !!mat;
    },
    build,
    /** Turns the overlay on or off (also call again after the car's other detail level arrives). */
    apply(on) {
      restore();
      if (on && mat) eachMesh(swap);
    },
    /** Keeps the shader's car-space transform right while the car turns on its turntable. */
    sync() {
      anchors.root.updateMatrixWorld();
      uniforms.uToCar.value.copy(anchors.root.matrixWorld).invert();
    },
    /** Runs fn with the real materials (3D print export, photos of the plain car). */
    withReal(fn) {
      if (!saved.size) return fn();
      const keep = [...saved.keys()];
      restore();
      try {
        return fn();
      } finally {
        for (const m of keep) swap(m);
      }
    },
    dispose,
  };
}
