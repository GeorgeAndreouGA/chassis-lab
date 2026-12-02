import * as THREE from 'three';
import { DIM } from '../dimensions.js';
import { Batch, cyl, rbox, box, sphere, rod, pipe, lathe, extrude, belt, orient, at, xform } from './build.js';

/**
 * Longitudinal turbocharged inline-4 (2.0 L, 86 × 86 mm) with DOHC head, plus the
 * cooling pack and charge-air system in front of it.
 *
 * Engine frame: crank axis along X at y = CRANK_Y, z = 0, block centred on
 * DIM.engineX. Cylinder 1 is at the front (+X).
 */
export const CRANK_Y = 0.42;
export const STROKE_R = 0.043; // crank throw (half the 86 mm stroke)
export const ROD_L = 0.13; // conrod centre-to-centre
const PITCH = 0.095; // bore spacing
const EX = DIM.engineX;
const DECK_Y = 0.63;
const HEAD_TOP = 0.72;
const CAM_Y = 0.745;
const CAM_Z = 0.055;
const FRONT_X = EX + 0.21; // front face of the block
const REAR_X = EX - 0.21;
/** Cylinder x positions, cylinder 1 first (front). */
export const CYL_X = [1.5, 0.5, -0.5, -1.5].map((k) => EX + k * PITCH);
/** Crank-pin phase per cylinder (1 & 4 together, 2 & 3 opposite). Firing 1-3-4-2. */
export const CYL_PHASE = [0, Math.PI, Math.PI, 0];

