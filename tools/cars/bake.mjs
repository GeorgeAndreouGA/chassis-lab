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
 *  2. orient: rotate so the nose points +X and the roof +Y (car space, see
 *     src/car/dimensions.js; source axes in `forward` / `up`), scale so the body
 *     is `lengthM` long, tyres on y = 0, wheelbase centre at x = 0 (`centerX`).
 *  3. drop: nodes (`dropNodes`) and materials (`dropMaterials`) matching these
 *     regexes: logos, badges, stickers, damage variants. No trademarks ship.
 *  4. split: lamp materials shared by several lamps (`split`: { name: 'xz' }) are
 *     cut per triangle into "<name>@FL", "@FR", "@BL", "@BR" so each lamp can
 *     light on its own (indicators, brake vs. reverse).
 *  5. group: `groups` { name: [path regexes] } collects the parts the app moves
 *     (doors, lids, wheels, calipers, steering wheel) under named nodes.
 *  6. clean + join: dedup, prune, weld, then merge meshes sharing a material
 *     within each group (fewer draw calls). Simplify only above `maxTriangles`.
 *  7. textures: WebP, capped at `textureSize` (GPU memory on the Pi).
 *  8. compress: EXT_meshopt_compression (decoded by three's MeshoptDecoder).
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
import { readdir, mkdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join as pjoin } from 'node:path';
import { readManifest, writeManifest, carById, ROOT } from './manifest.mjs';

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

// ---- 2. orient + scale + place: car space, nose +X, roof +Y, tyres on y = 0 ----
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
}
const meshes = doc.getRoot().listMeshes();
for (const mesh of meshes) transformMesh(mesh, rot);
let b = getBounds(scene);
const size = b.max.map((v, i) => v - b.min[i]);
const s = cfg.lengthM ? cfg.lengthM / size[0] : 1;
const cx = cfg.centerX ?? (b.min[0] + b.max[0]) / 2;
const place = [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, -cx * s, -b.min[1] * s, (-(b.min[2] + b.max[2]) / 2) * s, 1];
for (const mesh of meshes) transformMesh(mesh, place);
b = getBounds(scene);

// ---- 3. drop logos, decals and duplicates (no trademarks in the app) ----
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
const groups = Object.entries(cfg.groups ?? {}).map(([name, list]) => [name, re(list), null]);
for (const node of path.keys()) {
  const p = path.get(node);
  node.setName('');
  const g = groups.find(([, rx]) => rx.test(p));
  if (!g) continue;
  g[2] ??= doc.createNode(g[0]);
  scene.addChild(g[2]);
  scene.removeChild(node);
  g[2].addChild(node);
}
for (const [name, , node] of groups) if (!node) console.warn(`group ${name}: nothing matched`);

await doc.transform(dedup({ keepUniqueNames: true }), prune(), weld());

// ---- 6. simplify ------------------------------------------------------------
const tris = countTriangles();
if (tris > cfg.maxTriangles) {
  const ratio = cfg.maxTriangles / tris;
  console.log(`simplify: ${tris} → ~${cfg.maxTriangles} triangles (ratio ${ratio.toFixed(2)})`);
  await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio, error: cfg.simplifyError ?? 0.002 }));
}

// ---- 6. join, 7. textures, 8. compress --------------------------------------
await doc.transform(
  join({ keepNamed: false }),
  prune(),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [cfg.textureSize, cfg.textureSize], quality: 88 }),
  meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
);

const outDir = pjoin(ROOT, 'public', 'cars', id);
await mkdir(outDir, { recursive: true });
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

// ---------------------------------------------------------------------------

function countTriangles() {
  let n = 0;
  for (const node of doc.getRoot().listNodes()) {
    for (const p of node.getMesh()?.listPrimitives() ?? []) {
      if (p.getMode() !== 4) continue;
      n += (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3;
    }
  }
  return Math.round(n);
}

/**
 * Split a triangle primitive by where each triangle sits on the car (car space).
 * axes 'x' → F (front) / B (back), 'z' → L / R, both → "FL", "BR", ...
 * Returns [[region, primitive], ...]; the parts share the vertex buffers.
 */
function splitPrimitive(prim, axes) {
  const pos = prim.getAttribute('POSITION');
  const idx = prim.getIndices();
  const count = idx ? idx.getCount() : pos.getCount();
  const get = (i) => (idx ? idx.getScalar(i) : i);
  const buckets = new Map();
  const a = [0, 0, 0];
  for (let t = 0; t < count; t += 3) {
    let x = 0;
    let z = 0;
    for (let k = 0; k < 3; k++) {
      pos.getElement(get(t + k), a);
      x += a[0];
      z += a[2];
    }
    let key = '';
    if (axes.includes('x')) key += x > 0 ? 'F' : 'B';
    if (axes.includes('z')) key += z < 0 ? 'L' : 'R'; // car space: -Z is the left side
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
