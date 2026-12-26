import * as THREE from 'three';
import './styles.css';
import { createRenderer, detectGpu } from './core/renderer.js';
import { detectDevice } from './core/device.js';
import { createEnvironment } from './core/environment.js';
import { CameraRig, VIEWS } from './core/cameraRig.js';
import { Quality } from './core/quality.js';
import { State } from './core/state.js';
import { EventBus } from './core/events.js';
import { PartRegistry } from './core/parts.js';
import { createMaterials } from './car/materials.js';
import { createCar } from './car/Car.js';
import { Panel } from './ui/panel.js';
import { createPartInspector } from './ui/partInspector.js';
import { createCarInfo } from './ui/carInfo.js';
import { createCredits } from './ui/credits.js';
import { createCarHub } from './ui/carHub.js';
import { createPrintPanel } from './ui/printPanel.js';
import { createPhotoMode } from './ui/photoMode.js';
import { createArPanel } from './ui/arPanel.js';
import { loadManifest } from './car/model.js';
import { createRenderModes } from './core/renderModes.js';
import { ghostControls } from './car/ghost.js';
import { createAudio } from './audio/index.js';
import { createMobileUI } from './ui/mobile.js';
import { freeOnLeave } from './core/unload.js';
import { addLabLinks } from './ui/labLinks.js';
import './ui/labLinks.css';
import { createLearn } from './learn/index.js';
import { createAero } from './aero/index.js';
import { createLab } from './perf/index.js';
import { createSpill } from './core/spill.js';
import { createLampFx } from './core/lampFx.js';
import { createRain } from './core/rain.js';
import { createAtmosphere } from './core/atmosphere.js';
import { createScenePanel } from './ui/scenePanel.js';

const canvas = document.getElementById('viewport');
const renderer = createRenderer(canvas);
const gpu = detectGpu(renderer);
const device = detectDevice(gpu); // phone / tablet / desktop, car detail (core/device.js)
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.03, 60);

const state = new State();
const bus = new EventBus();
const parts = new PartRegistry();
const quality = new Quality(renderer, gpu, state, bus, device);
const ui = new Panel(document.querySelector('.panel'), state);

let needsRender = true;
const invalidate = () => (needsRender = true);

const spill = createSpill(); // what the car's lamps light up in the room (core/spill.js)
const env = createEnvironment(renderer, scene, quality, { patch: spill.patch });
const materials = createMaterials();
const rig = new CameraRig(camera, canvas, state, invalidate);
let inspector = { solo: false, apply() {} }; // part inspector, created once the car exists
let learn = { active: false, update() {} }; // learn mode (src/learn), created with the top bar
let photo = null; // photo mode (ui/photoMode.js), created with the other top-bar cards
let ar = null; // AR (ui/arPanel.js + ar/session.js): while its camera session runs, it owns the frame loop
let aero = { active: false, update: () => false }; // Aero view (src/aero), created with the top bar
let lab = { active: false, measuring: false, update: () => false }; // test lab (src/perf), created with the top bar

// No ?car= in the URL: open on the car hub (landing page) and load no car until one is picked.
const landing = !new URLSearchParams(location.search).get('car');
const app = { renderer, scene, camera, state, bus, parts, quality, materials, ui, env, invalidate, gpu, device, landing };
const car = createCar(app);
const lampFx = createLampFx({ scene, camera, state, car, spill, device, invalidate }); // glare, beams, room light
const rain = createRain({ scene, camera, renderer, anchors: car.anchors, materials, device, gpu, spill, invalidate });
const atmosphere = createAtmosphere({ state, bus, env, scene, spill, lampFx, rain, invalidate }); // time of day + weather
const modes = createRenderModes(app);
const audio = createAudio(app);
bus.emit('engine:model', audio.model); // the animated powertrain follows the sound's rpm and gear (car/mechanical.js)
const mobile = createMobileUI(app, { audio, setView, carModel: car.model });
inspector = createPartInspector({ ...app, rig, car });
freeOnLeave({ renderer, scene, audio }); // one car in memory, even with the back/forward cache
bus.on('inspect:change', resize);
bus.on('learn:change', resize);
bus.on('aero:change', resize);
bus.on('lab:change', resize);

// ---------- quality tier → renderer ----------
function applyQuality() {
  const s = quality.settings;
  renderer.shadowMap.enabled = s.shadows;
  env.key.castShadow = s.shadows;
  env.key.shadow.mapSize.set(s.shadowSize, s.shadowSize);
  env.key.shadow.map?.dispose();
  env.key.shadow.map = null;
  materials.paint.clearcoat = s.clearcoat ? 1 : 0;
  scene.traverse((o) => o.material && (o.material.needsUpdate = true));
  resize();
}
bus.on('quality:change', applyQuality);

