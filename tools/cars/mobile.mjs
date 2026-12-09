#!/usr/bin/env node
/**
 * Phone variant of a baked car: public/cars/<id>/car-mobile.glb
 *
 *   node tools/cars/mobile.mjs              every car with a car.glb (skips up-to-date ones)
 *   node tools/cars/mobile.mjs <id> [...]   just these cars (always rebuilds)
 *
 * Phones load this file instead of car.glb (+ car-lite.glb), see src/core/device.js.
 * It is made from the baked car.glb, so the node names, groups and materials the app
 * relies on (doors, wheels, lamps, steering wheel) are exactly the same:
 *
 *  - geometry: the regular (topology-aware) meshopt simplifier, down to
 *    `mobile.triangles` (default 400k). Unlike the sloppy lite copy it keeps
 *    silhouettes and panel gaps, because on a phone this copy is also the still frame.
 *  - textures: WebP at `mobile.textureSize` (default 1024). A 2048² texture costs
 *    ~22 MB of GPU memory with mipmaps, a 1024² one ~5.5 MB: this is what keeps
 *    mobile Safari from killing the tab.
 *
 * Writes `fileMobile` and `mobile: { bytes, triangles }` into the manifest entry.
 * bake.mjs runs this automatically after every bake.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { simplify, weld, prune, textureCompress, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join as pjoin } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readManifest, writeManifest, carById, ROOT } from './manifest.mjs';

export const MOBILE_DEFAULTS = { triangles: 400000, textureSize: 1024, error: 0.004 };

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

/** Sloppy-simplifies primitives that are still big and mostly unwelded. */
function sloppyUnwelded(doc, ratio, minTris, any = false, skip = null) {
  let n = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const idx = prim.getIndices();
      const pos = prim.getAttribute('POSITION');
      if (!idx || !pos || prim.getMode() !== 4) continue;
      const tris = idx.getCount() / 3;
      if (tris < minTris || (!any && pos.getCount() < tris * 1.2)) continue;
      const mname = prim.getMaterial()?.getName() ?? '';
      if (skip && (skip.test(mname) || /wheel|rim|tire|tyre|spoke/i.test(mname))) continue;
      const src = new Uint32Array(idx.getArray());
      const p = pos.getArray();
      const positions = p instanceof Float32Array ? p : Float32Array.from(p);
      const target = Math.max(300, Math.floor(tris * ratio)) * 3;
      const [out] = MeshoptSimplifier.simplifySloppy(src, positions, pos.getElementSize(), null, target, 0.02);
      if (!out.length) continue;
      idx.setArray(out);
      n++;
    }
  }
  return n;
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
    const ratio = cfg.triangles / before;
    stripUnusedUVs(doc);
    await doc.transform(
      weld(),
      simplify({ simplifier: MeshoptSimplifier, ratio, error: cfg.error }),
    );
    // Sources with unwelded triangles (every corner its own vertex because of
    // UV/normal seams) don't simplify at all: meshopt treats each edge as a border.
    // Those primitives fall back to sloppy (topology-free) simplification.
    // Welded meshes with many UV seams stop at the error cap: allow a coarser
    // error before falling back to sloppy simplification.
    if (countTriangles(doc) > cfg.triangles * 1.25) {
      const now = countTriangles(doc);
      await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: cfg.triangles / now, error: cfg.retryError ?? 0.03 }));
    }
    if (countTriangles(doc) > cfg.triangles * 1.25) {
      const n = sloppyUnwelded(doc, ratio, cfg.minSloppy ?? 4000);
      console.log(`${car.id}: sloppy-simplified ${n} unwelded primitives`);
    }
    // Models built from thousands of tiny separate parts can't collapse with
    // normal simplification either: sloppy-simplify the big non-paint, non-glass
    // primitives (sloppy shading on large smooth panels looks wrong).
    const left = countTriangles(doc);
    if (left > cfg.triangles * 1.25) {
      const keep = [...(car.runtime?.materials?.paint ?? []), ...(car.runtime?.materials?.glass ?? [])];
      const skip = keep.length ? new RegExp(`^(${keep.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`) : null;
      const n = sloppyUnwelded(doc, Math.max(0.2, cfg.triangles / left), cfg.minSloppy ?? 4000, true, skip);
      console.log(`${car.id}: sloppy-simplified ${n} more primitives (paint and glass kept)`);
    }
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
