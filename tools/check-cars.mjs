// Lists cars in public/cars/manifest.json that have no description file in
// src/data/cars/<id>.json, no car hub thumbnail (public/cars/<id>/thumb.webp) or no
// entry in src/data/powertrains.js or src/data/aero.js, and checks that every description file parses.
// Usage: npm run check:cars   (exit code 1 only on invalid JSON)
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const manifest = JSON.parse(readFileSync(new URL('../public/cars/manifest.json', import.meta.url)));
const dir = new URL('../src/data/cars/', import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
let bad = 0;
for (const f of files) {
  try {
    const d = JSON.parse(readFileSync(new URL(f, dir)));
    if (d.id !== f.replace(/\.json$/, '')) console.warn(`! ${f}: "id" is "${d.id}"`);
  } catch (err) {
    console.error(`✗ ${f}: ${err.message}`);
    bad++;
  }
}
const have = new Set(files.map((f) => f.replace(/\.json$/, '')));
const missing = manifest.cars.filter((c) => !have.has(c.id));
for (const c of missing) console.warn(`! no description yet: ${c.id} (${c.name})`);
console.log(`${manifest.cars.length - missing.length}/${manifest.cars.length} cars described.`);

// every car also needs its real mechanical layout (src/data/powertrains.js)
const { POWERTRAINS } = await import('../src/data/powertrains.js');
const noPt = manifest.cars.filter((c) => !POWERTRAINS[c.id]);
for (const c of noPt) console.warn(`! no powertrain yet: ${c.id} (${c.name}) — the exploded view falls back to a generic inline-4`);
console.log(`${manifest.cars.length - noPt.length}/${manifest.cars.length} cars have a powertrain.`);
// the Aero view's drag coefficient, downforce and aero kit (src/data/aero.js); without one it uses a plain default
const { AERO } = await import('../src/data/aero.js');
const noAero = manifest.cars.filter((c) => !AERO[c.id]);
for (const c of noAero) console.warn(`! no aero data yet: ${c.id} (${c.name}) — add a line to src/data/aero.js (the Aero view uses a default meanwhile)`);
console.log(`${manifest.cars.length - noAero.length}/${manifest.cars.length} cars have aero data.`);
// car hub pictures (npm run car:thumbs)
const noThumb = manifest.cars.filter((c) => c.file && !existsSync(new URL(`../public/cars/${c.id}/thumb.webp`, import.meta.url)));
for (const c of noThumb) console.warn(`! no hub thumbnail yet: ${c.id} (run npm run car:thumbs)`);
process.exit(bad ? 1 : 0);
