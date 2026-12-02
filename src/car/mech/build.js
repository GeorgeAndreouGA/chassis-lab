import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/**
 * Geometry kit for the mechanical module.
 *
 * Parts are modelled from many small primitives, then merged into ONE mesh per
 * material (`Batch`). A 30-primitive engine block therefore costs one or two draw
 * calls, which keeps the whole mechanical package around 120 draw calls on the Pi.
 *
 * All helpers return fresh BufferGeometries already placed in the coordinates of
 * the part they belong to (car space unless the part is a rotating sub-group).
 */

const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** Segment count scaled by the quality tier's geometry detail hint. */
export function makeSeg(detail = 1) {
  return (n) => Math.max(5, Math.round(n * detail));
}

/** Orients a Y-axis primitive along 'x' | 'y' | 'z'. */
export function orient(geo, axis) {
  if (axis === 'x') geo.rotateZ(-Math.PI / 2);
  else if (axis === 'z') geo.rotateX(Math.PI / 2);
  return geo;
}

export function at(geo, x = 0, y = 0, z = 0) {
  return geo.translate(x, y, z);
}

/** Cylinder along an axis, centred at p. r2 = radius at the + end. */
export function cyl(r, len, seg, axis = 'y', p = [0, 0, 0], r2 = r, open = false) {
  const g = new THREE.CylinderGeometry(r2, r, len, seg, 1, open);
  return at(orient(g, axis), ...p);
}

/** Rounded box centred at p. */
export function rbox(w, h, d, p = [0, 0, 0], radius = 0.01, seg = 2) {
  const g = new RoundedBoxGeometry(w, h, d, seg, Math.min(radius, w / 2, h / 2, d / 2) * 0.999);
  return at(g, ...p);
}

export function box(w, h, d, p = [0, 0, 0]) {
  return at(new THREE.BoxGeometry(w, h, d), ...p);
}

export function sphere(r, p, seg = 12) {
  return at(new THREE.SphereGeometry(r, seg, Math.max(4, Math.round(seg * 0.6))), ...p);
}

/** Cylinder (or cone) spanning two points a → b. */
export function rod(a, b, r, seg, r2 = r) {
  const A = new THREE.Vector3(...a);
  const B = new THREE.Vector3(...b);
  const len = A.distanceTo(B);
  const g = new THREE.CylinderGeometry(r2, r, len, seg, 1);
  g.translate(0, len / 2, 0);
  _q.setFromUnitVectors(UP, _v.subVectors(B, A).normalize());
  g.applyQuaternion(_q);
  return g.translate(A.x, A.y, A.z);
}

/** Smooth pipe through points (CatmullRom). */
export function pipe(points, r, seg, tubular = 48, closed = false) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed, 'catmullrom', 0.35);
  return new THREE.TubeGeometry(curve, tubular, r, seg, closed);
}

/**
 * Lathe a (radius, axial) profile around an axis, starting at p.
 * Walk the profile counter-clockwise in the (r right, h up) plane so normals face
 * out. `smooth = false` (default) keeps hard edges between profile segments, which
 * reads as machined metal; `true` blends them (vases, boots, tanks).
 */
export function lathe(profile, seg, axis = 'y', p = [0, 0, 0], smooth = false) {
  const v = profile.map(([r, h]) => new THREE.Vector2(Math.max(r, 1e-4), h));
  let g;
  if (smooth) g = new THREE.LatheGeometry(v, seg);
  else {
    const parts = [];
    for (let i = 0; i < v.length - 1; i++) {
      if (v[i].distanceTo(v[i + 1]) < 1e-6) continue;
      parts.push(new THREE.LatheGeometry([v[i], v[i + 1]], seg).toNonIndexed());
    }
    g = mergeGeometries(parts, false);
  }
  return at(orient(g, axis), ...p);
}

/** Extrude a 2D outline (array of [u, v]) along +Z by `depth`, optional bevel. */
export function extrude(outline, depth, bevel = 0, curveSeg = 6) {
  const shape = new THREE.Shape(outline.map(([u, v]) => new THREE.Vector2(u, v)));
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(1e-4, depth - 2 * bevel),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: curveSeg,
  });
  g.translate(0, 0, bevel);
  return g;
}

