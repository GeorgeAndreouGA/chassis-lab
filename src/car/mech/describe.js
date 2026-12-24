import { PARTS } from '../../data/parts.js';
import { PART_DETAILS } from '../../data/partDetails.js';

/**
 * Writes the part-inspector text for the car on screen, from its powertrain spec
 * (src/data/powertrains.js + partFacts.js) and its manifest entry.
 *
 * Every inspectable mechanical and body part gets its name, description and specs
 * here, and the deeper notes (PART_DETAILS) are swapped where the general ones
 * would be wrong for this car. State only what the spec says: a fact that is not
 * recorded is left out, or called unconfirmed, never guessed.
 *
 * Every entry touched is restored from a snapshot first, so switching car never
 * leaves another car's text behind.
 */
const baseParts = new Map();
const baseNotes = new Map();

function patcher(table, base) {
  return (id, patch) => {
    if (!table[id]) return;
    if (!base.has(id)) base.set(id, table[id]);
    const next = { ...table[id], ...patch };
    for (const k of Object.keys(next)) if (next[k] === null) delete next[k];
    table[id] = next;
  };
}
const set = patcher(PARTS, baseParts);
const note = patcher(PART_DETAILS, baseNotes);

/** Spec rows without the ones that have no value. */
const rows = (...r) => r.filter((x) => x && x[1] !== undefined && x[1] !== null && x[1] !== false && x[1] !== '');
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const list = (items) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items[0] ?? '');
const fmt = (n) => n.toLocaleString('en-GB');

export function describeCar(spec, info) {
  for (const [id, entry] of baseParts) PARTS[id] = entry;
  for (const [id, entry] of baseNotes) PART_DETAILS[id] = entry;

  const c = context(spec, info);
  if (c.ev) electric(c);
  else {
    if (c.rotary) rotary(c);
    else piston(c);
    engineBay(c);
    driveline(c);
  }
  if (spec.hybrid?.motor) hybrid(c);
  cooling(c);
  fuelAndElectrics(c);
  chassis(c);
  suspension(c);
  brakes(c);
  body(c);
}

/** The body's "Structure" line, from the car's description file (loaded after the text above). */
export function describeStructure(structure) {
  if (!structure || !PARTS['body-shell']) return;
  set('body-shell', { specs: [['Structure', structure], ...(PARTS['body-shell'].specs ?? []).filter((r) => r[0] !== 'Structure')] });
  note('body-shell', { materials: `${structure}.` });
}

function context(spec, info) {
  const e = spec.engine;
  const gb = spec.gearbox;
  const ind = e.induction ?? { type: 'na' };
  const type = spec.type ?? 'road';
  const ev = e.kind === 'electric';
  const rotaryEngine = e.kind === 'rotary';
  const V = e.kind === 'v' || e.kind === 'w';
  const flat = e.kind === 'flat';
  const frontEng = spec.layout === 'front' || spec.layout === 'front-mid';
  const across = !!e.transverse;
  return {
    spec,
    info,
    id: info?.id ?? '',
    car: info?.name ?? 'This car',
    e,
    gb,
    ind,
    ev,
    rotary: rotaryEngine,
    V,
    flat,
    twoBanks: V || flat,
    across,
    frontEng,
    year: spec.year ?? 2015,
    type,
    f1: type === 'f1',
    race: type !== 'road',
    turbo: ind.type === 'turbo',
    sc: ind.type === 'sc',
    air: e.cooling === 'air',
    hot: V && ind.type === 'turbo' && /vee/i.test(ind.note ?? ''),
    awd: spec.drive === 'AWD',
    // the gearbox casing also holds the driven axle's differential
    integrated: gb.pos === 'transaxle' || gb.pos === 'transverse' || spec.layout === 'rear' || (across && spec.layout === 'mid'),
    // what meters the fuel
    fuel: spec.fuel ?? ((spec.year ?? 2015) >= 1990 ? 'efi' : 'injection'),
    where: {
      front: 'in the front of the car',
      'front-mid': 'in the front, behind the front axle line (front-mid engine)',
      mid: 'behind the cockpit, ahead of the rear axle (mid engine)',
      rear: 'behind the rear axle (rear engine)',
    }[spec.layout],
  };
}

// ---------------------------------------------------------------------------
// Piston engines

function cylinderName({ e, across }) {
  if (e.kind === 'flat') return `Flat-${e.cyl} (${e.cyl === 12 ? '180° V12' : 'boxer'}), horizontally opposed`;
  if (e.kind === 'inline') return `Inline-${e.cyl}, ${across ? 'transverse' : 'longitudinal'}`;
  if (e.kind === 'w') return `W${e.cyl}: two VR8 banks at ${e.vAngle}°`;
  return `V${e.cyl}, ${e.vAngle}° bank angle${across ? ', transverse' : ''}`;
}

function blockStory({ e, air, across }) {
  if (e.kind === 'flat' && e.cyl === 12) return 'Twelve cylinders lying flat in two banks of six. Strictly it is a 180° V12, not a boxer: opposite pistons share a crankpin and move the same way. Lying flat keeps the engine very low.';
  if (e.kind === 'flat') return `A horizontally opposed ${e.cyl === 4 ? 'four' : 'six'}: two banks of ${e.cyl / 2} cylinders lying flat on either side of the crankshaft, pistons moving towards and away from each other like a boxer's fists. It is short and very low${air ? '. It is air-cooled: each cylinder is a separate finned barrel.' : ', which lowers the centre of gravity.'}`;
  if (e.kind === 'inline') {
    const more = {
      3: ' The three crank throws are spaced 120° apart.',
      4: ' The pistons move in pairs so the main forces cancel, leaving a small vibration at twice crank speed.',
      5: ' Five cylinders fire at even 144° steps, which gives the engine its distinctive warble.',
      6: ' An inline-6 is naturally balanced, which is why it is famously smooth.',
    }[e.cyl] ?? '';
    return `${e.cyl} cylinders in one straight row ${across ? 'across' : 'along'} the car.${more}`;
  }
  if (e.kind === 'w') return 'Sixteen cylinders in the space of a much smaller engine: two narrow-angle VR8 blocks set at an angle to each other on one crankshaft, each with its cylinders staggered in two zig-zag rows.';
  return `${e.cyl} cylinders in two banks of ${e.cyl / 2} at ${e.vAngle}°.${e.cyl === 12 ? ' A V12 is naturally balanced, so it runs very smoothly.' : ''}`;
}

function crankStory({ e }) {
  if (e.kind === 'v' && e.cyl === 8) {
    return e.crank === 'flat'
      ? 'Flat-plane crank: all four throws lie in one plane (180°), like two four-cylinder engines on one shaft. It is lighter and lets the engine rev harder, with a sharper, higher-pitched sound.'
      : 'Cross-plane crank: the throws are at 90° to each other, forming a cross seen end-on. Heavy counterweights balance it, and the uneven firing of each bank gives the classic V8 burble.';
  }
  if (e.kind === 'flat' && e.cyl === 12) return 'Six crankpins, each shared by two opposite connecting rods, like a V12 opened out to 180°.';
  if (e.kind === 'flat') return 'Each piston has its own crank throw and opposite pistons move in mirror image, so their forces largely cancel.';
  if (e.kind === 'w') return 'One crankshaft for all sixteen cylinders, serving both VR8 banks.';
  if (e.kind === 'inline') {
    return {
      3: 'Three throws 120° apart. Counterweights balance the throws.',
      4: 'Its throws are offset 180°, so cylinders 1 and 4 move together and 2 and 3 move the opposite way. Counterweights balance the throws.',
      5: 'Five throws 72° apart, giving a power stroke every 144° of rotation.',
      6: 'Six throws in mirrored pairs 120° apart, which balances the engine without extra shafts.',
    }[e.cyl] ?? 'Turns the up-and-down motion of the pistons into rotation.';
  }
  return `One crankshaft serves both banks, turning the up-and-down motion of all ${e.cyl} pistons into rotation.${e.cyl === 12 ? ' Six throws, the same as an inline-6, make a V12 naturally balanced.' : ''}`;
}

const crankThrows = ({ e }) => {
  if (e.kind === 'flat' && e.cyl === 12) return '6 (2 rods per pin)';
  if (e.kind === 'flat' || e.kind === 'inline') return `${e.cyl}`;
  return `${e.cyl / 2}`;
};

