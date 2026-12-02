import * as THREE from 'three';
import { smoothstep, samples } from '../../core/math.js';
import { Batch, sweep, smoothProfile, slab, roundRect, frame, atlasPlane, skinZ, glassY } from './kit.js';
import { UV } from './screens.js';

/**
 * Dashboard: one swept side profile running door to door, clipped to the inside of
 * the body skin, plus the driver binnacle, floating screens, air vents, centre stack
 * and tweeters. Returns separate groups for the parts the info card explains.
 */

// side profile of the dash (x forward, y up), with material tags
const PROFILE = [
  [0.975, 0.831, 'top'],
  [0.86, 0.847, 'top'],
  [0.72, 0.865, 'top'],
  [0.63, 0.875, 'crest'],
  [0.565, 0.870, 'crest'],
  [0.528, 0.841, 'face'],
  [0.517, 0.795, 'face'],
  [0.514, 0.758, 'ambient'],
  [0.512, 0.751, 'trim'],
  [0.506, 0.710, 'trim'],
  [0.508, 0.697, 'lower'],
  [0.53, 0.645, 'lower'],
  [0.585, 0.585, 'lower'],
  [0.67, 0.540, 'under'],
  [0.83, 0.520, 'under'],
  [0.95, 0.555, 'under'],
];

/** Clearance from the body skin (door cards, A-pillar trim) at height y and x. */
const inset = (x) => 0.02 + 0.055 * smoothstep(0.97, 0.88, x);