export function buildEngine({ M, seg, part }) {
  const anim = {};

  // ---------------- engine block ----------------
  part('engine-block', [0, 0.3, 0], 0.25, (g) => {
    const b = new Batch();
    const profile = [[-0.17, 0.36], [0.17, 0.36], [0.17, 0.47], [0.135, DECK_Y], [-0.135, DECK_Y], [-0.17, 0.47]];
    const main = extrude(profile, FRONT_X - REAR_X, 0.006);
    main.rotateY(Math.PI / 2).translate(REAR_X, 0, 0);
    b.add(M.castIron, main);
    // bulkhead ribs and water-jacket bulges
    for (let i = 0; i < 5; i++) {
      const x = REAR_X + 0.02 + i * PITCH;
      for (const s of [1, -1]) b.add(M.castIron, rbox(0.014, 0.1, 0.02, [x, 0.415, s * 0.175], 0.004));
    }
    for (const s of [1, -1]) b.add(M.castIron, rbox(0.4, 0.1, 0.03, [EX, 0.56, s * 0.142], 0.012));
    // cylinder bores visible on the deck once the head is lifted
    for (const x of CYL_X) {
      const bore = new THREE.CircleGeometry(0.043, seg(28)).rotateX(-Math.PI / 2);
      b.add(M.darkMetal, at(bore, x, DECK_Y + 0.0008, 0));
    }
    // oil filter (left side) and dipstick tube
    b.add(M.darkMetal, xform(cyl(0.037, 0.09, seg(20), 'y'), { p: [EX + 0.05, 0.43, -0.215], r: [0.5, 0, 0] }));
    b.add(M.darkMetal, rod([EX - 0.12, 0.45, -0.17], [EX - 0.12, 0.72, -0.2], 0.005, 6));
    b.add(M.darkMetal, sphere(0.011, [EX - 0.12, 0.725, -0.2], 10));
    // starter motor (right rear)
    b.add(M.darkMetal, cyl(0.04, 0.13, seg(18), 'x', [REAR_X - 0.03, 0.39, 0.19]));
    b.build('engine-block', g);
  });

  // ---------------- oil pan ----------------
  part('oil-pan', [0, -0.12, 0], 0.3, (g) => {
    const b = new Batch();
    b.add(M.aluminium, rbox(0.42, 0.018, 0.34, [EX, 0.36, 0], 0.006));
    b.add(M.aluminium, rbox(0.22, 0.13, 0.26, [EX + 0.08, 0.3, 0], 0.025)); // deep sump at the front
    b.add(M.aluminium, rbox(0.22, 0.07, 0.3, [EX - 0.1, 0.33, 0], 0.02));
    for (let i = 0; i < 6; i++) b.add(M.aluminium, box(0.004, 0.06, 0.24, [EX + 0.0 + i * 0.032, 0.27, 0])); // cooling fins
    b.add(M.aluminium, cyl(0.012, 0.01, 8, 'y', [EX + 0.1, 0.231, 0.05]));
    b.build('oil-pan', g);
  });

  // ---------------- crankshaft (rotates about X) ----------------
  part('crankshaft', [0, -0.05, 0], 0.32, (g) => {
    const pivot = new THREE.Group();
    pivot.position.set(EX, CRANK_Y, 0);
    const b = new Batch();
    // main journals at the 5 bulkheads
    for (let i = 0; i < 5; i++) b.add(M.steel, cyl(0.026, 0.026, seg(18), 'x', [-0.19 + i * PITCH, 0, 0]));
    CYL_X.forEach((cx, i) => {
      const x = cx - EX;
      const ph = CYL_PHASE[i];
      const py = Math.cos(ph) * STROKE_R;
      b.add(M.steel, cyl(0.023, 0.042, seg(18), 'x', [x, py, 0])); // crank pin
      for (const s of [-1, 1]) {
        const wx = x + s * 0.027;
        const web = rbox(0.013, 0.1, 0.07, [wx, 0, 0], 0.01);
        web.translate(0, Math.cos(ph) * 0.02, 0);
        b.add(M.steel, web);
        // counterweight opposite the pin
        const cw = new THREE.CylinderGeometry(0.07, 0.07, 0.013, seg(20), 1, false, ph === 0 ? 0 : Math.PI, Math.PI);
        b.add(M.steel, at(orient(cw, 'x'), wx, 0, 0));
      }
    });
    b.add(M.steel, cyl(0.02, 0.12, seg(16), 'x', [0.26, 0, 0])); // nose (timing sprocket + pulley)
    b.add(M.steel, cyl(0.03, 0.02, seg(16), 'x', [0.24, 0, 0], 0.03)); // timing sprocket
    b.add(M.steel, cyl(0.05, 0.02, seg(20), 'x', [-0.215, 0, 0])); // flywheel flange
    b.build('crankshaft', pivot);
    g.add(pivot);
    anim.crank = pivot;
  });

  // ---------------- pistons + connecting rods (instanced, animated) ----------------
  part('pistons', [0, 0.12, 0], 0.3, (g) => {
    const pistonGeo = lathe([[0, -0.024], [0.04, -0.024], [0.042, -0.018], [0.042, 0.004], [0.039, 0.006], [0.042, 0.008], [0.042, 0.013], [0.039, 0.015], [0.042, 0.017], [0.042, 0.022], [0.039, 0.024], [0.042, 0.026], [0.042, 0.03], [0.04, 0.036], [0, 0.036]], seg(28));
    const pistons = new THREE.InstancedMesh(pistonGeo, M.aluminium, 4);
    const rb = new Batch();
    rb.add(M.steel,
      cyl(0.03, 0.024, seg(18), 'x', [0, 0, 0]),
      rbox(0.016, ROD_L - 0.03, 0.022, [0, ROD_L / 2, 0], 0.005),
      cyl(0.016, 0.022, seg(14), 'x', [0, ROD_L, 0]),
    );
    const rodGeo = rb.build('rod').children[0].geometry;
    const rods = new THREE.InstancedMesh(rodGeo, M.steel, 4);
    for (const m of [pistons, rods]) {
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      g.add(m);
    }
    pistons.name = 'pistons';
    rods.name = 'conrods';
    anim.pistons = { pistons, rods };
  });

  // ---------------- cylinder head ----------------
  part('cylinder-head', [0, 0.55, 0], 0.2, (g) => {
    const b = new Batch();
    b.add(M.steel, box(0.43, 0.004, 0.27, [EX, DECK_Y + 0.002, 0])); // head gasket
    b.add(M.aluminium, rbox(0.44, HEAD_TOP - DECK_Y, 0.28, [EX, (DECK_Y + HEAD_TOP) / 2 + 0.002, 0], 0.012));
    // ports: exhaust right (+Z), intake left (-Z)
    for (const x of CYL_X) {
      b.add(M.aluminium, rbox(0.06, 0.04, 0.03, [x, 0.675, 0.15], 0.008));
      b.add(M.aluminium, rbox(0.06, 0.045, 0.03, [x, 0.675, -0.15], 0.008));
      // valve buckets under the cams (2 intake + 2 exhaust)
      for (const dx of [-0.018, 0.018]) for (const z of [CAM_Z, -CAM_Z]) b.add(M.steel, cyl(0.0135, 0.014, seg(14), 'y', [x + dx, HEAD_TOP + 0.007, z]));
    }
    // cam bearing caps
    for (let i = 0; i < 5; i++) {
      for (const z of [CAM_Z, -CAM_Z]) b.add(M.aluminium, rbox(0.018, 0.03, 0.05, [REAR_X + 0.02 + i * PITCH, CAM_Y + 0.006, z], 0.006));
    }
    // thermostat housing at the front
    b.add(M.aluminium, cyl(0.025, 0.05, seg(16), 'x', [FRONT_X + 0.01, 0.7, -0.07]));
    b.build('cylinder-head', g);
  });

  // ---------------- camshafts (rotate at half crank speed) ----------------
  part('camshafts', [0, 0.7, 0], 0.15, (g) => {
    anim.cams = [];
    for (const [z, offset] of [[CAM_Z, 0], [-CAM_Z, 1.9]]) {
      const pivot = new THREE.Group();
      pivot.position.set(EX, CAM_Y, z);
      const b = new Batch();
      b.add(M.steel, cyl(0.012, 0.44, seg(14), 'x', [0, 0, 0]));
      CYL_X.forEach((cx, i) => {
        // cam phase per cylinder for firing order 1-3-4-2 (crank 0, 540, 180, 360 deg)
        const phase = [0, 3 * Math.PI / 2, Math.PI / 2, Math.PI][i];
        for (const dx of [-0.018, 0.018]) {
          const lobe = extrude(camLobe(0.017, 0.009, seg(24)), 0.011, 0.0);
          lobe.translate(0, 0, -0.0055).rotateY(Math.PI / 2).rotateX(phase);
          b.add(M.steel, at(lobe, cx - EX + dx, 0, 0));
        }
      });
      b.add(M.steel, gear(0.045, 0.012, 30, seg, 0.24)); // timing sprocket
      b.build('camshaft', pivot);
      pivot.userData.offset = offset;
      g.add(pivot);
      anim.cams.push(pivot);
    }
  });

  // ---------------- cam cover ----------------
  part('cam-cover', [0, 0.85, 0], 0.12, (g) => {
    const b = new Batch();
    b.add(M.darkMetal, rbox(0.42, 0.065, 0.26, [EX, HEAD_TOP + 0.04, 0], 0.025, 3));
    // ribbed coil channel down the middle
    b.add(M.darkMetal, rbox(0.4, 0.012, 0.075, [EX, HEAD_TOP + 0.075, 0], 0.005));
    for (let i = 0; i < 9; i++) b.add(M.darkMetal, box(0.005, 0.004, 0.2, [REAR_X + 0.03 + i * 0.044, HEAD_TOP + 0.073, 0]));
    b.add(M.darkMetal, cyl(0.022, 0.016, seg(16), 'y', [EX - 0.14, HEAD_TOP + 0.08, -0.085])); // oil filler cap
    b.build('cam-cover', g);
  });

  // ---------------- ignition coils ----------------
  part('ignition-coils', [0, 1.0, 0], 0.08, (g) => {
    const b = new Batch();
    for (const x of CYL_X) {
      b.add(M.blackPlastic, rbox(0.045, 0.03, 0.06, [x, HEAD_TOP + 0.097, 0], 0.008));
      b.add(M.blackPlastic, cyl(0.011, 0.1, seg(10), 'y', [x, HEAD_TOP + 0.035, 0]));
      b.add(M.blackPlastic, box(0.012, 0.012, 0.016, [x + 0.018, HEAD_TOP + 0.1, 0.02])); // connector
    }
    b.build('ignition-coils', g);
  });

  // ---------------- timing chain + cover ----------------
  part('timing-chain', [0.2, 0, 0], 0.22, (g) => {
    const b = new Batch();
    const chainX = FRONT_X + 0.03;
    b.add(M.darkMetal, belt([
      { y: CAM_Y, z: CAM_Z, r: 0.047 },
      { y: CRANK_Y, z: 0, r: 0.033 },
      { y: CAM_Y, z: -CAM_Z, r: 0.047 },
    ], chainX, 0.012, 0.006, 12));
    // tensioner guide
    b.add(M.darkMetal, rbox(0.012, 0.2, 0.012, [chainX, 0.58, -0.085], 0.004));
    b.build('timing-chain', g);
  });
  part('timing-cover', [0.3, 0.05, 0], 0.18, (g) => {
    const b = new Batch();
    b.add(M.aluminium, rbox(0.035, 0.42, 0.25, [FRONT_X + 0.045, 0.565, 0], 0.03, 3));
    b.add(M.aluminium, rbox(0.035, 0.2, 0.3, [FRONT_X + 0.045, 0.43, 0], 0.03, 3));
    b.add(M.aluminium, cyl(0.05, 0.04, seg(20), 'x', [FRONT_X + 0.06, 0.58, 0])); // water pump boss
    b.build('timing-cover', g);
  });

  // ---------------- accessory drive (belt + pulleys) ----------------
  const BX = FRONT_X + 0.1; // belt plane
  const pulleys = [
    { id: 'wp', y: 0.58, z: 0, r: 0.045 },
    { id: 'ac', y: 0.38, z: 0.2, r: 0.05 },
    { id: 'crank', y: CRANK_Y, z: 0, r: 0.075 },
    { id: 'tens', y: 0.49, z: -0.12, r: 0.03 },
    { id: 'alt', y: 0.61, z: -0.19, r: 0.03 },
  ];
  part('accessory-drive', [0.42, 0, 0], 0.2, (g) => {
    const b = new Batch();
    b.add(M.hose, belt(pulleys.map((p) => ({ ...p, r: p.r + 0.002 })), BX, 0.022, 0.005, 10));
    b.build('belt', g);
    anim.pulleys = [];
    for (const p of pulleys) {
      const pivot = new THREE.Group();
      pivot.position.set(BX, p.y, p.z);
      const pb = new Batch();
      pb.add(M.steel, lathe([[0.008, -0.016], [p.r, -0.016], [p.r - 0.004, -0.012], [p.r, -0.008], [p.r - 0.004, -0.004], [p.r, 0.0], [p.r - 0.004, 0.004], [p.r, 0.008], [p.r - 0.004, 0.012], [p.r, 0.016], [0.008, 0.016]].map(([r, h]) => [r, h]), seg(28), 'x'));
      // spokes / bolts so rotation reads
      const n = p.r > 0.04 ? 5 : 3;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        pb.add(M.steel, cyl(p.r * 0.16, 0.036, 8, 'x', [0, Math.cos(a) * p.r * 0.55, Math.sin(a) * p.r * 0.55]));
      }
      pb.add(M.steel, cyl(p.r * 0.22, 0.038, 10, 'x', [0, 0, 0]));
      pb.build(`pulley-${p.id}`, pivot);
      pivot.userData.ratio = 0.075 / p.r;
      g.add(pivot);
      anim.pulleys.push(pivot);
    }
  });

  // ---------------- alternator + A/C compressor ----------------
  part('alternator', [0.1, 0.2, -0.3], 0.18, (g) => {
    const b = new Batch();
    b.add(M.aluminium, cyl(0.065, 0.11, seg(24), 'x', [FRONT_X + 0.005, 0.61, -0.19]));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      b.add(M.aluminium, box(0.1, 0.006, 0.01, [FRONT_X + 0.005, 0.61 + Math.cos(a) * 0.066, -0.19 + Math.sin(a) * 0.066]));
    }
    b.add(M.aluminium, rod([FRONT_X + 0.03, 0.61, -0.19], [BX, 0.61, -0.19], 0.008, 8));
    b.add(M.aluminium, rod([FRONT_X - 0.04, 0.58, -0.15], [FRONT_X - 0.06, 0.55, -0.135], 0.014, 8)); // mounting ear
    // A/C compressor sits low on the right
    b.add(M.aluminium, cyl(0.055, 0.12, seg(22), 'x', [FRONT_X + 0.0, 0.38, 0.2]));
    b.add(M.aluminium, rod([FRONT_X + 0.06, 0.38, 0.2], [BX, 0.38, 0.2], 0.008, 8));
    b.build('alternator', g);
  });

  // ---------------- intake manifold ----------------
  part('intake-manifold', [0, 0.25, -0.35], 0.16, (g) => {
    const b = new Batch();
    const plenumY = 0.6;
    const plenumZ = -0.29;
    b.add(M.aluminium, lathe([[0, -0.21], [0.03, -0.21], [0.05, -0.18], [0.05, 0.18], [0.035, 0.21], [0, 0.21]], seg(22), 'x', [EX, plenumY, plenumZ], true));
    for (const x of CYL_X) {
      b.add(M.aluminium, pipe([[x, 0.675, -0.16], [x, 0.7, -0.22], [x, 0.66, -0.29], [x, 0.62, -0.29]], 0.019, seg(12), 16));
    }
    // throttle body facing forward
    b.add(M.aluminium, cyl(0.037, 0.06, seg(20), 'x', [EX + 0.24, plenumY, plenumZ]));
    b.add(M.blackPlastic, rbox(0.04, 0.05, 0.04, [EX + 0.24, plenumY + 0.045, plenumZ], 0.008));
    // fuel rail + injectors
    b.add(M.aluminium, cyl(0.009, 0.4, 10, 'x', [EX, 0.7, -0.165]));
    for (const x of CYL_X) b.add(M.blackPlastic, cyl(0.008, 0.04, 8, 'y', [x, 0.685, -0.165]));
    b.build('intake-manifold', g);
  });

  // ---------------- exhaust manifold + turbo ----------------
  const turbo = { x: EX - 0.03, y: 0.5, z: 0.3 };
  part('exhaust-manifold', [0, 0.15, 0.3], 0.16, (g) => {
    const b = new Batch();
    for (const x of CYL_X) {
      b.add(M.exhaust, pipe([[x, 0.675, 0.16], [x, 0.66, 0.21], [(x + turbo.x) / 2, 0.58, 0.24], [turbo.x - 0.02, turbo.y + 0.02, 0.25]], 0.019, seg(12), 18));
    }
    b.add(M.exhaust, rbox(0.42, 0.04, 0.012, [EX, 0.675, 0.165], 0.004)); // flange
    b.add(M.aluminium, rbox(0.36, 0.1, 0.008, [EX, 0.62, 0.235], 0.004)); // heat shield
    b.build('exhaust-manifold', g);
  });
  part('turbocharger', [0, 0.3, 0.45], 0.1, (g) => {
    const b = new Batch();
    // turbine housing (hot side, rear) — volute approximated by a torus + core
    b.add(M.castIron, xform(new THREE.TorusGeometry(0.048, 0.026, seg(10), seg(24)), { p: [turbo.x - 0.02, turbo.y, turbo.z], r: [0, Math.PI / 2, 0] }));
    b.add(M.castIron, cyl(0.05, 0.06, seg(22), 'x', [turbo.x - 0.02, turbo.y, turbo.z]));
    b.add(M.castIron, cyl(0.035, 0.05, seg(18), 'x', [turbo.x - 0.07, turbo.y, turbo.z])); // outlet
    // centre cartridge
    b.add(M.aluminium, cyl(0.03, 0.05, seg(18), 'x', [turbo.x + 0.03, turbo.y, turbo.z]));
    // compressor housing (cold side, front) with open inlet so the wheel shows
    b.add(M.aluminium, xform(new THREE.TorusGeometry(0.05, 0.024, seg(10), seg(24)), { p: [turbo.x + 0.08, turbo.y, turbo.z], r: [0, Math.PI / 2, 0] }));
    b.add(M.aluminium, cyl(0.036, 0.07, seg(22), 'x', [turbo.x + 0.13, turbo.y, turbo.z], 0.04, true));
    b.add(M.aluminium, lathe([[0.036, 0.0], [0.044, 0.0], [0.044, 0.005], [0.036, 0.005]], seg(22), 'x', [turbo.x + 0.165, turbo.y, turbo.z]));
    b.add(M.aluminium, pipe([[turbo.x + 0.08, turbo.y + 0.06, turbo.z], [turbo.x + 0.1, turbo.y + 0.08, turbo.z - 0.02]], 0.022, seg(12), 4));
    b.add(M.castIron, cyl(0.013, 0.05, 10, 'y', [turbo.x - 0.04, turbo.y + 0.06, turbo.z + 0.03])); // wastegate
    b.build('turbocharger', g);
    // compressor wheel (spins)
    const wheel = new THREE.Group();
    wheel.position.set(turbo.x + 0.11, turbo.y, turbo.z);
    const wb = new Batch();
    wb.add(M.aluminium, cyl(0.008, 0.06, 10, 'x', [0, 0, 0], 0.016));
    for (let i = 0; i < 7; i++) wb.add(M.aluminium, box(0.045, 0.002, 0.06).rotateX((i / 7) * Math.PI * 2));
    wb.build('compressor-wheel', wheel);
    g.add(wheel);
    anim.turbo = wheel;
  });

  // ---------------- engine mounts ----------------
  part('engine-mounts', [0, -0.08, 0], 0.35, (g) => {
    const b = new Batch();
    for (const s of [1, -1]) {
      b.add(M.darkMetal, rbox(0.08, 0.06, 0.04, [EX + 0.02, 0.42, s * 0.19], 0.008));
      b.add(M.darkMetal, cyl(0.03, 0.05, seg(16), 'y', [EX + 0.02, 0.34, s * 0.25]));
      b.add(M.darkMetal, rod([EX + 0.02, 0.41, s * 0.2], [EX + 0.02, 0.36, s * 0.25], 0.012, 8));
      b.add(M.darkMetal, rbox(0.09, 0.012, 0.07, [EX + 0.02, 0.31, s * 0.27], 0.004));
    }
    b.build('engine-mounts', g);
  });

  // ================= air & cooling =================
  const RAD_X = 1.97;
  part('radiator', [0.65, 0.05, 0], 0.08, (g) => {
    const b = new Batch();
    b.add(M.darkMetal, box(0.03, 0.34, 0.76, [RAD_X, 0.48, 0])); // core
    // fin texture: fine aluminium bars across the core
    for (let i = 0; i < 18; i++) b.add(M.aluminium, box(0.032, 0.004, 0.76, [RAD_X, 0.32 + i * 0.019, 0]));
    for (const s of [1, -1]) b.add(M.hose, rbox(0.05, 0.38, 0.045, [RAD_X, 0.48, s * 0.4], 0.01)); // end tanks
    b.add(M.hose, cyl(0.016, 0.04, 10, 'y', [RAD_X, 0.68, 0.36])); // filler
    // hoses (upper from thermostat, lower to water pump)
    b.add(M.hose, pipe([[FRONT_X + 0.02, 0.7, -0.07], [1.62, 0.72, -0.18], [1.82, 0.66, -0.3], [RAD_X - 0.02, 0.62, -0.38]], 0.02, seg(12), 24));
    b.add(M.hose, pipe([[FRONT_X + 0.08, 0.52, 0.04], [1.65, 0.4, 0.12], [1.82, 0.35, 0.28], [RAD_X - 0.02, 0.34, 0.38]], 0.02, seg(12), 24));
    b.build('radiator', g);
  });
  part('cooling-fan', [0.42, 0.05, 0], 0.1, (g) => {
    const b = new Batch();
    b.add(M.blackPlastic, rbox(0.02, 0.36, 0.7, [RAD_X - 0.035, 0.48, 0], 0.01));
    b.add(M.blackPlastic, lathe([[0.17, -0.025], [0.18, -0.025], [0.18, 0.02], [0.17, 0.02]], seg(32), 'x', [RAD_X - 0.06, 0.48, 0]));
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      b.add(M.blackPlastic, xform(box(0.01, 0.17, 0.012), { p: [RAD_X - 0.07, 0.48 + Math.cos(a) * 0.09, Math.sin(a) * 0.09], r: [-a, 0, 0] }));
    }
    b.add(M.blackPlastic, cyl(0.045, 0.05, seg(20), 'x', [RAD_X - 0.085, 0.48, 0])); // motor
    b.build('fan-shroud', g);
    const fan = new THREE.Group();
    fan.position.set(RAD_X - 0.12, 0.48, 0);
    const fb = new Batch();
    fb.add(M.blackPlastic, cyl(0.035, 0.03, seg(18), 'x', [0, 0, 0]));
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const blade = xform(rbox(0.006, 0.13, 0.05, [0, 0.095, 0], 0.003), { r: [0, 0.45, 0] });
      fb.add(M.blackPlastic, blade.rotateX(a));
    }
    fb.build('fan', fan);
    g.add(fan);
    anim.fan = fan;
  });
  part('intercooler', [0.85, -0.05, 0], 0.05, (g) => {
    const b = new Batch();
    b.add(M.aluminium, box(0.05, 0.13, 0.7, [2.075, 0.305, 0]));
    for (let i = 0; i < 10; i++) b.add(M.darkMetal, box(0.052, 0.005, 0.7, [2.075, 0.25 + i * 0.012, 0]));
    for (const s of [1, -1]) b.add(M.aluminium, rbox(0.055, 0.15, 0.05, [2.075, 0.305, s * 0.375], 0.012));
    b.build('intercooler', g);
  });
  part('charge-pipes', [0.5, 0.2, 0], 0.07, (g) => {
    const b = new Batch();
    const r = 0.026;
    b.add(M.aluminium, pipe([[turbo.x + 0.1, turbo.y + 0.08, turbo.z - 0.02], [turbo.x + 0.16, 0.62, 0.26], [1.62, 0.62, 0.28], [1.86, 0.45, 0.33], [1.99, 0.31, 0.37], [2.05, 0.31, 0.37]], r, seg(14), 40));
    b.add(M.aluminium, pipe([[2.05, 0.31, -0.37], [1.99, 0.31, -0.37], [1.86, 0.45, -0.33], [1.62, 0.62, -0.3], [EX + 0.27, 0.6, -0.29]], r, seg(14), 40));
    b.build('charge-pipes', g);
  });
  part('air-filter', [0.35, 0.35, 0.1], 0.06, (g) => {
    const b = new Batch();
    b.add(M.blackPlastic, rbox(0.2, 0.11, 0.18, [1.8, 0.62, 0.3], 0.025, 3));
    b.add(M.blackPlastic, rbox(0.21, 0.015, 0.19, [1.8, 0.62, 0.3], 0.006));
    b.add(M.blackPlastic, pipe([[1.7, 0.62, 0.3], [1.55, 0.58, 0.31], [turbo.x + 0.22, 0.52, 0.3], [turbo.x + 0.17, turbo.y, turbo.z]], 0.034, seg(14), 24));
    b.build('air-filter', g);
  });

  return anim;
}