function piston(c) {
  const { e, spec, ind, id, V, twoBanks, across, turbo, sc, air, hot, year } = c;
  const valves = e.valves ?? (e.valvetrain === 'ohv' ? 2 : 4);
  const stressed = spec.stressed ? ' Here the engine is part of the chassis: it is bolted between the cockpit and the gearbox and carries the loads of the rear suspension.' : '';
  const extra = id === 'mercedes-300sl' ? ' It is canted 50° to the left so the bonnet can stay low.' : id === 'lamborghini-miura' ? ' Its casing is made in one with the gearbox.' : spec.airBarrels ? ' Each cylinder is a separate finned barrel cooled by air, while the four-valve heads are water-cooled.' : '';
  const turned = across ? ', mounted across the car' : spec.reversed ? ', with its flywheel end facing forwards' : '';

  set('engine-block', {
    name: `${e.code}: engine block`,
    description: `${blockStory(c)} It sits ${c.where}${turned}.${extra}${stressed}`,
    specs: rows(['Layout', cylinderName(c)], ['Displacement', e.cc && `${fmt(e.cc)} cc`], ['Bore × stroke', spec.sourced.has('bore') && e.bore && `${e.bore} × ${e.stroke} mm`], ['Power', e.power], ['Torque', e.torque], ['Redline', spec.sourced.has('redline') && e.redline && `${fmt(e.redline)} rpm`], ['Lubrication', spec.sourced.has('sump') && (e.sump === 'dry' ? 'Dry sump' : 'Wet sump')], ['Cooling', air ? 'Air' : spec.airBarrels ? 'Air (cylinders), water (heads)' : 'Water']),
  });
  note('engine-block', air
    ? { how: 'Combustion pressure pushes the pistons down inside the cylinders, and the crankcase carries those forces into the main bearings. Each finned cylinder is cooled by air blown over it, with engine oil carrying away much of the heat.', materials: 'Light-alloy crankcase with separate finned cylinder barrels.', fact: null }
    : spec.airBarrels
      ? { how: 'Combustion pressure pushes the pistons down inside the cylinders, and the crankcase carries those forces into the main bearings. Air cools the finned barrels and coolant flows through the heads, where the heat is most intense.', materials: 'Light-alloy crankcase with separate finned cylinder barrels.', fact: null }
      : { materials: 'Cast aluminium alloy or cast iron, depending on the engine. Aluminium blocks need iron liners or a hard coating in the bores.', fact: null });

  set('cylinder-head', {
    name: twoBanks ? 'Cylinder heads' : 'Cylinder head',
    description:
      e.valvetrain === 'ohv'
        ? 'Pushrod heads: there are no camshafts up here. A single camshaft in the block works every valve through pushrods and rocker arms, which keeps the engine compact and low.'
        : `${twoBanks ? 'Two heads, one per bank,' : 'One head'} with ${e.valvetrain === 'sohc' ? (twoBanks ? 'one overhead camshaft each' : 'a single overhead camshaft') : twoBanks ? 'two overhead camshafts each' : 'two overhead camshafts'} and ${valves} valves per cylinder. ${air ? 'Cooling fins replace the water jacket: the engine is air-cooled. ' : ''}${hot ? 'The exhaust ports face into the V, where the turbos sit, and the intake ports face outwards.' : 'Intake ports let fresh air in and exhaust ports let burnt gas out.'}`,
    specs: rows(['Valves', `${e.cyl * valves} (${valves} per cylinder)`], ['Valvetrain', { ohv: 'Pushrod (OHV)', sohc: 'Single overhead cam (SOHC)', dohc: 'Double overhead cam (DOHC)' }[e.valvetrain]], ['Cooling', air ? 'Air (finned)' : 'Water']),
  });
  note('cylinder-head', { fact: valves === 4 ? PART_DETAILS['cylinder-head'].fact : null });

  const camKnown = spec.sourced.has('cam');
  const chain = camKnown && (e.camDrive === 'belt' ? 'Toothed timing belt' : e.camDrive === 'gears' ? 'Train of gears' : 'Timing chain');
  if (e.valvetrain === 'ohv') {
    set('camshafts', {
      name: 'Camshaft (in the block) & pushrods',
      description: 'A single camshaft in the middle of the V works all the valves of both banks through lifters, pushrods and rocker arms. It turns at half crankshaft speed.',
      specs: rows(['Camshafts', '1, in the block'], ['Drive', chain], ['Valves', `${e.cyl * valves}`]),
    });
    note('camshafts', { fact: null });
  } else {
    const n = e.valvetrain === 'sohc' ? (e.kind === 'inline' ? 1 : 2) : e.kind === 'inline' ? 2 : 4;
    set('camshafts', {
      name: n === 1 ? 'Camshaft' : 'Camshafts',
      description: `${n === 1 ? 'A shaft' : 'Shafts'} with egg-shaped lobes: as ${n === 1 ? 'it turns' : 'they turn'}, each lobe opens a valve and its spring closes it. ${n === 1 ? 'It turns' : 'They turn'} at exactly half crankshaft speed, because each cylinder breathes once every two revolutions.`,
      specs: rows(['Camshafts', `${n} (${e.valvetrain.toUpperCase()})`], ['Speed', '½ × crankshaft'], ['Drive', chain]),
    });
    note('camshafts', { materials: 'Cast iron or steel, with hardened lobes.', fact: null });
  }
  set('cam-cover', { name: e.kind === 'inline' ? 'Cam cover' : e.valvetrain === 'ohv' ? 'Rocker covers' : 'Cam covers', description: 'A light cover sealing the top of the head, so the oil splashed around the valve gear stays inside.', specs: [] });

  // ignition
  const plugs = e.cyl * (spec.plugs ?? 1);
  if (spec.ign === 'dist') {
    set('ignition-coils', {
      name: 'Distributor, coil & spark plugs',
      description: `A coil turns the battery's low voltage into thousands of volts, and a distributor driven by the engine sends each pulse down its own lead to the right spark plug.${spec.plugs > 1 ? ' Each cylinder has two plugs.' : ''}`,
      specs: rows(['Type', 'Distributor and plug leads'], ['Spark plugs', `${plugs}`]),
    });
    note('ignition-coils', { how: 'The coil is a transformer. Breaking the current in its first winding induces a very high voltage in the second; the distributor routes that pulse to whichever cylinder is ready to fire.', materials: 'Copper windings, an insulating distributor cap and plugs with ceramic insulators.' });
  } else if (year >= 2000) {
    set('ignition-coils', {
      name: 'Ignition coils & spark plugs',
      description: `Each cylinder has its own coil, so there is no distributor. The coil steps the voltage up to tens of thousands of volts and a spark lights the compressed fuel-air mixture.${spec.plugs > 1 ? ' This engine has two spark plugs in every cylinder.' : ''}`,
      specs: rows(['Coils', 'One per cylinder'], ['Spark plugs', `${plugs}`]),
    });
  } else {
    set('ignition-coils', {
      name: 'Ignition system & spark plugs',
      description: 'The ignition system sends a high-voltage pulse to each spark plug at the right moment to light the compressed fuel-air mixture.',
      specs: rows(['Spark plugs', `${plugs}`]),
    });
  }

  set('pistons', {
    name: `Pistons & connecting rods (${e.cyl})`,
    description: 'The burning mixture pushes each piston down; the connecting rod turns that push into rotation of the crankshaft. Turn the engine on and explode the view to watch the four strokes: intake, compression, power, exhaust.',
    specs: rows(['Count', `${e.cyl}`], ['Bore', spec.sourced.has('bore') && `${e.bore} mm`], ['Stroke', spec.sourced.has('bore') && `${e.stroke} mm`]),
  });
  set('crankshaft', {
    description: crankStory(c),
    specs: rows(['Throws', crankThrows(c)], ['Stroke', spec.sourced.has('bore') && `${e.stroke} mm`], e.kind === 'v' && e.cyl === 8 && ['Type', e.crank === 'flat' ? 'Flat-plane (180°)' : 'Cross-plane (90°)']),
  });

  // cam drive
  if (!camKnown) {
    const drawn = e.camDrive === 'belt' ? 'a toothed belt' : e.camDrive === 'gears' ? 'a train of gears' : 'a chain';
    set('timing-chain', { name: 'Timing drive', description: `Turns the camshaft${e.valvetrain === 'ohv' ? '' : 's'} from the crankshaft at exactly half its speed, so the valves open in step with the pistons. Whether this engine uses a chain, a belt or gears was not confirmed; the model shows ${drawn}.`, specs: rows(['Ratio', '2 : 1 crank : cam']) });
    note('timing-chain', { how: 'Every kind of timing drive does the same job: it keeps the valves and pistons in step.', materials: null, fact: null });
  } else if (e.camDrive === 'belt') {
    set('timing-chain', { name: 'Timing belt', description: 'A toothed rubber belt turns the camshafts from the crankshaft at exactly half its speed. It is quieter and lighter than a chain, but has to be replaced at service intervals: if it snaps, valves can hit the pistons.', specs: rows(['Type', 'Toothed belt'], ['Ratio', '2 : 1 crank : cam']) });
    note('timing-chain', { how: 'Teeth on the belt mesh with toothed pulleys, so the camshafts can never slip out of step with the crankshaft. A tensioner keeps it tight.', materials: 'Reinforced synthetic rubber with strong cords inside.' });
  } else if (e.camDrive === 'gears') {
    set('timing-chain', { name: 'Timing gears', description: 'A train of gears turns the camshafts from the crankshaft at exactly half its speed. Gears stay accurate at very high rpm, where a chain or belt would stretch and whip.', specs: rows(['Type', 'Gear train'], ['Ratio', '2 : 1 crank : cam']) });
    note('timing-chain', { how: 'The crankshaft gear drives idler gears that step the motion up to the camshafts. There is nothing to stretch, so valve timing stays exact.', materials: 'Hardened alloy steel.', fact: null });
  } else {
    set('timing-chain', { name: 'Timing chain', description: `A chain links the crankshaft to the camshaft${e.valvetrain === 'ohv' ? '' : 's'} so the valves open at exactly the right moment for each piston position. The cam sprocket is twice the size of the one on the crank, giving the 2 : 1 reduction.`, specs: rows(['Type', 'Chain'], ['Ratio', '2 : 1 crank : cam']) });
  }
  set('timing-cover', { description: 'Closes the end of the engine around the timing drive and keeps its oil in.', specs: [] });
  note('timing-cover', { materials: 'Cast light alloy.' });

  // accessories (a Formula 1 engine has none of these)
  const driven = ['alternator', air && spec.layout === 'rear' && 'cooling fan'].filter(Boolean);
  const often = [!air && 'the water pump', spec.ac !== false && 'an air-conditioning compressor'].filter(Boolean);
  set('accessory-drive', {
    name: 'Accessory belt drive',
    description: `${year >= 1990 ? 'A belt' : 'Belts'} from the crankshaft pulley drive${year >= 1990 ? 's' : ''} the ${list(driven)}.${often.length ? ` On many engines it also turns ${list(often)}.` : ''} A small pulley spins faster than a big one.`,
    specs: rows(['Drives', cap(list(driven))]),
  });
  if (year < 1990) note('accessory-drive', { how: 'Belts carry power from the crankshaft pulley to the accessories; the size of each pulley sets how fast that accessory turns.', materials: 'Reinforced rubber belts, steel or aluminium pulleys.', fact: null });
  const dynamo = year < 1963;
  set('alternator', {
    name: dynamo ? 'Generator' : 'Alternator',
    description: `${dynamo ? 'A belt-driven generator (cars of this age often used a DC dynamo)' : 'A belt-driven alternator'} recharges the battery and powers the electrics while the engine runs.`,
    specs: rows(['System', '12 V']),
  });
  if (dynamo) note('alternator', { how: 'A spinning coil or magnet generates electricity, and a regulator limits the voltage so the battery is charged without boiling.', fact: null });

  const miura = id === 'lamborghini-miura';
  set('oil-pan', !spec.sourced.has('sump')
    ? { name: 'Sump', description: `Closes the bottom of the engine and collects the oil draining back down. Whether this engine has a wet sump (the oil stays in the pan) or a dry sump (the oil is pumped to a separate tank) was not confirmed; the model shows a ${e.sump === 'dry' ? 'dry' : 'wet'} sump.`, specs: [] }
    : e.sump === 'dry'
    ? { name: 'Dry sump & oil tank', description: 'Instead of a deep oil pan, scavenge pumps suck oil out of a shallow pan into a separate tank. Oil cannot slosh away from the pickup in hard corners, and the engine sits lower in the car.', specs: rows(['System', 'Dry sump']) }
    : { name: miura ? 'Engine & gearbox sump' : 'Oil pan (sump)', description: miura ? 'The sump is cast together with the gearbox, so engine and gearbox share one casing.' : `Holds the oil under the crankshaft. A pump draws it from here and feeds it under pressure to ${turbo ? 'the bearings, the valve gear and the turbo' : 'the bearings and the valve gear'}; it then drains back down.`, specs: rows(['System', 'Wet sump']) });

  intake(c);

  // exhaust side
  const tn = ind.count ?? 1;
  set('exhaust-manifold', {
    name: twoBanks ? 'Exhaust manifolds' : 'Exhaust manifold',
    description: turbo
      ? `Collects the hot gas from the exhaust ports and feeds it to the turbocharger${tn > 1 ? 's' : ''}${hot ? ', inside the V' : ''}. Short pipes keep the gas hot and fast so the turbo responds quickly.`
      : `Pipes from the exhaust ports merge into a collector${twoBanks ? ' on each side' : ''}. Their lengths can be tuned so the pressure pulse from one cylinder helps pull gas out of the next.`,
    specs: rows(['Manifolds', twoBanks ? 'One per bank' : 'One'], ['Feeds', turbo ? 'Turbocharger' : 'Exhaust pipes']),
  });
  note('exhaust-manifold', turbo ? {} : { how: 'Each cylinder sends a pulse of gas down its own pipe. Where the pipes join, a well-timed pulse leaves low pressure behind it that helps empty the next cylinder.', fact: null });
  if (V && e.cyl === 6 && c.f1) set('exhaust-manifold', { description: 'Gathers the gas from both banks and feeds it to the single turbocharger.' });
}

