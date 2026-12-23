/**
 * PERFORMANCE MODEL for the Dyno card (src/perf/index.js). Pure JS: no DOM, no
 * three.js, so tools/check-perf.mjs can run it for the whole lineup.
 *
 * It is built only from data each car already has:
 *   power, torque, weight   the description text (data/specs.js)
 *   rpm range, gears, tyre  the engine sound profile (data/engineProfiles.js)
 *   engine, drive, layout   data/powertrains.js
 *   Cd, downforce           data/aero.js
 *   size                    the baked model (manifest `baked.size`)
 * so a new car needs nothing here.
 *
 * The torque curve is a model drawn through the published peaks, and the runs are a
 * point-mass simulation: tyre grip with weight transfer, engine force through the
 * gears, drag, rolling resistance, downforce and shift time. Both are close to the
 * real cars but are not measurements, and the card says so.
 */

export const G = 9.81;
const AIR = 1.2; // kg/m³
const CRR = 0.012; // rolling resistance
const PS_W = 735.5;
const KMH = 1 / 3.6;
export const QUARTER_MILE = 402.336;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rpmToRad = (rpm) => (rpm * Math.PI) / 30;

/** The rpm a spec text gives ("at 8,400 rpm", "from 2,000 to 6,000 rpm"): [lo, hi] or null. */
export function rpmIn(text) {
  const m = /(?:at|from)\s+(\d{1,2},?\d{3})(?:\s*(?:[–-]|to)\s*(\d{1,2},?\d{3}))?\s*rpm/i.exec(text ?? '');
  if (!m) return null;
  const lo = +m[1].replace(',', '');
  return [lo, m[2] ? +m[2].replace(',', '') : lo];
}

/**
 * @param {object} p
 * @param {object} p.n        numericSpecs() of the car
 * @param {object} p.specs    the description's spec texts
 * @param {object} p.profile  engine sound profile
 * @param {object} p.pt       powertrain entry (may be undefined)
 * @param {object} p.aero     aeroFor(id)
 * @param {object} p.info     manifest entry
 * @param {string} p.drive    'RWD' | 'FWD' | 'AWD'
 * @returns the car's numbers, or null when power or weight is not published
 */
export function carModel({ n, specs = {}, profile, pt, aero, info = {}, drive }) {
  const ps = n.power?.v;
  const kerb = n.weight?.v ?? info.specs?.weight;
  if (!ps || !kerb || !profile) return null;
  const power = ps * PS_W;
  const electric = !!profile.electric;
  const induction = pt?.engine?.induction?.type ?? (profile.turbo ? 'turbo' : 'na');
  const year = n.year?.v ?? pt?.year ?? 2015;
  const cls = info.class ?? '';
  const weightText = specs.weight ?? '';
  const race = /le mans|group c|gt1|formula|GT racing/i.test(cls);
  const f1 = /formula/i.test(cls);

  // what the car weighs on the road: fluids for "dry" figures, plus a driver
  let mass = kerb;
  if (/\bdry\b/i.test(weightText)) mass += 80;
  if (!/with the driver/i.test(weightText)) mass += 75;
  if (/at least/i.test(weightText) && !/with the driver/i.test(weightText)) mass += 60; // racing fuel

  const torque = torqueCurve({ power, torqueNm: n.torque?.v, specs, profile, induction });

  // tyres: what was fitted in period, stickier on track cars, slicks on racers
  let mu = year < 1970 ? 0.95 : year < 1985 ? 1.05 : year < 1998 ? 1.15 : year < 2010 ? 1.25 : 1.34;
  if (/hypercar|track/i.test(cls)) mu += 0.08;
  if (race) mu = f1 ? (year >= 2000 ? 1.75 : 1.55) : year >= 1980 ? 1.6 : 1.45;
  else if (/rally/i.test(cls)) mu = 1.25;

  const layout = pt?.layout ?? 'front';
  const rearShare = electric ? 0.52 : { front: 0.5, 'front-mid': 0.53, mid: 0.59, rear: 0.62 }[layout] ?? 0.52;
  const size = info.baked?.size; // [length, height, width] in m
  const length = size?.[0] ?? (info.specs?.length ?? 4500) / 1000;
  // frontal area from the model's box; open-wheel cars are mostly gaps
  const area = size ? size[1] * size[2] * (f1 ? 0.62 : 0.79) : 2.0;
  const gearbox = pt?.gearbox?.type ?? 'dct';

  const car = {
    id: info.id,
    power,
    ps,
    mass,
    kerb,
    torque,
    electric,
    induction,
    mu,
    drive,
    closeGeared: race || /rally/i.test(cls), // geared for the top speed it actually sees
    rearShare,
    cgRatio: race ? 0.12 : /rally/i.test(cls) ? 0.21 : 0.19, // centre of gravity height / wheelbase
    cd: aero.cd,
    area,
    downforce200: aero.downforce,
    gears: profile.gears,
    finalDrive: profile.finalDrive,
    tyreRadius: profile.tyreRadius,
    idle: profile.idle,
    redline: profile.redline,
    limiter: profile.limiter,
    efficiency: electric ? 0.92 : drive === 'AWD' ? 0.85 : 0.88,
    shiftTime: electric ? 0 : { manual: 0.28, amt: 0.18, auto: 0.14, dct: 0.05, lst: 0.02, single: 0 }[gearbox] ?? 0.15,
    abs: year >= 1995,
    year,
    length,
    official: { zeroTo100: n.zeroTo100, topSpeed: n.topSpeed },
  };
  if (car.electric) car.gears = [1];
  stretchGearing(car);
  car.vmax = topSpeed(car);
  car.tyreMu = mu; // what braking uses: the grip the tyres of that day really had
  fitLaunch(car);
  return car;
}

