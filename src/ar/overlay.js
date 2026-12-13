import './overlay.css';

/**
 * The on-screen controls while the camera is live (WebXR "DOM overlay": Chrome draws this
 * element on top of the camera image, and touches on it are ordinary DOM events).
 *
 *   top      leave AR, a status line (what to do next), hide the controls (for a clean screenshot)
 *   surface  the whole screen behind the buttons: ar/session.js reads drags, pinches and taps from it
 *   bottom   paint colours, then a rail of buttons that drive the same state as the keyboard
 *            (doors, lights, engine, horn, ghost, explode) plus Move and Size
 *
 * Nothing here is created until AR is first opened.
 */

const SWATCHES = ['#b3121f', '#f4f4f2', '#0c0d0f', '#1f4fd8', '#e8b923', '#1d7a4e', '#9aa0a8', '#ff6a1a'];

const ICON = {
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  eye: '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  move: '<path d="M12 3v18M3 12h18"/><path d="M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
  size: '<path d="M4 20V4M4 20h16"/><path d="M4 9h3M4 14h3M9 20v-3M14 20v-3"/>',
  doors: '<path d="M4 18V9l6-4h7l3 4v9z"/><path d="M12 5v13M9 12h2"/>',
  lights: '<path d="M4 9c0-3 3-5 8-5v10c-5 0-8-2-8-5z"/><path d="M16 6h5M16 10h5M16 14h5"/>',
  engine: '<path d="M4 9h3l1-2h6l1 2h3v8H4z"/><path d="M2 12v3M22 12v3"/>',
  horn: '<path d="M4 10v4h3l6 4V6L7 10z"/><path d="M16.5 9a4 4 0 0 1 0 6"/><path d="M19 6.5a7.5 7.5 0 0 1 0 11"/>',
  ghost: '<path d="M5 20V10a7 7 0 0 1 14 0v10l-3-2-2 2-2-2-2 2-2-2z"/><circle cx="9.5" cy="11" r="1"/><circle cx="14.5" cy="11" r="1"/>',
  explode: '<path d="M12 3v5M12 16v5M3 12h5M16 12h5M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3"/>',
  paint: '<path d="M12 3c4 4.5 6 7.5 6 10.5a6 6 0 0 1-12 0C6 10.5 8 7.5 12 3z"/>',
};