// ---------- views / UI ----------
const viewBar = document.querySelector('.views');
for (const name of Object.keys(VIEWS)) {
  const b = document.createElement('button');
  b.textContent = name[0].toUpperCase() + name.slice(1);
  b.dataset.view = name;
  b.addEventListener('click', () => setView(name));
  viewBar.append(b);
}
function setView(name) {
  rig.go(name, car.anchors.root);
  for (const b of viewBar.children) b.classList.toggle('active', b.dataset.view === name);
  bus.emit('view:change', { name });
  invalidate();
}

ui.section('Lights', 'Exterior')
  .toggle('headlights', 'Headlights')
  .toggle('drl', 'Daytime running lights')
  .toggle('brakeLights', 'Brake lights')
  .toggle('hazards', 'Hazard lights');

createScenePanel(ui, atmosphere);

ui.section('Motion', 'Body')
  .toggle('doorL', 'Driver door')
  .toggle('doorR', 'Passenger door')
  .toggle('hood', 'Hood')
  .toggle('trunk', 'Trunk');
ui.section('Motion', 'Drive')
  .toggle('engineRunning', 'Engine running')
  .toggle('driving', 'Drive (wheels turn)')
  .slider('speedKmh', 'Speed', 0, 200, 1, (v) => `${v} km/h`)
  .slider('steer', 'Steering', -1, 1, 0.01, (v) => `${Math.round(v * 35)}°`)
  .toggle('turntable', 'Turntable');

ui.section('Inspect', 'Exploded view')
  .slider('explode', 'Explode', 0, 1, 0.01, (v) => `${Math.round(v * 100)}%`)
  .note('Click or tap any part: it opens on its own with a 360° view and a description. ‹ › walk through every part. In the plain view a tap opens a door or lid; press and hold it for its card.');
ui.section('Inspect', 'Render mode').segmented('renderMode', [
  ['realistic', 'Real'],
  ['xray', 'Ghost'],
  ['clay', 'Clay'],
  ['blueprint', 'Blueprint'],
]);
ghostControls(ui);

ui.section('Quality', 'Preset').segmented('quality', [
  ['auto', 'Auto'],
  ['low', 'Low'],
  ['medium', 'Med'],
  ['high', 'High'],
  ['ultra', 'Ultra'],
]);
ui.section('Quality').note(`GPU: ${gpu.name}`);

state.on('*', invalidate);

// ---------- picking ----------
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downAt = null;
let selection = null;
const selBox = new THREE.Box3Helper(new THREE.Box3(), 0x4fc3ff);
selBox.visible = false;
scene.add(selBox);

// Plain view: a tap on a door, hood, trunk or engine cover opens or closes it; a
// long press (or a tap in the exploded / x-ray / clay / blueprint views, where
// you are taking the car apart) opens the part inspector instead.
const OPENING = ['doorL', 'doorR', 'hood', 'trunk'];
const LONG_PRESS_MS = 450;
canvas.addEventListener('pointerdown', (e) => (downAt = [e.clientX, e.clientY, performance.now()]));
canvas.addEventListener('pointerup', (e) => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
  const long = performance.now() - downAt[2] > LONG_PRESS_MS;
  downAt = null;
  if (inspector.solo || photo?.active) return; // solo view: only the part is on screen, taps just orbit; photo mode: tap to focus
  if (lab.measuring) return lab.tap(e); // tape measure
  const part = pick(e);
  const key = part && OPENING.find((k) => car.anchors[k] === part);
  const plain = state.get('renderMode') === 'realistic' && state.get('explode') < 0.05;
  if (key && plain && !long && car.model.openable?.has(key)) {
    state.set(key, state.get(key) > 0.5 ? 0 : 1);
    if (selection) bus.emit('part:select', null);
    return;
  }
  bus.emit('part:select', part ? { id: part.userData.partId, object: part } : null);
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault()); // long press on touch
function pick(e) {
  const r = canvas.getBoundingClientRect();
  pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  // ghost: the see-through body is not in the way, taps reach the parts inside it
  const ghost = state.get('renderMode') === 'xray' && !inspector.solo;
  const hit = raycaster
    .intersectObject(car.anchors.root, true)
    .find((h) => shown(h.object) && h.object.material?.visible !== false && !(ghost && under(h.object, car.anchors.body)));
  return hit ? parts.resolve(hit.object) : null;
}
function under(o, root) {
  for (; o; o = o.parent) if (o === root) return true;
  return false;
}
/** visible on screen: the object and every ancestor (hidden layers are still raycastable) */
function shown(o) {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
}
bus.on('part:select', (sel) => {
  selection = sel?.object ?? null;
  selBox.visible = !!selection;
  invalidate();
});

