#!/usr/bin/env node
/**
 * Bake a downloaded car into a small, Pi-friendly GLB.
 *
 *   node tools/cars/bake.mjs <car-id> [source.gltf|glb]     bake to public/cars/<id>/car.glb
 *   node tools/cars/bake.mjs <car-id> [source] --inspect      print nodes + materials of the source
 *
 * The source defaults to the file tools/cars/fetch.mjs downloaded. Steps, driven by
 * the car's `bake` block in public/cars/manifest.json:
 *
 *  1. flatten: every mesh to the scene root with its transform baked in.
 *     `mirror` rebuilds a part the source modelled open from its closed twin on the
 *     other side; `pose` turns a part (a raised engine cover) shut about a pivot.
 *  2. drop: nodes (`dropNodes`) and materials (`dropMaterials`) matching these
 *     regexes: logos, badges, stickers, damage variants, studio floors. No trademarks ship.
 *     Then `restyle` recolours sources exported without their colours and `opaque`
 *     fixes exports that marked every material see-through.
 *  3. orient: rotate so the nose points +X and the roof +Y (car space, see
 *     src/car/dimensions.js; source axes in `forward` / `up`, turned by `yawDeg`), scale so the body
 *     is `lengthM` long, tyres on y = 0, wheelbase centre at x = 0 (`centerX`).
 *  4. split: lamp materials shared by several lamps (`split`: { name: 'xz' }) are
 *     cut per triangle into "<name>@FL", "@FR", "@BL", "@BR" so each lamp can
 *     light on its own (indicators, brake vs. reverse).
 *  5. retag (`retag`): triangles of a material inside a box get their own material
 *     (lamp lenses that share a material with trim). `stripes` likewise moves
 *     the white racing stripes painted into a body texture to their own material,
 *     so the body colour can change under them.
 *     group: `groups` { name: [path regexes | boxes] } collects the parts the app
 *     moves (doors, lids, wheels, calipers, steering wheel) under named nodes. A box
 *     with `tri: true` cuts single triangles out of merged meshes (e.g. one mesh
 *     holding all four rims). A group named `drop` is deleted (logos cut out of
 *     shared meshes). `turn` { group: degrees } straightens wheels modelled
 *     steered.
 *  6. clean + join: dedup, prune, weld, then merge meshes sharing a material
 *     within each group (fewer draw calls). Simplify only above `maxTriangles`.
 *  7. textures: WebP, capped at `textureSize` (GPU memory on the Pi).
 *  8. compress: EXT_meshopt_compression (decoded by three's MeshoptDecoder).
 *  9. heavy cars (over `liteTriangles`) are marked `fileLite`: the app draws the
 *     copy from step 10 while moving and the full car.glb once everything is still.
 * 10. mobile: car-mobile.glb for phones (tools/cars/mobile.mjs, `bake.mobile`).
 *
 * Writes public/cars/<id>/car.glb and the bake stats back into the manifest.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import {
  dedup, prune, weld, join, simplify, textureCompress, meshopt, getBounds, clearNodeTransform, clearNodeParent,
  transformMesh, inspect,
} from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import draco3d from 'draco3dgltf';
import { readdir, mkdir, stat, copyFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join as pjoin, dirname } from 'node:path';
import { readManifest, writeManifest, carById, ROOT } from './manifest.mjs';
import { bakeMobile } from './mobile.mjs';

const args = process.argv.slice(2);
const INSPECT = args.includes('--inspect');
const [id, arg] = args.filter((a) => !a.startsWith('--'));
if (!id) {
  console.error('usage: node tools/cars/bake.mjs <car-id> [source | --inspect]');
  process.exit(1);
}

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    'meshopt.encoder': MeshoptEncoder,
    'meshopt.decoder': MeshoptDecoder,
    'draco3d.decoder': await draco3d.createDecoderModule(),
  });

const manifest = await readManifest();
const car = carById(manifest, id);
const cfg = {
  forward: '+x',
  up: '+y',
  maxTriangles: 200000,
  textureSize: 2048,
  ...car.bake,
};

const source = arg ?? (await defaultSource(id));
const doc = await io.read(source);
const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];

if (INSPECT) {
  printInspect();
  process.exit(0);
}

// Rigged sources (game rips with a skeleton): the bind pose is what we want, so drop the
// skins and joint weights and let the flatten step bake the node transforms into the meshes.
{
  let skinned = 0;
  for (const node of doc.getRoot().listNodes()) {
    if (!node.getSkin()) continue;
    node.setSkin(null);
    skinned++;
  }
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      for (const sem of prim.listSemantics().filter((x) => /^(JOINTS|WEIGHTS)_/.test(x))) prim.setAttribute(sem, null);
    }
  }
  for (const skin of doc.getRoot().listSkins()) skin.dispose();
  if (skinned) console.log(`unskinned ${skinned} nodes`);
}

const before = countTriangles();
// Output uses meshopt only: drop source compression extensions (Draco etc.).
for (const ext of doc.getRoot().listExtensionsUsed()) {
  if (/draco|meshopt|quantization/i.test(ext.extensionName)) ext.dispose();
}

// ---- 1. flatten: every mesh node to the scene root, transforms baked in ----
const meshNodes = doc.getRoot().listNodes().filter((n) => n.getMesh());
const path = new Map(); // node -> "Parent/Child" name path from the source, for matching
for (const node of meshNodes) {
  const names = [];
  for (let n = node; n; n = n.getParentNode()) names.unshift(n.getName());
  path.set(node, names.join('/'));
}
for (const node of meshNodes) {
  if (node.getMesh().listParents().filter((p) => p.propertyType === 'Node').length > 1) {
    node.setMesh(node.getMesh().clone()); // shared mesh: give this node its own copy
  }
  clearNodeParent(node);
  clearNodeTransform(node);
}
for (const node of doc.getRoot().listNodes()) if (!node.getMesh()) node.dispose();

// ---- 1b. mirror: replace parts the source modelled open with mirrored copies of
// their closed twin on the other side. `mirror`: [{ drop: regex, from: regex,
// axis: 'x' | 'y' | 'z' (source axis across the car, default 'x'), at: 0 }]: nodes
// whose path matches `drop` go, every node matching `from` is copied, mirrored
// across the plane axis = at, and takes the dropped part's place.
for (const mr of cfg.mirror ?? []) {
  const drop = new RegExp(mr.drop);
  const from = new RegExp(mr.from);
  const k = 'xyz'.indexOf(mr.axis ?? 'x');
  const m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  m[k * 5] = -1;
  m[12 + k] = 2 * (mr.at ?? 0);
  let n = 0;
  for (const node of [...path.keys()]) {
    if (!drop.test(path.get(node))) continue;
    node.dispose();
    path.delete(node);
  }
  for (const node of [...path.keys()]) {
    const p = path.get(node);
    if (!from.test(p)) continue;
    const copy = doc.createNode().setMesh(node.getMesh().clone());
    scene.addChild(copy);
    transformMesh(copy.getMesh(), m);
    path.set(copy, `${p}#mirror`);
    n++;
  }
  console.log(`mirror ${mr.from} → ${n} nodes (dropped ${mr.drop})`);
}

// ---- 1c. pose: turn parts the source modelled open (a raised engine cover) shut.
// `pose`: [{ node: regex, axis: 'x' | 'y' | 'z' (source axis), deg, pivot: [x, y, z] }]
// in SOURCE coordinates (before orient/scale).
for (const ps of cfg.pose ?? []) {
  const rx = new RegExp(ps.node);
  const [px, py, pz] = ps.pivot;
  const r = axisAngle(`+${ps.axis}`, (ps.deg * Math.PI) / 180);
  const m = mul4([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, px, py, pz, 1], mul4(r, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -px, -py, -pz, 1]));
  let n = 0;
  for (const node of path.keys()) {
    if (!rx.test(path.get(node))) continue;
    transformMesh(node.getMesh(), m);
    n++;
  }
  console.log(`pose ${ps.node}: ${n} nodes turned ${ps.deg}° about ${ps.axis}`);
}

// ---- 2. drop logos, decals, duplicates and studio props (before sizing, so a
// display floor or backdrop never counts towards the car's bounds) ----
const re = (list) => (list?.length ? new RegExp(list.join('|')) : null);
const dropNode = re(cfg.dropNodes);
const dropMat = re(cfg.dropMaterials);
let dropped = 0;
for (const node of [...path.keys()]) {
  if (dropNode?.test(path.get(node))) {
    node.dispose();
    path.delete(node);
    dropped++;
    continue;
  }
  for (const prim of node.getMesh().listPrimitives()) {
    if (dropMat?.test(prim.getMaterial()?.getName() ?? '')) {
      node.getMesh().removePrimitive(prim);
      dropped++;
    }
  }
}
console.log(`dropped ${dropped} nodes/primitives`);

// `restyle`: { "<material regex>": { color: '#rrggbb', metallic, roughness, alpha } }
// for sources exported without their colours (every material plain grey). Every
// matching entry applies, in order; a material with a base colour texture keeps
// its colour unless the entry says `textured: true`.
for (const [rx, st] of Object.entries(cfg.restyle ?? {})) {
  const r = new RegExp(rx);
  for (const m of doc.getRoot().listMaterials()) {
    if (!r.test(m.getName())) continue;
    if (st.color && (!m.getBaseColorTexture() || st.textured)) {
      const rgb = [1, 3, 5].map((i) => (parseInt(st.color.slice(i, i + 2), 16) / 255) ** 2.2);
      m.setBaseColorFactor([...rgb, st.alpha ?? 1]);
    } else if (st.alpha != null) {
      const c = m.getBaseColorFactor();
      m.setBaseColorFactor([c[0], c[1], c[2], st.alpha]);
    }
    if (st.alpha != null) m.setAlphaMode(st.alpha < 1 ? 'BLEND' : 'OPAQUE');
    if (st.metallic != null) m.setMetallicFactor(st.metallic);
    if (st.roughness != null) m.setRoughnessFactor(st.roughness);
  }
}

// `stripes`: { "<material>": { name, color: '#rrggbb', min: 200 } } for sources that
// draw white racing stripes into the body colour texture. Triangles whose texel is
// near white get their own plain material, the rest lose the texture, so the paint
// colour can be changed and the stripes stay white.
for (const [mname, st] of Object.entries(cfg.stripes ?? {})) {
  const body = doc.getRoot().listMaterials().find((m) => m.getName() === mname);
  const tex = body?.getBaseColorTexture();
  if (!tex) {
    console.warn(`stripes: no textured material ${mname}`);
    continue;
  }
  const { data, info } = await sharp(tex.getImage()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const rgb = [1, 3, 5].map((i) => (parseInt(st.color.slice(i, i + 2), 16) / 255) ** 2.2);
  const stripe = body.clone().setName(st.name).setBaseColorTexture(null).setBaseColorFactor([...rgb, 1]);
  body.setBaseColorTexture(null).setBaseColorFactor([1, 1, 1, 1]);
  const min = st.min ?? 200;
  const texel = (v, size) => Math.min(size - 1, Math.floor((v - Math.floor(v)) * size));
  let n = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMaterial() !== body) continue;
      const uv = prim.getAttribute('TEXCOORD_0');
      const idx = prim.getIndices();
      const count = idx ? idx.getCount() : uv.getCount();
      const lists = [[], []];
      const t = [0, 0];
      for (let i = 0; i < count; i += 3) {
        const tri = [0, 1, 2].map((k) => (idx ? idx.getScalar(i + k) : i + k));
        let u = 0;
        let v = 0;
        for (const j of tri) {
          uv.getElement(j, t);
          u += t[0] / 3;
          v += t[1] / 3;
        }
        const o = (texel(v, info.height) * info.width + texel(u, info.width)) * info.channels;
        lists[data[o] > min && data[o + 1] > min && data[o + 2] > min ? 1 : 0].push(...tri);
      }
      if (!lists[1].length) continue;
      const indices = (list) => doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(list));
      const white = prim.clone().setMaterial(stripe).setIndices(indices(lists[1]));
      mesh.addPrimitive(white);
      if (lists[0].length) prim.setIndices(indices(lists[0]));
      else {
        mesh.removePrimitive(prim);
        prim.dispose();
      }
      n += lists[1].length / 3;
    }
  }
  console.log(`stripes ${mname}: ${n} triangles → ${st.name}`);
}

// `opaque`: [material regexes] made fully opaque. Some exports mark every material
// as alpha-blended at 25 % (a whole car seen as a ghost); glass keeps its own entry.
const opaqueMat = re(cfg.opaque);
if (opaqueMat) {
  for (const m of doc.getRoot().listMaterials()) {
    if (!opaqueMat.test(m.getName())) continue;
    const c = m.getBaseColorFactor();
    m.setAlphaMode('OPAQUE').setBaseColorFactor([c[0], c[1], c[2], 1]);
  }
}

// `smooth`: { materials: [regexes], angle: degrees (default 40) } rebuilds the
// normals of game exports that ship every triangle flat-shaded (each corner its own
// vertex with the face normal). Under the app's glossy paint and glass such a body
// shows every triangle as a facet. A corner takes the area-weighted average of the
// faces around its position that bend less than `angle` from its own face, so panel
// creases stay sharp.
if (cfg.smooth) {
  const rx = re(cfg.smooth.materials);
  const cosMax = Math.cos(((cfg.smooth.angle ?? 40) * Math.PI) / 180);
  let n = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      if (!rx.test(prim.getMaterial()?.getName() ?? '') || prim.getMode() !== 4) continue;
      smoothPrimitive(prim, cosMax);
      n++;
    }
  }
  console.log(`smooth: rebuilt normals of ${n} primitives`);
}

// ---- 3. orient + scale + place: car space, nose +X, roof +Y, tyres on y = 0 ----
const rot = new Float32Array(16);
{
  const q = orientation(cfg.forward, cfg.up);
  const [x, y, z, w] = q;
  // column-major rotation matrix from quaternion
  rot.set([
    1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0,
    2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
    2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0,
    0, 0, 0, 1,
  ]);
  // `pitchDeg`: level a source modelled with rake (front and rear tyres not on one
  // plane). Positive lifts the nose, so the rear tyres come down onto the ground.
  if (cfg.pitchDeg) {
    const a = (cfg.pitchDeg * Math.PI) / 180;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    const r = [...rot];
    for (let col = 0; col < 4; col++) {
      const [x0, y0] = [r[col * 4], r[col * 4 + 1]];
      rot[col * 4] = c * x0 - sn * y0;
      rot[col * 4 + 1] = sn * x0 + c * y0;
    }
  }
}
// `yawDeg`: some sources sit slightly turned on the ground; turn them about the
// source up axis first so the car lines up with the axes (group boxes stay in
// source coordinates).
if (cfg.yawDeg) rot.set(mul4(rot, axisAngle(cfg.up, (cfg.yawDeg * Math.PI) / 180)));
const meshes = doc.getRoot().listMeshes();
for (const mesh of meshes) transformMesh(mesh, rot);
let b = getBounds(scene);
const size = b.max.map((v, i) => v - b.min[i]);
const s = cfg.lengthM ? cfg.lengthM / size[0] : 1;
const cx = cfg.centerX ?? (b.min[0] + b.max[0]) / 2;
const place = [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, -cx * s, -b.min[1] * s, (-(b.min[2] + b.max[2]) / 2) * s, 1];
for (const mesh of meshes) transformMesh(mesh, place);
b = getBounds(scene);

// ---- 3b. drop logo geometry merged into bigger meshes ----------------------------
// `dropBoxes`: [{ box: [[x,y,z],[x,y,z]] in CAR space (metres, after placing),
// material?: regex, maxTris?: n }]. Inside a material-matching primitive, every
// connected piece (triangles sharing vertices) lying fully in the box and no larger
// than maxTris (default 3000) is removed: modelled script lettering and roundels
// that the source merged into the body or trim mesh. With `tri: true` every
// matching triangle whose centre is in the box goes instead (lettering welded to
// a larger piece).
for (const db of cfg.dropBoxes ?? []) {
  const [lo, hi] = [0, 1].map((k) => db.box[0].map((v, i) => (k ? Math.max(v, db.box[1][i]) : Math.min(v, db.box[1][i]))));
  const mat = db.material ? new RegExp(db.material) : null;
  const maxTris = db.maxTris ?? 3000;
  const v = [0, 0, 0];
  let removed = 0;
  for (const node of path.keys()) {
    for (const prim of node.getMesh().listPrimitives()) {
      if (mat && !mat.test(prim.getMaterial()?.getName() ?? '')) continue;
      const pos = prim.getAttribute('POSITION');
      const idx = prim.getIndices();
      if (!idx || prim.getMode() !== 4) continue;
      const ia = idx.getArray();
      // union-find over vertices, joined through triangles and identical positions
      const parent = new Int32Array(pos.getCount()).map((_, i) => i);
      const find = (i) => {
        while (parent[i] !== i) i = parent[i] = parent[parent[i]];
        return i;
      };
      const unite = (a, b) => (parent[find(a)] = find(b));
      const seen = new Map();
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, v);
        const key = v.map((x) => Math.round(x * 1e5)).join(',');
        if (seen.has(key)) unite(i, seen.get(key));
        else seen.set(key, i);
      }
      for (let t = 0; t < ia.length; t += 3) {
        unite(ia[t], ia[t + 1]);
        unite(ia[t], ia[t + 2]);
      }
      const comp = new Map(); // root -> { tris, inside }
      for (let t = 0; t < ia.length; t += 3) {
        const r = find(ia[t]);
        if (!comp.has(r)) comp.set(r, { tris: 0, inside: true });
        const c = comp.get(r);
        c.tris++;
        for (let k = 0; k < 3 && c.inside; k++) {
          pos.getElement(ia[t + k], v);
          if (v.some((x, i) => x < lo[i] || x > hi[i])) c.inside = false;
        }
      }
      const keep = [];
      for (let t = 0; t < ia.length; t += 3) {
        const c = comp.get(find(ia[t]));
        let drop = c.inside && c.tris <= maxTris;
        if (db.tri) {
          const ctr = [0, 0, 0];
          for (let k = 0; k < 3; k++) {
            pos.getElement(ia[t + k], v);
            for (let i = 0; i < 3; i++) ctr[i] += v[i] / 3;
          }
          drop = ctr.every((x, i) => x >= lo[i] && x <= hi[i]);
        }
        if (drop) {
          removed++;
          continue;
        }
        keep.push(ia[t], ia[t + 1], ia[t + 2]);
      }
      if (keep.length !== ia.length) prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(keep)));
    }
  }
  console.log(`dropBoxes: removed ${removed} triangles in [${lo}]..[${hi}]`);
}
// `reground: true`: after dropBoxes removed stray parts that sat below the car
// (display props merged into the source), put the tyres back on y = 0.
if (cfg.reground) {
  const nb = getBounds(scene);
  const t = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -nb.min[1], 0, 1];
  for (const mesh of doc.getRoot().listMeshes()) transformMesh(mesh, t);
  console.log(`reground: lifted ${(-nb.min[1]).toFixed(3)} m`);
}

// ---- 4. split shared lamp materials by region so each lamp can light alone ----
for (const [matName, axes] of Object.entries(cfg.split ?? {})) {
  const mat = doc.getRoot().listMaterials().find((m) => m.getName() === matName);
  if (!mat) {
    console.warn(`split: no material ${matName}`);
    continue;
  }
  const clones = new Map();
  for (const node of path.keys()) {
    const mesh = node.getMesh();
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMaterial() !== mat) continue;
      for (const [region, part] of splitPrimitive(prim, axes)) {
        if (!clones.has(region)) clones.set(region, mat.clone().setName(`${matName}@${region}`));
        part.setMaterial(clones.get(region));
        mesh.addPrimitive(part);
      }
      mesh.removePrimitive(prim);
      prim.dispose();
    }
  }
  console.log(`split ${matName} → ${[...clones.keys()].join(', ')}`);
}

// ---- 5. groups: runtime-addressable parts (doors, wheels, steering wheel) ----
// An entry is a regex on the source node path, or { box: [[x,y,z], [x,y,z]],
// material?: regex, not?: regex, node?: regex on the path } in SOURCE coordinates: nodes whose bounds centre
// falls inside the box (and whose material matches) join the group. Boxes are for
// models whose nodes are only named after their material.
const toCar = (v) => {
  const a = applyMat(rot, v);
  return applyMat(place, a);
};

// ---- 5a. retag: give the triangles of a shared material inside a box their own
// material, e.g. the lamp lenses of a model whose lamps share "chrome" or
// "clearglass" with the trim, so the lamp alone can light up.
// `retag`: { newName: [{ box: [[x,y,z], [x,y,z]] (source coords), material: regex,
//   node?: regex on the source node path (only those nodes) }] }
for (const [newName, list] of Object.entries(cfg.retag ?? {})) {
  let mat = null;
  let n = 0;
  for (const e of list) {
    const a = toCar(e.box[0]);
    const c = toCar(e.box[1]);
    const min = a.map((v, i) => Math.min(v, c[i]));
    const max = a.map((v, i) => Math.max(v, c[i]));
    const mrx = new RegExp(e.material);
    const nrx = e.node ? new RegExp(e.node) : null;
    for (const node of path.keys()) {
      if (nrx && !nrx.test(path.get(node))) continue;
      const mesh = node.getMesh();
      for (const prim of mesh.listPrimitives()) {
        if (!mrx.test(prim.getMaterial()?.getName() ?? '')) continue;
        const parts = new Map(cutPrimitive(prim, (p) => (p.every((v, i) => v >= min[i] && v <= max[i]) ? 'in' : 'out')));
        if (!parts.has('in')) continue;
        mat ??= prim.getMaterial().clone().setName(newName);
        parts.get('in').setMaterial(mat);
        for (const part of parts.values()) mesh.addPrimitive(part);
        mesh.removePrimitive(prim);
        prim.dispose();
        n++;
      }
    }
  }
  console.log(`retag ${newName}: ${n} primitives`);
}

const groups = Object.entries(cfg.groups ?? {}).map(([name, list]) => {
  const rx = re(list.filter((e) => typeof e === 'string'));
  const boxes = list.filter((e) => typeof e === 'object').map((e) => {
    const a = toCar(e.box[0]);
    const c = toCar(e.box[1]);
    return {
      min: a.map((v, i) => Math.min(v, c[i])),
      max: a.map((v, i) => Math.max(v, c[i])),
      mat: e.material ? new RegExp(e.material) : null,
      not: e.not ? new RegExp(e.not) : null,
      node: e.node ? new RegExp(e.node) : null,
      tri: !!e.tri,
    };
  });
  return { name, rx, boxes, node: null };
});
const groupNode = (g) => {
  if (!g.node) {
    g.node = doc.createNode(g.name);
    scene.addChild(g.node);
  }
  return g.node;
};
// Boxes with `tri: true` cut per triangle (centroid inside the box) out of meshes
// whose material matches: for sources that merge e.g. all four rims into one mesh.
for (const g of groups) {
  for (const b of g.boxes.filter((bx) => bx.tri)) {
    for (const node of [...path.keys()]) {
      if (b.node && !b.node.test(path.get(node))) continue;
      const mesh = node.getMesh();
      for (const prim of mesh.listPrimitives()) {
        const mname = prim.getMaterial()?.getName() ?? '';
        if ((b.mat && !b.mat.test(mname)) || (b.not && b.not.test(mname))) continue;
        const parts = new Map(cutPrimitive(prim, (c) => c.every((v, i) => v >= b.min[i] && v <= b.max[i]) ? 'in' : 'out'));
        if (!parts.has('in')) continue;
        const piece = doc.createMesh().addPrimitive(parts.get('in'));
        groupNode(g).addChild(doc.createNode().setMesh(piece));
        mesh.removePrimitive(prim);
        if (parts.has('out')) mesh.addPrimitive(parts.get('out'));
        prim.dispose();
      }
      if (!mesh.listPrimitives().length) {
        path.delete(node);
        node.dispose();
      }
    }
  }
}
for (const node of path.keys()) {
  const p = path.get(node);
  node.setName('');
  const nb = getBounds(node);
  const c = nb.min.map((v, i) => (v + nb.max[i]) / 2);
  const mats = node.getMesh().listPrimitives().map((pr) => pr.getMaterial()?.getName() ?? '').join(' ');
  const g = groups.find((gr) => gr.rx?.test(p) || gr.boxes.some((b) => !b.tri && (!b.node || b.node.test(p)) &&
    c.every((v, i) => v >= b.min[i] && v <= b.max[i]) && (!b.mat || b.mat.test(mats)) && !(b.not && b.not.test(mats))));
  if (!g) continue;
  scene.removeChild(node);
  groupNode(g).addChild(node);
}
for (const g of groups) if (!g.node) console.warn(`group ${g.name}: nothing matched`);
// `turn` { group: degrees }: turn a group about the vertical axis through its
// centre, for sources modelled with the front wheels steered.
for (const [name, deg] of Object.entries(cfg.turn ?? {})) {
  const g = groups.find((gr) => gr.name === name);
  if (!g?.node) {
    console.warn(`turn: no group ${name}`);
    continue;
  }
  const gb = getBounds(g.node);
  const c = gb.min.map((v, i) => (v + gb.max[i]) / 2);
  const r = axisAngle('+y', (deg * Math.PI) / 180);
  const m = mul4([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, c[0], c[1], c[2], 1], mul4(r, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -c[0], -c[1], -c[2], 1]));
  for (const child of g.node.listChildren()) transformMesh(child.getMesh(), m);
}
// The special group `drop` is deleted: for logos that share a mesh and material
// with real parts (cut them out with `tri: true` boxes).
for (const g of groups.filter((gr) => gr.name === 'drop' && gr.node)) {
  for (const c of g.node.listChildren()) c.dispose();
  g.node.dispose();
  console.log('dropped group drop');
}

await doc.transform(dedup({ keepUniqueNames: true }), prune(), weld());

// ---- 6. simplify ------------------------------------------------------------
const tris = countTriangles();
if (tris > cfg.maxTriangles) {
  const ratio = cfg.maxTriangles / tris;
  console.log(`simplify: ${tris} → ~${cfg.maxTriangles} triangles (ratio ${ratio.toFixed(2)})`);
  await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio, error: cfg.simplifyError ?? 0.002 }));
}

// ---- mask: paint out logos baked into shared texture atlases ----------------
// `maskTextures` { "<texture uri or name regex>": [area, ...] } where an area is
// [x0, y0, x1, y1] in UV fractions (0..1, origin top left), filled with
// `maskColor` (default black), or { rect: [x0, y0, x1, y1], from: '#rrggbb',
// tolerance: 0..441, to: '#rrggbb' } that only recolours pixels close to `from`
// (e.g. brand lettering on a tyre sidewall). For brand marks inside an atlas
// that cannot be dropped as a separate material.
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
for (const [rx, areas] of Object.entries(cfg.maskTextures ?? {})) {
  const tex = doc.getRoot().listTextures().filter((t) => new RegExp(rx).test(t.getURI() || t.getName()));
  if (!tex.length) console.warn(`maskTextures: no texture matches ${rx}`);
  for (const t of tex) {
    const { data, info } = await sharp(Buffer.from(t.getImage())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const { width: w, height: h } = info;
    let n = 0;
    for (const a of areas) {
      const [x0, y0, x1, y1] = Array.isArray(a) ? a : a.rect;
      const from = a.from ? hex(a.from) : null;
      const to = hex(a.to ?? cfg.maskColor ?? '#000000');
      const tol = a.tolerance ?? 90;
      for (let y = Math.floor(y0 * h); y < Math.ceil(y1 * h); y++) {
        for (let x = Math.floor(x0 * w); x < Math.ceil(x1 * w); x++) {
          const i = (y * w + x) * 4;
          if (from && Math.hypot(data[i] - from[0], data[i + 1] - from[1], data[i + 2] - from[2]) > tol) continue;
          data.set(to, i);
          n++;
        }
      }
    }
    const png = await sharp(data, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
    t.setImage(new Uint8Array(png)).setMimeType('image/png');
    console.log(`masked ${n} px in ${t.getURI() || t.getName()}`);
  }
}

// ---- 6. join, 7. textures, 8. compress --------------------------------------
await doc.transform(
  join({ keepNamed: false }),
  prune(),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [cfg.textureSize, cfg.textureSize], quality: 88 }),
);

const outDir = pjoin(ROOT, 'public', 'cars', id);
await mkdir(outDir, { recursive: true });
// Ship the archive's licence text next to the model (CC-BY attribution).
const lic = (await readdir(dirname(source))).find((f) => /^licen[cs]e(\.txt)?$/i.test(f));
if (lic) await copyFile(pjoin(dirname(source), lic), pjoin(outDir, 'LICENSE.txt'));
else console.warn('no license.txt next to the source: add public/cars/<id>/LICENSE.txt by hand');

// ---- 9. heavy cars get a light copy to draw while the camera or car moves ------
// That copy is the phone one (step 10), so nothing extra is written here. A
// "sloppy"-simplified car-lite.glb used to be made; it tore paint and glass.
const heavy = !!cfg.liteTriangles && countTriangles() > cfg.liteTriangles;

await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
const out = pjoin(outDir, 'car.glb');
await io.write(out, doc);

const report = inspect(doc);
const drawCalls = doc.getRoot().listNodes().reduce((n, node) => n + (node.getMesh()?.listPrimitives().length ?? 0), 0);
car.file = `cars/${id}/car.glb`;
car.baked = {
  bytes: (await stat(out)).size,
  triangles: countTriangles(),
  sourceTriangles: before,
  drawCalls,
  materials: doc.getRoot().listMaterials().length,
  textures: report.textures.properties.length,
  size: b.max.map((v, i) => +(v - b.min[i]).toFixed(3)),
};
await writeManifest(manifest);
console.log(`wrote ${out}`);
console.table(car.baked);

// ---- 10. phone variant: car-mobile.glb (tools/cars/mobile.mjs) -------------------
await bakeMobile(car);
if (heavy) car.fileLite = car.fileMobile;
else delete car.fileLite;
await writeManifest(manifest);

// ---------------------------------------------------------------------------

function countTriangles(d = doc) {
  let n = 0;
  for (const node of d.getRoot().listNodes()) {
    for (const p of node.getMesh()?.listPrimitives() ?? []) {
      if (p.getMode() !== 4) continue;
      n += (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3;
    }
  }
  return Math.round(n);
}

/** Column-major 4x4 product a·b. */
function mul4(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}