/**
 * Launch grip is the one number a spec sheet cannot give. Where the maker quotes a
 * 0–100 time, the traction grip is set to meet it (within ±18% of the tyre estimate);
 * the other runs then follow from the model.
 */
function fitLaunch(car) {
  const off = car.official.zeroTo100?.v;
  if (!off || car.vmax < 100 * KMH * 1.015) return;
  const base = car.mu;
  let lo = base * 0.82;
  let hi = base * 1.18;
  for (let i = 0; i < 12; i++) {
    car.mu = (lo + hi) / 2;
    if (simulate(car, RUNS[0]).time > off) lo = car.mu;
    else hi = car.mu;
  }
}

/**
 * The gear ratios come from the sound profile. Where they would run out of revs
 * before the car's published top speed, the upper gears are lengthened to reach it
 * (first gear, and so the launch, stays as it is). Racing and rally cars are geared
 * to their top speed, so theirs are also shortened where the profile reaches far past it.
 */
function stretchGearing(car) {
  const off = car.official.topSpeed?.v;
  if (!off || car.electric) return;
  const topKmh = (car.limiter * 2 * Math.PI * car.tyreRadius * 0.06) / (car.gears.at(-1) * car.finalDrive);
  const s = car.closeGeared && topKmh > off * 1.15 ? topKmh / (off * 1.08) : Math.min(1, topKmh / (off * 1.04));
  const n = car.gears.length;
  if (s !== 1 && n > 1) car.gears = car.gears.map((r, i) => r * s ** (i / (n - 1)));
}

/**
 * A torque curve through the published peaks, such that power peaks at exactly the
 * published figure.
 * @returns {{ at(rpm): number, peakNm, peakNmRpm: [lo, hi], peakW, peakWRpm, estimated: string[] }}
 */
export function torqueCurve({ power, torqueNm, specs = {}, profile, induction }) {
  const { redline, limiter, idle, electric } = profile;
  const estimated = [];

  if (electric) {
    // constant torque from standstill, then constant power
    const tMax = torqueNm ?? power / rpmToRad(limiter * 0.3);
    if (!torqueNm) estimated.push('torque');
    const base = (power / tMax) * (30 / Math.PI);
    return {
      at: (rpm) => Math.min(tMax, power / rpmToRad(Math.max(rpm, 1))),
      peakNm: tMax,
      peakNmRpm: [0, base],
      peakW: power,
      peakWRpm: base,
      estimated,
    };
  }

  const turbo = induction === 'turbo';
  const sc = induction === 'sc';
  let rpmP = rpmIn(specs.power)?.[1];
  if (!rpmP || rpmP > limiter) {
    rpmP = Math.round((redline * (turbo ? 0.82 : 0.9)) / 100) * 100;
    estimated.push('power rpm');
  }
  const tAtP = power / rpmToRad(rpmP);

  let tMax = torqueNm;
  if (!tMax) {
    tMax = tAtP * (turbo ? 1.22 : sc ? 1.18 : 1.12);
    estimated.push('torque');
  }
  // hybrids often quote the engine's torque next to the combined power
  tMax = Math.max(tMax, tAtP * 1.04);

  let [lo, hi] = rpmIn(specs.torque) ?? [];
  if (!lo) {
    [lo, hi] = turbo ? [redline * 0.38, redline * 0.6] : sc ? [redline * 0.45, redline * 0.55] : [redline * 0.66, redline * 0.68];
    estimated.push('torque rpm');
  }
  lo = Math.max(idle + 300, Math.min(lo, rpmP * 0.9));
  hi = Math.max(lo, Math.min(hi, rpmP * 0.95));

  const tIdle = tMax * (turbo ? 0.46 : sc ? 0.78 : 0.68);
  const ease = (x) => x * x * (3 - 2 * x);
  const at = (rpm) => {
    if (rpm <= idle) return tIdle;
    let t;
    if (rpm < lo) {
      const s = (rpm - idle) / (lo - idle);
      // turbo: torque arrives as the boost builds (S-curve); otherwise it swells early
      t = tIdle + (tMax - tIdle) * (turbo ? ease(s) : s * (2 - s));
    } else if (rpm <= hi) t = tMax;
    else if (rpm <= rpmP) {
      const s = (rpm - hi) / (rpmP - hi || 1);
      t = tMax + (tAtP - tMax) * s * s;
    } else {
      // past the power peak the power falls away gently towards the limiter
      const s = (rpm - rpmP) / Math.max(1, limiter - rpmP);
      return (power * (1 - 0.09 * s * s)) / rpmToRad(rpm);
    }
    return Math.min(t, power / rpmToRad(rpm));
  };
  return { at, peakNm: tMax, peakNmRpm: [Math.round(lo), Math.round(hi)], peakW: power, peakWRpm: rpmP, estimated };
}

