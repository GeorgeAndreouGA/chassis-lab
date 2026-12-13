import * as THREE from 'three';
import './aero.css';
import { collectTriangles, voxelize } from './voxel.js';
import { computeAero } from './client.js';
import { createLines, RAMP, RAMP_MAX } from './lines.js';
import { createForces } from './forces.js';
import { createPressure, CP_RAMP } from './pressure.js';
import { aeroFor, aeroAt, KITS } from '../data/aero.js';
import { loadCarInfo } from '../data/carInfo.js';
import { numericSpecs } from '../data/specs.js';

/**
 * AERO VIEW (A, or the Aero button in the top bar): how the air flows around the car.
 *
 *  - Airflow: animated streamlines that follow the car's real shape (computed once per
 *    car, in a worker, in about a second: src/aero/flow.js), coloured by air speed. The
 *    air piles up on the nose, races over the roof and under the floor, bends around
 *    wings and mirrors, and leaves a slow, swirling wake behind.
 *  - Body pressure: the same solution painted on the car, like a CFD plot.
 *  - Forces: arrows for the downforce on the nose, the floor and diffuser, and the wing,
 *    and for drag, in kilograms and newtons at the speed on the slider.
 *
 * The shape comes from the model, the drag coefficient and downforce from
 * src/data/aero.js (one line per car). Everything is built when the view opens and
 * thrown away when it closes: a car with the view closed costs nothing.
 *
 * State: aero (open), aeroSpeed (km/h), aeroLines, aeroPressure, aeroForces.
 * Events: emits 'aero:change' { active } (main.js re-frames the camera for the sheet on phones).
 * Debug: window.chassis.aero.{open, ready, result}.
 */
const TOUCHED = ['renderMode', 'explode', 'doorL', 'doorR', 'hood', 'trunk', 'isolateSystem'];
const PERIOD = 1.0; // metres of free-stream travel between two dashes
const CLOSED_WAIT_MS = 1600; // doors, lids and the exploded view need about this long to settle

