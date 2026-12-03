import * as THREE from 'three';
import { PARTS } from '../data/parts.js';
import { PART_DETAILS } from '../data/partDetails.js';
import './partInspector.css';

/**
 * PART INSPECTOR: what happens when a part is clicked or tapped.
 *
 * Two levels:
 *  - Card: the part's educational card (name, what it does, how it works, materials,
 *    specs, a fact), with a "View on its own" button. Used in the plain realistic view,
 *    where a tap on the car would otherwise jump straight out of the scene.
 *  - Solo view ("inspect"): the part alone on a dark studio backdrop. Everything else
 *    (rest of the car, garage, floor) is hidden, the camera orbits the part with full
 *    360° rotation (all the way round and from below), slowly spins on its own until
 *    the user grabs it, and pinch / scroll zooms in close. Prev / next walk through
 *    every part without leaving the solo view. Opened directly when the car is
 *    exploded or in x-ray / clay / blueprint, where the user is already "taking it apart".
 *
 * Isolation only touches `visible` on the nodes along the path from the part up to the
 * scene (the part's ancestors are forced visible, their other children hidden), and is
 * re-applied every frame (`apply()`), so modules that toggle visibility themselves
 * (render modes, the mechanical layer, LOD swaps inside the part) cannot break it.
 * Cost while solo: one part is drawn and the floor mirror pass is skipped, so it is
 * cheaper than the normal view on the Raspberry Pi.
 *
 * Text: PARTS (data/parts.js) + optional PART_DETAILS (data/partDetails.js).
 */
const STUDIO_BG = new THREE.Color('#141821');

