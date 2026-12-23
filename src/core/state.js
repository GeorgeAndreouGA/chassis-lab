/**
 * Central car/scene state. UI writes here; modules react via state.on(key, fn).
 * Keep every user-facing setting in DEFAULTS so it is discoverable in one place.
 */
export const DEFAULTS = Object.freeze({
  // Configurator (paint, wheels, materials)
  paintColor: '#b3121f',
  paintFinish: 'metallic', // gloss | metallic | matte | pearl
  wheelStyle: 'factory', // factory (the model's own) | sport5 | mesh10 | turbine | aero
  rimSize: 19, // inches: 18 | 19 | 20
  rimColor: '#c9ccd1',
  rimFinish: 'satin', // satin | gloss | polished
  caliperColor: '#d4a017',
  leatherColor: '#3a2a22',
  trimMaterial: 'carbon', // carbon | aluminium | wood

  // Lights
  headlights: false,
  drl: true,
  hazards: false,
  brakeLights: false,
  ambientLight: true,
  ambientColor: '#ff8a3d',
  highBeam: false,
  indicator: 'off', // off | left | right (self-cancels when the steering returns to centre)
  sequentialIndicators: true,

  // Scene (core/atmosphere.js, Scene tab): the garage's light and the weather in it
  timeOfDay: 'showroom', // showroom | golden | dusk | night | spot
  weather: 'clear', // clear | mist | rain | storm
  wetPaint: 0, // 0..1 water beads on the paint and glass (follows the weather, adjustable)
  rainAnimate: true, // false freezes the rain: a crisp still, and no continuous drawing on a Pi
  autoLights: true, // dusk and night switch the headlights on by themselves
  weatherSound: true, // rain and thunder sound (follows the Sound switch and volume)

  // Animations (targets 0..1 unless noted)
  doorL: 0,
  doorR: 0,
  hood: 0,
  trunk: 0,
  engineRunning: false,
  driving: false,
  speedKmh: 40,
  steer: 0, // -1..1, + = right turn (mean road-wheel angle = steer × 35°)
  turntable: false,
  hoist: 0,
  engineSlowMo: 0.1, // engine animation speed as a fraction of real rpm (0.02..1)

  // Sound (src/audio/): engine + horn are synthesized live, see data/engineProfiles.js
  engineProfile: 'gt3', // an id from data/engineProfiles.js (each car sets its own on load)
  sound: true,
  soundVolume: 0.7, // 0..1
  revCounter: true, // rev counter overlay while the engine runs
  music: true, // background music (audio/music.js); always ducks under the engine and horn
  musicVolume: 0.5, // 0..1, remembered per browser

  // Inspection
  explode: 0, // 0..1
  explodeLabels: true, // part labels + leader lines while exploded
  isolateSystem: 'all', // 'all' or a PARTS[id].system value (see src/data/parts.js)
  renderMode: 'realistic', // realistic | xray (ghost cutaway, car/ghost.js) | clay | blueprint
  ghostCut: 0, // 0..1 ghost cutaway: slice the body from the side facing the camera to the centreline
  ghostCases: true, // ghost: engine / gearbox / motor cases see-through so the moving parts show
  ghostColors: false, // ghost: colour the mechanical parts by system
  combustion: true, // engine animation: glow in each cylinder as it fires

  // Aero view (src/aero/)
  aero: false, // the Aero view is open (key A)
  aeroSpeed: 200, // km/h shown by the view: drives the arrows, the numbers and how fast the air streams
  aeroLines: true, // animated airflow lines
  aeroPressure: false, // body painted by surface pressure
  aeroForces: true, // downforce and drag arrows

  // Test lab (src/perf/): dyno, gears, test runs, size
  lab: false, // the test lab card is open (key K)

  // Quality
  quality: 'auto', // auto | low | medium | high | ultra
  carDetail: 'auto', // auto | mobile | full  which car file loads (core/device.js); changing it reloads
});

export class State {
  #values = { ...DEFAULTS };
  #listeners = new Map();

  get(key) {
    return this.#values[key];
  }

  set(key, value) {
    if (this.#values[key] === value) return;
    this.#values[key] = value;
    for (const fn of this.#listeners.get(key) ?? []) fn(value, key);
    for (const fn of this.#listeners.get('*') ?? []) fn(value, key);
  }

  toggle(key) {
    const v = this.get(key);
    this.set(key, typeof v === 'number' ? (v > 0.5 ? 0 : 1) : !v);
  }

  /** Subscribe to a key ('*' for all). Calls fn immediately when `immediate` is true. */
  on(key, fn, immediate = false) {
    if (!this.#listeners.has(key)) this.#listeners.set(key, new Set());
    this.#listeners.get(key).add(fn);
    if (immediate && key !== '*') fn(this.get(key), key);
    return () => this.#listeners.get(key)?.delete(fn);
  }

  snapshot() {
    return { ...this.#values };
  }
}