export function createArOverlay(app, { car, audio, actions }) {
  const { state, bus } = app;
  const root = el('div', 'ar-ui');
  root.setAttribute('aria-label', 'AR controls');
  // the XR "select" that a tap on the overlay would also cause is not wanted: the surface handles taps itself
  root.addEventListener('beforexrselect', (e) => e.preventDefault());

  const surface = el('div', 'ar-surface');

  const top = el('div', 'ar-top');
  const exit = iconButton('ar-exit', ICON.close, 'Leave AR');
  exit.addEventListener('click', () => actions.exit());
  const status = el('div', 'ar-status');
  const hide = iconButton('ar-hide', ICON.eye, 'Hide controls');
  hide.addEventListener('click', () => root.classList.toggle('bare'));
  top.append(exit, status, hide);

  const bottom = el('div', 'ar-bottom');
  const tray = el('div', 'ar-tray');
  tray.hidden = true;
  const rail = el('div', 'ar-rail');
  bottom.append(tray, rail);

  const buttons = {};
  function add(key, icon, label, onTap) {
    const b = railButton(icon, label);
    b.dataset.key = key;
    b.addEventListener('click', onTap);
    buttons[key] = b;
    rail.append(b);
    return b;
  }

  add('move', ICON.move, 'Move', () => actions.move());
  const sizeBtn = add('size', ICON.size, '1:1', () => actions.cycleScale());
  const sizeLabel = sizeBtn.querySelector('span');
  add('doors', ICON.doors, 'Doors', () => {
    const open = state.get('doorL') > 0.5 || state.get('doorR') > 0.5 ? 0 : 1;
    state.set('doorL', open);
    state.set('doorR', open);
  });
  add('lights', ICON.lights, 'Lights', () => state.toggle('headlights'));
  add('engine', ICON.engine, 'Engine', () => {
    audio.controls.unlock();
    state.toggle('engineRunning');
  });
  const horn = add('horn', ICON.horn, 'Horn', () => {});
  hold(horn, audio.controls.horn);
  add('ghost', ICON.ghost, 'Ghost', () => state.set('renderMode', state.get('renderMode') === 'xray' ? 'realistic' : 'xray'));
  add('explode', ICON.explode, 'Explode', () => state.set('explode', state.get('explode') > 0.5 ? 0 : 1));
  add('paint', ICON.paint, 'Paint', () => {
    tray.hidden = !tray.hidden;
    buttons.paint.classList.toggle('on', !tray.hidden);
  });

  // paint colours: the car's own colour first, so it is easy to come back to
  let ownColor = null;
  const swatches = [];
  function buildSwatches() {
    tray.replaceChildren();
    swatches.length = 0;
    const colors = [...new Set([ownColor, ...SWATCHES].filter(Boolean).map((c) => c.toLowerCase()))].slice(0, 9);
    for (const c of colors) {
      const s = el('button', 'ar-swatch');
      s.type = 'button';
      s.style.background = c;
      s.dataset.color = c;
      s.setAttribute('aria-label', `Paint ${c}`);
      s.addEventListener('click', () => state.set('paintColor', c));
      tray.append(s);
      swatches.push(s);
    }
    syncSwatches();
  }
  const syncSwatches = () => {
    const now = String(state.get('paintColor')).toLowerCase();
    for (const s of swatches) s.classList.toggle('on', s.dataset.color === now);
  };

  root.append(surface, top, bottom);
  document.body.append(root);

  // ---- keep the buttons in step with the state ----
  const on = (key, fn) => state.on(key, fn);
  const sync = () => {
    const open = state.get('doorL') > 0.5 || state.get('doorR') > 0.5;
    buttons.doors.classList.toggle('on', open);
    buttons.doors.hidden = !(car.model.openable?.has('doorL') || car.model.openable?.has('doorR'));
    buttons.lights.classList.toggle('on', !!state.get('headlights'));
    buttons.engine.classList.toggle('on', !!state.get('engineRunning'));
    buttons.ghost.classList.toggle('on', state.get('renderMode') === 'xray');
    buttons.explode.classList.toggle('on', state.get('explode') > 0.5);
    syncSwatches();
  };
  for (const k of ['doorL', 'doorR', 'headlights', 'engineRunning', 'renderMode', 'explode', 'paintColor']) on(k, sync);
  bus.on('car:loaded', () => {
    ownColor = state.get('paintColor');
    buildSwatches();
    sync();
  });
  ownColor = state.get('paintColor');
  buildSwatches();
  sync();

  return {
    root,
    surface,
    status: (text) => {
      status.textContent = text ?? '';
      status.hidden = !text;
    },
    /** 'placing' (the car follows the aim point) or 'placed' */
    mode(m) {
      root.dataset.mode = m;
      buttons.move.hidden = m === 'placing';
    },
    scale(label) {
      sizeLabel.textContent = label;
    },
    show(on) {
      root.classList.toggle('open', on);
      if (!on) {
        root.classList.remove('bare');
        tray.hidden = true;
        buttons.paint.classList.remove('on');
      } else sync();
    },
  };
}

/** Press and hold (horn): pointer capture so sliding off the button does not leave it sounding. */
function hold(button, fn) {
  const up = () => {
    button.classList.remove('down');
    fn(false);
  };
  button.addEventListener('pointerdown', (e) => {
    button.setPointerCapture?.(e.pointerId);
    button.classList.add('down');
    fn(true);
  });
  button.addEventListener('pointerup', up);
  button.addEventListener('pointercancel', up);
  button.addEventListener('lostpointercapture', up);
}

function railButton(icon, label) {
  const b = el('button', 'ar-btn');
  b.type = 'button';
  b.innerHTML = `${svg(icon)}<span></span>`;
  b.querySelector('span').textContent = label;
  return b;
}

function iconButton(cls, icon, label) {
  const b = el('button', `ar-icon ${cls}`);
  b.type = 'button';
  b.setAttribute('aria-label', label);
  b.innerHTML = svg(icon);
  return b;
}

const svg = (path) =>
  `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;

function el(tag, cls) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  return e;
}
