import { PARTS } from '../data/parts.js';
import { PART_DETAILS } from '../data/partDetails.js';

/**
 * LEARN MODE CONTENT: a guided tour and a quiz for any car, written from the data
 * every car already has, so a new car gets both for free:
 *
 *  - spec    its powertrain entry (src/data/powertrains.js, sent with mechanical:built)
 *  - info    its description file (src/data/cars/<id>.json, may be null)
 *  - present the part ids its mechanical layer and model actually registered
 *  - PARTS   part text, already rewritten for this car by src/car/mech/describe.js
 *
 * Tour stop: { key, kicker, title, text: [paragraph], facts: [[k, v]], focus: [ids],
 *   glow: [ids], dir: [x, y, z] (camera direction from the part, car space), fit,
 *   mode: 'realistic' | 'xray', explode: 0..1, engine: bool, view: camera preset }
 *
 * Quiz question: { kind, prompt, options: [text], answer: index, explain,
 *   glow?: [ids], focus?: [ids], dir? }
 */

// ---------------------------------------------------------------- shared words

const LAYOUT = {
  front: {
    label: 'Front, ahead of the cabin',
    why: 'The engine sits ahead of the cabin. That leaves room for a usable cabin and gives the classic long-bonnet look; putting the gearbox or battery at the back helps balance the weight over the nose.',
  },
  'front-mid': {
    label: 'Front-mid, just behind the front axle',
    why: 'The engine is in the front but pushed back behind the front axle line, so its mass sits inside the wheelbase. That gives close to the balance of a mid-engined car with the space of a front-engined one.',
  },
  mid: {
    label: 'Mid, behind the seats',
    why: 'The engine sits behind the seats and ahead of the rear axle. The heaviest part is near the middle of the car, so it turns in quickly and keeps weight on the driven rear wheels: the race-car layout.',
  },
  rear: {
    label: 'Rear, behind the rear axle',
    why: 'The engine hangs out behind the rear axle. All that weight over the driven wheels gives huge traction off the line, but the suspension has to work hard to keep the tail in check in fast corners.',
  },
};

const SUSP = {
  wishbone: ['Double wishbones', 'Two A-shaped arms per wheel, one above the other. Their lengths and angles keep the tyre flat on the road as the body rolls and the springs compress, which is why most sports cars use them.'],
  macpherson: ['MacPherson struts', 'The spring and damper form one tall strut that also locates the wheel, with a single arm at the bottom. Compact, light and cheap, and it leaves room for the engine between the wheels.'],
  multilink: ['Multi-link', 'Four or five separate links per wheel, each doing one job, so engineers can tune camber, toe and anti-squat almost independently of each other.'],
  pushrod: ['Pushrod', 'The springs and dampers lie flat inside the body and are worked by a rod from the wheel through a rocker, like a racing car. That cuts unsprung weight and takes the heavy parts out of the airflow.'],
  trailing: ['Trailing arms', 'Each wheel hangs from an arm that pivots ahead of it. Simple and strong; the wheel angle changes a little as the arm swings.'],
};

const GEARBOX = {
  manual: 'Manual',
  dct: 'Dual-clutch',
  auto: 'Torque-converter automatic',
  amt: 'Single-clutch automated manual',
  lst: 'Multi-clutch (Light Speed Transmission)',
  single: 'Single-speed reduction gear',
};
const GEARBOX_WHY = {
  manual: 'The driver works the clutch with a pedal and picks gears with a lever: the most involving, and the lightest.',
  dct: 'Two clutches, one for the odd gears and one for the even ones. The next gear is already engaged, so a shift is just one clutch letting go while the other bites: no gap in the drive.',
  auto: 'A fluid coupling (torque converter) and planetary gear sets shift automatically and smoothly; modern ones lock up the converter so they feel direct.',
  amt: 'A normal manual gearbox with a single clutch, but robots work the clutch and the shift. Quick and light, though each shift has a short pause in the drive.',
  lst: 'Seven wet clutches and three gear shafts let it jump from any gear to any other almost instantly.',
  single: 'Electric motors make full torque from zero rpm and spin very fast, so one fixed reduction gear is enough.',
};

