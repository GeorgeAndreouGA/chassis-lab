import * as THREE from 'three';
import { monotone, smoothstep, samples } from '../../core/math.js';
import { Batch, sweep, slab, line } from './kit.js';

/**
 * Sport bucket seats built from one parametric "pad" generator: a pillow whose
 * cross-section has a centre insert with stitched channels, raised side bolsters,
 * and a hard back shell. Cushion and backrest are the same generator with
 * different parameter curves.
 */

const groove = (v, spacing, width = 0.13) => {
  const f = v / spacing;
  const d = Math.abs(f - Math.round(f));
  return Math.exp(-((d / width) ** 2));
};

/**
 * @param o.len, o.hw(s), o.th(s) front thickness, o.back(s) rear thickness
 * @param o.bolster(s) bolster height, o.insert(s) insert half-width (m)
 * @param o.pleat channel spacing (m) or 0, o.place(s, z, h, out) -> Vector3
 * @param o.endPow end rounding exponent for [start, end]
 */
function pad(o, detail) {
  const ns = Math.round(o.ns * detail);
  const nq = Math.round(o.nq * detail);
  const qs = new Set();
  for (let k = 0; k <= nq; k++) qs.add(+Math.cos((Math.PI * k) / nq).toFixed(4));
  const qList = () => [...qs].sort((a, b) => b - a);
  const rows = [];
  const seamQ = [];
  // seam positions depend on s, so the q list is built from a representative row
  const repIns = o.insert(0.4) / o.hw(0.4);
  for (const sgn of [1, -1]) for (const d of [-0.035, -0.012, 0, 0.012, 0.035]) qs.add(+(sgn * (repIns + d)).toFixed(4));
  const top = qList();
  const bottom = top.slice(1, -1).reverse();
  const loop = [...top.map((q) => [q, 1]), ...bottom.map((q) => [q, -1])];

  const endRound = (s) => {
    const [p0, p1] = o.endPow;
    const t = s < 0.5 ? 1 - s / o.endLen[0] : 1 - (1 - s) / o.endLen[1];
    if (t <= 0) return 1;
    const p = s < 0.5 ? p0 : p1;
    return Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, t), p)), 1 / p);
  };

  const surf = (s, q, side, out = new THREE.Vector3()) => {
    const hw = o.hw(s);
    const e = Math.pow(Math.max(0, 1 - Math.abs(q) ** 4), 0.25);
    const R = endRound(s);
    let h;
    if (side > 0) {
      const z = Math.abs(q) * hw;
      const ins = o.insert(s);
      const bol = o.bolster(s) * smoothstep(ins * 0.95, ins + 0.06, z) * Math.pow(e, 0.6);
      const seam = 0.006 * Math.exp(-(((z - ins) / 0.0045) ** 2));
      const pleat = o.pleat && z < ins - 0.004 ? 0.0045 * groove(s * o.len, o.pleat) : 0;
      h = (o.th(s) * e + bol - seam - pleat) * R;
    } else {
      h = -o.back(s) * e * R;
    }
    return o.place(s, q * hw * (0.55 + 0.45 * R), h, out);
  };

  // rows: a uniform base plus three rows per stitched channel so grooves never alias
  const extra = [];
  if (o.pleat) {
    for (let d = o.pleat; d < o.len; d += o.pleat) {
      for (const e of [-0.006, 0, 0.006]) extra.push((d + e) / o.len);
    }
  }
  const sList = samples(0, 1, ns, extra);
  for (const s of sList) rows.push(loop.map(([q, side]) => surf(s, q, side)));
  const nj = loop.length;
  const tag = (i, j) => {
    const a = loop[j];
    const b = loop[(j + 1) % nj];
    if (a[1] < 0 || b[1] < 0) return 'back';
    const s = (sList[i] + sList[i + 1]) / 2;
    const qi = o.insert(s) / o.hw(s);
    return Math.abs((a[0] + b[0]) / 2) < qi ? 'insert' : 'bolster';
  };
  const buckets = sweep(rows, { tag });

  // contrast stitching along both insert seams
  const stitches = [];
  for (const sgn of [1, -1]) {
    const pts = [];
    for (let k = 0; k <= 24; k++) {
      const s = o.stitch[0] + ((o.stitch[1] - o.stitch[0]) * k) / 24;
      const q = sgn * ((o.insert(s) + 0.006) / o.hw(s));
      pts.push(surf(s, q, 1).add(o.normalAt(s).multiplyScalar(0.0012)));
    }
    stitches.push(line(pts, 0.0011, 3));
  }
  return { buckets, stitches, surf };
}

