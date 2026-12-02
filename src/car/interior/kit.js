import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lowerSection, greenhouseSection } from '../body.js';

/**
 * Small geometry toolkit for the procedural cabin.
 *
 * - `Batch` collects many primitives and bakes them into ONE mesh per material,
 *   so a whole seat or the whole dashboard costs a handful of draw calls.
 * - `sweep` skins a grid of profile rows into a surface with smooth normals and
 *   routes each quad into a material bucket (like body/loft.js, but for any
 *   row direction).
 * - `cabin` answers "where is the inside of the body skin" so trim panels can
 *   hug the doors and pillars.
 */

const KEEP = new Set(['position', 'normal', 'uv']);

/** Matrix from position, Euler rotation (XYZ) and scale (number or [x,y,z]). */
export function T(pos = [0, 0, 0], rot = [0, 0, 0], scale = 1) {
  const s = typeof scale === 'number' ? [scale, scale, scale] : scale;
  return new THREE.Matrix4().compose(
    new THREE.Vector3(...pos),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
    new THREE.Vector3(...s),
  );
}

function normalise(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const k of Object.keys(g.attributes)) if (!KEEP.has(k)) g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  g.morphAttributes = {};
  g.clearGroups();
  return g;
}

export class Batch {
  constructor(name) {
    this.name = name;
    this.items = new Map();
  }

  /** Adds a geometry (cloned, never mutated) with an optional transform. */
  add(geo, material, matrix) {
    if (!geo || !material) return this;
    const g = normalise(geo);
    if (matrix) g.applyMatrix4(matrix);
    if (!this.items.has(material)) this.items.set(material, []);
    this.items.get(material).push(g);
    return this;
  }

  /** Shorthand: add(geo, mat, T(pos, rot, scale)). */
  put(geo, material, pos, rot, scale) {
    return this.add(geo, material, T(pos, rot, scale));
  }

  /** Adds every bucket of a sweep() result using a key → material map. */
  addBuckets(buckets, mats, matrix) {
    for (const [key, geo] of buckets) this.add(geo, mats[key] ?? mats.default, matrix);
    return this;
  }

  /** Bakes into a Group with one Mesh per material. */
  build() {
    const group = new THREE.Group();
    group.name = this.name;
    for (const [mat, list] of this.items) {
      const merged = list.length === 1 ? list[0] : mergeGeometries(list, false);
      for (const g of list) if (g !== merged) g.dispose();
      merged.computeBoundingSphere();
      merged.computeBoundingBox();
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = `${this.name}:${mat.name}`;
      group.add(mesh);
    }
    this.items.clear();
    return group;
  }
}

/**
 * Skins rows of points into a surface.
 *
 * @param rows   Array of rows, each an Array<THREE.Vector3> of equal length.
 * @param opts.closed  profile is a closed loop (default true)
 * @param opts.caps    add flat fan caps on the first and last row
 * @param opts.tag     (i, j) => bucket key for the quad between rows i..i+1, points j..j+1
 * @param opts.capTag  bucket key for the caps
 * @param opts.outward optional THREE.Vector3: average normal is flipped to agree with it.
 *                     Without it, closed surfaces are oriented outwards automatically.
 * @returns Map<key, BufferGeometry> (non-indexed, smooth shared normals)
 */