/** 'V8', 'Flat-6', 'Inline-6', 'W16', 'Twin-rotor Wankel', 'Electric motors' */
export function engineLabel(e) {
  if (!e) return 'Unknown';
  if (e.kind === 'electric') return 'Electric motors, no engine';
  if (e.kind === 'rotary') return `${e.cyl === 3 ? 'Three' : 'Twin'}-rotor Wankel rotary`;
  if (e.kind === 'flat') return `Flat-${e.cyl} (boxer)`;
  if (e.kind === 'inline') return `Inline-${e.cyl}`;
  if (e.kind === 'w') return `W${e.cyl}`;
  return `V${e.cyl}`;
}
const ENGINE_POOL = ['Inline-4', 'Inline-6', 'Flat-6 (boxer)', 'V6', 'V8', 'V10', 'V12', 'W16', 'Twin-rotor Wankel rotary', 'Electric motors, no engine'];

function inductionLabel(ind) {
  if (!ind || ind.type === 'na') return 'Naturally aspirated';
  if (ind.type === 'sc') return 'Supercharged';
  return ind.count > 1 ? `Turbocharged (${ind.count} turbos)` : 'Turbocharged (1 turbo)';
}

const name = (id) => PARTS[id]?.name ?? id;
const sentences = (text, n = 2) => (text ?? '').match(/[^.!?]+[.!?]+(\s|$)/g)?.slice(0, n).join('').trim() || text || '';
const yearOf = (info, spec) => Number(String(info?.years ?? '').match(/\d{4}/)?.[0]) || spec?.year || null;

// ---------------------------------------------------------------- tour

// What the disc is made of, or null when that was not confirmed: race cars use
// all sorts of materials, so only a known carbon one is named.
function discKind(spec) {
  const b = spec.brakes ?? {};
  if (b.drum) return 'drum';
  if (spec.type === 'f1' || spec.carbonDiscs) return 'carbon';
  if (b.ceramic) return 'ceramic';
  return spec.type && spec.type !== 'road' ? null : 'iron';
}

// Only the brake details a source gave for this car (see partFacts.js).
function brakeFact([mm, pistons] = [], sourced, end, drum) {
  return [sourced.has(`disc${end}`) && `${mm} mm${drum ? ' drums' : ''}`, !drum && sourced.has(`piston${end}`) && `${pistons}-piston`].filter(Boolean).join(', ');
}

