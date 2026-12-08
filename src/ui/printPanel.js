import * as THREE from 'three';
import { collectPieces } from '../print/collect.js';
import './printPanel.css';

/**
 * "3D print" card: turns the car on screen into files for a 3D printer.
 *
 *   What    the whole car as one print, or every part as its own file (zip),
 *           with a checklist to pick single parts
 *   Pose    as shown / everything closed / everything open (doors, hood, trunk)
 *   Scale   1:8 … 1:64 (millimetres in the file)
 *   Mesh    printable solid (watertight remesh in a worker, print/solid.js) or the
 *           model's own triangles
 *   Format  STL or 3MF (3MF keeps a colour per part for multi-filament printers)
 *
 * All the heavy lifting runs in print/worker.js, so the page stays responsive on
 * the Pi and on phones. The top-bar button and the P key open the card.
 */

const SCALES = [8, 12, 18, 24, 32, 43, 64];
const DETAIL = { draft: 0.5, normal: 0.3, fine: 0.18 }; // voxel size, mm
const PANELS = ['doorL', 'doorR', 'hood', 'trunk'];
const KEY = 'chassis.print';
const DEFAULTS = { what: 'whole', pose: 'closed', scale: 24, solid: true, detail: 'normal', format: 'stl', glass: true, mechanical: false, axles: true, tiny: true };

