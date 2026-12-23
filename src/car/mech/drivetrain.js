import * as THREE from 'three';
import { Batch, cyl, rbox, box, sphere, rod, pipe, lathe } from './build.js';
import { toCar } from './layout.js';
import { buildGearTrain } from './gears.js';

/**
 * Driveline, exhaust, fuel and electrical, per car (all in car space):
 *
 *   flywheel + clutch (manual / automated single clutch), dual-clutch pack (DCT and
 *   Koenigsegg's multi-clutch LST) or torque converter (automatic)
 *   gearbox where the car really has it: behind the engine with a propshaft, rear
 *   transaxle (mid engines, or a front engine with a torque tube), ahead of the
 *   engine (911, Lamborghini V12) or across the car (Revuelto, Huayra)
 *   rear differential + half shafts; for AWD a propshaft to a front differential,
 *   or electric front axles; hybrid motors and batteries; the Nevera's four motors
 *   exhaust from the engine's collectors / turbos to the mufflers and tips
 *   fuel tank and 12 V battery where each layout puts them
 *
 * Returns animation handles: crankSpinners (turn with the crank), props (turn with
 * the rear wheels × ratio), halfShafts ({ pivot, corner }).
 */
export function buildDrivetrain(kit, L, engAnim) {
  const { M, seg, part, anchors } = kit;
  const { spec, car } = L;
  const eng = L.eng;
  const gb = spec.gearbox;
  const anim = { crankSpinners: [], props: [], halfShafts: [], rotors: [], gears: null };
  const across = !!eng?.transverse;
  const d = -L.f; // direction (car x) from the engine's flywheel towards the gearbox
  // a transverse engine's clutch and flywheel sit on its own (turned) crank axis
  const crankHost = (g) => {
    if (!across) return g;
    const host = new THREE.Group();
    host.position.set(eng.x, 0, eng.z);
    host.rotation.y = eng.yaw;
    g.add(host);
    return host;
  };
  const push = (k) => (across ? [0, 0, -k] : [d * k, 0, 0]); // explode along the crank, towards the gearbox
  const RX = car.axleR;
  const FX = car.axleF;
  const wy = car.wheelY;
  const wyF = car.wheelYF ?? wy;

  // -------- spinning helpers --------
  const spinner = (g, x, y, build) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    const b = new Batch();
    build(b);
    b.build(g.name || 'spinner', pivot);
    crankHost(g).add(pivot);
    anim.crankSpinners.push(pivot);
  };
  /**
   * A motor's rotor (magnets round a laminated core) inside its housing, turning about
   * `axis`. 'motor' rotors spin at wheel speed × reduction, 'crank' ones with the engine.
   */
  const rotor = (g, p, axis, r, len, drive = 'motor', dir = 1) => {
    const pivot = new THREE.Group();
    pivot.position.set(...p);
    const b = new Batch();
    b.add(M.steel, cyl(r * 0.92, len * 0.86, seg(24), axis));
    b.add(M.darkMetal, cyl(r * 0.25, len * 1.15, seg(12), axis));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const q = [0, 0, 0];
      const o = [Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95];
      if (axis === 'x') [q[1], q[2]] = o;
      else [q[0], q[1]] = o;
      const bar = axis === 'x' ? box(len * 0.84, r * 0.22, r * 0.22, q) : box(r * 0.22, r * 0.22, len * 0.84, q);
      b.add(i % 2 ? M.spring : M.aluminium, bar);
    }
    b.build('rotor', pivot);
    pivot.traverse((o) => o.isMesh && (o.userData.ghostKeep = true));
    g.add(pivot);
    if (drive === 'crank') anim.crankSpinners.push(pivot);
    else anim.rotors.push({ pivot, axis, dir });
  };
  /** A propshaft A → B (car space) that spins about its own axis. ratio × rear-wheel angle. */
  const prop = (g, A, B, ratio, r = 0.032, name = 'driveshaft') => {
    const a = new THREE.Vector3(...A);
    const bb = new THREE.Vector3(...B);
    const len = a.distanceTo(bb);
    const frame = new THREE.Group();
    frame.position.copy(a);
    frame.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), bb.clone().sub(a).normalize());
    const spin = new THREE.Group();
    const b = new Batch();
    b.add(M.steel, cyl(r, Math.max(0.02, len - 0.1), seg(18), 'x', [len / 2, 0, 0]));
    for (const x of [0.03, len - 0.03]) b.add(M.steel, ujoint(x, r));
    b.build(name, spin);
    frame.add(spin);
    g.add(frame);
    anim.props.push({ spin, ratio });
  };

  // -------- flywheel / clutch / converter (at the engine's flywheel face) --------
  const hasEngine = !!eng;
  const fx = hasEngine ? (across ? -eng.len / 2 : eng.flyX) : 0; // along the crank axis
  const cy = hasEngine ? eng.crankY : wy;
  const frontTransaxle = hasEngine && gb.pos === 'transaxle' && (spec.layout === 'front' || spec.layout === 'front-mid');
  // where the clutch / converter sits: on the engine, or at the front of a rear transaxle (GT-R, V12 Vantage)
  const clutchAtBox = frontTransaxle && (gb.type === 'dct' || gb.type === 'auto');
  const tx0 = frontTransaxle ? RX + 0.62 : fx; // front face of the gearbox case
  const cx = clutchAtBox ? tx0 : fx;
  const cyy = clutchAtBox ? wy + 0.02 : cy;

  if (hasEngine) {
    part('flywheel', push(0.2), 0.36, (g) => {
      spinner(g, fx + d * 0.012, cy, (b) => {
        b.add(M.steel, cyl(0.14, 0.022, seg(36), 'x'));
        b.add(M.steel, cyl(0.147, 0.016, seg(36), 'x', [0, 0, 0], 0.147, true)); // ring gear
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          b.add(M.steel, cyl(0.008, 0.026, 8, 'x', [0, Math.cos(a) * 0.035, Math.sin(a) * 0.035]));
        }
      });
    });
    if (gb.type === 'auto') {
      part('torque-converter', push(0.4), 0.38, (g) => {
        spinner(g, cx + d * 0.09, cyy, (b) => {
          b.add(M.steel, lathe([[0.02, -0.07], [0.09, -0.07], [0.135, -0.04], [0.14, 0], [0.135, 0.04], [0.09, 0.07], [0.02, 0.07]], seg(32), 'x', [0, 0, 0], true));
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2;
            b.add(M.steel, cyl(0.007, 0.02, 8, 'x', [d * -0.075, Math.cos(a) * 0.11, Math.sin(a) * 0.11]));
          }
        });
      });
    } else if (gb.type === 'dct' || gb.type === 'lst') {
      part('dual-clutch', push(0.4), 0.38, (g) => {
        spinner(g, cx + d * 0.07, cyy, (b) => {
          // two concentric wet multi-plate clutches in one drum
          b.add(M.steel, lathe([[0.03, -0.06], [0.13, -0.06], [0.13, 0.06], [0.03, 0.06]], seg(32), 'x'));
          for (let i = 0; i < 7; i++) b.add(M.darkMetal, cyl(0.133, 0.004, seg(32), 'x', [-0.045 + i * 0.015, 0, 0], 0.133, true));
          b.add(M.aluminium, lathe([[0.03, 0.06], [0.09, 0.06], [0.09, 0.1], [0.03, 0.1]], seg(28), 'x'));
          b.add(M.steel, cyl(0.03, 0.2, seg(16), 'x', [d * 0.1, 0, 0])); // concentric input shafts
        });
      });
    } else if (gb.type !== 'single') {
      part('clutch-disc', push(0.33), 0.38, (g) => {
        spinner(g, cx + d * 0.034, cyy, (b) => {
          b.add(spec.engine.code?.includes('ceramic') || gb.name.includes('ceramic') ? M.darkMetal : M.hose, lathe([[0.075, -0.0045], [0.122, -0.0045], [0.122, 0.0045], [0.075, 0.0045], [0.075, -0.0045]], seg(32), 'x'));
          b.add(M.steel, cyl(0.075, 0.003, seg(28), 'x'));
          b.add(M.steel, cyl(0.03, 0.026, seg(16), 'x'));
          if (gb.name.includes('twin-plate')) b.add(M.darkMetal, lathe([[0.075, 0.012], [0.122, 0.012], [0.122, 0.02], [0.075, 0.02]], seg(32), 'x'));
        });
      });
      part('pressure-plate', push(0.48), 0.4, (g) => {
        spinner(g, cx + d * 0.06, cyy, (b) => {
          b.add(M.steel, lathe([[0.06, -0.012], [0.135, -0.012], [0.135, 0.012], [0.06, 0.012], [0.06, -0.012]], seg(36), 'x'));
          for (let i = 0; i < 18; i++) {
            const a = (i / 18) * Math.PI * 2;
            b.add(M.steel, box(0.004, 0.05, 0.012).translate(-0.016, 0.055, 0).rotateX(a));
          }
        });
      });
    }
  }

  // -------- gearbox --------
  const diffY = wy;
  let diffIntegrated = false;
  let rearPropFrom = null; // where a propshaft to the rear diff starts
  let frontPropFrom = null; // where a propshaft to the front diff starts
  /** Lathe along car X starting at x0 and growing in direction dir (±1). */
  const latheX = (profile, x0, y, dir, smooth = false) => {
    const g = lathe(profile, seg(30), 'x', [0, 0, 0], smooth);
    if (dir < 0) g.rotateY(Math.PI);
    return g.translate(x0, y, 0);
  };
  if (hasEngine && gb.pos !== 'none') {
    part('gearbox', across ? [0, 0.04, -0.65] : [d * 0.65, 0.04, 0], 0.4, (g) => {
      const b = new Batch();
      let gt = null; // where the gear cluster sits inside the case
      const caseLen = gb.type === 'auto' ? 0.72 : gb.gears >= 8 ? 0.66 : 0.56;
      if (across) {
        // transaxle on the end of a transverse engine, with the driven axle's
        // differential built in; a four-wheel-drive car takes a propshaft from it
        const fz = eng.z - eng.len / 2; // flywheel face
        const bellEnd = fz - 0.1;
        const zEnd = fz - 0.34;
        b.add(M.aluminium, cyl(0.19, 0.1, seg(30), 'z', [eng.x, cy, fz - 0.05]));
        b.add(M.aluminium, cyl(0.13, 0.24, seg(30), 'z', [eng.x, cy, bellEnd - 0.12]));
        for (let i = 0; i < 4; i++) b.add(M.aluminium, cyl(0.138, 0.012, seg(30), 'z', [eng.x, cy, bellEnd - 0.03 - i * 0.06]));
        const axleX = spec.layout === 'mid' ? RX : FX;
        b.add(M.aluminium, rbox(Math.abs(axleX - eng.x) + 0.18, 0.2, 0.22, [(axleX + eng.x) / 2, wy + 0.02, fz - 0.16], 0.05, 3));
        diffIntegrated = spec.layout === 'mid';
        if (spec.awd === 'prop') {
          if (spec.layout === 'mid') frontPropFrom = [eng.x + 0.16, wy - 0.04, fz - 0.12];
          else rearPropFrom = [eng.x - 0.16, wy - 0.06, fz - 0.14];
        }
        gt = { from: [eng.x, cy, bellEnd], to: [eng.x, cy, zEnd + 0.02], room: 0.11 };
      } else if (gb.pos === 'behind') {
        // conventional: bellhousing + case + tail, propshaft to a rear diff
        b.add(M.aluminium, latheX([[0.2, 0], [0.19, 0.04], [0.13, 0.2], [0.115, 0.2 + caseLen * 0.6], [0.08, 0.2 + caseLen], [0.05, 0.2 + caseLen + 0.1], [0, 0.2 + caseLen + 0.1]], fx, cy - 0.01, d, true));
        for (let i = 0; i < 4; i++) b.add(M.aluminium, cyl(0.122, 0.012, seg(28), 'x', [fx + d * (0.3 + i * 0.1), cy - 0.01, 0]));
        b.add(M.aluminium, rbox(0.1, 0.06, 0.08, [fx + d * 0.42, cy + 0.13, 0], 0.012)); // shifter tower
        b.add(M.darkMetal, rbox(0.06, 0.03, 0.5, [fx + d * (caseLen + 0.05), cy - 0.14, 0], 0.008)); // crossmember
        rearPropFrom = [fx + d * (0.2 + caseLen + 0.1), cy - 0.015, 0];
        gt = { from: [fx + d * 0.24, cy - 0.01, 0], to: [fx + d * (0.2 + caseLen * 0.62), cy - 0.01, 0], room: 0.11 };
      } else if (frontTransaxle) {
        // torque tube from the engine to a gearbox + diff unit at the rear axle
        b.add(M.aluminium, latheX([[0.2, 0], [0.12, 0.12], [0, 0.12]], fx, cy, d));
        b.add(M.aluminium, rod([fx - 0.12, cy - 0.01, 0], [tx0, wy + 0.02, 0], 0.045, seg(16)));
        b.add(M.aluminium, latheX([[0.16, 0], [0.15, 0.1], [0.13, 0.5], [0.1, 0.62], [0, 0.62]], tx0, wy + 0.02, -1, true));
        diffIntegrated = true;
        if (spec.awd === 'prop') frontPropFrom = [tx0 - 0.05, wy - 0.08, 0.13];
        gt = { from: [tx0 - 0.1, wy + 0.02, 0], to: [RX + 0.16, wy + 0.02, 0], room: 0.125 };
      } else if (gb.pos === 'transverse') {
        // short bellhousing, then a gearbox lying across the car behind the engine
        b.add(M.aluminium, latheX([[0.19, 0], [0.12, 0.1], [0, 0.1]], fx, cy, d));
        const bx = RX - 0.06;
        b.add(M.aluminium, rbox(0.3, 0.28, 0.66, [bx, cy, 0], 0.06, 3));
        for (let i = 0; i < 5; i++) b.add(M.aluminium, box(0.31, 0.012, 0.6, [bx, cy - 0.1 + i * 0.05, 0]));
        diffIntegrated = true;
        gt = { from: [bx - 0.07, cy + 0.02, 0.29], to: [bx - 0.07, cy + 0.02, -0.29], room: 0.08 };
      } else if (gb.pos === 'ahead' && spec.layout === 'mid') {
        // Lamborghini V12: gearbox in the tunnel ahead of the engine; a shaft runs back
        // through the sump to the rear diff, another forward to the front diff
        const g0 = fx;
        b.add(M.aluminium, latheX([[0.2, 0], [0.13, 0.16], [0.12, 0.5], [0.09, 0.6], [0, 0.6]], g0, cy, d));
        for (let i = 0; i < 3; i++) b.add(M.aluminium, cyl(0.125, 0.012, seg(28), 'x', [g0 + 0.25 + i * 0.1, cy, 0]));
        rearPropFrom = [g0 + 0.05, cy - 0.16, 0];
        frontPropFrom = [g0 + 0.62, cy - 0.02, 0];
        gt = { from: [g0 + d * 0.18, cy, 0], to: [g0 + d * 0.56, cy, 0], room: 0.115 };
      } else {
        // rear transaxle bolted to a mid engine (or ahead of a rear engine, 911):
        // clutch housing, diff at the axle, gear cluster beyond it
        const x0 = fx;
        const x1 = gb.pos === 'ahead' ? RX + caseLen * 0.85 : RX - caseLen * 0.85;
        const len = Math.abs(x1 - x0);
        b.add(M.aluminium, latheX([[0.2, 0], [0.18, 0.06], [0.14, 0.18], [0.13, len * 0.7], [0.1, len], [0, len]], x0, cy - 0.01, d, true));
        for (let i = 0; i < 4; i++) b.add(M.aluminium, cyl(0.135, 0.012, seg(28), 'x', [x0 + d * (0.3 + i * (len - 0.4) / 3), cy - 0.01, 0]));
        if (gb.type === 'manual') b.add(M.darkMetal, rbox(0.12, 0.08, 0.06, [x0 + d * len * 0.75, cy + 0.15, 0], 0.01)); // shift linkage
        else b.add(M.blackPlastic, rbox(0.16, 0.08, 0.12, [x0 + d * len * 0.7, cy + 0.15, 0.04], 0.015)); // mechatronic unit
        diffIntegrated = true;
        if (spec.awd === 'prop') frontPropFrom = [RX + 0.12, wy - 0.06, 0.16];
        gt = { from: [RX + d * 0.14, cy - 0.01, 0], to: [x1 - d * 0.06, cy - 0.01, 0], room: 0.125 };
      }
      b.build('gearbox', g);
      // the moving gears inside (seen through the ghost cutaway's glass cases)
      if (gt && gb.type !== 'single') anim.gears = buildGearTrain(kit, g, gt, gb);
    });
  }

  // -------- hybrid motor(s) on the engine / gearbox --------
  if (hasEngine && spec.hybrid?.motor) {
    part('electric-motor', [d * 0.2, 0.3, 0.3], 0.3, (g) => {
      const b = new Batch();
      const m = spec.hybrid.motor;
      if (m.includes('between')) {
        // SF90 MGU-K: a thin axial-flux motor sandwiched between engine and gearbox
        b.add(M.aluminium, lathe([[0.06, -0.04], [0.17, -0.04], [0.18, -0.03], [0.18, 0.03], [0.17, 0.04], [0.06, 0.04]], seg(36), 'x', [fx + d * 0.24, cy, 0]));
        for (let i = 0; i < 18; i++) {
          const a = (i / 18) * Math.PI * 2;
          b.add(M.aluminium, box(0.07, 0.006, 0.012, [fx + d * 0.24, cy + Math.cos(a) * 0.183, Math.sin(a) * 0.183]));
        }
        b.add(M.spring, cyl(0.012, 0.12, 8, 'z', [fx + d * 0.24, cy + 0.17, 0.08])); // HV cable gland (orange)
        rotor(g, [fx + d * 0.24, cy, 0], 'x', 0.15, 0.05, 'crank');
      } else if (m.includes('engine')) {
        const p = toCar(L, [0, 0.05, -(eng.width / 2 + 0.07)]);
        b.add(M.aluminium, cyl(0.085, 0.24, seg(28), 'x', p));
        b.add(M.spring, rod([p[0], p[1] + 0.08, p[2]], [p[0] + 0.1, p[1] + 0.2, p[2] + 0.05], 0.012, 8));
      } else if (m.includes('top')) {
        b.add(M.aluminium, cyl(0.09, 0.3, seg(28), 'z', [RX - 0.06, cy + 0.24, 0]));
        b.add(M.spring, rod([RX - 0.06, cy + 0.3, 0.12], [RX + 0.2, cy + 0.32, 0.2], 0.012, 8));
      } else {
        // on the gearbox side (LaFerrari HY-KERS)
        b.add(M.aluminium, cyl(0.09, 0.26, seg(28), 'x', [fx + d * 0.45, cy - 0.02, 0.24]));
        b.add(M.spring, rod([fx + d * 0.45, cy + 0.06, 0.24], [fx + d * 0.2, cy + 0.2, 0.3], 0.012, 8));
      }
      b.build('electric-motor', g);
    });
  }

  // -------- rear differential + half shafts --------
  const corners = anchors.corners;
  const halfShafts = (axleX, y, innerZ, ids, explodeX) => {
    part('half-shaft', [explodeX, 0, 0], 0.5, (g) => {
      for (const id of ids) {
        const c = corners[id];
        const s = c.side;
        const outer = Math.abs(c.group.position.z) - 0.13;
        const pivot = new THREE.Group();
        pivot.position.set(axleX, y, 0);
        const b = new Batch();
        const zi = innerZ;
        b.add(M.steel, cyl(0.014, outer - zi, seg(12), 'z', [0, 0, s * (zi + outer) / 2]));
        for (const a of [zi + 0.03, outer - 0.11]) {
          const pr = [];
          for (let i = 0; i <= 8; i++) pr.push([0.024 + 0.012 * (i % 2), i * 0.01]);
          b.add(M.hose, lathe(pr, seg(14), 'z', [0, 0, s > 0 ? a : -(a + 0.08)], true));
        }
        b.add(M.steel, cyl(0.04, 0.04, seg(16), 'z', [0, 0, s * (zi + 0.01)]));
        b.add(M.steel, cyl(0.04, 0.04, seg(16), 'z', [0, 0, s * (outer - 0.005)]));
        b.build('half-shaft', pivot);
        g.add(pivot);
        anim.halfShafts.push({ pivot, corner: c });
      }
    });
  };
  const diffCase = (b, x, y, pinionDir) => {
    b.add(M.castIron, lathe([[0, -0.11], [0.06, -0.105], [0.11, -0.06], [0.125, 0], [0.11, 0.06], [0.06, 0.105], [0, 0.11]], seg(26), 'z', [x, y, 0], true));
    if (pinionDir) b.add(M.castIron, latheX([[0.04, 0], [0.065, 0], [0.05, 0.13], [0.045, 0.13]], x + pinionDir * 0.1, y, pinionDir, true));
    for (const s of [1, -1]) b.add(M.castIron, cyl(0.05, 0.05, seg(18), 'z', [x, y, s * 0.13]));
  };
  const electricRear = spec.awd === 'motors';
  if (!electricRear) {
    part('differential', [-0.1, -0.12, 0], 0.45, (g) => {
      const b = new Batch();
      diffCase(b, RX, diffY, diffIntegrated ? 0 : 1);
      if (!diffIntegrated) {
        b.add(M.aluminium, cyl(0.1, 0.03, seg(26), 'x', [RX - 0.105, diffY, 0])); // rear cover
        for (let i = 0; i < 5; i++) b.add(M.aluminium, box(0.03, 0.006, 0.17, [RX - 0.13, diffY - 0.06 + i * 0.03, 0]));
      }
      b.build('differential', g);
    });
    halfShafts(RX, diffY, 0.155, ['RR', 'RL'], 0);
  }
  if (rearPropFrom) {
    part('driveshaft', [0, -0.22, 0], 0.42, (g) => prop(g, rearPropFrom, [RX + 0.24, diffY + 0.005, 0], spec.reversed && !across ? -3.4 : 3.4));
  }

  // -------- front axle drive --------
  if (spec.drive === 'AWD') {
    if (spec.awd === 'prop') {
      part('front-differential', [0.1, -0.12, 0], 0.45, (g) => {
        const b = new Batch();
        const inBox = across && spec.layout !== 'mid'; // inside the transverse gearbox
        diffCase(b, FX, wyF, inBox ? 0 : -1);
        if (!inBox) b.add(M.aluminium, cyl(0.09, 0.05, seg(24), 'x', [FX + 0.09, wyF, 0])); // viscous / multi-plate coupling
        b.build('front-differential', g);
      });
      if (!(across && spec.layout !== 'mid')) {
        const from = frontPropFrom ?? [RX + 0.3, wy - 0.06, 0.16];
        part('driveshaft', [0, -0.25, 0.1], 0.42, (g) => prop(g, from, [FX - 0.24, wyF, 0], -3.4, 0.028));
      }
      halfShafts(FX, wyF, 0.155, ['FR', 'FL'], 0);
    } else {
      // electric front axle: one motor per front wheel (torque vectoring)
      // one motor per wheel, or a single motor + reduction gear + open differential
      // in the middle of the axle (918 front axle, Tesla Roadster front)
      const motors = (axleX, y, ids, explodeX, count = 2) => {
        part('electric-motor', [explodeX, 0.15, 0], 0.35, (g) => {
          const b = new Batch();
          if (count === 1) {
            b.add(M.aluminium, cyl(0.1, 0.2, seg(28), 'z', [axleX, y, -0.06]));
            for (let i = 0; i < 12; i++) {
              const a = (i / 12) * Math.PI * 2;
              b.add(M.aluminium, box(0.008, 0.008, 0.18, [axleX + Math.cos(a) * 0.103, y + Math.sin(a) * 0.103, -0.06]));
            }
            b.add(M.aluminium, rbox(0.24, 0.24, 0.12, [axleX - 0.03, y + 0.02, 0.1], 0.03)); // reduction gear + differential
            b.add(M.spring, rod([axleX, y + 0.1, -0.06], [axleX - 0.12, y + 0.18, -0.12], 0.011, 8)); // HV cables
            b.build('electric-motor', g);
            rotor(g, [axleX, y, -0.06], 'z', 0.075, 0.17);
            return;
          }
          for (const s of [1, -1]) {
            b.add(M.aluminium, cyl(0.085, 0.17, seg(28), 'z', [axleX, y, s * 0.14]));
            for (let i = 0; i < 10; i++) {
              const a = (i / 10) * Math.PI * 2;
              b.add(M.aluminium, box(0.008, 0.008, 0.15, [axleX + Math.cos(a) * 0.088, y + Math.sin(a) * 0.088, s * 0.14]));
            }
            b.add(M.aluminium, rbox(0.2, 0.2, 0.08, [axleX - 0.04, y + 0.02, s * 0.27], 0.03)); // reduction gear
            b.add(M.spring, rod([axleX, y + 0.08, s * 0.1], [axleX - 0.1, y + 0.16, s * 0.05], 0.011, 8)); // HV cables
          }
          b.build('electric-motor', g);
          for (const s of [1, -1]) rotor(g, [axleX, y, s * 0.14], 'z', 0.062, 0.14, 'motor', s);
        });
        halfShafts(axleX, y, count === 1 ? 0.17 : 0.31, ids, 0);
      };
      motors(FX, wyF, ['FR', 'FL'], 0.25, spec.frontMotors ?? 2);
      if (electricRear) {
        motors(RX, wy, ['RR', 'RL'], -0.25, spec.rearMotors ?? 2);
        part('gearbox', [0, 0.1, 0], 0.4, (g) => {
          const b = new Batch();
          for (const [x, y] of [[FX, wyF], [RX, wy]]) b.add(M.aluminium, rbox(0.12, 0.18, 0.2, [x + 0.12 * Math.sign(-x), y, 0], 0.03));
          b.build('gearbox', g);
        });
      }
    }
  }

  // -------- high-voltage battery + inverter --------
  const bp = spec.hybrid?.batteryPos;
  if (bp) {
    part('hv-battery', [0, -0.25, 0], 0.4, (g) => {
      const b = new Batch();
      const yb = 0.17;
      const add = (x0, x1, w, h, y = yb) => {
        b.add(M.darkMetal, rbox(Math.abs(x1 - x0), h, w, [(x0 + x1) / 2, y + h / 2, 0], 0.015));
        // module seams
        const n = Math.max(2, Math.round(Math.abs(x1 - x0) / 0.12));
        for (let i = 1; i < n; i++) b.add(M.aluminium, box(0.006, h + 0.004, w + 0.004, [Math.min(x0, x1) + (i * Math.abs(x1 - x0)) / n, y + h / 2, 0]));
      };
      const engFront = hasEngine ? eng.x + eng.len / 2 + (spec.reversed ? 0.6 : 0) : RX + 0.9;
      if (bp === 'h-pack') {
        add(FX - 0.45, RX + 0.95, 0.36, 0.22, 0.12); // spine down the tunnel
        b.add(M.darkMetal, rbox(0.32, 0.3, 1.1, [RX + 0.75, 0.12 + 0.15, 0], 0.02)); // cross-pack behind the seats
        b.add(M.darkMetal, rbox(0.28, 0.14, 0.95, [FX - 0.55, 0.12 + 0.07, 0], 0.02)); // cross-pack under the footwell
      } else if (bp === 'tunnel') add(FX - 0.55, engFront + 0.35, 0.26, 0.2);
      else if (bp === 'floor') b.add(M.darkMetal, rbox(0.55, 0.08, 1.0, [engFront + 0.4, yb + 0.04, 0], 0.015));
      else add(engFront + 0.1, engFront + 0.42, 0.9, 0.24);
      b.build('hv-battery', g);
    });
    part('inverter', [0, 0.35, -0.3], 0.3, (g) => {
      const b = new Batch();
      const x = bp === 'h-pack' ? RX + 0.6 : (hasEngine ? eng.x + eng.len / 2 : RX) + 0.15;
      b.add(M.aluminium, rbox(0.22, 0.09, 0.3, [x, 0.52, -0.25], 0.02));
      for (let i = 0; i < 6; i++) b.add(M.aluminium, box(0.2, 0.012, 0.004, [x, 0.575, -0.36 + i * 0.04]));
      b.add(M.spring, pipe([[x, 0.5, -0.1], [x - 0.1, 0.35, 0], [x - 0.2, 0.3, 0.1]], 0.011, 8, 10));
      if (bp === 'h-pack') b.add(M.aluminium, rbox(0.22, 0.09, 0.3, [FX - 0.25, 0.5, -0.25], 0.02));
      b.build('inverter', g);
    });
  }

  // -------- exhaust --------
  if (hasEngine) {
    const cols = (engAnim.collectors ?? []).map((p) => toCar(L, p));
    const rearX = car.rear;
    const front = spec.layout === 'front' || spec.layout === 'front-mid';
    const rearEngine = spec.layout === 'rear';
    const mx = rearEngine ? Math.max(rearX + 0.2, eng.x - L.f * 0) - 0.0 : Math.max(rearX + 0.3, RX - 0.45);
    const my = rearEngine ? eng.crankY - 0.12 : front ? 0.27 : wy + 0.14;
    const muffX = rearEngine ? rearX + 0.22 : mx;
    const hasCat = spec.cat !== 'none' && spec.cat !== 'unknown';
    const silencer = spec.silencer !== false;
    const cats = [];
    const downpipes = []; // collector → the point the main pipe starts from
    for (const c of cols) {
      const s = Math.sign(c[2] || 1);
      const z = s * 0.2;
      const cat = front ? [c[0] - 0.35, 0.22, z] : rearEngine ? [c[0] - 0.12, c[1] - 0.05, c[2]] : [c[0] - 0.2, c[1], c[2]];
      downpipes.push([c, [c[0] - 0.05, (c[1] + cat[1]) / 2, (c[2] + cat[2]) / 2], [cat[0] + 0.14, cat[1], cat[2]]]);
      cats.push([cat[0] - 0.12, cat[1], cat[2]]);
    }
    if (hasCat) {
      part('catalytic-converter', [0, -0.12, 0.25], 0.32, (g) => {
        const b = new Batch();
        downpipes.forEach((pts, i) => {
          b.add(M.exhaust, pipe(pts, 0.028, seg(12), 14));
          b.add(M.steel, lathe([[0.032, 0], [0.06, 0.04], [0.06, 0.2], [0.032, 0.24]], seg(20), 'x', cats[i], true));
        });
        b.build('catalytic-converter', g);
      });
    }
    const tips = (spec.engine.cyl ?? 4) >= 8 || spec.engine.kind === 'flat' ? [0.42, 0.3] : [0.38];
    const half = Math.min(0.48, car.halfWidth - 0.35);
    const tailpipes = (b) => {
      for (const s of [1, -1]) {
        for (const z of tips) {
          const zz = Math.min(z, half + 0.02);
          b.add(M.exhaust, pipe([[muffX - 0.04, my, s * zz], [rearX + 0.06, my, s * zz]], 0.034, seg(12), 4));
          b.add(M.steel, lathe([[0.034, 0], [0.042, 0], [0.042, 0.09], [0.038, 0.09]], seg(16), 'x', [rearX - 0.02, my, s * zz]));
        }
      }
    };
    part('exhaust-pipes', [0, -0.16, 0.1], 0.36, (g) => {
      const b = new Batch();
      if (!hasCat) for (const [i, pts] of downpipes.entries()) b.add(M.exhaust, pipe([...pts, cats[i]], 0.028, seg(12), 20));
      if (!silencer) tailpipes(b);
      for (const c of cats) {
        const s = Math.sign(c[2] || 1);
        const end = [muffX + 0.06, my, s * 0.36];
        const pts = front
          ? [c, [c[0] - 0.4, 0.19, c[2]], [(c[0] + RX) / 2, 0.19, c[2]], [RX + 0.4, 0.2, c[2]], [end[0] + 0.15, my, end[2]], end]
          : [c, [(c[0] + end[0]) / 2, (c[1] + end[1]) / 2, (c[2] + end[2]) / 2], end];
        b.add(M.exhaust, pipe(pts, 0.026, seg(10), front ? 50 : 16));
        if (front) b.add(M.steel, lathe([[0.03, 0], [0.055, 0.05], [0.055, 0.28], [0.03, 0.33]], seg(18), 'x', [(c[0] + RX) / 2 - 0.16, 0.19, c[2]], true));
      }
      b.build('exhaust-pipes', g);
    });
    if (silencer) part('muffler', [-0.45, -0.05, 0], 0.4, (g) => {
      const b = new Batch();
      const m = lathe([[0, -half], [0.05, -half], [0.075, -half + 0.03], [0.075, half - 0.03], [0.05, half], [0, half]], seg(26), 'z', [0, 0, 0], true);
      m.scale(1, 0.8, 1).translate(muffX, my, 0);
      b.add(M.steel, m);
      tailpipes(b);
      b.build('muffler', g);
    });
  }

  // -------- fuel tank + 12 V battery --------
  if (hasEngine) {
    part('fuel-tank', [0, -0.06, -0.45], 0.45, (g) => {
      const b = new Batch();
      if (spec.layout === 'rear' || spec.tank === 'front') {
        // 911 (and the Miura): tank in the nose, ahead of the footwell
        b.add(M.blackPlastic, rbox(0.38, 0.2, 0.8, [FX - 0.12, wyF - 0.02, 0], 0.05, 3));
      } else if (spec.tank === 'sills') {
        // GT40: the tanks fill the sills on either side of the cockpit
        const z = Math.min(0.7, car.halfWidth - 0.24);
        for (const s of [1, -1]) b.add(M.blackPlastic, rbox((FX - RX) * 0.55, 0.16, 0.2, [(FX + RX) / 2, wy, s * z], 0.06, 3));
      } else if (spec.tank === 'sides') {
        // F50: a tank on each side of the engine
        for (const s of [1, -1]) b.add(M.blackPlastic, rbox(0.5, 0.3, 0.2, [eng.x, wy + 0.08, s * Math.min(car.halfWidth - 0.28, eng.width / 2 + 0.2)], 0.06, 3));
      } else if (spec.layout === 'mid') {
        // behind the seats, between cabin and engine (split saddle tanks)
        const x = across ? eng.x + eng.width / 2 + 0.16 : spec.reversed ? eng.x + eng.len / 2 + 0.72 : eng.x + eng.len / 2 + 0.16;
        for (const s of [1, -1]) b.add(M.blackPlastic, rbox(0.24, 0.36, 0.42, [x, wy + 0.1, s * 0.27], 0.05, 3));
        b.add(M.blackPlastic, rbox(0.18, 0.12, 0.2, [x, wy - 0.02, 0], 0.03));
      } else {
        // under the rear seat, ahead of the rear axle (saddle over the propshaft)
        b.add(M.blackPlastic, rbox(0.42, 0.16, 0.44, [RX + 0.42, 0.29, -0.3], 0.04, 3));
        b.add(M.blackPlastic, rbox(0.42, 0.16, 0.44, [RX + 0.42, 0.29, 0.3], 0.04, 3));
        b.add(M.blackPlastic, rbox(0.3, 0.06, 0.24, [RX + 0.42, 0.42, 0], 0.025));
      }
      b.build('fuel-tank', g);
    });
  }
  // a Formula 1 car has no starter motor, so no starter battery to show
  if (spec.type !== 'f1') part('battery', [0, 0.55, 0], 0.3, (g) => {
    const b = new Batch();
    const p = spec.layout === 'front' || spec.layout === 'front-mid' ? [car.rear + 0.45, wy + 0.12, -0.4] : [FX + 0.35, wyF + 0.08, -0.32];
    b.add(M.blackPlastic, rbox(0.25, 0.18, 0.17, p, 0.012));
    b.add(M.steel, cyl(0.01, 0.02, 10, 'y', [p[0] + 0.09, p[1] + 0.1, p[2] - 0.055]));
    b.add(M.steel, cyl(0.01, 0.02, 10, 'y', [p[0] + 0.09, p[1] + 0.1, p[2] + 0.055]));
    b.build('battery', g);
  });

  return anim;
}

/** Universal joint (two yokes + cross) at local x along a shaft on +X. */
function ujoint(x, r) {
  const b = new Batch();
  const tmp = new THREE.MeshBasicMaterial();
  const k = r / 0.034;
  b.add(tmp,
    cyl(0.009 * k, 0.075 * k, 8, 'y', [x, 0, 0]),
    cyl(0.009 * k, 0.075 * k, 8, 'z', [x, 0, 0]),
    sphere(0.016 * k, [x, 0, 0], 10),
    box(0.03, 0.012 * k, 0.07 * k, [x - 0.015, 0, 0]),
    box(0.03, 0.07 * k, 0.012 * k, [x + 0.015, 0, 0]),
  );
  return b.build('uj').children[0].geometry;
}
