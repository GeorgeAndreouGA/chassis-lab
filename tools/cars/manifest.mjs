import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const MANIFEST = join(ROOT, 'public', 'cars', 'manifest.json');

export async function readManifest() {
  return JSON.parse(await readFile(MANIFEST, 'utf8'));
}

export async function writeManifest(m) {
  await writeFile(MANIFEST, JSON.stringify(m, null, 2) + '\n');
}

export function carById(m, id) {
  const car = m.cars.find((c) => c.id === id);
  if (!car) throw new Error(`no car "${id}" in ${MANIFEST}`);
  return car;
}
