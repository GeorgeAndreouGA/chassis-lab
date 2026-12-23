#!/usr/bin/env node
/**
 * Phone variant of a baked car: public/cars/<id>/car-mobile.glb
 *
 *   node tools/cars/mobile.mjs              every car with a car.glb (skips up-to-date ones)
 *   node tools/cars/mobile.mjs <id> [...]   just these cars (always rebuilds)
 *
 * Phones load this file instead of car.glb; other devices use it as the light copy
 * of heavy cars, see src/core/device.js.
 * It is made from the baked car.glb, so the node names, groups and materials the app
 * relies on (doors, wheels, lamps, steering wheel) are exactly the same:
 *
 *  - geometry: meshopt's topology-aware simplifier, down to `mobile.triangles`
 *    (default 400k), with normals (and UVs where textured) counted in the error and
 *    allowed to collapse across seams. It keeps silhouettes, panel gaps and smooth
 *    paint: on a phone this copy is also the still frame, and on desktop and Pi it
 *    is what gets drawn while the camera moves.
 *  - textures: WebP at `mobile.textureSize` (default 1024). A 2048² texture costs
 *    ~22 MB of GPU memory with mipmaps, a 1024² one ~5.5 MB: this is what keeps
 *    mobile Safari from killing the tab.
 *
 * Writes `fileMobile` and `mobile: { bytes, triangles }` into the manifest entry.
 * bake.mjs runs this automatically after every bake.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, prune, textureCompress, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join as pjoin } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readManifest, writeManifest, carById, ROOT } from './manifest.mjs';

export const MOBILE_DEFAULTS = { triangles: 400000, textureSize: 1024, error: 0.01, retryError: 0.03 };

/**
 * UV sets that no texture reads still split vertices along their seams, which
 * stops the simplifier at every seam: drop them before welding. Tangents go too
 * (three.js rebuilds what it needs from normals).
 */
function stripUnusedUVs(doc) {
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const mat = prim.getMaterial();
      const used = new Set();
      if (mat) {
        for (const info of [mat.getBaseColorTextureInfo(), mat.getNormalTextureInfo(), mat.getMetallicRoughnessTextureInfo(), mat.getOcclusionTextureInfo(), mat.getEmissiveTextureInfo()]) {
          if (info && info.getTexCoord() !== undefined) used.add(info.getTexCoord());
        }
        if (!mat.getBaseColorTexture() && !mat.getNormalTexture() && !mat.getMetallicRoughnessTexture() && !mat.getOcclusionTexture() && !mat.getEmissiveTexture()) used.clear();
        else used.add(0);
      }
      for (const sem of prim.listSemantics()) {
        const m = /^TEXCOORD_(\d+)$/.exec(sem);
        if ((m && !used.has(+m[1])) || sem === 'TANGENT') prim.setAttribute(sem, null);
      }
    }
  }
}

/** Accessor values as floats (positions and normals are stored quantized). */
function floats(accessor) {
  const size = accessor.getElementSize();
  const out = new Float32Array(accessor.getCount() * size);
  const el = [];
  for (let i = 0; i < accessor.getCount(); i++) {
    accessor.getElement(i, el);
    for (let c = 0; c < size; c++) out[i * size + c] = el[c];
  }
  return out;
}

/**
 * Simplifies every primitive to about `ratio` of its triangles. `Permissive` lets
 * the simplifier collapse across UV and normal seams, which is what flat-shaded or
 * heavily split sources need (they would not shrink at all otherwise); counting
 * normals and UVs in the error keeps that from smearing shading or textures.
 * Never use simplifySloppy here: it tears paint and glass into patches.
 */
