/**
 * Car picker: a select in the top bar listing every car in public/cars/manifest.json.
 * Picking one reloads the page with ?car=<id>: each car is a large model, and a fresh
 * page frees the previous car's GPU memory completely (important on the Pi).
 */
export function createCarPicker(topbar, loadManifest) {
  const wrap = document.createElement('label');
  wrap.className = 'car-picker';
  wrap.innerHTML = '<span>Car</span>';
  const select = document.createElement('select');
  select.setAttribute('aria-label', 'Choose a car');
  wrap.append(select);
  topbar.append(wrap);

  loadManifest().then((manifest) => {
    const current = new URLSearchParams(location.search).get('car') || manifest.default;
    for (const car of manifest.cars.filter((c) => c.file)) {
      const o = document.createElement('option');
      o.value = car.id;
      o.textContent = car.name;
      o.selected = car.id === current;
      select.append(o);
    }
  });

  select.addEventListener('change', () => {
    const url = new URL(location.href);
    url.searchParams.set('car', select.value);
    location.assign(url);
  });
}
