import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import '../styles.css';
import '../ui/labLinks.css';
import './compare.css';
import { createRenderer, detectGpu } from '../core/renderer.js';
import { detectDevice } from '../core/device.js';
import { createEnvironment } from '../core/environment.js';
import { freeOnLeave } from '../core/unload.js';
import { labNav, compareUrl, chartsUrl, garageUrl, lastCar } from '../ui/labLinks.js';
import { loadLineup } from '../data/lineup.js';
import { METRICS, fmt } from '../data/specs.js';
import { loadCompareCar, setGhost } from './loadCar.js';

/**
 * COMPARE MODE — compare.html?a=<id>&b=<id>
 *
 * Two cars side by side in the garage at true scale, with their specs overlaid:
 * power, torque, power to weight, 0–100, top speed, weight, and length, width,
 * height and wheelbase measured from the 3D models.
 *
 *   Views     3/4 · Front · Side · Top. The cars rearrange for each view so both
 *             stay in sight: across the floor for 3/4 and front, nose to tail for
 *             the side and (on wide screens) the top view.
 *   Overlay   both cars on the same spot, car B as an orange see-through ghost:
 *             the clearest way to see which is longer, lower or wider.
 *
 * Pi / phone budget: only the light model copies load (compare/loadCar.js), one
 * after the other, and the page frees everything when left (core/unload.js).
 * Picking another car reloads the page, so no more than two light cars are ever
 * in memory. Renders on demand like the garage.
 */

const COLORS = { a: '#338ced', b: '#e76624' };
const VIEWS = {
  three: { label: '3/4', dir: [1, 0.36, 0.9] },
  front: { label: 'Front', dir: [1, 0.12, 0] },
  side: { label: 'Side', dir: [0, 0.1, 1] },
  top: { label: 'Top', dir: [0.02, 1, 0] },
};
const DIMS = [
  ['length', 'Length'],
  ['width', 'Width (incl. mirrors)'],
  ['height', 'Height'],
  ['wheelbase', 'Wheelbase'],
];
const WIN_WORD = { power: 'more', torque: 'more', pwr: 'more', zeroTo100: 'quicker', topSpeed: 'faster', weight: 'lighter' };
const TEXT_ROWS = [
  ['engine', 'Engine'],
  ['layout', 'Layout'],
  ['transmission', 'Gearbox'],
];

const canvas = document.getElementById('viewport');
const loaderEl = document.querySelector('.loader');
const renderer = createRenderer(canvas);
const gpu = detectGpu(renderer);
const device = detectDevice(gpu);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(36, innerWidth / innerHeight, 0.05, 80);
const settings = gpu.isPi || device.phone || gpu.isSoftware ? { garageTex: 0.5, envSize: 128 } : { garageTex: 1, envSize: 256 };
const env = createEnvironment(renderer, scene, { settings });
env.contactShadow.visible = false; // one per car instead (below)
const pixelRatio = Math.min(devicePixelRatio, gpu.isPi || gpu.isSoftware ? 1 : device.phone ? 1.75 : 1.5);
freeOnLeave({ renderer, scene });

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.maxPolarAngle = Math.PI * 0.495;
controls.minDistance = 2.5;
controls.maxDistance = 22;
controls.target.set(0, 0.6, 0);
camera.position.set(8, 3, 7);

const ghost = new THREE.MeshStandardMaterial({
  name: 'compareGhost', color: COLORS.b, emissive: COLORS.b, emissiveIntensity: 0.5, transparent: true, opacity: 0.16,
  // drawn over car A, so its outline shows even where A is bigger
  depthWrite: false, depthTest: false, roughness: 0.5,
});

let needsRender = true;
const invalidate = () => (needsRender = true);
controls.addEventListener('change', invalidate);

const ui = {
  view: 'three',
  overlay: false,
  specsOpen: !device.phone,
};
const slots = { a: null, b: null }; // loaded cars
const targets = { a: new THREE.Vector3(), b: new THREE.Vector3() };
const camGoal = { pos: null, target: new THREE.Vector3(0, 0.6, 0) };

main().catch((err) => {
  console.error('[compare]', err);
  loaderEl.classList.add('failed');
  loaderEl.querySelector('span').textContent = 'Could not load the cars. Check the browser console.';
});

