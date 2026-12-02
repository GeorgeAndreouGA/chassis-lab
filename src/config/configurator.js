import './configurator.css';
import { createPaint, PAINT_COLORS, PAINT_FINISHES } from './paint.js';
import { trimTexture, TRIMS } from './textures.js';
import { WHEEL_STYLES, RIM_SIZES, RIM_FINISHES, tyreSize, windowPolygons } from '../car/wheels.js';
import { DEFAULTS } from '../core/state.js';

/**
 * CONFIGURATOR — owner: "configurator" thread.
 *
 * Paint (colour + finish: gloss | metallic | pearl | matte), wheels (design, rim
 * size, colour, finish; geometry lives in src/car/wheels.js), brake caliper colour,
 * interior leather colour and trim (carbon | aluminium | wood, procedural textures).
 *
 * It only MUTATES the shared materials from ctx.materials. UI goes in the
 * 'Configure' tab. The chosen spec is remembered in localStorage (best effort).
 */

const CONFIG_KEYS = [
  'paintColor', 'paintFinish', 'wheelStyle', 'rimSize', 'rimColor', 'rimFinish',
  'caliperColor', 'leatherColor', 'trimMaterial',
];
const STORAGE_KEY = 'chassis-lab:spec:v1';

const RIM_COLORS = [
  ['Silver', '#c9ccd1'],
  ['Gunmetal', '#4a4d52'],
  ['Satin black', '#16171a'],
  ['Bronze', '#8c6a3f'],
  ['White', '#e6e7e9'],
  ['Gold', '#c5a253'],
];
const CALIPER_COLORS = [
  ['Yellow', '#d4a017'],
  ['Red', '#c62828'],
  ['Blue', '#1f5fd1'],
  ['Silver', '#a9adb3'],
  ['Black', '#141518'],
  ['Green', '#2f9e5b'],
];
const LEATHER_COLORS = [
  ['Cognac', '#3a2a22'],
  ['Tan', '#8a5a36'],
  ['Oxblood', '#4a1418'],
  ['Black', '#1b1b1d'],
  ['Stone', '#8c8a84'],
  ['Ivory', '#d8d0bf'],
  ['Navy', '#1d2840'],
];

/** Complete looks; each sets every configurator key. */
export const SPEC_PRESETS = [
  {
    name: 'Factory',
    spec: Object.fromEntries(CONFIG_KEYS.map((k) => [k, DEFAULTS[k]])),
  },
  {
    name: 'Grand Tourer',
    spec: {
      paintColor: '#0f2a5c', paintFinish: 'metallic', wheelStyle: 'mesh10', rimSize: 19, rimColor: '#c9ccd1',
      rimFinish: 'polished', caliperColor: '#a9adb3', leatherColor: '#8a5a36', trimMaterial: 'wood',
    },
  },
  {
    name: 'Track',
    spec: {
      paintColor: '#e8b41c', paintFinish: 'gloss', wheelStyle: 'sport5', rimSize: 20, rimColor: '#16171a',
      rimFinish: 'satin', caliperColor: '#c62828', leatherColor: '#1b1b1d', trimMaterial: 'carbon',
    },
  },
  {
    name: 'Stealth',
    spec: {
      paintColor: '#3b3e43', paintFinish: 'matte', wheelStyle: 'turbine', rimSize: 20, rimColor: '#16171a',
      rimFinish: 'gloss', caliperColor: '#d4a017', leatherColor: '#4a1418', trimMaterial: 'carbon',
    },
  },
  {
    name: 'Efficiency',
    spec: {
      paintColor: '#e9ebee', paintFinish: 'pearl', wheelStyle: 'aero', rimSize: 18, rimColor: '#4a4d52',
      rimFinish: 'gloss', caliperColor: '#1f5fd1', leatherColor: '#8c8a84', trimMaterial: 'aluminium',
    },
  },
  {
    name: 'Heritage',
    spec: {
      paintColor: '#123d2b', paintFinish: 'gloss', wheelStyle: 'mesh10', rimSize: 18, rimColor: '#c5a253',
      rimFinish: 'satin', caliperColor: '#a9adb3', leatherColor: '#d8d0bf', trimMaterial: 'wood',
    },
  },
];

