import { allSpecs, numericSpecs, drivetrain } from './specs.js';

/**
 * The lineup for compare mode and the spec charts: every car in
 * public/cars/manifest.json joined with its numeric specs (data/specs.js).
 * Cars without a description file still appear, with the manifest's power and
 * weight.
 */
const BASE = import.meta.env?.BASE_URL ?? './';

/** Broad groups for the class filter (the descriptions use many class names). */
export const GROUPS = [
  ['race', 'Race & rally', /rally|race car|racing car|le mans|formula|single-seater|group c/i],
  ['hyper', 'Hypercars', /hyper/i],
  ['super', 'Supercars', /super/i],
  ['classic', 'Classics', /classic/i],
  ['muscle', 'Muscle', /muscle/i],
  ['gt', 'Grand tourers', /grand tourer|\bGT\b/i],
  ['sports', 'Sports cars', /./],
];
export const groupOf = (cls = '') => GROUPS.find(([, , re]) => re.test(cls))[0];

export const ERAS = [
  ['classic', 'Before 1990', (y) => y < 1990],
  ['90s', '1990s', (y) => y >= 1990 && y < 2000],
  ['00s', '2000s', (y) => y >= 2000 && y < 2010],
  ['10s', '2010s', (y) => y >= 2010 && y < 2020],
  ['20s', '2020s', (y) => y >= 2020],
];
export const eraOf = (y) => (y == null ? null : ERAS.find(([, , t]) => t(y))?.[0] ?? null);

export async function loadManifest() {
  const res = await fetch(`${BASE}cars/manifest.json`);
  if (!res.ok) throw new Error(`cars/manifest.json: HTTP ${res.status}`);
  return res.json();
}

export async function loadLineup() {
  const manifest = await loadManifest();
  const described = new Map(allSpecs().map((c) => [c.id, c]));
  const cars = manifest.cars.map((m) => {
    const d = described.get(m.id);
    const fallback = { power: m.specs?.power, weight: m.specs?.weight ? `${m.specs.weight} kg` : '', layout: m.specs?.layout, engine: m.specs?.engine };
    const base = d ?? { id: m.id, name: m.name, maker: '', years: '', specs: fallback, n: numericSpecs(m.id, fallback, ''), ...drivetrain(fallback) };
    const cls = m.class ?? '';
    return {
      ...base,
      name: base.name || m.name,
      short: m.name,
      maker: base.maker || m.name.split(' ')[0],
      cls,
      group: groupOf(cls),
      era: eraOf(base.n.year?.v),
      lengthMm: m.specs?.length ?? null,
      thumb: `${BASE}cars/${m.id}/thumb.webp`,
      manifest: m,
    };
  });
  return { manifest, cars, byId: new Map(cars.map((c) => [c.id, c])) };
}