/** Shape helper: a ring sector outline (angles in radians), for calipers and pads. */
export function ringSector(r0, r1, a0, a1, n = 10) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    pts.push([Math.cos(a) * r1, Math.sin(a) * r1]);
  }
  for (let i = n; i >= 0; i--) {
    const a = a0 + ((a1 - a0) * i) / n;
    pts.push([Math.cos(a) * r0, Math.sin(a) * r0]);
  }
  return pts;
}

/** Helical coil spring along +Y from y = 0 to `height`. */
export function coil(radius, wire, turns, height, radialSeg, perTurn = 18) {
  class Helix extends THREE.Curve {
    getPoint(t, out = new THREE.Vector3()) {
      const a = t * turns * Math.PI * 2;
      // closed, ground ends: flatter pitch in the first and last half turn
      const e = 0.5 / turns;
      const k = t < e ? (t / e) * 0.5 * e : t > 1 - e ? 1 - ((1 - t) / e) * 0.5 * e : t;
      return out.set(Math.cos(a) * radius, k * height, Math.sin(a) * radius);
    }
  }
  return new THREE.TubeGeometry(new Helix(), Math.round(turns * perTurn), wire, radialSeg, false);
}

/**
 * A flat belt (ribbon with thickness) wrapping round pulleys in a plane x = const.
 * pulleys: [{ y, z, r }] in counter-clockwise hull order (seen from +X).
 */
export function belt(pulleys, x, width, thick, arcSeg = 10) {
  const n = pulleys.length;
  const pts = [];
  const tangentAngle = (a, b) => {
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const L = Math.hypot(dy, dz);
    return Math.atan2(dz, dy) - Math.acos(THREE.MathUtils.clamp((a.r - b.r) / L, -1, 1));
  };
  for (let i = 0; i < n; i++) {
    const prev = pulleys[(i - 1 + n) % n];
    const cur = pulleys[i];
    const next = pulleys[(i + 1) % n];
    let a0 = tangentAngle(prev, cur);
    let a1 = tangentAngle(cur, next);
    while (a1 < a0) a1 += Math.PI * 2;
    for (let k = 0; k <= arcSeg; k++) {
      const a = a0 + ((a1 - a0) * k) / arcSeg;
      // angle measured in the (y, z) plane: y = cos, z = sin
      pts.push([cur.y + Math.cos(a) * cur.r, cur.z + Math.sin(a) * cur.r, Math.cos(a), Math.sin(a)]);
    }
  }
  const pos = [];
  const idx = [];
  const m = pts.length;
  for (const [y, z, ny, nz] of pts) {
    for (const [dx, dr] of [[-width / 2, 0], [width / 2, 0], [width / 2, thick], [-width / 2, thick]]) {
      pos.push(x + dx, y + ny * dr, z + nz * dr);
    }
  }
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    for (let s = 0; s < 4; s++) {
      const a = i * 4 + s;
      const b = i * 4 + ((s + 1) % 4);
      const c = j * 4 + ((s + 1) % 4);
      const d = j * 4 + s;
      idx.push(a, b, c, a, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Applies TRS to a geometry in place. */
export function xform(geo, { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1] } = {}) {
  _m.compose(new THREE.Vector3(...p), _q.setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s));
  return geo.applyMatrix4(_m);
}

function normalise(geo) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((g.attributes.position.count) * 2), 2));
  g.clearGroups();
  return g;
}

/** Collects (geometry, material) pairs and merges them into one mesh per material. */
export class Batch {
  constructor() {
    this.byMat = new Map();
  }

  add(material, ...geos) {
    if (!this.byMat.has(material)) this.byMat.set(material, []);
    for (const g of geos.flat()) this.byMat.get(material).push(normalise(g));
    return this;
  }

  /** Returns a Group (named) holding one merged mesh per material. */
  build(name, target = new THREE.Group()) {
    target.name = name;
    for (const [mat, list] of this.byMat) {
      const geo = list.length === 1 ? list[0] : mergeGeometries(list, false);
      for (const g of list) if (g !== geo) g.dispose();
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = `${name}:${mat.name}`;
      target.add(mesh);
    }
    this.byMat.clear();
    return target;
  }
}
