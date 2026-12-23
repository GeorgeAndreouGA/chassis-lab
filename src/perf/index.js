import './perf.css';
import { carModel, powerAt, rpmInGear, simulate, blocked, bestGear, RUNS, G } from './physics.js';
import { drawDyno, drawGears, drawForces, drawTrace } from './charts.js';
import { createMeasure, m as metres } from './measure.js';
import { loadCarInfo } from '../data/carInfo.js';
import { numericSpecs, drivetrain } from '../data/specs.js';
import { engineProfile } from '../data/engineProfiles.js';
import { POWERTRAINS } from '../data/powertrains.js';
import { aeroFor } from '../data/aero.js';

/**
 * TEST LAB (K, or the Lab button in the top bar): what the car can do and how big it is.
 *
 *  - Dyno: power and torque curves, a live dot that follows the engine, a dyno pull.
 *  - Gears: rpm in each gear, and the push at the tyres against the air (top speed).
 *  - Runs: 0–100, 0–200, quarter mile, top speed and braking, simulated (physics.js)
 *    and played on the car: wheels spin, the body squats and dives, the engine sound
 *    follows the gears.
 *  - Size: dimension lines, a person for scale, a tape measure (measure.js).
 *
 * Everything is worked out from data each car already has, so a new car needs
 * nothing. Nothing is built until the card opens; closed, it costs nothing.
 *
 * State: lab (open). Events: emits 'lab:change' { active, tab } (main.js re-frames).
 * Debug: window.chassis.lab.
 */
const TOUCHED = ['renderMode', 'explode', 'doorL', 'doorR', 'hood', 'trunk', 'isolateSystem'];
const TABS = [['dyno', 'Dyno'], ['gears', 'Gears'], ['runs', 'Runs'], ['size', 'Size']];
const PULL_S = 6; // a dyno pull
const READY_S = 1.8; // revs before the start, or rolling before the brakes
const MAX_PLAY_S = 20; // longer runs are played faster
const CLOSED_WAIT_MS = 1600; // doors and lids need about this long to shut
const LIMITS = { grip: 'tyre grip', power: 'engine power', air: 'air drag', shift: 'gear change', brake: 'the brakes and tyres' };

