/**
 * Engine sound + drivetrain profiles, one per car in the planned lineup.
 *
 * Everything here drives the synthesized engine in `src/audio/`. No recordings are
 * used, so there are no licences to track: each sound is built from the engine's
 * physics (cylinder count, firing order evenness, rev range, induction) plus a few
 * tone controls. Numbers are public spec-sheet values, rounded.
 *
 * Fields
 *  - name, engine            display text
 *  - firings, cycleRevs      combustion events per cycle and crank revs per cycle.
 *                            4-stroke piston: firings = cylinders, cycleRevs = 2.
 *                            Wankel rotary: firings = rotors, cycleRevs = 1 (one power
 *                            pulse per rotor per eccentric-shaft rev).
 *  - idle, redline, limiter  rpm
 *  - revUp, revDown          free-revving rate in rpm/s (light flywheel = fast)
 *  - gears, finalDrive       gearbox ratios, tyreRadius in metres
 *  - tone.rolloff            spectral slope of the firing harmonics (lower = brighter)
 *  - tone.uneven             energy between firing harmonics (burble, rasp, lumpiness)
 *  - tone.halfOrder          extra weight at half the firing order (cross-plane V8 burble,
 *                            rotary "brap")
 *  - tone.drive              waveshaper drive (grit), 0..1
 *  - tone.lp                 [cutoff at idle, cutoff at redline] of the exhaust low-pass, Hz
 *  - tone.q                  low-pass resonance
 *  - tone.formant            [Hz, dB, Q] exhaust resonance peak
 *  - tone.noise              combustion noise (pulsed at the firing frequency)
 *  - tone.intake             intake roar under load at high rpm
 *  - turbo                   null, or { whine: [Hz at no boost, Hz at full], gain, spool (s), bov }
 *  - pops                    overrun crackle amount 0..1
 *  - gain                    loudness trim
 *  - horn                    [low Hz, high Hz] dual-tone horn, `hornTone` brightness 0..1
 *  - electric, motor         electric drive unit instead of an engine (see EngineSynth):
 *                            motor.orders [[multiple of shaft speed, gain]], gear mesh
 *                            (gearTeeth, gearRatio, gearGain), inverter carrier [Hz, Hz]
 *                            + inverterGain, road (tyre/wind noise level)
 */
