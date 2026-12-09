import * as THREE from 'three';
import { PARTS } from '../data/parts.js';
import { MECHANICAL_PARTS } from '../data/mechanicalParts.js';

/**
 * GHOST CUTAWAY: the "X-ray" render mode (state renderMode 'xray', key X), reworked.
 *
 *  - The body, glass and cabin turn into a fresnel ghost: almost clear face-on, a
 *    glowing outline at the silhouettes, so the car's shape still reads while the
 *    mechanical layer shows through in place. One shared shader for the whole body
 *    (one program, cheap on the Pi), no depth writes.
 *  - Cut away (ghostCut 0..1): a section plane slices the body (and the near wheels)
 *    from the side facing the camera in to the centreline. It follows the camera
 *    round the car, so the cut is always the side you look at.
 *  - See-through cases (ghostCases): engine block, heads, cam covers, sump, gearbox,
 *    diff and motor housings turn into amber glass, so the pistons, crank, cams,
 *    gears and motor rotors move in plain sight (mechanical.js animates them).
 *  - Colour by system (ghostColors): every mechanical part takes its system's colour
 *    (engine, drivetrain, cooling, suspension, brakes…), like a cutaway illustration.
 *
 * Only `mesh.material` is swapped (originals kept and put back), so nothing is
 * rebuilt and the other modes are untouched. Meshes flagged userData.ghostKeep
 * (gears, combustion glow) keep their own materials. The part inspector's solo view
 * always shows the real materials.
 */
const CASES = new Set(['engine-block', 'cylinder-head', 'cam-cover', 'timing-cover', 'oil-pan', 'gearbox', 'rotor-housings', 'electric-motor', 'differential', 'front-differential', 'torque-converter', 'dual-clutch', 'intake-manifold', 'supercharger']);
const SYSTEM_COLORS = {
  Engine: '#ff7a2e',
  'Air & cooling': '#3fc4ff',
  Drivetrain: '#7d6bff',
  Exhaust: '#d8a24a',
  'Fuel & electrical': '#ffd23f',
  Chassis: '#9aa6b2',
  Steering: '#d070ff',
  Suspension: '#3fe08f',
  Brakes: '#ff4f5e',
};

/** The Ghost cutaway controls (main.js puts them under the render-mode switch). */
export function ghostControls(ui) {
  ui.section('Inspect', 'Ghost cutaway')
    .slider('ghostCut', 'Cut away', 0, 1, 0.01, (v) => (v < 0.01 ? 'off' : `${Math.round(v * 100)}%`))
    .toggle('ghostCases', 'See-through engine & gearbox cases')
    .toggle('ghostColors', 'Colour by system')
    .note('Ghost makes the body see-through so the engine, gearbox and suspension show where they really sit. Cut away slices off the side facing you. Start the engine to watch it run, in step with its sound.');
}

