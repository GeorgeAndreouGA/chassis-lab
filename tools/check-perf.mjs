// Runs the test lab's simulation (src/perf/physics.js) for every car in the lineup and
// compares it with the published 0–100 and top speed from the description files.
// Usage: npm run check:perf [-- <id>...]   (exit code 1 when a run gives nonsense)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const server = await createServer({ root, configFile: false, appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } });
const load = (p) => server.ssrLoadModule(p);
const { carModel, simulate, blocked, powerAt, RUNS } = await load('/src/perf/physics.js');
const { numericSpecs, drivetrain } = await load('/src/data/specs.js');
const { engineProfile } = await load('/src/data/engineProfiles.js');
const { POWERTRAINS } = await load('/src/data/powertrains.js');
const { aeroFor } = await load('/src/data/aero.js');
const manifest = JSON.parse(readFileSync(`${root}public/cars/manifest.json`));
const only = process.argv.slice(2);

let bad = 0;
const off = { zeroTo100: [], topSpeed: [] };
const pct = (a, b) => (b ? Math.round(((a - b) / b) * 100) : null);
console.log('car'.padEnd(34), '0–100 (published)', '  top km/h (published)', ' ¼ mile', '      brake 100–0');
for (const info of manifest.cars) {
  if (only.length && !only.includes(info.id)) continue;
  const d = JSON.parse(readFileSync(`${root}src/data/cars/${info.id}.json`));
  const specs = d.specs ?? {};
  const pt = POWERTRAINS[info.id];
  const car = carModel({
    n: numericSpecs(info.id, specs, d.years),
    specs,
    profile: engineProfile(info.runtime?.engineProfile),
    pt,
    aero: aeroFor(info.id),
    info,
    drive: drivetrain(specs).drive === 'FWD' ? 'FWD' : (pt?.drive ?? 'RWD'),
  });
  if (!car) {
    console.log(info.id.padEnd(34), 'no published power or weight');
    continue;
  }
  const r = {};
  for (const run of RUNS) if (!blocked(car, run)) r[run.id] = simulate(car, run);
  const fail = (why) => {
    console.error(`✗ ${info.id}: ${why}`);
    bad++;
  };
  for (const [id, res] of Object.entries(r)) {
    if (![res.time, res.dist, res.vEnd, res.peakG].every(Number.isFinite) || res.time <= 0 || res.time >= 150) fail(`${id} gives ${res.time} s, ${res.dist} m`);
  }
  let peak = 0;
  for (let rpm = car.electric ? 1 : car.idle; rpm <= car.limiter; rpm += 25) peak = Math.max(peak, powerAt(car, rpm));
  if (Math.abs(peak / car.power - 1) > 0.01) fail(`power curve peaks at ${Math.round(peak / 735.5)} PS, not ${car.ps}`);

  const z = car.official.zeroTo100?.v;
  const t = car.official.topSpeed?.v;
  const zs = r.sprint100?.time;
  const ts = car.vmax * 3.6;
  if (z && zs) off.zeroTo100.push(Math.abs(pct(zs, z)));
  if (t) off.topSpeed.push(Math.abs(pct(ts, t)));
  console.log(
    info.id.padEnd(34),
    `${zs?.toFixed(2) ?? '–'} (${z ?? '–'})`.padEnd(17),
    ` ${Math.round(ts)} (${t ?? '–'})`.padEnd(21),
    r.quarter ? `${r.quarter.time.toFixed(1)} s @ ${Math.round(r.quarter.vEnd * 3.6)}`.padEnd(16) : '–'.padEnd(16),
    r.brake100 ? `${Math.round(r.brake100.dist)} m` : '–',
  );
}
const mean = (a) => (a.length ? (a.reduce((s, x) => s + x, 0) / a.length).toFixed(1) : '–');
console.log(`\nMean difference from the published figures: 0–100 ${mean(off.zeroTo100)}% (${off.zeroTo100.length} cars), top speed ${mean(off.topSpeed)}% (${off.topSpeed.length} cars).`);
await server.close();
process.exit(bad ? 1 : 0);