async function main() {
  const lineup = await loadLineup();
  const params = new URLSearchParams(location.search);
  const ids = lineup.cars.map((c) => c.id);
  const aId = ids.includes(params.get('a')) ? params.get('a') : ids.includes(lastCar()) ? lastCar() : lineup.manifest.default ?? ids[0];
  const bId = ids.includes(params.get('b')) && params.get('b') !== aId ? params.get('b') : rival(lineup, aId);
  const A = lineup.byId.get(aId);
  const B = lineup.byId.get(bId);
  history.replaceState(null, '', compareUrl(aId, bId));
  document.title = `${A.short} vs ${B.short} · Chassis Lab`;

  buildUi(lineup, A, B);

  // one after the other: the peak memory of loading is one model, not two
  const progress = loaderEl.querySelector('span');
  for (const [key, car] of [['a', A], ['b', B]]) {
    progress.textContent = `Loading ${car.short}… 0%`;
    const loaded = await loadCompareCar(car.manifest, (f) => (progress.textContent = `Loading ${car.short}… ${Math.round(Math.min(1, f) * 100)}%`));
    slots[key] = loaded;
    scene.add(loaded.holder);
    loaded.shadow = shadowFor(loaded);
    scene.add(loaded.shadow);
  }
  fillSpecs(A, B);
  arrange(true);
  loaderEl.classList.add('done');
  invalidate();
}

// ---------- which car to offer as B: same class, closest power ----------
function rival(lineup, aId) {
  const a = lineup.byId.get(aId);
  const p = a.n.power?.v ?? 500;
  const pool = lineup.cars.filter((c) => c.id !== aId && c.n.power);
  const same = pool.filter((c) => c.group === a.group);
  const list = same.length ? same : pool;
  return list.reduce((best, c) => (Math.abs(c.n.power.v - p) < Math.abs(best.n.power.v - p) ? c : best)).id;
}

// ---------- layout: where each car stands for the current view ----------
function portrait() {
  return innerHeight > innerWidth;
}
function arrangement() {
  if (ui.overlay) return 'overlay';
  if (ui.view === 'side') return portrait() ? 'overlay' : 'inline';
  if (ui.view === 'top') return portrait() ? 'across' : 'inline';
  return 'across';
}
function arrange(snap = false) {
  const a = slots.a;
  const b = slots.b;
  if (!a || !b) return;
  const mode = arrangement();
  const gap = 0.9;
  if (mode === 'overlay') {
    targets.a.set(0, 0, 0);
    targets.b.set(0, 0, 0);
  } else if (mode === 'inline') {
    // nose to tail: A on the left of the screen, both facing right
    targets.a.set(-(a.dims.length / 2 + gap / 2), 0, 0);
    targets.b.set(b.dims.length / 2 + gap / 2, 0, 0);
  } else {
    // across the floor: A on the left of the screen (+Z from the default views)
    targets.a.set(0, 0, a.dims.width / 2 + gap / 2);
    targets.b.set(0, 0, -(b.dims.width / 2 + gap / 2));
  }
  setGhost(b, mode === 'overlay' ? ghost : null);
  b.holder.traverse((o) => o.isMesh && (o.renderOrder = mode === 'overlay' ? 10 : 0));
  b.shadow.visible = mode !== 'overlay';
  document.body.dataset.arrangement = mode;
  frameCamera();
  if (snap) {
    a.holder.position.copy(targets.a);
    b.holder.position.copy(targets.b);
    camera.position.copy(camGoal.pos);
    controls.target.copy(camGoal.target);
    camGoal.pos = null;
  }
  syncButtons();
  invalidate();
}

