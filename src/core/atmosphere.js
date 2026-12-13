import * as THREE from 'three';

/**
 * Time of day and weather for the garage (state keys timeOfDay, weather, wetPaint,
 * rainAnimate, autoLights; Scene tab, ui/scenePanel.js).
 *
 * The room is baked: its walls and floor are textures, its lights are emissive geometry.
 * So changing the hour is a re-tint, not a re-light:
 *   - walls, ceiling, floor, sign and each kind of LED fixture get a colour multiplier
 *     (core/garage.js hands out the materials, one LED mesh per fixture kind),
 *   - the key light, the hemisphere light, exposure and the fog follow,
 *   - and because paint reflects the room, the room is captured into the reflection map
 *     again once per change (environment.js `rebake`, hidden behind a short dip of the
 *     reflections so nothing visibly pops).
 * Every number eases towards its target, so a change is one smooth ~1 s transition.
 *
 * The garage stays a luxury garage in every mood; the floor stays matte (no reflections).
 * Weather adds exponential fog, rain streaks, water on the paint and glass, a darker floor
 * with rings where drops land (core/rain.js), and for a storm, lightning (the room's light
 * flashes). The headlights' own light, glare and beams live in core/lampFx.js and read in
 * the dark; this file tells them how dark and how hazy it is.
 *
 * Cost: nothing is drawn extra in the clear showroom default. Only rain and storms need
 * continuous frames; `update` reports that so main.js keeps rendering (and can cap it at
 * 30 fps on weak hardware).
 */

const RGB = (r, g, b) => [r, g, b];
const hex = (h) => {
  const c = new THREE.Color(h);
  return [c.r, c.g, c.b];
};

/** Everything a mood sets. Showroom is the garage exactly as it always was. */
const SHOWROOM = {
  shell: RGB(1, 1, 1),
  hex: RGB(1, 1, 1), ceiling: RGB(1, 1, 1), wall: RGB(1, 1, 1), cove: RGB(1, 1, 1), door: RGB(1, 1, 1), warm: RGB(1, 1, 1), ring: RGB(1, 1, 1),
  sign: 1,
  floor: RGB(1, 1, 1), floorLight: 1, furn: 1,
  keyColor: hex('#ffffff'), keyI: 1.35, keyPos: [3, 8, 2],
  hemiSky: hex('#dfe8ff'), hemiGround: hex('#16171a'), hemiI: 0.25,
  envI: 1, envAmbient: 0.6, exposure: 1,
  fog: hex('#27303d'), // the colour mist takes in this light
  spill: 0.7, glare: 0.55, haze: 0.05, rainLight: 0.42,
};

