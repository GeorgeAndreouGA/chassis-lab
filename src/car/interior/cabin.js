import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { DIM } from '../dimensions.js';
import { greenhouseSection } from '../body.js';
import { Batch, sweep, smoothProfile, slab, frame, line, skinZ } from './kit.js';

/**
 * Cabin structure and trim: carpeted floor pan with transmission tunnel, toe board,
 * rear seat pan and wheel tubs, rear bulkhead + parcel shelf, scuff plates and mats;
 * centre console; pedal box; overhead mirror + sun visors.
 */

const FRONT_X = 0.86; // toe board starts here
const REAR_FOOT_X = -0.76; // rear footwell ends, rear seat pan begins
const PAN_Y = 0.36; // rear seat pan height

function plan(x0, x1, y, inset, n = 40) {
  // outline in plan view following the body skin at height y
  const right = [];
  for (let i = 0; i <= n; i++) {
    const x = x1 + ((x0 - x1) * i) / n;
    right.push([x, skinZ(x, y) - inset]);
  }
  const s = new THREE.Shape();
  // Shape lives in (x, -z); extruded along +Z and rotated to +Y below
  right.forEach(([x, z], i) => (i ? s.lineTo(x, -z) : s.moveTo(x, -z)));
  for (let i = right.length - 1; i >= 0; i--) s.lineTo(right[i][0], right[i][1]);
  s.closePath();
  return s;
}

/** ExtrudeGeometry of a plan shape as a horizontal slab between y0 and y1. */
function planSlab(shape, y0, y1, bevel = 0) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: y1 - y0 - 2 * bevel,
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 2,
    curveSegments: 4,
  });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0 + bevel, 0);
  return g;
}