export function buildTour({ id, spec, info, present, carName }) {
  const has = (x) => present.has(x);
  const pick = (...ids) => ids.filter(has);
  const e = spec.engine;
  const ind = e.induction ?? { type: 'na' };
  const ev = e.kind === 'electric';
  const stops = [];
  const car = carName || info?.name || 'this car';
  // camera comes from the side of the car the engine is on (mid/rear engines: behind)
  const back = spec.layout === 'mid' || spec.layout === 'rear' ? -1 : 1;

  stops.push({
    key: 'intro',
    kicker: [info?.maker, info?.country, info?.years].filter(Boolean).join(' · ') || 'Guided tour',
    title: car,
    text: [info?.tagline ?? `A walk round ${car}: where its engine sits, how the power gets to the road, and what stops it.`, 'Use › to move on, ‹ to go back. You can still drag to look around at every stop, and tap any part for its full card.'],
    facts: [['Class', info?.class], ['Power', info?.specs?.power ?? e.power], ['0–100 km/h', info?.specs?.zeroTo100], ['Top speed', info?.specs?.topSpeed]].filter((r) => r[1]),
    view: 'exterior',
    mode: 'realistic',
  });

  const heart = ev ? pick('electric-motor', 'hv-battery') : pick('engine-block', 'rotor-housings');
  stops.push({
    key: 'layout',
    kicker: 'Layout',
    title: ev ? 'Where the weight sits' : `${LAYOUT[spec.layout]?.label.split(',')[0]}-engined, ${spec.drive === 'AWD' ? 'all-wheel drive' : 'rear-wheel drive'}`,
    text: ev
      ? [`${car} has no engine: the glowing parts are its electric motors and battery. The battery is the heaviest single part, so where it goes decides how the car handles.`, sentences(PARTS['hv-battery']?.description, 2)]
      : [LAYOUT[spec.layout]?.why ?? '', spec.drive === 'AWD' ? 'All four wheels are driven, which puts more of the power down out of a slow corner or on a wet road.' : 'Only the rear wheels are driven; the fronts just steer. Under acceleration weight shifts backwards onto the driven wheels.'],
    facts: [['Engine position', ev ? null : LAYOUT[spec.layout]?.label], ['Driven wheels', spec.drive === 'AWD' ? 'All four' : 'Rear']].filter((r) => r[1]),
    focus: ['__car'],
    glow: heart,
    dir: [0.55, 1.1, 0.75],
    fit: 1,
    mode: 'xray',
  });

  if (heart.length) {
    const h = heart[0];
    stops.push({
      key: 'engine',
      kicker: ev ? 'Motors' : 'Engine',
      title: ev ? name('electric-motor') : `${engineLabel(e)}: ${e.code ?? name(h)}`,
      text: [sentences(PARTS[h]?.description, 3), sentences(PART_DETAILS[h]?.how, 2)].filter(Boolean),
      facts: [['Type', engineLabel(e)], ['Displacement', e.cc ? `${e.cc.toLocaleString('en-GB')} cc` : null], ['Power', e.power], ['Torque', e.torque], ['Redline', !ev && spec.sourced.has('redline') && e.redline ? `${e.redline.toLocaleString('en-GB')} rpm` : null]].filter((r) => r[1]),
      focus: [h],
      glow: [h],
      dir: [0.55 * back, 0.85, 0.75],
      fit: 2.1,
      mode: 'xray',
    });
  }

  const moving = ev ? [] : e.kind === 'rotary' ? pick('rotors', 'eccentric-shaft') : pick('pistons', 'crankshaft', 'camshafts');
  if (moving.length) {
    stops.push({
      key: 'inside',
      kicker: 'Inside the engine',
      title: e.kind === 'rotary' ? 'Rotors instead of pistons' : 'Pistons, crankshaft, camshafts',
      text: e.kind === 'rotary'
        ? [sentences(PARTS.rotors?.description, 2), sentences(PARTS['eccentric-shaft']?.description, 2)]
        : [`The engine is pulled apart and running in slow motion. Each of the ${e.cyl} pistons is pushed down by burning fuel; the connecting rods turn that up-and-down push into the crankshaft's rotation.`, sentences(PARTS.crankshaft?.description, 2), e.valvetrain === 'ohv' ? 'One camshaft in the middle of the V opens the valves through pushrods.' : 'The camshafts on top turn at half crank speed and open the valves at exactly the right moment.'],
      facts: [['Cylinders', e.kind === 'rotary' ? `${e.cyl} rotors` : `${e.cyl}`], ['Bore × stroke', spec.sourced.has('bore') && e.bore ? `${e.bore} × ${e.stroke} mm` : null], ['Crank', e.crank ? (e.crank === 'flat' ? 'Flat-plane (180°)' : 'Cross-plane (90°)') : null], ['Valvetrain', { ohv: 'Pushrod (OHV)', sohc: 'SOHC', dohc: 'DOHC' }[e.valvetrain]]].filter((r) => r[1]),
      focus: [moving[0]],
      glow: moving,
      dir: [0.5 * back, 0.6, 0.9],
      fit: 2.4,
      mode: 'realistic',
      explode: 0.55,
      engine: true,
    });
  }

  if (!ev) {
    const air = ind.type === 'turbo' ? pick('turbocharger', 'intercooler', 'charge-pipes') : ind.type === 'sc' ? pick('supercharger', 'intercooler') : pick('intake-manifold', 'air-filter');
    if (air.length) {
      const a = air[0];
      stops.push({
        key: 'air',
        kicker: 'Breathing',
        title: inductionLabel(ind),
        text: [
          ind.type === 'turbo'
            ? `Exhaust gas spins a turbine; on the same shaft a compressor squeezes fresh air into the engine. More air means more fuel can burn, so a small engine makes big power. ${ind.note ? `${car}: ${ind.note}.` : ''}`
            : ind.type === 'sc'
              ? `A belt from the crankshaft drives the supercharger, which pumps extra air into the engine. Unlike a turbo it reacts instantly, but it costs some of the engine's own power to drive. ${ind.note ? `${car}: ${ind.note}.` : ''}`
              : `No turbo, no supercharger: the engine breathes at atmospheric pressure. Power comes from size and revs, and the throttle response is instant${e.itb ? ', helped by one throttle per cylinder' : ''}.`,
          sentences(PARTS[a]?.description, 2),
        ],
        facts: [['Induction', inductionLabel(ind)], ['Parts', air.map(name).join(', ')]],
        focus: [a],
        glow: air,
        dir: [0.6 * back, 0.8, 0.7],
        fit: 2.3,
        mode: 'xray',
      });
    }
  }

  if (spec.hybrid && !ev) {
    const hy = pick('electric-motor', 'hv-battery', 'inverter');
    if (hy.length) {
      stops.push({
        key: 'hybrid',
        kicker: 'Hybrid',
        title: 'Electric help',
        text: [sentences(PARTS['electric-motor']?.description, 3), sentences(PARTS['hv-battery']?.description, 2)].filter(Boolean),
        facts: [['Battery', `${spec.hybrid.battery} kWh`], ['Motor', spec.hybrid.motor]],
        focus: [hy[0]],
        glow: hy,
        dir: [0.6 * back, 0.9, 0.6],
        fit: 2.4,
        mode: 'xray',
      });
    }
  }

  const gb = spec.gearbox;
  const gear = pick('gearbox', 'dual-clutch', 'clutch-disc', 'torque-converter');
  if (gear.length) {
    stops.push({
      key: 'gearbox',
      kicker: 'Gearbox',
      title: gb.name ?? GEARBOX[gb.type],
      text: [GEARBOX_WHY[gb.type] ?? '', sentences(PARTS.gearbox?.description, 2)].filter(Boolean),
      facts: [['Type', GEARBOX[gb.type]], ['Gears', gb.gears ? `${gb.gears} forward` : null]].filter((r) => r[1]),
      focus: ['gearbox'].filter(has).concat(gear).slice(0, 1),
      glow: gear,
      dir: [0.4 * back, 0.75, 0.9],
      fit: 2.3,
      mode: 'xray',
    });
  }

  const drive = pick('differential', 'half-shaft', 'driveshaft', 'front-differential');
  if (drive.length && spec.awd !== 'motors') {
    stops.push({
      key: 'drive',
      kicker: 'Driveline',
      title: spec.drive === 'AWD' ? 'Power to all four wheels' : 'Power to the rear wheels',
      text: [sentences(PARTS.differential?.description, 2), sentences(PARTS[spec.drive === 'AWD' ? 'driveshaft' : 'half-shaft']?.description, 2)],
      facts: [['Driven wheels', spec.drive === 'AWD' ? 'All four' : 'Rear'], ['Differential', PARTS.differential?.specs?.find((s) => s[0] === 'Type')?.[1]]].filter((r) => r[1]),
      focus: [drive[0]],
      glow: drive,
      dir: [-0.6 * back, 0.9, 0.75],
      fit: 3.4,
      mode: 'xray',
    });
  }

  const cool = pick('radiator', 'cooling-fan');
  if (cool.length && spec.radiators !== 'none') {
    stops.push({
      key: 'cooling',
      kicker: 'Cooling',
      title: e.cooling === 'air' ? 'Air-cooled' : 'Keeping it cool',
      text: [sentences(PARTS.radiator?.description, 2), 'Only about a third of the energy in the fuel ends up driving the wheels; most of the rest is heat that the cooling system has to throw away.'],
      facts: [['Radiators', PARTS.radiator?.specs?.find((s) => s[0] === 'Position')?.[1]], ['Coolant', e.cooling === 'air' ? 'Air + oil' : 'Water-glycol']].filter((r) => r[1]),
      focus: [cool[0]],
      glow: cool,
      dir: [0.8, 0.6, 0.7],
      fit: 2.6,
      mode: 'xray',
    });
  }

  const susp = pick('coilover', 'lower-control-arm', 'upper-control-arm', 'pushrod', 'anti-roll-bar', 'trailing-arm');
  if (susp.length) {
    // the model draws a layout for every car; only confirmed ones are named
    const [fName, fWhy] = (spec.sourced.has('suspF') && SUSP[spec.susp?.front]) || [null, null];
    const rName = spec.sourced.has('suspR') ? spec.susp?.rearText ?? SUSP[spec.susp?.rear]?.[0] : null;
    stops.push({
      key: 'suspension',
      kicker: 'Suspension',
      title: fName ? `${fName} at the front` : 'Springs and dampers',
      text: [fWhy, `${rName ? `At the rear: ${spec.susp?.rearText ?? rName.toLowerCase()}. ` : ''}${spec.susp?.note ? `Special hardware: ${spec.susp.note}. ` : ''}The springs hold the car up; the dampers stop it bouncing.`].filter(Boolean),
      facts: [['Front', fName], ['Rear', rName]].filter((r) => r[1]),
      focus: [susp[0]],
      glow: susp,
      dir: [0.5, 0.3, 1],
      fit: 3.2,
      mode: 'xray',
    });
  }

  const brk = pick('brake-disc', 'brake-caliper', 'brake-pads');
  if (brk.length) {
    const b = spec.brakes ?? {};
    const kind = discKind(spec);
    stops.push({
      key: 'brakes',
      kicker: 'Brakes',
      title: { drum: 'Finned drum brakes', carbon: 'Carbon racing brakes', ceramic: 'Carbon-ceramic brakes', iron: 'Iron disc brakes' }[kind] ?? 'Disc brakes',
      text: [
        sentences(PARTS['brake-disc']?.description, 2),
        {
          drum: 'Drum brakes press shoes outwards against a spinning drum. The fins shed heat, but they still fade on long descents, which is why discs took over.',
          carbon: 'Carbon discs and pads are very light and keep working at temperatures that would ruin iron ones.',
          ceramic: 'The discs are carbon-fibre reinforced silicon carbide: about half the weight of steel, and they shrug off heat that would make steel discs fade.',
          iron: 'Iron discs: heavy, but cheap, quiet and good at soaking up heat.',
        }[kind] ?? 'The pads squeeze the discs and turn speed into heat, which the air carries away.',
      ],
      facts: [['Front', brakeFact(b.front, spec.sourced, 'F', b.drum)], ['Rear', brakeFact(b.rear, spec.sourced, 'R', b.drum)], ['Disc', { drum: 'Drum', carbon: 'Carbon-carbon', ceramic: 'Carbon-ceramic', iron: 'Iron' }[kind]]].filter((r) => r[1]),
      focus: [brk[0]],
      glow: brk,
      dir: [0.35, 0.25, 1],
      fit: 2.6,
      mode: 'xray',
    });
  }

  stops.push({
    key: 'cabin',
    kicker: 'Cabin',
    title: 'From the driver\'s seat',
    text: [`Drag to look around the cockpit. ${info?.specs?.transmission ? `The gearbox is a ${info.specs.transmission.toLowerCase()}.` : ''}`, info?.highlights?.[0] ?? 'Everything the driver needs sits in a short arc: the wheel, the instruments behind it and the gear selector by the right hand.'],
    facts: [['Chassis', info?.specs?.chassis], ['Weight', info?.specs?.weight]].filter((r) => r[1]),
    view: 'cabin',
    mode: 'realistic',
  });

  stops.push({
    key: 'exploded',
    kicker: 'All apart',
    title: 'Every part at once',
    text: ['This is the exploded view: every part lifted away from where it sits. Tap a label or a part for its card, or use the Explode slider in the Inspect tab.', info?.facts?.[0]].filter(Boolean),
    facts: [['Parts in this car', `${present.size}`]],
    view: 'exterior',
    mode: 'realistic',
    explode: 1,
  });
  return stops;
}

