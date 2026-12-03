/**
 * Car descriptions: one JSON file per car in src/data/cars/<id>.json (id = the
 * manifest id in public/cars/manifest.json). A thread that adds a car adds its file;
 * nothing else needs to change. Files are code-split, so only the current car's
 * description is downloaded. See src/data/cars/README.md for the fields.
 *
 * Cars without a file still get a card built from the manifest's own `specs`.
 */
const FILES = import.meta.glob('./cars/*.json', { import: 'default' });

/** @returns {Promise<object|null>} the car's description, or null if it has none */
export async function loadCarInfo(id) {
  const load = FILES[`./cars/${id}.json`];
  if (!load) return null;
  try {
    return await load();
  } catch (err) {
    console.warn(`[carInfo] could not load ${id}.json`, err);
    return null;
  }
}

/** Labels and display order of the spec tiles. */
export const SPEC_FIELDS = [
  ['power', 'Power'],
  ['torque', 'Torque'],
  ['zeroTo100', '0–100 km/h'],
  ['topSpeed', 'Top speed'],
  ['weight', 'Weight'],
  ['engine', 'Engine'],
  ['layout', 'Layout'],
  ['transmission', 'Gearbox'],
  ['chassis', 'Chassis'],
  ['production', 'Built'],
];
