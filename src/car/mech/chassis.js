import * as THREE from 'three';
import { CORNERS } from '../dimensions.js';
import { Batch, cyl, rbox, sphere, rod, pipe, lathe, extrude, coil, ringSector, box, xform } from './build.js';

/**
 * Chassis structure, steering, suspension and brakes, sized to the car's real
 * wheelbase, track and body, with the suspension type each car really uses:
 *
 *   wishbone    double wishbone (unequal-length A-arms), coil-over on the lower arm
 *   multilink   (rear) two arms + separate toe link
 *   macpherson  lower arm + a strut that is both damper and upper locating member
 *   pushrod     wishbones; a pushrod works a rocker on the chassis that compresses an
 *               inboard, horizontal spring/damper (race-car style)
 *   trailing    semi-trailing arm with a torsion bar (Porsche 930 rear)
 *
 * Brakes: disc diameter and caliper piston count from the spec, carbon-ceramic discs
 * look different from iron ones.
 *
 * Parts that must follow the wheel live in the corner anchors:
 *   corner.steer  → knuckle (upright), caliper, pads   (steers, never spins)
 *   corner.spin   → brake disc, wheel hub               (spins with the wheel)
 * Corner-local frame: +Z points OUT of the car on both sides; local +X is forward on
 * the right and rearward on the left (the left corners are rotated 180° about Y).
 */