function intake(c) {
  const { e, spec, ind, V, twoBanks, turbo, sc, hot, year, fuel, race } = c;
  const fuelRow = { carb: 'Carburettors', mech: 'Mechanical injection', efi: 'Electronic injection', varies: 'Differed between versions', injection: 'Fuel injection' }[fuel];
  const injectors = {
    mech: 'Fuel is metered mechanically, without a computer, and sprayed in by injectors',
    varies: 'Versions of this engine used carburettors or fuel injection to add the fuel',
    carb: '',
  }[fuel] ?? 'Injectors add the fuel';
  const throttle = year >= 2012 && !race && ['Throttle', 'Electronic (drive-by-wire)'];

  if (fuel === 'carb') {
    const note_ = (ind.note ?? 'carburettors').replace(/ \(.*\)$/, '');
    set('intake-manifold', {
      name: 'Carburettors & intake manifold',
      description: `${cap(note_)} ${spec.carbs === 1 ? 'sits' : 'sit'} ${V ? 'in the V' : 'beside the head'} and ${spec.carbs === 1 ? 'mixes' : 'mix'} fuel into the incoming air: the faster the air flows through the narrow throat, the more fuel it draws in. The accelerator opens the throttle plates directly, with no electronics.`,
      specs: rows(['Carburettors', spec.carbs && `${spec.carbs}`], ['Fuel', fuelRow]),
    });
    note('intake-manifold', { how: 'Air rushing through a narrowed throat (the venturi) drops in pressure and draws fuel from a small float chamber. Jets of different sizes set the mixture, which is why carburettors are tuned by swapping jets.', materials: 'Cast aluminium manifold and carburettor bodies with brass jets and floats.', fact: null });
    return;
  }
  if (sc && V) {
    set('intake-manifold', {
      name: 'Intake manifold & charge cooler',
      description: `Air pressurised by the supercharger is cooled, then fed down short runners into the ${e.cyl} cylinders. ${injectors}.`,
      specs: rows(['Runners', `${e.cyl}`], ['Fuel', fuelRow], throttle),
    });
  } else if (hot) {
    set('intake-manifold', {
      name: 'Intake plenums & throttle',
      description: `With the turbos inside the V, the intake sits on the outside: a plenum along each bank feeds short runners to its ports. ${injectors}.`,
      specs: rows(['Runners', `${e.cyl}`], ['Fuel', fuelRow], throttle),
    });
  } else if (e.itb) {
    set('intake-manifold', {
      name: 'Individual throttle bodies',
      description: `One throttle butterfly per cylinder, close to each intake port, fed from an airbox above. No shared volume has to fill first, which gives a very quick throttle response and a sharp intake sound. ${injectors}.`,
      specs: rows(['Throttles', `${e.cyl}`], ['Fuel', fuelRow]),
    });
  } else {
    set('intake-manifold', {
      name: 'Intake manifold & throttle',
      description: `The throttle meters how much air enters (that is what the accelerator controls). The plenum spreads it to ${e.cyl} runners, one per cylinder${V ? ', fed from above the V' : ''}.${sc ? ' The supercharger beside the engine feeds it.' : ''} ${injectors}.`,
      specs: rows(['Runners', `${e.cyl}, one per cylinder`], ['Fuel', fuelRow], throttle),
    });
  }
  if (spec.fuel === 'mech') {
    if (c.id === 'mercedes-300sl') set('intake-manifold', { description: `The throttle meters the air, and the runners carry it to the six cylinders. An engine-driven pump squirts fuel straight into each cylinder: Bosch mechanical direct injection.` });
    note('intake-manifold', { how: 'Runners of matched length carry air to each cylinder. A mechanical metering system sends fuel to the injectors to match the air and engine speed.', materials: 'Cast aluminium or glass-fibre.', fact: null });
  }
  if (turbo || sc) note('intake-manifold', { fact: null });
  if (twoBanks && e.itb) note('intake-manifold', { fact: null });
}

// ---------------------------------------------------------------------------
// Rotary

function rotary(c) {
  const { e, spec, ind, car, turbo } = c;
  const n = { 2: 'two', 4: 'four' }[e.cyl] ?? e.cyl;
  const indText = ind.type === 'na' ? 'Naturally aspirated' : cap(ind.note);
  set('rotor-housings', {
    name: `${e.code}: rotor housings`,
    description: `${car} uses a Wankel rotary instead of pistons: ${n} rotors turn inside figure-of-eight shaped housings, stacked between end and centre plates. It is mounted ${c.where}. It is small for its power and revs smoothly because nothing goes up and down.`,
    specs: rows(['Rotors', `${e.cyl} × 654 cc`], ['Displacement', e.cc && `${fmt(e.cc)} cc`], ['Power', e.power], ['Torque', e.torque], ['Redline', spec.sourced.has('redline') && e.redline && `${fmt(e.redline)} rpm`], ['Induction', indText], ['Spark plugs', spec.plugs && `${spec.plugs} per rotor`]),
  });
  set('rotors', { name: `Rotors (${e.cyl})`, specs: rows(['Count', `${e.cyl}`], ['Speed', '⅓ × eccentric shaft']) });
  set('eccentric-shaft', { specs: rows(['Lobes', `${e.cyl}`], ['Function', 'Output shaft']) });
  const na = ind.type === 'na';
  set('intake-manifold', na
    ? { name: 'Intake trumpets', description: 'Variable-length intake trumpets feed peripheral ports cut straight into the rotor housings, changing length with engine speed to help the engine breathe.', specs: rows(['Ports', 'Peripheral'], ['Fuel', 'Electronic injection']) }
    : { name: 'Intake manifold & throttle', description: 'The throttle meters the air, and runners take it to intake ports in the side plates, which the rotors open and close as they turn.', specs: rows(['Ports', 'Side intake ports'], ['Fuel', 'Electronic injection']) });
  note('intake-manifold', { how: 'A rotary has no valves: the rotor itself uncovers the intake port, draws in mixture, and carries it round to the spark plugs.', materials: 'Light alloy and composite.', fact: null });
  set('exhaust-manifold', { description: `Collects the very hot gas from the exhaust port in each rotor housing${turbo ? ' and feeds it to the turbochargers' : ''}.`, specs: rows(['Feeds', turbo ? 'Turbochargers' : 'Exhaust pipes']) });
  note('exhaust-manifold', { how: 'The rotor uncovers the exhaust port and sweeps the burnt gas out. Rotary exhaust gas is hotter than a piston engine\'s.', fact: null });
  set('accessory-drive', { name: 'Accessory belt drive', description: `A belt from the front of the eccentric shaft drives the alternator and other accessories${spec.ac !== false ? ', such as an air-conditioning compressor where one is fitted' : ''}.`, specs: [] });
  set('alternator', { name: 'Alternator', description: 'A belt-driven alternator recharges the battery and powers the electrics while the engine runs.', specs: rows(['System', '12 V']) });
  set('oil-pan', !spec.sourced.has('sump')
    ? { name: 'Sump', description: `Holds or drains the engine oil, which lubricates the bearings and also cools the rotors from the inside. Whether this engine uses a wet or a dry sump was not confirmed; the model shows a ${e.sump === 'dry' ? 'dry' : 'wet'} sump.`, specs: [] }
    : e.sump === 'dry'
    ? { name: 'Dry sump & oil tank', description: 'Scavenge pumps move oil from a shallow pan to a separate tank. Oil also cools the rotors from the inside.', specs: rows(['System', 'Dry sump']) }
    : { name: 'Oil pan (sump)', description: 'Holds the engine oil, which lubricates the bearings and also cools the rotors from the inside.', specs: rows(['System', 'Wet sump']) });
  note('oil-pan', { fact: null });
}

