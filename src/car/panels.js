import * as THREE from 'three';

/**
 * PANEL CUTTER: separates a door, bonnet, boot lid or engine cover from the rest
 * of a baked car model at load time, so it can swing on its pivot (model.js).
 *
 * Most baked models merge every mesh that shares a material, so a door is often
 * part of the same mesh as the whole body. A `cut` in a pivot's manifest entry
 * describes the panel as one or more prisms in car space (nose +X, roof +Y, left
 * side −Z, metres):
 *
 *   { side: [[x, y], ...], z: [zMin, zMax] }   outline seen from the side, extruded
 *                                              across z (doors)
 *   { top: [[x, z], ...], y: [yMin, yMax] }    outline seen from above, extruded
 *                                              up/down (bonnets, boot lids, covers)
 *   { box: [[x, y, z], [x, y, z]] }            a plain box (separate pieces)
 *
 * optional per prism:
 *   mat   regex: only meshes whose material name matches
 *   not   regex: never meshes whose material name matches
 *   cut   regex: materials whose pieces may be cut triangle by triangle where they
 *         cross the outline (one welded body skin). Default: none, so only whole
 *         pieces (connected parts of a mesh) that lie inside the outline move.
 *   min   share of a piece's vertices that must be inside (default 0.9)
 *
 * The new meshes share the vertex buffers of the original (only a new index is
 * made), so nothing extra is uploaded to the GPU: on the Raspberry Pi a cut car
 * costs the same memory and draw time as before, plus one draw call per panel
 * material.
 */
export function cutPanels(model, pivots, { loose = false } = {}) {
  const specs = [];
  for (const [key, p] of Object.entries(pivots ?? {})) {
    if (!p.cut?.length) continue;
    if (model.getObjectByName(p.group ?? key)) continue; // the bake already made it
    specs.push({ key, name: p.group ?? key, prisms: p.cut.map((c) => prism(c, loose)) });
  }
  if (!specs.length) return 0;

  model.updateMatrixWorld(true);
  const toModel = new THREE.Matrix4().copy(model.matrixWorld).invert();
  const meshes = [];
  model.traverse((o) => o.isMesh && !o.isSkinnedMesh && meshes.push(o));
  // meshes already inside a group the app moves (wheels, brakes, steering wheel)
  const skip = (o) => {
    for (let p = o.parent; p && p !== model; p = p.parent) if (p.name) return true;
    return false;
  };

  const groups = new Map();
  const v = new THREE.Vector3();
  const m = new THREE.Matrix4();
  let made = 0;

  for (const mesh of meshes) {
    if (skip(mesh)) continue;
    const g = mesh.geometry;
    const pos = g.attributes.position;
    if (!pos || g.groups?.length > 1) continue;
    const mat = Array.isArray(mesh.material) ? null : mesh.material;
    if (!mat) continue;
    const mname = mat.name ?? '';
    const relevant = [];
    for (const s of specs) for (const pr of s.prisms) if (pr.wants(mname)) relevant.push([s, pr]);
    if (!relevant.length) continue;

    // vertex positions in car (model) space
    m.multiplyMatrices(toModel, mesh.matrixWorld);
    const n = pos.count;
    const P = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m);
      P[i * 3] = v.x;
      P[i * 3 + 1] = v.y;
      P[i * 3 + 2] = v.z;
    }
    // quick reject: mesh bounds vs prism bounds
    const mb = bounds(P);
    const live = relevant.filter(([, pr]) => overlaps(mb, pr.box));
    if (!live.length) continue;

    const index = g.index ? g.index.array : seq(n);
    const triCount = (g.index ? g.index.count : n) / 3;
    const comp = components(index, n, P);
    // per piece: vertex count and how many fall inside each prism
    const owner = new Int32Array(triCount).fill(-1); // index into `live`
    const stats = live.map(([, pr]) => {
      const inside = new Uint8Array(n);
      for (let i = 0; i < n; i++) inside[i] = pr.has(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]) ? 1 : 0;
      const total = new Uint32Array(comp.count);
      const hit = new Uint32Array(comp.count);
      for (let i = 0; i < n; i++) {
        const c = comp.of[i];
        if (c < 0) continue;
        total[c]++;
        hit[c] += inside[i];
      }
      return { pr, total, hit, cutOK: pr.cut?.test(mname) };
    });
    // pass 1: whole pieces (a separate bonnet beats a door outline that grazes it)
    for (let li = 0; li < live.length; li++) {
      const { pr, total, hit } = stats[li];
      for (let t = 0; t < triCount; t++) {
        if (owner[t] >= 0) continue;
        const c = comp.of[index[t * 3]];
        if (hit[c] >= pr.min * total[c]) owner[t] = li;
      }
    }
    // pass 2: triangle cuts through welded skins
    for (let li = 0; li < live.length; li++) {
      const { pr, hit, cutOK } = stats[li];
      if (!cutOK) continue;
      for (let t = 0; t < triCount; t++) {
        if (owner[t] >= 0) continue;
        const a = index[t * 3];
        const b = index[t * 3 + 1];
        const c3 = index[t * 3 + 2];
        if (!hit[comp.of[a]]) continue;
        const cx = (P[a * 3] + P[b * 3] + P[c3 * 3]) / 3;
        const cy = (P[a * 3 + 1] + P[b * 3 + 1] + P[c3 * 3 + 1]) / 3;
        const cz = (P[a * 3 + 2] + P[b * 3 + 2] + P[c3 * 3 + 2]) / 3;
        if (pr.has(cx, cy, cz)) owner[t] = li;
      }
    }

    // split the index: one list per panel + the rest
    const lists = live.map(() => []);
    const rest = [];
    for (let t = 0; t < triCount; t++) {
      const dst = owner[t] >= 0 ? lists[owner[t]] : rest;
      dst.push(index[t * 3], index[t * 3 + 1], index[t * 3 + 2]);
    }
    if (!lists.some((l) => l.length)) continue;
    // several prisms of one panel: merge their lists
    const bySpec = new Map();
    for (let li = 0; li < live.length; li++) {
      if (!lists[li].length) continue;
      const s = live[li][0];
      if (!bySpec.has(s)) bySpec.set(s, []);
      const dst = bySpec.get(s);
      for (const i of lists[li]) dst.push(i);
    }
    for (const [s, list] of bySpec) {
      let grp = groups.get(s.name);
      if (!grp) {
        grp = new THREE.Group();
        grp.name = s.name;
        model.add(grp);
        groups.set(s.name, grp);
      }
      const piece = new THREE.Mesh(subset(g, list, n), mesh.material);
      piece.name = `${mesh.name || 'mesh'}@${s.name}`;
      // the piece keeps the mesh's own transform (quantized models scale/offset it)
      m.multiplyMatrices(toModel, mesh.matrixWorld);
      m.decompose(piece.position, piece.quaternion, piece.scale);
      grp.add(piece);
      made++;
    }
    if (rest.length) mesh.geometry = subset(g, rest, n);
    else mesh.removeFromParent();
  }
  model.updateMatrixWorld(true);
  return made;
}

