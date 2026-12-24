import { compact, dropDuplicateFaces, splitNonManifold, checkClosed } from './formats.js';

/**
 * Clean-up of the solid before it is written (runs in the print worker):
 *
 *   joinLoose      a game model has parts that touch nothing (a wheel inside its
 *                  arch, a seat, a wing on thin air). Printed as one car they
 *                  would drop off, so each loose piece gets a short round strut to
 *                  the rest; specks too small to print are removed.
 *   simplifyClosed merges the voxel triangles without leaving thin walls pinched
 *                  together (slicers report those edges as "non-manifold").
 *   dropSpecks     removes the tiny shells that are left over in the mesh.
 */

/**
 * @param dist  solid.js distance bytes; a voxel is inside where dist <= wall
 * @param grid  { nx, ny, nz, h (mm per voxel), wall, q (bytes per voxel) }
 * @param opts  { maxGap (mm): farther pieces stay loose; speck (mm): smaller ones go }
 * @returns { joined, loose } pieces strutted on / left floating
 */
export function joinLoose(dist, { nx, ny, nz, h, wall, q }, { maxGap = Infinity, speck = 1.6 } = {}) {
  const rows = ny * nz;
  const nxy = nx * ny;

  // ---- connected pieces: union-find over the runs of inside voxels along x ----
  let cap = 1 << 16;
  let start = new Int32Array(cap);
  let end = new Int32Array(cap);
  let parent = new Int32Array(cap);
  let rowOf = new Int32Array(cap);
  const first = new Int32Array(rows + 1);
  let n = 0;
  const larger = (a) => {
    const b = new Int32Array(a.length * 2);
    b.set(a);
    return b;
  };
  const find = (x) => {
    while (parent[x] !== x) x = parent[x] = parent[parent[x]];
    return x;
  };
  const link = (run, row) => {
    for (let k = first[row]; k < first[row + 1] && start[k] <= end[run]; k++) {
      if (end[k] < start[run]) continue;
      const a = find(run);
      const b = find(k);
      if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
    }
  };
  for (let row = 0; row < rows; row++) {
    first[row] = n;
    const base = row * nx;
    const y = row % ny;
    for (let x = 0; x < nx; x++) {
      if (dist[base + x] > wall) continue;
      const x0 = x;
      while (x + 1 < nx && dist[base + x + 1] <= wall) x++;
      if (n === cap) {
        cap *= 2;
        [start, end, parent, rowOf] = [start, end, parent, rowOf].map(larger);
      }
      start[n] = x0;
      end[n] = x;
      parent[n] = n;
      rowOf[n] = row;
      if (y > 0) link(n, row - 1);
      if (row >= ny) link(n, row - ny);
      n++;
    }
  }
  first[rows] = n;

  const pieces = new Map();
  for (let r = 0; r < n; r++) {
    const root = find(r);
    let c = pieces.get(root);
    if (!c) pieces.set(root, (c = { runs: [], voxels: 0, lo: [nx, ny, nz], hi: [0, 0, 0] }));
    c.runs.push(r);
    c.voxels += end[r] - start[r] + 1;
    const y = rowOf[r] % ny;
    const z = (rowOf[r] - y) / ny;
    const lo = [start[r], y, z];
    const hi = [end[r], y, z];
    for (let k = 0; k < 3; k++) {
      if (lo[k] < c.lo[k]) c.lo[k] = lo[k];
      if (hi[k] > c.hi[k]) c.hi[k] = hi[k];
    }
  }
  const out = { joined: 0, loose: 0 };
  if (pieces.size < 2) return out;

  const extent = (c) => Math.max(c.hi[0] - c.lo[0], c.hi[1] - c.lo[1], c.hi[2] - c.lo[2]) * h + h;
  const erase = (c) => {
    for (const r of c.runs) dist.fill(255, rowOf[r] * nx + start[r], rowOf[r] * nx + end[r] + 1);
  };
  const list = [...pieces.values()].sort((a, b) => b.voxels - a.voxels);
  const main = list.shift();
  const loose = [];
  for (const c of list) {
    if (extent(c) < speck) erase(c);
    else loose.push(c);
  }
  if (!loose.length) return out;

  // ---- surface points of each piece, one per 3×3×3 block ----
  const points = (c) => {
    const seen = new Set();
    const pts = [];
    for (const r of c.runs) {
      const y = rowOf[r] % ny;
      const z = (rowOf[r] - y) / ny;
      for (let x = start[r]; x <= end[r]; x++) {
        const i = x + nx * y + nxy * z;
        const surface = x === start[r] || x === end[r] || dist[i - nx] > wall || dist[i + nx] > wall || dist[i - nxy] > wall || dist[i + nxy] > wall;
        if (!surface) continue;
        const block = ((x / 3) | 0) + 2048 * (((y / 3) | 0) + 2048 * ((z / 3) | 0));
        if (seen.has(block)) continue;
        seen.add(block);
        pts.push(x, y, z);
      }
    }
    return pts;
  };

  // ---- the connected set, bucketed in cells of 8 voxels ----
  const CELL = 8;
  const bucket = (pts, cells = new Map()) => {
    for (let i = 0; i < pts.length; i += 3) {
      const cx = (pts[i] / CELL) | 0;
      const cy = (pts[i + 1] / CELL) | 0;
      const cz = (pts[i + 2] / CELL) | 0;
      const key = cx + 1024 * (cy + 1024 * cz);
      let cell = cells.get(key);
      if (!cell) cells.set(key, (cell = { lo: [cx * CELL, cy * CELL, cz * CELL], pts: [] }));
      cell.pts.push(pts[i], pts[i + 1], pts[i + 2]);
    }
    return cells;
  };

  /** Closest pair (piece point p, set point q) better than `best`. */
  const nearest = (query, cells, best = { d2: Infinity, p: null, q: null }) => {
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < query.length; i++) {
      if (query[i] < lo[i % 3]) lo[i % 3] = query[i];
      if (query[i] > hi[i % 3]) hi[i % 3] = query[i];
    }
    const near = [];
    for (const cell of cells.values()) {
      let d2 = 0;
      for (let k = 0; k < 3; k++) {
        const gap = Math.max(0, cell.lo[k] - hi[k], lo[k] - cell.lo[k] - CELL);
        d2 += gap * gap;
      }
      if (d2 < best.d2) near.push([d2, cell]);
    }
    near.sort((a, b) => a[0] - b[0]);
    for (const [d2, cell] of near) {
      if (d2 >= best.d2) break;
      const s = cell.pts;
      for (let j = 0; j < s.length; j += 3) {
        for (let i = 0; i < query.length; i += 3) {
          const dx = query[i] - s[j];
          const dy = query[i + 1] - s[j + 1];
          const dz = query[i + 2] - s[j + 2];
          const d = dx * dx + dy * dy + dz * dz;
          if (d < best.d2) best = { d2: d, p: [query[i], query[i + 1], query[i + 2]], q: [s[j], s[j + 1], s[j + 2]] };
        }
      }
    }
    return best;
  };

  /** A round strut from a to b, radius r voxels, written into the distance field. */
  const strut = (a, b, r) => {
    const R = r + 1;
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const len2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2] || 1;
    const lo = a.map((v, k) => Math.max(1, Math.floor(Math.min(v, b[k]) - R)));
    const hi = a.map((v, k) => Math.min([nx, ny, nz][k] - 2, Math.ceil(Math.max(v, b[k]) + R)));
    for (let z = lo[2]; z <= hi[2]; z++) {
      for (let y = lo[1]; y <= hi[1]; y++) {
        for (let x = lo[0]; x <= hi[0]; x++) {
          const t = Math.max(0, Math.min(1, ((x - a[0]) * ab[0] + (y - a[1]) * ab[1] + (z - a[2]) * ab[2]) / len2));
          const d = Math.hypot(x - a[0] - ab[0] * t, y - a[1] - ab[1] * t, z - a[2] - ab[2] * t);
          if (d >= R) continue;
          const v = Math.max(0, (d - r + 1) * q) | 0;
          const i = x + nx * y + nxy * z;
          if (v < dist[i]) dist[i] = v;
        }
      }
    }
  };

  // ---- join the closest piece first, so chains of pieces link to each other ----
  const set = bucket(points(main));
  let pending = loose.map((c) => {
    const pts = points(c);
    // a few hundred query points are plenty to find the short way across
    const step = Math.max(1, Math.floor(pts.length / 3 / 600));
    const query = step === 1 ? pts : pts.filter((_, i) => Math.floor(i / 3) % step === 0);
    return { c, pts, query, best: nearest(query, set) };
  });
  while (pending.length) {
    pending.sort((a, b) => a.best.d2 - b.best.d2);
    const next = pending.shift();
    const { c, query, pts } = next;
    const { d2, p, q: to } = next.best;
    const gap = Math.sqrt(d2) * h;
    const size = extent(c);
    if (gap > maxGap) {
      out.loose += 1;
      continue;
    }
    if (gap > 25 && size < 8) {
      erase(c); // a stray scrap far from the car, not worth a long strut
      continue;
    }
    const r = Math.max(1.6, Math.min(1.8, Math.max(0.9, size * 0.12)) / h);
    strut(p, to, r);
    // a big piece (an axle with its wheels) gets a second strut at its far side
    if (size > 8) {
      const apart = (size * 0.4) / h;
      const far = query.filter((_, i) => {
        const o = i - (i % 3);
        return Math.hypot(query[o] - p[0], query[o + 1] - p[1], query[o + 2] - p[2]) > apart;
      });
      const second = far.length ? nearest(far, set) : null;
      if (second?.p && Math.sqrt(second.d2) * h < gap + 6) strut(second.p, second.q, r);
    }
    out.joined += 1;
    const added = bucket(pts);
    bucket(pts, set);
    for (const o of pending) o.best = nearest(o.query, added, o.best);
  }
  return out;
}

