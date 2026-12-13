import { loadCarInfo } from '../data/carInfo.js';
import './carHub.css';

/**
 * Car hub: the garage's car-selection drawer. It slides in from the left side of
 * the screen and shows every car in public/cars/manifest.json as a card with a
 * picture, grouped by maker, with search, class filters, brand and era pickers and
 * sorting.
 *
 * Ways in: the "Cars" tab on the left edge, the car name in the top bar, a swipe in
 * from the left edge on touch screens, or the G key. Esc, the × button, a tap
 * outside or a swipe to the left closes it.
 *
 * Landing page: opened with no ?car= in the URL, the hub is the first screen. It
 * fills the window over the empty garage, cannot be closed, and offers "Continue
 * with <last car>" for returning visitors. No car loads until one is picked.
 *
 * Picking a car reloads the page with ?car=<id>: each car is a large model, and a
 * fresh page frees the previous car's GPU memory completely (important on the Pi).
 *
 * Cost: plain DOM, built the first time it opens. Thumbnails are small pre-rendered
 * WebP files (public/cars/<id>/thumb.webp, made by `npm run car:thumbs`), loaded
 * lazily as cards scroll into view. Nothing here touches WebGL.
 */
const BASE = import.meta.env?.BASE_URL ?? '/';

/** Class filter chips: label + test on the manifest's `class`. */
const CLASSES = [
  ['all', 'All', () => true],
  ['hyper', 'Hypercars', (c) => /hypercar/i.test(c)],
  ['super', 'Supercars', (c) => /supercar/i.test(c)],
  ['sports', 'Sports cars', (c) => /sports|coupé|coupe/i.test(c)],
  ['gt', 'GT & muscle', (c) => /grand tourer|muscle/i.test(c)],
  ['race', 'Race & rally', (c) => /rally|race car|racing car|le mans|formula|single-seater|group c/i.test(c)],
];
const SORTS = [
  ['brand', 'Brand'],
  ['power', 'Power'],
  ['name', 'A–Z'],
];
/** Era picker buckets, by the first year in the description's `years`. */
const ERAS = [
  ['classic', 'Before 1990', (y) => y < 1990],
  ['90s', '1990s', (y) => y >= 1990 && y < 2000],
  ['00s', '2000s', (y) => y >= 2000 && y < 2010],
  ['10s', '2010s', (y) => y >= 2010 && y < 2020],
  ['20s', '2020s', (y) => y >= 2020],
];
const MULTI_WORD_MAKERS = ['Aston Martin', 'Alfa Romeo', 'Land Rover', 'Mercedes-AMG', 'Rolls-Royce'];

