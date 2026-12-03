import './mobile.css';
import { storeDetail } from '../core/device.js';

/**
 * Phone and tablet layer (core/device.js decides when it is on).
 *
 *  - Drive dock: on-screen buttons for what the keyboard does on desktop:
 *    engine (R), lights (F), doors (D), horn (H, hold), brake (S, hold), throttle
 *    (W, hold). Hold buttons use pointer capture, so sliding a finger off a pedal
 *    does not leave it stuck down.
 *  - The control panel becomes a bottom sheet opened from the top bar; the camera
 *    views become a horizontal strip.
 *  - Loading progress, a touch hint, fullscreen (where the browser allows it), and
 *    recovery when the browser drops the WebGL context (out of GPU memory).
 *  - Quality tab: "Car detail" (Auto / Phone / Full), remembered per browser.
 *
 * Everything is DOM; nothing here costs a WebGL frame.
 */
export function createMobileUI(app, { audio, setView, carModel }) {
  const { state, bus, ui, device, renderer, invalidate } = app;
  const body = document.body;
  body.classList.toggle('touch', device.touch);
  body.classList.toggle('phone', device.phone);
  body.classList.toggle('tablet', device.tablet);

  // ---------- car detail choice (every device) ----------
  ui.section('Quality', 'Car detail').segmented('carDetail', [
    ['auto', 'Auto'],
    ['mobile', 'Phone'],
    ['full', 'Full'],
  ]);
  const detailNote = ui.section('Quality').note('');
  const noteEl = detailNote.el.lastElementChild;
  state.set('carDetail', device.detailAuto ? 'auto' : device.detail);
  state.on('carDetail', (v) => {
    const now = v === 'auto' ? null : v;
    if (now === (device.detailAuto ? null : device.detail)) return;
    storeDetail(v);
    const url = new URL(location.href);
    url.searchParams.delete('detail');
    location.assign(url); // a fresh page frees the previous model's GPU memory
  });
  bus.on('car:loaded', (info) => {
    const mob = device.detail === 'mobile' && info.mobile;
    const tris = mob ? info.mobile.triangles : info.baked?.triangles;
    noteEl.textContent = `Showing the ${device.detail === 'mobile' ? 'phone' : 'full-detail'} model${
      tris ? ` (${(tris / 1e6).toFixed(2)} M triangles)` : ''
    }. Phone detail uses ~4x less graphics memory and loads much faster.`;
  });

  // ---------- loading progress ----------
  const loader = document.querySelector('.loader');
  const bar = document.createElement('div');
  bar.className = 'loader-bar';
  bar.innerHTML = '<i></i>';
  loader.append(bar);
  const label = loader.querySelector('span');
  bus.on('car:progress', ({ step, steps, loaded, total }) => {
    if (step > 0 || loader.classList.contains('done')) return; // later LODs swap in silently
    const f = total ? Math.min(1, loaded / total) : 0;
    bar.firstChild.style.transform = `scaleX(${f})`;
    label.textContent = total ? `Loading car… ${Math.round(f * 100)}%  ·  ${(total / 1e6).toFixed(1)} MB` : 'Loading car…';
  });

  // ---------- WebGL context loss (mobile browsers drop it under memory pressure) ----------
  renderer.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    const box = document.createElement('div');
    box.className = 'ctx-lost';
    const lighter = device.detail !== 'mobile';
    box.innerHTML = `<p>The browser ran out of graphics memory.</p><button class="btn">${
      lighter ? 'Reload with the phone model' : 'Reload'
    }</button>`;
    box.querySelector('button').addEventListener('click', () => {
      if (lighter) storeDetail('mobile');
      location.reload();
    });
    body.append(box);
  });

  // ---------- fullscreen ----------
  const topbar = document.querySelector('.topbar');
  const root = document.documentElement;
  if (device.touch && (root.requestFullscreen || root.webkitRequestFullscreen)) {
    const fs = iconButton('fs-btn', ICONS.fullscreen, 'Fullscreen');
    fs.addEventListener('click', () => {
      if (document.fullscreenElement || document.webkitFullscreenElement) {
        (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      } else {
        (root.requestFullscreen || root.webkitRequestFullscreen).call(root, { navigationUI: 'hide' })?.catch?.(() => {});
      }
    });
    topbar.append(fs);
  }

  if (!device.touch) return { update() {} };

  // ---------- panel as a bottom sheet ----------
  const panel = document.querySelector('.panel');
  panel.classList.add('sheet', 'collapsed');
  const menu = iconButton('menu-btn', ICONS.sliders, 'Settings');
  menu.addEventListener('click', () => {
    panel.classList.toggle('collapsed');
    menu.classList.toggle('active', !panel.classList.contains('collapsed'));
  });
  topbar.append(menu);
  const grab = document.createElement('button');
  grab.className = 'sheet-grab';
  grab.setAttribute('aria-label', 'Close settings');
  grab.addEventListener('click', () => {
    panel.classList.add('collapsed');
    menu.classList.remove('active');
  });
  panel.prepend(grab);
  // a clear close button at the end of the tab row (the grab handle alone is easy to miss)
  const closeSheet = document.createElement('button');
  closeSheet.className = 'sheet-close';
  closeSheet.setAttribute('aria-label', 'Close settings');
  closeSheet.innerHTML = '×';
  closeSheet.addEventListener('click', () => panel.classList.add('collapsed'));
  panel.querySelector('.panel-tabs').append(closeSheet);
  // the panel folds when its open tab is tapped again: keep the button in sync
  new MutationObserver(() => menu.classList.toggle('active', !panel.classList.contains('collapsed'))).observe(panel, {
    attributes: true,
    attributeFilter: ['class'],
  });

  // ---------- one menu at a time ----------
  // On a phone every menu is a sheet over the car: opening one closes the others, so
  // they never stack up and cover the whole screen. Each keeps its own close button.
  const menus = [
    { el: panel, open: () => !panel.classList.contains('collapsed'), close: () => panel.classList.add('collapsed') },
    { sel: '.car-card', open: (el) => !el.hidden, close: (el) => el.querySelector('.car-close, .info-close, button[aria-label^="Close"]')?.click() ?? (el.hidden = true) },
    { sel: '.credits-card', open: (el) => !el.hidden, close: (el) => (el.hidden = true) },
    { sel: '.info-card', open: (el) => !el.hidden, close: () => bus.emit('part:select', null) },
  ];
  const elOf = (m) => m.el ?? document.querySelector(m.sel);
  let wasOpen = new Set();
  const exclusive = () => {
    const nowOpen = new Set(menus.filter((m) => elOf(m) && m.open(elOf(m))));
    const fresh = [...nowOpen].find((m) => !wasOpen.has(m));
    if (fresh) for (const m of nowOpen) if (m !== fresh) m.close(elOf(m));
    wasOpen = new Set(menus.filter((m) => elOf(m) && m.open(elOf(m))));
  };
  const watch = new MutationObserver(exclusive);
  const observeAll = () => {
    for (const m of menus) {
      const el = elOf(m);
      if (el && !el.dataset.watched) {
        el.dataset.watched = '1';
        watch.observe(el, { attributes: true, attributeFilter: ['class', 'hidden'] });
      }
    }
  };
  observeAll();
  setTimeout(observeAll); // cards created after this module runs (main.js order)
  bus.on('car:loaded', observeAll);
  // tapping the scene closes the sheet on phones (it covers half the screen there)
  renderer.domElement.addEventListener('pointerdown', () => {
    if (device.phone && !panel.classList.contains('collapsed')) panel.classList.add('collapsed');
  });

  // phones: the top bar has room for the car picker and the settings button only
  if (device.phone) {
    // the Credits button is added after this module runs (main.js), move it next tick
    setTimeout(() => {
      const credits = topbar.querySelector('.credits-btn');
      if (credits) ui.section('Quality', 'About').el.append(credits);
    });
  }

  // ---------- drive dock ----------
  const dock = document.createElement('nav');
  dock.className = 'dock';
  dock.setAttribute('aria-label', 'Drive controls');
  body.append(dock);
  const c = audio.controls;

  const engine = dockButton('engine', ICONS.power, 'Engine');
  engine.addEventListener('click', () => state.toggle('engineRunning'));
  state.on('engineRunning', (v) => engine.classList.toggle('on', !!v), true);

  const lights = dockButton('lights', ICONS.lights, 'Lights');
  lights.addEventListener('click', () => state.toggle('headlights'));
  state.on('headlights', (v) => lights.classList.toggle('on', !!v), true);

  const doors = dockButton('doors', ICONS.door, 'Doors');
  doors.addEventListener('click', () => {
    const open = state.get('doorL') > 0.5 ? 0 : 1;
    for (const k of ['doorL', 'doorR']) if (carModel.openable?.has?.(k) ?? true) state.set(k, open);
  });
  const syncDoors = () => doors.classList.toggle('on', state.get('doorL') > 0.5 || state.get('doorR') > 0.5);
  state.on('doorL', syncDoors);
  state.on('doorR', syncDoors);
  bus.on('car:loaded', () => {
    doors.hidden = !(carModel.openable?.has('doorL') || carModel.openable?.has('doorR'));
  });

  const horn = dockButton('horn', ICONS.horn, 'Horn');
  hold(horn, c.horn);

  const spacer = document.createElement('span');
  spacer.className = 'dock-gap';
  dock.append(spacer);

  const brake = dockButton('brake pedal', ICONS.brake, 'Brake');
  hold(brake, c.brake);
  const gas = dockButton('gas pedal', ICONS.gas, 'Gas');
  hold(gas, (on) => {
    // a first press on Gas with the engine off starts it, like a push-button start
    if (on && !state.get('engineRunning')) state.set('engineRunning', true);
    c.throttle(on);
  });

  function dockButton(cls, icon, text) {
    const b = document.createElement('button');
    b.className = `dock-btn ${cls}`;
    b.innerHTML = `${icon}<span>${text}</span>`;
    b.setAttribute('aria-label', text);
    dock.append(b);
    return b;
  }

  /** Press-and-hold button: fires fn(true) on press, fn(false) on release/cancel. */
  function hold(btn, fn) {
    let id = null;
    const up = () => {
      if (id === null) return;
      id = null;
      btn.classList.remove('down');
      fn(false);
    };
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      c.unlock();
      id = e.pointerId;
      btn.setPointerCapture?.(e.pointerId);
      btn.classList.add('down');
      navigator.vibrate?.(8);
      fn(true);
    });
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('lostpointercapture', up);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  window.addEventListener('blur', () => {
    c.throttle(false);
    c.brake(false);
    c.horn(false);
  });

  // iOS unlocks Web Audio on touchend / click rather than pointerdown
  for (const t of ['touchend', 'click']) window.addEventListener(t, c.unlock, { capture: true, passive: true });

  // ---------- touch hint, once ----------
  const hint = document.querySelector('.hint');
  hint.textContent = 'Drag to orbit · Pinch to zoom · Tap a door or lid to open it · Hold a part for info · Swipe from the left edge for cars';
  bus.on('car:loaded', () => setTimeout(() => hint.classList.add('gone'), 5000));

  // ---------- double-tap the scene: back to the framed view ----------
  let lastTap = 0;
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (e.pointerType !== 'touch') return;
    const now = performance.now();
    if (now - lastTap < 300) setView(document.querySelector('.views button.active')?.dataset.view ?? 'exterior');
    lastTap = now;
  });

  invalidate();
  return { update() {} };
}