// ---------------------------------------------------------------------------
// Parts every combustion engine has around it

function engineBay(c) {
  const { e, spec, ind, id, turbo, sc, hot, air, f1, race, frontEng, rotary: isRotary } = c;

  if (turbo) {
    const n = ind.count ?? 1;
    const mguh = /mgu-h/i.test(ind.note ?? '');
    set('turbocharger', {
      name: n > 1 ? `Turbochargers (${n})` : 'Turbocharger',
      description: `Exhaust gas spins a turbine wheel on one end of a shaft; a compressor wheel on the other end squeezes fresh air into the engine, so more fuel can burn without a bigger engine.${hot ? ' They sit inside the V, close to the exhaust ports.' : ''}${mguh ? ' A motor-generator (MGU-H) on the same shaft can spin the turbo up without waiting for exhaust gas, or turn spare exhaust energy into electricity.' : ''}`,
      specs: rows(['Count', `${n}`], ['Layout', cap(ind.note)]),
    });
    note('turbocharger', { fact: null, materials: 'A heat-resistant alloy turbine wheel in a cast hot-side housing, and a light alloy compressor wheel and housing on the cold side.' });
    const topMounted = /top-mounted/i.test(ind.note ?? '');
    const where = spec.layout === 'rear' ? 'on top of the engine, under the engine-cover grille' : topMounted ? 'on top of the engine, fed by the bonnet scoop' : frontEng ? 'in the nose' : 'in the side intakes ahead of the rear wheels';
    set('intercooler', {
      name: frontEng || spec.layout === 'rear' ? 'Intercooler' : 'Intercoolers',
      description: `Compressing air heats it up. The intercooler cools the boosted air before it enters the engine, so it is denser and less likely to cause knock. The model shows it ${where}.`,
      specs: [],
    });
    note('intercooler', { fact: null });
    set('charge-pipes', { description: `Pipes carrying compressed air from the turbo${n > 1 ? 's' : ''} to the intercooler and on to the engine's intake.`, specs: rows(['Turbos', `${n}`]) });
  }
  if (sc) {
    set('supercharger', {
      description: c.V
        ? 'A belt-driven air pump on top of the engine, in the V. Its rotors squeeze air into the cylinders, so boost arrives at once with no turbo lag, at the cost of some crankshaft power to drive it.'
        : 'A belt-driven supercharger beside the engine. It squeezes air into the cylinders, so boost arrives at once with no turbo lag, at the cost of some crankshaft power to drive it.',
      specs: rows(['Type', ind.note], ['Drive', 'Belt from the crankshaft']),
    });
  }
  const feeds = turbo ? (ind.count > 1 ? 'to the turbo compressors' : 'to the turbo compressor') : sc ? 'to the supercharger' : 'to the throttle';
  set('air-filter', {
    description: `Fresh air enters here and passes through a filter that keeps grit out of the engine, then flows ${feeds}.`,
    specs: rows(['Feeds', cap(feeds.replace('to the ', ''))]),
  });
  note('air-filter', { materials: 'A pleated filter element in a light housing.', fact: null });

  if (spec.stressed) {
    set('engine-mounts', { name: 'Engine mounting points', description: 'No rubber cushions here: the engine is a stressed part of the car, bolted rigidly between the cockpit and the gearbox.', specs: rows(['Type', 'Rigid, engine carries loads']) });
    note('engine-mounts', { how: 'Bolting the engine solidly into the structure saves weight and adds stiffness, at the cost of passing all of its vibration into the car.', materials: 'High-strength metal brackets and studs.' });
  } else if (race) {
    set('engine-mounts', { description: 'Mounts holding the engine in the chassis. Competition cars favour stiff mounts so the engine cannot move about under load.', specs: [] });
  } else {
    set('engine-mounts', { description: `Rubber-and-metal mounts holding the engine ${frontEng ? 'in the front of the car' : spec.layout === 'rear' ? 'in the tail' : 'behind the cockpit'}. The rubber soaks up vibration so it is not felt in the cabin, while still resisting engine torque.`, specs: rows(['Type', 'Rubber-and-metal']) });
    note('engine-mounts', { materials: 'Rubber bonded to metal brackets; some cars use fluid-filled or switchable mounts.' });
  }
}

// ---------------------------------------------------------------------------
// Clutch, gearbox, differentials, shafts

function gearboxStory(c) {
  const { gb, spec, across, frontEng, awd, id } = c;
  if (across) return `It sits on the end of the transverse engine, with ${spec.layout === 'mid' ? "the rear" : 'the front'} differential built into the same unit.`;
  if (id === 'ford-rs200') return 'Although the engine is in the middle, the gearbox is at the front of the car, joined to it by a shaft; another shaft returns to the rear differential.';
  if (gb.pos === 'transaxle' && frontEng) return 'It sits at the rear axle, joined to the engine by a shaft, which moves weight towards the back of the car.';
  if (gb.pos === 'transaxle') return 'Bolted to the back of the engine, with the differential built in at the rear axle line.';
  if (gb.pos === 'ahead' && spec.layout === 'rear') return 'It sits ahead of the rear axle with the engine behind it, the classic 911 arrangement.';
  if (gb.pos === 'ahead') return `It sits ahead of the engine, ${id === 'lamborghini-countach' ? 'between the seats' : 'in the centre tunnel'}; a shaft runs back past the engine to the rear differential${awd ? ', and drive also goes forward to the front axle' : ''}.`;
  if (gb.pos === 'transverse') return 'Mounted across the car behind the engine, which keeps the car short and its weight between the rear wheels.';
  return awd ? 'Bolted to the back of the engine, it sends the drive to both axles.' : 'Bolted to the back of the engine; a propeller shaft takes the drive to the rear differential.';
}