export function createCarHub(topbar, loadManifest, { device, landing = false } = {}) {
  const current = new URLSearchParams(location.search).get('car');
  let cars = null; // normalised manifest entries
  let currentId = current;
  let filter = 'all';
  let brand = '';
  let era = '';
  let sort = 'brand';
  let query = '';
  let built = false;

  // ---------- top bar button (keeps the .car-picker class: other modules place themselves after it) ----------
  const openBtn = h('button', 'car-picker');
  openBtn.type = 'button';
  openBtn.setAttribute('aria-haspopup', 'dialog');
  openBtn.setAttribute('aria-label', 'Choose a car');
  openBtn.innerHTML = `${ICON_GRID}<span class="car-picker-text"><small>Car</small><b>…</b></span>${ICON_CHEVRON}`;
  topbar.append(openBtn);

  // ---------- left-edge tab ----------
  const tab = h('button', 'hub-tab');
  tab.type = 'button';
  tab.setAttribute('aria-label', 'Open the car hub');
  tab.innerHTML = `${ICON_GRID}<span>Cars</span>`;
  document.body.append(tab);

  // ---------- drawer ----------
  const scrim = h('div', 'hub-scrim');
  const hub = h('aside', 'hub');
  hub.setAttribute('role', 'dialog');
  hub.setAttribute('aria-label', 'Car hub');
  hub.setAttribute('aria-hidden', 'true');
  hub.inert = true;
  document.body.append(scrim, hub);

  const head = h('header', 'hub-head');
  const titleWrap = h('div', 'hub-title');
  const count = h('small', 'hub-count', '');
  titleWrap.append(
    h('span', 'hub-kicker', landing ? 'Chassis Lab · Vehicle anatomy explorer' : 'Garage'),
    h('h2', '', landing ? 'Choose a car to explore' : 'Choose a car'),
    count,
  );
  if (landing) {
    titleWrap.append(
      h('p', 'hub-intro', 'Open the doors, sit in the cabin, explode it into parts, start the engine. Pick a car to load it into the garage.'),
    );
  }
  const close = h('button', 'hub-close', '×');
  close.type = 'button';
  close.setAttribute('aria-label', 'Close the car hub');
  head.append(titleWrap);
  if (!landing) head.append(close);
  // returning visitors: one tap back to the car they looked at last
  let last = null;
  try {
    last = landing ? localStorage.getItem('chassis.lastCar') : null;
  } catch {}
  const resume = h('button', 'hub-resume');
  resume.type = 'button';
  resume.hidden = true;
  titleWrap.append(resume);

  const search = document.createElement('input');
  search.type = 'search';
  search.className = 'hub-search';
  search.placeholder = 'Search make, model, engine…';
  search.setAttribute('aria-label', 'Search cars');
  search.autocomplete = 'off';
  search.spellcheck = false;

  const chips = h('div', 'hub-chips');
  chips.setAttribute('role', 'group');
  chips.setAttribute('aria-label', 'Filter by class');
  const sortSeg = h('div', 'hub-sort');
  sortSeg.setAttribute('role', 'group');
  sortSeg.setAttribute('aria-label', 'Sort');
  sortSeg.append(h('span', '', 'Sort'));
  const brandSel = select('Brand', 'All brands');
  const eraSel = select('Era', 'All eras');
  eraSel.disabled = true; // filled once the description files (years) have loaded
  const pickers = h('div', 'hub-pickers');
  pickers.append(brandSel.parentElement, eraSel.parentElement);
  const tools = h('div', 'hub-tools');
  tools.append(chips, pickers, sortSeg);

  const list = h('div', 'hub-list');
  const empty = h('p', 'hub-empty', 'No car matches.');
  empty.hidden = true;
  hub.append(head, search, tools, list, empty);

  // ---------- data ----------
  const ready = loadManifest()
    .then((manifest) => {
      if (!landing) currentId ??= manifest.default;
      cars = manifest.cars.filter((c) => c.file).map(normalise);
      const cur = cars.find((c) => c.id === currentId);
      openBtn.querySelector('b').textContent = cur?.name ?? 'Choose a car';
      count.textContent = `${cars.length} cars`;
      const lastCar = last && cars.find((c) => c.id === last);
      if (lastCar) {
        resume.innerHTML = `<span>Continue with</span><b></b>${ICON_CHEVRON}`;
        resume.querySelector('b').textContent = lastCar.name;
        resume.hidden = false;
        resume.addEventListener('click', () => pick(lastCar, resume));
      }
      return cars;
    })
    .catch((err) => {
      console.warn('[carHub] manifest', err);
      openBtn.querySelector('b').textContent = 'Choose a car';
      return [];
    });

  function normalise(c) {
    const maker = MULTI_WORD_MAKERS.find((m) => c.name.startsWith(`${m} `)) ?? c.name.split(' ')[0];
    const ps = Number(/([\d,]+)\s*PS/.exec(c.specs?.power ?? '')?.[1]?.replace(/,/g, '')) || 0;
    return {
      id: c.id,
      name: c.name,
      maker,
      model: c.name.slice(maker.length).trim() || c.name,
      cls: c.class ?? '',
      ps,
      engine: c.specs?.engine ?? '',
      layout: c.specs?.layout ?? '',
      years: '',
      year: 0,
      sprint: '',
      search: `${c.name} ${c.class ?? ''} ${c.specs?.engine ?? ''} ${c.specs?.layout ?? ''}`.toLowerCase(),
    };
  }

  /** Years and 0–100 time come from the per-car description files (code-split, tiny). */
  function enrich() {
    const loads = cars.map((car) =>
      loadCarInfo(car.id).then((d) => {
        if (!d) return;
        car.years = d.years ?? '';
        car.year = Number(/\b(19|20)\d\d\b/.exec(car.years)?.[0]) || 0;
        car.sprint = (d.specs?.zeroTo100 ?? '').replace(/^about\s+/i, '~').replace(/\s*\(.*\)$/, '');
        car.search += ` ${d.maker ?? ''} ${d.years ?? ''}`.toLowerCase();
        const card = list.querySelector(`[data-id="${car.id}"]`);
        if (card) fillMeta(card, car);
      }),
    );
    Promise.allSettled(loads).then(() => {
      for (const [id, label, test] of ERAS) {
        const n = cars.filter((c) => c.year && test(c.year)).length;
        if (n) eraSel.append(new Option(`${label} (${n})`, id));
      }
      eraSel.disabled = eraSel.options.length < 2;
      if (era) render();
    });
  }

  /** A labelled native <select> (the phone's own picker on touch screens). */
  function select(label, allText) {
    const wrap = h('label', 'hub-picker');
    wrap.append(h('span', '', label));
    const sel = document.createElement('select');
    sel.append(new Option(allText, ''));
    sel.setAttribute('aria-label', `Filter by ${label.toLowerCase()}`);
    wrap.append(sel);
    return sel;
  }

  // ---------- render ----------
  function build() {
    if (built) return;
    built = true;
    for (const [id, label, test] of CLASSES) {
      const b = h('button', 'hub-chip', label);
      b.type = 'button';
      b.dataset.filter = id;
      const n = id === 'all' ? cars.length : cars.filter((c) => test(c.cls)).length;
      if (!n) continue;
      b.append(h('i', '', String(n)));
      b.addEventListener('click', () => {
        filter = id;
        render();
      });
      chips.append(b);
    }
    const makers = [...new Set(cars.map((c) => c.maker))].sort((a, b) => a.localeCompare(b));
    for (const m of makers) brandSel.append(new Option(`${m} (${cars.filter((c) => c.maker === m).length})`, m));
    brandSel.addEventListener('change', () => {
      brand = brandSel.value;
      render();
    });
    eraSel.addEventListener('change', () => {
      era = eraSel.value;
      render();
    });
    for (const [id, label] of SORTS) {
      const b = h('button', '', label);
      b.type = 'button';
      b.dataset.sort = id;
      b.addEventListener('click', () => {
        sort = id;
        render();
      });
      sortSeg.append(b);
    }
    render();
    enrich();
  }

  function render() {
    for (const b of chips.children) b.classList.toggle('active', b.dataset.filter === filter);
    for (const b of sortSeg.querySelectorAll('button')) b.classList.toggle('active', b.dataset.sort === sort);
    const test = CLASSES.find(([id]) => id === filter)[2];
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const inEra = ERAS.find(([id]) => id === era)?.[2];
    const shown = cars.filter(
      (c) =>
        test(c.cls) &&
        (!brand || c.maker === brand) &&
        (!inEra || (c.year && inEra(c.year))) &&
        words.every((w) => c.search.includes(w)),
    );
    for (const sel of [brandSel, eraSel]) sel.parentElement.classList.toggle('active', !!sel.value);
    const byName = (a, b) => a.name.localeCompare(b.name);
    list.replaceChildren();
    empty.hidden = shown.length > 0;
    if (sort === 'brand') {
      const makers = [...new Set(shown.map((c) => c.maker))].sort((a, b) => a.localeCompare(b));
      for (const m of makers) {
        const group = shown.filter((c) => c.maker === m).sort(byName);
        const sec = h('section', 'hub-group');
        const gh = h('h3', '', m);
        gh.append(h('i', '', String(group.length)));
        const grid = h('div', 'hub-grid');
        grid.style.setProperty('--n', String(group.length)); // landing page: groups flow side by side
        for (const c of group) grid.append(card(c));
        sec.append(gh, grid);
        list.append(sec);
      }
    } else {
      const grid = h('div', 'hub-grid');
      for (const c of shown.sort(sort === 'power' ? (a, b) => b.ps - a.ps || byName(a, b) : byName)) grid.append(card(c));
      list.append(grid);
    }
  }

  function card(c) {
    const el = h('button', 'hub-card');
    el.type = 'button';
    el.dataset.id = c.id;
    const isCurrent = c.id === currentId;
    el.classList.toggle('current', isCurrent);
    if (isCurrent) el.setAttribute('aria-current', 'true');
    el.setAttribute('aria-label', `${c.name}${isCurrent ? ' (showing now)' : ''}`);

    const pic = h('span', 'hub-pic');
    const img = document.createElement('img');
    img.loading = 'lazy';
    img.decoding = 'async';
    img.alt = '';
    img.width = 480;
    img.height = 270;
    img.src = `${BASE}cars/${c.id}/thumb.webp`;
    img.addEventListener('error', () => pic.classList.add('missing'), { once: true });
    pic.append(img);
    if (isCurrent) pic.append(h('span', 'hub-badge', 'Viewing'));

    const txt = h('span', 'hub-text');
    txt.append(h('span', 'hub-maker', c.maker), h('span', 'hub-name', c.model));
    const meta = h('span', 'hub-meta');
    txt.append(meta);
    el.append(pic, txt);
    fillMeta(el, c);
    el.addEventListener('click', () => pick(c, el));
    return el;
  }

  function fillMeta(el, c) {
    const meta = el.querySelector('.hub-meta');
    meta.replaceChildren();
    if (c.ps) meta.append(stat(`${c.ps.toLocaleString('en')}`, 'PS'));
    if (c.sprint) meta.append(stat(c.sprint, '0–100'));
    if (c.years) meta.append(stat(c.years.replace(/–present$/, '–'), ''));
    el.title = [c.name, c.cls, c.engine].filter(Boolean).join(' · ');
  }

  function stat(v, unit) {
    const s = h('span', 'hub-stat', v);
    if (unit) s.append(h('small', '', unit));
    return s;
  }

  function pick(c, el) {
    if (c.id === currentId) return toggle(false);
    el.classList.add('loading');
    hub.classList.add('busy');
    const url = new URL(location.href);
    url.searchParams.set('car', c.id);
    location.assign(url);
  }

  // ---------- open / close ----------
  let isOpen = false;
  async function toggle(open = !isOpen) {
    if (open === isOpen || (landing && !open)) return;
    isOpen = open;
    if (open) {
      await ready;
      build();
    }
    document.body.classList.toggle('hub-open', open);
    document.body.classList.toggle('landing', landing);
    hub.inert = !open;
    hub.setAttribute('aria-hidden', String(!open));
    openBtn.setAttribute('aria-expanded', String(open));
    tab.setAttribute('aria-expanded', String(open));
    if (open) {
      // keyboard users land in the search box; on touch that would pop the keyboard up
      if (!device?.touch && !landing) setTimeout(() => search.focus({ preventScroll: true }), 60);
      list.querySelector('.hub-card.current')?.scrollIntoView({ block: 'center' });
    } else if (hub.contains(document.activeElement)) {
      document.activeElement.blur();
    }
  }

  openBtn.addEventListener('click', () => toggle());
  tab.addEventListener('click', () => toggle(true));
  close.addEventListener('click', () => toggle(false));
  scrim.addEventListener('click', () => toggle(false));
  search.addEventListener('input', () => {
    query = search.value;
    render();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen && !landing) {
      e.stopPropagation();
      toggle(false);
      return;
    }
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
    if ((e.key === 'g' || e.key === 'G') && !e.ctrlKey && !e.metaKey && !e.altKey) toggle();
  }, true);

  // ---------- touch: swipe in from the left edge, swipe the drawer back out ----------
  let swipe = null;
  window.addEventListener(
    'touchstart',
    (e) => {
      const t = e.touches[0];
      if (e.touches.length !== 1) return (swipe = null);
      const fromEdge = !isOpen && t.clientX < 28;
      const onHub = isOpen && (hub.contains(e.target) || scrim.contains(e.target));
      swipe = fromEdge || onHub ? { x: t.clientX, y: t.clientY, open: !isOpen } : null;
    },
    { passive: true },
  );
  window.addEventListener(
    'touchmove',
    (e) => {
      if (!swipe) return;
      const t = e.touches[0];
      const dx = t.clientX - swipe.x;
      const dy = t.clientY - swipe.y;
      if (Math.abs(dy) > 40 && Math.abs(dy) > Math.abs(dx)) return (swipe = null); // scrolling the list
      if (swipe.open && dx > 56) {
        swipe = null;
        toggle(true);
      } else if (!swipe.open && dx < -70) {
        swipe = null;
        toggle(false);
      }
    },
    { passive: true },
  );
  window.addEventListener('touchend', () => (swipe = null), { passive: true });

  return { open: () => toggle(true), close: () => toggle(false), toggle: () => toggle() };
}

function h(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
}

const ICON_GRID =
  '<svg class="ico" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
const ICON_CHEVRON =
  '<svg class="chev" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