// ---------- keyboard ----------
const keys = {
  1: () => setView('exterior'),
  2: () => setView('cabin'),
  3: () => setView('engine'),
  4: () => setView('underbody'),
  5: () => setView('top'),
  e: () => state.set('explode', state.get('explode') > 0.5 ? 0 : 1),
  x: () => state.set('renderMode', state.get('renderMode') === 'xray' ? 'realistic' : 'xray'),
  f: () => state.toggle('headlights'), // H is the horn (audio/index.js)
  d: () => {
    const open = state.get('doorL') > 0.5 ? 0 : 1;
    state.set('doorL', open);
    state.set('doorR', open);
  },
  r: () => state.toggle('engineRunning'),
  t: () => state.toggle('turntable'),
  Escape: () => bus.emit('part:select', null),
};
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  keys[e.key]?.();
});

// ---------- resize / loop ----------
function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  // portrait phones: wider FOV + pulled-back views (cameraRig), and the image nudged
  // up so the car sits above the drive dock instead of behind it
  // the part inspector's bottom sheet covers more: lift the part further
  if (device.touch && h > w && !photo?.active) {
    if (aero.active || lab.active) { // phone: pull back a little so the labels stay on screen, car above the sheet
      const size = lab.active && lab.tab === 'size';
      const z = size ? 0.68 : 0.8, fw = w * z, fh = h * z; // <1: the image is virtually smaller than the window = zoomed out
      camera.setViewOffset(fw, fh, (fw - w) / 2 + w * 0.05, (fh - h) / 2 + h * (size ? 0.14 : 0.2), w, h);
    } else camera.setViewOffset(w, h, 0, h * (inspector.solo || learn?.active ? 0.2 : 0.06), w, h);
  }
  else if ((aero.active || lab.active) && w > 820 && !photo?.active && w > h) {
    // wide screens: the Aero / lab card stands on the left, push the car right of it
    // (and step back a little for the lab's dimension lines)
    const size = lab.active && lab.tab === 'size';
    const z = size ? 0.82 : 1;
    const shift = size ? Math.min(210, w * 0.155) : Math.min(170, w * 0.13);
    camera.setViewOffset(w * z, h * z, (w * z - w) / 2 - shift * z, (h * z - h) / 2, w, h);
  }
  else camera.clearViewOffset();
  rig.setAspect(w / h, car.anchors.root);
  renderer.setPixelRatio(quality.pixelRatio);
  renderer.setSize(w, h, false);
  invalidate();
}
window.addEventListener('resize', resize);
window.visualViewport?.addEventListener('resize', resize); // mobile URL bar show/hide

const hud = document.querySelector('.hud');
const CABIN_EXPOSURE = 1.9;
const clock = new THREE.Clock();
let lastPixelRatio = 0;
let lastWeatherDraw = 0;
const weakDraw = gpu.isPi || device.lowMemory || device.phone;
function frame() {
  if (ar?.session.active) {
    // WebXR AR draws the scene itself (ar/session.js); keep the clock moving so nothing jumps on return
    clock.getDelta();
    requestAnimationFrame(frame);
    return;
  }
  const dt = Math.min(clock.getDelta(), 0.1);
  const time = clock.elapsedTime;
  const flew = photo?.update(dt) ?? false;
  const moved = rig.update(dt) || flew;
  const aeroMoving = aero.update(dt); // the airflow lines never rest while the Aero view is open
  const labMoving = lab.update(dt); // before car.update: a test run sets the road speed
  const animating = car.update(dt, time) || aeroMoving || labMoving;
  const weather = atmosphere.update(dt); // light changing, rain falling, lamps fading
  audio.update(dt);
  // full-detail model when still, light copy while moving (model.js)
  const lodChanged = car.model.setMoving?.(moved || animating) ?? false;
  env.contactShadow.material.opacity = 1 - Math.min(1, car.anchors.root.position.y * 1.5);
  env.contactShadow.rotation.z = car.anchors.root.rotation.y;
  env.platform.rotation.z = car.anchors.root.rotation.y;
  // cabin view: the cockpit only gets the light that comes in through the glass, so
  // most interiors (black leather, carbon) read as a black hole; open the exposure up
  const exposure = (rig.current === 'cabin' && !rig.inspecting ? CABIN_EXPOSURE : 1) * (photo?.exposure ?? 1) * atmosphere.exposure;
  if (renderer.toneMappingExposure !== exposure) {
    renderer.toneMappingExposure = exposure;
    needsRender = true;
  }
  // rain and storms redraw by themselves; on weak hardware that is capped at 30 fps
  const still = moved || animating || needsRender || lodChanged;
  const weatherOnly = weather && !still;
  if (weatherOnly && weakDraw && time * 1000 - lastWeatherDraw < 30) {
    requestAnimationFrame(frame);
    return;
  }
  if (still || weather) {
    if (weatherOnly) lastWeatherDraw = time * 1000;
    if (quality.pixelRatio !== lastPixelRatio) {
      lastPixelRatio = quality.pixelRatio;
      renderer.setPixelRatio(lastPixelRatio);
    }
    if (selection) selBox.box.setFromObject(selection);
    inspector.apply(); // solo view: keep everything but the inspected part hidden
    learn.update(); // learn mode: outline box on a moving highlighted part
    const t0 = performance.now();
    quality.beginFrame();
    if (photo?.active) photo.render(moved || animating);
    else modes.render();
    quality.endFrame(dt * 1000, moved || animating || weather);
    needsRender = false;
    hud.textContent = `${quality.tier.toUpperCase()} · ${Math.round(quality.fps)} fps · ${(performance.now() - t0).toFixed(1)} ms cpu`;
  }
  requestAnimationFrame(frame);
}