function driveline(c) {
  const { gb, spec, e, across, frontEng, awd, race, f1, id, year, integrated } = c;
  const sequential = /sequential/i.test(gb.name);
  const kind = { manual: 'manual gearbox', dct: 'dual-clutch gearbox', auto: 'automatic gearbox', amt: 'automated manual gearbox', lst: 'multi-clutch gearbox' }[gb.type];
  const position = across ? 'On the end of the transverse engine' : id === 'ford-rs200' ? 'Front of the car' : { behind: 'Behind the engine', transaxle: frontEng ? 'At the rear axle (transaxle)' : 'Behind the engine, with the differential (transaxle)', ahead: 'Ahead of the engine', transverse: 'Across the car' }[gb.pos];
  if (gb.type === 'single') {
    set('gearbox', { name: 'Direct drive (no gearbox)', description: `${gb.name}. There are no gears to change: the engine drives the rear wheels through a single ratio, helped by the electric motors at low speed.`, specs: rows(['Gears', '1']) });
    note('gearbox', { how: 'A hydraulic coupling lets the engine slip until the car is going fast enough to lock it solid.', materials: 'Steel gears and shafts in a light-alloy casing.', fact: null });
  } else {
    set('gearbox', {
      name: `${gb.gears}-speed ${sequential ? 'sequential gearbox' : kind ?? 'gearbox'}`,
      description: `${gb.name}. ${gearboxStory(c)}`,
      specs: rows(['Type', gb.name], ['Gears', `${gb.gears} forward`], ['Position', position]),
    });
    if (sequential) note('gearbox', { how: 'Gears are picked one after another, up or down, by a rotating drum that moves the selector forks, so a gear cannot be missed or skipped by mistake.', materials: 'Hardened alloy steel gears in a light casing.', fact: null });
    else if (gb.type === 'auto') note('gearbox', { how: 'Sets of planetary gears give the ratios; clutches and brakes inside lock different members of each set to change gear.', fact: null });
    else if (gb.type === 'manual') note('gearbox', { how: 'Pairs of gears with different tooth counts trade speed for torque. The lever slides a collar that locks one gear to its shaft, with synchronisers matching their speeds where fitted.', materials: 'Case-hardened steel gears and shafts in an aluminium or magnesium casing.', fact: null });
  }

  // flywheel side
  if (f1) {
    set('flywheel', { name: 'Clutch flange', description: "A small, light flange on the end of the crankshaft that carries the clutch. A Formula 1 car has no starter motor of its own: an external starter is plugged in by the mechanics.", specs: [] });
    note('flywheel', { how: 'Keeping the rotating mass tiny lets the engine change speed almost instantly.', materials: 'Light, high-strength metal.', fact: null });
  } else if (gb.type === 'auto') {
    set('flywheel', { name: 'Flex plate', description: 'A thin plate joining the crankshaft to the torque converter. The ring gear around it is what the starter motor turns.', specs: rows(['Ring gear', 'Starter motor drive']) });
    note('flywheel', { how: 'The plate flexes slightly to absorb small misalignments between the engine and the torque converter.', materials: 'Pressed steel.', fact: null });
  } else {
    set('flywheel', { description: `A disc on the end of the crankshaft. Its inertia smooths out the individual power pulses, ${gb.type === 'manual' || gb.type === 'amt' ? 'its face is what the clutch grips, ' : ''}and the toothed ring around it is what the starter motor turns.`, specs: rows(['Ring gear', 'Starter motor drive']) });
    note('flywheel', { materials: 'Cast iron or steel; some performance cars use lighter designs.' });
  }
  const carbonRace = f1;
  set('clutch-disc', gb.name.includes('ceramic')
    ? { name: 'Ceramic twin-plate clutch (PCCC)', description: 'Two small ceramic clutch plates instead of one big organic one: tiny, light and very heat-resistant, so the engine can sit very low.', specs: rows(['Plates', '2'], ['Material', 'Ceramic composite']) }
    : {
        name: race ? 'Racing clutch' : 'Clutch disc',
        description: `${race ? 'A compact competition clutch' : 'A disc with friction lining on both faces'}, splined to the gearbox input shaft. Clamped against the flywheel it drives the gearbox; released, it lets the gears be changed.${gb.type === 'amt' ? ' The gearbox works it with its own actuator: there is no clutch pedal to press for a shift.' : ''}`,
        specs: rows(['Operation', gb.type === 'amt' ? 'Automated actuator' : !carbonRace && 'Foot pedal']),
      });
  if (race) note('clutch-disc', { how: 'Several small-diameter plates give a lot of grip with very little rotating mass.', materials: 'Sintered metal or carbon friction plates.' });
  else note('clutch-disc', { materials: 'Friction material fixed to a steel disc; high-performance cars may use metallic or ceramic plates.' });
  set('pressure-plate', { description: 'A spring-loaded plate that clamps the clutch disc against the flywheel. Releasing it frees the disc so the gears can be changed.', specs: [] });
  note('pressure-plate', { materials: 'A cast or steel pressure ring in a steel cover.' });
  set('torque-converter', { specs: rows(['Fluid', 'Automatic transmission fluid']) });
  set('dual-clutch', { specs: rows(['Clutches', '2']) });
  if (gb.type === 'lst') set('dual-clutch', { name: 'Multi-clutch pack (LST)', description: "Koenigsegg's Light Speed Transmission has seven wet clutches and three gear shafts instead of a dual clutch, so it can jump from any gear to any other almost instantly.", specs: rows(['Clutches', '7'], ['Gears', `${gb.gears}`]) });

  // differential
  const diffText = {
    lsd: ' A mechanical limited-slip unit stops all the drive going to a wheel that loses grip.',
    ediff: ' An electronically controlled limited-slip unit decides how tightly the two wheels are locked together.',
    limited: ' A limited-slip unit stops all the drive going to a wheel that loses grip.',
    open: ' This is a plain open differential: slip is controlled by braking the spinning wheel instead.',
  }[spec.diff] ?? '';
  const evo = id === 'mitsubishi-lancer-evo-ix';
  set('differential', {
    name: integrated ? 'Rear differential (in the gearbox unit)' : 'Rear differential',
    description: `Turns the drive towards the wheels and lowers the speed by the final-drive ratio. Its gears let the outer wheel turn faster than the inner one in a corner.${evo ? ' Active Yaw Control can push more torque to one rear wheel to help the car turn.' : diffText}`,
    specs: rows(['Type', evo ? 'Active yaw control' : { lsd: 'Limited-slip', ediff: 'Electronic limited-slip', limited: 'Limited-slip', open: 'Open' }[spec.diff]], ['Drives', awd ? 'Rear axle of an all-wheel-drive car' : 'Rear wheels']),
  });
  note('differential', { materials: 'Case-hardened steel gears in a metal housing, running in gear oil.', fact: 'The final-drive ratio multiplies torque one last time before the wheels; it is chosen together with tyre size to set the gearing.' });
  if (across && spec.layout !== 'mid') set('front-differential', { name: 'Front differential', description: 'On this transverse-engined car the front differential is built into the gearbox unit; it splits the drive between the front wheels.', specs: rows(['Front/rear split by', spec.awdLink]) });
  else set('front-differential', { name: 'Front differential', description: `Splits the drive between the two front wheels.${spec.awdLink ? ` ${spec.awdLink} shares the torque between the front and rear axles.` : ''}`, specs: rows(['Front/rear split by', spec.awdLink]) });
  note('front-differential', { how: 'The front wheels travel different distances in a corner, so they need their own differential; the front and rear axles need something between them too.', materials: 'Steel gears in a light-alloy casing.' });

  // shafts
  const shafts = awd && spec.awd === 'prop';
  const two = shafts && !across && (gb.pos === 'behind' || (frontEng && gb.pos === 'transaxle'));
  const run = shafts
    ? across
      ? 'A propeller shaft takes drive from the gearbox back to the rear differential.'
      : frontEng && gb.pos === 'transaxle'
        ? 'One shaft joins the engine to the gearbox at the back; a second comes forward from there to the front differential.'
        : frontEng
          ? 'Shafts take drive from the gearbox back to the rear axle and forward to the front differential.'
          : 'A shaft takes drive forward from the back of the car to the front differential.'
    : frontEng && gb.pos === 'transaxle'
      ? 'A shaft joins the front-mounted engine to the gearbox at the rear axle.'
      : gb.pos === 'ahead'
        ? 'A shaft runs back from the gearbox to the rear differential.'
        : 'A shaft carries the drive from the gearbox back to the rear axle.';
  set('driveshaft', {
    name: two ? 'Propeller shafts' : 'Propeller shaft',
    description: `${run} Joints at the ends let it work at an angle as the car flexes and the suspension moves.`,
    specs: rows(['Joints', 'Universal or constant-velocity']),
  });
  note('driveshaft', { how: 'A propeller shaft has to stay below the speed at which it would start to bow and vibrate, so long ones are often split and supported in the middle, or run inside a rigid tube.', materials: 'Steel, aluminium or carbon-fibre tube.', fact: null });
  const live = spec.rearAxle === 'live';
  const old = year < 1972;
  set('half-shaft', {
    description: live
      ? 'Shafts inside the axle casing carry torque from the differential out to the two rear wheels.'
      : spec.shaftLink
        ? 'Carry torque from the differential to each rear wheel, with a universal joint at both ends. Each shaft also works as the upper link of the rear suspension.'
        : `Carry torque from the differential to ${awd ? 'each driven wheel' : 'each rear wheel'}. ${old ? 'Joints at both ends let them follow the suspension.' : 'Constant-velocity joints at both ends let them follow the suspension without the speed fluctuating.'}`,
    specs: rows(['Driven wheels', awd ? 'All four' : 'Rear'], ['Joints', !live && (spec.shaftLink ? 'Universal' : old ? 'Universal or constant-velocity' : 'Constant-velocity (CV)')]),
  });
  if (live) note('half-shaft', { how: 'Because the whole axle moves with the wheels, the shafts inside it stay straight and need no joints at the wheel end.', materials: 'Hardened steel.', fact: null });

  exhaustSystem(c);
}

function exhaustSystem(c) {
  const { spec, race, year } = c;
  set('catalytic-converter', {
    description: `Inside the can a honeycomb coated with precious metals turns carbon monoxide, unburnt fuel and nitrogen oxides into carbon dioxide, water and nitrogen. Sensors tell the engine computer how cleanly it is burning.${spec.cat === 'market' ? ' Whether this car had one depended on where it was sold; the model shows a car that did.' : ''}`,
    specs: rows(['Type', 'Three-way catalyst']),
  });
  note('catalytic-converter', { materials: 'A ceramic or metal-foil core coated with platinum-group metals, in a stainless steel shell.', fact: null });
  const open = spec.silencer === false;
  const catNote = spec.cat === 'none' ? ' It has no catalytic converter.' : spec.cat === 'unknown' ? ' Whether it ran a catalytic converter was not confirmed, so none is shown.' : '';
  set('exhaust-pipes', {
    name: open ? 'Exhaust pipes (open)' : 'Exhaust pipes',
    description: open
      ? `Carry the gas to the back of the car. These pipes have no silencer, so the engine is very loud.${catNote}`
      : `Carry the gas along the car to the silencer at the back. Flexible mountings stop engine movement and noise reaching the body.${catNote}`,
    specs: [],
  });
  if (open || race) note('exhaust-pipes', { how: 'Racing exhausts are built to let gas out with as little resistance as the noise rules allow, using thin pipe to save weight.', materials: 'Thin-walled heat-resistant metal.' });
  else note('exhaust-pipes', { materials: year >= 1990 ? 'Usually stainless steel; titanium on some lightweight systems.' : 'Steel pipe.' });
  set('muffler', {
    name: 'Rear silencer',
    description: 'Chambers and perforated tubes quieten the exhaust before the gas leaves through the tailpipes.',
    specs: [],
  });
  note('muffler', { materials: 'A metal shell with internal tubes and baffles.', fact: null });
}

// ---------------------------------------------------------------------------
// Electric cars and hybrids

function electric(c) {
  const { spec, car, e, id } = c;
  const fm = spec.frontMotors ?? 2;
  const rm = spec.rearMotors ?? 2;
  const perWheel = fm === 2 && rm === 2;
  set('electric-motor', {
    name: `${car} electric motors`,
    description: perWheel
      ? `${car} has no engine: four motors, one per wheel, each with its own single-speed reduction gear. Because each wheel has its own motor, the car can speed up one wheel and slow another in a corner (torque vectoring) far faster than a mechanical differential.`
      : `${car} has no engine: ${fm + rm} electric motors, ${fm === 1 ? 'one driving the front axle' : 'one per front wheel'} and ${rm === 1 ? 'one driving the rear axle' : 'one per rear wheel'}, each with a single-speed reduction gear. The ${rm === 2 ? 'two rear motors can push the rear wheels differently in a corner (torque vectoring)' : 'motors share the torque between the axles'}.`,
    specs: rows(['Motors', `${fm + rm} (${fm} front, ${rm} rear)`], ['Power', e.power], ['Torque', e.torque], ['Gearbox', 'Single-speed']),
  });
  const bp = spec.hybrid.batteryPos;
  set('hv-battery', {
    name: `${spec.hybrid.battery} kWh battery pack`,
    description: bp === 'h-pack'
      ? 'An H-shaped pack built into the carbon-fibre monocoque: a spine down the middle of the car and cross-packs behind the seats and under the footwell. It is part of the structure, which keeps the centre of gravity very low.'
      : bp === 'behind-seats'
        ? 'The battery sits right behind the seats, where a mid-engined car would carry its engine, which gives it the balance of a mid-engined supercar.'
        : 'A flat pack under the cabin floor between the axles: the heaviest part of the car sits as low as possible.',
    specs: rows(['Capacity', `${spec.hybrid.battery} kWh`], id === 'rimac-nevera' && ['Cells', '6,960 cylindrical cells'], ['Position', bp === 'behind-seats' ? 'Behind the seats' : bp === 'h-pack' ? 'Built into the monocoque' : 'Under the floor']),
  });
  set('inverter', { specs: [] });
  set('gearbox', { name: 'Reduction gearboxes', description: 'Electric motors spin fast and make full torque from standstill, so each needs only one fixed reduction gear instead of a multi-speed gearbox.', specs: rows(['Gears', '1 per motor']) });
  note('gearbox', { how: 'A small pinion on the motor shaft drives a larger gear on the wheel side, trading motor speed for torque.', fact: null });
  set('half-shaft', { description: 'Short shafts carry torque from each motor\'s reduction gear to its wheel, with constant-velocity joints that follow the suspension.', specs: rows(['Driven wheels', 'All four'], ['Joints', 'Constant-velocity (CV)']) });
}