function iconButton(cls, icon, label) {
  const b = document.createElement('button');
  b.className = `btn icon-btn ${cls}`;
  b.innerHTML = icon;
  b.setAttribute('aria-label', label);
  b.title = label;
  return b;
}

// 24px stroke icons
const svg = (d) =>
  `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONS = {
  power: svg('<path d="M12 3v8"/><path d="M6.3 6.8a8 8 0 1 0 11.4 0"/>'),
  lights: svg('<path d="M10 6c-3.5 0-6 2.7-6 6s2.5 6 6 6c1.2 0 2-.9 2-2V8c0-1.1-.8-2-2-2z"/><path d="M15 8h6M15 12h6M15 16h6"/>'),
  door: svg('<path d="M4 20V9l7-5h9v16z"/><path d="M4 12h16"/><path d="M15 15h2"/>'),
  horn: svg('<path d="M4 10v4h3l6 4V6L7 10z"/><path d="M16.5 9a4 4 0 0 1 0 6"/><path d="M19 6.5a7.5 7.5 0 0 1 0 11"/>'),
  brake: svg('<rect x="5" y="6" width="14" height="12" rx="2"/><path d="M8 10h8M8 14h8"/>'),
  gas: svg('<rect x="8" y="3" width="8" height="18" rx="2"/><path d="M10 7h4M10 11h4M10 15h4"/>'),
  sliders: svg('<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>'),
  fullscreen: svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
};