export function createPartInspector({ scene, state, bus, parts, rig, car, env, invalidate, device }) {
  const root = document.querySelector('.info-card');
  root.classList.add('inspector');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Part inspector');
  root.innerHTML = `
    <header class="insp-head">
      <span class="info-system"></span>
      <button class="info-close" type="button" aria-label="Close">×</button>
      <h2 class="info-title"></h2>
    </header>
    <div class="insp-body">
      <p class="info-desc"></p>
      <section class="insp-sec" data-k="how"><h3>How it works</h3><p></p></section>
      <section class="insp-sec" data-k="materials"><h3>Materials</h3><p></p></section>
      <dl class="info-specs"></dl>
      <section class="insp-sec insp-fact" data-k="fact"><h3>Did you know?</h3><p></p></section>
    </div>
    <footer class="insp-bar">
      <button type="button" class="btn insp-prev" aria-label="Previous part">‹</button>
      <button type="button" class="btn insp-solo"></button>
      <button type="button" class="btn insp-spin" aria-pressed="true" title="Auto-rotate">⟳</button>
      <span class="insp-count"></span>
      <button type="button" class="btn insp-next" aria-label="Next part">›</button>
    </footer>`;
  const $ = (s) => root.querySelector(s);
  const el = {
    system: $('.info-system'),
    title: $('.info-title'),
    desc: $('.info-desc'),
    specs: $('.info-specs'),
    body: $('.insp-body'),
    solo: $('.insp-solo'),
    spin: $('.insp-spin'),
    count: $('.insp-count'),
  };

  let current = null; // { id, object }
  let solo = false;
  let spinning = true;
  /** objects whose visibility we changed → original value */
  const saved = new Map();
  let savedBg = null;

  // ---------------- card ----------------
  function ids() {
    const seen = [];
    for (const o of parts.items) {
      const id = o.userData.partId;
      if (PARTS[id] && !seen.includes(id)) seen.push(id);
    }
    const order = Object.keys(PARTS);
    return seen.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  }

  function fill(id) {
    const info = PARTS[id];
    const more = PART_DETAILS[id] ?? {};
    el.system.textContent = info.system;
    el.title.textContent = info.name;
    el.desc.textContent = info.description;
    for (const sec of root.querySelectorAll('.insp-sec')) {
      const text = more[sec.dataset.k];
      sec.hidden = !text;
      if (text) sec.querySelector('p').textContent = text;
    }
    el.specs.replaceChildren(
      ...(info.specs ?? []).map(([k, v]) => {
        const row = document.createElement('div');
        const dt = document.createElement('dt');
        const dd = document.createElement('dd');
        dt.textContent = k;
        dd.textContent = v;
        row.append(dt, dd);
        return row;
      }),
    );
    const list = ids();
    el.count.textContent = `${list.indexOf(id) + 1} / ${list.length}`;
    el.body.scrollTop = 0;
  }

  function syncButtons() {
    el.solo.textContent = solo ? 'Back to car' : 'View on its own · 360°';
    el.spin.hidden = !solo;
    el.spin.setAttribute('aria-pressed', String(spinning));
    el.spin.classList.toggle('on', spinning);
    root.classList.toggle('solo', solo);
  }

  // ---------------- solo view ----------------
  function hide(o) {
    if (!saved.has(o)) saved.set(o, o.visible);
    o.visible = false;
  }
  function show(o) {
    if (!saved.has(o)) saved.set(o, o.visible);
    o.visible = true;
  }

  /** Body shell keeps its doors and lids: they are separate parts but belong to it. */
  function keepSibling(sib) {
    if (sib.isLight || sib.isCamera) return true;
    if (current.id !== 'body-shell') return false;
    return PARTS[sib.userData?.partId]?.system === 'Body';
  }

  function apply() {
    if (!solo || !current) return;
    let node = current.object;
    while (node.parent) {
      for (const sib of node.parent.children) if (sib !== node && sib.visible && !keepSibling(sib)) hide(sib);
      if (node.parent !== scene && !node.parent.visible) show(node.parent);
      node = node.parent;
    }
    if (!current.object.visible) show(current.object);
    if (scene.background !== STUDIO_BG) {
      savedBg = scene.background;
      scene.background = STUDIO_BG;
    }
  }

  function restore() {
    for (const [o, v] of saved) o.visible = v;
    saved.clear();
    if (scene.background === STUDIO_BG) scene.background = savedBg;
    // render modes own these two: re-derive instead of trusting a stale saved value
    const blueprint = state.get('renderMode') === 'blueprint';
    env.garage.visible = !blueprint;
    env.contactShadow.visible = !blueprint;
  }

  function frame() {
    const box = new THREE.Box3().setFromObject(current.object);
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const portrait = window.innerHeight > window.innerWidth;
    rig.focus(sphere.center, sphere.radius, { autoRotate: spinning, fit: portrait && device?.touch ? 1.15 : 1 });
  }

  function enterSolo() {
    if (solo || !current) return;
    solo = true;
    document.body.classList.add('inspecting');
    document.querySelector('.panel.sheet:not(.collapsed)')?.classList.add('collapsed');
    apply();
    frame();
    syncButtons();
    bus.emit('inspect:change', { solo: true, id: current.id });
    invalidate();
  }

  function leaveSolo({ moveCamera = true } = {}) {
    if (!solo) return;
    solo = false;
    restore();
    document.body.classList.remove('inspecting');
    if (moveCamera) rig.release(car.anchors.root);
    syncButtons();
    bus.emit('inspect:change', { solo: false, id: current?.id ?? null });
    invalidate();
  }

  function select(sel, { soloView } = {}) {
    const info = sel && PARTS[sel.id];
    if (!info) {
      leaveSolo();
      current = null;
      root.hidden = true;
      return;
    }
    const wasSolo = solo;
    if (wasSolo) {
      // switching part inside the solo view: swap isolation without leaving it
      restore();
      current = sel;
      apply();
      frame();
    } else {
      current = sel;
    }
    fill(sel.id);
    root.hidden = false;
    const wantSolo = soloView ?? (wasSolo || state.get('explode') > 0.05 || state.get('renderMode') !== 'realistic');
    if (wantSolo) enterSolo();
    syncButtons();
    invalidate();
  }

  function step(dir) {
    if (!current) return;
    const list = ids();
    const i = list.indexOf(current.id);
    const id = list[(i + dir + list.length) % list.length];
    const object = parts.byId(id)[0];
    if (object) bus.emit('part:select', { id, object, solo });
  }

  bus.on('part:select', (sel) => select(sel, { soloView: sel?.solo }));
  // picking a camera preset while solo = back to the whole car
  bus.on('view:change', () => {
    if (solo) leaveSolo({ moveCamera: false });
  });

  $('.info-close').addEventListener('click', () => bus.emit('part:select', null));
  $('.insp-prev').addEventListener('click', () => step(-1));
  $('.insp-next').addEventListener('click', () => step(1));
  el.solo.addEventListener('click', () => (solo ? leaveSolo() : enterSolo()));
  el.spin.addEventListener('click', () => {
    spinning = !spinning;
    rig.setAutoRotate(spinning);
    syncButtons();
  });
  // grabbing the part stops the spin (the button turns it back on)
  rig.controls.addEventListener('start', () => {
    if (!solo || !spinning) return;
    spinning = false;
    rig.setAutoRotate(false);
    syncButtons();
  });
  window.addEventListener('keydown', (e) => {
    if (!current || e.target instanceof HTMLInputElement) return;
    if (e.key === 'ArrowRight' || e.key === ']') step(1);
    else if (e.key === 'ArrowLeft' || e.key === '[') step(-1);
    else if ((e.key === 'i' || e.key === 'I') && !solo) enterSolo();
  });
  syncButtons();

  return {
    /** call every frame before rendering */
    apply,
    get solo() {
      return solo;
    },
    get current() {
      return current;
    },
  };
}