export function buildFloor(M, detail = 1) {
  const b = new Batch('cabin-floor');
  const y = DIM.floorY;
  // carpet + steel pan underneath
  const outline = plan(REAR_FOOT_X - 0.02, FRONT_X + 0.02, y + 0.03, 0.006);
  b.add(planSlab(outline, y - 0.012, y), M.carpet);
  b.add(planSlab(outline, y - 0.03, y - 0.012), M.darkMetal);

  // transmission tunnel (open underneath for the drivetrain)
  const tunnelProf = smoothProfile(
    [
      [0.2, y - 0.005],
      [0.175, y + 0.07],
      [0.13, y + 0.125],
      [0.0, y + 0.14],
      [-0.13, y + 0.125],
      [-0.175, y + 0.07],
      [-0.2, y - 0.005],
    ],
    4,
    false,
  );
  const tRows = [];
  const nt = Math.round(30 * detail);
  for (let i = 0; i <= nt; i++) {
    const x = -1.25 + (2.25 * i) / nt;
    const k = 1 + 0.35 * THREE.MathUtils.smoothstep(x, 0.2, 0.8);
    const yy = (v) => y + (v - y) * k;
    tRows.push(tunnelProf.map(({ a: z, b: v }) => new THREE.Vector3(x, yy(v), z)));
  }
  b.addBuckets(sweep(tRows, { closed: false, outward: new THREE.Vector3(0, 1, 0) }), { main: M.carpet });

  // toe board + firewall, extruded across the footwells
  const fw = new THREE.Shape();
  fw.moveTo(FRONT_X - 0.02, y - 0.01);
  fw.lineTo(FRONT_X, y);
  fw.lineTo(0.985, y + 0.2);
  fw.lineTo(0.99, 0.6);
  fw.lineTo(1.01, 0.6);
  fw.lineTo(1.01, y - 0.01);
  fw.closePath();
  const fwg = new THREE.ExtrudeGeometry(fw, { depth: 1.2, bevelEnabled: false, curveSegments: 2 });
  fwg.translate(0, 0, -0.6);
  b.add(fwg, M.carpet);
  // kick panels between firewall and the door opening
  for (const s of [1, -1]) {
    b.put(new THREE.BoxGeometry(0.1, 0.3, 0.26), M.carpet, [0.95, y + 0.15, s * 0.72]);
  }

  // rear footwell kick-up and rear seat pan
  const pan = plan(-1.22, REAR_FOOT_X, PAN_Y, 0.01, 12);
  b.add(planSlab(pan, PAN_Y - 0.03, PAN_Y), M.carpet);
  b.put(new THREE.BoxGeometry(0.03, PAN_Y - y + 0.02, 1.5), M.carpet, [REAR_FOOT_X + 0.0, (PAN_Y + y) / 2, 0]);

  // rear wheel tubs (half cylinders over the rear wheels)
  const tub = new THREE.CylinderGeometry(DIM.archRadius + 0.03, DIM.archRadius + 0.03, 0.34, Math.round(28 * detail), 1, false, Math.PI / 2, Math.PI);
  for (const s of [1, -1]) {
    b.put(tub, M.carpet, [DIM.axleRearX, DIM.wheelRadius, s * 0.72], [Math.PI / 2, 0, 0]);
  }

  // rear bulkhead (leans with the rear backrests) + parcel shelf under the rear glass
  const bh = new THREE.Shape();
  bh.moveTo(-1.18, PAN_Y);
  bh.lineTo(-1.22, PAN_Y);
  bh.lineTo(-1.44, 0.9);
  bh.lineTo(-1.4, 0.9);
  bh.closePath();
  const bhg = new THREE.ExtrudeGeometry(bh, { depth: 1.06, bevelEnabled: false });
  bhg.translate(0, 0, -0.53);
  b.add(bhg, M.carpet);
  const shelf = plan(DIM.trunkX[1] + 0.035, -1.36, 0.9, 0.01, 8);
  b.add(planSlab(shelf, 0.885, 0.905), M.carpet);
  // speakers in the parcel shelf
  for (const s of [1, -1]) {
    b.put(new THREE.CylinderGeometry(0.06, 0.06, 0.006, 32), M.blackPlastic, [-1.47, 0.906, s * 0.36]);
    b.put(new THREE.TorusGeometry(0.06, 0.004, 6, 40), M.aluminium, [-1.47, 0.909, s * 0.36], [Math.PI / 2, 0, 0]);
  }

  // scuff plates on the door sills, with an ambient line
  const [dx0, dx1] = DIM.doorX;
  for (const s of [1, -1]) {
    const z = s * (skinZ(0, y + 0.01) - 0.055);
    b.put(slab(dx1 - dx0 - 0.12, 0.05, 0.004, 0.01, 0.0015), M.aluminium, [(dx0 + dx1) / 2 - 0.02, y + 0.002, z], [-Math.PI / 2, 0, 0]);
    b.put(new THREE.BoxGeometry(dx1 - dx0 - 0.2, 0.002, 0.004), M.ambientStrip, [(dx0 + dx1) / 2 - 0.02, y + 0.004, z - s * 0.02]);
  }

  // floor mats (front + rear) with leather piping
  const mat = (x, z, w, d) => {
    b.put(slab(w, d, 0.008, 0.03, 0.003), M.carpet, [x, y + 0.004, z], [-Math.PI / 2, 0, 0]);
    const pts = [];
    for (let k = 0; k <= 32; k++) {
      const a = (k / 32) * Math.PI * 2;
      const c = Math.cos(a);
      const sn = Math.sin(a);
      pts.push(new THREE.Vector3(x + (w / 2) * Math.sign(c) * Math.abs(c) ** 0.2, y + 0.009, z + (d / 2) * Math.sign(sn) * Math.abs(sn) ** 0.2));
    }
    b.add(line(pts, 0.003, 4, true), M.leather);
  };
  for (const s of [1, -1]) {
    mat(0.55, s * DIM.seatZ, 0.48, 0.38);
    mat(-0.6, s * 0.36, 0.26, 0.34);
  }
  return b.build();
}