export function createAero(app, { rig, car, setView }) {
  const { scene, state, bus, device, gpu, invalidate } = app;
  const { anchors } = car;
  const weak = (() => {
    const q = new URLSearchParams(location.search).get('aerodetail');
    if (q === 'full') return false;
    if (q === 'light') return true;
    return !!(gpu?.isPi || gpu?.isSoftware || device?.phone || device?.lowMemory);
  })();
  const JOB = weak
    ? { h: 0.065, opts: { iterations: 45, coarseIterations: 100, density: 0.62 } }
    : { h: 0.05, opts: { iterations: 70, coarseIterations: 140, density: 1 } };

  let info = null; // manifest entry
  let desc = null; // cars/<id>.json
  let result = null; // flow result for this car
  let computing = null; // { cancel }
  let saved = null;
  let panelsAt = 0;
  let time = 0;
  let geo = null;
  let readyPromise = null;
  let lines = null;
  let area = 2;
  let staging = false; // we are the ones changing the render mode

  // ---------------------------------------------------------------- scene objects
  const fx = new THREE.Group();
  fx.name = 'aeroFx';
  fx.visible = false;
  scene.add(fx);
  const forces = createForces({ labelScale: device?.phone ? 1.35 : 1 });
  forces.group.visible = false;
  fx.add(forces.group);
  const pressure = createPressure({ anchors });

  // ---------------------------------------------------------------- DOM
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn aero-btn';
  btn.hidden = true;
  btn.title = 'Aerodynamics: airflow, pressure and downforce (A)';
  btn.setAttribute('aria-label', 'Aerodynamics');
  btn.innerHTML =
    '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h10a3 3 0 1 0-3-3"/><path d="M3 12h15a3 3 0 1 1-3 3"/><path d="M3 16h7a2.5 2.5 0 1 1-2.5 2.5"/></svg><span>Aero</span>';
  const topbar = document.querySelector('.topbar');
  const anchor = topbar.querySelector('.photo-btn') ?? topbar.querySelector('.learn-btn') ?? topbar.querySelector('.print-btn') ?? topbar.querySelector('.about-btn');
  if (anchor) anchor.after(btn);
  else topbar.append(btn);

  const card = el('article', 'aero-card');
  card.hidden = true;
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', 'Aerodynamics');
  const close = el('button', 'info-close', '×');
  close.setAttribute('aria-label', 'Close aerodynamics');
  const head = el('header', 'aero-head');
  const kicker = el('div', 'aero-kicker', 'Aerodynamics');
  const title = el('h2', 'aero-title', '');
  head.append(kicker, title, close);

  const status = el('div', 'aero-status');
  const statusText = el('p', 'aero-status-text', 'Working out the airflow…');
  const bar = el('div', 'aero-bar');
  const barFill = el('i');
  bar.append(barFill);
  const retry = el('button', 'btn aero-retry', 'Try again');
  retry.hidden = true;
  status.append(statusText, bar, retry);

  const main = el('div', 'aero-main');
  main.hidden = true;

  // speed
  const speedRow = el('label', 'aero-speed');
  const speedLabel = el('span', '', 'Speed');
  const speed = el('input');
  Object.assign(speed, { type: 'range', min: 50, max: 350, step: 5 });
  const speedOut = el('output');
  speedRow.append(speedLabel, speed, speedOut);

  // numbers
  const tiles = el('div', 'aero-tiles');
  const tile = (key, label) => {
    const t = el('div', `aero-tile ${key}`);
    const k = el('span', 'k', label);
    const v = el('b', 'v');
    const s = el('small', 's');
    t.append(k, v, s);
    tiles.append(t);
    return { t, k, v, s };
  };
  const tDrag = tile('drag', 'Drag');
  const tDown = tile('down', 'Downforce');
  const tBal = tile('bal', 'Front / rear');
  const tCd = tile('cd', 'Drag coefficient');
  const zones = el('div', 'aero-zones');
  zones.title = 'Where the downforce is made';
  const zone = (cls) => zones.appendChild(el('i', cls));
  const zFront = zone('f');
  const zFloor = zone('m');
  const zRear = zone('r');
  const zoneKey = el('div', 'aero-zone-key');
  zoneKey.innerHTML = '<span class="f">Nose</span><span class="m">Floor + diffuser</span><span class="r">Rear</span>';

  // layers
  const chips = el('div', 'aero-chips');
  const chip = (key, label) => {
    const b = el('button', 'aero-chip', label);
    b.type = 'button';
    b.addEventListener('click', () => state.toggle(key));
    state.on(key, (v) => {
      b.classList.toggle('on', !!v);
      b.setAttribute('aria-pressed', v ? 'true' : 'false');
    }, true);
    chips.append(b);
    return b;
  };
  chip('aeroLines', 'Airflow');
  chip('aeroPressure', 'Body pressure');
  chip('aeroForces', 'Forces');

  // legends
  const legend = el('div', 'aero-legend');
  const legSpeed = el('div', 'aero-leg speed');
  legSpeed.innerHTML = `<div class="bar" style="background:${gradient(RAMP.map(([s, c]) => [s / RAMP_MAX, c]))}"></div><div class="lab"><span>slow air</span><span>car's speed</span><span>fast air</span></div>`;
  const legPress = el('div', 'aero-leg press');
  const cpMin = CP_RAMP[0][0];
  const cpMax = CP_RAMP[CP_RAMP.length - 1][0];
  legPress.innerHTML = `<div class="bar" style="background:${gradient(CP_RAMP.map(([p, c]) => [(p - cpMin) / (cpMax - cpMin), c]))}"></div><div class="lab"><span>suction</span><span>neutral</span><span>air piling up</span></div>`;
  legend.append(legSpeed, legPress);

  const kit = el('details', 'aero-kit');
  const kitSum = el('summary', '', 'What is on this car');
  const kitList = el('ul');
  const kitNote = el('p', 'aero-note');
  kit.append(kitSum, kitList, kitNote);
  const foot = el('p', 'aero-foot');
  foot.textContent =
    'The airflow is worked out from this car\'s 3D shape as ideal flow plus a modelled wake: it shows where the air speeds up, slows and piles up, not every swirl a wind tunnel would. Drag and downforce numbers are approximate (published where the maker gave one, estimated otherwise) and grow with the square of speed.';

  main.append(speedRow, tiles, zones, zoneKey, chips, legend, kit, foot);
  card.append(head, status, main);
  document.body.append(card);

  // ---------------------------------------------------------------- controls
  speed.addEventListener('input', () => state.set('aeroSpeed', Number(speed.value)));
  state.on('aeroSpeed', (v) => {
    speed.value = v;
    speedOut.textContent = `${Math.round(v)} km/h`;
    numbers();
    invalidate();
  }, true);
  for (const k of ['aeroLines', 'aeroForces', 'aeroPressure']) state.on(k, () => {
    layers();
    invalidate();
  });
  close.addEventListener('click', () => state.set('aero', false));
  btn.addEventListener('click', () => state.toggle('aero'));
  retry.addEventListener('click', () => begin(true));
  state.on('aero', (v) => (v ? open() : shut()));

  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.body.classList.contains('photo')) return;
    if (e.key === 'a' || e.key === 'A') {
      if (!btn.hidden) state.toggle('aero');
    } else if (e.key === 'Escape' && state.get('aero') && !document.querySelector('.info-card:not([hidden]), .car-card:not([hidden])')) state.set('aero', false);
  });
  // the guided tour and the Aero view both own the render mode
  bus.on('learn:change', (e) => e?.active && state.get('aero') && state.set('aero', false));
  // leaving the plain view (X, the Inspect tab) takes the Aero view with it
  state.on('renderMode', (m) => m !== 'realistic' && !staging && state.get('aero') && state.set('aero', false));

  // ---------------------------------------------------------------- opening and closing
  function open() {
    if (!info) return state.set('aero', false);
    bus.emit('part:select', null);
    for (const sel of ['.car-card:not([hidden]) .info-close', '.print-card:not([hidden]) .info-close', '.learn-card:not([hidden]) .info-close']) document.querySelector(sel)?.click();
    // the control panel makes room: the car is what this view is about
    const panel = document.querySelector('.panel:not(.collapsed)');
    panel?.classList.add('collapsed');
    saved = { state: Object.fromEntries(TOUCHED.map((k) => [k, state.get(k)])), panel };
    staging = true;
    let waits = false;
    if (state.get('renderMode') !== 'realistic') state.set('renderMode', 'realistic');
    if (state.get('explode') > 0.01) waits = true;
    for (const k of ['explode', 'doorL', 'doorR', 'hood', 'trunk']) {
      if (state.get(k) > 0.01) waits = true;
      state.set(k, 0);
    }
    state.set('isolateSystem', 'all');
    staging = false;
    panelsAt = waits ? performance.now() + CLOSED_WAIT_MS : 0;
    if (['cabin', 'engine', 'underbody'].includes(rig.current)) setView('exterior');
    title.textContent = desc?.name ?? info.name;
    document.body.classList.add('aero-on');
    btn.classList.add('active');
    card.hidden = false;
    fx.visible = true;
    begin(false);
    layers();
    bus.emit('aero:change', { active: true });
    invalidate();
  }

  function shut() {
    if (!saved) return;
    computing?.cancel();
    computing = null;
    pressure.apply(false);
    fx.visible = false;
    forces.group.visible = false;
    document.body.classList.remove('aero-on');
    btn.classList.remove('active');
    card.hidden = true;
    staging = true;
    for (const [k, v] of Object.entries(saved.state)) if (k === 'renderMode' || k === 'isolateSystem') state.set(k, v);
    staging = false;
    // the panel comes back unless the user already opened another tab in the meantime
    if (saved.panel && document.querySelector('.panel')?.classList.contains('collapsed')) saved.panel.classList.remove('collapsed');
    saved = null;
    bus.emit('aero:change', { active: false });
    invalidate();
  }

  // ---------------------------------------------------------------- the airflow
  function begin(force) {
    if (result && !force) return showResult();
    if (computing) return;
    status.hidden = false;
    main.hidden = true;
    retry.hidden = true;
    bar.hidden = false;
    statusText.textContent = 'Working out the airflow…';
    barFill.style.transform = 'scaleX(0.02)';
    readyPromise = new Promise((resolve) => {
      const go = () => {
        if (!saved) return resolve(null);
        if (performance.now() < panelsAt) return setTimeout(go, 120); // doors and lids still closing
        run().then(resolve);
      };
      go();
    });
  }

  async function run() {
    try {
      const tris = car.model.withLod ? car.model.withLod('lite', () => collectTriangles(anchors)) : collectTriangles(anchors);
      if (tris.length < 900) throw new Error('no car geometry yet');
      const grid = voxelize(tris, JOB.h);
      const job = computeAero(grid, JOB.opts, (f, text) => {
        barFill.style.transform = `scaleX(${Math.max(0.02, f)})`;
        if (text) statusText.textContent = `${text}…`;
      });
      computing = job;
      const res = await job.promise;
      computing = null;
      if (!saved) return null;
      result = { ...res, bounds: grid.bounds };
      console.info('[aero]', info?.id, res.stats, `${res.frontalArea.toFixed(2)} m² frontal, ${res.lines.length} lines`);
      build();
      showResult();
      return result;
    } catch (err) {
      computing = null;
      console.error('[aero] failed', err);
      statusText.textContent = 'Could not work out the airflow for this car.';
      bar.hidden = true;
      retry.hidden = false;
      return null;
    }
  }

  /** Builds the line mesh, the arrows and the pressure texture from a result. */
  function build() {
    lines?.dispose();
    if (lines) fx.remove(lines.mesh);
    lines = createLines(result.lines);
    fx.add(lines.mesh);
    if (result.cp) pressure.build(result);
    const { grid, bounds, top } = result;
    const at = (x) => {
      const i = Math.floor((grid.x0 - x) / grid.h);
      let m = 0;
      for (let d = -2; d <= 2; d++) m = Math.max(m, top[Math.min(top.length - 1, Math.max(0, i + d))]);
      return m;
    };
    area = result.frontalArea || 2;
    const a = aeroFor(info.id);
    const hasWing = a.kit.includes('wing') || a.kit.includes('activeWing');
    // the rear arrow stands where the tail is highest (the wing), else just in front of the tail
    const L = bounds.xmax - bounds.xmin;
    let rearX = bounds.xmin + 0.14 * L;
    if (hasWing) {
      let best = 0;
      for (let x = bounds.xmin + 0.03 * L; x < bounds.xmin + 0.3 * L; x += grid.h) {
        const t = at(x);
        if (t >= best) {
          best = t;
          rearX = x;
        }
      }
    }
    geo = { xmin: bounds.xmin, xmax: bounds.xmax, ymax: bounds.ymax, top: at, rearX, hasWing, floorY: 0.12 };
  }

  function showResult() {
    status.hidden = true;
    main.hidden = false;
    fillKit();
    numbers();
    layers();
    invalidate();
  }

  // ---------------------------------------------------------------- readouts
  function specs() {
    const n = numericSpecs(info.id, desc?.specs ?? {}, desc?.years ?? '');
    const weight = n.weight?.v ?? info.specs?.weight ?? null;
    const ps = n.power?.v ?? null;
    return { weight, powerKw: ps ? ps * 0.7355 : null };
  }

  function numbers() {
    if (!info || !result) return;
    const a = aeroFor(info.id);
    const sp = specs();
    const v = state.get('aeroSpeed');
    const o = aeroAt(a, area, v, sp.weight, sp.powerKw);
    tDrag.v.textContent = o.dragN >= 1000 ? `${(o.dragN / 1000).toFixed(2)} kN` : `${Math.round(o.dragN)} N`;
    tDrag.s.textContent = `${Math.round(o.dragKw)} kW to push the air aside${o.ofPower ? ` · ${Math.round(o.ofPower * 100)}% of the engine` : ''}`;
    const lift = o.downforceKg < 0;
    tDown.t.classList.toggle('lift', lift);
    tDown.k.textContent = lift ? 'Lift' : 'Downforce';
    tDown.v.textContent = `${Math.round(Math.abs(o.downforceKg))} kg`;
    tDown.s.textContent = lift ? 'the car gets lighter on its tyres' : o.ofWeight != null ? `${Math.round(o.ofWeight * 100)}% of the car's weight pressing on the road` : 'pressing the car onto the road';
    const front = Math.round(a.balanceFront * 100);
    tBal.v.textContent = `${front} / ${100 - front}`;
    tBal.s.textContent = 'percent of the downforce on each axle';
    tCd.v.textContent = `Cd ${a.cd.toFixed(2)}`;
    tCd.s.textContent = `${area.toFixed(2)} m² frontal area · CdA ${(a.cd * area).toFixed(2)} m²${a.est ? ' · estimated' : ''}`;
    zFront.style.flexGrow = a.share[0];
    zFloor.style.flexGrow = a.share[1];
    zRear.style.flexGrow = a.share[2];
    if (geo) {
      forces.set(geo, {
        front: o.zones[0],
        floor: o.zones[1],
        rear: o.zones[2],
        dragN: o.dragN,
        dragLabel: o.dragN >= 1000 ? `${(o.dragN / 1000).toFixed(2)} kN` : `${Math.round(o.dragN)} N`,
      });
    }
  }

  function fillKit() {
    const a = aeroFor(info.id);
    kitList.replaceChildren(
      ...(a.kit.length
        ? a.kit.map((k) => {
            const li = el('li');
            li.append(el('b', '', KITS[k]?.[0] ?? k), el('span', '', ` ${KITS[k]?.[1] ?? ''}`));
            return li;
          })
        : [Object.assign(el('li'), { textContent: 'No wings, splitters or diffusers: the shape does all the work.' })]),
    );
    kitNote.textContent = a.note;
    kitNote.hidden = !a.note;
  }

  function layers() {
    const ready = !!result;
    if (lines) lines.mesh.visible = ready && !!state.get('aeroLines');
    forces.group.visible = ready && !!state.get('aeroForces') && state.get('aero');
    const p = ready && !!state.get('aeroPressure') && state.get('aero');
    pressure.apply(p);
    legSpeed.hidden = !state.get('aeroLines');
    legPress.hidden = !state.get('aeroPressure');
    legend.hidden = legSpeed.hidden && legPress.hidden;
  }

  // ---------------------------------------------------------------- the car arrives
  bus.on('car:loaded', (m) => {
    const first = info?.id !== m.id;
    info = m;
    btn.hidden = false;
    if (first) {
      desc = null;
      result = null;
      loadCarInfo(m.id).then((d) => {
        if (info?.id === m.id) {
          desc = d;
          title.textContent = d?.name ?? m.name;
        }
      });
    }
    // the full-detail copy arrives after the light one: it needs the overlay too
    if (state.get('aero') && state.get('aeroPressure') && result) pressure.apply(true);
  });

  // ---------------------------------------------------------------- per frame
  const camInv = new THREE.Matrix4();
  return {
    get active() {
      return !!saved;
    },
    get result() {
      return result;
    },
    get ready() {
      return readyPromise;
    },
    open: () => state.set('aero', true),
    close: () => state.set('aero', false),
    toggle: () => state.toggle('aero'),
    withReal: (fn) => pressure.withReal(fn),
    /** Called every frame; true while the lines are moving (the app renders continuously then). */
    update(dt) {
      if (!saved || !result) return false;
      fx.position.copy(anchors.root.position);
      fx.quaternion.copy(anchors.root.quaternion);
      fx.updateMatrixWorld();
      if (pressure.ready) pressure.sync();
      if (!lines?.mesh.visible) return false;
      // slow motion: 150 km/h and 350 km/h both read as flowing air, not as a strobe
      const vis = 1.4 + (4.6 * (state.get('aeroSpeed') - 50)) / 300;
      time += (dt * vis) / PERIOD;
      lines.mesh.material.uniforms.uTime.value = time;
      lines.mesh.material.uniforms.uCam.value.copy(app.camera.position).applyMatrix4(camInv.copy(anchors.root.matrixWorld).invert());
      return true;
    },
  };
}

function gradient(stops) {
  return `linear-gradient(90deg, ${stops.map(([f, c]) => `${c} ${Math.round(Math.min(1, Math.max(0, f)) * 100)}%`).join(', ')})`;
}

function el(tag, cls = '', text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
