/**
 * Tiny dependency-free control panel. Modules add their own controls:
 *
 *   const s = ctx.ui.section('Configure', 'Paint');
 *   s.swatches('paintColor', ['#b3121f', '#0f2a5c']);
 *   s.segmented('paintFinish', [['gloss','Gloss'], ['matte','Matte']]);
 *   s.toggle('headlights', 'Headlights');
 *   s.slider('explode', 'Explode', 0, 1, 0.01);
 *   s.button('Open all doors', () => ...);
 *
 * Controls bind to state keys, so they stay in sync with keyboard shortcuts.
 * Tabs are created on first use, in the order of TAB_ORDER.
 */
const TAB_ORDER = ['Configure', 'Lights', 'Scene', 'Motion', 'Inspect', 'Quality'];

export class Panel {
  constructor(root, state) {
    this.state = state;
    this.root = root;
    this.tabsEl = root.querySelector('.panel-tabs');
    this.bodyEl = root.querySelector('.panel-body');
    this.tabs = new Map();
    for (const t of TAB_ORDER) this.#tab(t);
    this.select(TAB_ORDER[0]);
  }

  #tab(name) {
    if (this.tabs.has(name)) return this.tabs.get(name);
    const btn = el('button', 'tab', name);
    btn.addEventListener('click', () => {
      // clicking the open tab again folds the panel away to free up the view
      if (btn.classList.contains('active')) this.root.classList.toggle('collapsed');
      else this.select(name);
    });
    const page = el('div', 'tab-page');
    this.tabsEl.append(btn);
    this.bodyEl.append(page);
    const tab = { btn, page };
    this.tabs.set(name, tab);
    return tab;
  }

  select(name) {
    this.root.classList.remove('collapsed');
    for (const [n, t] of this.tabs) {
      t.btn.classList.toggle('active', n === name);
      t.page.hidden = n !== name;
    }
  }

  section(tabName, title) {
    const tab = this.#tab(tabName);
    const sec = el('section', 'sec');
    if (title) sec.append(el('h3', '', title));
    tab.page.append(sec);
    const state = this.state;
    const row = (label) => {
      const r = el('div', 'row');
      if (label) r.append(el('label', '', label));
      sec.append(r);
      return r;
    };
    const api = {
      el: sec,
      swatches(key, colors, label) {
        const r = row(label);
        const wrap = el('div', 'swatches');
        for (const c of colors) {
          const b = el('button', 'swatch');
          b.style.setProperty('--c', c);
          b.title = c;
          b.addEventListener('click', () => state.set(key, c));
          wrap.append(b);
        }
        const custom = el('input', 'swatch custom');
        custom.type = 'color';
        custom.addEventListener('input', () => state.set(key, custom.value));
        wrap.append(custom);
        r.append(wrap);
        state.on(key, (v) => {
          custom.value = v;
          for (const b of wrap.querySelectorAll('button')) b.classList.toggle('active', b.title === v);
        }, true);
        return api;
      },
      segmented(key, options, label) {
        const r = row(label);
        const wrap = el('div', 'seg');
        for (const [value, text] of options) {
          const b = el('button', '', text);
          b.dataset.value = String(value);
          b.addEventListener('click', () => state.set(key, value));
          wrap.append(b);
        }
        r.append(wrap);
        state.on(key, (v) => {
          for (const b of wrap.children) b.classList.toggle('active', b.dataset.value === String(v));
        }, true);
        return api;
      },
      toggle(key, label) {
        const r = row();
        r.classList.add('toggle-row');
        r.dataset.key = key;
        const lab = el('label', 'switch');
        const input = el('input');
        input.type = 'checkbox';
        input.addEventListener('change', () => {
          const cur = state.get(key);
          state.set(key, typeof cur === 'number' ? (input.checked ? 1 : 0) : input.checked);
        });
        lab.append(input, el('span', 'knob'), el('span', 'text', label));
        r.append(lab);
        state.on(key, (v) => (input.checked = typeof v === 'number' ? v > 0.5 : !!v), true);
        return api;
      },
      slider(key, label, min, max, step, fmt = (v) => v) {
        const r = row(label);
        const input = el('input', 'slider');
        Object.assign(input, { type: 'range', min, max, step });
        const out = el('output');
        input.addEventListener('input', () => state.set(key, Number(input.value)));
        r.append(input, out);
        state.on(key, (v) => {
          input.value = v;
          out.textContent = fmt(v);
        }, true);
        return api;
      },
      button(text, onClick) {
        const b = el('button', 'btn', text);
        b.addEventListener('click', onClick);
        sec.append(b);
        return api;
      },
      note(text) {
        sec.append(el('p', 'note', text));
        return api;
      },
    };
    return api;
  }
}

function el(tag, cls = '', text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