function hybrid(c) {
  const { spec, e, turbo, race } = c;
  const h = spec.hybrid;
  const frontAxle = spec.awd === 'electric';
  const fm = spec.frontMotors ?? 2;
  const front = !frontAxle ? '' : fm === 1
    ? 'The front wheels are driven only by one electric motor with its own gear and differential, so no shaft runs to the front. '
    : 'The front wheels are driven only by two electric motors, one per wheel, so no shaft runs to the front. Each can push its wheel harder or slow it (torque vectoring). ';
  const electricOnly = h.battery >= 4.5 && !race ? ' The battery is large enough to drive short distances on electricity alone.' : '';
  set('electric-motor', {
    name: frontAxle ? 'Hybrid electric motors' : 'Hybrid electric motor',
    description: h.text ? `${front}${h.text}` : `${front}Motor layout: ${h.motor}. The electric drive adds torque to the engine's, ${turbo ? 'fills the gap while the turbo builds boost' : 'fills in at low revs'} and recharges the battery under braking.${electricOnly}`,
    specs: rows(['Motors', `${h.motors ?? (frontAxle ? fm + 1 : 1)}`], ['Battery', `${h.battery} kWh`], ['Power', e.power]),
  });
  set('hv-battery', {
    name: `${h.battery} kWh hybrid battery`,
    description: 'A small, powerful pack of lithium-ion cells with its own cooling and a battery management system. It feeds the electric motor and takes energy back under braking.',
    specs: rows(['Capacity', `${h.battery} kWh`], ['Position', { floor: 'Under the cabin floor', tunnel: 'In the centre tunnel', 'behind-seats': 'Behind the seats' }[h.batteryPos]]),
  });
  set('inverter', { specs: [] });
}

// ---------------------------------------------------------------------------
// Cooling

function cooling(c) {
  const { spec, car, air, race, year, frontEng } = c;
  if (air) {
    const flat = spec.layout === 'mid'; // 917
    set('cooling-fan', flat
      ? { name: 'Engine cooling fan', description: `${car} has no water radiator. A large fan lying flat on top of the engine, driven by gears, blows air down over the finned cylinders and heads.`, specs: rows(['Drive', 'Gears from the engine']) }
      : { name: 'Engine cooling blower', description: `${car} has no water radiator. A large fan on top of the engine, belt-driven from the crankshaft, blows air over the finned cylinders and heads.`, specs: rows(['Drive', 'Belt, with the alternator in the fan hub']) });
    note('cooling-fan', { how: 'The fan and its sheet shrouds force air between the cooling fins, so cooling depends on engine speed, not road speed.', materials: 'A light-alloy or composite fan in a shroud.' });
    set('radiator', {
      name: flat ? 'Oil coolers' : 'Oil cooler',
      description: `With no water cooling, the engine oil carries away a lot of the heat. It is pumped to a cooler and back again; the model shows the cooler in the ${flat ? 'nose' : 'front right wing'}.`,
      specs: rows(['Medium', 'Engine oil']),
    });
    note('radiator', { how: 'Hot oil flows through finned tubes and the air passing through carries the heat away.', materials: 'Light-alloy cooler with metal oil lines.', fact: null });
    return;
  }
  const radKnown = spec.sourced.has('rad');
  const position = radKnown && { front: 'Nose', side: 'Side intakes ahead of the rear wheels', both: 'Nose and side intakes', rear: 'Tail, either side of the gearbox' }[spec.radiators];
  set('radiator', {
    name: spec.radiators === 'rear' ? 'Rear radiators' : 'Radiator & coolant hoses',
    description: spec.radiators === 'rear'
      ? 'Two radiators in the tail, either side of the gearbox, fed by ducts in the rear bodywork. Moving them out of the nose puts their weight behind the driver.'
      : `Hot coolant from the engine flows through thin finned tubes, and the air passing through carries the heat away. Hoses bring the coolant there and back.${radKnown ? '' : ' Where this car mounts its radiators was not confirmed; the model shows a typical layout.'}`,
    specs: rows(['Position', position]),
  });
  note('radiator', { fact: null, materials: year >= 1980 ? 'Aluminium tubes and fins with end tanks.' : 'Metal tubes and fins with end tanks.' });
  set('cooling-fan', {
    description: `${spec.radiators === 'front' && frontEng ? 'A fan behind the radiator' : 'Fans behind the radiators'} pull${spec.radiators === 'front' && frontEng ? 's' : ''} air through when the car is slow or stopped and there is little ram air.`,
    specs: [],
  });
  if (year < 1990 || race) note('cooling-fan', { how: 'At speed the air forces its own way through the radiator; the fan is for slow running.', materials: 'Metal or plastic blades in a shroud.' });
}

// ---------------------------------------------------------------------------
// Fuel tank and 12 V battery

function fuelAndElectrics(c) {
  const { spec, ev, race, f1, type, year, fuel } = c;
  let where;
  let position;
  const modernRace = race && year >= 2000;
  if (spec.tank === 'sills') {
    where = 'The fuel is carried in the wide sills on both sides of the cockpit, low down and between the axles.';
    position = 'In the sills';
  } else if (spec.tank === 'sides') {
    where = 'Two rubber fuel tanks sit one on each side of the engine, inside the wheelbase.';
    position = 'Either side of the engine';
  } else if (!spec.sourced.has('tank')) {
    const drawn = spec.tank === 'front' || spec.layout === 'rear' ? 'in the nose' : spec.layout === 'mid' ? 'between the cockpit and the engine' : 'towards the back';
    where = `The fuel tank. ${spec.layout === 'rear' ? 'Rear-engined cars usually carry it in the nose, but the position on this car was not confirmed' : 'Where this car carries it was not confirmed'}; the model shows it ${drawn}.`;
    position = 'Not confirmed';
  } else if (spec.tank === 'chassis') {
    where = 'The fuel tanks are built into the carbon-fibre chassis.';
    position = 'Inside the chassis';
  } else if (spec.tank === 'front') {
    where = 'The tank is in the nose, over the front axle, far from the engine behind the seats. The balance shifts as it empties.';
    position = 'Nose, over the front axle';
  } else if (spec.layout === 'rear') {
    where = 'The tank is in the nose, ahead of the cockpit, because the engine is in the back.';
    position = 'Nose';
  } else if (spec.layout === 'mid') {
    where = 'Between the cockpit and the engine, inside the wheelbase, where it is well protected and its changing weight barely moves the balance.';
    position = 'Behind the seats';
  } else {
    where = 'Towards the back of the car, away from the engine.';
    position = 'Rear of the car';
  }
  const supply = fuel === 'carb' ? ' A pump sends fuel on to the carburettors.' : ' A pump sends fuel to the engine.';
  set('fuel-tank', { name: f1 ? 'Fuel cell' : 'Fuel tank', description: `${where}${supply}`, specs: rows(['Position', position]) });
  note('fuel-tank', race
    ? { how: 'Pumps and collector pots keep fuel flowing to the engine even when cornering and braking throw it to one side.', materials: 'Modern race cars use a flexible, puncture-resistant bladder inside the structure; early ones used metal tanks.' }
    : { how: 'A pump feeds the engine, and baffles stop the fuel surging away from the pickup in hard corners.', materials: year >= 1990 ? 'Moulded multi-layer plastic or metal.' : 'Sheet metal.' });

  set('battery', {
    description: ev
      ? 'A small 12 V battery runs the control electronics, lights and locks. The large high-voltage pack is what drives the car. Its exact position was not confirmed; it is shown in a typical spot.'
      : 'Powers the starter motor and the electrics when the engine is off. Its exact position on this car was not confirmed; it is shown in a typical spot.',
    specs: rows(['Voltage', '12 V']),
  });
  note('battery', { fact: null, how: 'It supplies a large current for a few seconds to start the car and steadies the electrical system; while the car is running it is recharged.', materials: 'Lead-acid on most cars; some light sports cars use lithium.' });
}

// ---------------------------------------------------------------------------
// Structure, steering

