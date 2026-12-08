/**
 * NUMERIC SPECS for charts and compare mode (ui/specCharts.js, compare/).
 *
 * The car descriptions (data/cars/<id>.json) give specs as text written for people
 * ("510 PS (375 kW) at 8,400 rpm"). This module turns them into numbers:
 *
 *   power      PS (metric horsepower; kW and hp are converted)
 *   torque     Nm
 *   weight     kg
 *   zeroTo100  s
 *   topSpeed   km/h
 *   year       first year of the version described
 *   pwr        PS per tonne (derived)
 *
 * Each value also says if it is approximate ("about", "over", "estimated") or
 * only announced, so the charts can mark it. A car added by another thread is
 * picked up automatically: only its description file is needed. If a text cannot
 * be read as a number, add the number to OVERRIDES below instead of rewording it.
 *
 * Only the `specs`, `years`, `maker` and `name` fields of the description files
 * are bundled (named JSON imports), not their history text.
 */

const SPECS = import.meta.glob('./cars/*.json', { eager: true, import: 'specs' });
const YEARS = import.meta.glob('./cars/*.json', { eager: true, import: 'years' });
const MAKERS = import.meta.glob('./cars/*.json', { eager: true, import: 'maker' });
const NAMES = import.meta.glob('./cars/*.json', { eager: true, import: 'name' });

/** Numbers a text cannot give, or gives for another version of the car. */
const OVERRIDES = {
  // 1.9 s is to 60 mph (96.6 km/h); 0–100 km/h is about 0.1 s longer
  'tesla-roadster': { zeroTo100: { v: 2.0, approx: true, announced: true } },
  // 280 PS Japanese version; the export car (the one most people know) had 326 PS
  'toyota-supra-mk4': { power: { v: 326, approx: false } },
  // 255 PS base, 280 PS late Japanese cars: chart the late car the model shows
  'mazda-rx7': { power: { v: 280, approx: false } },
  // 1,625 PS is the official E85 figure; the text also mentions petrol
  'koenigsegg-jesko': { power: { v: 1625, approx: false } },
};

export const METRICS = [
  { key: 'power', label: 'Power', unit: 'PS', better: 'high', digits: 0 },
  { key: 'torque', label: 'Torque', unit: 'Nm', better: 'high', digits: 0 },
  { key: 'pwr', label: 'Power to weight', unit: 'PS/t', better: 'high', digits: 0 },
  { key: 'zeroTo100', label: '0–100 km/h', unit: 's', better: 'low', digits: 1, maxDigits: 2 },
  { key: 'topSpeed', label: 'Top speed', unit: 'km/h', better: 'high', digits: 0 },
  { key: 'weight', label: 'Weight', unit: 'kg', better: 'low', digits: 0 },
  { key: 'year', label: 'Year', unit: '', better: null, digits: 0 },
];
export const METRIC = Object.fromEntries(METRICS.map((m) => [m.key, m]));

const HP_TO_PS = 1.01387;
const KW_TO_PS = 1.35962;

const num = (s) => parseFloat(s.replace(/,(?=\d{3})/g, ''));
const NUMBER = String.raw`(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)`;
const flags = (text) => ({
  approx: /\b(about|around|approx|over|under|up to|estimated|calculated|theoretical|claimed|aero limited)\b|\d\s*[–-]\s*\d+\s*(Nm|kg|km\/h|s\b)/i.test(text),
  announced: /\b(announced|claimed)\b/i.test(text),
});

function first(text, unitRe) {
  const m = new RegExp(`${NUMBER}\\s*(?:${unitRe})`, 'i').exec(text);
  return m ? num(m[1]) : null;
}

export function parsePower(text) {
  if (!text) return null;
  let v = first(text, String.raw`PS|cv|CV\b`);
  if (v == null) {
    const hp = first(text, String.raw`hp\b|bhp\b`);
    if (hp != null) v = Math.round(hp * HP_TO_PS);
  }
  if (v == null) {
    const kw = first(text, String.raw`kW\b`);
    if (kw != null) v = Math.round(kw * KW_TO_PS);
  }
  return v == null ? null : { v, ...flags(text) };
}

