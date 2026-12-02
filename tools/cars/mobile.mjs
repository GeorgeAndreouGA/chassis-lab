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
    await doc.transform(
      weld(),
      simplify({ simplifier: MeshoptSimplifier, ratio, error: cfg.error }),
    );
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