/**
 * meshoptimizer's simplify can fold the two sides of a thin wall onto each other.
 * Twin faces are dropped and pinched edges split (formats.js); where that is not
 * enough, the original vertices around the pinch are locked and the mesh
 * simplified again. Returns the cleanest of up to four tries.
 * @returns { pos, idx, open, over } edges with one / more than two triangles
 */
export function simplifyClosed(S, { pos, idx }, error, voxel, rounds = 3) {
  const nv = pos.length / 3;
  let [out] = S.simplify(idx, pos, 3, 0, error, ['ErrorAbsolute']);
  let lock = null;
  let none = null;
  let best = null;
  for (let round = 0; ; round++) {
    const flat = compact({ pos, idx: dropDuplicateFaces(out) });
    let fixed = splitNonManifold(flat);
    if (fixed !== flat) fixed = compact(fixed);
    if (fixed !== flat && checkClosed(fixed).open) fixed = flat; // a pinched edge beats a hole
    const c = checkClosed(fixed);
    if (!best || c.open < best.open || (c.open === best.open && c.over < best.over)) best = { pos: fixed.pos, idx: fixed.idx, ...c };
    if ((!best.open && !best.over) || round === rounds) return best;

    const bad = pinched(out, nv);
    if (!bad.length) return best;
    lock ??= new Uint8Array(nv);
    none ??= new Float32Array(nv);
    const size = voxel * (2 + round);
    const key = (x, y, z) => x + 4096 * (y + 4096 * z);
    const cellOf = (v, k) => Math.floor(pos[v * 3 + k] / size) + 2048;
    const cells = new Set();
    for (const v of bad) {
      const c3 = [cellOf(v, 0), cellOf(v, 1), cellOf(v, 2)];
      for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) cells.add(key(c3[0] + x, c3[1] + y, c3[2] + z));
    }
    for (let v = 0; v < nv; v++) if (cells.has(key(cellOf(v, 0), cellOf(v, 1), cellOf(v, 2)))) lock[v] = 1;
    [out] = S.simplifyWithAttributes(idx, pos, 3, none, 1, [0], lock, 0, error, ['ErrorAbsolute']);
  }
}

