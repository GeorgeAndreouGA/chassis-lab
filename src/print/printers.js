/**
 * Printers and their build volumes (mm, X × Y × Z) for the bed fit check, and
 * the shared rules for how a part lies on the bed (panel and worker).
 *
 * Sizes are the makers' published build volumes, checked December 2026. Dual
 * nozzle machines list the single-nozzle volume (left nozzle on the H2C).
 */

export const PRINTER_GROUPS = [
  ['Bambu Lab', [
    ['a1mini', 'A1 mini', [180, 180, 180]],
    ['a1', 'A1 / P1S / X1C', [256, 256, 256]],
    ['p2s', 'P2S', [256, 256, 256]],
    ['x2d', 'X2D', [256, 256, 260]],
    ['a2l', 'A2L', [330, 320, 325]],
    ['h2s', 'H2S', [340, 320, 340]],
    ['h2d', 'H2D', [325, 320, 325]],
    ['h2c', 'H2C', [325, 320, 320]],
  ]],
  ['Prusa', [
    ['mini', 'MINI+', [180, 180, 180]],
    ['mk4', 'MK4S', [250, 210, 220]],
    ['coreone', 'CORE One+', [250, 220, 270]],
    ['coreonel', 'CORE One L', [300, 300, 330]],
    ['xl', 'XL', [360, 360, 360]],
  ]],
  ['Creality', [
    ['ender3se', 'Ender-3 V3 SE', [220, 220, 250]],
    ['ender3ke', 'Ender-3 V3 KE', [220, 220, 240]],
    ['ender3', 'Ender-3 V3', [220, 220, 250]],
    ['k1c', 'K1C', [220, 220, 250]],
    ['hi', 'Hi', [260, 260, 300]],
    ['k1max', 'K1 Max', [300, 300, 300]],
    ['k2', 'K2', [260, 260, 260]],
    ['k2pro', 'K2 Pro', [300, 300, 300]],
    ['k2plus', 'K2 Plus', [350, 350, 350]],
  ]],
  ['Elegoo', [
    ['centauri', 'Centauri Carbon / Carbon 2', [256, 256, 256]],
    ['neptune4', 'Neptune 4 Pro', [225, 225, 265]],
    ['neptune4max', 'Neptune 4 Max', [420, 420, 480]],
  ]],
  ['Anycubic', [
    ['kobras1', 'Kobra S1', [250, 250, 250]],
    ['kobra3max', 'Kobra 3 Max', [420, 420, 500]],
  ]],
  ['Qidi', [
    ['q2', 'Q2', [270, 270, 256]],
    ['plus4', 'Plus4', [305, 305, 280]],
    ['max4', 'Max4', [390, 390, 340]],
  ]],
  ['Others', [
    ['u1', 'Snapmaker U1', [270, 270, 270]],
    ['sv08', 'Sovol SV08', [350, 350, 345]],
    ['ad5x', 'Flashforge AD5X', [220, 220, 220]],
  ]],
  ['Resin', [
    ['mars5', 'Elegoo Mars 5 Ultra', [153.36, 77.76, 165]],
    ['saturn4', 'Elegoo Saturn 4 Ultra', [218.88, 122.88, 220]],
    ['saturn416k', 'Elegoo Saturn 4 Ultra 16K', [211.68, 118.37, 220]],
    ['m7max', 'Anycubic Photon Mono M7 Max', [298, 164, 300]],
  ]],
];

const BRANDED = new Set(['Others', 'Resin']); // their entries carry the maker's name

/** id → { name, bed }. 'custom' takes the size the visitor typed. */
export function printer(id, custom = [250, 250, 250]) {
  if (id === 'custom') return { name: 'your printer', bed: custom.map((v) => Math.max(10, Number(v) || 10)) };
  for (const [group, list] of PRINTER_GROUPS) {
    const hit = list.find((p) => p[0] === id);
    if (hit) return { name: BRANDED.has(group) ? hit[1] : `${group} ${hit[1]}`, bed: hit[2] };
  }
  return printer('a1');
}

/**
 * A part with one thin side (a door, a wheel) is laid down on it instead of
 * standing on edge. Returns the axis to turn up (0 = x, 1 = y), or -1.
 */
export function thinAxis(d) {
  const thin = d[0] < d[1] ? 0 : 1;
  return d[thin] > 0.6 * d[2] ? -1 : thin;
}

/** Size of a part as it will lie on the bed. */
export function layDims(d) {
  const a = thinAxis(d);
  if (a < 0) return [...d];
  return a === 0 ? [d[2], d[1], d[0]] : [d[0], d[2], d[1]];
}

/** Does a size fit the bed? `turned`: only after a quarter turn on the plate. */
export function fitBed([x, y, z], [bx, by, bz]) {
  const M = 1; // mm to spare on each side
  if (z + M > bz) return { fits: false, turned: false };
  if (x + 2 * M <= bx && y + 2 * M <= by) return { fits: true, turned: false };
  if (y + 2 * M <= bx && x + 2 * M <= by) return { fits: true, turned: true };
  return { fits: false, turned: false };
}