export const MOODS = {
  showroom: { label: 'Showroom', lamps: false, ...SHOWROOM },
  golden: {
    label: 'Golden', lamps: false, ...SHOWROOM,
    shell: RGB(1.1, 0.86, 0.62),
    hex: RGB(1.0, 0.78, 0.52), ceiling: RGB(1.0, 0.72, 0.46), wall: RGB(1.15, 0.82, 0.55), cove: RGB(1.3, 0.85, 0.5), door: RGB(1.5, 0.95, 0.5), warm: RGB(1.1, 0.9, 0.7), ring: RGB(1.3, 0.9, 0.55),
    sign: 0.95, floor: RGB(1.08, 0.9, 0.72), floorLight: 1.1,
    keyColor: hex('#ffb066'), keyI: 2.6, keyPos: [9, 2.6, 2.4],
    hemiSky: hex('#ffd2a0'), hemiGround: hex('#2a1810'), hemiI: 0.32,
    envI: 1.05, envAmbient: 0.7, exposure: 1.02, fog: hex('#5a3a22'),
    spill: 0.65, glare: 0.5, haze: 0.07, rainLight: 0.5,
  },
  dusk: {
    label: 'Dusk', lamps: true, ...SHOWROOM,
    shell: RGB(0.46, 0.6, 1.05),
    hex: RGB(0.34, 0.46, 0.85), ceiling: RGB(0.3, 0.4, 0.8), wall: RGB(0.7, 0.85, 1.25), cove: RGB(1.1, 0.8, 0.55), door: RGB(0.9, 0.7, 0.5), warm: RGB(1.2, 0.9, 0.65), ring: RGB(0.8, 1, 1.3),
    sign: 0.8, floor: RGB(0.5, 0.62, 1.0), floorLight: 0.95,
    keyColor: hex('#86a8ff'), keyI: 0.95, keyPos: [-3, 7, 4],
    hemiSky: hex('#6f8fe8'), hemiGround: hex('#10131f'), hemiI: 0.3,
    envI: 1, envAmbient: 0.42, exposure: 1.12, fog: hex('#1a2a4a'),
    spill: 0.9, glare: 0.85, haze: 0.11, rainLight: 0.5,
  },
  night: {
    label: 'Night', lamps: true, ...SHOWROOM,
    shell: RGB(0.2, 0.25, 0.42),
    hex: RGB(0.06, 0.08, 0.14), ceiling: RGB(0.05, 0.07, 0.12), wall: RGB(0.3, 0.4, 0.7), cove: RGB(0.95, 0.66, 0.42), door: RGB(0.45, 0.4, 0.5), warm: RGB(1.1, 0.8, 0.55), ring: RGB(0.75, 0.95, 1.4),
    sign: 0.5, floor: RGB(0.26, 0.3, 0.46), floorLight: 0.85,
    keyColor: hex('#6e90e6'), keyI: 1.0, keyPos: [-5, 6.5, 4.5],
    hemiSky: hex('#4a64b0'), hemiGround: hex('#08090f'), hemiI: 0.24,
    envI: 1, envAmbient: 0.2, exposure: 1.4, fog: hex('#0c1424'),
    spill: 1.15, glare: 1.15, haze: 0.18, rainLight: 0.34,
  },
  spot: {
    label: 'Spot', lamps: false, ...SHOWROOM,
    shell: RGB(0.07, 0.07, 0.09),
    hex: RGB(1.15, 1.1, 1.05), ceiling: RGB(0.05, 0.05, 0.06), wall: RGB(0.07, 0.07, 0.08), cove: RGB(0.12, 0.1, 0.1), door: RGB(0.05, 0.05, 0.06), warm: RGB(0.2, 0.17, 0.14), ring: RGB(1.2, 1.2, 1.3),
    sign: 0.3, floor: RGB(0.55, 0.55, 0.6), floorLight: 1.35,
    keyColor: hex('#fff3e2'), keyI: 2.3, keyPos: [1.5, 9, 1.2],
    hemiSky: hex('#d8d8e0'), hemiGround: hex('#08080a'), hemiI: 0.1,
    envI: 1, envAmbient: 0.12, exposure: 1.1, fog: hex('#1a1a1e'),
    spill: 1.0, glare: 0.9, haze: 0.1, rainLight: 0.4,
  },
};

/** Weather targets (all eased): rain amount 0..1, fog density, beam haze added, wind, storm flag. */
export const WEATHERS = {
  clear: { label: 'Clear', rain: 0, fog: 0, haze: 0, wind: 0, wet: 0 },
  mist: { label: 'Mist', rain: 0, fog: 0.042, haze: 0.22, wind: 0, wet: 0.12 },
  rain: { label: 'Rain', rain: 0.62, fog: 0.011, haze: 0.1, wind: 0.2, wet: 0.7 },
  storm: { label: 'Storm', rain: 1, fog: 0.02, haze: 0.16, wind: 0.5, wet: 1, storm: 1 },
};

// ---- flattened parameter vector (so a change is one lerp loop) ----
const KEYS = [
  ['shell', 3], ['hex', 3], ['ceiling', 3], ['wall', 3], ['cove', 3], ['door', 3], ['warm', 3], ['ring', 3],
  ['sign', 1], ['floor', 3], ['floorLight', 1], ['furn', 1],
  ['keyColor', 3], ['keyI', 1], ['keyPos', 3], ['hemiSky', 3], ['hemiGround', 3], ['hemiI', 1],
  ['envI', 1], ['exposure', 1], ['fog', 3], ['spill', 1], ['glare', 1], ['haze', 1], ['rainLight', 1],
  // weather
  ['rain', 1], ['fogD', 1], ['hazeW', 1], ['wind', 1], ['storm', 1],
];
const OFFSET = {};
let SIZE = 0;
for (const [k, n] of KEYS) {
  OFFSET[k] = SIZE;
  SIZE += n;
}