function chassis(c) {
  const { spec, f1, type, race, frontEng, ev, integrated, year } = c;
  const tub = f1 || type === 'proto';
  if (tub && year < 1985) {
    set('crash-rails', { name: 'Frame ends', description: 'The structure ahead of and behind the cockpit. Cars of this age had far less crash protection than modern race cars, which carry purpose-built crushable structures.', specs: [] });
    note('crash-rails', { how: null, materials: null, fact: null });
  } else if (tub) {
    set('crash-rails', { name: 'Crash structures', description: 'Crushable structures in the nose and behind the gearbox take the energy of a crash before it reaches the survival cell.', specs: [] });
    note('crash-rails', { how: 'The structures are designed to break up progressively, using up energy as they go, so the cockpit slows more gently and stays whole.', materials: 'Modern cars use carbon-fibre composite; older ones used aluminium.', fact: null });
  } else if (year < 1972) {
    set('crash-rails', { name: 'Frame members', description: 'The main members running to the front and rear of the structure. Cars of this age were not designed with modern crumple zones.', specs: [] });
    note('crash-rails', { how: null, materials: 'Steel tube or pressings.', fact: null });
  } else {
    set('crash-rails', { description: 'Box-section members at the front and rear of the structure. In a crash they are meant to fold progressively, absorbing energy before it reaches the cockpit.', specs: [] });
    note('crash-rails', { materials: 'Steel, aluminium or composite, depending on how the car is built.', fact: null });
  }
  set('bumper-beam', { name: 'Bumper beam', description: 'A beam behind each bumper spreads an impact across the structure on both sides.', specs: [] });
  note('bumper-beam', { materials: 'Metal or composite.' });
  const section = year < 1972 && c.id !== 'jaguar-e-type'; // the E-Type does have a tubular front subframe
  set('front-subframe', { name: section ? 'Front frame section' : 'Front subframe', description: `${section ? 'The part of the frame' : 'A frame'} under the front of the car carrying the lower suspension arms and steering${frontEng && !ev ? ', and supporting the engine' : ''}.`, specs: [] });
  set('rear-subframe', { name: year < 1972 ? 'Rear frame section' : 'Rear subframe', description: `${year < 1972 ? 'The part of the frame' : 'A frame'} under the back of the car carrying the rear suspension${integrated || !frontEng ? '' : ' and differential'}.`, specs: [] });
  note('front-subframe', { materials: 'Steel tube or pressings, or aluminium.' });
  note('rear-subframe', { materials: 'Steel tube or pressings, or aluminium.', how: 'Carries the rear suspension and feeds its loads into the main structure, often through bushes that filter out noise.' });
  set('anti-roll-bar', { specs: [] });

  const hasRear = /rear[- ](axle |wheel )?steering/i.test(spec.susp.note ?? '');
  const assist = {
    none: ['There is no power assistance: the driver feels everything the front tyres do.', 'None'],
    hyd: ['Hydraulic pressure helps the driver turn the wheels.', 'Hydraulic'],
    eh: ['Hydraulic assistance, with the pressure supplied by an electric pump.', 'Electro-hydraulic'],
    elec: ['An electric motor provides the power assistance.', 'Electric'],
    power: ['The steering is power assisted.', 'Power assisted'],
  }[spec.steer] ?? ['', undefined];
  const box = spec.steerType === 'box' ? 'steering box' : spec.steerType && `${spec.steerType} steering box`;
  set('steering-rack', {
    name: spec.steerType ? 'Steering box & linkage' : 'Steering rack & tie rods',
    description: `${spec.steerType
      ? `This car steers through a ${box} and a linkage rather than a rack; the model shows the linkage in simplified form.`
      : 'Rack-and-pinion steering: a pinion on the steering shaft meshes with a toothed bar that slides left and right, pushing the tie rods that turn the wheels.'} ${assist[0]}${hasRear ? ' The rear wheels also steer.' : ''}`.trim(),
    specs: rows(['Type', spec.steerType ? (spec.steerType === 'box' ? 'Steering box' : cap(spec.steerType)) : 'Rack & pinion'], ['Assistance', assist[1]], hasRear && ['Rear-wheel steering', 'Yes']),
  });
  note('steering-rack', {
    how: spec.steerType
      ? 'Gears in the steering box turn the rotation of the steering shaft into the swing of an arm, which pushes a linkage connected to both front wheels.'
      : 'A pinion gear on the steering shaft moves a toothed rack sideways, and tie rods at its ends push the steering arms. The gearing sets how far the wheels turn for each turn of the steering wheel.',
    materials: 'Steel gears in a metal housing, with steel tie rods and ball joints.',
    fact: spec.steerType ? null : PART_DETAILS['steering-rack'].fact,
  });
  const collapsible = year >= 1970;
  set('steering-shaft', { description: `Connects the steering wheel to the steering ${spec.steerType ? 'box' : 'rack'}, with joints so it can find its way past everything in between.${collapsible && !race ? ' It is designed to give way in a crash.' : ''}`, specs: [] });
  note('steering-shaft', { how: 'Universal joints let the shaft change direction while still passing on the turn of the wheel exactly.', materials: 'Steel or aluminium shaft.' });
}

// ---------------------------------------------------------------------------
// Suspension

const SUSP_NAMES = { wishbone: 'Double wishbone', multilink: 'Multi-link', macpherson: 'MacPherson strut', pushrod: 'Double wishbone with inboard springs and dampers', trailing: 'Semi-trailing arm, torsion bar' };

function suspension(c) {
  const { spec, f1, year, type } = c;
  const note_ = spec.susp.note ?? '';
  const knownF = spec.sourced.has('suspF'), knownR = spec.sourced.has('suspR');
  const torsion = /torsion[- ]bar/i.test(note_) || (f1 && year >= 2000);
  const axles = rows(['Front', knownF && SUSP_NAMES[spec.susp.front]], ['Rear', knownR && (spec.susp.rearText ?? SUSP_NAMES[spec.susp.rear])], ['Special', note_ && cap(note_)]);
  const tub = f1 || type === 'proto';

  set('lower-control-arm', { description: `A wishbone-shaped link from the ${tub ? 'chassis' : 'subframe'} to the bottom of the upright. Bushes or joints at the inner end let it move up and down; a ball joint at the outer end carries the wheel.`, specs: axles });
  note('lower-control-arm', { materials: tub ? 'Steel or carbon-fibre composite.' : 'Steel or aluminium, with rubber or harder bushes.' });
  set('upper-control-arm', { description: `The upper link of the wheel. Because it is shorter than the lower arm, the top of the tyre tips inwards as the wheel rises, keeping the tread flat on the road when the body rolls in a corner.${spec.shaftLink ? ' Only the front has one: at the rear the driveshaft does this job.' : ''}`, specs: axles });
  note('upper-control-arm', { materials: tub ? 'Steel or carbon-fibre composite.' : 'Steel or aluminium.', fact: c.id === 'porsche-911-gt3' ? PART_DETAILS['upper-control-arm'].fact : null });
  set('toe-link', { specs: axles });
  note('toe-link', { materials: 'A steel or aluminium rod with adjustable ends for wheel alignment.' });
  set('knuckle', { description: 'The upright the wheel bearing sits in. The suspension links attach to it, the steering or toe link pulls on its arm, and the brake caliper or backplate bolts to it.', specs: [] });
  note('knuckle', { materials: 'Cast, forged or machined metal.' });

  const fixing = spec.sourced.has('hub') ? spec.hub : undefined;
  const flange = `Spins on the wheel bearing inside the upright. The brake ${spec.brakes.drum ? 'drum' : 'disc'}`;
  const hubText = fixing === 'centre'
    ? `${flange} bolts to it, and a single large centre-lock nut holds the wheel on, which allows very fast wheel changes.`
    : fixing === 'bolts'
      ? `${flange} and the wheel bolt onto its flange.`
      : `${flange} and the wheel are fixed to its flange. How this car's wheels are fastened was not confirmed; the model shows ${spec.hub === 'centre' ? 'a centre nut' : 'studs'}.`;
  set('wheel-hub', { name: fixing === 'centre' ? 'Wheel hub (centre-lock)' : 'Wheel hub', description: hubText, specs: rows(['Fixing', fixing === 'centre' ? 'Single centre-lock nut' : fixing === 'bolts' ? `${spec.hubBolts ?? 5} studs or bolts` : undefined]) });
  note('wheel-hub', { how: 'A bearing lets the hub spin while carrying the car\'s weight and cornering loads.', materials: 'Hardened bearing steel and a forged flange.' });

  const adaptive = /adaptive|magnet|magneride|hydraulic|hydropneumatic|control/i.test(note_);
  const inboard = (knownF && spec.susp.front === 'pushrod') || (knownR && spec.susp.rear === 'pushrod');
  const macStrut = knownF && spec.susp.front === 'macpherson';
  const frontBars = torsion && /front torsion/i.test(note_);
  const twin = spec.sourced.has('twin') && spec.twin;
  const twins = twin === 'all' ? ' There are two units at each wheel.' : twin === 'rear' ? ' At the rear there are two on each side.' : '';
  set('coilover', frontBars
    ? {
        name: 'Front torsion bars, rear coil-overs',
        description: `At the front, long steel bars that twist as the wheels move do the job of springs, with separate dampers. At the rear, ${twin ? 'two coil springs on each side sit round two dampers' : 'coil springs sit round the dampers'}.`,
        specs: rows(['Front spring', 'Torsion bar'], ['Rear spring', 'Coil'], ...axles),
      }
    : torsion
    ? {
        name: inboard ? 'Inboard dampers (torsion-bar sprung)' : 'Dampers (torsion-bar sprung)',
        description: `Steel bars that twist as the wheels move do the job of springs; the dampers stop the car bouncing.${inboard ? ' Here both sit inside the bodywork, out of the airflow.' : ''}`,
        specs: rows(['Spring', 'Torsion bar'], ...axles),
      }
    : {
        name: inboard ? 'Inboard springs & dampers' : macStrut ? 'Struts & coil-overs' : spec.rearAxle ? 'Springs & dampers' : 'Coil-over (spring + damper)',
        description: `The spring carries the weight of the car and lets the wheel move over bumps. The damper turns that motion into heat by forcing oil through small valves, so the car does not keep bouncing.${macStrut ? ' At the front, a MacPherson strut: the damper is also the upper locating link of the wheel.' : ''}${spec.leaf ? ' At the rear, coil springs round the dampers help the leaf springs.' : ''}${twins}`,
        specs: rows(...axles),
      });
  note('coilover', torsion
    ? { how: 'A torsion bar is a steel rod fixed at one end and twisted at the other by the suspension. It springs back like a coil spring but packages in a long thin space.', materials: 'Spring steel bars; light-alloy damper bodies.', fact: null }
    : { materials: 'Spring-steel coils around steel or aluminium damper bodies filled with oil and, often, gas.', fact: adaptive && /magnet|magneride/i.test(note_) ? PART_DETAILS.coilover.fact : null });

  const pull = /pull-rod/i.test(note_);
  set('pushrod', {
    name: pull ? 'Push-rods, pull-rods & rockers' : 'Pushrod & rocker',
    description: `When the wheel rises, a diagonal rod turns a rocker on the chassis, which works a ${torsion ? 'torsion bar and damper' : 'spring and damper'} inside the bodywork. Moving them out of the wheel area cuts the weight that moves with the wheel and frees the airflow.${pull ? ` A pull-rod runs from the top of the upright down to a low rocker: ${note_}.` : ''}${(spec.susp.front === 'pushrod' && !knownF) || (spec.susp.rear === 'pushrod' && !knownR) ? ' Whether this car uses this layout was not confirmed.' : ''}`,
    specs: axles,
  });
  note('pushrod', { how: 'The shape of the rocker changes how far the spring and damper move for each millimetre of wheel movement, so engineers can tune how the suspension stiffens as it compresses.', materials: tub ? 'Steel or carbon-fibre rods with machined rockers.' : 'Steel or aluminium rods with machined rockers.' });

  if (spec.rearAxle === 'live') {
    set('trailing-arm', {
      name: spec.leaf ? 'Live axle on leaf springs' : 'Live rear axle & links',
      description: `A rigid beam carries both rear wheels and the differential, so when one wheel hits a bump the other tilts with it. ${knownR && spec.susp.rearText ? `Here: ${spec.susp.rearText.toLowerCase().replace("watt's", "Watt's")}.` : ''}`,
      specs: rows(['Rear', knownR && spec.susp.rearText]),
    });
    note('trailing-arm', { how: 'Links hold the axle fore and aft and stop it twisting; a Watt\'s linkage or lateral rod holds it sideways while letting it move up and down.', materials: 'Steel axle casing and links.', fact: null });
  } else if (spec.rearAxle === 'swing') {
    set('trailing-arm', {
      name: 'Swing axles',
      description: 'Each rear wheel is on a half-axle that swings from a pivot beside the differential. It is simple and independent, but the wheels change camber a lot as they move, which can make the tail step out suddenly.',
      specs: rows(['Rear', spec.susp.rearText]),
    });
    note('trailing-arm', { how: 'As the suspension moves, each wheel swings in an arc around the inner pivot, tilting as it goes.', materials: 'Steel tubes and pressings.', fact: null });
  } else {
    set('trailing-arm', { specs: knownR ? rows(['Rear', spec.susp.rearText ?? SUSP_NAMES[spec.susp.rear]], ['Spring', 'Torsion bar across the car']) : [] });
  }
}