// ---------------------------------------------------------------- quiz

const shuffle = (a, rnd = Math.random) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/** Builds { prompt, options, answer } from a right answer and a pool of wrong ones. */
function choice(right, wrong, n = 4) {
  const opts = [right, ...shuffle([...new Set(wrong.filter((w) => w && w !== right))]).slice(0, n - 1)];
  if (opts.length < 2) return null;
  shuffle(opts);
  return { options: opts, answer: opts.indexOf(right) };
}

/** Number questions: "about 4.1 s" → options around the real value. */
function numeric(text, unit, steps, decimals = 0) {
  const m = String(text ?? '').replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const v = Number(m[1]);
  const fmt = (x) => `${x.toFixed(decimals)} ${unit}`;
  const right = fmt(v);
  const wrong = steps.map((k) => fmt(Math.max(decimals ? 1.5 : 1, v * k)));
  return choice(right, wrong);
}

/**
 * Up to `count` questions for this car: about half "what is the highlighted part"
 * (asked on the car itself, in x-ray), the rest about its engineering and numbers.
 */
export function buildQuiz({ spec, info, present, carName, count = 10 }) {
  const e = spec.engine;
  const ev = e.kind === 'electric';
  const ind = e.induction ?? { type: 'na' };
  const car = carName || info?.name || 'this car';
  const qs = [];

  // ---- identify the part ----
  const ids = [...present].filter((id) => PARTS[id] && !['body-shell', 'door', 'hood', 'trunk-lid', 'wheel'].includes(id) && !/door|lid|cover/.test(id));
  const names = [...new Set(ids.map(name))];
  const partQs = [];
  for (const id of shuffle([...ids])) {
    const sys = PARTS[id].system;
    const same = ids.filter((x) => x !== id && PARTS[x].system === sys).map(name);
    const other = names.filter((n) => n !== name(id));
    const c = choice(name(id), [...shuffle(same).slice(0, 2), ...shuffle(other)]);
    if (!c) continue;
    partQs.push({ kind: 'part', prompt: 'What is the glowing part?', ...c, explain: sentences(PARTS[id].description, 2), glow: [id], focus: [id] });
  }
  // and one "which system" question
  const systems = [...new Set(ids.map((x) => PARTS[x].system))];
  const sysPart = shuffle(ids.filter((x) => !['engine-block', 'gearbox'].includes(x)))[0];
  if (sysPart && systems.length >= 3) {
    const c = choice(PARTS[sysPart].system, systems);
    if (c) partQs.splice(1, 0, { kind: 'system', prompt: `Which system does the glowing part belong to?`, ...c, explain: `It is the ${name(sysPart).toLowerCase()}. ${sentences(PARTS[sysPart].description, 1)}`, glow: [sysPart], focus: [sysPart] });
  }

  // ---- engineering ----
  const eng = [];
  const add = (q) => q && q.options && eng.push(q);
  const pre = (c, rest) => c && { ...c, ...rest };
  if (!ev) {
    add(pre(choice(LAYOUT[spec.layout]?.label, Object.values(LAYOUT).map((l) => l.label)), { kind: 'layout', prompt: `Where does the ${car} carry its engine?`, explain: LAYOUT[spec.layout]?.why }));
    add(pre(choice(engineLabel(e), ENGINE_POOL.filter((x) => !x.startsWith('Electric'))), { kind: 'engine', prompt: `What type of engine does the ${car} have?`, explain: `${e.code ?? engineLabel(e)}: ${e.power}.` }));
    add(pre(choice(inductionLabel(ind), ['Naturally aspirated', 'Supercharged', 'Turbocharged (1 turbo)', 'Turbocharged (2 turbos)', 'Turbocharged (4 turbos)']), { kind: 'induction', prompt: `How does its engine get its air?`, explain: ind.type === 'na' ? 'No turbo or supercharger: it breathes at atmospheric pressure and makes its power with size and revs.' : `${inductionLabel(ind)}${ind.note ? `: ${ind.note}` : ''}. Forcing more air in lets more fuel burn on every stroke.` }));
    if (e.crank && e.kind === 'v' && e.cyl === 8) add(pre(choice(e.crank === 'flat' ? 'Flat-plane (180°)' : 'Cross-plane (90°)', ['Flat-plane (180°)', 'Cross-plane (90°)']), { kind: 'crank', prompt: 'Which crankshaft does its V8 use?', explain: e.crank === 'flat' ? 'Flat-plane: the crank pins are 180° apart, like two four-cylinder engines on one crank. Lighter and revs higher, with a shrieking exhaust note.' : 'Cross-plane: the pins are 90° apart. Smoother, with the classic V8 burble from its uneven firing order on each bank.' }));
    if (e.valvetrain) add(pre(choice({ ohv: 'Pushrods (cam in the block)', sohc: 'One overhead camshaft per head', dohc: 'Two overhead camshafts per head' }[e.valvetrain], ['Pushrods (cam in the block)', 'One overhead camshaft per head', 'Two overhead camshafts per head']), { kind: 'valvetrain', prompt: 'How are its valves worked?', explain: e.valvetrain === 'ohv' ? 'A single camshaft deep in the V works every valve through pushrods and rockers, which keeps the engine short and low.' : `Overhead camshafts work the valves directly from the top of the engine, which lets it rev higher.` }));
    if (e.sump && spec.sourced.has('sump')) add(pre(choice(e.sump === 'dry' ? 'Dry sump with a separate oil tank' : 'Wet sump (oil pan under the engine)', ['Dry sump with a separate oil tank', 'Wet sump (oil pan under the engine)']), { kind: 'sump', prompt: 'How is its engine oil stored?', explain: e.sump === 'dry' ? 'A dry sump pumps oil to a separate tank, so it cannot slosh away from the pickup in hard corners, and the engine can sit lower.' : 'A wet sump keeps the oil in a pan under the crankshaft: simple, light and cheap.' }));
  } else {
    add(pre(choice('Electric motors, no engine', ENGINE_POOL), { kind: 'engine', prompt: `What drives the ${car}?`, explain: sentences(PARTS['electric-motor']?.description, 2) }));
  }
  add(pre(choice(spec.drive === 'AWD' ? 'All four wheels' : 'Rear wheels only', ['All four wheels', 'Rear wheels only', 'Front wheels only']), { kind: 'drive', prompt: 'Which wheels does the engine drive?'.replace('the engine', ev ? 'its motors' : 'the engine'), explain: spec.drive === 'AWD' ? 'All four: more grip to put the power down out of slow corners and in the wet.' : 'The rear wheels: the front ones only steer, and weight shifts onto the rears when it accelerates.' }));
  add(pre(choice(GEARBOX[spec.gearbox.type], Object.values(GEARBOX)), { kind: 'gearbox', prompt: 'What kind of gearbox does it have?', explain: `${spec.gearbox.name}. ${GEARBOX_WHY[spec.gearbox.type] ?? ''}` }));
  const kind = discKind(spec);
  const BRAKES = {
    drum: ['Drum brakes', 'Finned drums: discs were still rare on road cars then.'],
    carbon: ['Carbon-carbon racing discs', 'Carbon discs with carbon pads: very light, and at their best when very hot.'],
    ceramic: ['Carbon-ceramic discs', 'Carbon-ceramic discs: about half the weight of iron and they resist fade.'],
    iron: ['Iron (steel) discs', 'Iron discs: heavy but cheap and good at soaking up heat.'],
  };
  if (kind) add(pre(choice(BRAKES[kind][0], Object.values(BRAKES).map((x) => x[0])), { kind: 'brakes', prompt: 'What are its brakes?', explain: BRAKES[kind][1] }));
  const sf = spec.sourced.has('suspF') && SUSP[spec.susp?.front];
  if (sf) add(pre(choice(sf[0], Object.values(SUSP).map((s) => s[0])), { kind: 'susp', prompt: 'What front suspension does it use?', explain: sf[1] }));

  // ---- numbers ----
  const s = info?.specs ?? {};
  add(pre(numeric(s.zeroTo100, 's', [0.6, 1.45, 1.9], 1), { kind: 'accel', prompt: `Roughly how long does it take to reach 100 km/h?`, explain: `${s.zeroTo100} from standstill.` }));
  add(pre(numeric(s.topSpeed, 'km/h', [0.7, 0.82, 1.22], 0), { kind: 'vmax', prompt: 'What is its top speed?', explain: `${s.topSpeed}.` }));
  const ps = String(s.power ?? '').replace(/,/g, '').match(/(\d+)\s*(PS|hp|bhp|cv)/i);
  if (ps) add(pre(numeric(ps[1], ps[2], [0.6, 0.78, 1.3], 0), { kind: 'power', prompt: 'How much power does it make?', explain: `${s.power}.` }));
  const y = yearOf(info, spec);
  if (y) {
    const d = Math.floor(y / 10) * 10;
    add(pre(choice(`${d}s`, [d - 30, d - 20, d - 10, d + 10, d + 20].filter((x) => x <= 2020 && x >= 1950).map((x) => `${x}s`)), { kind: 'era', prompt: `In which decade did the ${car} first appear?`, explain: `${info?.years ?? y}.` }));
  }
  if (info?.country) add(pre(choice(info.country, ['Italy', 'Germany', 'Japan', 'United Kingdom', 'United States', 'Sweden', 'Croatia', 'France']), { kind: 'country', prompt: `Which country is ${info.maker ?? 'its maker'} from?`, explain: `${info.maker ?? car}: ${info.country}.` }));

  // mix: about 4 part questions, the rest engineering + numbers, parts spread through
  const nPart = Math.min(partQs.length, Math.max(3, Math.round(count * 0.4)));
  const rest = shuffle(eng).slice(0, count - nPart);
  const parts = partQs.slice(0, nPart);
  for (let i = 0; i < parts.length; i++) qs.push(parts[i], ...rest.splice(0, Math.ceil(rest.length / (parts.length - i))));
  qs.push(...rest);
  return qs.slice(0, count);
}