export function createLab(app, { rig, car, setView, audio }) {
  const { state, bus, device, invalidate } = app;
  const measure = createMeasure(app, car);

  let info = null; // manifest entry
  let desc = null; // cars/<id>.json
  let sim = null; // carModel() of this car, or null if unpublished
  let loading = null;
  let tab = 'dyno';
  let saved = null;
  let panelsAt = 0;
  let pull = null; // { t, rpm }
  let pullOff = 0; // timer that switches the engine off again after a finished pull
  let play = null; // a run being played on the car
  let inspectRpm = null; // dyno pointer
  let dynoX = () => 0;
  let drawn = '';
  let measureAt = 0;
  const results = new Map(); // run id → simulate()

  // ---------------------------------------------------------------- DOM
  const btn = el('button', 'btn lab-btn');
  btn.type = 'button';
  btn.hidden = true;
  btn.title = 'Test lab: dyno, gears, test runs and size (K)';
  btn.setAttribute('aria-label', 'Test lab');
  btn.innerHTML =
    '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 18a9 9 0 1 1 16 0"/><path d="M12 14l4-5"/><circle cx="12" cy="14.5" r="1.4"/></svg><span>Lab</span>';
  const topbar = document.querySelector('.topbar');
  const after = topbar.querySelector('.aero-btn') ?? topbar.querySelector('.photo-btn') ?? topbar.querySelector('.learn-btn');
  if (after) after.after(btn);
  else topbar.append(btn);

  const card = el('article', 'lab-card');
  card.hidden = true;
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', 'Test lab');
  const close = el('button', 'info-close', '×');
  close.setAttribute('aria-label', 'Close test lab');
  const title = el('h2', 'lab-title', '');
  const head = el('header', 'lab-head');
  head.append(el('div', 'lab-kicker', 'Test lab'), title, close);
  const tabBar = el('nav', 'lab-tabs');
  tabBar.setAttribute('role', 'tablist');
  const body = el('div', 'lab-body');
  const pages = {};
  for (const [id, label] of TABS) {
    const b = button(label, 'lab-tab', () => select(id));
    b.dataset.tab = id;
    b.setAttribute('role', 'tab');
    tabBar.append(b);
    pages[id] = el('section', `lab-page lab-${id}`);
    pages[id].hidden = true;
    body.append(pages[id]);
  }
  card.append(head, tabBar, body);
  document.body.append(card);

  // ----- dyno -----
  const dynoCanvas = el('canvas', 'lab-chart');
  const dynoRead = el('p', 'lab-read');
  const pullBtn = button('Dyno pull', 'btn lab-main-btn', () => (pull ? stopPull() : startPull()));
  const revBtn = button('Hold to rev', 'btn lab-rev', () => {});
  const dynoBtns = el('div', 'lab-actions');
  dynoBtns.append(pullBtn, revBtn);
  const dynoTiles = el('div', 'lab-tiles');
  const dynoNote = el('p', 'lab-note');
  pages.dyno.append(dynoCanvas, dynoRead, dynoBtns, dynoTiles, dynoNote);

  // ----- gears -----
  const gearCanvas = el('canvas', 'lab-chart');
  const forceCanvas = el('canvas', 'lab-chart tall');
  const gearNote = el('p', 'lab-note');
  pages.gears.append(
    el('h3', '', 'Revs in each gear'),
    gearCanvas,
    el('h3', '', 'Push against the air'),
    forceCanvas,
    legend([['#4fc3ff', 'push in each gear'], ['#ff5a4a', 'air + rolling resistance'], ['rgba(232,235,240,0.55)', 'most the tyres can hold', true]]),
    gearNote,
  );

  // ----- runs -----
  const hudEl = el('div', 'lab-hud');
  hudEl.hidden = true;
  const lamps = el('div', 'lab-lamps');
  lamps.append(el('i'), el('i'), el('i'));
  const hudName = el('div', 'lab-hud-name');
  const hudSpeed = el('b', 'lab-speed', '0');
  const speedBox = el('div', 'lab-speedbox');
  speedBox.append(hudSpeed, el('small', '', 'km/h'));
  const stats = el('div', 'lab-stats');
  const stat = (label) => {
    const d = el('div');
    const v = el('b', '', '–');
    d.append(el('span', '', label), v);
    stats.append(d);
    return v;
  };
  const sTime = stat('Time');
  const sDist = stat('Distance');
  const sG = stat('Force');
  const sGear = stat('Gear');
  const hudLimit = el('p', 'lab-read');
  const traceCanvas = el('canvas', 'lab-chart');
  const stopBtn = button('Stop', 'btn lab-main-btn', () => (play && play.phase !== 'done' ? endRun() : play ? startRun(play.run) : lastRun && startRun(lastRun)));
  hudEl.append(hudName, lamps, speedBox, stats, hudLimit, traceCanvas, stopBtn);
  const runList = el('div', 'lab-runs');
  const runNote = el('p', 'lab-note');
  pages.runs.append(hudEl, runList, runNote);
  let lastRun = null;

  // ----- size -----
  const chips = el('div', 'lab-chips');
  const sizeChips = {};
  for (const [key, label] of [['dims', 'Dimensions'], ['person', 'Person'], ['tape', 'Tape measure']]) {
    const b = button(label, 'lab-chip', () => {
      measure.set(key, !measure.show[key]);
      syncChips();
    });
    sizeChips[key] = b;
    chips.append(b);
  }
  const tapeRead = el('p', 'lab-read');
  const sizeList = el('dl', 'lab-sizes');
  const sizeNote = el('p', 'lab-note');
  pages.size.append(chips, tapeRead, sizeList, sizeNote);

  function syncChips() {
    for (const [k, b] of Object.entries(sizeChips)) {
      b.classList.toggle('on', measure.show[k]);
      b.setAttribute('aria-pressed', String(measure.show[k]));
    }
    tapeRead.hidden = !measure.show.tape;
    tapeRead.textContent = 'Tap two points on the car or the floor.';
  }
  syncChips();

  // ---------------------------------------------------------------- controls
  close.addEventListener('click', () => state.set('lab', false));
  btn.addEventListener('click', () => state.toggle('lab'));
  state.on('lab', (v) => (v ? open() : shut()));
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.body.classList.contains('photo')) return;
    if (e.key === 'k' || e.key === 'K') {
      if (!btn.hidden) state.toggle('lab');
    } else if (e.key === 'Escape' && state.get('lab') && !document.querySelector('.info-card:not([hidden]), .car-card:not([hidden])')) state.set('lab', false);
  });
  // only one of these owns the scene at a time
  const yieldTo = () => state.get('lab') && state.set('lab', false);
  bus.on('learn:change', (e) => e?.active && yieldTo());
  bus.on('aero:change', (e) => e?.active && yieldTo());
  state.on('renderMode', (mode) => mode !== 'realistic' && !staging && yieldTo());
  state.on('explode', (v) => v > 0.01 && !staging && yieldTo());
  // photo mode, AR, 3D print and About take over the screen
  topbar.addEventListener('click', (e) => e.target.closest('.photo-btn, .ar-btn, .print-btn, .about-btn, .learn-btn') && yieldTo(), true);
  window.addEventListener('keydown', (e) => !(e.target instanceof HTMLInputElement) && /^[opvc]$/i.test(e.key) && yieldTo(), true);
  // switching the engine off ends a pull or a run
  state.on('engineRunning', (on) => {
    if (on) return;
    if (pull) stopPull();
    if (play) release();
  });

  // dyno: drag on the chart to read any rpm
  const inspect = (e) => {
    if (!sim) return;
    inspectRpm = dynoX(e.clientX - dynoCanvas.getBoundingClientRect().left);
    drawn = '';
  };
  dynoCanvas.addEventListener('pointerdown', (e) => {
    dynoCanvas.setPointerCapture(e.pointerId);
    inspect(e);
  });
  dynoCanvas.addEventListener('pointermove', (e) => dynoCanvas.hasPointerCapture(e.pointerId) && inspect(e));

  const rev = (on) => {
    if (on) {
      if (pull) stopPull();
      audio.controls.unlock();
      inspectRpm = null;
      claimEngine(); // revving keeps it running
      state.set('engineRunning', true);
    }
    audio.controls.throttle(on);
    revBtn.classList.toggle('active', on);
  };
  revBtn.addEventListener('pointerdown', (e) => {
    revBtn.setPointerCapture(e.pointerId);
    rev(true);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) revBtn.addEventListener(type, () => rev(false));
  revBtn.addEventListener('keydown', (e) => (e.key === ' ' || e.key === 'Enter') && !e.repeat && rev(true));
  revBtn.addEventListener('keyup', (e) => (e.key === ' ' || e.key === 'Enter') && rev(false));
  revBtn.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---------------------------------------------------------------- open / close
  let staging = false;
  function open() {
    if (!info) return state.set('lab', false);
    bus.emit('part:select', null);
    if (state.get('aero')) state.set('aero', false);
    for (const sel of ['.car-card:not([hidden]) .info-close', '.print-card:not([hidden]) .info-close', '.learn-card:not([hidden]) .info-close']) document.querySelector(sel)?.click();
    // the control panel makes room: the car is what this view is about
    const panel = document.querySelector('.panel:not(.collapsed)');
    panel?.classList.add('collapsed');
    saved = { state: Object.fromEntries(TOUCHED.map((k) => [k, state.get(k)])), panel };
    staging = true;
    let waits = state.get('explode') > 0.01;
    if (state.get('renderMode') !== 'realistic') state.set('renderMode', 'realistic');
    for (const k of ['explode', 'doorL', 'doorR', 'hood', 'trunk']) {
      if (state.get(k) > 0.01) waits = true;
      state.set(k, 0);
    }
    state.set('isolateSystem', 'all');
    staging = false;
    panelsAt = waits ? performance.now() + CLOSED_WAIT_MS : 0;
    if (['cabin', 'engine', 'underbody'].includes(rig.current)) setView('exterior');
    document.body.classList.add('lab-on');
    btn.classList.add('active');
    card.hidden = false;
    select(tab);
    load();
  }

  function shut() {
    if (!saved) return;
    if (pull) stopPull();
    if (play) release();
    if (claimEngine()) state.set('engineRunning', false);
    audio.controls.throttle(false);
    measure.open(false);
    syncChips();
    document.body.classList.remove('lab-on');
    btn.classList.remove('active');
    card.hidden = true;
    staging = true;
    if (state.get('renderMode') === 'realistic') state.set('renderMode', saved.state.renderMode);
    state.set('isolateSystem', saved.state.isolateSystem);
    staging = false;
    if (saved.panel && document.querySelector('.panel')?.classList.contains('collapsed')) saved.panel.classList.remove('collapsed');
    saved = null;
    bus.emit('lab:change', { active: false, tab });
    invalidate();
  }

  function select(id) {
    tab = id;
    if (id !== 'dyno' && pull) stopPull();
    if (id !== 'runs' && play) release();
    for (const b of tabBar.children) {
      b.classList.toggle('active', b.dataset.tab === id);
      b.setAttribute('aria-selected', String(b.dataset.tab === id));
    }
    for (const [k, p] of Object.entries(pages)) p.hidden = k !== id;
    card.dataset.tab = id;
    body.scrollTop = 0;
    if (id === 'size') {
      measure.open(true);
      measureAt = Math.max(panelsAt, performance.now() + 30);
    } else {
      measure.open(false);
      syncChips();
    }
    drawn = '';
    bus.emit('lab:change', { active: true, tab: id });
    invalidate();
  }

  // ---------------------------------------------------------------- this car's numbers
  function load() {
    if (sim !== null || !info) return render();
    const id = info.id;
    loading ??= loadCarInfo(id).then((d) => {
      if (info?.id !== id) return;
      desc = d ?? {};
      const specs = desc.specs ?? {};
      const pt = POWERTRAINS[id];
      sim = carModel({
        n: numericSpecs(id, specs, desc.years ?? ''),
        specs,
        profile: engineProfile(info.runtime?.engineProfile),
        pt,
        aero: aeroFor(id),
        info,
        drive: drivetrain(specs).drive === 'FWD' ? 'FWD' : pt?.drive ?? 'RWD',
      });
      results.clear();
      if (saved) render();
    });
  }

  function render() {
    title.textContent = desc?.name ?? info.name;
    renderDyno();
    renderGears();
    renderRuns();
    drawn = '';
    invalidate();
  }

  const unpublished = () => `${desc?.maker || 'The maker'} has not published this car's power and weight, so there is nothing to calculate from.`;

  function renderDyno() {
    const ok = !!sim;
    for (const e of [dynoCanvas, dynoRead, dynoBtns, dynoTiles]) e.hidden = !ok;
    if (!ok) {
      dynoNote.textContent = unpublished();
      return;
    }
    const t = sim.torque;
    const cc = POWERTRAINS[info.id]?.engine?.cc;
    const atRpm = (r) => `at ${fmt(r)} rpm`;
    const tiles = [
      ['Peak power', `${fmt(sim.ps)} PS`, `${fmt(t.peakW / 1000)} kW ${sim.electric ? `from ${fmt(t.peakWRpm)} rpm` : atRpm(t.peakWRpm)}${t.estimated.includes('power rpm') ? ' ≈' : ''}`],
      [
        'Peak torque',
        `${fmt(t.peakNm)} Nm${t.estimated.includes('torque') ? ' ≈' : ''}`,
        sim.electric ? 'from a standstill' : t.peakNmRpm[1] - t.peakNmRpm[0] > 200 ? `${fmt(t.peakNmRpm[0])}–${fmt(t.peakNmRpm[1])} rpm` : atRpm(t.peakNmRpm[1]),
      ],
      ['Power to weight', `${fmt((sim.ps / sim.kerb) * 1000)} PS/t`, `${fmt(sim.kerb)} kg car`],
      cc && !sim.electric
        ? ['Per litre', `${fmt(sim.ps / (cc / 1000))} PS/L`, `${(cc / 1000).toFixed(1)} L ${({ turbo: 'turbocharged', sc: 'supercharged' })[sim.induction] ?? 'naturally aspirated'}`]
        : ['Drive', sim.drive === 'AWD' ? 'All wheels' : sim.drive === 'FWD' ? 'Front wheels' : 'Rear wheels', sim.electric ? 'electric, one gear' : `${sim.gears.length}-speed`],
    ];
    dynoTiles.replaceChildren(...tiles.map(([k, v, s]) => tile(k, v, s)));
    const est = [...new Set(t.estimated)];
    dynoNote.textContent = `The curves are drawn through the published peak figures; the shape between them is modelled, not measured on a real dyno.${est.length ? ` Not published for this car, so estimated (≈): ${est.join(', ')}.` : ''} Power is torque times engine speed: P = T × ω.`;
  }

  function renderGears() {
    for (const e of [gearCanvas, forceCanvas]) e.hidden = !sim;
    gearNote.textContent = sim
      ? `${sim.electric ? 'One reduction gear: the motor covers the whole speed range.' : 'Each change up drops the revs; closer gears keep the engine nearer its power peak.'} ${
          sim.capped
            ? `This car stops at ${fmt(sim.vmax * 3.6)} km/h (the upright line) although it still has push in hand: a limiter or its gearing holds it there.`
            : 'Where the push of the best gear meets the red line, the car cannot go faster.'
        } Gear ratios are typical values, adjusted where needed to match the published top speed.`
      : unpublished();
  }

  const result = (run) => {
    if (!results.has(run.id)) results.set(run.id, simulate(sim, run));
    return results.get(run.id);
  };

  function headline(run, r) {
    if (run.id.startsWith('brake')) return [`${fmt(r.dist)} m`, `${r.time.toFixed(1)} s`];
    if (run.id === 'quarter') return [`${r.time.toFixed(1)} s`, `at ${fmt(r.vEnd * 3.6)} km/h`];
    if (run.id === 'top') return [`${fmt(sim.vmax * 3.6)} km/h`, ''];
    return [`${r.time.toFixed(1)} s`, `${fmt(r.dist)} m`];
  }

  function official(run) {
    const n = run.id === 'sprint100' ? sim.official.zeroTo100 : run.id === 'top' ? sim.official.topSpeed : null;
    if (!n) return '';
    return `official ${n.approx ? '≈ ' : ''}${run.id === 'top' ? `${fmt(n.v)} km/h` : `${n.v} s`}`;
  }

  function renderRuns() {
    runList.hidden = !sim;
    if (!sim) {
      runNote.textContent = unpublished();
      return;
    }
    runList.replaceChildren(
      ...RUNS.map((run) => {
        const why = blocked(sim, run);
        const b = button('', 'lab-run', () => startRun(run));
        b.dataset.run = run.id;
        const name = el('span', 'name', `${run.label}${run.unit ? ` ${run.unit}` : ''}`);
        const val = el('span', 'val');
        if (why) {
          b.disabled = true;
          val.append(el('small', '', why));
        } else {
          const [main, sub] = headline(run, result(run));
          val.append(el('b', '', main), el('small', '', [sub, official(run)].filter(Boolean).join(' · ')));
        }
        const go = el('span', 'go', why ? '' : '▶');
        b.append(name, val, go);
        return b;
      }),
    );
    runNote.textContent = `Simulated, not measured: tyre grip (with weight transfer), engine force through the gears, air drag, downforce and ${fmt(sim.mass)} kg including a driver. Launch grip is set to meet the official 0–100 where there is one; the rest follows from the model. Tap a run to watch it.`;
  }

  // ---------------------------------------------------------------- dyno pull
  function startPull() {
    if (!sim) return;
    audio.controls.unlock();
    const wasRunning = state.get('engineRunning') && !claimEngine();
    state.set('engineRunning', true);
    inspectRpm = null;
    pull = { t: 0, rpm: sim.electric ? 0 : sim.idle, wasRunning };
    pullBtn.textContent = 'Stop';
    invalidate();
  }

  function stopPull(done = false) {
    const p = pull;
    pull = null;
    audio.model.override = null;
    pullBtn.textContent = 'Dyno pull';
    if (p && !p.wasRunning && !done) state.set('engineRunning', false);
    else if (p && !p.wasRunning) {
      pullOff = setTimeout(() => {
        pullOff = 0;
        state.set('engineRunning', false);
      }, 900);
    }
    drawn = '';
  }

  /** True when the engine is only still on because a pull has just ended: the caller takes it over. */
  function claimEngine() {
    if (!pullOff) return false;
    clearTimeout(pullOff);
    pullOff = 0;
    return true;
  }

  // ---------------------------------------------------------------- runs on the car
  function startRun(run) {
    if (!sim || blocked(sim, run)) return;
    audio.controls.unlock();
    const wasRunning = play ? play.wasRunning : state.get('engineRunning') && !claimEngine();
    if (play) release(true);
    const r = result(run);
    lastRun = run;
    play = { run, r, wasRunning, phase: 'ready', t: 0, rate: Math.max(1, r.time / MAX_PLAY_S), speed: r.samples[0].v, gear: r.samples[0].gear, hud: 1, hold: 0 };
    state.set('engineRunning', true);
    state.set('turntable', false);
    state.set('driving', false);
    hudEl.hidden = false;
    runList.hidden = true;
    runNote.hidden = true;
    stopBtn.textContent = 'Stop';
    hudName.textContent = `${run.label}${run.unit ? ` ${run.unit}` : ''}${play.rate > 1.05 ? ` · shown ${play.rate.toFixed(1)}× faster` : ''}`;
    body.scrollTop = 0;
    requestAnimationFrame(() => drawTrace(traceCanvas, r, 0));
    invalidate();
  }

  /** Stops the run: the wheels and engine are handed back to the normal controls. */
  function release(keepHud = false) {
    const p = play;
    play = null;
    car.driveOverride = null;
    audio.model.override = null;
    audio.model.speed = 0;
    if (p && !p.wasRunning && state.get('engineRunning') && !keepHud) state.set('engineRunning', false);
    if (!keepHud) {
      hudEl.hidden = true;
      runList.hidden = !sim;
      runNote.hidden = false;
    }
    invalidate();
  }

  /** Stop pressed: coast the car to rest, then show the list again. */
  function endRun() {
    if (!play) return;
    play.phase = 'done';
    play.aborted = true;
    lamps.className = 'lab-lamps';
  }

  function sample(r, t) {
    const i = Math.min(r.samples.length - 2, Math.floor(t / 0.02));
    const a = r.samples[i];
    const b = r.samples[i + 1];
    const k = Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t || 1)));
    return { v: a.v + (b.v - a.v) * k, x: a.x + (b.x - a.x) * k, rpm: a.rpm + (b.rpm - a.rpm) * k, gear: a.gear, a: a.a, limit: a.limit };
  }

  function step(dt) {
    const p = play;
    const braking = p.run.id.startsWith('brake');
    let s;
    let throttle = 0;
    let cut = 0;
    if (p.phase === 'ready') {
      p.t += dt;
      const first = p.r.samples[0];
      const lit = Math.min(3, 1 + Math.floor((p.t / READY_S) * 3));
      lamps.className = `lab-lamps lit${lit}`;
      // on the line the engine is held at its launch revs; before braking it just rolls
      const rpm = braking ? first.rpm : first.rpm + Math.sin(p.t * 22) * sim.redline * 0.03;
      s = { v: first.v, x: 0, rpm, gear: first.gear, a: 0, limit: '' };
      throttle = braking ? 0.2 : 0.55;
      if (p.t >= READY_S) {
        p.phase = 'go';
        p.t = 0;
        lamps.className = 'lab-lamps go';
      }
    } else if (p.phase === 'go') {
      p.t = Math.min(p.r.time, p.t + dt * p.rate);
      s = sample(p.r, p.t);
      throttle = braking ? 0 : s.limit === 'shift' ? 0.25 : 1;
      cut = s.limit === 'shift' && sim.shiftTime >= 0.1 ? 1 : 0;
      if (p.t >= p.r.time) {
        p.phase = 'done';
        finish();
      }
    } else {
      // coast down, then hand the car back
      const v = Math.max(0, p.speed - (p.aborted ? 25 : 14) * dt);
      const gear = v < 3 ? 0 : sim.electric ? 1 : bestLowGear(v);
      s = { v, x: 0, rpm: Math.max(sim.electric ? 0 : sim.idle, gear ? rpmInGear(sim, gear, v) : 0), gear, a: 0, limit: '' };
      if (v === 0) p.hold += dt;
      if (p.hold > 0.6) {
        const aborted = p.aborted;
        const wasRunning = p.wasRunning;
        if (aborted) release();
        else {
          // the result stays on screen; only the car is handed back
          play = null;
          car.driveOverride = null;
          audio.model.override = null;
          audio.model.speed = 0;
          if (!wasRunning) state.set('engineRunning', false);
        }
        return;
      }
    }
    p.speed = s.v;
    p.gear = s.gear;
    car.driveOverride = { speed: s.v };
    audio.model.override = { rpm: s.rpm, gear: sim.electric ? Math.min(1, s.gear) : s.gear, speed: s.v, throttle, cut };

    p.hud += dt;
    if (p.phase === 'done' || (p.hud < 1 / 15 && p.phase === 'go')) return;
    p.hud = 0;
    hud(s, p.phase === 'go' ? p.t : 0, p.r);
    if (p.phase === 'go') drawTrace(traceCanvas, p.r, p.t);
  }

  const bestLowGear = (v) => {
    for (let g = 1; g <= sim.gears.length; g++) if (rpmInGear(sim, g, v) < sim.redline * 0.55) return g;
    return sim.gears.length;
  };

  function hud(s, t, r) {
    hudSpeed.textContent = Math.round(s.v * 3.6);
    sTime.textContent = `${t.toFixed(2)} s`;
    sDist.textContent = `${Math.round(s.x)} m`;
    sG.textContent = `${Math.abs(s.a / G).toFixed(2)} g`;
    sGear.textContent = sim.electric ? 'D' : String(s.gear || 'N');
    hudLimit.textContent = s.limit ? `Held back by ${LIMITS[s.limit]}.` : play?.run.id.startsWith('brake') ? 'Rolling up to the braking point…' : 'Ready…';
  }

  function finish() {
    const { run, r } = play;
    hud({ ...r.samples.at(-1), a: r.peakG * G }, r.time, r);
    sG.textContent = `${Math.abs(r.peakG).toFixed(2)} g max`;
    drawTrace(traceCanvas, r, r.time);
    const [main, sub] = headline(run, r);
    const off = official(run);
    hudName.textContent = `${run.label}${run.unit ? ` ${run.unit}` : ''}: ${main}${sub ? ` (${sub})` : ''}${off ? ` · ${off}` : ''}`;
    hudLimit.textContent = story(run, r);
    lamps.className = 'lab-lamps';
    stopBtn.textContent = 'Run again';
  }

  function story(run, r) {
    if (run.id.startsWith('brake')) {
      return `Stopped from ${run.from} km/h in ${fmt(r.dist)} m, about ${fmt(r.dist / 4.5)} car lengths. ${sim.downforce200 > 100 ? 'Downforce helps most at the start, when the car is fastest.' : 'Tyre grip is what limits braking, not the size of the brakes.'}`;
    }
    const grip = r.limits.find((l) => l.limit !== 'grip');
    const traction = r.limits[0]?.limit === 'grip' ? (grip ? Math.round(grip.from) : Math.round(r.vEnd * 3.6)) : 0;
    const first = traction > 5 ? `Tyre grip set the pace up to about ${traction} km/h; after that it was engine power` : 'Engine power set the pace from the start';
    return run.id === 'top' ? `${first}, until the air (${fmt((r.vEnd * 3.6))} km/h) pushed back as hard as the car could push.` : `${first}. ${sim.drive === 'AWD' ? 'Four driven wheels help off the line.' : sim.drive === 'RWD' ? 'Under acceleration weight moves onto the driven rear wheels.' : 'Under acceleration weight moves off the driven front wheels.'}`;
  }

  // ---------------------------------------------------------------- size
  function renderSize() {
    const s = measure.measure();
    if (!s) return;
    const off = info.specs?.length;
    const rows = [
      ['Length', metres(s.length), off ? `published ${metres(off / 1000)}` : ''],
      ['Width', metres(s.width), 'including mirrors'],
      ['Height', metres(s.height), ''],
      ['Wheelbase', metres(s.wheelbase), 'axle to axle'],
      ['Front track', metres(s.trackF), 'between the tyre centres'],
      ['Rear track', metres(s.trackR), ''],
      ['Front overhang', metres(s.overF), ''],
      ['Rear overhang', metres(s.overR), ''],
      ['Footprint', `${(s.length * s.width).toFixed(1)} m²`, 'floor it covers'],
    ];
    sizeList.replaceChildren(
      ...rows.flatMap(([k, v, note]) => {
        const dd = el('dd');
        dd.append(el('b', '', v));
        if (note) dd.append(el('small', '', note));
        return [el('dt', '', k), dd];
      }),
    );
    const ratio = s.wheelbase / s.length;
    sizeNote.textContent = `Measured on the 3D model, which is scaled to the real car's length. Its wheelbase is ${Math.round(ratio * 100)}% of its length: a long wheelbase is steadier at speed, a short one turns in more eagerly.`;
  }

  // ---------------------------------------------------------------- the car arrives
  bus.on('car:loaded', (mf) => {
    btn.hidden = false;
    if (info?.id === mf.id) return;
    info = mf;
    sim = null;
    desc = null;
    loading = null;
  });

  // ---------------------------------------------------------------- per frame
  return {
    get active() {
      return !!saved;
    },
    get tab() {
      return tab;
    },
    /** Taps on the canvas go to the tape measure. */
    get measuring() {
      return !!saved && tab === 'size' && measure.show.tape;
    },
    tap(e) {
      const d = measure.tap(e);
      tapeRead.textContent = d == null ? 'Now tap the second point.' : `${metres(d)} between the two points. Tap again to start over.`;
    },
    get sim() {
      return sim;
    },
    get playing() {
      return play;
    },
    open: (t) => {
      if (t) tab = t;
      if (saved) select(tab);
      else state.set('lab', true);
    },
    close: () => state.set('lab', false),
    run: (id) => startRun(RUNS.find((r) => r.id === id)),
    /** Called before car.update each frame; true while a run or pull is moving the car. */
    update(dt) {
      if (!saved) return false;
      if (measureAt && performance.now() >= measureAt) {
        measureAt = 0;
        renderSize();
        invalidate();
      }
      measure.update();
      if (pull) {
        pull.t += dt;
        const from = sim.electric ? 0 : sim.idle;
        const k = Math.min(1, pull.t / PULL_S);
        pull.rpm = from + (sim.limiter - from) * k;
        audio.model.override = { rpm: pull.rpm, gear: 0, speed: 0, throttle: 1, cut: 0 };
        if (k >= 1) stopPull(true);
      }
      if (play) step(dt);
      drawCharts();
      return !!(pull || play);
    },
  };

  /** Repaints the chart on screen only when its live values change. */
  function drawCharts() {
    if (!sim || (tab !== 'dyno' && tab !== 'gears')) return;
    const em = audio.model;
    const live = em.phase !== 'off';
    const rpm = live ? em.rpm : null;
    const gear = live && em.speed > 0.5 ? Math.min(em.gear, sim.gears.length) : 0;
    const sig = `${tab}|${live ? Math.round(rpm / 40) : '-'}|${gear}|${Math.round(em.speed)}|${inspectRpm}|${pull ? 1 : 0}|${dynoCanvas.clientWidth || gearCanvas.clientWidth}`;
    if (sig === drawn) return;
    drawn = sig;
    if (tab === 'dyno') {
      const shown = inspectRpm ?? rpm;
      dynoX = drawDyno(dynoCanvas, sim, { rpm: shown, upTo: pull ? pull.rpm : null });
      if (shown != null && (shown >= sim.idle * 0.9 || sim.electric)) {
        const r = Math.max(sim.electric ? 1 : sim.idle, Math.min(sim.limiter, shown));
        const nm = sim.torque.at(r);
        const kw = powerAt(sim, r) / 1000;
        dynoRead.textContent = `${fmt(Math.round(r / 10) * 10)} rpm: ${fmt(nm)} Nm × ${fmt((r * Math.PI) / 30)} rad/s = ${fmt(kw)} kW (${fmt(kw * 1.35962)} PS)`;
      } else dynoRead.textContent = 'Drag along the chart to read any engine speed, or rev the engine.';
    } else {
      // no live point while parked
      const v = gear ? em.speed : null;
      drawGears(gearCanvas, sim, { v, gear });
      drawForces(forceCanvas, sim, { v, gear });
    }
  }

  function tile(k, v, s) {
    const t = el('div', 'lab-tile');
    t.append(el('span', 'k', k), el('b', 'v', v), el('small', '', s));
    return t;
  }
}

const fmt = (v) => Math.round(v).toLocaleString('en-GB');

function legend(items) {
  const d = el('div', 'lab-legend');
  for (const [color, text, dashed] of items) {
    const s = el('span', dashed ? 'dashed' : '', text);
    s.style.setProperty('--c', color);
    d.append(s);
  }
  return d;
}

function button(text, cls, onClick) {
  const b = el('button', cls, text);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

function el(tag, cls = '', text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