export function createConfigurator(ctx) {
  const { state, materials: M, invalidate, quality, bus, ui } = ctx;

  restore(state);

  // ---- materials -------------------------------------------------------------
  const paint = createPaint(M, quality);
  state.on('paintColor', (v) => paint.setColor(v), true);
  state.on('paintFinish', (v) => paint.setFinish(v), true);
  bus?.on('quality:change', () => {
    paint.refresh();
    invalidate();
  });

  state.on('rimColor', (v) => M.rim.color.set(v), true);
  state.on('rimFinish', (v) => {
    const f = RIM_FINISHES[v] ?? RIM_FINISHES.satin;
    M.rim.metalness = f.metalness;
    M.rim.roughness = f.roughness;
  }, true);
  state.on('caliperColor', (v) => M.caliper.color.set(v), true);
  state.on('leatherColor', (v) => M.leather.color.set(v), true);
  state.on('trimMaterial', (v) => {
    const t = TRIMS[v] ?? TRIMS.carbon;
    const map = trimTexture(TRIMS[v] ? v : 'carbon');
    if (!M.trim.map !== !map) M.trim.needsUpdate = true;
    M.trim.map = map;
    M.trim.color.set(t.color);
    M.trim.metalness = t.metalness;
    M.trim.roughness = t.roughness;
  }, true);

  for (const k of CONFIG_KEYS) state.on(k, () => { persist(state); invalidate(); });

  if (ui) buildUi(ui, state);
  return {};
}

// ---------------------------------------------------------------------------
// UI

function buildUi(ui, state) {
  const apply = (spec) => {
    for (const [k, v] of Object.entries(spec)) state.set(k, v);
  };

  // Spec presets
  const looks = ui.section('Configure', 'Looks');
  const grid = el('div', 'cfg-presets');
  for (const p of SPEC_PRESETS) {
    const b = el('button', 'cfg-preset');
    const chips = el('span', 'cfg-chips');
    for (const c of [p.spec.paintColor, p.spec.rimColor, p.spec.caliperColor, p.spec.leatherColor]) {
      const s = el('i');
      s.style.background = c;
      chips.append(s);
    }
    b.append(chips, el('span', '', p.name));
    b.addEventListener('click', () => apply(p.spec));
    grid.append(b);
  }
  looks.el.append(grid);
  const sync = () => {
    const snap = state.snapshot();
    [...grid.children].forEach((b, i) => {
      const spec = SPEC_PRESETS[i].spec;
      b.classList.toggle('active', Object.entries(spec).every(([k, v]) => snap[k] === v));
    });
  };
  for (const k of CONFIG_KEYS) state.on(k, sync);
  sync();

  // Paint
  const paint = ui.section('Configure', 'Paint');
  namedSwatches(paint.el, state, 'paintColor', PAINT_COLORS, { suffixKey: 'paintFinish', suffix: (v) => PAINT_FINISHES[v]?.label });
  paint.segmented('paintFinish', Object.entries(PAINT_FINISHES).map(([k, f]) => [k, f.label]), 'Finish');
  liveNote(paint.el, state, 'paintFinish', (v) => PAINT_FINISHES[v]?.info ?? '');

  // Wheels
  const wheels = ui.section('Configure', 'Wheels');
  const styles = el('div', 'cfg-wheels');
  for (const [key, s] of Object.entries(WHEEL_STYLES)) {
    const b = el('button', 'cfg-wheel');
    b.dataset.value = key;
    b.title = s.label;
    b.innerHTML = wheelSvg(key);
    b.append(el('span', '', s.label));
    b.addEventListener('click', () => state.set('wheelStyle', key));
    styles.append(b);
  }
  wheels.el.append(styles);
  state.on('wheelStyle', (v) => {
    for (const b of styles.children) b.classList.toggle('active', b.dataset.value === v);
  }, true);
  liveNote(wheels.el, state, 'wheelStyle', (v) => WHEEL_STYLES[v]?.info ?? '');
  wheels.segmented('rimSize', RIM_SIZES.map((s) => [s, `${s}″`]), 'Rim diameter');
  liveNote(wheels.el, state, 'rimSize', (v) => `Tyre ${tyreSize(v)}. Same outer diameter, ${v > 19 ? 'lower and stiffer' : v < 19 ? 'taller and softer' : 'balanced'} sidewall.`);
  namedSwatches(wheels.el, state, 'rimColor', RIM_COLORS, { label: 'Rim colour', suffixKey: 'rimFinish', suffix: (v) => RIM_FINISHES[v]?.label });
  wheels.segmented('rimFinish', Object.entries(RIM_FINISHES).map(([k, f]) => [k, f.label]), 'Rim finish');

  // Brakes
  const brakes = ui.section('Configure', 'Brakes');
  namedSwatches(brakes.el, state, 'caliperColor', CALIPER_COLORS, { label: 'Caliper colour' });

  // Interior
  const cabin = ui.section('Configure', 'Interior');
  namedSwatches(cabin.el, state, 'leatherColor', LEATHER_COLORS, { label: 'Leather' });
  cabin.segmented('trimMaterial', Object.entries(TRIMS).map(([k, t]) => [k, t.short]), 'Trim');
  liveNote(cabin.el, state, 'trimMaterial', (v) => TRIMS[v]?.info ?? '');
  cabin.button('Reset to factory spec', () => apply(SPEC_PRESETS[0].spec));
}