export const powerAt = (car, rpm) => car.torque.at(rpm) * rpmToRad(rpm);

/** Engine rpm the wheels force in gear g (1-based) at v m/s. */
export function rpmInGear(car, g, v) {
  return (v / (2 * Math.PI * car.tyreRadius)) * 60 * car.gears[g - 1] * ratioOf(car);
}
/** Single-speed cars: the gear list is [1] and the final drive is the whole reduction. */
const ratioOf = (car) => car.finalDrive;

/** Force at the tyres in gear g at v m/s with the throttle open (N), ignoring grip. */
export function driveForce(car, g, v, launchRpm = 0) {
  let rpm = rpmInGear(car, g, v);
  if (rpm > car.limiter + 1) return 0;
  if (g === 1) rpm = Math.max(rpm, launchRpm); // the clutch slips off the line
  return (car.torque.at(rpm) * car.gears[g - 1] * ratioOf(car) * car.efficiency) / car.tyreRadius;
}

export const downforceN = (car, v) => car.downforce200 * G * (v / (200 * KMH)) ** 2;
export const dragN = (car, v) => 0.5 * AIR * car.cd * car.area * v * v;
export const resistanceN = (car, v) => dragN(car, v) + CRR * Math.max(0, car.mass * G + downforceN(car, v));

/** The most the driven tyres can push with (N), including weight transfer and downforce. */
export function gripForce(car, v) {
  const D = downforceN(car, v) * 0.9;
  const W = car.mass * G;
  if (car.drive === 'AWD') return car.mu * Math.max(0, W + D);
  const rear = car.drive === 'RWD';
  const load = W * (rear ? car.rearShare : 1 - car.rearShare) + D * 0.55;
  // weight moves onto the rear while accelerating: F = mu (load ± h/L (F - R))
  const k = car.mu * car.cgRatio;
  return rear ? (car.mu * load - k * resistanceN(car, v)) / (1 - k) : (car.mu * load + k * resistanceN(car, v)) / (1 + k);
}

/** Best gear and force at a speed (N). */
export function bestGear(car, v) {
  let best = 0;
  let g = car.gears.length;
  for (let i = 1; i <= car.gears.length; i++) {
    const f = driveForce(car, i, v);
    if (f > best) {
      best = f;
      g = i;
    }
  }
  return { gear: g, force: best };
}

/**
 * Where the engine can no longer out-push the air (m/s). The real car may stop
 * earlier (limiter, gearing), so the published figure is the ceiling: `capped` is
 * set when that is what holds it.
 */
export function topSpeed(car) {
  let vmax = 0;
  for (let v = 10; v < 180; v += 0.1) {
    if (bestGear(car, v).force >= resistanceN(car, v)) vmax = v;
  }
  const off = car.official.topSpeed?.v;
  car.capped = !!off && vmax > off * KMH * 1.02;
  return off ? Math.min(vmax, off * KMH) : vmax;
}

/** Inertia of wheels, gearbox and crank, which grows in the low gears. */
const rotating = (car, g) => (car.electric ? 1.08 : 1.04 + 0.0007 * (car.gears[g - 1] * ratioOf(car)) ** 2);

