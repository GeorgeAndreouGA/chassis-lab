/**
 * Links between the garage (index.html), compare mode (compare.html) and the spec
 * charts (charts.html). Each is its own page load, so a page never holds more cars
 * than it needs (the Pi rule in core/unload.js).
 *
 *   addLabLinks(hubEl, currentId)  two buttons in the car hub header (main app)
 *   labNav(active)                 the top bar of the compare and charts pages
 */

/** Relative URLs only: the app is served under any subpath (nginx/default.conf). */
export function compareUrl(a, b) {
  const q = new URLSearchParams();
  if (a) q.set('a', a);
  if (b) q.set('b', b);
  const s = q.toString();
  return `./compare.html${s ? `?${s}` : ''}`;
}
export const chartsUrl = (car) => `./charts.html${car ? `?car=${encodeURIComponent(car)}` : ''}`;
export const garageUrl = (car) => `./${car ? `?car=${encodeURIComponent(car)}` : ''}`;

export function lastCar() {
  try {
    return localStorage.getItem('chassis.lastCar');
  } catch {
    return null;
  }
}

const ICON_COMPARE =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h11M4 7l3-3M4 7l3 3M20 17H9m11 0-3-3m3 3-3 3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_CHART =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V10m6 10V4m6 16v-7m4 7H3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
const ICON_GARAGE =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10.5 12 4l9 6.5V20H3zM7 20v-6h10v6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';

/** Main app: "Compare" and "Spec charts" in the car hub header, waits for the hub to exist. */
export function addLabLinks(currentId) {
  const place = () => {
    const title = document.querySelector('.hub .hub-title');
    if (!title || title.querySelector('.lab-links')) return !!title;
    const row = document.createElement('div');
    row.className = 'lab-links';
    row.append(
      link(compareUrl(currentId), ICON_COMPARE, 'Compare two cars'),
      link(chartsUrl(currentId), ICON_CHART, 'Spec charts'),
    );
    title.append(row);
    return true;
  };
  if (!place()) {
    const mo = new MutationObserver(() => place() && mo.disconnect());
    mo.observe(document.body, { childList: true, subtree: true });
  }
}

/** Standalone pages: brand + Garage / Compare / Charts. */
export function labNav(active, { car } = {}) {
  const bar = document.createElement('header');
  bar.className = 'lab-bar';
  const brand = document.createElement('a');
  brand.className = 'lab-brand';
  brand.href = garageUrl(car);
  brand.innerHTML = '<span class="logo"></span><span><strong>CHASSIS LAB</strong><small></small></span>';
  const nav = document.createElement('nav');
  nav.className = 'lab-nav';
  nav.setAttribute('aria-label', 'Sections');
  const items = [
    ['garage', garageUrl(car), ICON_GARAGE, 'Garage'],
    ['compare', compareUrl(car), ICON_COMPARE, 'Compare'],
    ['charts', chartsUrl(car), ICON_CHART, 'Charts'],
  ];
  for (const [key, href, icon, label] of items) {
    const a = link(href, icon, label);
    if (key === active) a.setAttribute('aria-current', 'page');
    nav.append(a);
  }
  bar.append(brand, nav);
  return bar;
}

function link(href, icon, label) {
  const a = document.createElement('a');
  a.className = 'lab-link';
  a.href = href;
  a.innerHTML = `${icon}<span>${label}</span>`;
  return a;
}