/** Distance that fits both cars (at their target spots) for the view direction. */
function frameCamera() {
  const v = VIEWS[ui.view];
  const box = new THREE.Box3();
  for (const k of ['a', 'b']) {
    const s = slots[k];
    const half = new THREE.Vector3(s.dims.length / 2, 0, s.dims.width / 2);
    box.expandByPoint(targets[k].clone().sub(half));
    box.expandByPoint(targets[k].clone().add(half).setY(s.dims.height));
  }
  const centre = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const dir = new THREE.Vector3(...v.dir);
  if (ui.view === 'top' && arrangement() === 'inline') dir.set(0, 1, 0.02);
  dir.normalize();
  const target = centre.clone().setY(ui.view === 'top' ? 0 : Math.min(0.7, size.y * 0.45));
  // camera axes for this direction (OrbitControls keeps world Y up)
  const forward = dir.clone().negate();
  const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
  const camUp = new THREE.Vector3().crossVectors(right, forward).normalize();
  // fit into the part of the screen the panels leave free (the view offset centres
  // the picture there): a corner p (relative to the target) is inside when
  // |p·right| / (d − p·dir) <= tan of the free half-width, so d has a closed form
  const free = freeArea();
  const t = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / 1.08; // 8 % margin
  const tw = (t * free.w) / innerHeight;
  const th = (t * free.h) / innerHeight;
  let dist = 0;
  for (let i = 0; i < 8; i++) {
    const p = new THREE.Vector3(i & 1 ? box.min.x : box.max.x, i & 2 ? box.min.y : box.max.y, i & 4 ? box.min.z : box.max.z).sub(target);
    const along = p.dot(dir);
    dist = Math.max(dist, Math.abs(p.dot(right)) / tw + along, Math.abs(p.dot(camUp)) / th + along);
  }
  camGoal.target.copy(target);
  camGoal.pos = target.clone().add(dir.multiplyScalar(Math.min(dist, controls.maxDistance)));
}

function shadowFor(car) {
  const s = env.contactShadow.clone();
  s.visible = true;
  s.scale.set(car.dims.length / 4.6, car.dims.width / 2.0, 1);
  return s;
}

// ---------- UI ----------
let els;
function buildUi(lineup, A, B) {
  const bar = labNav('compare', { car: A.id });
  bar.querySelector('.lab-brand small').textContent = 'Compare';
  document.body.append(bar);

  // car pickers: changing one reloads the page with the new pair
  const picks = h('div', 'cmp-picks');
  const pickA = picker('a', lineup, A, B);
  const pickB = picker('b', lineup, B, A);
  const swap = h('button', 'cmp-swap', '⇄');
  swap.type = 'button';
  swap.title = 'Swap the cars';
  swap.setAttribute('aria-label', 'Swap the cars');
  swap.addEventListener('click', () => location.assign(compareUrl(B.id, A.id)));
  picks.append(pickA, swap, pickB);
  document.body.append(picks);

  // floating name tags over each car
  const tags = { a: tag('a', A), b: tag('b', B) };

  // views + overlay
  const dock = h('div', 'cmp-dock');
  const views = h('div', 'cmp-seg');
  views.setAttribute('role', 'group');
  views.setAttribute('aria-label', 'Camera view');
  for (const [k, v] of Object.entries(VIEWS)) {
    const b = h('button', '', v.label);
    b.type = 'button';
    b.dataset.view = k;
    b.addEventListener('click', () => {
      ui.view = k;
      arrange();
    });
    views.append(b);
  }
  const overlay = h('button', 'cmp-toggle', 'Overlay');
  overlay.type = 'button';
  overlay.title = 'Put both cars on the same spot, B as a see-through ghost';
  overlay.addEventListener('click', () => {
    ui.overlay = !ui.overlay;
    arrange();
  });
  dock.append(views, overlay);
  document.body.append(dock);

  // spec panel: right column on wide screens, bottom sheet on phones
  const panel = h('aside', 'cmp-specs');
  panel.setAttribute('aria-label', 'Specs side by side');
  const head = h('button', 'cmp-specs-head');
  head.type = 'button';
  head.setAttribute('aria-expanded', String(ui.specsOpen));
  head.innerHTML = `<span class="grip" aria-hidden="true"></span><span class="ttl">Specs side by side</span><span class="chev" aria-hidden="true"></span>`;
  head.addEventListener('click', () => {
    ui.specsOpen = !ui.specsOpen;
    syncButtons();
    viewOffset();
    arrange();
  });
  const legend = h('div', 'cmp-legend');
  legend.append(swatchName('a', A), swatchName('b', B));
  const rows = h('div', 'cmp-rows');
  const foot = h('div', 'cmp-foot');
  const openA = h('a', 'cmp-link', `Open ${A.short} in the garage`);
  openA.href = garageUrl(A.id);
  const openB = h('a', 'cmp-link', `Open ${B.short}`);
  openB.href = garageUrl(B.id);
  const charts = h('a', 'cmp-link', 'All cars in charts');
  charts.href = chartsUrl(A.id);
  foot.append(openA, openB, charts);
  panel.append(head, legend, rows, foot);
  document.body.append(panel);

  els = { views, overlay, panel, head, rows, tags };
  syncButtons();
}