function prism(spec, loose) {
  const re = (s) => (s ? new RegExp(s) : null);
  if (spec.box) {
    const [a, b] = spec.box;
    spec = { ...spec, top: [[a[0], a[2]], [b[0], a[2]], [b[0], b[2]], [a[0], b[2]]], y: [a[1], b[1]] };
  }
  const along = spec.side ? 'z' : 'y';
  const poly = spec.side ?? spec.top;
  const range = spec.side ? spec.z : spec.y;
  const box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  for (const [a, b] of poly) {
    const p = along === 'z' ? [a, b, 0] : [a, 0, b];
    for (const i of [0, 1, 2]) {
      box.min[i] = Math.min(box.min[i], p[i]);
      box.max[i] = Math.max(box.max[i], p[i]);
    }
  }
  const ax = along === 'z' ? 2 : 1;
  box.min[ax] = Math.min(...range);
  box.max[ax] = Math.max(...range);
  const mat = re(spec.mat);
  const not = re(spec.not);
  return {
    box,
    min: spec.min ?? 0.9,
    // the light copy (sloppy simplified, pieces may be fused) is cut everywhere:
    // it is only drawn while the camera moves
    cut: loose ? /./ : re(spec.cut),
    wants: (name) => (!mat || mat.test(name)) && !(not && not.test(name)),
    has(x, y, z) {
      if (x < box.min[0] || x > box.max[0] || y < box.min[1] || y > box.max[1] || z < box.min[2] || z > box.max[2]) {
        return false;
      }
      return along === 'z' ? inPoly(poly, x, y) : inPoly(poly, x, z);
    },
  };
}

function inPoly(poly, x, y) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function bounds(P) {
  const b = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  for (let i = 0; i < P.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      if (P[i + k] < b.min[k]) b.min[k] = P[i + k];
      if (P[i + k] > b.max[k]) b.max[k] = P[i + k];
    }
  }
  return b;
}

const overlaps = (a, b) => [0, 1, 2].every((k) => a.min[k] <= b.max[k] && a.max[k] >= b.min[k]);

function seq(n) {
  const a = new Uint32Array(n);
  for (let i = 0; i < n; i++) a[i] = i;
  return a;
}

/**
 * Connected pieces of a mesh: vertices joined by triangles, and vertices at the
 * same position (models split vertices along UV and normal seams, which would
 * otherwise cut one panel into strips).
 */
export function components(index, n, P) {
  const parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (a) => {
    while (parent[a] !== a) {
      parent[a] = parent[parent[a]];
      a = parent[a];
    }
    return a;
  };
  const join = (a, b) => {
    a = find(a);
    b = find(b);
    if (a !== b) parent[a] = b;
  };
  // weld by position (0.1 mm grid)
  const seen = new Map();
  for (let i = 0; i < n; i++) {
    const k =
      (Math.round(P[i * 3] * 1e4) + 60000) * 1.2e10 +
      (Math.round(P[i * 3 + 1] * 1e4) + 60000) * 1.2e5 +
      (Math.round(P[i * 3 + 2] * 1e4) + 60000);
    const j = seen.get(k);
    if (j === undefined) seen.set(k, i);
    else join(i, j);
  }
  const used = new Uint8Array(n);
  for (let i = 0; i < index.length; i += 3) {
    join(index[i], index[i + 1]);
    join(index[i], index[i + 2]);
    used[index[i]] = used[index[i + 1]] = used[index[i + 2]] = 1;
  }
  const of = new Int32Array(n).fill(-1);
  const ids = new Map();
  for (let i = 0; i < n; i++) {
    if (!used[i]) continue;
    const r = find(i);
    if (!ids.has(r)) ids.set(r, ids.size);
    of[i] = ids.get(r);
  }
  return { of, count: ids.size };
}

/** Geometry that shares every attribute with `g` but draws only `list`. */
export function subset(g, list, n) {
  const out = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(g.attributes)) out.setAttribute(k, a);
  for (const [k, a] of Object.entries(g.morphAttributes)) out.morphAttributes[k] = a;
  out.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(list) : new Uint16Array(list), 1));
  // bounds of the vertices actually drawn (three would measure the whole buffer)
  const pos = g.attributes.position;
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  for (const i of list) box.expandByPoint(v.fromBufferAttribute(pos, i));
  out.boundingBox = box;
  out.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  out.name = g.name;
  return out;
}