// Cards and the panel hang below the top bar, however tall the window makes it.
const topbarEl = document.querySelector('.topbar');
new ResizeObserver(() => {
  if (topbarEl.offsetHeight) document.documentElement.style.setProperty('--bar-bottom', `${topbarEl.offsetTop + topbarEl.offsetHeight}px`);
}).observe(topbarEl, { box: 'border-box' });

// ---------- the car model arrives async ----------
const hub = createCarHub(document.querySelector('.topbar'), loadManifest, { device, landing });
addLabLinks(new URLSearchParams(location.search).get('car')); // Compare / Spec charts pages, in the hub header
createCarInfo(document.querySelector('.topbar'), loadManifest, { bus, device });
createCredits(document.querySelector('.topbar'), loadManifest);
const print = createPrintPanel(document.querySelector('.topbar'), { ...app, car }); // 3D print export (P)
learn = createLearn(app, { rig, car, setView }); // guided tour + quiz (Q)
photo = createPhotoMode(document.querySelector('.topbar'), { ...app, car, rig, setView }); // photo mode (O)
ar = createArPanel(document.querySelector('.topbar'), app, { car, audio, modes, weather: atmosphere }); // AR in your room (V)
aero = createAero(app, { rig, car, setView }); // airflow, body pressure, downforce (A)
car.aero = aero;
lab = createLab(app, { rig, car, setView, audio }); // dyno, gears, test runs, size (K)
const loaderEl = document.querySelector('.loader');
bus.on('car:loaded', (info) => {
  document.querySelector('.brand small').textContent = info.name;
  document.title = `${info.name} · Chassis Lab`;
  // only offer the panels this model can open
  for (const k of ['doorL', 'doorR', 'hood', 'trunk']) {
    const row = document.querySelector(`.panel .row[data-key="${k}"]`);
    if (!row) continue;
    row.hidden = !car.model.openable?.has(k);
    const text = row.querySelector('.text');
    if (text && car.model.labels?.[k]) text.textContent = car.model.labels[k];
  }
  loaderEl.classList.add('done');
  atmosphere.refreshLamps(); // glare and beams sit on the model's real lamps
  rememberCar(info.id);
  invalidate();
});
if (landing) {
  loaderEl.classList.add('done');
  // no car yet: hide the car rig (wheels, mechanical layer) and its shadow, show the empty garage
  car.anchors.root.visible = false;
  env.contactShadow.visible = false;
  hub.open();
}
function rememberCar(id) {
  try {
    localStorage.setItem('chassis.lastCar', id); // the landing page offers "Continue with …"
  } catch {}
}
bus.on('car:error', () => {
  loaderEl.classList.add('failed');
  loaderEl.querySelector('span').textContent = 'Could not load the car model. Check the browser console.';
});

applyQuality();
setView('exterior');
requestAnimationFrame(frame);

// Debug handle for the console and automated screenshots.
window.chassis = { THREE, app, car, rig, setView, print, learn, photo, ar, aero, lab, audio, atmosphere, lampFx, rain, spill };