export function buildConsole(M, detail = 1) {
  const b = new Batch('center-console');
  const prof = smoothProfile(
    [
      [0.098, 0.43, 'side'],
      [0.104, 0.52, 'side'],
      [0.1, 0.584, 'ambient'],
      [0.096, 0.59, 'edge'],
      [0.085, 0.6, 'top'],
      [-0.085, 0.6, 'edge'],
      [-0.096, 0.59, 'ambient'],
      [-0.1, 0.584, 'side'],
      [-0.104, 0.52, 'side'],
      [-0.098, 0.43, 'bottom'],
    ],
    4,
    true,
  );
  const x0 = -0.62;
  const x1 = 0.52;
  const rows = [];
  const n = Math.round(26 * detail);
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    const rise = 0.02 * THREE.MathUtils.smoothstep(x, 0.25, 0.5); // climbs to meet the centre stack
    rows.push(prof.map(({ a: z, b: yv }) => new THREE.Vector3(x, yv + (yv > 0.5 ? rise : 0), z)));
  }
  b.addBuckets(sweep(rows, { caps: true, capTag: 'side', tag: (i, j) => prof[j].tag }), {
    side: M.leather,
    ambient: M.ambientStrip,
    edge: M.blackGloss,
    top: M.trim,
    bottom: M.blackPlastic,
  });

  const top = 0.6;
  // gear selector: gloss bezel, leather lever, aluminium cap
  b.put(slab(0.16, 0.1, 0.012, 0.03, 0.004), M.blackGloss, [0.04, top + 0.004, 0], [-Math.PI / 2, 0, 0]);
  b.put(new THREE.CylinderGeometry(0.014, 0.018, 0.07, 20), M.blackPlastic, [0.04, top + 0.04, 0], [0, 0, 0.15]);
  const knob = new THREE.SphereGeometry(1, Math.round(24 * detail), Math.round(16 * detail));
  b.put(knob, M.leather, [0.035, top + 0.085, 0], [0, 0, 0.15], [0.032, 0.03, 0.026]);
  b.put(new THREE.CylinderGeometry(0.017, 0.02, 0.008, 24), M.aluminium, [0.032, top + 0.112, 0], [0, 0, 0.15]);
  // drive-mode rotary + EPB switch + start button
  b.put(new THREE.CylinderGeometry(0.024, 0.026, 0.016, 32), M.aluminium, [-0.08, top + 0.009, 0]);
  b.put(new THREE.TorusGeometry(0.027, 0.0016, 6, 40), M.ambientStrip, [-0.08, top + 0.003, 0], [Math.PI / 2, 0, 0]);
  b.put(slab(0.03, 0.02, 0.01, 0.005, 0.002), M.blackPlastic, [-0.08, top + 0.005, 0.055], [-Math.PI / 2, 0, 0]);
  b.put(new THREE.CylinderGeometry(0.019, 0.019, 0.012, 32), M.blackGloss, [0.16, top + 0.008, -0.05]);
  b.put(new THREE.TorusGeometry(0.02, 0.0025, 8, 40), M.chrome, [0.16, top + 0.012, -0.05], [Math.PI / 2, 0, 0]);
  b.put(new THREE.TorusGeometry(0.0145, 0.0012, 6, 32), M.ambientStrip, [0.16, top + 0.0145, -0.05], [Math.PI / 2, 0, 0]);
  // cupholders
  for (const z of [-0.042, 0.042]) {
    b.put(new THREE.CircleGeometry(0.036, 32), M.blackPlastic, [0.3, top + 0.016, z], [-Math.PI / 2, 0, 0]);
    b.put(new THREE.TorusGeometry(0.037, 0.003, 6, 40), M.aluminium, [0.3, top + 0.017, z], [Math.PI / 2, 0, 0]);
  }
  // armrest lid
  b.put(new RoundedBoxGeometry(0.4, 0.06, 0.19, 4, 0.026), M.leather, [-0.42, top + 0.035, 0]);
  b.add(line([new THREE.Vector3(-0.6, top + 0.066, -0.07), new THREE.Vector3(-0.24, top + 0.066, -0.07)], 0.0011, 4), M.stitch);
  b.add(line([new THREE.Vector3(-0.6, top + 0.066, 0.07), new THREE.Vector3(-0.24, top + 0.066, 0.07)], 0.0011, 4), M.stitch);
  // rear extension between the rear seats
  b.put(new RoundedBoxGeometry(0.42, 0.13, 0.17, 3, 0.03), M.leather, [-0.88, PAN_Y + 0.08, 0]);
  b.put(new THREE.BoxGeometry(0.004, 0.06, 0.12), M.blackGloss, [-0.668, 0.52, 0]);
  b.put(new RoundedBoxGeometry(0.06, 0.14, 0.17, 2, 0.02), M.blackPlastic, [-0.66, 0.45, 0]);
  return b.build();
}

