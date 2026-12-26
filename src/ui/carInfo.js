import { loadCarInfo, SPEC_FIELDS } from '../data/carInfo.js';
import './carInfo.css';

/**
 * "About this car": a button next to the car picker opens a card with the current
 * car's story and numbers (src/data/cars/<id>.json, falling back to the manifest's
 * specs for a car that has no description yet). Side card on desktop, bottom sheet
 * on phones. Shown once automatically per car the first time it is picked
 * (remembered per browser), so the description is discovered without hunting.
 */
export function createCarInfo(topbar, loadManifest, { bus, device }) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn about-btn';
  btn.setAttribute('aria-haspopup', 'dialog');
  btn.setAttribute('aria-label', 'About this car');
  btn.title = 'About this car (C)';
  btn.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 10.5v6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="7.3" r="1.25" fill="currentColor"/></svg><span>About</span>';
  const picker = topbar.querySelector('.car-picker');
  if (picker) picker.after(btn);
  else topbar.append(btn);

  const card = document.createElement('article');
  card.className = 'car-card';
  card.hidden = true;
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', 'About this car');
  document.body.append(card);

  let filledFor = null;
  let entry = null;

  async function fill() {
    if (!entry || filledFor === entry.id) return;
    filledFor = entry.id;
    const data = (await loadCarInfo(entry.id)) ?? fromManifest(entry);
    render(data);
  }

  function render(d) {
    card.replaceChildren();
    const close = h('button', 'info-close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', () => toggle(false));
    const head = h('header', 'car-head');
    head.append(
      h('span', 'car-kicker', [d.maker, d.country, d.years].filter(Boolean).join(' · ')),
      h('h2', 'car-title', d.name),
      ...(d.class ? [h('span', 'car-class', d.class)] : []),
      ...(d.tagline ? [h('p', 'car-tagline', d.tagline)] : []),
      close,
    );
    const body = h('div', 'car-body');
    const tiles = h('dl', 'car-specs');
    for (const [k, label] of SPEC_FIELDS) {
      const v = d.specs?.[k];
      if (!v) continue;
      const t = h('div', `car-spec car-spec-${k}`);
      t.append(h('dt', '', label), h('dd', '', v));
      tiles.append(t);
    }
    body.append(tiles);
    if (d.history?.length) body.append(section('History', ...d.history.map((p) => h('p', '', p))));
    if (d.highlights?.length) {
      const ul = h('ul', 'car-list');
      for (const x of d.highlights) ul.append(h('li', '', x));
      body.append(section('Engineering highlights', ul));
    }
    if (d.facts?.length) {
      const s = section('Did you know?', ...d.facts.map((p) => h('p', '', p)));
      s.classList.add('car-facts');
      body.append(s);
    }
    if (d.note) body.append(h('p', 'car-note', d.note));
    card.append(head, body);
  }

  function section(title, ...children) {
    const s = h('section', 'car-sec');
    s.append(h('h3', '', title), ...children);
    return s;
  }

  function toggle(open = card.hidden) {
    card.hidden = !open;
    btn.classList.toggle('active', open);
    if (open) {
      fill();
      // one dialog at a time on small screens
      document.querySelector('.credits-card:not([hidden])')?.setAttribute('hidden', '');
      if (device?.phone) document.querySelector('.panel.sheet:not(.collapsed)')?.classList.add('collapsed');
    }
  }

  btn.addEventListener('click', () => toggle());
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    if (e.key === 'Escape' && !card.hidden) toggle(false);
    else if (e.key === 'c' || e.key === 'C') toggle();
  });
  // a part card and the car card would stack on a phone: the newest wins
  bus.on('part:select', (sel) => {
    if (sel && device?.touch && !card.hidden) toggle(false);
  });

  bus.on('car:loaded', (info) => {
    entry = info;
    filledFor = null;
    if (!card.hidden) fill();
    // first visit to this car: open the card once
    const key = `chassis.about.${info.id}`;
    let seen = true;
    try {
      seen = localStorage.getItem(key) === '1';
      localStorage.setItem(key, '1');
    } catch {
      /* private mode: just don't auto-open */
    }
    if (!seen && !device?.phone) toggle(true);
  });
  // in case car:loaded fired before this module (it is async, so normally not)
  loadManifest().then((m) => {
    if (entry) return;
    const id = new URLSearchParams(location.search).get('car') || m.default;
    entry = m.cars.find((c) => c.id === id) ?? null;
  });
}

/** A card from the manifest alone, for cars whose description file is still missing. */
function fromManifest(e) {
  const s = e.specs ?? {};
  return {
    name: e.name,
    maker: e.name.split(' ')[0],
    class: e.class,
    specs: {
      power: s.power,
      engine: s.engine,
      layout: s.layout,
      weight: s.weight ? `${s.weight} kg` : undefined,
    },
    note: 'A full description for this car has not been written yet.',
  };
}

function h(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
}