/** End vertices of the edges used by more than two triangles. */
function pinched(idx, nv) {
  const edges = new Map();
  for (let i = 0; i < idx.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const a = idx[i + k];
      const b = idx[i + ((k + 1) % 3)];
      const key = a < b ? a * nv + b : b * nv + a;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  const out = [];
  for (const [key, n] of edges) if (n > 2) out.push(Math.floor(key / nv), key % nv);
  return out;
}

/**
 * Drops the leftover scraps of a mesh: shells smaller than `speck` mm across or
 * with next to no volume, and inward-facing shells (sealed air pockets, which
 * would trap resin), so those fill in solid. The largest shell always stays.
 */
export function dropSpecks({ pos, idx }, speck = 1.6, minVolume = 0.3) {
  const nv = pos.length / 3;
  const parent = new Int32Array(nv);
  for (let i = 0; i < nv; i++) parent[i] = i;
  const find = (x) => {
    while (parent[x] !== x) x = parent[x] = parent[parent[x]];
    return x;
  };
  for (let i = 0; i < idx.length; i += 3) {
    const a = find(idx[i]);
    for (let k = 1; k < 3; k++) {
      const b = find(idx[i + k]);
      if (b !== a) parent[b] = a;
    }
  }
  const shells = new Map();
  for (let i = 0; i < idx.length; i += 3) {
    const root = find(idx[i]);
    let s = shells.get(root);
    if (!s) shells.set(root, (s = { tris: 0, vol: 0, lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] }));
    s.tris++;
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    s.vol +=
      (pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) -
        pos[a + 1] * (pos[b] * pos[c + 2] - pos[b + 2] * pos[c]) +
        pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c])) / 6;
    for (const v of [a, b, c]) {
      for (let k = 0; k < 3; k++) {
        if (pos[v + k] < s.lo[k]) s.lo[k] = pos[v + k];
        if (pos[v + k] > s.hi[k]) s.hi[k] = pos[v + k];
      }
    }
  }
  if (shells.size < 2) return { pos, idx };
  let main = null;
  for (const s of shells.values()) if (!main || s.tris > main.tris) main = s;
  const drop = new Set();
  for (const [root, s] of shells) {
    if (s === main) continue;
    const size = Math.max(s.hi[0] - s.lo[0], s.hi[1] - s.lo[1], s.hi[2] - s.lo[2]);
    // an air pocket's volume has the opposite sign to the main shell's
    if (size < speck || s.vol * Math.sign(main.vol) < minVolume) drop.add(root);
  }
  if (!drop.size) return { pos, idx };
  const out = new Uint32Array(idx.length);
  let w = 0;
  for (let i = 0; i < idx.length; i += 3) {
    if (drop.has(find(idx[i]))) continue;
    out[w++] = idx[i];
    out[w++] = idx[i + 1];
    out[w++] = idx[i + 2];
  }
  return { pos, idx: out.slice(0, w) };
}
