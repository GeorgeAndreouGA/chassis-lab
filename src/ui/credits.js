/**
 * Credits for the licensed 3D models (CC-BY / CC-BY-SA require attribution and a
 * note of changes). A "Credits" button in the top bar opens a card listing every
 * car in public/cars/manifest.json: title, author, licence, and what we changed.
 */
export function createCredits(topbar, loadManifest) {
  const btn = document.createElement('button');
  btn.className = 'btn credits-btn';
  btn.textContent = 'Credits';
  btn.setAttribute('aria-haspopup', 'dialog');
  topbar.append(btn);

  const card = document.createElement('article');
  card.className = 'credits-card';
  card.hidden = true;
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', 'Credits');
  document.body.append(card);

  let filled = false;
  async function fill() {
    if (filled) return;
    filled = true;
    const manifest = await loadManifest();
    card.innerHTML = '<button class="info-close" aria-label="Close">×</button><h2>Credits</h2>';
    card.querySelector('.info-close').addEventListener('click', () => (card.hidden = true));
    const list = document.createElement('ul');
    for (const car of manifest.cars) {
      const s = car.source ?? {};
      const li = document.createElement('li');
      li.append(
        link(s.url, `“${s.title ?? car.name}”`),
        text(' by '),
        link(s.authorUrl, s.author ?? 'unknown author'),
        text(', licensed under '),
        link(s.licenseUrl, s.license ?? 'unknown licence'),
        text('. '),
      );
      const note = document.createElement('small');
      note.textContent = 'Changes: re-oriented and scaled to real size, optimized for the Raspberry Pi, logos and decals removed, lamps, paint and wheels rigged for the app. Real names are for identification only; no affiliation or endorsement.';
      li.append(note);
      list.append(li);
    }
    card.append(list);
    const foot = document.createElement('p');
    foot.className = 'credits-foot';
    foot.textContent = 'Mechanical layer, garage and interface: Chassis Lab (MIT).';
    card.append(foot);
  }

  btn.addEventListener('click', async () => {
    card.hidden = !card.hidden;
    if (!card.hidden) await fill();
  });
  window.addEventListener('keydown', (e) => e.key === 'Escape' && (card.hidden = true));
}

function link(href, label) {
  if (!href) return text(label);
  const a = document.createElement('a');
  a.href = href;
  a.textContent = label;
  a.target = '_blank';
  a.rel = 'noopener';
  return a;
}

function text(t) {
  return document.createTextNode(t);
}