export function sweep(rows, { closed = true, caps = false, tag = () => 'main', capTag = 'cap', outward = null } = {}) {
  const ni = rows.length;
  const nj = rows[0].length;
  const pos = [];
  const uv = [];
  // metric UVs (1 unit = 10 cm) so procedural trim textures keep a real-world scale
  const UVS = 10;
  const along = new Float32Array(nj);
  for (let i = 0; i < ni; i++) {
    let across = 0;
    for (let j = 0; j < nj; j++) {
      const p = rows[i][j];
      if (i > 0) along[j] += p.distanceTo(rows[i - 1][j]);
      if (j > 0) across += p.distanceTo(rows[i][j - 1]);
      pos.push(p.x, p.y, p.z);
      uv.push(along[j] * UVS, across * UVS);
    }
  }
  const idx = [];
  const keys = [];
  const jMax = closed ? nj : nj - 1;
  for (let i = 0; i < ni - 1; i++) {
    for (let j = 0; j < jMax; j++) {
      const j2 = (j + 1) % nj;
      const a = i * nj + j;
      const b = (i + 1) * nj + j;
      const c = (i + 1) * nj + j2;
      const d = i * nj + j2;
      const k = tag(i, j);
      idx.push(a, b, c, a, c, d);
      keys.push(k, k);
    }
  }
  if (caps) {
    for (const [ri, start] of [[0, true], [ni - 1, false]]) {
      const ring = rows[ri];
      const ctr = new THREE.Vector3();
      for (const p of ring) ctr.add(p);
      ctr.divideScalar(ring.length);
      const base = pos.length / 3;
      for (const p of ring) {
        pos.push(p.x, p.y, p.z);
        uv.push(0, 0);
      }
      pos.push(ctr.x, ctr.y, ctr.z);
      uv.push(0.5, 0.5);
      const ci = base + nj;
      for (let j = 0; j < nj; j++) {
        const j2 = (j + 1) % nj;
        if (start) idx.push(ci, base + j, base + j2);
        else idx.push(ci, base + j2, base + j);
        keys.push(capTag);
      }
    }
  }

  // orientation
  const P = pos;
  const v = (i) => new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
  let flip = false;
  if (outward) {
    const n = new THREE.Vector3();
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    for (let t = 0; t < idx.length; t += 3) {
      const a = v(idx[t]);
      e1.subVectors(v(idx[t + 1]), a);
      e2.subVectors(v(idx[t + 2]), a);
      n.add(e1.cross(e2));
    }
    flip = n.dot(outward) < 0;
  } else {
    const ctr = new THREE.Vector3();
    for (let i = 0; i < P.length / 3; i++) ctr.add(v(i));
    ctr.divideScalar(P.length / 3);
    let vol = 0;
    const tmp = new THREE.Vector3();
    for (let t = 0; t < idx.length; t += 3) {
      const a = v(idx[t]).sub(ctr);
      const b = v(idx[t + 1]).sub(ctr);
      const c = v(idx[t + 2]).sub(ctr);
      vol += a.dot(tmp.crossVectors(b, c));
    }
    flip = vol < 0;
  }
  if (flip) {
    for (let t = 0; t < idx.length; t += 3) {
      const s = idx[t + 1];
      idx[t + 1] = idx[t + 2];
      idx[t + 2] = s;
    }
  }

  const full = new THREE.BufferGeometry();
  full.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  full.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  full.setIndex(idx);
  full.computeVertexNormals();
  const N = full.attributes.normal.array;

  const buckets = new Map();
  for (let t = 0; t < idx.length; t += 3) {
    const key = keys[t / 3];
    let bk = buckets.get(key);
    if (!bk) buckets.set(key, (bk = { p: [], n: [], uv: [] }));
    for (let q = 0; q < 3; q++) {
      const k = idx[t + q];
      bk.p.push(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]);
      bk.n.push(N[k * 3], N[k * 3 + 1], N[k * 3 + 2]);
      bk.uv.push(uv[k * 2], uv[k * 2 + 1]);
    }
  }
  full.dispose();
  const out = new Map();
  for (const [key, bk] of buckets) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(bk.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(bk.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(bk.uv, 2));
    out.set(key, g);
  }
  return out;
}

/**
 * Samples a smooth closed (or open) 2D Catmull-Rom curve through tagged control
 * points: [[a, b, tag?], ...]. Returns [{ a, b, tag }] with `per` samples per segment.
 * The tag of a sample is the tag of the control point that starts its segment.
 */
export function smoothProfile(ctrl, per = 6, closed = true) {
  const curve = new THREE.CatmullRomCurve3(ctrl.map(([a, b]) => new THREE.Vector3(a, b, 0)), closed, 'centripetal');
  const segs = closed ? ctrl.length : ctrl.length - 1;
  const out = [];
  let lastTag = 'main';
  const total = closed ? segs * per : segs * per + 1;
  for (let k = 0; k < total; k++) {
    const seg = Math.min(segs - 1, Math.floor(k / per));
    const p = curve.getPoint(k / (segs * per));
    lastTag = ctrl[seg][2] ?? lastTag;
    out.push({ a: p.x, b: p.y, tag: lastTag });
  }
  return out;
}