/** Front sport seat in seat space: origin on the floor below the cushion centre. */
export function buildFrontSeat(M, side, detail = 1) {
  const b = new Batch(side < 0 ? 'seat-front-L' : 'seat-front-R');
  const mats = { insert: M.alcantara, bolster: M.leather, back: M.blackGloss };

  // cushion
  const cx0 = -0.27;
  const cLen = 0.52;
  const cushion = pad(
    {
      ns: 14, nq: 30, len: cLen,
      hw: (s) => 0.25 - 0.018 * s,
      th: () => 0.05,
      back: () => 0.03,
      bolster: (s) => 0.055 * (1 - smoothstep(0.55, 0.95, s)),
      insert: () => 0.125,
      pleat: 0.1,
      endPow: [2.2, 2.6],
      endLen: [0.12, 0.16],
      stitch: [0.08, 0.86],
      place: (s, z, h, out) => out.set(cx0 + s * cLen, 0.1 + 0.042 * s + h, z),
      normalAt: () => new THREE.Vector3(0, 1, 0),
    },
    detail,
  );
  b.addBuckets(cushion.buckets, mats);
  for (const g of cushion.stitches) b.add(g, M.stitch);

  // backrest, reclined about the H-point
  const r = 0.3;
  const up = new THREE.Vector3(-Math.sin(r), Math.cos(r), 0);
  const fwd = new THREE.Vector3(Math.cos(r), Math.sin(r), 0);
  const pivot = new THREE.Vector3(-0.235, 0.12, 0);
  const bLen = 0.76;
  const hw = monotone([[0, 0.235], [0.3, 0.245], [0.52, 0.23], [0.62, 0.2], [0.7, 0.14], [0.78, 0.125], [0.9, 0.13], [1, 0.125]]);
  const bol = monotone([[0, 0.03], [0.12, 0.075], [0.42, 0.07], [0.58, 0.04], [0.68, 0.0], [0.8, 0.012], [1, 0.01]]);
  const ins = monotone([[0, 0.12], [0.55, 0.12], [0.66, 0.1], [0.74, 0.085], [1, 0.085]]);
  const backrest = pad(
    {
      ns: 22, nq: 30, len: bLen,
      hw,
      th: (s) => 0.045 + 0.012 * Math.exp(-(((s - 0.3) / 0.12) ** 2)), // lumbar
      back: (s) => 0.04 + 0.015 * Math.sin(Math.PI * s),
      bolster: bol,
      insert: ins,
      pleat: 0.095,
      endPow: [2, 2.4],
      endLen: [0.06, 0.1],
      stitch: [0.06, 0.93],
      place: (s, z, h, out) => out.copy(pivot).addScaledVector(up, s * bLen).addScaledVector(fwd, h).setZ(z),
      normalAt: () => fwd.clone(),
    },
    detail,
  );
  b.addBuckets(backrest.buckets, mats);
  for (const g of backrest.stitches) b.add(g, M.stitch);

  // harness slots in the shoulder gap
  for (const z of [-0.085, 0.085]) {
    const p = backrest.surf(0.7, z / hw(0.7), 1);
    b.put(slab(0.05, 0.012, 0.01, 0.006, 0.002), M.blackPlastic, [p.x, p.y, p.z], [0, Math.PI / 2, r, 'ZYX']);
  }

  // pedestal, rails, recline knob, lever, belt buckle
  b.put(slab(0.42, 0.05, 0.36, 0.02, 0.008), M.blackPlastic, [-0.02, 0.055, 0]);
  for (const z of [-0.17, 0.17]) {
    b.put(new THREE.BoxGeometry(0.62, 0.022, 0.035), M.darkMetal, [0.0, 0.012, z]);
    b.put(new THREE.BoxGeometry(0.5, 0.012, 0.016), M.aluminium, [0.0, 0.028, z]);
  }
  const outer = side; // +1 = towards the right door
  const knob = new THREE.CylinderGeometry(0.028, 0.03, 0.025, Math.round(20 * detail));
  b.put(knob, M.blackPlastic, [pivot.x + 0.01, pivot.y + 0.01, outer * 0.262], [Math.PI / 2, 0, 0]);
  b.put(new THREE.CylinderGeometry(0.012, 0.012, 0.028, 12), M.aluminium, [pivot.x + 0.01, pivot.y + 0.01, outer * 0.27], [Math.PI / 2, 0, 0]);
  b.put(slab(0.16, 0.018, 0.016, 0.008, 0.003), M.blackPlastic, [0.12, 0.07, outer * 0.24], [0, 0, 0.12]);
  // buckle on the tunnel side
  const inner = -side;
  b.put(slab(0.03, 0.12, 0.02, 0.008, 0.003), M.blackPlastic, [pivot.x + 0.05, 0.13, inner * 0.27], [0, 0, -0.35]);
  b.put(slab(0.04, 0.06, 0.026, 0.008, 0.004), M.blackGloss, [pivot.x + 0.08, 0.2, inner * 0.27], [0, 0, -0.35]);
  b.put(new THREE.BoxGeometry(0.012, 0.016, 0.028), M.ambientStrip, [pivot.x + 0.098, 0.218, inner * 0.27], [0, 0, -0.35]);

  return b.build();
}