export const RUNS = [
  { id: 'sprint100', label: '0–100', unit: 'km/h', from: 0, to: 100 },
  { id: 'sprint200', label: '0–200', unit: 'km/h', from: 0, to: 200 },
  { id: 'quarter', label: '¼ mile', unit: '', from: 0, dist: QUARTER_MILE },
  { id: 'top', label: 'Top speed', unit: '', from: 0 },
  { id: 'brake100', label: 'Brake 100–0', unit: '', from: 100, to: 0 },
  { id: 'brake200', label: 'Brake 200–0', unit: '', from: 200, to: 0 },
];

/** Why a run is not possible for this car, or ''. */
export function blocked(car, run) {
  const top = car.vmax / KMH;
  if (run.id.startsWith('brake') && top < run.from) return `This car does not reach ${run.from} km/h.`;
  if (run.to > 0 && top < run.to * 1.015) return `This car does not reach ${run.to} km/h.`;
  return '';
}

/**
 * Simulate a run at full throttle (or full braking).
 * @returns {{ samples: {t,v,x,rpm,gear,a,limit}[], time, dist, peakG, vEnd, trap, limits }}
 *   samples every 20 ms; v in m/s, a in m/s², limit: 'grip' | 'power' | 'shift' | 'air' | 'brake'
 */
export function simulate(car, run) {
  const braking = run.id.startsWith('brake');
  const h = 0.004;
  const every = 5; // → 20 ms samples
  const launch = car.electric ? 0 : Math.min(car.redline * 0.75, Math.max(car.torque.peakNmRpm[0], car.redline * 0.5));
  let v = braking ? run.from * KMH : 0;
  let x = 0;
  let t = 0;
  let gear = braking ? bestGear(car, v).gear : 1;
  let shift = 0;
  let a = 0;
  let limit = braking ? 'brake' : 'grip';
  let peak = 0;
  let trap = 0;
  const samples = [];
  const limits = []; // { limit, from (km/h) }: what held the car back, in order
  const rpmNow = () => clamp(Math.max(rpmInGear(car, gear, v), !braking && gear === 1 ? launch * clamp(1 - v / 25, 0, 1) : 0, car.electric ? 0 : car.idle), 0, car.limiter);

  for (let i = 0; i < 60000; i++) {
    if (i % every === 0) samples.push({ t, v, x, rpm: rpmNow(), gear, a, limit });
    if (braking) {
      const mu = car.tyreMu * (car.abs ? 1.03 : 0.88);
      a = -(mu * (car.mass * G + Math.max(0, downforceN(car, v)) * 0.9) + resistanceN(car, v)) / car.mass;
      // downshift on the way down so the rev counter follows
      while (gear > 1 && rpmInGear(car, gear - 1, v) < car.redline * 0.82) gear--;
      limit = 'brake';
    } else {
      let force = 0;
      if (shift > 0) {
        shift -= h;
        limit = 'shift';
        if (car.shiftTime < 0.1) force = driveForce(car, gear, v) * 0.6; // dual clutch hands over without a full gap
      } else {
        force = driveForce(car, gear, v, gear === 1 ? launch : 0);
        limit = 'power';
      }
      const grip = gripForce(car, v);
      if (force > grip) {
        force = grip;
        limit = 'grip';
      }
      const R = resistanceN(car, v);
      a = (force - R) / (car.mass * rotating(car, gear));
      if (limit === 'power' && dragN(car, v) > force * 0.6) limit = 'air';
      if (shift <= 0 && gear < car.gears.length) {
        const rpm = rpmInGear(car, gear, v);
        if (rpm >= car.limiter - 50 || (rpm > car.torque.peakWRpm * 0.9 && driveForce(car, gear + 1, v) >= driveForce(car, gear, v))) {
          gear++;
          shift = car.shiftTime;
        }
      }
      if (v >= car.vmax) a = 0;
    }
    if (Math.abs(a) > Math.abs(peak) && t > 0.05) peak = a;
    if (limit !== 'shift' && limits.at(-1)?.limit !== limit) limits.push({ limit, from: v / KMH });
    const vPrev = v;
    v = Math.max(0, v + a * h);
    if (!braking && v > car.vmax) v = car.vmax;
    x += ((vPrev + v) / 2) * h;
    t += h;
    if (!trap && x >= QUARTER_MILE) trap = v;

    if (braking) {
      if (v <= 0) break;
    } else if (run.dist) {
      if (x >= run.dist) break;
    } else if (run.to) {
      if (v >= run.to * KMH) break;
    } else if (v >= car.vmax - 0.4 || (t > 12 && a < 0.12) || t > 150) {
      break;
    }
  }
  samples.push({ t, v, x, rpm: rpmNow(), gear, a, limit });
  return { samples, time: t, dist: x, peakG: peak / G, vEnd: v, trap, limits };
}
