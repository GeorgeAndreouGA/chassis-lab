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
import { createCarPicker } from './ui/carPicker.js';
import { loadManifest } from './car/model.js';
import { createRenderModes } from './core/renderModes.js';
import { createAudio } from './audio/index.js';
import { createMobileUI } from './ui/mobile.js';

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

const env = createEnvironment(renderer, scene, quality);
const materials = createMaterials();
const rig = new CameraRig(camera, canvas, state, invalidate);
let inspector = { solo: false, apply() {} }; // part inspector, created once the car exists

const app = { renderer, scene, camera, state, bus, parts, quality, materials, ui, env, invalidate, gpu, device };
const car = createCar(app);
const modes = createRenderModes(app);
const audio = createAudio(app);
const mobile = createMobileUI(app, { audio, setView, carModel: car.model });
inspector = createPartInspector({ ...app, rig, car });
bus.on('inspect:change', resize);

// ---------- quality tier → renderer ----------
function applyQuality() {
  const s = quality.settings;
  renderer.shadowMap.enabled = s.shadows;
  env.key.castShadow = s.shadows;
  env.key.shadow.mapSize.set(s.shadowSize, s.shadowSize);
  env.key.shadow.map?.dispose();
  env.key.shadow.map = null;
  materials.paint.clearcoat = s.clearcoat ? 1 : 0;
  applyFloorMirror();
  scene.traverse((o) => o.material && (o.material.needsUpdate = true));
  resize();
}
bus.on('quality:change', applyQuality);

// Planar car reflection in the garage floor: tier default, or forced on/off.
function applyFloorMirror() {
  const mode = state.get('floorMirror');
  const tierScale = quality.settings.floorMirror ?? 0;
  env.setMirrorScale(mode === 'off' ? 0 : mode === 'on' ? Math.max(tierScale, 0.5) : tierScale);
  invalidate();
}
state.on('floorMirror', applyFloorMirror);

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
  .note('Click or tap any part: it opens on its own with a 360° view and a description. ‹ › walk through every part.');
ui.section('Inspect', 'Render mode').segmented('renderMode', [
  ['realistic', 'Real'],
  ['xray', 'X-ray'],
  ['clay', 'Clay'],
  ['blueprint', 'Blueprint'],
]);

ui.section('Quality', 'Preset').segmented('quality', [
  ['auto', 'Auto'],
  ['low', 'Low'],
  ['medium', 'Med'],
  ['high', 'High'],
  ['ultra', 'Ultra'],
]);
ui.section('Quality', 'Floor reflection').segmented('floorMirror', [
  ['auto', 'Auto'],
  ['on', 'On'],
  ['off', 'Off'],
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

canvas.addEventListener('pointerdown', (e) => (downAt = [e.clientX, e.clientY]));
canvas.addEventListener('pointerup', (e) => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
  if (inspector.solo) return; // solo view: only the part is on screen, taps just orbit
  const r = canvas.getBoundingClientRect();
  pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObject(car.anchors.root, true).find((h) => shown(h.object) && h.object.material?.visible !== false);
  const part = hit ? parts.resolve(hit.object) : null;
  bus.emit('part:select', part ? { id: part.userData.partId, object: part } : null);
});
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
  if (device.touch && h > w) camera.setViewOffset(w, h, 0, h * (inspector.solo ? 0.2 : 0.06), w, h);
  else camera.clearViewOffset();
  rig.setAspect(w / h, car.anchors.root);
  renderer.setPixelRatio(quality.pixelRatio);
  renderer.setSize(w, h, false);
  invalidate();
}
window.addEventListener('resize', resize);
window.visualViewport?.addEventListener('resize', resize); // mobile URL bar show/hide

const hud = document.querySelector('.hud');
const clock = new THREE.Clock();
let lastPixelRatio = 0;
function frame() {
  const dt = Math.min(clock.getDelta(), 0.1);
  const time = clock.elapsedTime;
  const moved = rig.update(dt);
  const animating = car.update(dt, time);
  audio.update(dt);
  // full-detail model when still, light copy while moving (model.js)
  const lodChanged = car.model.setMoving?.(moved || animating) ?? false;
  env.contactShadow.material.opacity = 1 - Math.min(1, car.anchors.root.position.y * 1.5);
  env.contactShadow.rotation.z = car.anchors.root.rotation.y;
  env.platform.rotation.z = car.anchors.root.rotation.y;
  if (moved || animating || needsRender || lodChanged) {
    if (quality.pixelRatio !== lastPixelRatio) {
      lastPixelRatio = quality.pixelRatio;
      renderer.setPixelRatio(lastPixelRatio);
    }
    if (selection) selBox.box.setFromObject(selection);
    inspector.apply(); // solo view: keep everything but the inspected part hidden
    const t0 = performance.now();
    quality.beginFrame();
    // floor mirror pass (garage) draws the light copy of the car
    if (car.model.withLod) car.model.withLod('lite', () => env.beforeRender(camera));
    else env.beforeRender(camera);
    modes.render();
    quality.endFrame(dt * 1000, moved || animating);
    needsRender = false;
    hud.textContent = `${quality.tier.toUpperCase()} · ${Math.round(quality.fps)} fps · ${(performance.now() - t0).toFixed(1)} ms cpu`;
  }
  requestAnimationFrame(frame);
}

// ---------- the car model arrives async ----------
createCarPicker(document.querySelector('.topbar'), loadManifest);
createCarInfo(document.querySelector('.topbar'), loadManifest, { bus, device });
createCredits(document.querySelector('.topbar'), loadManifest);
const loaderEl = document.querySelector('.loader');
bus.on('car:loaded', (info) => {
  document.querySelector('.brand small').textContent = info.name;
  document.title = `${info.name} · Chassis Lab`;
  // only offer the panels this model can open
  for (const k of ['doorL', 'doorR', 'hood', 'trunk']) {
    const row = document.querySelector(`.panel .row[data-key="${k}"]`);
    if (row) row.hidden = !car.model.openable?.has(k);
  }
  loaderEl.classList.add('done');
  invalidate();
});
bus.on('car:error', () => {
  loaderEl.classList.add('failed');
  loaderEl.querySelector('span').textContent = 'Could not load the car model. Check the browser console.';
});

applyQuality();
setView('exterior');
requestAnimationFrame(frame);

// Debug handle for the console and automated screenshots.
window.chassis = { THREE, app, car, rig, setView };