/** Column-major rotation by `rad` about a source axis given as '+y', '-z', ... */
function axisAngle(axis, rad) {
  const v = [0, 0, 0];
  v['xyz'.indexOf(axis[1])] = axis[0] === '-' ? -1 : 1;
  const [x, y, z] = v;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const t = 1 - c;
  return [
    t * x * x + c, t * x * y + s * z, t * x * z - s * y, 0,
    t * x * y - s * z, t * y * y + c, t * y * z + s * x, 0,
    t * x * z + s * y, t * y * z - s * x, t * z * z + c, 0,
    0, 0, 0, 1,
  ];
}

function applyMat(m, v) {
  return [0, 1, 2].map((i) => m[i] * v[0] + m[4 + i] * v[1] + m[8 + i] * v[2] + m[12 + i]);
}

/**
 * Split a triangle primitive by where each triangle sits on the car (car space).
 * axes 'x' → F (front) / B (back), 'z' → L / R, both → "FL", "BR", ...
 * Returns [[region, primitive], ...]; the parts share the vertex buffers.
 */
function splitPrimitive(prim, axes) {
  return cutPrimitive(prim, ([x, , z]) => {
    let key = '';
    if (axes.includes('x')) key += x > 0 ? 'F' : 'B';
    if (axes.includes('z')) key += z < 0 ? 'L' : 'R'; // car space: -Z is the left side
    return key;
  });
}