/** Egg-shaped cam lobe outline: base circle + lift nose (pointing +X). */
function camLobe(base, lift, n) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const c = Math.cos(a);
    const r = base + lift * Math.pow(Math.max(0, c), 3);
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return pts;
}

/** Sprocket: toothed disc in the YZ plane at local x. */
function gear(r, w, teeth, seg, x) {
  const pts = [];
  const n = teeth * 2;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = i % 2 ? r : r - 0.005;
    pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
  }
  const g = extrude(pts, w, 0);
  g.translate(0, 0, -w / 2).rotateY(Math.PI / 2);
  return g.translate(x, 0, 0);
}

/**
 * Poses pistons and rods for crank angle `theta` (radians, rotation about +X).
 * Slider-crank: pin at (r cos φ, r sin φ) in (y, z); piston pin straight above.
 */
const _m4 = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _qq = new THREE.Quaternion();
const _e = new THREE.Euler();
const _one = new THREE.Vector3(1, 1, 1);
export function poseEngine(anim, theta) {
  if (anim.crank) anim.crank.rotation.x = theta;
  const { pistons, rods } = anim.pistons;
  CYL_X.forEach((x, i) => {
    const a = theta + CYL_PHASE[i];
    const py = Math.cos(a) * STROKE_R;
    const pz = Math.sin(a) * STROKE_R;
    const pinY = CRANK_Y + py + Math.sqrt(ROD_L * ROD_L - pz * pz);
    _m4.compose(_p.set(x, pinY, 0), _qq.identity(), _one);
    pistons.setMatrixAt(i, _m4);
    const beta = Math.atan2(-pz, pinY - (CRANK_Y + py));
    _m4.compose(_p.set(x, CRANK_Y + py, pz), _qq.setFromEuler(_e.set(beta, 0, 0)), _one);
    rods.setMatrixAt(i, _m4);
  });
  pistons.instanceMatrix.needsUpdate = true;
  rods.instanceMatrix.needsUpdate = true;
  for (const c of anim.cams ?? []) c.rotation.x = theta / 2 + c.userData.offset;
  for (const p of anim.pulleys ?? []) p.rotation.x = theta * p.userData.ratio;
}
