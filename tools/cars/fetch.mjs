#!/usr/bin/env node
/**
 * Download a car's source model from Sketchfab into .cars-cache/<id>/.
 *
 *   node tools/cars/fetch.mjs <car-id>
 *
 * Reads the car from public/cars/manifest.json (source.sketchfabUid), checks the
 * licence against the allow-list (only free, redistributable licences: CC0,
 * CC-BY, CC-BY-SA), records author + licence back into the manifest, then
 * downloads the glTF archive through the Sketchfab Download API and unzips it.
 *
 * Auth: the Download API needs `Authorization: Token <api token>`. The token is
 * read from SKETCHFAB_API_TOKEN, or injected by a proxy that holds it (in that
 * case leave the variable unset).
 * The source archive is never committed: only the baked output is.
 */
import { mkdir, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { readManifest, writeManifest, ROOT, carById } from './manifest.mjs';

const ALLOWED = { cc0: 'CC0 1.0', by: 'CC BY 4.0', 'by-sa': 'CC BY-SA 4.0' };
// NonCommercial licences: fine while the repo stays private and personal (never sold or
// published), which is how george runs it. Recorded in the manifest and LICENSE.txt.
const NONCOMMERCIAL = { 'by-nc': 'CC BY-NC 4.0', 'by-nc-sa': 'CC BY-NC-SA 4.0' };
Object.assign(ALLOWED, NONCOMMERCIAL);
const API = 'https://api.sketchfab.com/v3';

const id = process.argv[2];
if (!id) {
  console.error('usage: node tools/cars/fetch.mjs <car-id>');
  process.exit(1);
}

const manifest = await readManifest();
const car = carById(manifest, id);
const uid = car.source?.sketchfabUid;
if (!uid) throw new Error(`${id}: source.sketchfabUid missing in manifest`);

// With no variable set, send no header: a proxy that holds the token adds it.
const auth = process.env.SKETCHFAB_API_TOKEN ? { Authorization: `Token ${process.env.SKETCHFAB_API_TOKEN}` } : {};

// 1. Metadata + licence gate (public endpoint, no auth needed).
const meta = await getJson(`${API}/models/${uid}`);
const slug = meta.license?.slug;
if (!ALLOWED[slug]) throw new Error(`${id}: licence "${meta.license?.label}" is not in the allow-list (CC0, CC-BY, CC-BY-SA, CC-BY-NC[-SA])`);
if (!meta.isDownloadable) throw new Error(`${id}: model is not downloadable`);
car.source = {
  ...car.source,
  title: meta.name,
  url: meta.viewerUrl,
  author: meta.user.displayName,
  authorUrl: meta.user.profileUrl,
  license: ALLOWED[slug],
  licenseUrl: meta.license.url.replace(/^http:/, 'https:'),
};
await writeManifest(manifest);
console.log(`${meta.name} by ${meta.user.displayName} (${ALLOWED[slug]}), ${meta.faceCount} faces`);

// 2. Download archive.
const dir = join(ROOT, '.cars-cache', id);
await mkdir(dir, { recursive: true });
const zip = join(dir, 'source.zip');
if (!existsSync(zip)) {
  const dl = await getJson(`${API}/models/${uid}/download`, auth);
  const pick = dl.gltf ?? dl.glb;
  if (!pick?.url) throw new Error(`${id}: no glTF in download options: ${Object.keys(dl).join(', ')}`);
  console.log(`downloading ${(pick.size / 1e6).toFixed(1)} MB from ${new URL(pick.url).host}`);
  execFileSync('curl', ['-sSfL', '-o', dl.gltf ? zip : join(dir, 'scene.glb'), pick.url], { stdio: 'inherit' });
}
if (existsSync(zip) && !existsSync(join(dir, 'src'))) {
  execFileSync('unzip', ['-q', '-o', zip, '-d', join(dir, 'src')], { stdio: 'inherit' });
}
const src = existsSync(join(dir, 'src')) ? await findGltf(join(dir, 'src')) : join(dir, 'scene.glb');
console.log(`source ready: ${src}`);

async function findGltf(d) {
  for (const e of await readdir(d, { withFileTypes: true, recursive: true })) {
    if (e.isFile() && /\.(gltf|glb)$/i.test(e.name)) return join(e.parentPath ?? e.path, e.name);
  }
  throw new Error(`no .gltf/.glb in ${d}`);
}

// curl, not fetch(): curl honours HTTPS_PROXY, so a credential-injecting proxy sees the call.
async function getJson(url, headers = {}) {
  const h = Object.entries(headers).flatMap(([k, v]) => ['-H', `${k}: ${v}`]);
  const out = execFileSync('curl', ['-sS', '-w', '\n%{http_code}', ...h, url], { encoding: 'utf8' });
  const i = out.lastIndexOf('\n');
  const status = +out.slice(i + 1);
  const body = out.slice(0, i);
  if (status !== 200) throw new Error(`${url}: HTTP ${status} ${body.slice(0, 200)}`);
  return JSON.parse(body);
}