/** Pedal box. Returns { group, brake, throttle } where brake/throttle are pivots. */
export function buildPedals(M, driverZ) {
  const group = new THREE.Group();
  group.name = 'pedal-box';
  const fixed = new Batch('pedals-fixed');
  // dead pedal on the toe board
  fixed.add(slab(0.07, 0.2, 0.008, 0.012, 0.002), M.aluminium, frame([0.885, 0.38, driverZ - 0.21], [-0.85, 0.53, 0]));
  // pedal-box mounting plate under the dash
  fixed.put(new THREE.BoxGeometry(0.1, 0.04, 0.24), M.darkMetal, [0.86, 0.565, driverZ + 0.02]);
  group.add(fixed.build());

  // hanging brake pedal, pivot under the dash
  const brake = new THREE.Group();
  brake.name = 'brake-pedal';
  brake.position.set(0.86, 0.56, driverZ - 0.03);
  const bb = new Batch('brake');
  bb.put(new THREE.BoxGeometry(0.018, 0.2, 0.014), M.darkMetal, [-0.04, -0.09, 0], [0, 0, -0.42]);
  bb.add(slab(0.1, 0.07, 0.012, 0.012, 0.003), M.aluminium, frame([-0.1, -0.175, 0], [-0.94, 0.34, 0]));
  for (let k = -1; k <= 1; k++) {
    bb.add(new THREE.BoxGeometry(0.08, 0.006, 0.004), M.rubber, frame([-0.106, -0.175 + k * 0.016, 0], [-0.94, 0.34, 0]));
  }
  brake.add(bb.build());
  group.add(brake);

  // floor-hinged throttle (organ pedal)
  const throttle = new THREE.Group();
  throttle.name = 'throttle-pedal';
  throttle.position.set(0.9, DIM.floorY + 0.03, driverZ + 0.1);
  const tb = new Batch('throttle');
  const tn = [-0.88, 0.48, 0];
  tb.add(slab(0.06, 0.2, 0.01, 0.012, 0.003), M.aluminium, frame([-0.045, 0.088, 0], tn));
  for (let k = -3; k <= 3; k++) {
    tb.add(new THREE.BoxGeometry(0.045, 0.005, 0.004), M.rubber, frame([-0.05 - k * 0.0002, 0.088 + k * 0.022 * 0.48, 0], tn));
  }
  tb.put(new THREE.CylinderGeometry(0.008, 0.008, 0.05, 12), M.darkMetal, [0, 0, 0], [Math.PI / 2, 0, 0]);
  throttle.add(tb.build());
  group.add(throttle);
  return { group, brake, throttle };
}

/** Rear-view mirror, sun visors and overhead console hung from the roof. */
export function buildOverhead(M) {
  const b = new Batch('overhead');
  const p = new THREE.Vector3();
  const roofAt = (x, z) => {
    // inner roof height at (x, |z|) from the greenhouse section
    let best = null;
    for (let u = 0.2; u <= 0.5; u += 0.004) {
      greenhouseSection(x, u, p);
      if (!best || Math.abs(p.z - Math.abs(z)) < Math.abs(best.z - Math.abs(z))) best = p.clone();
    }
    return best.y;
  };
  const mx = 0.24;
  const my = roofAt(mx, 0);
  // overhead console
  b.put(new RoundedBoxGeometry(0.16, 0.03, 0.2, 2, 0.01), M.blackGloss, [mx - 0.02, my - 0.012, 0]);
  b.put(new THREE.BoxGeometry(0.14, 0.002, 0.003), M.ambientStrip, [mx - 0.02, my - 0.028, 0]);
  for (const z of [-0.05, 0.05]) b.put(new THREE.CircleGeometry(0.018, 24), M.blackGloss, [mx - 0.04, my - 0.0275, z], [Math.PI / 2, 0, 0]);
  // mirror stem + body + glass
  b.put(new THREE.CylinderGeometry(0.007, 0.009, 0.07, 12), M.blackPlastic, [mx - 0.08, my - 0.045, 0], [0, 0, 0.5]);
  b.put(new RoundedBoxGeometry(0.035, 0.065, 0.24, 3, 0.014), M.blackPlastic, [mx - 0.11, my - 0.085, 0]);
  b.add(slab(0.226, 0.052, 0.002, 0.012, 0), M.chrome, frame([mx - 0.128, my - 0.085, 0], [-1, -0.05, 0]));
  // sun visors
  for (const s of [1, -1]) {
    const z = s * 0.26;
    const y = roofAt(mx - 0.05, z);
    b.put(new RoundedBoxGeometry(0.16, 0.018, 0.32, 3, 0.008), M.alcantara, [mx - 0.07, y - 0.016, z], [s * 0.1, 0, 0]);
    b.put(new THREE.CylinderGeometry(0.006, 0.006, 0.05, 10), M.chrome, [mx - 0.0, y - 0.012, s * 0.08], [Math.PI / 2, 0, 0]);
  }
  return b.build();
}