/** Smooth normals for a flat-shaded triangle primitive (see `smooth`). Unwelds it
 * first so every corner gets its own normal; the weld step merges them again. */
function smoothPrimitive(prim, cosMax) {
  const idx = prim.getIndices();
  const pos0 = prim.getAttribute('POSITION');
  const count = idx ? idx.getCount() : pos0.getCount();
  const get = (i) => (idx ? idx.getScalar(i) : i);
  for (const sem of prim.listSemantics()) {
    const acc = prim.getAttribute(sem);
    const size = acc.getElementSize();
    const el = new Array(size);
    const out = new Float32Array(count * size);
    for (let i = 0; i < count; i++) {
      acc.getElement(get(i), el);
      for (let k = 0; k < size; k++) out[i * size + k] = el[k];
    }
    prim.setAttribute(sem, doc.createAccessor().setType(acc.getType()).setArray(out));
  }
  prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(Uint32Array.from({ length: count }, (_, i) => i)));
  const P = prim.getAttribute('POSITION').getArray();
  const tris = count / 3;
  const fn = new Float32Array(tris * 3); // area-weighted face normals
  const byPos = new Map();
  for (let t = 0; t < tris; t++) {
    const o = t * 9;
    const ux = P[o + 3] - P[o], uy = P[o + 4] - P[o + 1], uz = P[o + 5] - P[o + 2];
    const vx = P[o + 6] - P[o], vy = P[o + 7] - P[o + 1], vz = P[o + 8] - P[o + 2];
    fn[t * 3] = uy * vz - uz * vy;
    fn[t * 3 + 1] = uz * vx - ux * vz;
    fn[t * 3 + 2] = ux * vy - uy * vx;
    for (let k = 0; k < 3; k++) {
      const key = `${Math.round(P[o + k * 3] * 1e5)},${Math.round(P[o + k * 3 + 1] * 1e5)},${Math.round(P[o + k * 3 + 2] * 1e5)}`;
      if (!byPos.has(key)) byPos.set(key, []);
      byPos.get(key).push(t);
    }
  }
  const unit = (t) => {
    const l = Math.hypot(fn[t * 3], fn[t * 3 + 1], fn[t * 3 + 2]) || 1;
    return [fn[t * 3] / l, fn[t * 3 + 1] / l, fn[t * 3 + 2] / l];
  };
  const N = new Float32Array(count * 3);
  for (let t = 0; t < tris; t++) {
    const own = unit(t);
    for (let k = 0; k < 3; k++) {
      const o = t * 9 + k * 3;
      const key = `${Math.round(P[o] * 1e5)},${Math.round(P[o + 1] * 1e5)},${Math.round(P[o + 2] * 1e5)}`;
      let x = 0, y = 0, z = 0;
      for (const f of byPos.get(key)) {
        const u = unit(f);
        if (u[0] * own[0] + u[1] * own[1] + u[2] * own[2] < cosMax) continue;
        x += fn[f * 3];
        y += fn[f * 3 + 1];
        z += fn[f * 3 + 2];
      }
      const l = Math.hypot(x, y, z) || 1;
      N[(t * 3 + k) * 3] = x / l;
      N[(t * 3 + k) * 3 + 1] = y / l;
      N[(t * 3 + k) * 3 + 2] = z / l;
    }
  }
  prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(N));
}

