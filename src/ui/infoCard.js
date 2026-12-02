import { PARTS } from '../data/parts.js';

/** Bottom-left card showing the educational text for the selected part. */
export function createInfoCard(root, bus) {
  const title = root.querySelector('.info-title');
  const system = root.querySelector('.info-system');
  const desc = root.querySelector('.info-desc');
  const specs = root.querySelector('.info-specs');
  root.querySelector('.info-close').addEventListener('click', () => bus.emit('part:select', null));

  bus.on('part:select', (sel) => {
    const info = sel && PARTS[sel.id];
    if (!info) {
      root.hidden = true;
      return;
    }
    title.textContent = info.name;
    system.textContent = info.system;
    desc.textContent = info.description;
    specs.replaceChildren(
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
    root.hidden = false;
  });
}