function syncButtons() {
  if (!els) return;
  for (const b of els.views.children) {
    const on = b.dataset.view === ui.view;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', String(on));
  }
  els.overlay.classList.toggle('active', ui.overlay);
  els.overlay.setAttribute('aria-pressed', String(ui.overlay));
  els.panel.classList.toggle('open', ui.specsOpen);
  els.head.setAttribute('aria-expanded', String(ui.specsOpen));
  document.body.classList.toggle('specs-open', ui.specsOpen);
}

function picker(key, lineup, car, other) {
  const wrap = h('label', `cmp-pick cmp-pick-${key}`);
  wrap.style.setProperty('--c', COLORS[key]);
  const badge = h('span', 'cmp-badge', key.toUpperCase());
  const s = document.createElement('select');
  s.setAttribute('aria-label', `Car ${key.toUpperCase()}`);
  const byMaker = new Map();
  for (const c of [...lineup.cars].sort((x, y) => x.short.localeCompare(y.short))) {
    if (!byMaker.has(c.maker)) byMaker.set(c.maker, []);
    byMaker.get(c.maker).push(c);
  }
  for (const [maker, cars] of [...byMaker].sort((x, y) => x[0].localeCompare(y[0]))) {
    const g = document.createElement('optgroup');
    g.label = maker;
    for (const c of cars) {
      const o = document.createElement('option');
      o.value = c.id;
      o.textContent = c.short;
      o.disabled = c.id === other.id;
      g.append(o);
    }
    s.append(g);
  }
  s.value = car.id;
  s.addEventListener('change', () => {
    wrap.classList.add('loading');
    location.assign(key === 'a' ? compareUrl(s.value, other.id) : compareUrl(other.id, s.value));
  });
  wrap.append(badge, s);
  return wrap;
}

function tag(key, car) {
  const t = h('div', `cmp-tag cmp-tag-${key}`);
  t.style.setProperty('--c', COLORS[key]);
  t.append(h('b', '', key.toUpperCase()), h('span', '', car.short));
  t.hidden = true;
  document.body.append(t);
  return t;
}

function swatchName(key, car) {
  const s = h('span', `cmp-name cmp-name-${key}`);
  s.style.setProperty('--c', COLORS[key]);
  s.append(h('i', ''), h('span', '', car.short), h('small', '', [car.years, car.cls].filter(Boolean).join(' · ')));
  return s;
}

// ---------- spec rows ----------
function fillSpecs(A, B) {
  const rows = els.rows;
  rows.innerHTML = '';
  rows.append(h('h3', '', 'Performance'));
  for (const m of METRICS) {
    if (m.key === 'year') continue;
    const a = A.n[m.key];
    const b = B.n[m.key];
    if (!a && !b) continue;
    rows.append(row(m.label, a, b, (v) => fmt(m, v), m.better, WIN_WORD[m.key]));
  }
  rows.append(h('h3', '', 'Size · measured from the 3D models'));
  for (const [k, label] of DIMS) {
    const a = slots.a.dims[k];
    const b = slots.b.dims[k];
    if (a == null && b == null) continue;
    const mm = (v) => `${Math.round((v * 1000) / 5) * 5} mm`.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    rows.append(row(label, a != null ? { v: a } : null, b != null ? { v: b } : null, mm, null));
  }
  rows.append(h('h3', '', 'Engineering'));
  for (const [k, label] of [['year', 'Year'], ...TEXT_ROWS]) {
    const a = k === 'year' ? A.years : A.specs[k];
    const b = k === 'year' ? B.years : B.specs[k];
    if (!a && !b) continue;
    const r = h('div', 'cmp-row text');
    r.append(h('span', 'lbl', label));
    const vals = h('div', 'txt');
    vals.append(h('span', 'va', a || '–'), h('span', 'vb', b || '–'));
    r.append(vals);
    rows.append(r);
  }
  rows.append(h('p', 'cmp-note', '≈ approximate or estimated · * announced only. Sizes come from the 3D models and can differ from the maker’s figures by a few centimetres.'));
}

