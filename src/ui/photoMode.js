import * as THREE from 'three';
import { PhotoPipeline } from '../photo/pipeline.js';
import { ROOM } from '../core/garage.js';
import './photoMode.css';

/**
 * Photo mode: a clean screen, a real camera and a darkroom.
 *
 *   Angles  framed shots per car (hero, low, rear ¾, profile, wheel, tail, cabin …),
 *           then a free camera: orbit / pan / zoom past the normal limits, WASD + Q/E
 *           to fly on a keyboard, two fingers to pan on a touch screen
 *   Lens    focal length (16–200 mm, dolly-zoom so the car keeps its size), tilt,
 *           depth of field with aperture and tap-to-focus
 *   Light   exposure, headlights, light glow
 *   Look    film looks plus contrast / saturation / warmth / vignette / grain
 *   Frame   aspect crop with a guide, output size up to 4K (8K on desktop GPUs),
 *           JPEG or PNG, thirds grid, name badge
 *
 * The shutter renders the shot again off screen at the chosen size (photo/pipeline.js)
 * and offers Save, plus Share where the browser can share files (phones, over HTTPS).
 * Nothing here is allocated until photo mode opens, and it all goes when it closes,
 * so the Pi only pays while you are taking photos. The O key or the camera button opens it.
 */

const KEY = 'chassis.photo';
const DEFAULTS = {
  lens: 40, // mm, across the screen width
  roll: 0, // degrees
  dof: false,
  fstop: 2.8,
  ev: 0,
  glow: true,
  look: 'natural',
  contrast: 1,
  saturation: 1,
  warmth: 0,
  vignette: 0.25,
  grain: 0,
  aspect: 'screen',
  size: '4k',
  format: 'jpeg',
  grid: false,
  badge: true,
};

/** Film looks. Sliders start from these; split toning / fade / mono come only from the look. */
export const LOOKS = {
  natural: { label: 'Natural', contrast: 1, saturation: 1, warmth: 0, vignette: 0.25, grain: 0 },
  vivid: { label: 'Vivid', contrast: 1.12, saturation: 1.3, warmth: 0.1, vignette: 0.3, grain: 0 },
  cinematic: {
    label: 'Cinematic', contrast: 1.15, saturation: 0.92, warmth: 0.15, vignette: 0.45, grain: 0.12,
    shadowTint: [-0.03, 0.01, 0.045], highlightTint: [0.05, 0.015, -0.035],
  },
  noir: { label: 'Noir', contrast: 1.35, saturation: 1, warmth: 0, vignette: 0.55, grain: 0.3, mono: 1 },
  film: { label: 'Film', contrast: 0.95, saturation: 0.88, warmth: 0.35, vignette: 0.35, grain: 0.35, fade: 0.5, highlightTint: [0.02, 0.01, -0.02] },
  cool: { label: 'Arctic', contrast: 1.05, saturation: 0.9, warmth: -0.6, vignette: 0.3, grain: 0, shadowTint: [-0.01, 0.0, 0.03] },
  golden: { label: 'Golden', contrast: 1.05, saturation: 1.12, warmth: 0.75, vignette: 0.35, grain: 0.08, highlightTint: [0.04, 0.02, -0.03] },
  vintage: { label: 'Vintage', contrast: 0.9, saturation: 0.65, warmth: 0.5, vignette: 0.6, grain: 0.45, fade: 0.8, shadowTint: [0.02, 0.01, -0.02] },
};

const ASPECTS = [
  ['screen', 'Screen', 0],
  ['16:9', '16:9', 16 / 9],
  ['3:2', '3:2', 3 / 2],
  ['4:3', '4:3', 4 / 3],
  ['1:1', '1:1', 1],
  ['4:5', '4:5', 4 / 5],
  ['9:16', '9:16', 9 / 16],
];
const SIZES = [
  ['screen', 'Screen', 0],
  ['hd', 'HD', 1920],
  ['4k', '4K', 3840],
  ['8k', '8K', 7680],
];
const FSTOPS = [1.4, 2, 2.8, 4, 5.6, 8, 11, 16];

