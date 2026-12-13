import { detectAr } from '../ar/support.js';
import { createArSession } from '../ar/session.js';
import './arPanel.css';

/**
 * "AR" card: put the car in your room at real size.
 *
 *   Android (WebXR)   Start AR → the live scene over the camera (ar/session.js)
 *   iPhone / iPad     Prepare → the car as it is now becomes a USDZ (ar/usdz.js) → Open in AR
 *                     (AR Quick Look; Safari has no WebXR)
 *   Android over http a plain-language page on why that fails and how to get https on the Pi
 *   computer          a QR code that opens this car on the phone
 *
 * The top-bar button and the A key open the card. Nothing heavy loads until it is used:
 * the session code is part of the page, but the USDZ exporter and the QR code are fetched
 * on demand.
 */
export function createArPanel(topbar, app, { car, audio, modes, weather }) {
  const { state, bus, device } = app;

  // ---- top bar button ----
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn ar-btn-top';
  btn.hidden = true;
  btn.setAttribute('aria-haspopup', 'dialog');
  btn.setAttribute('aria-label', 'View in AR');
  btn.title = 'View in AR (V)';
  btn.innerHTML = `${ICON}<span>AR</span>`;
  const anchorBtn = topbar.querySelector('.photo-btn') ?? topbar.querySelector('.print-btn') ?? topbar.querySelector('.about-btn');
  if (anchorBtn) anchorBtn.after(btn);
  else topbar.append(btn);

  // ---- card ----
  const card = el('article', 'ar-card');
  card.hidden = true;
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', 'View in AR');
  document.body.append(card);

  const head = el('header', 'ar-card-head');
  const title = el('h2', 'ar-card-title', 'View in your space');
  const sub = el('p', 'ar-card-sub', '');
  const close = el('button', 'info-close', '×');
  close.type = 'button';
  close.setAttribute('aria-label', 'Close');
  close.addEventListener('click', () => toggle(false));
  head.append(el('span', 'ar-card-kicker', 'Augmented reality'), title, sub, close);
  const body = el('div', 'ar-card-body');
  const foot = el('footer', 'ar-card-foot');
  card.append(head, body, foot);

  let support = { kind: 'pending' };
  let supportReady = null;
  let ready = false;
  let busy = false;
  let lastUrl = null;
  let result = null; // quick look: { url, bytes, triangles, key }

  const session = createArSession(app, {
    car,
    audio,
    modes,
    weather,
    leaveOtherModes: () => {
      // one Escape closes whatever else is open (photo mode, learn, cards, the hub)
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      if (state.get('aero')) state.set('aero', false); // the airflow lines belong to the garage scene
      card.hidden = true;
      btn.classList.remove('active');
    },
  });

  // ---------- the card per situation ----------
  async function render() {
    body.replaceChildren();
    foot.replaceChildren();
    const info = car.model.info;
    const name = info?.name ?? 'the car';
    const size = info?.baked?.size;
    const sizeText = size ? `${size[0].toFixed(2)} × ${size[2].toFixed(2)} m` : '';
    const k = support.kind;

    if (k === 'pending') {
      sub.textContent = 'Checking what this device can do…';
      return;
    }

    if (k === 'webxr') {
      title.textContent = `${name} in your space`;
      sub.textContent = `Place it at real size${sizeText ? ` (${sizeText})` : ''} through your phone’s camera.`;
      body.append(
        steps([
          'Point the camera at the floor and move the phone slowly.',
          'Tap to put the car down.',
          'Drag to turn it, pinch to resize, tap a door to open it.',
        ]),
        note('Your paint colour, wheels and open doors come along. The engine, horn, lights, ghost view and exploded view work in AR too. Find about 5 × 3 m of clear floor, or shrink it to a model on a table.'),
      );
      const err = el('p', 'ar-error', '');
      body.append(err);
      const go = primary('Start AR');
      go.addEventListener('click', async () => {
        err.textContent = '';
        go.disabled = true;
        try {
          await session.start();
          toggle(false);
        } catch (e) {
          console.warn('[ar] could not start', e);
          err.textContent = explain(e);
        } finally {
          go.disabled = false;
        }
      });
      foot.append(go);
      return;
    }

    if (k === 'quicklook') {
      title.textContent = `${name} in your room`;
      sub.textContent = `AR Quick Look puts it on your floor at real size${sizeText ? ` (${sizeText})` : ''}.`;
      body.append(
        steps([
          'Tap “Prepare AR model”. The car is built as it looks right now: change the colour or open the doors first if you want.',
          'Tap “Open in AR”, point the camera at the floor and tap to place it.',
          'Pinch to resize, walk around it, and use the camera button to take a photo.',
        ]),
      );
      const status = el('p', 'ar-status-line', '');
      const bar = el('div', 'ar-bar');
      bar.hidden = true;
      const fill = document.createElement('i');
      bar.append(fill);
      body.append(bar, status);
      const key = () => [info?.id, state.get('paintColor'), state.get('paintFinish'), state.get('wheelStyle'), state.get('doorL'), state.get('doorR'), state.get('hood'), state.get('trunk'), state.get('explode'), state.get('headlights')].join('|');
      const prep = primary('Prepare AR model');
      const open = el('a', 'btn ar-primary ar-open', 'Open in AR');
      open.setAttribute('rel', 'ar');
      open.hidden = true;
      // Quick Look needs an <img> inside the link to treat it as an AR link
      const pixel = document.createElement('img');
      pixel.alt = '';
      pixel.src = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
      pixel.style.cssText = 'position:absolute;width:1px;height:1px;opacity:0';
      open.append(pixel);
      const showResult = () => {
        if (!result) return;
        open.href = result.url;
        open.hidden = false;
        prep.textContent = 'Prepare again';
        prep.classList.remove('ar-primary');
        status.textContent = `Ready · ${mb(result.bytes)} · ${Math.round(result.triangles / 1000)}k triangles${result.key === key() ? '' : ' · the car has changed since: prepare again to include it'}`;
      };
      prep.addEventListener('click', async () => {
        if (busy) return;
        busy = true;
        prep.disabled = true;
        open.hidden = true;
        bar.hidden = false;
        status.classList.remove('bad');
        try {
          const { buildUsdz } = await import('../ar/usdz.js');
          const out = await buildUsdz(
            { car, state },
            {
              budget: device.phone ? 90000 : 150000,
              maxTexture: device.phone ? 512 : 1024,
              onProgress: (f, text) => {
                fill.style.transform = `scaleX(${f})`;
                status.textContent = text;
              },
            },
          );
          if (lastUrl) URL.revokeObjectURL(lastUrl);
          lastUrl = URL.createObjectURL(out.blob);
          result = { url: lastUrl, bytes: out.bytes, triangles: out.triangles, key: key() };
          console.info(`[ar] USDZ ${mb(out.bytes)}, ${out.triangles} of ${out.sourceTriangles} triangles, ${out.textures} textures, ${out.ms} ms`);
          showResult();
        } catch (e) {
          console.warn('[ar] USDZ export failed', e);
          status.textContent = `Could not prepare the AR file: ${e?.message ?? e}`;
          status.classList.add('bad');
        } finally {
          busy = false;
          prep.disabled = false;
          bar.hidden = true;
        }
      });
      foot.append(prep, open);
      showResult(); // an older file stays usable: the status line says it is older
      return;
    }

    if (k === 'insecure') {
      title.textContent = 'AR needs a secure address';
      sub.textContent = `Android only allows AR on https:// pages. This one is ${location.protocol}//${location.host}.`;
      body.append(
        steps([
          'Best: put https in front of the Pi. host_nginx.conf in the repository does it with a certificate; the README (“AR on phones”) has the steps.',
          'Easiest at home: install Tailscale on the Pi and the phone, then run  tailscale serve --bg 8080  on the Pi. It prints an https:// address that only your own devices can open.',
          'Just to try it: in Chrome on the phone open chrome://flags/#unsafely-treat-insecure-origin-as-secure, add this address, enable it and relaunch.',
          'iPhone and iPad do not need any of this: they use AR Quick Look over plain http.',
        ]),
      );
      const copy = el('button', 'btn ar-secondary', `Copy ${location.origin}`);
      copy.type = 'button';
      copy.addEventListener('click', () => copyText(location.origin, copy));
      foot.append(copy);
      return;
    }

    if (k === 'none') {
      title.textContent = 'AR is not available here';
      sub.textContent = 'This phone or browser cannot place the car in your room.';
      body.append(
        steps([
          'Android: use Chrome, with “Google Play Services for AR” installed (the Play Store offers it) on a phone that supports ARCore.',
          'iPhone and iPad: use Safari.',
          'Anything else: open this page on a phone that has one of these.',
        ]),
      );
      return;
    }

    // desktop
    title.textContent = 'Open it on your phone';
    sub.textContent = 'AR works on phones and tablets. Scan the code to open this car there, then tap AR.';
    const local = /^(localhost|127\.|\[::1\])/.test(location.hostname);
    const url = new URL(location.href); // just the car: test switches such as ?quality= should not travel to the phone
    url.search = '';
    url.hash = '';
    if (info?.id) url.searchParams.set('car', info.id);
    const qr = el('div', 'ar-qr');
    if (local) {
      qr.hidden = true;
      body.append(note(`This page is on ${location.host}, which a phone cannot reach. Open the Pi’s network address on the phone instead, for example http://<the Pi’s address>:8080/?car=${info?.id ?? ''} (hostname -I on the Pi shows it).`));
    } else {
      body.append(qr);
      import('qrcode-generator')
        .then(({ default: qrcode }) => {
          const q = qrcode(0, 'M');
          q.addData(url.toString());
          q.make();
          qr.innerHTML = q.createSvgTag({ cellSize: 6, margin: 3, scalable: true });
          qr.setAttribute('role', 'img');
          qr.setAttribute('aria-label', 'QR code for this page');
        })
        .catch(() => (qr.hidden = true));
      body.append(el('p', 'ar-address', url.toString()));
    }
    body.append(
      note(
        'On Android the page must be https:// (the card on the phone explains how). iPhone and iPad work over plain http.',
      ),
    );
    if (!local) {
      const copy = el('button', 'btn ar-secondary', 'Copy link');
      copy.type = 'button';
      copy.addEventListener('click', () => copyText(url.toString(), copy));
      foot.append(copy);
    }
  }

  // ---------- open / close ----------
  async function toggle(open = card.hidden) {
    if (open && !ready) return;
    card.hidden = !open;
    btn.classList.toggle('active', open);
    if (!open) return;
    document.querySelector('.car-card:not([hidden])')?.setAttribute('hidden', '');
    document.querySelector('.about-btn.active')?.classList.remove('active');
    document.querySelector('.credits-card:not([hidden])')?.setAttribute('hidden', '');
    document.querySelector('.print-card:not([hidden])')?.setAttribute('hidden', '');
    document.querySelector('.print-btn.active')?.classList.remove('active');
    if (state.get('aero')) state.set('aero', false); // its pressure paint would end up in the file
    if (device.phone) document.querySelector('.panel.sheet:not(.collapsed)')?.classList.add('collapsed');
    if (support.kind === 'pending') {
      await render();
      await supportReady;
    }
    await render();
  }

  btn.addEventListener('click', () => toggle());
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.ctrlKey || e.metaKey || e.altKey) return;
    if (session.active) return;
    if (e.key === 'Escape' && !card.hidden && !busy) toggle(false);
    else if ((e.key === 'v' || e.key === 'V') && ready && !document.body.classList.contains('photo')) toggle();
  });
  // a part card and this card would stack on a phone: the newest wins
  bus.on('part:select', (sel) => {
    if (sel && device.touch && !card.hidden && !busy) toggle(false);
  });
  topbar.querySelector('.about-btn')?.addEventListener('click', () => !busy && toggle(false));
  topbar.querySelector('.print-btn')?.addEventListener('click', () => !busy && toggle(false));

  bus.on('car:loaded', () => {
    ready = true;
    btn.hidden = false;
    result = null; // a different car (or a model that just finished loading)
    if (!card.hidden) render();
  });
  // the exported file is a snapshot: tell the card when what is shown has moved on
  for (const k of ['paintColor', 'paintFinish', 'wheelStyle', 'doorL', 'doorR', 'hood', 'trunk', 'explode', 'headlights']) {
    state.on(k, () => {
      if (!card.hidden && result && support.kind === 'quicklook') render();
    });
  }
  bus.on('ar:change', ({ active }) => btn.classList.toggle('on', active));

  // find out what this device can do now, so the card is ready the moment it is opened
  supportReady = detectAr(device).then((s) => {
    support = s;
    btn.dataset.ar = s.kind;
  });

  return { toggle, session, get support() { return support; } };
}