export function createGhost(ctx) {
  const { anchors, state, bus, parts, renderer, camera } = ctx;
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 1e4);
  const shell = ghostMaterial('#a8e2ff', 0.02, 0.62, [plane]);
  const glassy = ghostMaterial("#ffb469", 0.03, 0.55);
  const systemMats = new Map();
  const saved = new Map(); // mesh → its own material(s)
  const clipped = new Map(); // wheel material → its own clippingPlanes
  let active = false;
  let solo = false;
  let side = 1;
  let lastKey = '';
  let hw = 1.1; // half width of the body (+ margin), measured when the ghost turns on
  if (renderer) renderer.localClippingEnabled = true; // costs nothing for materials without planes

  const systemMat = (system) => {
    if (!systemMats.has(system)) {
      const c = SYSTEM_COLORS[system] ?? '#c8ccd2';
      systemMats.set(system, new THREE.MeshStandardMaterial({ name: `ghost:${system}`, color: c, metalness: 0.35, roughness: 0.45, emissive: c, emissiveIntensity: 0.12 }));
    }
    return systemMats.get(system);
  };
  const swap = (mesh, mat) => {
    if (!saved.has(mesh)) saved.set(mesh, mesh.material);
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(() => mat) : mat;
  };
  const partId = (o) => parts.resolve(o)?.userData.partId ?? null;

  function restore() {
    for (const [mesh, mat] of saved) mesh.material = mat;
    saved.clear();
    for (const [mat, planes] of clipped) {
      mat.clippingPlanes = planes;
      mat.needsUpdate = true;
    }
    clipped.clear();
  }

  function apply() {
    restore();
    active = state.get('renderMode') === 'xray' && !solo;
    lastKey = '';
    if (!active) return ctx.invalidate?.();
    // (learn mode's glow copies keep their own glow material)
    const meshes = (root, fn) => root.traverse((o) => (o.isMesh || o.isInstancedMesh) && o.name !== 'learnGlow' && fn(o));
    const q = anchors.root.quaternion.clone();
    anchors.root.quaternion.identity(); // measure in car space even mid-turntable
    anchors.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(anchors.body);
    anchors.root.quaternion.copy(q);
    anchors.root.updateMatrixWorld(true);
    if (Number.isFinite(box.min.z)) hw = Math.max(Math.abs(box.min.z), Math.abs(box.max.z)) + 0.08;
    meshes(anchors.body, (o) => swap(o, shell));
    meshes(anchors.interior, (o) => swap(o, shell));
    // wheels and tyres stay solid, but the cut plane slices the near ones
    for (const c of Object.values(anchors.corners)) {
      meshes(c.group, (o) => {
        if (MECHANICAL_PARTS[partId(o)]) return; // hubs, discs, calipers stay whole
        for (const m of [o.material].flat()) {
          if (clipped.has(m)) continue;
          clipped.set(m, m.clippingPlanes);
          m.clippingPlanes = [plane];
          m.needsUpdate = true;
        }
      });
    }
    const cases = state.get('ghostCases');
    const colors = state.get('ghostColors');
    meshes(anchors.mechanical, (o) => {
      if (o.userData.ghostKeep) return;
      const id = partId(o);
      if (cases && CASES.has(id)) swap(o, glassy);
      else if (colors && id) swap(o, systemMat(PARTS[id]?.system));
    });
    ctx.invalidate?.();
  }

  state.on('renderMode', apply, true);
  for (const k of ['ghostCases', 'ghostColors']) state.on(k, () => active && apply());
  // moving a ghost control switches the ghost on
  for (const k of ['ghostCut', 'ghostCases', 'ghostColors']) state.on(k, () => state.get('renderMode') !== 'xray' && state.set('renderMode', 'xray'));
  bus?.on('car:loaded', () => active && apply());
  bus?.on('mechanical:built', () => active && apply());
  bus?.on('inspect:change', (e) => {
    solo = !!e?.solo;
    apply();
  });

  const _v = new THREE.Vector3();
  const _n = new THREE.Vector3();
  const _p = new THREE.Vector3();
  return {
    /** Runs fn with the real materials on (3D print export), then puts the ghost back. */
    withReal(fn) {
      if (!active) return fn();
      restore();
      try {
        return fn();
      } finally {
        apply();
      }
    },
    update() {
      if (!active) return false;
      const root = anchors.root;
      root.updateMatrixWorld();
      _v.copy(camera.position);
      root.worldToLocal(_v);
      if (Math.abs(_v.z) > 0.3) side = Math.sign(_v.z);
      const cut = state.get('ghostCut') ?? 0;
      const key = `${side}|${cut}|${root.matrixWorld.elements.join(',')}`;
      if (key === lastKey) return false;
      lastKey = key;
      if (cut < 0.005) {
        plane.set(_n.set(0, 1, 0), 1e4); // keeps everything
        return true;
      }
      // keep the points with side·z ≤ zc (car space), zc from the outside to the centreline
      const zc = hw * (1 - cut);
      _n.set(0, 0, -side).transformDirection(root.matrixWorld);
      _p.set(0, 0, side * zc).applyMatrix4(root.matrixWorld);
      plane.setFromNormalAndCoplanarPoint(_n, _p);
      return true;
    },
  };
}

/** Fresnel ghost: faint face-on, bright at grazing angles. Supports clipping planes and instancing. */
export function ghostMaterial(color, base, rim, clippingPlanes = null) {
  const m = new THREE.ShaderMaterial({
    name: 'ghost',
    uniforms: { uColor: { value: new THREE.Color(color) }, uBase: { value: base }, uRim: { value: rim } },
    vertexShader: /* glsl */ `
      #include <common>
      #include <clipping_planes_pars_vertex>
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        #include <beginnormal_vertex>
        #include <defaultnormal_vertex>
        #include <begin_vertex>
        #include <project_vertex>
        #include <clipping_planes_vertex>
        vN = normalize(transformedNormal);
        vV = normalize(-mvPosition.xyz);
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <clipping_planes_pars_fragment>
      uniform vec3 uColor;
      uniform float uBase;
      uniform float uRim;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        #include <clipping_planes_fragment>
        float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        float a = uBase + uRim * pow(f, 2.6);
        gl_FragColor = vec4(uColor * (0.55 + 0.9 * f), a);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  if (clippingPlanes) {
    m.clippingPlanes = clippingPlanes;
    m.clipping = true;
  }
  return m;
}
