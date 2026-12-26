import * as THREE from 'three';
import { loadCarInfo } from '../data/carInfo.js';
import { PARTS } from '../data/parts.js';
import { buildTour, buildQuiz } from './content.js';
import { createHighlight } from './highlight.js';
import './learn.css';

/**
 * LEARN MODE (Q, or the Learn button in the top bar): for every car,
 *
 *  - Guided tour: a short walk through the car (layout, engine, inside the engine,
 *    induction, hybrid, gearbox, driveline, cooling, suspension, brakes, cabin,
 *    exploded view). Each stop flies the camera to the part, switches to x-ray or the
 *    exploded view as needed, makes the parts glow and shows a card. Auto-play steps
 *    through on its own.
 *  - Quiz: 10 questions. "What is the glowing part?" asked on the car itself, plus
 *    the car's engineering (engine layout, induction, gearbox, brakes...) and numbers
 *    (0–100, top speed, power, decade). Answers are explained. Best score per car and
 *    finished tours are kept in localStorage (chassis.learn).
 *
 * Everything is written from data each car already has (src/learn/content.js), so a
 * new car gets a tour and a quiz with no extra work. Settings the tour changes
 * (render mode, explode, engine, turntable, isolate, camera view) are put back on exit.
 *
 * Events: emits 'learn:change' { active, mode } (main.js re-frames the camera for
 * the bottom sheet on phones).
 */
const TOUCHED = ['renderMode', 'explode', 'engineRunning', 'turntable', 'isolateSystem', 'driving'];
const AUTO_MS = 11000;
const STORE = 'chassis.learn';

