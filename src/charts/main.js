import '../styles.css';
import '../ui/labLinks.css';
import './charts.css';
import { labNav, compareUrl, garageUrl, lastCar } from '../ui/labLinks.js';
import { loadLineup, GROUPS, ERAS } from '../data/lineup.js';
import { METRICS, METRIC, fmt } from '../data/specs.js';

/**
 * SPEC CHARTS — charts.html. Power, torque, power to weight, 0–100, top speed and
 * weight across the whole lineup: a ranking, a scatter plot of any two specs, and
 * a sortable table. No WebGL and no car models on this page, so it is light on
 * the Pi and on phones.
 *
 * URL: ?car=<id> highlights a car (default: the last car opened in the garage),
 *      ?view=rank|scatter|table, ?metric=<key>, ?x=<key>&y=<key>.
 */

const RANK_METRICS = METRICS.filter((m) => m.key !== 'year');
const FUELS = ['Petrol', 'Hybrid', 'Electric'];
const DRIVES = ['RWD', 'AWD', 'FWD'];
// categorical colour follows the fuel type, plus a shape so colour is never alone
const FUEL_STYLE = {
  Petrol: { color: '#338ced', shape: 'circle' },
  Hybrid: { color: '#e76624', shape: 'diamond' },
  Electric: { color: '#00a888', shape: 'triangle' },
};

const params = new URLSearchParams(location.search);
const ui = {
  view: ['rank', 'scatter', 'table'].includes(params.get('view')) ? params.get('view') : 'rank',
  metric: METRIC[params.get('metric')] && params.get('metric') !== 'year' ? params.get('metric') : 'power',
  x: METRIC[params.get('x')] ? params.get('x') : 'weight',
  y: METRIC[params.get('y')] ? params.get('y') : 'power',
  group: '',
  fuel: '',
  drive: '',
  era: '',
  sortKey: 'power',
  sortDir: -1,
  selected: params.get('car') || lastCar(),
};

main();