/** Rounded rectangle Shape centred on the origin. */
export function roundRect(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  r = Math.min(r, w / 2, h / 2);
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/** Extruded rounded slab, centred, depth along +Z from -d/2..d/2, with soft bevels. */
export function slab(w, h, d, r = 0.01, bevel = 0.003, curveSegments = 4) {
  const b = Math.min(bevel, d / 3, w / 4, h / 4);
  const g = new THREE.ExtrudeGeometry(roundRect(w - 2 * b, h - 2 * b, Math.max(0, r - b)), {
    depth: Math.max(0.0005, d - 2 * b),
    bevelEnabled: b > 0,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 2,
    curveSegments,
  });
  g.translate(0, 0, -(d - 2 * b) / 2);
  return g;
}

/** Thin tube along a list of points (stitching, piping, ambient light lines). */
export function line(points, radius = 0.0015, radial = 5, closed = false) {
  const curve = new THREE.CatmullRomCurve3(points, closed, 'centripetal');
  return new THREE.TubeGeometry(curve, Math.max(8, points.length * 2), radius, radial, closed);
}

// ---------------------------------------------------------------------------
// Inside of the body skin (right side, z > 0; mirror for the left side)
// ---------------------------------------------------------------------------
const cache = new Map();
const _p = new THREE.Vector3();

function sideCurve(x) {
  const key = Math.round(x * 100);
  if (cache.has(key)) return cache.get(key);
  const xs = key / 100;
  const pts = [];
  // the greenhouse starts at the beltline: its u = 0 point is the right belt
  greenhouseSection(xs, 0, _p);
  const beltY = _p.y;
  for (let u = -0.25; u <= 0.25; u += 0.002) {
    lowerSection(xs, u, _p);
    if (_p.y > beltY) break;
    pts.push([_p.y, _p.z]);
  }
  for (let u = 0.0; u <= 0.3; u += 0.01) {
    greenhouseSection(xs, u, _p);
    pts.push([_p.y, _p.z]);
  }
  // keep monotone in y
  const mono = [];
  for (const p of pts) if (!mono.length || p[0] > mono[mono.length - 1][0] + 1e-5) mono.push(p);
  // below the body bottom (over the wheel arches) fall back to the widest point
  let widest = 0;
  for (const p of mono) if (p[0] < beltY) widest = Math.max(widest, p[1]);
  mono.widest = widest;
  mono.beltY = beltY;
  cache.set(key, mono);
  return mono;
}

/** z of the inner body skin at (x, y) on the right side. Clamps outside the range. */
export function skinZ(x, y) {
  const c = sideCurve(x);
  if (y <= c[0][0]) return c.widest;
  if (y >= c[c.length - 1][0]) return c[c.length - 1][1];
  let lo = 0;
  let hi = c.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (c[mid][0] < y) lo = mid;
    else hi = mid;
  }
  const t = (y - c[lo][0]) / (c[hi][0] - c[lo][0]);
  return c[lo][1] + (c[hi][1] - c[lo][1]) * t;
}

const roofCache = new Map();
/** Height of the inside of the glass / roof above (x, z). Below the beltline returns the belt height. */
export function glassY(x, z) {
  const key = Math.round(x * 100);
  let c = roofCache.get(key);
  if (!c) {
    c = [];
    for (let u = 0; u <= 0.5001; u += 0.005) {
      greenhouseSection(key / 100, u, _p);
      c.push([Math.abs(_p.z), _p.y]);
    }
    roofCache.set(key, c);
  }
  const az = Math.abs(z);
  if (az >= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++) {
    if (c[i][0] <= az) {
      const t = (az - c[i][0]) / (c[i - 1][0] - c[i][0] || 1);
      return c[i][1] + (c[i - 1][1] - c[i][1]) * t;
    }
  }
  return c[c.length - 1][1];
}

/** Beltline point (y, z) at x, right side. */
export function beltAt(x) {
  greenhouseSection(x, 0, _p);
  return [_p.y, _p.z];
}

const _m = new THREE.Matrix4();
const _e = new THREE.Vector3();
const _t = new THREE.Vector3();
/**
 * Matrix that puts an object at `pos` with its local +Z along `normal` and local +Y
 * as close as possible to `up` (handy for screens, vents and buttons).
 */
export function frame(pos, normal, up = [0, 1, 0], scale = 1) {
  const p = new THREE.Vector3(...pos);
  _e.copy(p).add(_t.set(...normal).normalize());
  _m.lookAt(_e, p, new THREE.Vector3(...up));
  const s = typeof scale === 'number' ? [scale, scale, scale] : scale;
  return new THREE.Matrix4().makeScale(...s).premultiply(_m).setPosition(p);
}

/** PlaneGeometry whose UVs point at a sub-rectangle [u0, v0, u1, v1] of an atlas. */
export function atlasPlane(w, h, [u0, v0, u1, v1]) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  return g;
}