export function buildDashboard(M, opts) {
  const { detail = 1, driverZ } = opts;
  const prof = smoothProfile(PROFILE, Math.max(3, Math.round(4 * detail)), true);
  let maxLim = 0;
  for (const { a: x, b: y } of prof) maxLim = Math.max(maxLim, skinZ(x, y) - inset(x));
  const zs = samples(-maxLim, maxLim, Math.round(44 * detail), [driverZ - 0.16, driverZ + 0.16, -driverZ - 0.16, -driverZ + 0.16]);
  const rows = zs.map((z) =>
    prof.map(({ a: x, b: y }) => {
      const lim = skinZ(x, y) - inset(x);
      const zc = Math.max(-lim, Math.min(lim, z));
      return new THREE.Vector3(x, Math.min(y, glassY(x, zc) - 0.015), zc);
    }),
  );
  const dash = sweep(rows, { caps: true, capTag: 'lower', tag: (i, j) => prof[j].tag });

  const b = new Batch('dashboard');
  b.addBuckets(dash, {
    top: M.alcantara,
    crest: M.leather,
    face: M.leather,
    ambient: M.ambientStrip,
    trim: M.trim,
    lower: M.blackPlastic,
    under: M.blackPlastic,
  });

  // ---------- binnacle hood over the cluster ----------
  const hoodProf = smoothProfile(
    [
      [0.735, 0.860],
      [0.715, 0.970],
      [0.64, 0.987],
      [0.565, 0.980],
      [0.548, 0.965],
      [0.565, 0.967],
      [0.635, 0.973],
      [0.7, 0.957],
      [0.715, 0.860],
    ],
    4,
    true,
  );
  const hw = 0.16;
  const hoodRows = [];
  const nh = Math.round(28 * detail);
  for (let i = 0; i <= nh; i++) {
    const zn = -1 + (2 * i) / nh;
    const e = Math.pow(Math.max(0, 1 - Math.abs(zn) ** 5), 1 / 5);
    hoodRows.push(hoodProf.map(({ a: x, b: y }) => {
      const z = driverZ + zn * hw;
      return new THREE.Vector3(x, Math.min(0.86 + (y - 0.86) * e, glassY(x, z) - 0.012), z);
    }));
  }
  b.addBuckets(sweep(hoodRows), { main: M.alcantara });

  // ---------- air vents ----------
  const vent = (z, w, h, yaw = 0) => {
    const n = [-Math.cos(yaw), 0.08, -Math.sin(yaw)];
    const p = [0.512, 0.81, z];
    const ring = new THREE.Shape();
    ring.copy(roundRect(w + 0.014, h + 0.014, 0.014));
    ring.holes.push(roundRect(w, h, 0.01));
    const bezel = new THREE.ExtrudeGeometry(ring, { depth: 0.006, bevelEnabled: true, bevelSize: 0.0015, bevelThickness: 0.0015, bevelSegments: 1, curveSegments: 4 });
    b.add(bezel, M.chrome, frame(p, n));
    b.add(slab(w, h, 0.03, 0.01, 0), M.blackPlastic, frame([p[0] + 0.016, p[1], p[2]], n));
    for (let k = -1; k <= 1; k++) {
      b.add(new THREE.BoxGeometry(w * 0.96, 0.0035, 0.014), M.trim, frame([p[0] + 0.004, p[1] + k * h * 0.28, p[2]], n));
    }
    b.add(new THREE.BoxGeometry(0.008, h * 0.9, 0.01), M.aluminium, frame([p[0] - 0.002, p[1], p[2] + w * 0.15], n));
  };
  vent(driverZ - 0.17, 0.065, 0.046, -0.12);
  vent(driverZ + 0.165, 0.06, 0.046);
  vent(-driverZ - 0.165, 0.06, 0.046);
  vent(-driverZ + 0.17, 0.065, 0.046, 0.12);

  // ---------- tweeters on the dash top ----------
  for (const z of [-0.5, 0.5]) {
    b.put(new THREE.CylinderGeometry(0.03, 0.032, 0.004, 32), M.aluminium, [0.88, 0.847, z], [0, 0, 0.12]);
  }

  // ---------- centre stack (between dash and console) ----------
  const stack = new THREE.Shape();
  stack.moveTo(0.505, 0.73);
  stack.lineTo(0.51, 0.47);
  stack.lineTo(0.72, 0.43);
  stack.lineTo(0.72, 0.6);
  stack.closePath();
  const sg = new THREE.ExtrudeGeometry(stack, { depth: 0.22, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2 });
  sg.translate(0, 0, -0.11);
  b.add(sg, M.blackGloss);
  // climate knobs + button row + hazard switch
  const stackN = [-1, 0.02, 0];
  for (const z of [-0.07, 0.07]) {
    b.add(new THREE.CylinderGeometry(0.022, 0.024, 0.018, 32), M.aluminium, frame([0.5, 0.655, z], stackN, [0, 1, 0]).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)));
    b.add(new THREE.TorusGeometry(0.0245, 0.0018, 6, 40), M.ambientStrip, frame([0.503, 0.655, z], stackN));
  }
  for (let k = 0; k < 5; k++) {
    b.add(slab(0.032, 0.016, 0.006, 0.004, 0.0015), M.blackPlastic, frame([0.503, 0.61, -0.072 + k * 0.036], stackN));
  }
  b.add(slab(0.03, 0.018, 0.008, 0.004, 0.002), M.lampRed, frame([0.502, 0.7, 0], stackN));

  const dashboard = b.build();

  // ---------- screens (separate parts) ----------
  const eye = new THREE.Vector3(...opts.eye);
  const cl = new Batch('instrument-cluster');
  const clPos = new THREE.Vector3(0.625, 0.935, driverZ);
  const clN = eye.clone().sub(clPos).normalize();
  const clM = frame(clPos.toArray(), clN.toArray());
  cl.add(atlasPlane(0.268, 0.1, UV.cluster), M.screen, clM);
  cl.add(slab(0.282, 0.112, 0.012, 0.012, 0.003), M.blackGloss, frame(clPos.clone().addScaledVector(clN, -0.0068).toArray(), clN.toArray()));
  const cluster = cl.build();

  const cs = new Batch('infotainment');
  const csPos = new THREE.Vector3(0.5, 0.85, 0);
  const csN = new THREE.Vector3(-1, 0.22, -0.1).normalize();
  cs.add(atlasPlane(0.29, 0.165, UV.center), M.screen, frame(csPos.toArray(), csN.toArray()));
  cs.add(slab(0.302, 0.177, 0.014, 0.012, 0.004), M.blackGloss, frame(csPos.clone().addScaledVector(csN, -0.0076).toArray(), csN.toArray()));
  cs.add(new THREE.BoxGeometry(0.06, 0.05, 0.03), M.blackGloss, frame(csPos.clone().addScaledVector(csN, -0.02).add(new THREE.Vector3(0, -0.07, 0)).toArray(), csN.toArray()));
  const infotainment = cs.build();

  return { dashboard, cluster, infotainment };
}