export function createPrintPanel(topbar, app) {
  const { car, state, bus, device, invalidate } = app;
  const opts = { ...DEFAULTS, ...load() };
  let ready = false;
  let busy = null; // running worker
  let lastUrl = null;
  let partList = []; // [{ key, label, count }]
  let chosen = null; // Set of part keys, null = all

  // ---- top bar button ----
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn print-btn';
  btn.hidden = true;
  btn.setAttribute('aria-haspopup', 'dialog');
  btn.setAttribute('aria-label', '3D print this car');
  btn.innerHTML =
    '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 7h16v6H4z"/><path d="M8 13v6h8v-6"/><path d="M9 7V4h6v3"/><path d="M11 16h2"/></svg><span>3D print</span>';
  const about = topbar.querySelector('.about-btn');
  if (about) about.after(btn);
  else topbar.append(btn);

  // ---- card ----
  const card = el('article', 'print-card');
  card.hidden = true;
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', '3D print');
  document.body.append(card);

  const head = el('header', 'print-head');
  const title = el('h2', 'print-title', '3D print');
  const sub = el('p', 'print-sub', '');
  const close = el('button', 'info-close', '×');
  close.type = 'button';
  close.setAttribute('aria-label', 'Close');
  close.addEventListener('click', () => toggle(false));
  head.append(el('span', 'print-kicker', 'Make it real'), title, sub, close);

  const body = el('div', 'print-body');
  const foot = el('footer', 'print-foot');
  card.append(head, body, foot);

  const rows = {};
  rows.what = seg('What to print', 'what', [
    ['whole', 'Whole car'],
    ['parts', 'Every part'],
  ]);
  rows.pose = seg('Pose', 'pose', [
    ['closed', 'All closed'],
    ['open', 'All open'],
    ['shown', 'As shown'],
  ]);
  rows.scale = seg('Scale', 'scale', SCALES.map((s) => [s, `1:${s}`]));
  rows.size = el('p', 'print-size', '');
  rows.scale.append(rows.size);
  rows.solid = seg('Mesh', 'solid', [
    [true, 'Printable solid'],
    [false, 'Original surfaces'],
  ]);
  rows.detail = seg('Detail', 'detail', [
    ['draft', 'Draft'],
    ['normal', 'Normal'],
    ['fine', 'Fine'],
  ]);
  rows.format = seg('File', 'format', [
    ['stl', 'STL'],
    ['3mf', '3MF (colours)'],
  ]);
  const toggles = el('div', 'print-toggles');
  rows.glass = sw('glass', 'Windows (solid glass closes the cabin)');
  rows.mechanical = sw('mechanical', 'Engine, gearbox & chassis parts');
  rows.axles = sw('axles', 'Axles to hold the wheels on');
  rows.tiny = sw('tiny', 'Leave out specks under 0.6 mm');
  toggles.append(rows.glass, rows.mechanical, rows.axles, rows.tiny);

  const listWrap = el('section', 'print-parts');
  const listHead = el('div', 'print-parts-head');
  const listTitle = el('h3', '', 'Parts');
  const all = el('button', 'btn', 'All');
  const none = el('button', 'btn', 'None');
  all.type = none.type = 'button';
  all.addEventListener('click', () => {
    chosen = null;
    renderList();
  });
  none.addEventListener('click', () => {
    chosen = new Set();
    renderList();
  });
  listHead.append(listTitle, all, none);
  const list = el('div', 'print-list');
  listWrap.append(listHead, list);

  const tip = el('p', 'print-note', '');
  body.append(rows.what, rows.pose, rows.scale, rows.solid, rows.detail, rows.format, toggles, listWrap, tip);

  const go = el('button', 'btn print-go', 'Make print file');
  go.type = 'button';
  const cancel = el('button', 'btn print-cancel', 'Cancel');
  cancel.type = 'button';
  cancel.hidden = true;
  const bar = el('div', 'print-bar');
  const fill = el('i');
  bar.append(fill);
  bar.hidden = true;
  const status = el('p', 'print-status', '');
  status.setAttribute('aria-live', 'polite');
  const save = el('a', 'btn print-save', 'Save file');
  save.hidden = true;
  const btnRow = el('div', 'print-actions');
  btnRow.append(go, cancel, save);
  foot.append(bar, status, btnRow);
  go.addEventListener('click', run);
  cancel.addEventListener('click', stop);

  // ---------------------------------------------------------------------------
  function seg(label, key, choices) {
    const row = el('div', 'print-row');
    const lab = el('span', 'print-label', label);
    const s = el('div', 'seg');
    for (const [value, text] of choices) {
      const b = el('button', '', text);
      b.type = 'button';
      b.dataset.v = String(value);
      b.addEventListener('click', () => set(key, value));
      s.append(b);
    }
    row.append(lab, s);
    row._seg = s;
    return row;
  }

  function sw(key, text) {
    const row = el('label', 'switch print-switch');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.addEventListener('change', () => set(key, input.checked));
    row.append(input, el('span', 'knob'), el('span', 'text', text));
    row._input = input;
    return row;
  }

  function set(key, value) {
    if (busy) return;
    opts[key] = value;
    store(opts);
    if (key === 'pose') applyPose(value);
    if (['pose', 'mechanical', 'glass', 'what'].includes(key)) refreshParts();
    sync();
  }

  function sync() {
    for (const [key, row] of Object.entries(rows)) {
      if (row._seg) for (const b of row._seg.children) b.classList.toggle('active', b.dataset.v === String(opts[key]));
      if (row._input) row._input.checked = !!opts[key];
    }
    const parts = opts.what === 'parts';
    rows.detail.hidden = !opts.solid;
    rows.axles.hidden = parts;
    rows.tiny.hidden = opts.solid;
    listWrap.hidden = !parts;
    const d = carSize();
    rows.size.textContent = d ? `Car ≈ ${d.map((v) => Math.round((v * 1000) / opts.scale)).join(' × ')} mm (L × W × H)` : '';
    tip.textContent = opts.solid
      ? parts
        ? 'Each part becomes a closed, watertight solid on its own build plate. Doors, lids and wheels print separately and can be glued on.'
        : 'One closed, watertight solid: panels are thickened so they print, the cabin is filled behind the glass and the wheels are joined by axles. Print with supports under the body.'
      : 'The model’s own triangles, as they are: detailed but not watertight. Most slicers repair this on import; for a guaranteed print choose Printable solid.';
    go.textContent = parts ? `Make ${chosenCount()} part files (zip)` : `Make ${opts.format.toUpperCase()} file`;
    go.disabled = !ready || (parts && chosenCount() === 0);
  }

  function chosenCount() {
    return chosen ? partList.filter((p) => chosen.has(p.key)).length : partList.length;
  }

  function renderList() {
    list.replaceChildren();
    for (const p of partList) {
      const row = el('label', 'print-item');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = !chosen || chosen.has(p.key);
      box.addEventListener('change', () => {
        chosen ??= new Set(partList.map((q) => q.key));
        if (box.checked) chosen.add(p.key);
        else chosen.delete(p.key);
        sync();
      });
      row.append(box, el('span', 'print-item-name', p.label), el('span', 'print-item-n', tris(p.count)));
      list.append(row);
    }
    listTitle.textContent = `Parts (${partList.length})`;
    sync();
  }

  function refreshParts() {
    if (!ready || opts.what !== 'parts') return;
    const { pieces } = collectPieces(app, { ...collectOpts(), axles: false, dry: true });
    partList = pieces.map(({ key, label, count }) => ({ key, label, count }));
    if (chosen) chosen = new Set([...chosen].filter((k) => partList.some((p) => p.key === k)));
    renderList();
  }

  function collectOpts() {
    return {
      scale: opts.scale,
      glass: opts.glass,
      mechanical: opts.mechanical,
      axles: opts.what === 'whole' && opts.axles,
      minSize: !opts.solid && opts.tiny ? 0.6 : 0,
    };
  }

  let sizeCache = null;
  function carSize() {
    if (!ready) return null;
    if (!sizeCache) {
      const b = new THREE.Box3();
      const holder = car.anchors.body.getObjectByName('realCar');
      if (!holder) return null;
      // closed car, precise=false uses the meshes' bounding boxes (cheap)
      b.setFromObject(holder);
      for (const c of Object.values(car.anchors.corners)) b.expandByObject(c.group);
      const s = b.getSize(new THREE.Vector3());
      sizeCache = [s.x, s.z, s.y];
    }
    return sizeCache;
  }

  // ---- pose ----
  function applyPose(pose) {
    if (pose === 'shown') return;
    const open = pose === 'open' ? 1 : 0;
    state.set('explode', 0);
    for (const k of PANELS) if (car.model.openable?.has(k)) state.set(k, open);
    invalidate();
  }

  /** Runs the animations forward until the doors and lids have arrived. */
  function settle() {
    let t = performance.now() / 1000;
    for (let i = 0; i < 900; i++) {
      t += 1 / 30;
      if (!car.update(1 / 30, t) && i > 4) break;
    }
    car.anchors.root.updateMatrixWorld(true);
  }

  // ---- export ----
  async function run() {
    if (busy || !ready) return;
    const info = car.model.info;
    applyPose(opts.pose);
    settle();
    setBusy(true, 'Collecting the car’s surfaces');
    await frame(); // let the progress bar paint
    let result;
    try {
      const keys = opts.what === 'parts' && chosen ? new Set(chosen) : undefined;
      const { pieces } = collectPieces(app, { ...collectOpts(), keys });
      if (!pieces.length) throw new Error('Nothing to print with these settings.');
      const transfer = pieces.map((p) => p.tris.buffer);
      const worker = new Worker(new URL('../print/worker.js', import.meta.url), { type: 'module' });
      busy = worker;
      result = await new Promise((resolve, reject) => {
        worker.cancel = () => reject(new Error('cancelled'));
        worker.onmessage = ({ data }) => {
          if (data.type === 'progress') progress(data.f, data.text);
          else if (data.type === 'done') resolve(data);
          else if (data.type === 'error') reject(new Error(data.message));
        };
        worker.onerror = (e) => reject(new Error(e.message || 'The print worker failed.'));
        worker.postMessage(
          {
            pieces,
            opts: {
              format: opts.format,
              solid: opts.solid,
              voxel: DETAIL[opts.detail],
              maxVoxels: device?.lowMemory || device?.phone ? 16e6 : 64e6,
              whole: opts.what === 'whole',
              base: `${info.id}-1-${opts.scale}-${opts.pose}${opts.solid ? '' : '-raw'}`,
              title: `${info.name} 1:${opts.scale}`,
              scale: opts.scale,
              pose: { closed: 'everything closed', open: 'everything open', shown: 'as shown' }[opts.pose],
            },
          },
          transfer,
        );
      });
    } catch (err) {
      busy?.terminate?.();
      busy = null;
      if (err.message === 'cancelled') setBusy(false, 'Cancelled.');
      else {
        console.error('[print]', err);
        setBusy(false, `Could not make the file: ${err.message}`);
      }
      return;
    }
    busy.terminate();
    busy = null;
    if (lastUrl) URL.revokeObjectURL(lastUrl);
    lastUrl = URL.createObjectURL(result.blob);
    save.href = lastUrl;
    save.download = result.name;
    save.textContent = `Save ${result.name.endsWith('.zip') ? 'zip' : 'file'} (${mb(result.blob.size)})`;
    const s = result.stats;
    const bits = [`${tris(s.triangles)}`, s.files > 1 ? `${s.files} parts` : null, s.size ? `${s.size.map((v) => v.toFixed(0)).join(' × ')} mm` : null, s.voxel ? `${s.voxel.toFixed(2)} mm voxels, watertight` : 'original surfaces'];
    setBusy(false, `Ready: ${result.name} · ${bits.filter(Boolean).join(' · ')}`);
    save.hidden = false;
    save.click(); // download right away; the button stays for phones that block it
  }

  function stop() {
    busy?.cancel?.(); // run() catches it, stops the worker and resets the card
  }

  function setBusy(on, text) {
    card.classList.toggle('busy', on);
    go.hidden = on;
    cancel.hidden = !on;
    bar.hidden = !on;
    if (on) {
      save.hidden = true;
      fill.style.transform = 'scaleX(0)';
    }
    status.textContent = text ?? '';
    sync();
  }

  function progress(f, text) {
    fill.style.transform = `scaleX(${Math.max(0, Math.min(1, f))})`;
    if (text) status.textContent = text;
  }

  // ---- open / close ----
  function toggle(open = card.hidden) {
    card.hidden = !open;
    btn.classList.toggle('active', open);
    if (!open) return;
    document.querySelector('.car-card:not([hidden])')?.setAttribute('hidden', '');
    document.querySelector('.about-btn.active')?.classList.remove('active');
    document.querySelector('.credits-card:not([hidden])')?.setAttribute('hidden', '');
    if (device?.phone) document.querySelector('.panel.sheet:not(.collapsed)')?.classList.add('collapsed');
    if (opts.pose !== 'shown') applyPose(opts.pose);
    refreshParts();
    sync();
  }

  btn.addEventListener('click', () => toggle());
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    if (e.key === 'Escape' && !card.hidden && !busy) toggle(false);
    else if ((e.key === 'p' || e.key === 'P') && ready) toggle();
  });
  // a part card and this card would stack on a phone: the newest wins
  bus.on('part:select', (sel) => {
    if (sel && device?.touch && !card.hidden && !busy) toggle(false);
  });
  // the About button closes this card too
  topbar.querySelector('.about-btn')?.addEventListener('click', () => !busy && toggle(false));

  bus.on('car:loaded', (info) => {
    ready = true;
    sizeCache = null;
    btn.hidden = false;
    title.textContent = `3D print · ${info.name}`;
    sub.textContent = 'Turn this car into a file for your 3D printer: one piece, or every part on its own.';
    if (!card.hidden) refreshParts();
    sync();
  });
  sync();

  return { toggle, get options() {
    return { ...opts };
  } };
}

function store(opts) {
  try {
    localStorage.setItem(KEY, JSON.stringify(opts));
  } catch {
    /* private mode */
  }
}

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}');
  } catch {
    return {};
  }
}

function frame() {
  return new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
}

function tris(n) {
  return n >= 1e6 ? `${(n / 1e6).toFixed(1)}M tris` : n >= 1e3 ? `${Math.round(n / 1e3)}k tris` : `${n} tris`;
}

function mb(b) {
  return b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} kB`;
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