/** Shots in car space, from the car's own bounding box (see `carBox`). */
const SHOTS = [
  ['hero', 'Hero', (b) => ({ pos: [b.cx + 2.05 * b.hl, 0.55 * b.h, 1.75 * b.hl], target: [b.cx + 0.12 * b.hl, 0.42 * b.h, 0], lens: 45 })],
  ['low', 'Low', (b) => ({ pos: [b.cx + 1.5 * b.hl, 0.11, 1.2 * b.hl], target: [b.cx - 0.05 * b.hl, 0.55 * b.h, 0], lens: 24 })],
  ['front', 'Front', (b) => ({ pos: [b.cx + 3.3 * b.hl, 0.42 * b.h, 0], target: [b.cx, 0.42 * b.h, 0], lens: 70 })],
  ['rear', 'Rear ¾', (b) => ({ pos: [b.cx - 2.05 * b.hl, 0.6 * b.h, 1.7 * b.hl], target: [b.cx - 0.12 * b.hl, 0.42 * b.h, 0], lens: 45 })],
  ['profile', 'Profile', (b) => ({ pos: [b.cx, 0.45 * b.h, 3.5 * b.hl], target: [b.cx, 0.42 * b.h, 0], lens: 60 })],
  ['high', 'High', (b) => ({ pos: [b.cx + 1.55 * b.hl, 2.7 * b.h, 1.85 * b.hl], target: [b.cx, 0.2 * b.h, 0], lens: 32 })],
  ['top', 'Top', (b) => ({ pos: [b.cx, 7.2, 0.02], target: [b.cx, 0, 0], lens: 40 })],
  ['wheel', 'Wheel', (b) => ({ pos: [b.wx + 0.85, b.wy + 0.18, b.wz + 1.7], target: [b.wx - 0.05, b.wy, b.wz], lens: 50 })],
  ['tail', 'Tail', (b) => ({ pos: [b.cx - b.hl - 2.3, 0.78 * b.h, 1.5 * b.hw], target: [b.cx - 0.7 * b.hl, 0.55 * b.h, 0.15 * b.hw], lens: 35 })],
  ['cabin', 'Cabin', null],
];