function row(label, a, b, format, better, word = 'more') {
  const r = h('div', 'cmp-row');
  const max = Math.max(a?.v ?? 0, b?.v ?? 0) || 1;
  let win = null;
  if (better && a && b && a.v !== b.v) win = (better === 'high') === a.v > b.v ? 'a' : 'b';
  const head = h('div', 'cmp-row-head');
  head.append(h('span', 'lbl', label));
  if (win && a && b) {
    const d = Math.abs(a.v - b.v);
    const pct = Math.round((d / Math.min(a.v, b.v)) * 100);
    head.append(h('span', `diff win-${win}`, `${win.toUpperCase()} ${format(d)} ${word}${pct >= 1 ? ` (${pct}%)` : ''}`));
  } else if (!better && a && b) {
    head.append(h('span', 'diff', `Δ ${format(Math.abs(a.v - b.v))}`));
  }
  r.append(head);
  for (const [k, n] of [['a', a], ['b', b]]) {
    const line = h('div', `cmp-bar bar-${k}${win === k ? ' win' : ''}${n?.approx || n?.announced ? ' approx' : ''}`);
    const track = h('span', 'track');
    const fill = h('span', 'fill');
    fill.style.setProperty('--w', n ? `${(n.v / max) * 100}%` : '0%');
    track.append(fill);
    const val = h('span', 'val', n ? `${n.approx ? '≈ ' : ''}${format(n.v)}${n.announced ? ' *' : ''}` : 'not published');
    line.append(h('b', '', k.toUpperCase()), track, val);
    r.append(line);
  }
  return r;
}

// ---------- loop ----------
/**
 * The screen area the cars should fill: the spec panel takes the right side on wide
 * screens; the top bar and pickers the top; the view dock (and the closed sheet on
 * phones) the bottom. The camera's view offset centres the picture in that area.
 */
function freeArea() {
  const sidePanel = ui.specsOpen && (innerWidth > 760 || innerHeight <= 520) ? (innerWidth > 760 ? 376 : 328) : 0;
  const top = innerWidth > 760 ? 110 : innerHeight <= 520 ? 90 : 120;
  const bottom = innerWidth > 760 ? 70 : innerHeight <= 520 ? 56 : 130;
  return { w: innerWidth - sidePanel, h: innerHeight - top - bottom, dx: sidePanel / 2, dy: (top - bottom) / 2 };
}
function viewOffset() {
  const f = freeArea();
  // positive x moves the picture left, negative y moves it down
  camera.setViewOffset(innerWidth, innerHeight, f.dx, -f.dy, innerWidth, innerHeight);
}
function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  viewOffset();
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(innerWidth, innerHeight, false);
  if (slots.a && slots.b) arrange();
  invalidate();
}
addEventListener('resize', resize);
visualViewport?.addEventListener('resize', resize);
resize();

const _v = new THREE.Vector3();
function placeTags() {
  if (!els) return;
  const overlay = arrangement() === 'overlay';
  for (const k of ['a', 'b']) {
    const s = slots[k];
    const t = els.tags[k];
    if (!s) continue;
    _v.copy(s.holder.position).setY(s.dims.height + 0.25);
    _v.project(camera);
    t.hidden = _v.z > 1; // behind the camera
    // overlay: both cars stand on one spot, so the tags sit side by side above it
    const shift = overlay ? (k === 'a' ? '-104%' : '4%') : '-50%';
    t.style.transform = `translate(${((_v.x + 1) / 2) * innerWidth}px, ${((1 - _v.y) / 2) * innerHeight}px) translate(${shift}, -100%)`;
  }
}

const clock = new THREE.Clock();
function frame() {
  const dt = Math.min(clock.getDelta(), 0.1);
  let moving = false;
  const k = 1 - Math.exp(-dt * 6);
  for (const key of ['a', 'b']) {
    const s = slots[key];
    if (!s) continue;
    if (s.holder.position.distanceToSquared(targets[key]) > 1e-6) {
      s.holder.position.lerp(targets[key], k);
      moving = true;
    }
    s.shadow.position.set(s.holder.position.x, 0.003, s.holder.position.z);
  }
  if (camGoal.pos) {
    camera.position.lerp(camGoal.pos, k);
    controls.target.lerp(camGoal.target, k);
    moving = true;
    if (camera.position.distanceToSquared(camGoal.pos) < 1e-6) {
      camera.position.copy(camGoal.pos);
      controls.target.copy(camGoal.target);
      camGoal.pos = null;
    }
  }
  const changed = controls.update();
  if (moving || changed || needsRender) {
    renderer.render(scene, camera);
    placeTags();
    needsRender = false;
  }
  requestAnimationFrame(frame);
}
// a drag takes over from the camera move
controls.addEventListener('start', () => (camGoal.pos = null));
requestAnimationFrame(frame);

function h(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
}

window.chassisCompare = { THREE, scene, camera, controls, slots, ui, arrange };