/** Colour chips with names; shows the active name (and an optional suffix). */
function namedSwatches(parent, state, key, list, { label, suffix, suffixKey } = {}) {
  const row = el('div', 'row');
  const head = el('div', 'cfg-swatch-head');
  if (label) head.append(el('label', '', label));
  const name = el('span', 'cfg-swatch-name');
  head.append(name);
  const wrap = el('div', 'swatches');
  for (const [n, c] of list) {
    const b = el('button', 'swatch');
    b.style.setProperty('--c', c);
    b.title = n;
    b.dataset.value = c;
    b.setAttribute('aria-label', n);
    b.addEventListener('click', () => state.set(key, c));
    wrap.append(b);
  }
  const custom = el('input', 'swatch custom');
  custom.type = 'color';
  custom.title = 'Custom colour';
  custom.addEventListener('input', () => state.set(key, custom.value));
  wrap.append(custom);
  row.append(head, wrap);
  parent.append(row);
  const update = () => {
    const v = state.get(key);
    const hit = list.find(([, c]) => c.toLowerCase() === String(v).toLowerCase());
    for (const b of wrap.querySelectorAll('button')) b.classList.toggle('active', b.dataset.value.toLowerCase() === String(v).toLowerCase());
    custom.classList.toggle('active', !hit);
    custom.value = v;
    const extra = suffix?.(state.get(suffixKey));
    name.textContent = (hit ? hit[0] : `Custom ${String(v).toUpperCase()}`) + (extra ? ` · ${extra}` : '');
  };
  state.on(key, update, true);
  if (suffixKey) state.on(suffixKey, update);
}

function liveNote(parent, state, key, text) {
  const p = el('p', 'note cfg-note');
  parent.append(p);
  state.on(key, (v) => (p.textContent = text(v)), true);
}

/** Front-view thumbnail of a wheel design, from the same window polygons as the 3D face. */
function wheelSvg(style) {
  const rf = 0.235;
  const k = 100;
  const hole = (pts) => `M${pts.map(([x, y]) => `${(x * k).toFixed(1)},${(-y * k).toFixed(1)}`).join('L')}Z`;
  const disc = `M${rf * k},0A${rf * k},${rf * k} 0 1 0 ${-rf * k},0A${rf * k},${rf * k} 0 1 0 ${rf * k},0Z`;
  const holes = windowPolygons(style, rf).map(hole).join('');
  return `<svg viewBox="-27 -27 54 54" aria-hidden="true">
    <circle r="26" class="t"/><circle r="${rf * k + 1.2}" class="l"/>
    <path d="${disc}${holes}" fill-rule="evenodd" class="f"/>
    <circle r="3.2" class="c"/></svg>`;
}

// ---------------------------------------------------------------------------
// Persistence (best effort: private windows or blocked storage just skip it)

function restore(state) {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
  } catch {
    return;
  }
  if (!saved || typeof saved !== 'object') return;
  for (const k of CONFIG_KEYS) {
    if (!(k in saved)) continue;
    const v = saved[k];
    const def = DEFAULTS[k];
    if (typeof v !== typeof def) continue;
    if (typeof v === 'string' && def.startsWith('#') && !/^#[0-9a-f]{6}$/i.test(v)) continue;
    if (k === 'paintFinish' && !PAINT_FINISHES[v]) continue;
    if (k === 'wheelStyle' && !WHEEL_STYLES[v]) continue;
    if (k === 'rimSize' && !RIM_SIZES.includes(v)) continue;
    if (k === 'rimFinish' && !RIM_FINISHES[v]) continue;
    if (k === 'trimMaterial' && !TRIMS[v]) continue;
    state.set(k, v);
  }
}

let persistTimer = 0;
function persist(state) {
  clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    try {
      const snap = state.snapshot();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(CONFIG_KEYS.map((k) => [k, snap[k]]))));
    } catch {
      /* storage unavailable */
    }
  }, 250);
}

function el(tag, cls = '', text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
