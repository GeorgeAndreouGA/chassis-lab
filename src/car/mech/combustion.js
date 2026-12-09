import * as THREE from 'three';

/**
 * Combustion glow: a flash in each cylinder's combustion chamber as it fires, for
 * the animated powertrain. Four-stroke: every cylinder fires once per two crank
 * turns, at the top of its compression stroke. Cylinders whose crank throws reach
 * top dead centre together (1 and 4 of an inline-4, say) fire a turn apart, which
 * gives the engine its even firing order.
 *
 * One InstancedMesh (one draw call) next to the pistons, so it moves with them in
 * the exploded view. Not pickable; flagged ghostKeep so the ghost cutaway keeps it.
 */
const BURN = 1.5; // crank radians the flame lasts after top dead centre (~85°)

export function buildCombustion(engAnim) {
  const p = engAnim?.pistons;
  const eng = engAnim?.eng;
  if (!p || !eng?.cyls?.length) return null;
  const n = eng.cyls.length;
  const mat = new THREE.MeshBasicMaterial({
    name: 'combustion',
    color: '#ffa53a',
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const geo = new THREE.SphereGeometry(1, 16, 8);
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  mesh.name = 'combustion';
  mesh.userData.ghostKeep = true;
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = false;
  mesh.raycast = () => {};
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.renderOrder = 2;
  p.pistons.parent.add(mesh);

  // firing offset per cylinder: 0 or one crank turn within a group that shares TDC
  const groups = new Map();
  const off = eng.cyls.map((c) => {
    const a = eng.banks[c.bank].a;
    const k = Math.round((((c.phase - a) % TAU) + TAU) % TAU * 100);
    const i = groups.get(k) ?? 0;
    groups.set(k, i + 1);
    return (i % 2) * Math.PI * 2;
  });
  // the crown at top dead centre: same slider-crank as poseEngine()
  const R = eng.r;
  const Lr = eng.rodL;
  const crown = eng.cyls.map((c) => R + Math.sqrt(Math.max(1e-6, Lr * Lr - c.dz * c.dz)) + (eng.pc ?? 0.03) + 0.012);
  const rad = (eng.bore / 2) * 0.92;
  const _m = new THREE.Matrix4();
  const _p = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _s = new THREE.Vector3();
  const _e = new THREE.Euler();
  let lit = true;

  return {
    mesh,
    mat,
    geo,
    /** theta = crank angle; on = firing (engine running, no ignition cut, glow enabled). */
    pose(theta, on) {
      if (!on && !lit) return false;
      lit = false;
      eng.cyls.forEach((c, i) => {
        const a = eng.banks[c.bank].a;
        const u = (((theta + c.phase - a + off[i]) % (TAU * 2)) + TAU * 2) % (TAU * 2);
        const I = on && u < BURN ? Math.pow(1 - u / BURN, 1.4) : 0;
        if (I > 0) lit = true;
        const y = crown[i] + 0.004;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        _p.set(c.x, y * ca - c.dz * sa, y * sa + c.dz * ca);
        _q.setFromEuler(_e.set(a, 0, 0));
        const k = I > 0 ? 0.45 + 0.65 * I : 0;
        _s.set(rad * k, 0.022 * k + 1e-5, rad * k);
        _m.compose(_p, _q, _s);
        mesh.setMatrixAt(i, _m);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.visible = lit;
      return true;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
      mesh.removeFromParent();
    },
  };
}

const TAU = Math.PI * 2;