/** One rear bucket in seat space (origin on the rear seat pan below the cushion centre). */
export function buildRearSeat(M, detail = 1, b = new Batch('seat-rear'), offsetZ = 0) {
  const mats = { insert: M.alcantara, bolster: M.leather, back: M.leather };
  const cx0 = -0.22;
  const cLen = 0.44;
  const place = (fn) => (s, z, h, out) => {
    fn(s, z, h, out);
    out.z += offsetZ;
    return out;
  };
  const cushion = pad(
    {
      ns: 12, nq: 26, len: cLen,
      hw: () => 0.21,
      th: () => 0.045,
      back: () => 0.03,
      bolster: (s) => 0.03 * (1 - smoothstep(0.6, 0.95, s)),
      insert: () => 0.11,
      pleat: 0.11,
      endPow: [2.2, 2.6],
      endLen: [0.12, 0.16],
      stitch: [0.1, 0.85],
      place: place((s, z, h, out) => out.set(cx0 + s * cLen, 0.06 + 0.05 * s + h, z)),
      normalAt: () => new THREE.Vector3(0, 1, 0),
    },
    detail,
  );
  b.addBuckets(cushion.buckets, mats);
  for (const g of cushion.stitches) b.add(g, M.stitch);

  const r = 0.36;
  const up = new THREE.Vector3(-Math.sin(r), Math.cos(r), 0);
  const fwd = new THREE.Vector3(Math.cos(r), Math.sin(r), 0);
  const pivot = new THREE.Vector3(-0.19, 0.09, 0);
  const bLen = 0.56;
  const hw = monotone([[0, 0.21], [0.5, 0.21], [0.66, 0.17], [0.74, 0.12], [0.84, 0.11], [1, 0.105]]);
  const backrest = pad(
    {
      ns: 16, nq: 26, len: bLen,
      hw,
      th: () => 0.045,
      back: () => 0.03,
      bolster: monotone([[0, 0.02], [0.2, 0.04], [0.55, 0.035], [0.7, 0], [1, 0.006]]),
      insert: monotone([[0, 0.11], [0.6, 0.1], [0.74, 0.075], [1, 0.075]]),
      pleat: 0.1,
      endPow: [2, 2.4],
      endLen: [0.06, 0.14],
      stitch: [0.06, 0.92],
      place: place((s, z, h, out) => out.copy(pivot).addScaledVector(up, s * bLen).addScaledVector(fwd, h).setZ(z)),
      normalAt: () => fwd.clone(),
    },
    detail,
  );
  b.addBuckets(backrest.buckets, mats);
  for (const g of backrest.stitches) b.add(g, M.stitch);
  return b;
}
