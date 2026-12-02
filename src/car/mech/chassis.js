import * as THREE from 'three';
import { DIM, CORNERS } from '../dimensions.js';
import { Batch, cyl, rbox, sphere, rod, pipe, lathe, extrude, coil, ringSector } from './build.js';

/**
 * Chassis structure, steering, suspension and brakes.
 *
 * Suspension: double wishbone at the front, multi-link at the rear (two
 * wishbones + toe link), coil-over dampers, anti-roll bars front and rear.
 *
 * Parts that must follow the wheel live in the corner anchors:
 *   corner.steer  → knuckle (upright), caliper, pads   (steers, never spins)
 *   corner.spin   → brake disc, wheel hub               (spins with the wheel)
 * Corner-local frame: +Z points OUT of the car on both sides; local +X is forward on
 * the right and rearward on the left (the left corners are rotated 180° about Y).
 */
const Y_LOWER = 0.19; // lower ball joint / arm height
const Y_UPPER = 0.54;
const BJ_LOWER_Z = DIM.track / 2 - 0.12;
const BJ_UPPER_Z = DIM.track / 2 - 0.15;

export function buildChassis({ M, seg, part, anchors }) {
  const anim = {};
  const FX = DIM.axleFrontX;
  const RX = DIM.axleRearX;

  // ---------------- crash structure ----------------
  part('crash-rails', [0, 0.2, 0], 0.5, (g) => {
    const b = new Batch();
    for (const s of [1, -1]) {
      b.add(M.steel, rbox(1.1, 0.1, 0.06, [1.55, 0.41, s * 0.47], 0.01));
      b.add(M.steel, rbox(0.3, 0.08, 0.06, [-1.92, 0.42, s * 0.5], 0.01));
    }
    b.build('crash-rails', g);
  });
  part('bumper-beam', [0.45, 0.3, 0], 0.55, (g) => {
    const b = new Batch();
    b.add(M.aluminium, curvedBeam(2.15, 0.45, 1.25, 0.1, 0.05, 0.06, seg));
    for (const s of [1, -1]) b.add(M.aluminium, rbox(0.1, 0.08, 0.07, [2.1, 0.43, s * 0.47], 0.01)); // crash cans
    b.build('bumper-beam', g);
  });
  part('bumper-beam', [-0.45, 0.3, 0], 0.55, (g) => {
    const b = new Batch();
    b.add(M.aluminium, curvedBeam(-2.09, 0.45, 1.2, 0.09, 0.05, -0.05, seg));
    for (const s of [1, -1]) b.add(M.aluminium, rbox(0.08, 0.07, 0.07, [-2.05, 0.43, s * 0.5], 0.01));
    b.build('bumper-beam', g);
  });

  // ---------------- subframes ----------------
  part('front-subframe', [0, -0.28, 0], 0.45, (g) => {
    const b = new Batch();
    for (const s of [1, -1]) {
      b.add(M.darkMetal, rbox(0.6, 0.05, 0.06, [FX, 0.2, s * 0.3], 0.01));
      b.add(M.darkMetal, rod([FX - 0.25, 0.22, s * 0.3], [FX - 0.25, 0.37, s * 0.45], 0.022, 8)); // towers to rails
      b.add(M.darkMetal, rod([FX + 0.25, 0.22, s * 0.3], [FX + 0.25, 0.37, s * 0.45], 0.022, 8));
    }
    b.add(M.darkMetal, rbox(0.06, 0.05, 0.66, [FX - 0.25, 0.2, 0], 0.01));
    b.add(M.darkMetal, rbox(0.06, 0.05, 0.66, [FX + 0.22, 0.2, 0], 0.01));
    b.build('front-subframe', g);
  });
  part('rear-subframe', [0, -0.3, 0], 0.5, (g) => {
    const b = new Batch();
    for (const s of [1, -1]) {
      b.add(M.darkMetal, rbox(0.55, 0.05, 0.06, [RX, 0.24, s * 0.34], 0.01));
      for (const dx of [-0.25, 0.25]) b.add(M.darkMetal, rod([RX + dx, 0.25, s * 0.34], [RX + dx, 0.4, s * 0.42], 0.022, 8));
    }
    b.add(M.darkMetal, rbox(0.06, 0.05, 0.74, [RX + 0.2, 0.24, 0], 0.01));
    b.add(M.darkMetal, rbox(0.06, 0.05, 0.74, [RX - 0.2, 0.24, 0], 0.01));
    b.build('rear-subframe', g);
  });

  // ---------------- anti-roll bars ----------------
  part('anti-roll-bar', [0, -0.15, 0], 0.5, (g) => {
    const b = new Batch();
    for (const [x, dir] of [[FX + 0.27, -1], [RX - 0.27, 1]]) {
      const y = 0.29;
      b.add(M.spring, pipe([
        [x + dir * 0.17, y, -0.5], [x + dir * 0.02, y, -0.44], [x, y, -0.36],
        [x, y, 0.36], [x + dir * 0.02, y, 0.44], [x + dir * 0.17, y, 0.5],
      ], 0.011, seg(10), 40));
      for (const s of [1, -1]) {
        b.add(M.steel, cyl(0.02, 0.03, 10, 'z', [x, y, s * 0.3])); // bushes
        b.add(M.steel, rod([x + dir * 0.17, y, s * 0.5], [x + dir * 0.17, Y_LOWER + 0.02, s * 0.52], 0.007, 6)); // drop links
        b.add(M.steel, sphere(0.012, [x + dir * 0.17, y, s * 0.5], 8));
      }
    }
    b.build('anti-roll-bar', g);
  });

  // ---------------- steering ----------------
  const rackX = FX - 0.23;
  const rackY = 0.27;
  part('steering-rack', [0, -0.12, 0], 0.4, (g) => {
    const b = new Batch();
    b.add(M.aluminium, cyl(0.028, 0.62, seg(18), 'z', [rackX, rackY, -0.02]));
    b.add(M.aluminium, cyl(0.035, 0.1, seg(18), 'y', [rackX, rackY + 0.04, -0.25])); // pinion housing
    for (const s of [1, -1]) {
      const prof = [];
      for (let i = 0; i <= 10; i++) prof.push([0.019 + 0.009 * (i % 2), i * 0.008]);
      b.add(M.hose, lathe(prof, seg(14), 'z', [rackX, rackY, s > 0 ? 0.29 : -0.37], true)); // boots
      b.add(M.aluminium, rod([rackX, rackY, s * 0.37], [FX - 0.14, rackY + 0.01, s * (BJ_LOWER_Z - 0.03)], 0.01, 8)); // tie rods
      b.add(M.aluminium, sphere(0.016, [FX - 0.14, rackY + 0.01, s * (BJ_LOWER_Z - 0.03)], 10));
    }
    b.build('steering-rack', g);
  });
  part('steering-shaft', [-0.15, 0.15, 0], 0.35, (g) => {
    const b = new Batch();
    const pts = [[rackX, rackY + 0.09, -0.25], [rackX - 0.12, 0.45, -0.31], [0.82, 0.62, -0.37]];
    b.add(M.steel, rod(pts[0], pts[1], 0.011, 10));
    b.add(M.steel, rod(pts[1], pts[2], 0.013, 10));
    b.add(M.steel, sphere(0.02, pts[1], 10));
    b.add(M.steel, sphere(0.018, pts[0], 10));
    b.add(M.steel, lathe([[0.02, 0], [0.045, 0.02], [0.045, 0.04], [0.02, 0.06]], seg(16), 'x', [0.92, 0.585, -0.35], true)); // firewall grommet
    b.build('steering-shaft', g);
  });

  // ---------------- brake booster + master cylinder ----------------
  part('brake-booster', [0.1, 0.3, -0.25], 0.15, (g) => {
    const b = new Batch();
    const p = [1.0, 0.6, -0.42];
    b.add(M.darkMetal, lathe([[0, -0.04], [0.07, -0.04], [0.095, -0.025], [0.095, 0.025], [0.07, 0.04], [0, 0.04]], seg(28), 'x', p, true));
    b.add(M.aluminium, cyl(0.025, 0.16, seg(16), 'x', [p[0] + 0.12, p[1], p[2]]));
    b.add(M.aluminium, rbox(0.08, 0.05, 0.06, [p[0] + 0.12, p[1] + 0.05, p[2]], 0.012)); // fluid reservoir
    b.add(M.darkMetal, cyl(0.016, 0.015, 10, 'y', [p[0] + 0.12, p[1] + 0.08, p[2]]));
    // brake lines heading down to the corners
    const mc = [p[0] + 0.15, p[1] - 0.02, p[2]];
    b.add(M.aluminium, pipe([mc, [1.25, 0.45, -0.5], [FX - 0.05, 0.4, -0.62]], 0.004, 5, 16));
    b.add(M.aluminium, pipe([mc, [1.02, 0.74, -0.25], [1.01, 0.74, 0.3], [1.2, 0.47, 0.5], [FX - 0.05, 0.4, 0.62]], 0.004, 5, 40));
    b.build('brake-booster', g);
  });

  // ---------------- suspension (car space, one set per corner) ----------------
  for (const c of CORNERS) {
    const s = c.side;
    const x = c.x;
    const rear = !c.front;
    const lowerBJ = [x, Y_LOWER, s * BJ_LOWER_Z];
    const upperBJ = [x, Y_UPPER, s * BJ_UPPER_Z];
    const delay = 0.5;

    part('lower-control-arm', [0, -0.06, s * 0.25], delay, (g) => {
      const b = new Batch();
      const inner = rear ? 0.34 : 0.3;
      const pF = [x + 0.15, Y_LOWER, s * inner];
      const pR = [x - 0.15, Y_LOWER, s * inner];
      b.add(M.darkMetal, rod(pF, lowerBJ, 0.016, 10), rod(pR, lowerBJ, 0.016, 10));
      b.add(M.darkMetal, rod([x + 0.075, Y_LOWER, s * (inner + 0.03)], [x - 0.075, Y_LOWER, s * (inner + 0.03)], 0.012, 8));
      for (const p of [pF, pR]) b.add(M.darkMetal, cyl(0.028, 0.05, seg(14), 'x', p));
      b.add(M.darkMetal, sphere(0.025, lowerBJ, 12));
      b.add(M.darkMetal, rbox(0.08, 0.02, 0.08, [x, Y_LOWER + 0.02, s * (BJ_LOWER_Z - 0.08)], 0.006)); // spring seat
      b.build('lower-control-arm', g);
    });

    part('upper-control-arm', [0, 0.18, s * 0.28], delay, (g) => {
      const b = new Batch();
      const inner = 0.42;
      const pF = [x + 0.13, Y_UPPER + 0.01, s * inner];
      const pR = [x - 0.13, Y_UPPER + 0.01, s * inner];
      b.add(M.aluminium, rod(pF, upperBJ, 0.013, 10), rod(pR, upperBJ, 0.013, 10));
      for (const p of [pF, pR]) b.add(M.aluminium, cyl(0.022, 0.04, seg(12), 'x', p));
      b.add(M.aluminium, sphere(0.02, upperBJ, 10));
      b.build('upper-control-arm', g);
    });

    if (rear) {
      part('toe-link', [-0.05, 0, s * 0.3], delay, (g) => {
        const b = new Batch();
        const a = [x - 0.2, 0.3, s * 0.34];
        const e = [x - 0.15, 0.3, s * (BJ_LOWER_Z - 0.01)];
        b.add(M.steel, rod(a, e, 0.01, 8));
        b.add(M.steel, cyl(0.02, 0.035, 10, 'x', a));
        b.add(M.steel, sphere(0.016, e, 8));
        b.build('toe-link', g);
      });
    }

    part('coilover', [0, 0.38, s * 0.12], delay - 0.05, (g) => {
      const lower = new THREE.Vector3(x, Y_LOWER + 0.03, s * (BJ_LOWER_Z - 0.08));
      const top = new THREE.Vector3(x, 0.68, s * 0.5);
      const len = lower.distanceTo(top);
      const b = new Batch();
      b.add(M.darkMetal, cyl(0.026, len * 0.52, seg(18), 'y', [0, len * 0.26 + 0.02, 0])); // damper body
      b.add(M.darkMetal, cyl(0.009, len * 0.4, 10, 'y', [0, len * 0.66, 0])); // piston rod
      b.add(M.darkMetal, cyl(0.016, 0.06, 10, 'y', [0, len * 0.76, 0])); // bump stop
      b.add(M.spring, cyl(0.055, 0.01, seg(22), 'y', [0, len * 0.18, 0])); // lower perch
      b.add(M.spring, cyl(0.055, 0.012, seg(22), 'y', [0, len * 0.86, 0])); // upper perch
      b.add(M.spring, coil(0.047, 0.0075, 6.5, len * 0.67, seg(8), Math.round(18 * Math.max(0.7, seg(10) / 10))).translate(0, len * 0.185, 0));
      b.add(M.darkMetal, cyl(0.045, 0.03, seg(20), 'y', [0, len, 0])); // top mount
      b.add(M.darkMetal, cyl(0.02, 0.03, 10, 'x', [0, 0.0, 0])); // lower eye bush
      const geo = b.build('coilover');
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(lower).normalize());
      for (const m of [...geo.children]) {
        m.geometry.applyQuaternion(q).translate(lower.x, lower.y, lower.z);
        m.geometry.computeBoundingSphere();
        g.add(m);
      }
    });
  }

  // ---------------- corner parts in the wheel anchors ----------------
  const discGeo = new Batch();
  discGeo.add(M.brakeDisc, lathe([[0.09, -0.025], [0.17, -0.025], [0.17, 0.005], [0.09, 0.005], [0.09, -0.025]], seg(48), 'z'));
  // cross-drilled holes (dark dots on the outer face)
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2 + (i % 2) * 0.05;
    const r = i % 2 ? 0.145 : 0.12;
    discGeo.add(M.darkMetal, cyl(0.0045, 0.032, 6, 'z', [Math.cos(a) * r, Math.sin(a) * r, -0.01]));
  }
  // hat
  discGeo.add(M.brakeDisc, lathe([[0.083, 0.005], [0.083, 0.045], [0.035, 0.045], [0.035, 0.038], [0.076, 0.038], [0.076, 0.005]], seg(40), 'z'));
  const discTemplate = discGeo.build('brake-disc');

  const hubB = new Batch();
  hubB.add(M.steel, lathe([[0, 0.03], [0.07, 0.03], [0.07, 0.042], [0.03, 0.042], [0.03, 0.065], [0, 0.065]], seg(28), 'z'));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    hubB.add(M.steel, cyl(0.007, 0.05, 8, 'z', [Math.cos(a) * 0.056, Math.sin(a) * 0.056, 0.06]));
  }
  const hubTemplate = hubB.build('wheel-hub');

  for (const c of CORNERS) {
    const corner = anchors.corners[c.id];
    const s = c.side;
    const back = -s; // local x pointing to the rear of the car

    // ---- knuckle / upright (steers) ----
    part('knuckle', [0, 0, -0.58], 0.3, (g) => {
      const b = new Batch();
      const lo = [0, Y_LOWER - DIM.wheelRadius, -0.12];
      const up = [0, Y_UPPER - DIM.wheelRadius, -0.15];
      const hub = [0, 0, -0.085];
      b.add(M.aluminium, rod(lo, hub, 0.024, 10), rod(hub, up, 0.02, 10));
      b.add(M.aluminium, lathe([[0, -0.02], [0.06, -0.02], [0.06, 0.03], [0, 0.03]], seg(24), 'z', [0, 0, -0.11]));
      b.add(M.aluminium, rod(hub, [back * (c.front ? 0.14 : 0.15), c.front ? -0.06 : -0.04, -0.12], 0.014, 8)); // steering / toe arm
      // caliper mounting ears
      const ca = back < 0 ? Math.PI - 0.35 : 0.35;
      b.add(M.aluminium, rod(hub, [Math.cos(ca) * 0.14, Math.sin(ca) * 0.14, -0.06], 0.012, 8));
      b.build('knuckle', g);
    }, corner.steer);

    // ---- caliper + pads (steer, sit at the rear of the disc) ----
    const ang = back < 0 ? Math.PI - 0.35 : 0.35; // angle of the caliper centre in local XY
    const span = c.front ? 0.62 : 0.5;
    part('brake-caliper', [0, 0.1, -0.22], 0.2, (g) => {
      const b = new Batch();
      const body = extrude(ringSector(0.128, c.front ? 0.2 : 0.192, ang - span / 2, ang + span / 2, 12), 0.09, 0.008, 4);
      b.add(M.caliper, body.translate(0, 0, -0.06));
      // pistons bores on the outer face and a bridge bolt row
      for (const k of [-0.25, 0, 0.25]) {
        const a = ang + k * span * 0.7;
        b.add(M.caliper, cyl(0.008, 0.1, 8, 'z', [Math.cos(a) * 0.188, Math.sin(a) * 0.188, -0.015])); // bridge bolts
      }
      b.build('brake-caliper', g);
    }, corner.steer);
    part('brake-pads', [0, 0.05, -0.31], 0.22, (g) => {
      const b = new Batch();
      for (const z of [-0.0405, 0.0075]) {
        const pad = extrude(ringSector(0.12, 0.168, ang - span * 0.38, ang + span * 0.38, 10), 0.012, 0, 4);
        b.add(M.darkMetal, pad.translate(0, 0, z));
        const plate = extrude(ringSector(0.118, 0.172, ang - span * 0.4, ang + span * 0.4, 10), 0.003, 0, 4);
        b.add(M.darkMetal, plate.translate(0, 0, z < 0 ? z - 0.003 : z + 0.012));
      }
      b.build('brake-pads', g);
    }, corner.steer);

    // ---- disc + hub (spin) ----
    part('brake-disc', [0, 0, -0.4], 0.25, (g) => {
      for (const m of discTemplate.children) g.add(new THREE.Mesh(m.geometry, m.material));
    }, corner.spin);
    part('wheel-hub', [0, 0, -0.5], 0.28, (g) => {
      for (const m of hubTemplate.children) g.add(new THREE.Mesh(m.geometry, m.material));
    }, corner.spin);
  }

  return anim;
}

/** Bumper beam: a shallow arc in plan view (x = x0 at the centre, bending back by `sweep`). */
function curvedBeam(x0, y, width, h, d, sweep, seg) {
  const n = seg(16);
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const z = -width / 2 + (width * i) / n;
    const t = (2 * z) / width;
    pts.push([x0 - sweep * t * t, y, z]);
  }
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const shape = new THREE.Shape([
    new THREE.Vector2(-h / 2, -d / 2), new THREE.Vector2(h / 2, -d / 2),
    new THREE.Vector2(h / 2, d / 2), new THREE.Vector2(-h / 2, d / 2),
  ]);
  return new THREE.ExtrudeGeometry(shape, { steps: n * 2, bevelEnabled: false, extrudePath: curve });
}