function simple(text, unitRe, reject) {
  if (!text || (reject && reject.test(text))) return null;
  const v = first(text, unitRe);
  return v == null ? null : { v, ...flags(text) };
}

export const parseTorque = (t) => simple(t, String.raw`Nm\b`, /at the wheels/i);
export const parseWeight = (t) => simple(t, String.raw`kg\b`);
// "1.9 s to 60 mph" is not 0–100 km/h
export const parseZeroTo100 = (t) => simple(t, String.raw`s\b`, /mph/i);
export const parseTopSpeed = (t) => simple(t, String.raw`km\/h`);
export function parseYear(t) {
  const m = /\b(19\d\d|20\d\d)\b/.exec(t ?? '');
  return m ? { v: +m[1], approx: false, announced: /prototype|shown/i.test(t) } : null;
}

/** Numeric specs from one description (specs object + years). */
export function numericSpecs(id, specs = {}, years = '') {
  const out = {
    power: parsePower(specs.power),
    torque: parseTorque(specs.torque),
    weight: parseWeight(specs.weight),
    zeroTo100: parseZeroTo100(specs.zeroTo100),
    topSpeed: parseTopSpeed(specs.topSpeed),
    year: parseYear(years),
  };
  for (const [k, v] of Object.entries(OVERRIDES[id] ?? {})) out[k] = { approx: false, announced: false, ...v };
  if (out.power && out.weight) {
    out.pwr = {
      v: Math.round((out.power.v / out.weight.v) * 1000),
      approx: out.power.approx || out.weight.approx,
      announced: out.power.announced || out.weight.announced,
    };
  } else out.pwr = null;
  return out;
}

/** Drive and engine type, read from the layout and engine texts. */
export function drivetrain(specs = {}) {
  const layout = specs.layout ?? '';
  const engine = specs.engine ?? '';
  const drive = /all-wheel|four-wheel|AWD|4WD/i.test(layout) ? 'AWD' : /front-wheel/i.test(layout) ? 'FWD' : 'RWD';
  const fuel = /electric motor/i.test(engine) && !/\bV\d|flat|inline|rotary|Wankel|hybrid|turbo/i.test(engine)
    ? 'Electric'
    : /hybrid|electric/i.test(engine) ? 'Hybrid' : 'Petrol';
  // engine position; electric cars have motors at the axles, so none
  const position = fuel === 'Electric' ? 'Motors' : /front-mid/i.test(layout) ? 'Front-mid' : /^mid|mid engine|mid-engine/i.test(layout) ? 'Mid' : /rear engine|rear-engine/i.test(layout) ? 'Rear' : 'Front';
  return { drive, position, fuel };
}

/** Every car that has a description: { id, name, maker, years, specs (text), n (numbers), ...drivetrain }. */
export function allSpecs() {
  const list = [];
  for (const [path, specs] of Object.entries(SPECS)) {
    const id = path.replace(/^.*\/|\.json$/g, '');
    const years = YEARS[path] ?? '';
    list.push({ id, name: NAMES[path] ?? id, maker: MAKERS[path] ?? '', years, specs: specs ?? {}, n: numericSpecs(id, specs, years), ...drivetrain(specs) });
  }
  return list;
}

/** Format a number for a chart label: 1,500 PS, 2.4 s. */
export function fmt(metric, value) {
  const m = typeof metric === 'string' ? METRIC[metric] : metric;
  if (value == null) return '–';
  const s = m.key === 'year' ? String(value) : value.toLocaleString('en-GB', { maximumFractionDigits: m.maxDigits ?? m.digits, minimumFractionDigits: m.digits });
  return m.unit ? `${s} ${m.unit}` : s;
}
