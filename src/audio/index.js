import './tach.css';
import { ENGINE_PROFILES, engineProfile } from '../data/engineProfiles.js';
import { EngineModel } from './engineModel.js';
import { EngineSynth } from './engineSynth.js';
import { Horn } from './horn.js';
import { Music } from './music.js';
import { Weather } from './weather.js';

/**
 * Car audio: synthesized engine (follows rpm, throttle, gears, turbo boost) and
 * a dual-tone horn, plus a small rev counter overlay.
 *
 * Keys: R start/stop engine (main.js) · W / ↑ throttle (hold) · S / ↓ brake (hold)
 *       H horn (hold) · M music on/off.
 *
 * Browsers only allow audio after a user gesture, so the AudioContext is created on
 * the first click or key press. The engine model keeps running without audio, so
 * the rev counter works even when sound is off.
 *
 * Background music (music.js) starts with the audio graph and ducks under the
 * engine and horn; the 🎵 button in the top bar and the Sound tab switch it.
 *
 * State keys: engineProfile, sound, soundVolume, revCounter, music, musicVolume
 * (core/state.js).
 * Other modules (e.g. the car lineup) select a car's sound with
 * `state.set('engineProfile', id)` using an id from data/engineProfiles.js.
 */
export function createAudio(app) {
  const { state, ui, bus } = app;
  const model = new EngineModel(engineProfile(state.get('engineProfile')));
  const keys = { throttle: false, brake: false };
  let audio = null; // { ac, master, cabin, synth, horn, music }
  let bornAt = 0; // when the audio graph was created (first user gesture)
  restoreMusicPrefs(state);
  let view = 'exterior';
  let pedalKmh = null;
  const tach = createTach(); // rev counter overlay

  // ---------- audio graph (lazy, after a user gesture) ----------
  function ensureAudio() {
    if (audio) {
      if (audio.ac.state === 'suspended' && !document.hidden) audio.ac.resume();
      return audio;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    // 'playback' asks for larger buffers: fewer audio-thread wakeups on the Pi
    const ac = new Ctx({ latencyHint: 'playback' });
    const master = ac.createGain();
    const cabin = ac.createBiquadFilter(); // muffles the engine from inside the cabin
    cabin.type = 'lowpass';
    cabin.frequency.value = 18000;
    const dc = ac.createBiquadFilter(); // the asymmetric waveshaper leaves a DC offset
    dc.type = 'highpass';
    dc.frequency.value = 25;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 10;
    comp.ratio.value = 4;
    comp.attack.value = 0.005;
    comp.release.value = 0.15;
    cabin.connect(dc).connect(master).connect(comp).connect(ac.destination);
    const synth = new EngineSynth(ac, cabin, noise(ac, 2));
    const horn = new Horn(ac, dc); // the horn is outside the cabin filter: it is loud everywhere
    // music skips the engine compressor, so revs do not pump it; it ducks itself instead
    const music = new Music(ac, ac.destination);
    const weather = new Weather(ac, ac.destination); // rain + thunder (Scene tab), also outside the engine compressor
    audio = { ac, master, cabin, synth, horn, music, weather };
    bornAt = performance.now();
    applyProfile();
    applyVolume();
    applyView();
    mixMusic();
    applyMusic();
    applyWeather();
    return audio;
  }
  const unlock = () => ensureAudio();
  window.addEventListener('pointerdown', unlock, { capture: true });
  window.addEventListener('keydown', unlock, { capture: true });
  document.addEventListener('visibilitychange', () => {
    if (!audio) return;
    if (document.hidden) audio.ac.suspend();
    else audio.ac.resume();
  });

  function applyProfile() {
    const p = engineProfile(state.get('engineProfile'));
    model.setProfile(p);
    if (audio) {
      audio.synth.setProfile(p);
      audio.horn.setProfile(p);
    }
    tach.setProfile(p);
  }
  function applyVolume() {
    if (!audio) return;
    const v = state.get('sound') ? state.get('soundVolume') : 0;
    audio.master.gain.setTargetAtTime(v * v, audio.ac.currentTime, 0.05);
  }
  let rainLevel = 0; // from 'weather:change' (core/atmosphere.js)
  function applyWeather() {
    if (!audio) return;
    const v = state.get('soundVolume');
    audio.weather.set(rainLevel, state.get('sound') && state.get('weatherSound') ? 0.35 + 0.65 * v : 0);
  }
  bus.on('weather:change', (w) => {
    rainLevel = w.rain;
    applyWeather();
  });
  bus.on('weather:thunder', ({ delay }) => {
    if (audio && state.get('sound') && state.get('weatherSound')) audio.weather.thunder(delay);
  });
  function applyMusic() {
    if (!audio) return;
    if (state.get('music')) audio.music.play();
    else audio.music.stop();
  }
  /**
   * Music button / M key. If this very gesture is the one that just unlocked audio,
   * music (on by default) has only now become audible: keep it on instead of
   * switching it straight back off.
   */
  function toggleMusic() {
    if (state.get('music') && performance.now() - bornAt < 800) return;
    state.toggle('music');
  }
  function mixMusic() {
    if (!audio) return;
    const v = state.get('soundVolume');
    audio.music.mix(state.get('musicVolume'), {
      soundGain: state.get('sound') ? v * v : 0,
      running: model.phase !== 'off',
      horn: !!audio.horn.voice,
    });
  }
  function applyView() {
    if (!audio) return;
    audio.cabin.frequency.setTargetAtTime(view === 'cabin' ? 1400 : 18000, audio.ac.currentTime, 0.1);
  }

  // ---------- controls ----------
  const isTyping = (e) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
  window.addEventListener('keydown', (e) => {
    if (isTyping(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (k === 'h') {
      if (!e.repeat) ensureAudio()?.horn.press();
    } else if (k === 'm') {
      if (!e.repeat) toggleMusic();
    } else if (k === 'w' || k === 'ArrowUp') {
      keys.throttle = true;
      e.preventDefault();
    } else if (k === 's' || k === 'ArrowDown') {
      keys.brake = true;
      state.set('brakeLights', true);
      e.preventDefault();
    }
  });
  window.addEventListener('keyup', (e) => {
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (k === 'h') audio?.horn.release();
    else if (k === 'w' || k === 'ArrowUp') keys.throttle = false;
    else if (k === 's' || k === 'ArrowDown') {
      keys.brake = false;
      state.set('brakeLights', false);
    }
  });
  window.addEventListener('blur', () => {
    keys.throttle = keys.brake = false;
    audio?.horn.release();
  });

  ui.section('Sound', 'Engine sound')
    .segmented(
      'engineProfile',
      Object.entries(ENGINE_PROFILES).map(([id, p]) => [id, shortName(p.name)]),
    )
    .toggle('sound', 'Sound on')
    .slider('soundVolume', 'Volume', 0, 1, 0.01, (v) => `${Math.round(v * 100)}%`)
    .toggle('revCounter', 'Rev counter');
  ui.section('Sound', 'Music')
    .toggle('music', 'Music on')
    .slider('musicVolume', 'Music volume', 0, 1, 0.01, (v) => `${Math.round(v * 100)}%`)
    .note('“Night Garage”, composed for Chassis Lab. It always plays quieter than the car and dips while the engine runs or the horn sounds.');
  const engineInfo = ui.section('Sound').note('');
  const infoEl = engineInfo.el.lastElementChild;
  ui.section('Sound', 'Horn')
    .button('Sound the horn', () => ensureAudio()?.horn.beep(450))
    .note('Hold H for the horn, M switches the music. R starts the engine, hold W or ↑ to rev or accelerate, S or ↓ to brake. Turn on Drive (Motion tab) to go through the gears.');

  state.on('engineProfile', () => {
    applyProfile();
    const p = engineProfile(state.get('engineProfile'));
    infoEl.textContent = `${p.engine}. Synthesized live from ${p.electric ? 'motor' : 'engine'} physics; no recordings.`;
  }, true);
  state.on('sound', () => {
    applyVolume();
    applyWeather();
  });
  state.on('weatherSound', applyWeather);
  state.on('music', () => {
    applyMusic();
    saveMusicPrefs(state);
  });
  state.on('musicVolume', () => saveMusicPrefs(state));
  createMusicButton(state, toggleMusic);
  state.on('soundVolume', () => {
    applyVolume();
    applyWeather();
  });
  bus.on('view:change', ({ name }) => {
    view = name;
    applyView();
  });

  state.on('revCounter', (v) => tach.enable(v), true);

  // pedals and horn for on-screen buttons (ui/mobile.js), same as the keys
  const setBrake = (on) => {
    keys.brake = on;
    state.set('brakeLights', on);
  };

  return {
    model,
    /** Page is being left (core/unload.js): stop every sound and free the audio thread. */
    dispose() {
      if (!audio) return;
      audio.ac.close().catch(() => {});
      audio = null;
    },
    controls: {
      throttle: (on) => (keys.throttle = on),
      brake: setBrake,
      horn: (on) => (on ? ensureAudio()?.horn.press() : audio?.horn.release()),
      unlock: () => ensureAudio(),
    },
    /** Per frame. Returns nothing: audio and the DOM overlay never need a WebGL re-render. */
    update(dt) {
      const driving = state.get('driving');
      // hold W to accelerate / S to brake while driving: moves the speed slider
      // (the slider has 1 km/h steps, so accumulate fractions locally)
      if (driving && ((model.phase === 'run' && keys.throttle) || keys.brake)) {
        if (pedalKmh === null) pedalKmh = state.get('speedKmh');
        pedalKmh = keys.brake ? Math.max(0, pedalKmh - 60 * dt) : Math.min(200, pedalKmh + 32 * dt);
        state.set('speedKmh', Math.round(pedalKmh));
      } else pedalKmh = null;
      const events = model.update(dt, {
        running: state.get('engineRunning'),
        driving,
        targetKmh: state.get('speedKmh'),
        throttle: keys.throttle && !keys.brake ? 1 : 0,
        brake: keys.brake,
      });
      if (audio && audio.ac.state === 'running') {
        mixMusic(); // no-op unless the level changes
        audio.synth.update(model);
        for (const ev of events) audio.synth.trigger(ev);
      }
      tach.update(model, driving || model.override?.speed > 0, dt);
    },
  };
}

const MUSIC_KEY = 'chassis.music';
function restoreMusicPrefs(state) {
  try {
    const p = JSON.parse(localStorage.getItem(MUSIC_KEY) || 'null');
    if (typeof p?.on === 'boolean') state.set('music', p.on);
    if (typeof p?.volume === 'number') state.set('musicVolume', Math.min(1, Math.max(0, p.volume)));
  } catch {
    /* private mode: defaults */
  }
}
function saveMusicPrefs(state) {
  try {
    localStorage.setItem(MUSIC_KEY, JSON.stringify({ on: state.get('music'), volume: state.get('musicVolume') }));
  } catch {
    /* ignore */
  }
}

/** Music on/off in the top bar: one tap on phones, no need to open the Sound tab. */
function createMusicButton(state, toggle) {
  const topbar = document.querySelector('.topbar');
  if (!topbar) return;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn icon-btn music-btn';
  b.innerHTML =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/><path class="music-off" d="M3 3l18 18"/></svg>';
  b.addEventListener('click', toggle);
  state.on(
    'music',
    (on) => {
      b.classList.toggle('active', !!on);
      b.setAttribute('aria-pressed', String(!!on));
      b.setAttribute('aria-label', on ? 'Music on (tap to mute)' : 'Music off (tap to play)');
      b.title = on ? 'Music on' : 'Music off';
    },
    true,
  );
  topbar.append(b);
}

function shortName(name) {
  return name
    .replace(/^(Porsche|Nissan|Lamborghini|Chevrolet|Toyota|Mazda|Chassis Lab) /, '')
    .replace(/\s*\(.*\)$/, '')
    .replace('911 GT3', 'GT3');
}

/** A short loop of white noise shared by every noise voice. */
function noise(ac, seconds) {
  const buf = ac.createBuffer(1, Math.floor(ac.sampleRate * seconds), ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

/** Bottom-centre rev counter: segmented rpm bar, gear, speed. DOM only, ≤ 30 Hz. */
function createTach() {
  const el = document.createElement('div');
  el.className = 'tach';
  el.hidden = true;
  el.innerHTML = `
    <div class="tach-bar"><div class="tach-fill"></div><div class="tach-red"></div></div>
    <div class="tach-row">
      <span class="tach-gear">N</span>
      <span class="tach-rpm">0</span><small>rpm</small>
      <span class="tach-speed">0</span><small>km/h</small>
      <span class="tach-name"></span>
    </div>`;
  document.body.append(el);
  const fill = el.querySelector('.tach-fill');
  const red = el.querySelector('.tach-red');
  const gearEl = el.querySelector('.tach-gear');
  const rpmEl = el.querySelector('.tach-rpm');
  const speedEl = el.querySelector('.tach-speed');
  const nameEl = el.querySelector('.tach-name');
  let enabled = true;
  let scale = 9000;
  let shown = '';
  let since = 1;
  return {
    enable(v) {
      enabled = v;
      if (!v) el.hidden = true;
    },
    setProfile(p) {
      scale = Math.ceil((p.limiter + 300) / 1000) * 1000;
      red.style.left = `${(p.redline / scale) * 100}%`;
      nameEl.textContent = p.name;
      shown = '';
    },
    update(m, driving, dt) {
      since += dt;
      const visible = enabled && m.phase !== 'off';
      if (el.hidden === visible) el.hidden = !visible;
      if (!visible || since < 1 / 30) return;
      const gear = m.phase !== 'run' ? '–' : !driving ? (m.p.electric ? 'P' : 'N') : m.p.electric ? 'D' : m.gear || 'N';
      const sig = `${Math.round(m.rpm / 25)}|${gear}|${Math.round(m.speed * 3.6)}|${m.rpm >= m.p.redline}`;
      if (sig === shown) return;
      shown = sig;
      since = 0;
      fill.style.transform = `scaleX(${Math.min(1, m.rpm / scale)})`;
      el.classList.toggle('redline', m.rpm >= m.p.redline - 150);
      gearEl.textContent = gear;
      rpmEl.textContent = Math.round(m.rpm / 10) * 10;
      speedEl.textContent = Math.round(m.speed * 3.6);
    },
  };
}