export function createPhotoMode(topbar, app) {
  const { renderer, scene, camera, state, bus, car, rig, setView, device, gpu, invalidate } = app;
  const o = { ...DEFAULTS, ...load() };
  const weak = !!(gpu?.isPi || gpu?.isSoftware || device?.phone || device?.lowMemory);
  let active = false;
  let pipe = null;
  let info = null;
  let shotName = 'hero';
  let prevView = 'exterior';
  let focusPoint = null; // world point picked by a tap; null = follow the orbit centre
  let stillTimer = 0;
  let busy = false;
  let lastPhoto = null; // { url, file }
  const keys = new Set();

  // ---------- top bar button ----------
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn photo-btn';
  btn.hidden = true;
  btn.setAttribute('aria-label', 'Photo mode');
  btn.title = 'Photo mode (O)';
  btn.innerHTML = `${ICON.camera}<span>Photo</span>`;
  const print = topbar.querySelector('.print-btn');
  if (print) print.after(btn);
  else topbar.append(btn);
  btn.addEventListener('click', () => toggle(true));

  // ---------- overlay ----------
  const root = el('div', 'photo-ui');
  root.hidden = true;
  document.body.append(root);

  const frame = el('div', 'photo-frame');
  const grid = el('div', 'photo-grid');
  frame.append(grid);
  const reticle = el('div', 'photo-focus');
  const flash = el('div', 'photo-flash');
  const toast = el('div', 'photo-toast');

  const exit = iconBtn('photo-exit', ICON.close, 'Leave photo mode (Esc)');
  exit.addEventListener('click', () => toggle(false));
  const titleEl = el('div', 'photo-title', 'Photo mode');
  const hideBtn = iconBtn('photo-hide', ICON.eye, 'Hide controls (U)');
  hideBtn.addEventListener('click', () => root.classList.toggle('bare'));

  const dock = el('section', 'photo-dock');
  const tabs = el('nav', 'photo-tabs');
  const pages = el('div', 'photo-pages');
  const shutter = el('button', 'photo-shutter');
  shutter.type = 'button';
  shutter.setAttribute('aria-label', 'Take photo (Space)');
  shutter.title = 'Take photo (Space)';
  shutter.innerHTML = '<i></i>';
  shutter.addEventListener('click', () => capture());
  const spec = el('div', 'photo-spec');
  dock.append(tabs, pages);
  root.append(frame, reticle, flash, titleEl, exit, hideBtn, dock, shutter, spec, toast);
  // narrow screens stack the shutter above the dock (photoMode.css)
  new ResizeObserver(() => {
    root.style.setProperty('--dock-height', `${dock.offsetHeight}px`);
    if (active) layoutFrame();
  }).observe(dock);

  // ---------- pages ----------
  const pageEls = {};
  function page(id, label) {
    const t = el('button', 'photo-tab', label);
    t.type = 'button';
    t.dataset.page = id;
    t.addEventListener('click', () => showPage(id));
    tabs.append(t);
    const p = el('div', 'photo-page');
    p.dataset.page = id;
    pages.append(p);
    pageEls[id] = p;
    return p;
  }
  function showPage(id) {
    for (const t of tabs.children) t.classList.toggle('active', t.dataset.page === id);
    for (const [k, p] of Object.entries(pageEls)) p.hidden = k !== id;
  }

  // Angles
  const pAngles = page('angles', 'Angles');
  const shotChips = chips(pAngles, SHOTS.map(([id, label]) => [id, label]), () => shotName, (id) => shoot(id));
  const angleRow = el('div', 'photo-row');
  const spin = toggleEl('Turntable', () => state.get('turntable'), (v) => state.set('turntable', v));
  angleRow.append(spin.el, el('span', 'photo-hint', device?.touch ? 'Drag to orbit · two fingers to pan and zoom' : 'Drag to orbit · right-drag to pan · WASD Q/E to fly'));
  pAngles.append(angleRow);

  // Lens
  const pLens = page('lens', 'Lens');
  const lensS = slider(pLens, 'Focal length', 16, 200, 1, () => o.lens, (v) => setLens(v), (v) => `${Math.round(v)} mm`, true);
  const rollS = slider(pLens, 'Tilt', -20, 20, 0.5, () => o.roll, (v) => set('roll', v), (v) => `${v > 0 ? '+' : ''}${v}°`);
  const dofRow = el('div', 'photo-row');
  const dofT = toggleEl('Depth of field', () => o.dof, (v) => set('dof', v));
  const focusBtn = el('button', 'photo-mini', 'Focus centre');
  focusBtn.type = 'button';
  focusBtn.addEventListener('click', () => {
    focusPoint = null;
    reticle.classList.remove('show');
    invalidate();
  });
  dofRow.append(dofT.el, focusBtn);
  pLens.append(dofRow);
  const fS = slider(
    pLens, 'Aperture', 0, FSTOPS.length - 1, 1,
    () => Math.max(0, FSTOPS.indexOf(o.fstop)),
    (v) => set('fstop', FSTOPS[v]),
    (v) => `f/${FSTOPS[v]}`,
  );
  pLens.append(el('p', 'photo-hint', 'Tap the car or the garage to focus there.'));

  // Light
  const pLight = page('light', 'Light');
  const evS = slider(pLight, 'Exposure', -2, 2, 0.1, () => o.ev, (v) => set('ev', v), (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} EV`);
  const lightRow = el('div', 'photo-row');
  const headT = toggleEl('Headlights', () => state.get('headlights'), (v) => state.set('headlights', v));
  const glowT = toggleEl('Light glow', () => o.glow, (v) => set('glow', v));
  lightRow.append(headT.el, glowT.el);
  pLight.append(lightRow);

  // Look
  const pLook = page('look', 'Look');
  const lookChips = chips(pLook, Object.entries(LOOKS).map(([id, l]) => [id, l.label]), () => o.look, (id) => setLook(id));
  const lookSliders = [
    slider(pLook, 'Contrast', 0.6, 1.6, 0.01, () => o.contrast, (v) => set('contrast', v), pct1),
    slider(pLook, 'Saturation', 0, 1.8, 0.01, () => o.saturation, (v) => set('saturation', v), pct1),
    slider(pLook, 'Warmth', -1, 1, 0.01, () => o.warmth, (v) => set('warmth', v), signed),
    slider(pLook, 'Vignette', 0, 1, 0.01, () => o.vignette, (v) => set('vignette', v), pct0),
    slider(pLook, 'Grain', 0, 1, 0.01, () => o.grain, (v) => set('grain', v), pct0),
  ];

  // Frame
  const pFrame = page('frame', 'Frame');
  pFrame.append(label('Crop'));
  const aspectChips = chips(pFrame, ASPECTS.map(([id, l]) => [id, l]), () => o.aspect, (id) => set('aspect', id));
  pFrame.append(label('Size'));
  const sizes = SIZES.filter(([id]) => id !== '8k' || !weak);
  const sizeChips = chips(pFrame, sizes.map(([id, l]) => [id, l]), () => o.size, (id) => set('size', id));
  const frameRow = el('div', 'photo-row');
  const fmt = el('div', 'photo-chips small');
  const fmtChips = chips(fmt, [['jpeg', 'JPEG'], ['png', 'PNG']], () => o.format, (id) => set('format', id));
  const gridT = toggleEl('Grid', () => o.grid, (v) => set('grid', v));
  const badgeT = toggleEl('Name badge', () => o.badge, (v) => set('badge', v));
  frameRow.append(fmt, gridT.el, badgeT.el);
  pFrame.append(frameRow);

  const syncers = [shotChips, lensS, rollS, dofT, fS, evS, headT, glowT, lookChips, ...lookSliders, aspectChips, sizeChips, fmtChips, gridT, badgeT, spin];
  state.on('turntable', () => spin.sync());
  state.on('headlights', () => headT.sync());
  showPage('angles');

  // ---------- result sheet ----------
  const sheet = el('div', 'photo-result');
  sheet.hidden = true;
  const sheetCard = el('div', 'photo-result-card');
  const img = el('img', 'photo-result-img');
  img.alt = 'Your photo';
  const meta = el('p', 'photo-result-meta');
  const actions = el('div', 'photo-result-actions');
  const shareBtn = el('button', 'btn photo-go', 'Share');
  const saveBtn = el('a', 'btn photo-save', 'Save');
  const againBtn = el('button', 'btn', 'Back');
  shareBtn.type = againBtn.type = 'button';
  actions.append(shareBtn, saveBtn, againBtn);
  sheetCard.append(img, meta, actions);
  sheet.append(sheetCard);
  root.append(sheet);
  againBtn.addEventListener('click', () => (sheet.hidden = true));
  sheet.addEventListener('click', (e) => e.target === sheet && (sheet.hidden = true));
  shareBtn.addEventListener('click', async () => {
    if (!lastPhoto) return;
    try {
      await navigator.share({ files: [lastPhoto.file], title: info?.name ?? 'Chassis Lab' });
    } catch (err) {
      if (err?.name !== 'AbortError') say('Sharing did not work here. Use Save instead.');
    }
  });

  // ---------- open / close ----------
  function toggle(on = !active) {
    if (on === active || (on && !info)) return;
    // learn mode (src/learn) owns the camera and the render mode: close it first
    if (on && document.querySelector('.learn-card:not([hidden])')) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    active = on;
    document.body.classList.toggle('photo', on);
    root.hidden = !on;
    btn.classList.toggle('active', on);
    if (on) {
      bus.emit('part:select', null);
      prevView = rig.inspecting || rig.current === 'photo' ? 'exterior' : rig.current;
      sheet.hidden = true;
      root.classList.remove('bare');
      rig.setPhoto(true);
      if (rig.current !== 'cabin') rig.lens = lensFov(o.lens);
      pipe = new PhotoPipeline(renderer, { samples: 4 });
      focusPoint = null;
      window.dispatchEvent(new Event('resize')); // main.js: drop the phone view offset, apply the lens
      syncAll();
      if (rig.current === 'cabin') shotName = 'cabin';
      else shoot(rig.current === 'exterior' ? 'hero' : null);
    } else {
      keys.clear();
      clearTimeout(stillTimer);
      pipe?.dispose();
      pipe = null;
      reticle.classList.remove('show');
      rig.setPhoto(false);
      window.dispatchEvent(new Event('resize'));
      setView(prevView);
    }
    layoutFrame();
    invalidate();
  }

  // ---------- shots ----------
  function shoot(id) {
    if (!id) return syncAll();
    shotName = id;
    const def = SHOTS.find((s) => s[0] === id);
    focusPoint = null;
    reticle.classList.remove('show');
    if (!def[2]) {
      rig.lens = null;
      setView('cabin');
      rig.setPhoto(true);
      window.dispatchEvent(new Event('resize'));
    } else {
      const s = def[2](carBox());
      o.lens = s.lens;
      rig.lens = lensFov(s.lens);
      window.dispatchEvent(new Event('resize'));
      const rootObj = car.anchors.root;
      const pos = clampRoom(rootObj.localToWorld(new THREE.Vector3(...s.pos)));
      const target = rootObj.localToWorld(new THREE.Vector3(...s.target));
      rig.flyTo(pos, target);
    }
    syncAll();
    save();
    invalidate();
  }

  /** The car's body in car space: centre x, half length / width, height, front-right wheel. */
  function carBox() {
    const rootObj = car.anchors.root;
    rootObj.updateMatrixWorld(true);
    const inv = rootObj.matrixWorld.clone().invert();
    const box = new THREE.Box3();
    const tmp = new THREE.Box3();
    const m = new THREE.Matrix4();
    car.anchors.body.traverse((obj) => {
      if (!obj.isMesh || !obj.geometry) return;
      for (let p = obj; p && p !== car.anchors.body; p = p.parent) if (!p.visible) return;
      if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
      tmp.copy(obj.geometry.boundingBox).applyMatrix4(m.multiplyMatrices(inv, obj.matrixWorld));
      box.union(tmp);
    });
    if (box.isEmpty()) box.set(new THREE.Vector3(-2.25, 0, -0.92), new THREE.Vector3(2.25, 1.3, 0.92));
    const w = car.anchors.corners?.FR?.group;
    const wp = w ? rootObj.worldToLocal(w.getWorldPosition(new THREE.Vector3())) : new THREE.Vector3(1.35, 0.34, 0.8);
    return {
      cx: (box.min.x + box.max.x) / 2,
      hl: Math.max(1.6, (box.max.x - box.min.x) / 2),
      hw: Math.max(0.7, (box.max.z - box.min.z) / 2),
      h: Math.max(0.9, box.max.y),
      wx: wp.x,
      wy: wp.y,
      wz: Math.max(wp.z, 0.6),
    };
  }

  // ---------- lens ----------
  /** Change the focal length; outside the cabin dolly so the subject keeps its size. */
  function setLens(mm) {
    const old = o.lens;
    o.lens = mm;
    if (rig.current !== 'cabin' && !rig.tween) {
      const t = rig.controls.target;
      const k = Math.tan(THREE.MathUtils.degToRad(lensFov(old) / 2)) / Math.tan(THREE.MathUtils.degToRad(lensFov(mm) / 2));
      const off = camera.position.clone().sub(t).multiplyScalar(k).clampLength(0.25, 9.3);
      camera.position.copy(clampRoom(t.clone().add(off)));
      rig.controls.update();
    }
    if (rig.current !== 'cabin') {
      rig.lens = lensFov(mm);
      window.dispatchEvent(new Event('resize'));
    }
    save();
    invalidate();
  }
  // rig.lens is the horizontal angle; o.lens is millimetres on a 36 mm frame
  const lensFov = (mm) => THREE.MathUtils.radToDeg(2 * Math.atan(18 / mm));
  /** Effective focal length of whatever camera is on screen (cabin uses the app's own FOV). */
  function currentMm() {
    const h = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
    return 18 / Math.tan(h / 2);
  }

  function setLook(id) {
    const l = LOOKS[id];
    o.look = id;
    for (const k of ['contrast', 'saturation', 'warmth', 'vignette', 'grain']) o[k] = l[k];
    syncAll();
    save();
    invalidate();
  }

  function set(k, v) {
    o[k] = v;
    if (k === 'aspect' || k === 'grid') layoutFrame();
    syncAll();
    save();
    invalidate();
  }

  // ---------- frame guide ----------
  /** The crop rectangle in CSS pixels (the whole screen for 'screen'). */
  function cropRect() {
    const W = window.innerWidth;
    const H = window.innerHeight;
    if (o.aspect === 'screen') return { x: 0, y: 0, w: W, h: H, W, H };
    // a crop sits in the space the controls leave free: below the top buttons, above
    // the dock (and the shutter, where it is stacked over the dock on narrow screens)
    const top = 62;
    const db = dock.getBoundingClientRect();
    const sb = shutter.getBoundingClientRect();
    const stacked = sb.bottom <= db.top + 1 && sb.left < db.right && sb.right > db.left;
    const bottom = Math.max(top + 120, (stacked ? sb.top - 26 : db.top) - 10);
    const aw = W - 24;
    const ah = bottom - top;
    const a = ASPECTS.find((x) => x[0] === o.aspect)?.[2] || W / H;
    let w = aw;
    let h = aw / a;
    if (h > ah) {
      h = ah;
      w = ah * a;
    }
    return { x: (W - w) / 2, y: top + (ah - h) / 2, w, h, W, H };
  }
  function layoutFrame() {
    const r = cropRect();
    Object.assign(frame.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    frame.classList.toggle('crop', o.aspect !== 'screen');
    grid.hidden = !o.grid;
    const [tw, th] = outputSize(r);
    spec.textContent = `${tw} × ${th} · ${o.format.toUpperCase()}`;
  }
  window.addEventListener('resize', () => active && layoutFrame());

  /** Pixel size of the photo for a crop rectangle, within what this GPU can render. */
  function outputSize(r) {
    const a = r.w / r.h;
    const want = SIZES.find((s) => s[0] === o.size)?.[2] || 0;
    const caps = renderer.capabilities;
    const gl = renderer.getContext();
    const vp = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
    let cap = Math.min(caps.maxTextureSize, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), vp[0], vp[1]);
    if (weak) cap = Math.min(cap, 3840);
    let long = want || Math.max(r.w, r.h) * Math.max(1, window.devicePixelRatio || 1);
    long = Math.min(long, cap);
    return a >= 1 ? [Math.round(long), Math.round(long / a)] : [Math.round(long * a), Math.round(long)];
  }

  // ---------- render (called by main.js instead of renderModes while active) ----------
  const size = new THREE.Vector2();
  function params(moving, hq) {
    const t = focusPoint ?? rig.controls.target;
    const dir = camera.getWorldDirection(new THREE.Vector3());
    const focus = Math.max(0.1, t.clone().sub(camera.position).dot(dir));
    const f = currentMm() / 1000;
    // thin lens circle of confusion on a 36 mm wide frame, in screen heights per dioptre;
    // ×2.5 so the falloff reads on a screen the way it does through a viewfinder
    const blurScale = (2.5 * (f * f)) / o.fstop / (0.036 / camera.aspect);
    const dof = o.dof && !(moving && weak);
    const look = { ...LOOKS[o.look], contrast: o.contrast, saturation: o.saturation, warmth: o.warmth, vignette: o.vignette, grain: o.grain };
    return {
      dof,
      focus,
      blurScale,
      maxBlur: 0.028,
      dofSamples: hq ? 112 : moving ? 24 : weak ? 40 : 64,
      glow: o.glow,
      look,
      seed: hq ? Math.random() * 100 : 0,
    };
  }

  function render(moving) {
    renderer.getDrawingBufferSize(size);
    pipe.setSize(size.x, size.y);
    withRoll(() => pipe.render(scene, camera, params(moving, false)));
    // one full-quality frame once the camera settles (depth of field is cut while moving)
    if (moving) {
      clearTimeout(stillTimer);
      stillTimer = setTimeout(invalidate, 160);
    }
  }

  function withRoll(fn) {
    const r = THREE.MathUtils.degToRad(o.roll);
    if (r) camera.rotateZ(r);
    try {
      fn();
    } finally {
      if (r) camera.rotateZ(-r);
    }
  }

  // ---------- capture ----------
  async function capture() {
    if (!active || busy) return;
    busy = true;
    root.classList.add('busy');
    say('Developing…', 0);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const r = cropRect();
    const [tw, th] = outputSize(r);
    const px = tw * th;
    const samples = px <= 2.6e6 ? 4 : px <= 9e6 ? (weak ? 2 : 4) : 0;
    renderer.getDrawingBufferSize(size);
    // glow is computed at preview size, so a 4K photo glows like the screen does
    const shot = new PhotoPipeline(renderer, { samples, bloomSize: new THREE.Vector2(Math.round((size.y * tw) / th), size.y) });
    const out = new THREE.WebGLRenderTarget(tw, th);
    const wasOffset = camera.view?.enabled ? { ...camera.view } : null;
    try {
      car.model.setMoving?.(false); // full-detail model
      if (o.aspect !== 'screen') camera.setViewOffset(r.W, r.H, r.x, r.y, r.w, r.h);
      shot.setSize(tw, th);
      withRoll(() => shot.render(scene, camera, { ...params(false, true), target: out }));
      const pixels = new Uint8Array(px * 4);
      renderer.readRenderTargetPixels(out, 0, 0, tw, th, pixels);
      const gl = renderer.getContext();
      if (gl.isContextLost()) throw new Error('lost');
      const canvas = document.createElement('canvas');
      canvas.width = tw;
      canvas.height = th;
      const ctx = canvas.getContext('2d');
      const data = new ImageData(tw, th);
      const row = tw * 4;
      for (let y = 0; y < th; y++) data.data.set(pixels.subarray((th - 1 - y) * row, (th - y) * row), y * row); // GL rows are bottom-up
      ctx.putImageData(data, 0, 0);
      if (o.badge && info) badge(ctx, tw, th, info.name);
      const type = o.format === 'png' ? 'image/png' : 'image/jpeg';
      const blob = await new Promise((res) => canvas.toBlob(res, type, 0.93));
      if (!blob) throw new Error('encode');
      canvas.width = canvas.height = 0;
      showResult(blob, tw, th);
    } catch (err) {
      console.error('[photo]', err);
      say(o.size === 'screen' ? 'Could not take the photo.' : 'This device could not render a photo that large. Try a smaller size.');
    } finally {
      if (wasOffset) camera.setViewOffset(wasOffset.fullWidth, wasOffset.fullHeight, wasOffset.offsetX, wasOffset.offsetY, wasOffset.width, wasOffset.height);
      else camera.clearViewOffset();
      shot.dispose();
      out.dispose();
      busy = false;
      root.classList.remove('busy');
      invalidate();
    }
  }

  function badge(ctx, w, h, name) {
    const s = Math.min(w, h) / 1080;
    const x = Math.round(Math.max(w, h) * 0.03);
    const y = h - x;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 12 * s;
    ctx.fillStyle = 'rgba(255,255,255,0.94)';
    ctx.font = `600 ${Math.round(30 * s)}px Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    ctx.textBaseline = 'alphabetic';
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${(3 * s).toFixed(1)}px`;
    ctx.fillText(name.toUpperCase(), x, y);
    ctx.fillStyle = '#4fc3ff';
    ctx.fillRect(x, y - 52 * s, 34 * s, 3 * s);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = `500 ${Math.round(15 * s)}px Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${(4 * s).toFixed(1)}px`;
    ctx.fillText('CHASSIS LAB', x + 46 * s, y - 46 * s);
    ctx.restore();
  }

  function showResult(blob, w, h) {
    if (lastPhoto) URL.revokeObjectURL(lastPhoto.url);
    const ext = o.format === 'png' ? 'png' : 'jpg';
    const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
    const name = `${info?.id ?? 'car'}-${stamp}.${ext}`;
    const file = new File([blob], name, { type: blob.type });
    const url = URL.createObjectURL(blob);
    lastPhoto = { url, file };
    img.src = url;
    saveBtn.href = url;
    saveBtn.download = name;
    meta.textContent = `${w} × ${h} · ${ext.toUpperCase()} · ${(blob.size / 1048576).toFixed(1)} MB`;
    let canShare = false;
    try {
      canShare = !!navigator.canShare?.({ files: [file] });
    } catch {}
    shareBtn.hidden = !canShare;
    flash.classList.remove('go');
    void flash.offsetWidth;
    flash.classList.add('go');
    toast.classList.remove('show');
    sheet.hidden = false;
  }

  // ---------- tap to focus ----------
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let down = null;
  renderer.domElement.addEventListener('pointerdown', (e) => (down = active ? [e.clientX, e.clientY] : null));
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!active || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    down = null;
    const rect = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(scene.children, true).find((h) => shown(h.object) && h.object.material?.visible !== false && !h.object.isLine);
    if (!hit) return;
    focusPoint = hit.point.clone();
    Object.assign(reticle.style, { left: `${e.clientX}px`, top: `${e.clientY}px` });
    reticle.classList.remove('show');
    void reticle.offsetWidth;
    reticle.classList.add('show');
    if (!o.dof) {
      set('dof', true);
      say('Depth of field on. Set the aperture under Lens.');
    }
    invalidate();
  });

  // ---------- keys ----------
  const FLY = { w: [0, 0, 1], s: [0, 0, -1], a: [-1, 0, 0], d: [1, 0, 0], e: [0, 1, 0], q: [0, -1, 0], arrowup: [0, 0, 1], arrowdown: [0, 0, -1], arrowleft: [-1, 0, 0], arrowright: [1, 0, 0] };
  window.addEventListener(
    'keydown',
    (e) => {
      const tgt = e.target;
      if ((tgt instanceof HTMLInputElement && tgt.type !== 'range') || tgt instanceof HTMLTextAreaElement || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (!active) {
        if (k === 'o' && info && !(tgt instanceof HTMLInputElement)) toggle(true);
        return;
      }
      let handled = true;
      if (k === 'escape') {
        if (!sheet.hidden) sheet.hidden = true;
        else toggle(false);
      } else if (k === 'o') toggle(false);
      else if (k === 'u') root.classList.toggle('bare');
      else if ((k === ' ' || k === 'enter') && !(tgt instanceof HTMLButtonElement || tgt instanceof HTMLAnchorElement)) {
        if (!e.repeat) capture();
      } else if (FLY[k] && rig.current !== 'cabin' && !(tgt instanceof HTMLInputElement)) {
        keys.add(k);
        invalidate();
      } else handled = k.length === 1 && k !== 'h' && k !== 'm'; // the horn and music still work
      if (handled) {
        e.preventDefault();
        e.stopImmediatePropagation(); // keep D (doors), W (rev), E (explode) … out of the scene
      }
    },
    { capture: true },
  );
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());

  /** Fly with the keyboard and keep the camera inside the garage. @returns moved */
  function update(dt) {
    if (!active) return false;
    let moved = false;
    if (keys.size && !rig.tween) {
      const fwd = camera.getWorldDirection(new THREE.Vector3());
      const right = fwd.clone().cross(camera.up).normalize();
      const v = new THREE.Vector3();
      for (const k of keys) {
        const [x, y, z] = FLY[k];
        v.addScaledVector(right, x).addScaledVector(fwd, z);
        v.y += y;
      }
      if (v.lengthSq()) {
        v.normalize().multiplyScalar(1.6 * dt);
        const before = camera.position.clone();
        camera.position.copy(clampRoom(camera.position.clone().add(v)));
        rig.controls.target.add(camera.position.clone().sub(before));
        moved = true;
      }
    }
    if (rig.current !== 'cabin' && !rig.tween) {
      const c = clampRoom(camera.position.clone());
      if (!c.equals(camera.position)) {
        camera.position.copy(c);
        moved = true;
      }
    }
    return moved;
  }

  function clampRoom(p) {
    p.x = THREE.MathUtils.clamp(p.x, -ROOM.x + 0.4, ROOM.x - 0.4);
    p.z = THREE.MathUtils.clamp(p.z, -ROOM.z + 0.4, ROOM.z - 0.4);
    p.y = THREE.MathUtils.clamp(p.y, 0.06, ROOM.h - 0.3);
    return p;
  }

  // ---------- misc ----------
  function syncAll() {
    for (const s of syncers) s.sync();
    layoutFrame();
  }
  let toastTimer = 0;
  function say(text, ms = 2600) {
    toast.textContent = text;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    if (ms) toastTimer = setTimeout(() => toast.classList.remove('show'), ms);
  }
  function load() {
    try {
      return JSON.parse(localStorage.getItem(KEY)) ?? {};
    } catch {
      return {};
    }
  }
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(o));
    } catch {}
  }

  bus.on('car:loaded', (i) => {
    info = i;
    btn.hidden = false;
  });

  return {
    get active() {
      return active;
    },
    /** exposure multiplier for main.js (EV) */
    get exposure() {
      return active ? 2 ** o.ev : 1;
    },
    toggle,
    shoot,
    capture,
    render,
    update,
    settings: o,
  };
}

// ---------------------------------------------------------------------------

function shown(o) {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
}
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function label(text) {
  return el('span', 'photo-label', text);
}
function iconBtn(cls, icon, title) {
  const b = el('button', `photo-icon ${cls}`);
  b.type = 'button';
  b.innerHTML = icon;
  b.title = title;
  b.setAttribute('aria-label', title);
  return b;
}
function chips(parent, items, get, pick) {
  const wrap = parent.classList?.contains('photo-chips') ? parent : el('div', 'photo-chips');
  if (wrap !== parent) parent.append(wrap);
  const buttons = items.map(([id, text]) => {
    const b = el('button', 'photo-chip', text);
    b.type = 'button';
    b.dataset.id = id;
    b.addEventListener('click', () => pick(id));
    wrap.append(b);
    return b;
  });
  const sync = () => {
    const v = get();
    for (const b of buttons) b.classList.toggle('active', b.dataset.id === String(v));
  };
  sync();
  return { el: wrap, sync };
}
function slider(parent, text, min, max, step, get, setv, fmt, live = true) {
  const row = el('label', 'photo-slider');
  const name = el('span', 'photo-slider-name', text);
  const input = el('input');
  Object.assign(input, { type: 'range', min, max, step });
  const val = el('span', 'photo-slider-val');
  row.append(name, input, val);
  parent.append(row);
  input.addEventListener(live ? 'input' : 'change', () => {
    const v = Number(input.value);
    val.textContent = fmt(v);
    setv(v);
  });
  const sync = () => {
    const v = get();
    input.value = v;
    val.textContent = fmt(v);
  };
  sync();
  return { el: row, sync };
}
function toggleEl(text, get, setv) {
  const row = el('label', 'switch photo-switch');
  const input = el('input');
  input.type = 'checkbox';
  row.append(input, el('span', 'knob'), el('span', 'text', text));
  input.addEventListener('change', () => setv(input.checked));
  const sync = () => (input.checked = !!get());
  sync();
  return { el: row, sync };
}
const pct0 = (v) => `${Math.round(v * 100)}%`;
const pct1 = (v) => `${Math.round(v * 100)}%`;
const signed = (v) => (Math.abs(v) < 0.005 ? '0' : `${v > 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)}`);

const svg = (d, s = 18) =>
  `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  camera: svg('<path d="M4 8h3l2-2.5h6L17 8h3v11H4z"/><circle cx="12" cy="13.5" r="3.6"/>', 16),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>', 20),
  eye: svg('<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', 20),
};