async function main() {
  const root = document.querySelector('.charts');
  let lineup;
  let previous = null; // the car picked before the current one: "Compare with …"
  try {
    lineup = await loadLineup();
  } catch (err) {
    console.error(err);
    root.querySelector('.charts-loading').textContent = 'Could not load the lineup. Check the browser console.';
    return;
  }
  if (!lineup.byId.has(ui.selected)) ui.selected = null;

  document.body.prepend(labNav('charts', { car: ui.selected }));
  document.querySelector('.lab-brand small').textContent = 'Spec charts';
  root.removeAttribute('aria-busy');
  root.innerHTML = '';

  // ---------- page skeleton ----------
  const intro = h('section', 'charts-intro');
  intro.append(
    h('h1', '', 'Spec charts'),
    h('p', '', `Power, pace and weight across all ${lineup.cars.length} cars in the garage. Numbers are for the version of each car the garage shows. ≈ marks a figure that is approximate or estimated; * marks one that was only announced.`),
  );
  const tiles = h('section', 'charts-tiles');
  tiles.setAttribute('aria-label', 'Lineup leaders');

  const controls = h('section', 'charts-controls');
  const viewSeg = seg('View', [['rank', 'Ranking'], ['scatter', 'Scatter'], ['table', 'Table']], () => ui.view, (v) => ((ui.view = v), render()));
  const metricSeg = seg('Spec', RANK_METRICS.map((m) => [m.key, m.label]), () => ui.metric, (v) => ((ui.metric = v), render()));
  metricSeg.classList.add('charts-metrics');
  const xSel = select('Across', METRICS.map((m) => [m.key, m.label]), () => ui.x, (v) => ((ui.x = v), render()));
  const ySel = select('Up', METRICS.map((m) => [m.key, m.label]), () => ui.y, (v) => ((ui.y = v), render()));
  const axes = h('div', 'charts-axes');
  axes.append(ySel, h('span', 'charts-vs', 'against'), xSel);
  const filters = h('div', 'charts-filters');
  filters.append(
    select('Class', [['', 'All classes'], ...GROUPS.map(([k, l]) => [k, l])], () => ui.group, (v) => ((ui.group = v), render())),
    select('Power', [['', 'Any power source'], ...FUELS.map((f) => [f, f])], () => ui.fuel, (v) => ((ui.fuel = v), render())),
    select('Drive', [['', 'Any drive'], ...DRIVES.filter((d) => lineup.cars.some((c) => c.drive === d)).map((d) => [d, d])], () => ui.drive, (v) => ((ui.drive = v), render())),
    select('Era', [['', 'All eras'], ...ERAS.map(([k, l]) => [k, l])], () => ui.era, (v) => ((ui.era = v), render())),
  );
  controls.append(viewSeg, metricSeg, axes, filters);

  const stage = h('section', 'charts-stage');
  const missing = h('p', 'charts-missing');
  const tip = h('div', 'charts-tip');
  tip.hidden = true;
  tip.setAttribute('role', 'tooltip');
  const detail = h('aside', 'charts-detail');
  detail.hidden = true;
  detail.setAttribute('aria-label', 'Car details');
  root.append(intro, tiles, controls, stage, missing, detail);
  document.body.append(tip);

  window.addEventListener('resize', () => ui.view === 'scatter' && render());
  document.addEventListener('keydown', (e) => e.key === 'Escape' && select_(null));

  render();

  // ---------- rendering ----------
  function filtered() {
    return lineup.cars.filter(
      (c) =>
        (!ui.group || c.group === ui.group) &&
        (!ui.fuel || c.fuel === ui.fuel) &&
        (!ui.drive || c.drive === ui.drive) &&
        (!ui.era || c.era === ui.era),
    );
  }

  function render() {
    const cars = filtered();
    viewSeg.sync();
    metricSeg.sync();
    metricSeg.hidden = ui.view !== 'rank';
    axes.hidden = ui.view !== 'scatter';
    renderTiles(cars);
    stage.innerHTML = '';
    stage.dataset.view = ui.view;
    tip.hidden = true;
    if (!cars.length) {
      stage.append(h('p', 'charts-empty', 'No car matches these filters.'));
      missing.textContent = '';
    } else if (ui.view === 'rank') renderRanking(cars);
    else if (ui.view === 'scatter') renderScatter(cars);
    else renderTable(cars);
    renderDetail();
    const q = new URLSearchParams();
    if (ui.selected) q.set('car', ui.selected);
    if (ui.view !== 'rank') q.set('view', ui.view);
    if (ui.view === 'rank' && ui.metric !== 'power') q.set('metric', ui.metric);
    if (ui.view === 'scatter') q.set('x', ui.x), q.set('y', ui.y);
    history.replaceState(null, '', `${location.pathname}${q.toString() ? `?${q}` : ''}`);
  }

  function best(cars, key) {
    const m = METRIC[key];
    const have = cars.filter((c) => c.n[key] && !c.n[key].announced);
    if (!have.length) return null;
    return have.reduce((a, b) => ((m.better === 'low' ? b.n[key].v < a.n[key].v : b.n[key].v > a.n[key].v) ? b : a));
  }

  function renderTiles(cars) {
    tiles.innerHTML = '';
    for (const [key, label] of [['power', 'Most powerful'], ['zeroTo100', 'Quickest 0–100'], ['topSpeed', 'Highest top speed'], ['pwr', 'Best power to weight']]) {
      const c = best(cars, key);
      if (!c) continue;
      const t = h('button', 'charts-tile');
      t.type = 'button';
      t.append(h('small', '', label), h('b', '', value(key, c)), h('span', '', c.short));
      t.addEventListener('click', () => select_(c.id));
      if (c.id === ui.selected) t.classList.add('on');
      tiles.append(t);
    }
  }

  function value(key, c) {
    const n = c.n[key];
    if (!n) return '–';
    return `${n.approx ? '≈ ' : ''}${fmt(key, n.v)}${n.announced ? ' *' : ''}`;
  }

  // Ranking: one row per car, best first; bars start at zero so lengths compare
  function renderRanking(cars) {
    const m = METRIC[ui.metric];
    const have = cars.filter((c) => c.n[m.key]);
    const none = cars.filter((c) => !c.n[m.key]);
    have.sort((a, b) => (m.better === 'low' ? a.n[m.key].v - b.n[m.key].v : b.n[m.key].v - a.n[m.key].v));
    const max = Math.max(...have.map((c) => c.n[m.key].v));
    const list = h('ol', 'rank');
    list.setAttribute('aria-label', `${m.label}, ${m.better === 'low' ? 'lowest' : 'highest'} first`);
    list.append(
      h('li', 'rank-note', m.better === 'low' ? `Lower is better · shortest bar first` : `Higher is better`),
    );
    have.forEach((c, i) => {
      const n = c.n[m.key];
      const li = h('li', 'rank-row');
      if (c.id === ui.selected) li.classList.add('on');
      if (n.approx || n.announced) li.classList.add('approx');
      const btn = h('button', 'rank-btn');
      btn.type = 'button';
      btn.setAttribute('aria-label', `${i + 1}. ${c.name}: ${value(m.key, c)}`);
      const img = thumb(c);
      const name = h('span', 'rank-name');
      name.append(h('b', '', c.short), h('small', '', [c.n.year?.v, c.drive, c.fuel].filter(Boolean).join(' · ')));
      const track = h('span', 'rank-track');
      const bar = h('span', 'rank-bar');
      bar.style.setProperty('--w', `${(n.v / max) * 100}%`);
      track.append(bar);
      btn.append(h('span', 'rank-pos', String(i + 1)), img, name, track, h('span', 'rank-val', value(m.key, c)));
      btn.addEventListener('click', () => select_(c.id));
      li.append(btn);
      list.append(li);
    });
    stage.append(list);
    missing.textContent = none.length ? `No ${m.label.toLowerCase()} figure published for: ${none.map((c) => c.short).join(', ')}.` : '';
  }

  // Scatter: any two specs; colour + shape = power source
  function renderScatter(cars) {
    const mx = METRIC[ui.x];
    const my = METRIC[ui.y];
    const pts = cars.filter((c) => c.n[mx.key] && c.n[my.key]);
    const none = cars.filter((c) => !(c.n[mx.key] && c.n[my.key]));
    missing.textContent = none.length ? `Not plotted (figure not published): ${none.map((c) => c.short).join(', ')}.` : '';
    if (mx.key === my.key) {
      stage.append(h('p', 'charts-empty', 'Pick two different specs.'));
      return;
    }
    const W = Math.max(300, stage.clientWidth || 800);
    const phone = W < 560;
    const H = Math.round(Math.min(620, Math.max(340, W * (phone ? 1.05 : 0.56))));
    const pad = { l: phone ? 46 : 62, r: 16, t: 16, b: phone ? 44 : 50 };
    const xs = scale(pts.map((c) => c.n[mx.key].v), pad.l, W - pad.r, mx);
    const ys = scale(pts.map((c) => c.n[my.key].v), H - pad.b, pad.t, my);

    const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'scatter', role: 'img' });
    svg.setAttribute('aria-label', `${my.label} against ${mx.label}, ${pts.length} cars`);
    const grid = svgEl('g', { class: 'grid' });
    for (const t of xs.ticks) {
      grid.append(svgEl('line', { x1: xs(t), x2: xs(t), y1: pad.t, y2: H - pad.b }));
      grid.append(text(fmtTick(mx, t), xs(t), H - pad.b + 18, 'middle', 'tick'));
    }
    for (const t of ys.ticks) {
      grid.append(svgEl('line', { x1: pad.l, x2: W - pad.r, y1: ys(t), y2: ys(t) }));
      grid.append(text(fmtTick(my, t), pad.l - 8, ys(t) + 4, 'end', 'tick'));
    }
    svg.append(grid);
    svg.append(text(`${mx.label}${mx.unit ? ` (${mx.unit})` : ''} →`, W - pad.r, H - 8, 'end', 'axis'));
    const yl = text(`${my.label}${my.unit ? ` (${my.unit})` : ''} →`, 0, 0, 'end', 'axis');
    yl.setAttribute('transform', `translate(13 ${pad.t}) rotate(-90)`);
    svg.append(yl);

    const dots = svgEl('g', { class: 'dots' });
    // selected car last so it draws on top
    const order = [...pts].sort((a, b) => (a.id === ui.selected) - (b.id === ui.selected));
    for (const c of order) {
      const x = xs(c.n[mx.key].v);
      const y = ys(c.n[my.key].v);
      const on = c.id === ui.selected;
      const g = svgEl('g', { class: `dot${on ? ' on' : ''}${c.n[mx.key].approx || c.n[my.key].approx ? ' approx' : ''}`, tabindex: 0, role: 'button' });
      g.setAttribute('aria-label', `${c.name}: ${value(my.key, c)}, ${value(mx.key, c)}`);
      const st = FUEL_STYLE[c.fuel] ?? FUEL_STYLE.Petrol;
      g.append(svgEl('circle', { cx: x, cy: y, r: 14, class: 'hit' }));
      g.append(marker(st.shape, x, y, on ? 8 : 5.5, st.color));
      if (on) g.append(text(c.short, x + (x > W * 0.7 ? -12 : 12), y - 10, x > W * 0.7 ? 'end' : 'start', 'label'));
      const show = () => showTip(c, [my.key, mx.key], g);
      g.addEventListener('pointerenter', show);
      g.addEventListener('focus', show);
      g.addEventListener('pointerleave', () => (tip.hidden = true));
      g.addEventListener('blur', () => (tip.hidden = true));
      g.addEventListener('click', () => select_(c.id));
      g.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), select_(c.id)));
      dots.append(g);
    }
    svg.append(dots);

    const legend = h('div', 'scatter-legend');
    for (const f of FUELS) {
      if (!pts.some((c) => c.fuel === f)) continue;
      const item = h('span', '');
      const s = svgEl('svg', { viewBox: '-8 -8 16 16', width: 14, height: 14 });
      s.append(marker(FUEL_STYLE[f].shape, 0, 0, 5.5, FUEL_STYLE[f].color));
      item.append(s, document.createTextNode(f));
      legend.append(item);
    }
    stage.append(legend, svg);
  }

  function renderTable(cars) {
    missing.textContent = '';
    const cols = [['name', 'Car'], ...METRICS.map((m) => [m.key, m.label]), ['drive', 'Drive'], ['fuel', 'Power source']];
    const rows = [...cars].sort((a, b) => {
      const k = ui.sortKey;
      const va = k === 'name' ? a.short : METRIC[k] ? a.n[k]?.v : a[k];
      const vb = k === 'name' ? b.short : METRIC[k] ? b.n[k]?.v : b[k];
      if (va == null) return 1;
      if (vb == null) return -1;
      return (typeof va === 'string' ? va.localeCompare(vb) : va - vb) * ui.sortDir;
    });
    const wrap = h('div', 'table-wrap');
    const table = h('table', 'spec-table');
    const head = h('tr', '');
    for (const [k, label] of cols) {
      const th = h('th', '');
      th.scope = 'col';
      const b = h('button', '', label);
      b.type = 'button';
      if (ui.sortKey === k) th.setAttribute('aria-sort', ui.sortDir < 0 ? 'descending' : 'ascending');
      b.addEventListener('click', () => {
        if (ui.sortKey === k) ui.sortDir *= -1;
        else (ui.sortKey = k), (ui.sortDir = k === 'name' || METRIC[k]?.better === 'low' ? 1 : -1);
        render();
      });
      th.append(b);
      head.append(th);
    }
    const thead = h('thead', '');
    thead.append(head);
    const tbody = h('tbody', '');
    for (const c of rows) {
      const tr = h('tr', c.id === ui.selected ? 'on' : '');
      const th = h('th', '');
      th.scope = 'row';
      const b = h('button', '', c.short);
      b.type = 'button';
      b.addEventListener('click', () => select_(c.id));
      th.append(b);
      tr.append(th);
      for (const m of METRICS) tr.append(h('td', 'num', value(m.key, c)));
      tr.append(h('td', '', c.drive), h('td', '', c.fuel));
      tbody.append(tr);
    }
    table.append(thead, tbody);
    wrap.append(table);
    stage.append(wrap);
  }

  // ---------- selection + detail card ----------
  function select_(id) {
    if (id && id === ui.selected) {
      renderDetail(true);
      return;
    }
    if (ui.selected && id) previous = ui.selected;
    ui.selected = id;
    // keep the picked car in sight on the ranking (it moved if the bars re-sorted)
    requestAnimationFrame(() => stage.querySelector('.rank-row.on')?.scrollIntoView?.({ block: 'nearest' }));
    for (const a of document.querySelectorAll('.lab-nav a')) {
      const u = new URL(a.href);
      if (id) u.searchParams.set(u.pathname.endsWith('compare.html') ? 'a' : 'car', id);
      a.href = u.toString();
    }
    render();
  }

  function renderDetail(force) {
    const c = ui.selected && lineup.byId.get(ui.selected);
    if (!c) {
      detail.hidden = true;
      document.body.classList.remove('detail-open');
      return;
    }
    detail.hidden = false;
    document.body.classList.add('detail-open');
    detail.innerHTML = '';
    const close = h('button', 'detail-close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', () => select_(null));
    const head = h('div', 'detail-head');
    const img = thumb(c);
    const t = h('div', '');
    t.append(h('h2', '', c.name), h('small', '', [c.years, c.cls].filter(Boolean).join(' · ')));
    head.append(img, t, close);
    const dl = h('dl', 'detail-specs');
    const pool = lineup.cars;
    for (const m of RANK_METRICS) {
      const d = h('div', '');
      const rank = rankOf(pool, c, m);
      d.append(h('dt', '', m.label), h('dd', '', value(m.key, c)));
      if (rank) d.append(h('small', '', `#${rank[0]} of ${rank[1]}`));
      dl.append(d);
    }
    const more = h('p', 'detail-more', [c.specs.engine, c.specs.layout].filter(Boolean).join(' · '));
    const actions = h('div', 'detail-actions');
    const open = h('a', 'detail-btn primary', 'Open in garage');
    open.href = garageUrl(c.id);
    const other = previous && previous !== c.id && lineup.byId.get(previous);
    const cmp = h('a', 'detail-btn', other ? `Compare with ${other.short}` : 'Compare…');
    cmp.href = compareUrl(c.id, other ? other.id : null);
    actions.append(open, cmp);
    detail.append(head, dl, more, actions);
    if (force) detail.scrollIntoView?.({ block: 'nearest' });
  }

  function rankOf(pool, c, m) {
    if (!c.n[m.key]) return null;
    const have = pool.filter((x) => x.n[m.key]);
    const better = have.filter((x) => (m.better === 'low' ? x.n[m.key].v < c.n[m.key].v : x.n[m.key].v > c.n[m.key].v));
    return [better.length + 1, have.length];
  }

  function showTip(c, keys, anchor) {
    tip.innerHTML = '';
    tip.append(h('b', '', c.short));
    for (const k of keys) tip.append(h('span', '', `${METRIC[k].label}: ${value(k, c)}`));
    tip.append(h('span', 'muted', `${c.fuel} · ${c.drive}${c.n.year ? ` · ${c.n.year.v}` : ''}`));
    tip.hidden = false;
    const r = anchor.getBoundingClientRect();
    const tw = tip.offsetWidth;
    const th = tip.offsetHeight;
    let x = r.left + r.width / 2 - tw / 2;
    x = Math.max(8, Math.min(innerWidth - tw - 8, x));
    let y = r.top - th - 8;
    if (y < 8) y = r.bottom + 8;
    tip.style.transform = `translate(${Math.round(x + scrollX)}px, ${Math.round(y + scrollY)}px)`;
  }

  // ---------- helpers ----------
  function scale(values, from, to, m) {
    let lo = Math.min(...values);
    let hi = Math.max(...values);
    // magnitudes start at zero; years and seconds zoom to their range
    if (m.key !== 'year' && m.key !== 'zeroTo100') lo = 0;
    if (hi === lo) hi = lo + 1;
    const step = niceStep((hi - lo) / 5);
    lo = Math.floor(lo / step) * step;
    hi = Math.ceil(hi / step) * step;
    const f = (v) => from + ((v - lo) / (hi - lo)) * (to - from);
    f.ticks = [];
    for (let t = lo; t <= hi + step / 2; t += step) f.ticks.push(+t.toFixed(6));
    return f;
  }
  function niceStep(raw) {
    const p = 10 ** Math.floor(Math.log10(raw));
    const r = raw / p;
    return (r < 1.5 ? 1 : r < 3 ? 2 : r < 7 ? 5 : 10) * p;
  }
  function fmtTick(m, v) {
    if (m.key === 'year') return String(v);
    return v.toLocaleString('en-GB', { maximumFractionDigits: m.key === 'zeroTo100' ? 1 : 0 });
  }

  function marker(shape, x, y, r, color) {
    if (shape === 'diamond') {
      const d = r * 1.3;
      return svgEl('path', { d: `M${x} ${y - d}L${x + d} ${y}L${x} ${y + d}L${x - d} ${y}Z`, fill: color, class: 'mark' });
    }
    if (shape === 'triangle') {
      const d = r * 1.35;
      return svgEl('path', { d: `M${x} ${y - d}L${x + d * 0.95} ${y + d * 0.7}L${x - d * 0.95} ${y + d * 0.7}Z`, fill: color, class: 'mark' });
    }
    return svgEl('circle', { cx: x, cy: y, r, fill: color, class: 'mark' });
  }

  function thumb(c) {
    const img = document.createElement('img');
    img.className = 'car-thumb';
    img.src = c.thumb;
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.width = 64;
    img.height = 36;
    img.addEventListener('error', () => img.classList.add('none'), { once: true });
    return img;
  }

  function seg(label, options, get, set) {
    const g = h('div', 'charts-seg');
    g.setAttribute('role', 'group');
    g.setAttribute('aria-label', label);
    for (const [k, l] of options) {
      const b = h('button', '', l);
      b.type = 'button';
      b.dataset.k = k;
      b.addEventListener('click', () => set(k));
      g.append(b);
    }
    g.sync = () => {
      for (const b of g.children) {
        const on = b.dataset.k === get();
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', String(on));
      }
    };
    return g;
  }

  function select(label, options, get, set) {
    const wrap = h('label', 'charts-select');
    wrap.append(h('span', '', label));
    const s = document.createElement('select');
    for (const [k, l] of options) {
      const o = document.createElement('option');
      o.value = k;
      o.textContent = l;
      s.append(o);
    }
    s.value = get();
    s.addEventListener('change', () => set(s.value));
    wrap.append(s);
    return wrap;
  }

  function h(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }
  function svgEl(tag, attrs = {}) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  }
  function text(s, x, y, anchor, cls) {
    const t = svgEl('text', { x, y, 'text-anchor': anchor, class: cls });
    t.textContent = s;
    return t;
  }
}