function explain(e) {
  const m = String(e?.message ?? e);
  if (/NotAllowed|denied|permission/i.test(`${e?.name} ${m}`)) return 'The browser did not allow camera access. Allow it when asked, then try again.';
  if (/NotSupported|not supported/i.test(`${e?.name} ${m}`)) return 'This phone or browser cannot start AR. Android needs Chrome with Google Play Services for AR.';
  if (/SecurityError/i.test(e?.name)) return 'The browser blocked AR on this page. AR needs an https:// address.';
  return `AR did not start: ${m}`;
}

async function copyText(text, button) {
  const old = button.textContent;
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = 'Copied';
  } catch {
    // no clipboard on plain http: select the text for the user instead
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;opacity:0';
    document.body.append(ta);
    ta.select();
    try {
      document.execCommand('copy');
      button.textContent = 'Copied';
    } catch {
      button.textContent = text;
    }
    ta.remove();
  }
  setTimeout(() => (button.textContent = old), 2200);
}

function steps(list) {
  const ol = el('ol', 'ar-steps');
  for (const t of list) ol.append(el('li', '', t));
  return ol;
}
function note(text) {
  return el('p', 'ar-note', text);
}
function primary(text) {
  const b = el('button', 'btn ar-primary', text);
  b.type = 'button';
  return b;
}
function mb(b) {
  return b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} kB`;
}
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

const ICON =
  '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/></svg>';