export function createLearn(app, { rig, car, setView }) {
  const { scene, state, bus, parts, device, invalidate } = app;
  const glow = createHighlight({ parts, scene });

  let carInfo = null; // manifest entry from car:loaded
  let spec = null; // from mechanical:built
  let desc = null; // src/data/cars/<id>.json
  let mode = null; // null | 'menu' | 'tour' | 'quiz' | 'done'
  let saved = null; // { state: {}, view }
  let tour = [];
  let stop = 0;
  let quiz = [];
  let q = 0;
  let score = 0;
  let picked = null;
  let auto = null;
  let refocus = null;

  // ---------------------------------------------------------------- DOM
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn learn-btn';
  btn.hidden = true;
  btn.setAttribute('aria-haspopup', 'dialog');
  btn.setAttribute('aria-label', 'Learn: guided tour and quiz');
  btn.title = 'Learn: guided tour and quiz (Q)';
  btn.innerHTML =
    '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c2 2 10 2 12 0v-5"/><path d="M22 9v6"/></svg><span>Learn</span>';
  const topbar = document.querySelector('.topbar');
  const anchor = topbar.querySelector('.print-btn') ?? topbar.querySelector('.about-btn');
  if (anchor) anchor.after(btn);
  else topbar.append(btn);

  const card = document.createElement('article');
  card.className = 'learn-card';
  card.hidden = true;
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', 'Learn');
  card.setAttribute('aria-live', 'polite');
  document.body.append(card);

  // ---------------------------------------------------------------- progress
  function store() {
    try {
      return JSON.parse(localStorage.getItem(STORE)) ?? { tours: {}, quiz: {} };
    } catch {
      return { tours: {}, quiz: {} };
    }
  }
  function save(fn) {
    const s = store();
    fn(s);
    try {
      localStorage.setItem(STORE, JSON.stringify(s));
    } catch {}
  }

  // ---------------------------------------------------------------- data
  function present() {
    const set = new Set();
    for (const o of parts.items) if (PARTS[o.userData.partId]) set.add(o.userData.partId);
    return set;
  }
  function ctx() {
    return { id: carInfo?.id, spec, info: desc, present: present(), carName: desc?.name ?? carInfo?.name };
  }

  // ---------------------------------------------------------------- staging
  function begin() {
    if (saved) return;
    saved = { state: Object.fromEntries(TOUCHED.map((k) => [k, state.get(k)])), view: rig.current };
    bus.emit('part:select', null);
    for (const sel of ['.car-card:not([hidden]) .info-close', '.print-card:not([hidden]) .info-close']) document.querySelector(sel)?.click();
    document.querySelector('.panel.sheet:not(.collapsed)')?.classList.add('collapsed');
    state.set('turntable', false);
    state.set('driving', false);
    state.set('isolateSystem', 'all');
    document.body.classList.add('learning');
    bus.emit('learn:change', { active: true, mode });
  }

  function end() {
    stopAuto();
    clearTimeout(refocus);
    glow.clear();
    if (saved) {
      for (const [k, v] of Object.entries(saved.state)) state.set(k, v);
      setView(saved.view === 'cabin' || !saved.view ? 'exterior' : saved.view);
      saved = null;
    }
    document.body.classList.remove('learning');
    bus.emit('learn:change', { active: false, mode: null });
    invalidate();
  }

  /** Puts the scene in the shape a tour stop or quiz question asks for. */
  function stage(s) {
    clearTimeout(refocus);
    const wasExploded = state.get('explode');
    state.set('renderMode', s.mode ?? 'xray');
    state.set('explode', s.explode ?? 0);
    state.set('engineRunning', !!s.engine);
    glow.set(s.glow ?? []);
    if (s.view) {
      if (rig.inspecting || rig.current !== s.view || s.view === 'cabin') setView(s.view);
    } else if (s.focus?.length) {
      state.set('hoist', 0); // a camera preset (underbody) may have lifted the car
      look(s);
      // the exploded view and the hoist move parts for ~1 s: frame them again where they end up
      if ((s.explode ?? 0) > 0 || wasExploded > 0.01 || car.anchors.root.position.y > 0.01) {
        const token = s;
        refocus = setTimeout(() => current() === token && look(s), 1300);
      }
    }
    invalidate();
  }

  function current() {
    return mode === 'tour' ? tour[stop] : mode === 'quiz' ? quiz[q] : null;
  }

  const _q = new THREE.Quaternion();
  function look(s) {
    const root = car.anchors.root;
    root.updateMatrixWorld(true);
    const dir = new THREE.Vector3(...(s.dir ?? [0.75, 0.5, 0.6])).applyQuaternion(root.getWorldQuaternion(_q)).normalize();
    const box = new THREE.Box3();
    if (s.focus[0] === '__car') box.setFromObject(car.anchors.body);
    else {
      // several instances (four brake discs): the one on the camera's side
      const list = parts.byId(s.focus[0]);
      if (!list.length) return;
      const mid = new THREE.Box3().setFromObject(car.anchors.body).getCenter(new THREE.Vector3());
      let best = -Infinity;
      for (const o of list) {
        const b = new THREE.Box3().setFromObject(o);
        if (b.isEmpty()) continue;
        const d = b.getCenter(new THREE.Vector3()).sub(mid).dot(dir);
        if (d > best) {
          best = d;
          box.copy(b);
        }
      }
      if (box.isEmpty()) return;
    }
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const portrait = device?.touch && window.innerHeight > window.innerWidth;
    rig.focus(sphere.center, sphere.radius, { autoRotate: false, fit: (s.fit ?? 1.6) * (portrait ? 1.1 : 1), dir });
  }

  // ---------------------------------------------------------------- render helpers
  function h(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }
  function button(text, cls, fn, label) {
    const b = h('button', `btn ${cls ?? ''}`.trim(), text);
    b.type = 'button';
    if (label) b.setAttribute('aria-label', label);
    b.addEventListener('click', fn);
    return b;
  }
  function head(kicker, title) {
    const hd = h('header', 'learn-head');
    hd.append(h('span', 'learn-kicker', kicker), h('h2', 'learn-title', title), button('×', 'info-close', close, 'Close'));
    return hd;
  }
  function factList(rows) {
    const dl = h('dl', 'learn-facts');
    for (const [k, v] of rows ?? []) {
      const d = h('div');
      d.append(h('dt', '', k), h('dd', '', v));
      dl.append(d);
    }
    return dl;
  }
  function dots(n, i, onPick) {
    const row = h('div', 'learn-dots');
    for (let k = 0; k < n; k++) {
      const d = button('', k === i ? 'on' : k < i ? 'past' : '', () => onPick(k), `Stop ${k + 1}`);
      row.append(d);
    }
    return row;
  }

  // ---------------------------------------------------------------- menu
  function showMenu() {
    stopAuto();
    if (saved) end();
    mode = 'menu';
    const s = store();
    const id = carInfo?.id;
    const best = s.quiz[id];
    const name = desc?.name ?? carInfo?.name ?? 'this car';
    card.replaceChildren(head('Learn', name));
    const body = h('div', 'learn-body');
    const t = buildTour(ctx());
    const tourBtn = h('button', 'learn-choice');
    tourBtn.type = 'button';
    tourBtn.append(h('strong', '', `Guided tour${s.tours[id] ? '  ✓' : ''}`), h('span', '', `${t.length} stops: layout, engine, gearbox, suspension, brakes and more. The camera takes you to each part.`));
    tourBtn.addEventListener('click', startTour);
    const quizBtn = h('button', 'learn-choice');
    quizBtn.type = 'button';
    quizBtn.append(h('strong', '', `Quiz${best != null ? `  ·  best ${best}/10` : ''}`), h('span', '', 'Ten questions: name the glowing part, then the engineering and the numbers of this car.'));
    quizBtn.addEventListener('click', startQuiz);
    body.append(tourBtn, quizBtn);
    const toured = Object.keys(s.tours).length;
    const passed = Object.values(s.quiz).filter((v) => v >= 7).length;
    if (toured || passed) body.append(h('p', 'learn-progress', `Your progress: ${toured} car${toured === 1 ? '' : 's'} toured · ${passed} quiz${passed === 1 ? '' : 'zes'} passed (7/10 or better)`));
    card.append(body);
    show();
  }

  // ---------------------------------------------------------------- tour
  function startTour() {
    tour = buildTour(ctx());
    stop = 0;
    mode = 'tour';
    begin();
    goStop(0);
  }

  function goStop(i) {
    stop = Math.max(0, Math.min(tour.length - 1, i));
    const s = tour[stop];
    stage(s);
    card.replaceChildren(head(`${s.kicker} · ${stop + 1}/${tour.length}`, s.title));
    const body = h('div', 'learn-body');
    for (const p of s.text) if (p) body.append(h('p', 'learn-text', p));
    if (s.facts?.length) body.append(factList(s.facts));
    const foot = h('footer', 'learn-bar');
    const last = stop === tour.length - 1;
    foot.append(
      button('‹', 'learn-prev', () => goStop(stop - 1), 'Previous stop'),
      button(auto ? '❚❚' : '▶', `learn-auto${auto ? ' on' : ''}`, toggleAuto, auto ? 'Pause' : 'Auto-play'),
      dots(tour.length, stop, (k) => {
        stopAuto();
        goStop(k);
      }),
      last ? button('Finish', 'learn-next primary', finishTour) : button('›', 'learn-next primary', () => goStop(stop + 1), 'Next stop'),
    );
    foot.querySelector('.learn-prev').disabled = stop === 0;
    card.append(body, foot);
    if (last) {
      stopAuto();
      save((st) => (st.tours[carInfo.id] = true));
    }
    show();
  }

  function finishTour() {
    save((st) => (st.tours[carInfo.id] = true));
    showMenu();
  }

  function toggleAuto() {
    if (auto) stopAuto();
    else auto = setInterval(() => (stop < tour.length - 1 ? goStop(stop + 1) : stopAuto()), AUTO_MS);
    if (mode === 'tour') goStop(stop);
  }
  function stopAuto() {
    clearInterval(auto);
    auto = null;
  }

  // ---------------------------------------------------------------- quiz
  function startQuiz() {
    quiz = buildQuiz(ctx());
    q = 0;
    score = 0;
    mode = 'quiz';
    begin();
    ask();
  }

  function ask() {
    picked = null;
    const s = quiz[q];
    // part questions are asked on the car (x-ray, part glowing); the rest on the whole car
    stage(s.focus ? { ...s, mode: 'xray', fit: 2.6, dir: [0.7, 0.75, 0.75] } : { mode: 'realistic', view: q === 0 || quiz[q - 1]?.focus ? 'exterior' : null });
    renderQuestion();
  }

  function renderQuestion() {
    const s = quiz[q];
    card.replaceChildren(head(`Quiz · question ${q + 1} of ${quiz.length} · score ${score}`, s.prompt));
    const body = h('div', 'learn-body');
    const list = h('div', 'learn-options');
    s.options.forEach((o, i) => {
      const b = button(o, 'learn-option', () => answer(i));
      if (picked != null) {
        b.disabled = true;
        if (i === s.answer) b.classList.add('right');
        else if (i === picked) b.classList.add('wrong');
      }
      list.append(b);
    });
    body.append(list);
    if (picked != null) {
      const ok = picked === s.answer;
      const ex = h('div', `learn-explain ${ok ? 'ok' : 'no'}`);
      ex.append(h('strong', '', ok ? 'Correct.' : `Not quite: ${s.options[s.answer]}.`), h('p', '', s.explain ?? ''));
      body.append(ex);
    }
    const foot = h('footer', 'learn-bar');
    foot.append(h('span', 'learn-score', `${score} / ${quiz.length}`));
    if (picked != null) foot.append(button(q === quiz.length - 1 ? 'See result' : 'Next question', 'learn-next primary', next));
    card.append(body, foot);
    show();
    if (picked != null) {
      foot.querySelector('.learn-next')?.focus({ preventScroll: true });
      body.querySelector('.learn-explain')?.scrollIntoView({ block: 'nearest' }); // phones: the answer is below the fold
    }
  }

  function answer(i) {
    if (picked != null) return;
    picked = i;
    if (i === quiz[q].answer) score++;
    renderQuestion();
  }

  function next() {
    if (q < quiz.length - 1) {
      q++;
      ask();
      return;
    }
    mode = 'done';
    const id = carInfo.id;
    const prev = store().quiz[id];
    save((st) => (st.quiz[id] = Math.max(st.quiz[id] ?? 0, score)));
    glow.clear();
    stage({ mode: 'realistic', view: 'exterior' });
    const n = quiz.length;
    const verdict = score === n ? 'Perfect score.' : score >= n * 0.7 ? 'Well done: that is a pass.' : score >= n * 0.4 ? 'Good start. The guided tour covers every answer.' : 'Take the guided tour, then try again.';
    card.replaceChildren(head('Quiz result', `${score} / ${n}`));
    const body = h('div', 'learn-body');
    body.append(h('p', 'learn-text', verdict));
    if (prev != null && score > prev) body.append(h('p', 'learn-text', `New best for this car (was ${prev}/10).`));
    const foot = h('footer', 'learn-bar');
    foot.append(button('Try again', '', startQuiz), button('Guided tour', '', startTour), button('Done', 'primary', close));
    card.append(body, foot);
    show();
  }

  // ---------------------------------------------------------------- open / close
  function show() {
    card.hidden = false;
    btn.classList.add('active');
    invalidate();
  }
  function close() {
    end();
    mode = null;
    card.hidden = true;
    btn.classList.remove('active');
  }
  function toggle() {
    if (!spec || !carInfo) return;
    if (card.hidden) showMenu();
    else close();
  }

  btn.addEventListener('click', toggle);
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    if (e.key === 'q' || e.key === 'Q') toggle();
    else if (e.key === 'Escape' && !card.hidden && !document.querySelector('.info-card:not([hidden])')) close();
    else if (mode === 'tour' && !document.querySelector('.info-card:not([hidden])')) {
      if (e.key === 'ArrowRight') goStop(stop + 1);
      else if (e.key === 'ArrowLeft') goStop(stop - 1);
    } else if (mode === 'quiz' && picked != null && e.key === 'Enter') next();
  });

  // a tap on the car during a "what is this part" question would give the answer away
  bus.on('part:select', (sel) => {
    if (sel && mode === 'quiz' && picked == null && quiz[q]?.focus) queueMicrotask(() => bus.emit('part:select', null));
  });
  // the user grabbed a camera preset: stop auto-play, keep the card
  bus.on('view:change', () => stopAuto());

  // mechanical:built can arrive before or after car:loaded (mechanical.js builds inside
  // its own car:loaded handler): keep both and match them by car id
  let built = null; // { id, spec }
  function ready() {
    spec = built && carInfo && (built.id == null || built.id === carInfo.id) ? built.spec : null;
    btn.hidden = !spec;
  }
  bus.on('car:loaded', (info) => {
    if (carInfo?.id === info.id) return; // second detail level of the same car
    if (!card.hidden) close();
    carInfo = info;
    desc = null;
    ready();
    loadCarInfo(info.id).then((d) => {
      if (carInfo?.id === info.id) desc = d;
    });
  });
  bus.on('mechanical:built', (m) => {
    built = { id: m?.id, spec: m?.spec };
    ready();
  });

  return {
    /** call before rendering */
    update() {
      glow.update();
    },
    get active() {
      return !!saved;
    },
    open: showMenu,
    startTour,
    startQuiz,
    goStop: (i) => goStop(i),
    answer: (i) => answer(i),
    next: () => next(),
  };
}