function pack(mood, weather) {
  const v = new Float32Array(SIZE);
  const put = (k, val) => {
    const a = Array.isArray(val) ? val : [val];
    for (let i = 0; i < a.length; i++) v[OFFSET[k] + i] = a[i];
  };
  for (const [k] of KEYS) if (mood[k] !== undefined) put(k, mood[k]);
  put('rain', weather.rain);
  put('fogD', weather.fog);
  put('hazeW', weather.haze);
  put('wind', weather.wind);
  put('storm', weather.storm ?? 0);
  put('furn', 1);
  return v;
}

const STORE = 'chassis.scene';

export function createAtmosphere({ state, bus, env, scene, spill, lampFx, rain, invalidate }) {
  const params = new URLSearchParams(location.search);
  restore(state, params);

  let cur = pack(MOODS[state.get('timeOfDay')], WEATHERS[state.get('weather')]);
  let tgt = cur.slice();
  let wetNow = state.get('wetPaint');
  let envDip = null; // { t, baked } while the reflections are being swapped
  let flash = 0;
  let lastStrike = -100;
  let nextStrike = 4;
  let clock = 0;
  let suppressed = false;
  let autoOn = false; // the headlights were switched on by a dark mood, not by the user
  let settingLights = false;
  const out = { exposure: 1 };
  const baseSign = env.signMat.color.clone();
  const keyPos = new THREE.Vector3();

  const get = (v, k, n = 1) => (n === 1 ? v[OFFSET[k]] : Array.from(v.subarray(OFFSET[k], OFFSET[k] + n)));

  /** write a parameter vector into the scene (materials, lights, fog, helpers) */
  function apply(v, { dip = 1, wet = wetNow } = {}) {
    const rgb = (k) => [v[OFFSET[k]], v[OFFSET[k] + 1], v[OFFSET[k] + 2]];
    const f = flash;
    const boost = 1 + f * 1.8; // lightning lights the whole room, bluish
    const [sr, sg, sb] = rgb('shell');
    for (const m of env.shell) m.color.setRGB(sr * boost, sg * boost, sb * (1 + f * 2.4));
    for (const k of ['hex', 'ceiling', 'wall', 'cove', 'door', 'warm', 'ring']) {
      const [r, g, b] = rgb(k);
      env.ledMats[k].color.setRGB(r, g, b);
    }
    env.signMat.color.copy(baseSign).multiplyScalar(v[OFFSET.sign]);
    for (const m of env.furnitureMats) m.envMapIntensity = v[OFFSET.furn];
    // wet tiles are darker (and still matte)
    const dark = 1 - 0.3 * wet;
    const [fr, fg, fb] = rgb('floor');
    for (const m of [env.floorMat, env.platformMat]) {
      m.color.setRGB(fr * dark * boost, fg * dark * boost, fb * dark * (1 + f * 2.4));
      m.lightMapIntensity = env.lightMapIntensity * v[OFFSET.floorLight];
    }
    const [kr, kg, kb] = rgb('keyColor');
    env.key.color.setRGB(kr, kg, kb);
    env.key.intensity = v[OFFSET.keyI] + f * 2.5;
    env.key.position.set(v[OFFSET.keyPos], v[OFFSET.keyPos + 1], v[OFFSET.keyPos + 2]);
    env.hemi.color.setRGB(...rgb('hemiSky'));
    env.hemi.groundColor.setRGB(...rgb('hemiGround'));
    env.hemi.intensity = v[OFFSET.hemiI] + f * 1.6;
    scene.environmentIntensity = v[OFFSET.envI] * dip * (1 + f * 1.2);
    out.exposure = v[OFFSET.exposure];
    const fogC = rgb('fog');
    if (scene.fog) {
      // (AR takes the fog away while the camera shows the real room)
      scene.fog.color.setRGB(fogC[0] * (1 + f * 1.5), fogC[1] * (1 + f * 1.5), fogC[2] * (1 + f * 1.8));
      scene.fog.density = v[OFFSET.fogD];
    }
    // lamps + rain
    lampFx.setMood({
      spill: v[OFFSET.spill],
      glare: v[OFFSET.glare] * (1 - Math.min(0.5, v[OFFSET.fogD] * 14)),
      haze: v[OFFSET.haze] + v[OFFSET.hazeW],
    });
    const l = rain.look;
    l.amount = v[OFFSET.rain];
    l.light = v[OFFSET.rainLight];
    l.beam = 1.3;
    l.wind = v[OFFSET.wind] + 0.08;
    l.flash = f;
    l.wet = wet;
    l.animate = state.get('rainAnimate');
    l.tint = [0.55 + f * 0.3, 0.65 + f * 0.3, 0.82 + f * 0.2];
  }

  /** the reflections are the room as the car sees it: capture it again for the new light */
  function rebake() {
    const saved = cur;
    cur = tgt;
    apply(tgt, { dip: 1 });
    const on = spill.uniforms.uSpillOn.value;
    spill.uniforms.uSpillOn.value = 0;
    try {
      env.rebake(get(tgt, 'envAmbient'));
    } finally {
      spill.uniforms.uSpillOn.value = on;
      cur = saved;
    }
  }

  function setMood() {
    tgt = pack(MOODS[state.get('timeOfDay')], WEATHERS[state.get('weather')]);
    envDip = { t: 0, baked: false };
    invalidate();
  }
  function setWeather() {
    const w = WEATHERS[state.get('weather')];
    tgt = pack(MOODS[state.get('timeOfDay')], w);
    state.set('wetPaint', w.wet); // the slider follows the weather, and can be adjusted after
    if (!w.storm) flash = 0;
    invalidate();
  }

  state.on('timeOfDay', (id) => {
    const mood = MOODS[id];
    setMood();
    if (state.get('autoLights')) {
      settingLights = true;
      if (mood.lamps && !state.get('headlights')) {
        state.set('headlights', true);
        autoOn = true;
      } else if (!mood.lamps && autoOn) {
        state.set('headlights', false);
        autoOn = false;
      }
      settingLights = false;
    }
    save();
  });
  state.on('weather', () => {
    setWeather();
    bus.emit('weather:change', { weather: state.get('weather'), rain: WEATHERS[state.get('weather')].rain, storm: !!WEATHERS[state.get('weather')].storm });
    save();
  });
  state.on('headlights', () => {
    if (!settingLights) autoOn = false; // the user took over
  });
  state.on('wetPaint', save);
  state.on('rainAnimate', () => {
    apply(cur, { dip: dipFactor() });
    invalidate();
    save();
  });
  state.on('renderMode', (m) => {
    suppressed = m === 'clay' || m === 'blueprint';
    lampFx.setSuppressed(suppressed);
    rain.setSuppressed(suppressed);
  }, true);

  const dipFactor = () => (envDip ? 1 - 0.6 * Math.sin(Math.PI * Math.min(1, envDip.t)) : 1);

  // first apply: jump straight to the stored mood, with its own reflections
  tgt = pack(MOODS[state.get('timeOfDay')], WEATHERS[state.get('weather')]);
  cur = tgt.slice();
  if (state.get('timeOfDay') !== 'showroom') rebake();
  const storedWet = params.has('weather') ? undefined : readStore().wetPaint; // a link's weather brings its own wetness
  state.set('wetPaint', params.has('wet') ? Number(params.get('wet')) : storedWet ?? WEATHERS[state.get('weather')].wet);
  wetNow = state.get('wetPaint');
  apply(cur);
  lampFx.setMood({ spill: get(cur, 'spill'), glare: get(cur, 'glare'), haze: get(cur, 'haze') + get(cur, 'hazeW') });
  if (state.get('autoLights') && MOODS[state.get('timeOfDay')].lamps && !state.get('headlights')) {
    state.set('headlights', true);
    autoOn = true;
  }

  {
    const w = WEATHERS[state.get('weather')];
    bus.emit('weather:change', { weather: state.get('weather'), rain: w.rain, storm: !!w.storm }); // the sound module listens
  }

  function save() {
    try {
      localStorage.setItem(
        STORE,
        JSON.stringify({
          timeOfDay: state.get('timeOfDay'), weather: state.get('weather'), wetPaint: state.get('wetPaint'),
          rainAnimate: state.get('rainAnimate'), autoLights: state.get('autoLights'),
        }),
      );
    } catch {
      /* private mode: the scene lasts for this page only */
    }
  }
  state.on('autoLights', save);

  /** @returns true while the light or the weather moves on its own (keep drawing frames) */
  function update(dt) {
    clock += dt;
    let changing = false;
    // ease the parameter vector towards the target
    const k = 1 - Math.exp(-dt * 4.2);
    let err = 0;
    for (let i = 0; i < SIZE; i++) {
      const d = tgt[i] - cur[i];
      if (d !== 0) {
        err = Math.max(err, Math.abs(d));
        cur[i] += Math.abs(d) < 0.0008 ? d : d * k;
      }
    }
    if (err > 0) changing = true;
    // water on the paint comes and goes more slowly than the light
    const wetTarget = state.get('wetPaint');
    if (wetNow !== wetTarget) {
      wetNow += (wetTarget - wetNow) * (1 - Math.exp(-dt * 1.6));
      if (Math.abs(wetNow - wetTarget) < 0.004) wetNow = wetTarget;
      changing = true;
    }
    // reflection swap behind the dip
    if (envDip) {
      envDip.t += dt / 1.0;
      if (!envDip.baked && envDip.t >= 0.5) {
        envDip.baked = true;
        rebake();
      }
      changing = true;
      if (envDip.t >= 1) envDip = null;
    }
    // lightning
    const storm = get(cur, 'storm') > 0.5;
    if (storm) {
      if (clock >= nextStrike) {
        lastStrike = clock;
        nextStrike = clock + 4 + Math.random() * 8;
        bus.emit('weather:thunder', { delay: 0.4 + Math.random() * 1.8 });
      }
      const t = clock - lastStrike;
      const pulse = (t0, a, k) => (t < t0 ? 0 : a * Math.exp(-(t - t0) * k));
      flash = Math.max(pulse(0, 1, 11), pulse(0.13, 0.75, 13), pulse(0.27, 0.9, 10));
      if (flash < 0.01) flash = 0;
    } else if (flash) flash = 0;
    const raining = get(cur, 'rain') > 0.001;
    if (changing || flash > 0 || raining) apply(cur, { dip: dipFactor(), wet: wetNow });
    const animating = rain.update(dt);
    const lit = lampFx.update(dt);
    return changing || flash > 0 || animating || lit;
  }

  /**
   * AR (ar/session.js) draws the car in the room the camera sees and runs its own frame loop:
   * no rain streaks, lamp glare or beams (they are placed for the garage), no rain sound.
   * The wet paint stays and keeps following the car; the light of the chosen mood stays too.
   */
  function setAr(on) {
    lampFx.setSuspended(on);
    rain.setSuppressed(on || suppressed);
    const w = WEATHERS[state.get('weather')];
    bus.emit('weather:change', on ? { weather: 'clear', rain: 0, storm: false } : { weather: state.get('weather'), rain: w.rain, storm: !!w.storm });
    invalidate();
  }
  /** one AR frame: the water on the paint tracks the car's pose (it is drawn in car space) */
  function tickAr(dt) {
    rain.update(dt);
  }

  return {
    update,
    setAr,
    tickAr,
    get exposure() {
      return out.exposure;
    },
    get raining() {
      return get(cur, 'rain') > 0.001;
    },
    MOODS,
    WEATHERS,
    refreshLamps: () => lampFx.refresh(),
  };
}

function readStore() {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? '{}') || {};
  } catch {
    return {};
  }
}

/** Remembered choice (and ?time= / ?weather= / ?wet= in the URL, for links and tests). */
function restore(state, params) {
  const s = readStore();
  const time = params.get('time') ?? s.timeOfDay;
  const weather = params.get('weather') ?? s.weather;
  if (MOODS[time]) state.set('timeOfDay', time);
  if (WEATHERS[weather]) state.set('weather', weather);
  if (typeof s.rainAnimate === 'boolean') state.set('rainAnimate', s.rainAnimate);
  if (typeof s.autoLights === 'boolean') state.set('autoLights', s.autoLights);
}