function simplifySeams(doc, ratio, error) {
  const done = new Set();
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const idx = prim.getIndices();
      const pos = prim.getAttribute('POSITION');
      if (!idx || !pos || prim.getMode() !== 4 || done.has(idx) || idx.getCount() < 3 * 300) continue;
      done.add(idx);
      const attrs = [];
      const weights = [];
      const nrm = prim.getAttribute('NORMAL');
      if (nrm) {
        attrs.push({ data: floats(nrm), size: 3 });
        weights.push(0.6, 0.6, 0.6);
      }
      const uv = prim.getAttribute('TEXCOORD_0');
      if (uv && prim.getMaterial()?.getBaseColorTexture()) {
        attrs.push({ data: floats(uv), size: 2 });
        weights.push(1, 1);
      }
      const stride = weights.length;
      const all = new Float32Array(pos.getCount() * stride);
      let offset = 0;
      for (const { data, size } of attrs) {
        for (let i = 0; i < pos.getCount(); i++) all.set(data.subarray(i * size, (i + 1) * size), i * stride + offset);
        offset += size;
      }
      const src = new Uint32Array(idx.getArray());
      const target = Math.max(300, Math.floor((src.length / 3) * ratio)) * 3;
      const [out] = stride
        ? MeshoptSimplifier.simplifyWithAttributes(src, floats(pos), 3, all, stride, weights, null, target, error, ['Permissive'])
        : MeshoptSimplifier.simplify(src, floats(pos), 3, target, error, ['Permissive']);
      if (out.length) idx.setArray(out);
    }
  }
}

let io = null;
async function getIO() {
  if (io) return io;
  await MeshoptEncoder.ready;
  await MeshoptDecoder.ready;
  await MeshoptSimplifier.ready;
  io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
  return io;
}

/** Builds car-mobile.glb for one manifest entry (mutates `car`, caller writes the manifest). */
export async function bakeMobile(car) {
  const cfg = { ...MOBILE_DEFAULTS, ...(car.bake?.mobile ?? {}) };
  const src = pjoin(ROOT, 'public', car.file);
  const out = src.replace(/car\.glb$/, 'car-mobile.glb');
  const doc = await (await getIO()).read(src);

  const before = countTriangles(doc);
  if (before > cfg.triangles) {
    stripUnusedUVs(doc);
    await doc.transform(weld());
    simplifySeams(doc, cfg.triangles / before, cfg.error);
    // a second, coarser pass for models that stopped at the error limit
    const left = countTriangles(doc);
    if (left > cfg.triangles * 1.25) simplifySeams(doc, cfg.triangles / left, cfg.retryError);
  }
  await doc.transform(
    prune(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [cfg.textureSize, cfg.textureSize], quality: 85 }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  );
  await io.write(out, doc);

  car.fileMobile = car.file.replace(/car\.glb$/, 'car-mobile.glb');
  car.mobile = { bytes: (await stat(out)).size, triangles: countTriangles(doc), textureSize: cfg.textureSize };
  console.log(`${car.id}: ${before} → ${car.mobile.triangles} triangles, ${(car.mobile.bytes / 1e6).toFixed(1)} MB → ${out}`);
  return car.mobile;
}

function countTriangles(d) {
  let n = 0;
  for (const node of d.getRoot().listNodes()) {
    for (const p of node.getMesh()?.listPrimitives() ?? []) {
      if (p.getMode() !== 4) continue;
      n += (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3;
    }
  }
  return Math.round(n);
}

// ---- CLI -------------------------------------------------------------------------
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const ids = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const manifest = await readManifest();
  const cars = ids.length ? ids.map((id) => carById(manifest, id)) : manifest.cars.filter((c) => c.file);
  for (const car of cars) {
    const full = pjoin(ROOT, 'public', car.file);
    if (!existsSync(full)) {
      console.warn(`${car.id}: no ${car.file}, skipped`);
      continue;
    }
    const mob = full.replace(/car\.glb$/, 'car-mobile.glb');
    if (!ids.length && existsSync(mob) && car.fileMobile && (await stat(mob)).mtimeMs >= (await stat(full)).mtimeMs) {
      console.log(`${car.id}: up to date`);
      continue;
    }
    await bakeMobile(car);
    await writeManifest(manifest);
  }
}
