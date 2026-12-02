import * as THREE from 'three';
import { DIM } from '../dimensions.js';
import { Batch, cyl, rbox, box, sphere, rod, pipe, lathe } from './build.js';
import { CRANK_Y } from './engine.js';

/**
 * Clutch, 6-speed manual gearbox, propshaft, limited-slip differential, half
 * shafts; plus the exhaust after the turbo, the fuel tank and the battery.
 */
const BELL_X = 1.03; // engine rear face / bellhousing front
const GB_OUT = 0.25; // gearbox output flange x
const DIFF = { x: DIM.axleRearX, y: DIM.wheelRadius };
const PROP_START = [GB_OUT, CRANK_Y - 0.01, 0];
const PROP_END = [DIFF.x + 0.24, DIFF.y + 0.005, 0];
export const FINAL_DRIVE = 3.46;

export function buildDrivetrain({ M, seg, part }) {
  const anim = { crankSpinners: [] };

  // ---------------- flywheel / clutch (spin with the crank) ----------------
  const spinner = (g, x, build) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, CRANK_Y, 0);
    const b = new Batch();
    build(b);
    b.build(g.name || 'spinner', pivot);
    g.add(pivot);
    anim.crankSpinners.push(pivot);
  };
  part('flywheel', [-0.18, 0, 0], 0.36, (g) => {
    spinner(g, BELL_X - 0.02, (b) => {
      b.add(M.steel, cyl(0.14, 0.022, seg(40), 'x'));
      b.add(M.steel, cyl(0.147, 0.016, seg(40), 'x', [0, 0, 0], 0.147, true)); // ring gear
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        b.add(M.steel, cyl(0.008, 0.026, 8, 'x', [0, Math.cos(a) * 0.035, Math.sin(a) * 0.035]));
      }
    });
  });
  part('clutch-disc', [-0.33, 0, 0], 0.38, (g) => {
    spinner(g, BELL_X - 0.042, (b) => {
      b.add(M.hose, lathe([[0.075, -0.0045], [0.122, -0.0045], [0.122, 0.0045], [0.075, 0.0045], [0.075, -0.0045]], seg(36), 'x'));
      b.add(M.steel, cyl(0.075, 0.003, seg(30), 'x'));
      b.add(M.steel, cyl(0.03, 0.026, seg(18), 'x')); // splined hub
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        b.add(M.steel, cyl(0.009, 0.026, 8, 'z', [0, Math.cos(a) * 0.05, Math.sin(a) * 0.05]));
      }
    });
  });
  part('pressure-plate', [-0.48, 0, 0], 0.4, (g) => {
    spinner(g, BELL_X - 0.065, (b) => {
      b.add(M.steel, lathe([[0.06, -0.012], [0.135, -0.012], [0.135, 0.012], [0.06, 0.012], [0.06, -0.012]], seg(40), 'x'));
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        const fin = box(0.004, 0.05, 0.012).translate(-0.016, 0.055, 0);
        b.add(M.steel, fin.rotateX(a));
      }
    });
  });

  // ---------------- gearbox ----------------
  part('gearbox', [-0.62, 0.02, 0], 0.4, (g) => {
    const b = new Batch();
    const bell = [[0.125, 0], [0.19, 0.17], [0.195, 0.21]];
    b.add(M.aluminium, lathe([[0, 0], ...bell], seg(36), 'x', [BELL_X - 0.21, CRANK_Y, 0], true));
    b.add(M.aluminium, lathe([...bell].reverse().map(([r, h]) => [r - 0.008, h]), seg(36), 'x', [BELL_X - 0.21, CRANK_Y, 0], true));
    // main case and tail housing
    b.add(M.aluminium, lathe([[0, 0.0], [0.07, 0.0], [0.105, 0.08], [0.115, 0.36], [0.125, 0.47], [0, 0.47]], seg(32), 'x', [BELL_X - 0.68, CRANK_Y - 0.015, 0], true));
    b.add(M.aluminium, lathe([[0, 0], [0.05, 0], [0.055, 0.12], [0, 0.12]], seg(20), 'x', [GB_OUT, CRANK_Y - 0.012, 0]));
    for (let i = 0; i < 4; i++) b.add(M.aluminium, cyl(0.123, 0.012, seg(32), 'x', [0.45 + i * 0.1, CRANK_Y - 0.015, 0])); // ribs
    b.add(M.aluminium, rbox(0.1, 0.06, 0.08, [0.42, CRANK_Y + 0.12, 0], 0.012)); // shifter tower
    b.add(M.darkMetal, rod([0.42, CRANK_Y + 0.14, 0], [0.38, CRANK_Y + 0.25, 0], 0.008, 8));
    b.add(M.darkMetal, rbox(0.06, 0.03, 0.5, [0.32, CRANK_Y - 0.13, 0], 0.008)); // transmission crossmember
    b.add(M.darkMetal, cyl(0.03, 0.04, 14, 'y', [0.32, CRANK_Y - 0.1, 0]));
    b.add(M.darkMetal, cyl(0.05, 0.02, seg(20), 'x', [GB_OUT - 0.005, CRANK_Y - 0.012, 0])); // output flange
    b.build('gearbox', g);
  });

  // ---------------- propshaft (rotates with the wheels × final drive) ----------------
  part('driveshaft', [0, -0.2, 0], 0.42, (g) => {
    const A = new THREE.Vector3(...PROP_START);
    const B = new THREE.Vector3(...PROP_END);
    const len = A.distanceTo(B);
    const frame = new THREE.Group();
    frame.position.copy(A);
    frame.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), B.clone().sub(A).normalize());
    const spin = new THREE.Group();
    const b = new Batch();
    b.add(M.steel, cyl(0.034, len - 0.12, seg(20), 'x', [len / 2, 0, 0]));
    for (const x of [0.03, len - 0.03]) b.add(M.steel, ujoint(x, seg));
    b.add(M.steel, cyl(0.045, 0.01, seg(20), 'x', [0.005, 0, 0]));
    b.add(M.steel, cyl(0.045, 0.01, seg(20), 'x', [len - 0.005, 0, 0]));
    b.build('driveshaft', spin);
    frame.add(spin);
    // centre bearing (static)
    const cb = new Batch();
    cb.add(M.darkMetal, cyl(0.05, 0.03, seg(20), 'x', [len / 2, 0, 0]));
    cb.add(M.darkMetal, rbox(0.04, 0.02, 0.2, [len / 2, 0.06, 0], 0.005));
    cb.build('centre-bearing', frame);
    g.add(frame);
    anim.prop = spin;
  });

  // ---------------- differential ----------------
  part('differential', [-0.35, 0.05, 0], 0.45, (g) => {
    const b = new Batch();
    b.add(M.castIron, lathe([[0, -0.11], [0.06, -0.105], [0.11, -0.06], [0.125, 0], [0.11, 0.06], [0.06, 0.105], [0, 0.11]], seg(28), 'z', [DIFF.x, DIFF.y, 0], true));
    b.add(M.castIron, lathe([[0.04, 0], [0.065, 0], [0.05, 0.13], [0.045, 0.13]], seg(20), 'x', [DIFF.x + 0.1, DIFF.y, 0], true)); // pinion nose
    b.add(M.aluminium, cyl(0.1, 0.03, seg(28), 'x', [DIFF.x - 0.105, DIFF.y, 0])); // rear cover
    for (let i = 0; i < 5; i++) b.add(M.aluminium, box(0.03, 0.006, 0.17, [DIFF.x - 0.13, DIFF.y - 0.06 + i * 0.03, 0])); // cooling fins
    for (const s of [1, -1]) b.add(M.castIron, cyl(0.05, 0.05, seg(20), 'z', [DIFF.x, DIFF.y, s * 0.13]));
    for (const s of [1, -1]) b.add(M.castIron, rbox(0.06, 0.04, 0.05, [DIFF.x - 0.02, DIFF.y + 0.1, s * 0.09], 0.008)); // mounts
    b.build('differential', g);
  });

  // ---------------- half shafts (rotate with the rear wheels) ----------------
  part('half-shaft', [0, 0, 0], 0.5, (g) => {
    anim.halfShafts = [];
    const inner = 0.155;
    const outer = DIM.track / 2 - 0.13;
    for (const s of [1, -1]) {
      const pivot = new THREE.Group();
      pivot.position.set(DIFF.x, DIFF.y, 0);
      const b = new Batch();
      b.add(M.steel, cyl(0.014, outer - inner, seg(12), 'z', [0, 0, s * (inner + outer) / 2]));
      for (const a of [inner + 0.03, outer - 0.11]) {
        // CV boots (bellows)
        const prof = [];
        for (let i = 0; i <= 8; i++) prof.push([0.024 + 0.012 * (i % 2), i * 0.01]);
        b.add(M.hose, lathe(prof, seg(16), 'z', [0, 0, s > 0 ? a : -(a + 0.08)], true));
      }
      b.add(M.steel, cyl(0.04, 0.04, seg(18), 'z', [0, 0, s * (inner + 0.01)]));
      b.add(M.steel, cyl(0.04, 0.04, seg(18), 'z', [0, 0, s * (outer - 0.005)]));
      b.build('half-shaft', pivot);
      g.add(pivot);
      anim.halfShafts.push(pivot);
    }
  });

  // ---------------- exhaust ----------------
  const Z = 0.2;
  part('catalytic-converter', [0, -0.1, 0.25], 0.32, (g) => {
    const b = new Batch();
    b.add(M.exhaust, pipe([[DIM.engineX - 0.1, 0.5, 0.3], [1.08, 0.46, 0.3], [0.98, 0.34, 0.27], [0.86, 0.26, Z], [0.82, 0.255, Z]], 0.03, seg(14), 30));
    b.add(M.steel, lathe([[0.034, 0], [0.065, 0.04], [0.065, 0.24], [0.034, 0.28]], seg(24), 'x', [0.54, 0.255, Z], true));
    b.add(M.steel, rbox(0.22, 0.012, 0.16, [0.68, 0.33, Z], 0.004)); // heat shield
    b.add(M.exhaust, cyl(0.007, 0.04, 8, 'y', [0.74, 0.31, Z + 0.04])); // O2 sensor
    b.build('catalytic-converter', g);
  });
  part('exhaust-pipes', [0, -0.15, 0.1], 0.36, (g) => {
    const b = new Batch();
    const y = 0.2;
    b.add(M.exhaust, pipe([[0.54, 0.255, Z], [0.3, 0.24, Z], [0.0, 0.205, Z], [-1.0, y, Z], [-1.6, y, Z], [-1.72, 0.27, Z], [-1.78, 0.3, Z]], 0.028, seg(12), 60));
    b.add(M.steel, lathe([[0.03, 0], [0.058, 0.05], [0.058, 0.3], [0.03, 0.35]], seg(22), 'x', [-0.55, 0.21, Z], true)); // resonator
    for (const x of [-0.2, -1.1]) b.add(M.steel, rbox(0.02, 0.05, 0.02, [x, 0.25, Z], 0.006)); // hangers
    b.build('exhaust-pipes', g);
  });
  part('muffler', [-0.45, -0.05, 0], 0.4, (g) => {
    const b = new Batch();
    const mx = -1.865;
    const m = lathe([[0, -0.47], [0.05, -0.47], [0.075, -0.44], [0.075, 0.44], [0.05, 0.47], [0, 0.47]], seg(28), 'z', [0, 0, 0], true);
    m.scale(1, 0.8, 1).translate(mx, 0.3, 0);
    b.add(M.steel, m);
    for (const s of [1, -1]) b.add(M.exhaust, pipe([[mx - 0.04, 0.3, s * 0.42], [-2.0, 0.3, s * 0.42], [-2.13, 0.3, s * 0.42]], 0.034, seg(14), 8));
    b.build('muffler', g);
  });

  // ---------------- fuel tank + battery ----------------
  part('fuel-tank', [0, -0.05, -0.45], 0.45, (g) => {
    const b = new Batch();
    b.add(M.blackPlastic, rbox(0.42, 0.15, 0.44, [-0.88, 0.285, -0.29], 0.04, 3));
    b.add(M.blackPlastic, rbox(0.3, 0.06, 0.24, [-0.88, 0.42, -0.02], 0.025)); // saddle over the propshaft
    b.add(M.blackPlastic, rbox(0.22, 0.14, 0.1, [-0.88, 0.33, 0.12], 0.03));
    b.add(M.steel, rbox(0.03, 0.01, 0.5, [-0.74, 0.205, -0.25], 0.003)); // straps
    b.add(M.steel, rbox(0.03, 0.01, 0.5, [-1.02, 0.205, -0.25], 0.003));
    b.add(M.blackPlastic, pipe([[-1.0, 0.33, -0.48], [-1.3, 0.5, -0.66], [-1.55, 0.72, -0.8]], 0.022, seg(12), 20)); // filler neck
    b.add(M.steel, cyl(0.04, 0.012, seg(16), 'y', [-0.8, 0.365, -0.25])); // pump flange
    b.build('fuel-tank', g);
  });
  part('battery', [0, 0.55, 0], 0.3, (g) => {
    const b = new Batch();
    const p = [-1.82, 0.48, -0.4];
    b.add(M.blackPlastic, rbox(0.25, 0.18, 0.17, p, 0.012));
    b.add(M.blackPlastic, rbox(0.255, 0.02, 0.175, [p[0], p[1] + 0.09, p[2]], 0.006));
    b.add(M.steel, cyl(0.01, 0.02, 10, 'y', [p[0] + 0.09, p[1] + 0.105, p[2] - 0.055]));
    b.add(M.steel, cyl(0.01, 0.02, 10, 'y', [p[0] + 0.09, p[1] + 0.105, p[2] + 0.055]));
    b.add(M.steel, rbox(0.03, 0.012, 0.03, [p[0] + 0.09, p[1] + 0.118, p[2] + 0.055], 0.004)); // + terminal cover
    b.build('battery', g);
  });

  return anim;
}

/** Universal joint (two yokes + cross) at local x along a shaft on +X. */
function ujoint(x, seg) {
  const b = new Batch();
  const tmp = new THREE.MeshBasicMaterial();
  b.add(tmp,
    cyl(0.009, 0.075, 8, 'y', [x, 0, 0]),
    cyl(0.009, 0.075, 8, 'z', [x, 0, 0]),
    sphere(0.016, [x, 0, 0], 10),
    box(0.03, 0.012, 0.07, [x - 0.015, 0, 0]),
    box(0.03, 0.07, 0.012, [x + 0.015, 0, 0]),
  );
  void seg;
  return b.build('uj').children[0].geometry;
}