export function buildChassis(kit, L) {
  const { M, seg, part, anchors } = kit;
  const { spec, car } = L;
  const anim = {};
  const FX = car.axleF;
  const RX = car.axleR;
  const hw = car.halfWidth;
  const susp = spec.susp ?? {};
  const noBars = spec.bars === false;
  // torsion bars instead of coil springs (930, Ford GT, Formula 1)
  const torsion = /torsion[- ]bar/i.test(susp.note ?? '') || (spec.type === 'f1' && spec.year >= 2000);
  // the E-Type has torsion bars at the front only
  const rearTorsion = torsion && !/front torsion/i.test(susp.note ?? '');

  // per-axle geometry from the real wheel centres
  const axle = (front) => {
    const c = anchors.corners[front ? 'FR' : 'RR'].group.position;
    const wy = c.y;
    const half = Math.abs(c.z);
    return {
      x: front ? FX : RX,
      wy,
      half,
      yLo: wy - 0.15, // lower ball joint
      yUp: wy + 0.2, // upper ball joint
      bjLo: half - 0.12,
      bjUp: half - 0.15,
      type: front ? susp.front ?? 'wishbone' : spec.rearAxle ?? susp.rear ?? 'multilink', // 'live' / 'swing' axles
      pull: new RegExp(`pull-rods at the ${front ? 'front' : 'rear'}`).test(susp.note ?? ''),
    };
  };
  const AX = { front: axle(true), rear: axle(false) };

  // ---------------- crash structure ----------------
  part('crash-rails', [0, 0.2, 0], 0.5, (g) => {
    const b = new Batch();
    const fz = Math.min(0.47, hw - 0.4);
    for (const s of [1, -1]) {
      const f0 = FX + 0.1;
      const f1 = car.front - 0.18;
      if (f1 > f0) b.add(M.steel, rbox(f1 - f0, 0.1, 0.06, [(f0 + f1) / 2, AX.front.wy + 0.08, s * fz], 0.01));
      const r0 = car.rear + 0.18;
      const r1 = RX - 0.2;
      if (r1 > r0) b.add(M.steel, rbox(r1 - r0, 0.08, 0.06, [(r0 + r1) / 2, AX.rear.wy + 0.08, s * Math.min(0.5, hw - 0.35)], 0.01));
    }
    b.build('crash-rails', g);
  });
  // single-seaters and prototypes have no bumpers or subframes: the crash structures
  // and the suspension bolt straight to the tub and the gearbox
  const tub = spec.type === 'f1' || spec.type === 'proto';
  // cars from before the early 1970s had no energy-absorbing beam behind the bumpers
  const beams = !tub && !(spec.year < 1972);
  if (beams) part('bumper-beam', [0.45, 0.3, 0], 0.55, (g) => {
    const b = new Batch();
    b.add(M.aluminium, curvedBeam(car.front - 0.12, AX.front.wy + 0.1, Math.min(1.1, hw * 2 - 0.5), 0.1, 0.05, 0.06, seg));
    b.build('bumper-beam', g);
  });
  if (beams) part('bumper-beam', [-0.45, 0.3, 0], 0.55, (g) => {
    const b = new Batch();
    b.add(M.aluminium, curvedBeam(car.rear + 0.12, AX.rear.wy + 0.1, Math.min(1.15, hw * 2 - 0.45), 0.09, 0.05, -0.05, seg));
    b.build('bumper-beam', g);
  });

  // ---------------- subframes ----------------
  for (const front of tub ? [] : [true, false]) {
    const A = front ? AX.front : AX.rear;
    part(front ? 'front-subframe' : 'rear-subframe', [0, -0.28, 0], 0.45, (g) => {
      const b = new Batch();
      const inner = front ? 0.3 : 0.34;
      for (const s of [1, -1]) {
        b.add(M.darkMetal, rbox(0.6, 0.05, 0.06, [A.x, A.yLo + 0.01, s * inner], 0.01));
        for (const dx of [-0.25, 0.25]) b.add(M.darkMetal, rod([A.x + dx, A.yLo + 0.03, s * inner], [A.x + dx, A.wy + 0.03, s * (inner + 0.12)], 0.022, 8));
      }
      for (const dx of [-0.24, 0.22]) b.add(M.darkMetal, rbox(0.06, 0.05, inner * 2 + 0.06, [A.x + dx, A.yLo + 0.01, 0], 0.01));
      b.build(front ? 'front-subframe' : 'rear-subframe', g);
    });
  }

  // ---------------- anti-roll bars ----------------
  if (!noBars) {
    part('anti-roll-bar', [0, -0.15, 0], 0.5, (g) => {
      const b = new Batch();
      for (const [A, dir] of [[AX.front, -1], [AX.rear, 1]]) {
        const x = A.x - dir * 0.27;
        const y = A.wy - 0.05;
        const z1 = A.bjLo - 0.12;
        b.add(M.spring, pipe([
          [x + dir * 0.17, y, -z1], [x + dir * 0.02, y, -z1 + 0.06], [x, y, -z1 + 0.14],
          [x, y, z1 - 0.14], [x + dir * 0.02, y, z1 - 0.06], [x + dir * 0.17, y, z1],
        ], 0.011, seg(10), 40));
        for (const s of [1, -1]) {
          b.add(M.steel, cyl(0.02, 0.03, 10, 'z', [x, y, s * (z1 - 0.2)]));
          b.add(M.steel, rod([x + dir * 0.17, y, s * z1], [x + dir * 0.17, A.yLo + 0.02, s * (z1 + 0.02)], 0.007, 6));
        }
      }
      b.build('anti-roll-bar', g);
    });
  }

  // ---------------- steering ----------------
  const F = AX.front;
  const rackX = FX - 0.2;
  const rackY = F.wy - 0.07;
  part('steering-rack', [0, -0.12, 0], 0.4, (g) => {
    const b = new Batch();
    const rl = Math.max(0.5, F.bjLo * 2 - 0.3);
    b.add(M.aluminium, cyl(0.028, rl, seg(18), 'z', [rackX, rackY, 0]));
    b.add(M.aluminium, cyl(0.035, 0.1, seg(18), 'y', [rackX, rackY + 0.04, -0.25]));
    for (const s of [1, -1]) {
      const prof = [];
      for (let i = 0; i <= 10; i++) prof.push([0.019 + 0.009 * (i % 2), i * 0.008]);
      b.add(M.hose, lathe(prof, seg(14), 'z', [rackX, rackY, s > 0 ? rl / 2 : -rl / 2 - 0.08], true));
      b.add(M.aluminium, rod([rackX, rackY, s * (rl / 2 + 0.07)], [FX - 0.14, rackY + 0.01, s * (F.bjLo - 0.03)], 0.01, 8));
      b.add(M.aluminium, sphere(0.016, [FX - 0.14, rackY + 0.01, s * (F.bjLo - 0.03)], 10));
    }
    b.build('steering-rack', g);
  });
  part('steering-shaft', [-0.15, 0.15, 0], 0.35, (g) => {
    const b = new Batch();
    const pts = [[rackX, rackY + 0.09, -0.25], [rackX - 0.12, rackY + 0.25, -0.31], [FX - 0.55, rackY + 0.4, -0.37]];
    b.add(M.steel, rod(pts[0], pts[1], 0.011, 10));
    b.add(M.steel, rod(pts[1], pts[2], 0.013, 10));
    b.add(M.steel, sphere(0.02, pts[1], 10));
    b.build('steering-shaft', g);
  });

  // ---------------- brake booster + master cylinder ----------------
  part('brake-booster', [0.1, 0.3, -0.25], 0.15, (g) => {
    const b = new Batch();
    const p = [FX - 0.4, F.wy + 0.27, -0.42];
    if (spec.servo !== false) b.add(M.darkMetal, lathe([[0, -0.04], [0.07, -0.04], [0.095, -0.025], [0.095, 0.025], [0.07, 0.04], [0, 0.04]], seg(26), 'x', p, true));
    b.add(M.aluminium, cyl(0.025, 0.16, seg(14), 'x', [p[0] + 0.12, p[1], p[2]]));
    b.add(M.aluminium, rbox(0.08, 0.05, 0.06, [p[0] + 0.12, p[1] + 0.05, p[2]], 0.012));
    const mc = [p[0] + 0.15, p[1] - 0.02, p[2]];
    b.add(M.aluminium, pipe([mc, [FX - 0.15, F.wy + 0.1, -0.5], [FX - 0.05, F.wy + 0.05, -(F.half - 0.2)]], 0.004, 5, 16));
    b.add(M.aluminium, pipe([mc, [p[0] + 0.1, p[1] + 0.12, 0], [FX - 0.15, F.wy + 0.1, 0.5], [FX - 0.05, F.wy + 0.05, F.half - 0.2]], 0.004, 5, 30));
    b.build('brake-booster', g);
  });

  // ---------------- suspension ----------------
  for (const c of CORNERS) {
    const A = c.front ? AX.front : AX.rear;
    const s = c.side;
    const x = A.x;
    const type = A.type;
    const lowerBJ = [x, A.yLo, s * A.bjLo];
    const upperBJ = [x, A.yUp, s * A.bjUp];
    const delay = 0.5;

    const solid = type === 'live' || type === 'swing';

    // lower arm (all types except the semi-trailing arm and the beam / swing axles)
    if (type !== 'trailing' && !solid) {
      part('lower-control-arm', [0, -0.06, s * 0.25], delay, (g) => {
        const b = new Batch();
        const inner = c.front ? 0.3 : 0.34;
        const pF = [x + 0.15, A.yLo, s * inner];
        const pR = [x - 0.15, A.yLo, s * inner];
        b.add(M.darkMetal, rod(pF, lowerBJ, 0.016, 10), rod(pR, lowerBJ, 0.016, 10));
        for (const p of [pF, pR]) b.add(M.darkMetal, cyl(0.028, 0.05, seg(14), 'x', p));
        b.add(M.darkMetal, sphere(0.025, lowerBJ, 12));
        b.build('lower-control-arm', g);
      });
    }
    // upper arm
    // (shaftLink: the driveshaft is the upper link at the rear, so there is no upper arm)
    if ((type === 'wishbone' || type === 'multilink' || type === 'pushrod') && !(spec.shaftLink && !c.front)) {
      part('upper-control-arm', [0, 0.18, s * 0.28], delay, (g) => {
        const b = new Batch();
        const inner = A.bjUp - 0.3;
        const pF = [x + 0.13, A.yUp + 0.01, s * inner];
        const pR = [x - 0.13, A.yUp + 0.01, s * inner];
        b.add(M.aluminium, rod(pF, upperBJ, 0.013, 10), rod(pR, upperBJ, 0.013, 10));
        for (const p of [pF, pR]) b.add(M.aluminium, cyl(0.022, 0.04, seg(12), 'x', p));
        b.add(M.aluminium, sphere(0.02, upperBJ, 10));
        b.build('upper-control-arm', g);
      });
    }
    if (type === 'multilink') {
      part('toe-link', [-0.05, 0, s * 0.3], delay, (g) => {
        const b = new Batch();
        const a = [x - 0.2, A.wy - 0.04, s * 0.34];
        const e = [x - 0.15, A.wy - 0.04, s * (A.bjLo - 0.01)];
        b.add(M.steel, rod(a, e, 0.01, 8));
        b.add(M.steel, cyl(0.02, 0.035, 10, 'x', a));
        b.add(M.steel, sphere(0.016, e, 8));
        b.build('toe-link', g);
      });
    }
    if (type === 'trailing') {
      part('trailing-arm', [0, -0.06, s * 0.25], delay, (g) => {
        const b = new Batch();
        // semi-trailing arm: pivots on an axis angled across the car, ahead of the wheel
        const pIn = [x + 0.42, A.wy - 0.06, s * 0.18];
        const pOut = [x + 0.38, A.wy - 0.06, s * (A.half - 0.35)];
        const hub = [x, A.wy - 0.02, s * (A.half - 0.14)];
        b.add(M.darkMetal, rod(pIn, hub, 0.022, 10), rod(pOut, hub, 0.022, 10));
        b.add(M.darkMetal, rbox(0.14, 0.06, 0.16, [x + 0.05, A.wy - 0.03, s * (A.half - 0.2)], 0.02));
        // transverse torsion bar tube
        b.add(M.steel, cyl(0.022, (A.half - 0.35) * 2, seg(12), 'z', [x + 0.42, A.wy - 0.06, 0]));
        b.build('trailing-arm', g);
      });
    }

    if (solid) {
      // one half of the axle on each side: tube (or swinging half-axle), its links, leaf spring
      part('trailing-arm', [0, -0.06, s * 0.25], delay, (g) => {
        const b = new Batch();
        const hub = [x, A.wy, s * (A.half - 0.14)];
        if (type === 'live') {
          b.add(M.darkMetal, rod([x, A.wy, 0], hub, 0.045, 14));
          b.add(M.darkMetal, sphere(0.1, [x, A.wy, 0], 16)); // diff housing half
          if (spec.leaf) {
            for (let i = 0; i < 4; i++) {
              const half = 0.55 - i * 0.1;
              const y = A.wy - 0.07 - i * 0.012;
              b.add(M.spring, pipe([[x - half, y + 0.07 * (half / 0.55), s * (A.half - 0.34)], [x, y, s * (A.half - 0.34)], [x + half, y + 0.07 * (half / 0.55), s * (A.half - 0.34)]], 0.008, 6, 20));
            }
          } else {
            b.add(M.steel, rod([x + 0.45, A.wy - 0.09, s * (A.half - 0.36)], [x, A.wy - 0.06, s * (A.half - 0.34)], 0.016, 8)); // lower trailing link
            b.add(M.steel, rod([x + 0.3, A.wy + 0.14, s * 0.24], [x, A.wy + 0.09, s * 0.22], 0.014, 8)); // upper link
          }
          b.add(M.steel, rod([x - 0.08, A.wy + s * 0.05, 0], [x - 0.08, A.wy + s * 0.07, s * (A.half - 0.34)], 0.01, 8)); // Watt's linkage / lateral rod
        } else {
          b.add(M.darkMetal, rod([x, A.wy + 0.02, s * 0.07], hub, 0.034, 12)); // half-axle tube
          b.add(M.steel, sphere(0.045, [x, A.wy + 0.02, s * 0.07], 12)); // pivot beside the differential
          b.add(M.steel, rod([x + 0.42, A.wy - 0.06, s * 0.14], [x, A.wy - 0.02, s * (A.half - 0.28)], 0.016, 8));
        }
        b.build('trailing-arm', g);
      });
      part('coilover', [0, 0.38, s * 0.12], delay - 0.05, (g) => {
        damper(g, new THREE.Vector3(x - 0.02, A.wy + 0.03, s * (A.half - 0.34)), new THREE.Vector3(x - 0.02, A.wy + 0.34, s * (A.half - 0.36)), 0.04);
      });
    } else if (type === 'pushrod') {
      // pushrod (or pull-rod) → rocker on the chassis → horizontal inboard spring/damper
      const rockerY = A.pull ? A.yLo + 0.02 : A.yUp + 0.08;
      part('pushrod', [0, 0.25, s * 0.1], delay - 0.05, (g) => {
        const b = new Batch();
        const rocker = [x, rockerY, s * (A.half - 0.52)];
        const foot = A.pull ? [x, A.yUp - 0.02, s * (A.bjUp - 0.04)] : [x, A.yLo + 0.02, s * (A.bjLo - 0.04)];
        b.add(M.steel, rod(foot, rocker, 0.011, 8));
        b.add(M.aluminium, rbox(0.04, 0.09, 0.09, rocker, 0.01));
        b.add(M.aluminium, cyl(0.016, 0.06, 10, 'x', rocker));
        if (c.front ? torsion : rearTorsion) b.add(M.spring, rod(rocker, [c.front ? x - 0.42 : x + 0.42, rocker[1], rocker[2]], 0.014, 10));
        b.build('pushrod', g);
      });
      part('coilover', [0, 0.38, s * 0.05], delay - 0.05, (g) => {
        const lo = new THREE.Vector3(x - 0.02, rockerY + 0.04, s * (A.half - 0.56));
        const hi = new THREE.Vector3(x - 0.02, rockerY + 0.04, s * 0.06);
        damper(g, lo, hi, 0.04, c.front ? torsion : rearTorsion);
      });
    } else if (type !== 'trailing') {
      part('coilover', [0, 0.38, s * 0.12], delay - 0.05, (g) => {
        const macph = type === 'macpherson';
        const lo = macph ? new THREE.Vector3(x - 0.02, A.wy + 0.06, s * (A.half - 0.2)) : new THREE.Vector3(x, A.yLo + 0.03, s * (A.bjLo - 0.08));
        const hi = new THREE.Vector3(x - (macph ? 0.05 : 0), A.wy + (macph ? 0.42 : 0.34), s * (A.half - (macph ? 0.27 : 0.3)));
        const bars = c.front ? torsion : rearTorsion;
        const twin = spec.twin === 'all' || (spec.twin === 'rear' && !c.front);
        for (const dx of twin ? [-0.08, 0.08] : [0]) {
          const off = new THREE.Vector3(dx, 0, 0);
          damper(g, lo.clone().add(off), hi.clone().add(off), macph ? 0.06 : twin ? 0.036 : 0.047, bars);
        }
        if (bars) {
          // the spring is a bar twisted by the lower arm, running along the car
          const bar = new Batch();
          bar.add(M.spring, rod([x, A.yLo, s * 0.3], [c.front ? x - 0.6 : x + 0.6, A.yLo, s * 0.3], 0.014, 10));
          bar.build('torsion-bar', g);
        }
      });
    } else {
      part('coilover', [0, 0.38, s * 0.12], delay - 0.05, (g) => {
        damper(g, new THREE.Vector3(x - 0.02, A.wy - 0.02, s * (A.half - 0.24)), new THREE.Vector3(x + 0.05, A.wy + 0.32, s * (A.half - 0.28)), 0.03, true);
      });
    }
  }

  // coil-over (or a damper with no spring: torsion-bar cars)
  function damper(g, lower, top, springR, noSpring = false) {
    const len = lower.distanceTo(top);
    const b = new Batch();
    b.add(M.darkMetal, cyl(0.026, len * 0.52, seg(16), 'y', [0, len * 0.26 + 0.02, 0]));
    b.add(M.darkMetal, cyl(0.009, len * 0.4, 10, 'y', [0, len * 0.66, 0]));
    if (!noSpring) {
      b.add(M.spring, cyl(springR + 0.008, 0.01, seg(20), 'y', [0, len * 0.18, 0]));
      b.add(M.spring, cyl(springR + 0.008, 0.012, seg(20), 'y', [0, len * 0.86, 0]));
      b.add(M.spring, coil(springR, 0.0075, 6.5, len * 0.67, seg(8), Math.round(18 * Math.max(0.7, seg(10) / 10))).translate(0, len * 0.185, 0));
    }
    b.add(M.darkMetal, cyl(0.045, 0.03, seg(18), 'y', [0, len, 0]));
    b.add(M.darkMetal, cyl(0.02, 0.03, 10, 'x', [0, 0, 0]));
    const geo = b.build('coilover');
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(lower).normalize());
    for (const m of [...geo.children]) {
      m.geometry.applyQuaternion(q).translate(lower.x, lower.y, lower.z);
      m.geometry.computeBoundingSphere();
      g.add(m);
    }
  }

  // ---------------- corner parts in the wheel anchors ----------------
  const wheelR = car.wheelR;
  const discFor = (front) => {
    const [mm, pistons] = (front ? spec.brakes?.front : spec.brakes?.rear) ?? [340, 4];
    const ro = Math.min(mm / 2000, wheelR - 0.1);
    return { ro, ri: ro * 0.55, pistons, ceramic: !!spec.brakes?.ceramic };
  };
  const templates = {};
  for (const front of [true, false]) {
    const D = discFor(front);
    const discMat = D.ceramic ? kit.ceramicMat : M.brakeDisc;
    const b = new Batch();
    if (spec.brakes?.drum) {
      // finned drum brake (1950s): a closed iron drum with radial cooling fins round its rim
      b.add(M.brakeDisc, lathe([[0, 0.045], [D.ro - 0.01, 0.045], [D.ro, 0.035], [D.ro, -0.04], [D.ro - 0.012, -0.04], [D.ro - 0.012, 0.03], [0.04, 0.03], [0.04, 0.045]], seg(48), 'z'));
      const nf = 24;
      for (let i = 0; i < nf; i++) {
        const a = (i / nf) * Math.PI * 2;
        b.add(M.aluminium, xform(box(0.028, 0.006, 0.08), { p: [Math.cos(a) * (D.ro + 0.012), Math.sin(a) * (D.ro + 0.012), 0], r: [0, 0, a] }));
      }
      b.add(M.darkMetal, lathe([[0, -0.04], [D.ro - 0.014, -0.04], [D.ro - 0.014, -0.05], [0, -0.05]], seg(40), 'z')); // backing plate
      templates[front ? 'discF' : 'discR'] = { group: b.build('brake-disc'), D };
      continue;
    }
    b.add(discMat, lathe([[D.ri, -0.03], [D.ro, -0.03], [D.ro, 0.005], [D.ri, 0.005], [D.ri, -0.03]], seg(48), 'z'));
    // cross-drilled holes (ceramic) or slots read as dark dots
    const n = D.ceramic ? 30 : 24;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (i % 2) * 0.05;
      const r = D.ri + (D.ro - D.ri) * (i % 2 ? 0.68 : 0.38);
      b.add(M.darkMetal, cyl(0.0045, 0.037, 6, 'z', [Math.cos(a) * r, Math.sin(a) * r, -0.012]));
    }
    // hat (bell): aluminium on two-piece discs
    b.add(D.ceramic ? M.aluminium : discMat, lathe([[D.ri - 0.006, 0.005], [D.ri - 0.006, 0.045], [0.035, 0.045], [0.035, 0.038], [D.ri - 0.013, 0.038], [D.ri - 0.013, 0.005]], seg(40), 'z'));
    templates[front ? 'discF' : 'discR'] = { group: b.build('brake-disc'), D };
  }
  const hubB = new Batch();
  hubB.add(M.steel, lathe([[0, 0.03], [0.07, 0.03], [0.07, 0.042], [0.03, 0.042], [0.03, 0.065], [0, 0.065]], seg(26), 'z'));
  if (spec.hub === 'centre') {
    hubB.add(M.steel, cyl(0.038, 0.045, 6, 'z', [0, 0, 0.078])); // single centre-lock nut
  } else {
    const studs = spec.hubBolts ?? 5;
    for (let i = 0; i < studs; i++) {
      const a = (i / studs) * Math.PI * 2;
      hubB.add(M.steel, cyl(0.007, 0.05, 8, 'z', [Math.cos(a) * 0.056, Math.sin(a) * 0.056, 0.06]));
    }
  }
  const hubTemplate = hubB.build('wheel-hub');

  for (const c of CORNERS) {
    const corner = anchors.corners[c.id];
    const A = c.front ? AX.front : AX.rear;
    const s = c.side;
    const back = -s;
    const T = templates[c.front ? 'discF' : 'discR'];
    const D = T.D;

    part('knuckle', [0, 0, -0.58], 0.3, (g) => {
      const b = new Batch();
      const lo = [0, A.yLo - A.wy, -0.12];
      const up = [0, (A.type === 'macpherson' ? 0.1 : A.yUp - A.wy), -0.15];
      const hub = [0, 0, -0.085];
      b.add(M.aluminium, rod(lo, hub, 0.024, 10), rod(hub, up, 0.02, 10));
      b.add(M.aluminium, lathe([[0, -0.02], [0.06, -0.02], [0.06, 0.03], [0, 0.03]], seg(22), 'z', [0, 0, -0.11]));
      b.add(M.aluminium, rod(hub, [back * 0.14, c.front ? -0.06 : -0.04, -0.12], 0.014, 8));
      const ca = back < 0 ? Math.PI - 0.35 : 0.35;
      b.add(M.aluminium, rod(hub, [Math.cos(ca) * (D.ro - 0.02), Math.sin(ca) * (D.ro - 0.02), -0.06], 0.012, 8));
      b.build('knuckle', g);
    }, corner.steer);

    if (spec.brakes?.drum) {
      // drums: the shoes and wheel cylinders sit inside the drum, so no caliper or pads show
      part('brake-disc', [0, 0, -0.4], 0.25, (g) => {
        for (const m of T.group.children) g.add(new THREE.Mesh(m.geometry, m.material));
      }, corner.spin);
      part('wheel-hub', [0, 0, -0.5], 0.28, (g) => {
        for (const m of hubTemplate.children) g.add(new THREE.Mesh(m.geometry, m.material));
      }, corner.spin);
      continue;
    }
    const ang = back < 0 ? Math.PI - 0.35 : 0.35;
    const span = Math.min(1.1, 0.34 + D.pistons * 0.06) * (0.18 / Math.max(0.14, D.ro));
    part('brake-caliper', [0, 0.1, -0.22], 0.2, (g) => {
      const b = new Batch();
      const body = extrude(ringSector(D.ro - 0.045, D.ro + 0.03, ang - span / 2, ang + span / 2, 12), 0.09, 0.008, 4);
      b.add(M.caliper, body.translate(0, 0, -0.06));
      // one bump per piston pair on the outer face, plus the bridge bolts
      const pairs = Math.max(1, Math.ceil(D.pistons / 2));
      for (let k = 0; k < pairs; k++) {
        const a = ang + ((k + 0.5) / pairs - 0.5) * span * 0.8;
        b.add(M.caliper, cyl(0.016, 0.012, 12, 'z', [Math.cos(a) * (D.ro - 0.008), Math.sin(a) * (D.ro - 0.008), 0.035]));
      }
      b.build('brake-caliper', g);
    }, corner.steer);
    part('brake-pads', [0, 0.05, -0.31], 0.22, (g) => {
      const b = new Batch();
      for (const z of [-0.0455, 0.0075]) {
        b.add(M.darkMetal, extrude(ringSector(D.ro - 0.05, D.ro - 0.002, ang - span * 0.38, ang + span * 0.38, 10), 0.012, 0, 4).translate(0, 0, z));
      }
      b.build('brake-pads', g);
    }, corner.steer);
    part('brake-disc', [0, 0, -0.4], 0.25, (g) => {
      for (const m of T.group.children) g.add(new THREE.Mesh(m.geometry, m.material));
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