export const ENGINE_PROFILES = {
  gt3: {
    name: 'Porsche 911 GT3 (992)',
    engine: '4.0 L flat-6, naturally aspirated',
    firings: 6,
    cycleRevs: 2,
    idle: 950,
    redline: 9000,
    limiter: 9100,
    revUp: 13000,
    revDown: 7500,
    gears: [3.75, 2.38, 1.72, 1.34, 1.11, 0.96, 0.84],
    finalDrive: 4.17,
    tyreRadius: 0.345,
    tone: {
      rolloff: 0.85,
      uneven: 0.12,
      halfOrder: 0.1,
      drive: 0.55,
      lp: [1600, 9000],
      q: 1.4,
      formant: [1500, 6, 1.2],
      noise: 0.22,
      intake: 0.45,
    },
    turbo: null,
    pops: 0.3,
    gain: 0.9,
    horn: [420, 510],
    hornTone: 0.6,
  },

  gtr: {
    name: 'Nissan GT-R (R35)',
    engine: '3.8 L twin-turbo V6',
    firings: 6,
    cycleRevs: 2,
    idle: 750,
    redline: 7100,
    limiter: 7100,
    revUp: 7500,
    revDown: 5000,
    gears: [4.06, 2.3, 1.59, 1.25, 1.0, 0.8],
    finalDrive: 3.7,
    tyreRadius: 0.355,
    tone: {
      rolloff: 1.2,
      uneven: 0.2,
      halfOrder: 0.15,
      drive: 0.35,
      lp: [800, 4200],
      q: 1.0,
      formant: [520, 5, 1.0],
      noise: 0.2,
      intake: 0.25,
    },
    turbo: { whine: [2200, 6500], gain: 0.05, spool: 0.6, bov: 0.6 },
    pops: 0.15,
    gain: 1.0,
    horn: [400, 500],
    hornTone: 0.5,
  },

  huracan: {
    name: 'Lamborghini Huracán',
    engine: '5.2 L V10, naturally aspirated',
    firings: 10,
    cycleRevs: 2,
    idle: 1000,
    redline: 8500,
    limiter: 8700,
    revUp: 11000,
    revDown: 7000,
    gears: [3.13, 2.59, 1.96, 1.57, 1.24, 1.0, 0.84],
    finalDrive: 3.94,
    tyreRadius: 0.35,
    tone: {
      rolloff: 0.8,
      uneven: 0.18,
      halfOrder: 0.2,
      drive: 0.7,
      lp: [1300, 9500],
      q: 1.6,
      formant: [1100, 6, 1.0],
      noise: 0.3,
      intake: 0.35,
    },
    turbo: null,
    pops: 0.85,
    gain: 0.85,
    horn: [470, 590],
    hornTone: 0.75,
  },

  c8: {
    name: 'Chevrolet Corvette (C8)',
    engine: '6.2 L V8, cross-plane crank',
    firings: 8,
    cycleRevs: 2,
    idle: 650,
    redline: 6500,
    limiter: 6600,
    revUp: 8000,
    revDown: 5000,
    gears: [2.91, 1.76, 1.22, 0.97, 0.81, 0.67, 0.53, 0.48],
    finalDrive: 5.17,
    tyreRadius: 0.36,
    tone: {
      rolloff: 1.25,
      uneven: 0.45,
      halfOrder: 0.75,
      drive: 0.6,
      lp: [650, 4000],
      q: 1.2,
      formant: [300, 7, 0.9],
      noise: 0.35,
      intake: 0.15,
    },
    turbo: null,
    pops: 0.55,
    gain: 1.0,
    horn: [360, 450],
    hornTone: 0.45,
  },

  supra: {
    name: 'Toyota Supra (A80)',
    engine: '3.0 L twin-turbo inline-6 (2JZ)',
    firings: 6,
    cycleRevs: 2,
    idle: 800,
    redline: 6800,
    limiter: 7000,
    revUp: 8500,
    revDown: 5500,
    gears: [3.83, 2.36, 1.69, 1.31, 1.0, 0.79],
    finalDrive: 3.27,
    tyreRadius: 0.33,
    tone: {
      rolloff: 1.0,
      uneven: 0.06,
      halfOrder: 0.0,
      drive: 0.45,
      lp: [950, 5500],
      q: 1.2,
      formant: [780, 5, 1.0],
      noise: 0.2,
      intake: 0.25,
    },
    turbo: { whine: [1800, 5200], gain: 0.07, spool: 0.9, bov: 1.0 },
    pops: 0.3,
    gain: 0.95,
    horn: [400, 490],
    hornTone: 0.5,
  },

  rx7: {
    name: 'Mazda RX-7 (FD)',
    engine: '1.3 L twin-turbo twin-rotor Wankel (13B)',
    firings: 2,
    cycleRevs: 1,
    idle: 800,
    redline: 8000,
    limiter: 8000,
    revUp: 14000,
    revDown: 9000,
    gears: [3.48, 2.02, 1.39, 1.0, 0.72],
    finalDrive: 4.1,
    tyreRadius: 0.33,
    tone: {
      rolloff: 0.7,
      uneven: 0.3,
      halfOrder: 0.45,
      drive: 0.75,
      lp: [1100, 7000],
      q: 1.5,
      formant: [900, 6, 1.1],
      noise: 0.35,
      intake: 0.2,
    },
    turbo: { whine: [2000, 6000], gain: 0.05, spool: 0.7, bov: 0.8 },
    pops: 0.7,
    gain: 0.85,
    horn: [440, 525],
    hornTone: 0.55,
  },

  m4csl: {
    name: 'BMW M4 CSL',
    engine: '3.0 L twin-turbo inline-6 (S58)',
    firings: 6,
    cycleRevs: 2,
    idle: 800,
    redline: 7200,
    limiter: 7300,
    revUp: 9500,
    revDown: 6500,
    gears: [5.0, 3.2, 2.14, 1.72, 1.31, 1.0, 0.82, 0.64],
    finalDrive: 3.15,
    tyreRadius: 0.35,
    tone: {
      rolloff: 0.95,
      uneven: 0.08,
      halfOrder: 0.05,
      drive: 0.6,
      lp: [1100, 7500],
      q: 1.3,
      formant: [1000, 5, 1.1],
      noise: 0.25,
      intake: 0.35,
    },
    turbo: { whine: [2600, 7000], gain: 0.045, spool: 0.5, bov: 0.5 },
    pops: 0.55,
    gain: 0.9,
    horn: [400, 500],
    hornTone: 0.55,
  },

  turbo930: {
    name: 'Porsche 911 Turbo (930)',
    engine: '3.3 L turbocharged flat-6, air-cooled',
    firings: 6,
    cycleRevs: 2,
    idle: 900,
    redline: 6800,
    limiter: 7000,
    revUp: 8000,
    revDown: 5500,
    gears: [3.18, 1.83, 1.26, 0.89],
    finalDrive: 4.22,
    tyreRadius: 0.32,
    tone: {
      rolloff: 0.9,
      uneven: 0.22,
      halfOrder: 0.15,
      drive: 0.6,
      lp: [1000, 6500],
      q: 1.5,
      formant: [800, 6, 1.0],
      noise: 0.4, // air-cooled: no water jacket, a lot of mechanical clatter
      intake: 0.3,
    },
    turbo: { whine: [1800, 6500], gain: 0.07, spool: 1.4, bov: 0.9 }, // big single turbo, famous lag
    pops: 0.35,
    gain: 0.9,
    horn: [380, 470],
    hornTone: 0.4,
  },

  cgt: {
    name: 'Porsche Carrera GT',
    engine: '5.7 L V10, naturally aspirated',
    firings: 10,
    cycleRevs: 2,
    idle: 1000,
    redline: 8400,
    limiter: 8500,
    revUp: 15000, // tiny carbon clutch and light flywheel: famously fast revving
    revDown: 9000,
    gears: [3.82, 2.37, 1.73, 1.36, 1.12, 0.94],
    finalDrive: 4.44,
    tyreRadius: 0.35,
    tone: {
      rolloff: 0.75,
      uneven: 0.12,
      halfOrder: 0.12,
      drive: 0.65,
      lp: [1500, 11000],
      q: 1.7,
      formant: [1400, 7, 1.1],
      noise: 0.25,
      intake: 0.5,
    },
    turbo: null,
    pops: 0.4,
    gain: 0.85,
    horn: [430, 540],
    hornTone: 0.65,
  },

  nevera: {
    name: 'Rimac Nevera',
    engine: 'Four electric motors, 1408 kW',
    electric: true,
    firings: 1,
    cycleRevs: 1,
    idle: 0,
    redline: 21000,
    limiter: 21000,
    revUp: 14000,
    revDown: 9000,
    gears: [1],
    finalDrive: 7.0, // single reduction gear per motor (motor rpm at 412 km/h ~ 20k)
    tyreRadius: 0.36,
    motor: {
      orders: [[8, 1], [16, 0.35], [24, 0.25]], // 4 pole pairs × 2 → strongest at 8× shaft speed
      gearTeeth: 29, // mesh frequency = teeth × input shaft speed / ratio of this stage
      gearRatio: 1,
      gearGain: 0.18,
      inverter: [1600, 2400], // carrier steps (Hz) heard at low speed
      inverterGain: 0.05,
      road: 0.25,
    },
    tone: { rolloff: 1, uneven: 0, halfOrder: 0, drive: 0, lp: [3000, 12000], q: 0.7, formant: [1000, 0, 1], noise: 0, intake: 0 },
    turbo: null,
    pops: 0,
    gain: 0.8,
    horn: [450, 560],
    hornTone: 0.6,
  },

  chassis: {
    name: 'Chassis Lab 2.0T (current model)',
    engine: '2.0 L turbo inline-4',
    firings: 4,
    cycleRevs: 2,
    idle: 850,
    redline: 7000,
    limiter: 7000,
    revUp: 9000,
    revDown: 6000,
    gears: [3.62, 2.19, 1.41, 1.0, 0.83, 0.68],
    finalDrive: 3.46,
    tyreRadius: 0.33,
    tone: {
      rolloff: 1.0,
      uneven: 0.15,
      halfOrder: 0.1,
      drive: 0.45,
      lp: [900, 5000],
      q: 1.1,
      formant: [650, 5, 1.0],
      noise: 0.25,
      intake: 0.25,
    },
    turbo: { whine: [2400, 6200], gain: 0.04, spool: 0.6, bov: 0.6 },
    pops: 0.2,
    gain: 1.0,
    horn: [410, 505],
    hornTone: 0.5,
  },
};

export const DEFAULT_ENGINE_PROFILE = 'gt3';

export function engineProfile(id) {
  return ENGINE_PROFILES[id] ?? ENGINE_PROFILES[DEFAULT_ENGINE_PROFILE];
}