// ---------------------------------------------------------------------------
// Brakes

function brakes(c) {
  const { spec, f1, year } = c;
  const b = spec.brakes;
  const [ff, fp] = b.front;
  const [rf, rp] = b.rear;
  const sourced = spec.sourced;
  const sizeF = sourced.has('discF'), sizeR = sourced.has('discR');
  const potF = sourced.has('pistonF'), potR = sourced.has('pistonR');
  const carbon = !!(f1 || spec.carbonDiscs);

  set('brake-booster', spec.servo === false
    ? { name: 'Brake master cylinders', description: "There is no servo: the driver's leg does all the work. The pedal pushes the master cylinders, which send hydraulic pressure to the brakes.", specs: rows(['Servo', 'None']) }
    : { name: 'Brake master cylinder', description: `The pedal pushes a master cylinder, which sends hydraulic pressure down the brake lines to every wheel. ${c.race ? 'The model also shows a servo to boost the pedal; whether this car had one was not confirmed.' : 'Road cars usually add a servo (booster), as the model shows, to multiply the driver\'s force.'}`, specs: [] });
  note('brake-booster', spec.servo === false
    ? { how: 'The pedal\'s leverage and the sizes of the hydraulic pistons are all that multiply the force, which gives very direct feel.', materials: 'Light-alloy cylinders and braided or metal lines.' }
    : { how: 'A servo multiplies the pedal force, usually with engine vacuum on older cars; many modern cars use an electric or hydraulic unit.', materials: 'Pressed-metal servo shell with a light-alloy master cylinder.' });

  if (b.drum) {
    set('brake-disc', { name: 'Finned drum brakes', description: 'Before disc brakes, shoes inside a spinning drum pressed outwards against it. These finned drums shed heat well for their day, but fade with repeated hard stops as the drum heats up and expands away from the shoes.', specs: rows(['Front', sizeF && `${ff} mm drums`], ['Rear', sizeR && `${rf} mm drums`]) });
    note('brake-disc', { how: 'Hydraulic cylinders inside the drum push curved shoes outwards. Friction against the drum turns the car\'s motion into heat, which the fins pass to the air.', materials: 'A light-alloy finned drum with an iron friction surface.', fact: null });
    return;
  }
  const discName = carbon ? 'Carbon brake discs' : b.ceramic ? 'Carbon-ceramic brake discs' : 'Brake discs (rotors)';
  set('brake-disc', {
    name: discName,
    description: carbon
      ? 'Carbon discs with carbon pads: very light, and they work best when very hot, so drivers have to keep temperature in them.'
      : b.ceramic
        ? 'Carbon-fibre reinforced silicon carbide: much lighter than iron discs, very resistant to fade and long lasting.'
        : "Spins with the wheel. When the pads squeeze it, friction turns the car's motion into heat, which the air flowing round it carries away.",
    specs: rows(['Front', sizeF && `${ff} mm`], ['Rear', sizeR && `${rf} mm`], ['Material', carbon ? 'Carbon-carbon' : b.ceramic ? 'Carbon-ceramic' : !c.race && 'Iron'], b.note && ['Note', b.note], !sizeF && !sizeR && ['Size', 'Not confirmed for this car']),
  });
  note('brake-disc', carbon
    ? { materials: 'Carbon fibre in a carbon matrix, which keeps its strength at temperatures that would ruin an iron disc.', fact: null }
    : b.ceramic ? { materials: 'Silicon carbide reinforced with carbon fibre.' } : { materials: 'Usually grey cast iron, which absorbs heat well; many are ventilated with vanes between the two faces.' });
  set('brake-caliper', {
    description: `A hydraulic clamp straddling the disc. Pressing the pedal pushes fluid into it and pistons press the pads onto both faces of the disc.${potF && potR ? '' : potF ? ' The rear piston count was not confirmed for this car, so it is not listed.' : ' The piston counts on the model were not confirmed for this car.'}`,
    specs: rows(['Front', potF && `${fp}-piston`], ['Rear', potR && `${rp}-piston`]),
  });
  note('brake-caliper', { materials: 'Metal bodies, usually aluminium on performance cars, with sealed pistons.' });
  set('brake-pads', { specs: [] });
  note('brake-pads', { materials: carbon ? 'Carbon, matched to the carbon discs.' : 'A friction compound bonded to a steel backing plate.' });
}

// ---------------------------------------------------------------------------
// Body

const DOORS = {
  swing: ['Door', 'A door hinged at its front edge.', 'Front edge'],
  scissor: ['Scissor door', 'Rotates upwards and forwards about a hinge at its front, the Lamborghini V12 trademark.', 'Front, turns upwards'],
  butterfly: ['Butterfly door', 'Swings up and outwards on hinges near the windscreen pillar.', 'Windscreen pillar'],
  dihedral: ['Dihedral door', 'Moves out from the body and rotates upwards beside the front of the cabin.', 'Front, out and up'],
  gullwing: ['Gullwing door', "Hinged along the roof, it lifts upwards like a gull's wing.", 'Roof'],
};

function body(c) {
  const { spec, info, car, f1, type, race, year, ev } = c;
  const s = info?.specs ?? {};
  set('body-shell', {
    name: `${car} body`,
    description: f1
      ? 'A carbon-fibre survival cell (the monocoque) holds the driver and fuel. The engine and suspension bolt on to it, and the bodywork around it is shaped for downforce and cooling.'
      : type === 'proto'
        ? 'A central structure protects the driver, with bodywork around it shaped to make downforce with as little drag as possible.'
        : 'The outer skin and the structure under it, which together carry the loads and protect the people inside.',
    specs: rows(['Length', s.length && `${fmt(s.length)} mm`], [race ? 'Weight' : 'Kerb weight', s.weight && `${fmt(s.weight)} kg`], ['Layout', s.layout], ['3D model', `${info?.source?.author ?? 'unknown'} · ${info?.source?.license ?? ''}`]),
  });
  note('body-shell', {
    how: 'The structure has to resist twisting, so that the suspension can work precisely, and give way in a controlled manner in a crash while the space around the occupants stays whole.',
    fact: null,
  });

  const style = info?.runtime?.pivots?.doorL?.style ?? 'swing';
  const [name, how, hinge] = DOORS[style] ?? DOORS.swing;
  const inside = year >= 1995 && !race ? ' Inside sit a side-impact beam, the window mechanism and the lock.' : '';
  const helix = /koenigsegg/.test(c.id) ? " This is Koenigsegg's dihedral synchro-helix system." : '';
  set('door', { name, description: `${how}${inside}${helix}`, specs: rows(['Hinge', hinge]) });
  note('door', {
    how: 'A door is part of the safety structure: when shut, its latch and hinges tie it into the frame around it.',
    materials: 'Metal or composite panels over an inner frame.',
    fact: c.id === 'mercedes-300sl' ? 'The tubular spaceframe runs high up the sides of the cabin, which left no room for normal doors: that is why the 300 SL has gullwings.' : null,
  });

  const rear = spec.layout === 'rear';
  const mid = spec.layout === 'mid' && !ev;
  set('hood', rear
    ? { name: 'Front lid', description: 'Covers the luggage space in the nose; the engine is in the back.', specs: [] }
    : mid
      ? { name: 'Front lid', description: 'On a mid-engined car the engine is behind the cockpit, so this lid covers the nose, where radiators, luggage space or other equipment live.', specs: [] }
      : ev
        ? { name: 'Front lid', description: 'There is no engine here: this lid covers the front of the car.', specs: [] }
        : { name: 'Bonnet (hood)', description: 'Covers the engine bay.', specs: [] });
  note('hood', { how: 'A latch holds it shut, with a second catch so it cannot fly open at speed.', materials: 'Steel, aluminium or composite over an inner frame.', fact: null });
  set('trunk-lid', rear || mid
    ? { name: 'Engine cover', description: rear ? 'Covers the engine, which sits at the very back of the car.' : 'Covers the engine behind the cockpit.', specs: [] }
    : { name: 'Boot lid / tailgate', description: 'Covers the luggage space at the back.', specs: [] });
  note('trunk-lid', { how: 'Struts or a prop hold it open; many lids carry a spoiler or vents.', materials: 'Steel, aluminium or composite.', fact: null });
}