/** Split a triangle primitive by keyOf(triangle centroid) → [[key, primitive], ...]. */
function cutPrimitive(prim, keyOf) {
  const pos = prim.getAttribute('POSITION');
  const idx = prim.getIndices();
  const count = idx ? idx.getCount() : pos.getCount();
  const get = (i) => (idx ? idx.getScalar(i) : i);
  const buckets = new Map();
  const a = [0, 0, 0];
  for (let t = 0; t < count; t += 3) {
    const c = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      pos.getElement(get(t + k), a);
      for (let i = 0; i < 3; i++) c[i] += a[i] / 3;
    }
    const key = keyOf(c);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(get(t), get(t + 1), get(t + 2));
  }
  const out = [];
  for (const [key, list] of buckets) {
    const part = prim.clone();
    const acc = doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(list));
    part.setIndices(acc);
    out.push([key, part]);
  }
  return out;
}

/** Quaternion that maps the source's forward/up axes onto car space +X/+Y. */
function orientation(forward, up) {
  const axis = (s) => {
    const v = [0, 0, 0];
    v['xyz'.indexOf(s[1])] = s[0] === '-' ? -1 : 1;
    return v;
  };
  const f = axis(forward);
  const u = axis(up);
  const r = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]]; // f × u = right (+Z)
  // Rows of the rotation matrix are the source axes that map to X, Y, Z.
  const m = [f, u, r];
  const [m00, m01, m02] = m[0];
  const [m10, m11, m12] = m[1];
  const [m20, m21, m22] = m[2];
  const t = m00 + m11 + m22;
  let q;
  if (t > 0) {
    const S = Math.sqrt(t + 1) * 2;
    q = [(m21 - m12) / S, (m02 - m20) / S, (m10 - m01) / S, 0.25 * S];
  } else if (m00 > m11 && m00 > m22) {
    const S = Math.sqrt(1 + m00 - m11 - m22) * 2;
    q = [0.25 * S, (m01 + m10) / S, (m02 + m20) / S, (m21 - m12) / S];
  } else if (m11 > m22) {
    const S = Math.sqrt(1 + m11 - m00 - m22) * 2;
    q = [(m01 + m10) / S, 0.25 * S, (m12 + m21) / S, (m02 - m20) / S];
  } else {
    const S = Math.sqrt(1 + m22 - m00 - m11) * 2;
    q = [(m02 + m20) / S, (m12 + m21) / S, 0.25 * S, (m10 - m01) / S];
  }
  return q;
}

function printInspect() {
  const b = getBounds(scene);
  console.log('bounds min', b.min.map((v) => v.toFixed(3)), 'max', b.max.map((v) => v.toFixed(3)));
  console.log('triangles', countTriangles());
  const walk = (node, depth) => {
    const mesh = node.getMesh();
    const info = mesh
      ? ' ' + mesh.listPrimitives().map((p) => `[${p.getMaterial()?.getName() ?? '-'} ${Math.round((p.getIndices()?.getCount() ?? 0) / 3)}t]`).join('')
      : '';
    console.log(`${'  '.repeat(depth)}${node.getName() || '(unnamed)'}${info}`);
    for (const c of node.listChildren()) walk(c, depth + 1);
  };
  for (const n of scene.listChildren()) walk(n, 0);
  console.log('\nmaterials:');
  for (const m of doc.getRoot().listMaterials()) {
    const e = m.getEmissiveFactor();
    console.log(` ${m.getName()}  base=${m.getBaseColorFactor().map((v) => v.toFixed(2))} metal=${m.getMetallicFactor()} rough=${m.getRoughnessFactor()} alpha=${m.getAlphaMode()} emissive=${e.map((v) => v.toFixed(2))}${m.getBaseColorTexture() ? ' tex' : ''}`);
  }
}

async function defaultSource(id) {
  const dir = pjoin(ROOT, '.cars-cache', id);
  if (existsSync(pjoin(dir, 'scene.glb'))) return pjoin(dir, 'scene.glb');
  for (const e of await readdir(pjoin(dir, 'src'), { withFileTypes: true, recursive: true })) {
    if (e.isFile() && /\.(gltf|glb)$/i.test(e.name)) return pjoin(e.parentPath ?? e.path, e.name);
  }
  throw new Error(`no source for ${id}; run tools/cars/fetch.mjs ${id} first`);
}
