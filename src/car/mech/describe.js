import { PARTS } from '../../data/parts.js';

/**
 * Rewrites the part-inspector text of the mechanical parts for the current car,
 * from its powertrain spec (src/data/powertrains.js). The generic entries in
 * src/data/mechanicalParts.js stay the fallback; every id touched here is restored
 * from a snapshot first, so switching car never leaves another car's text behind.
 */
const base = new Map();

export function describeCar(spec, info) {
  for (const [id, entry] of base) PARTS[id] = entry;
  const set = (id, patch) => {
    if (!PARTS[id]) return;
    if (!base.has(id)) base.set(id, PARTS[id]);
    PARTS[id] = { ...base.get(id), ...patch };
  };
  const car = info?.name ?? 'this car';
  const e = spec.engine;
  const gb = spec.gearbox;
  const ind = e.induction ?? { type: 'na' };
  const layoutText = {
    front: 'in the front, behind the front axle line',
    'front-mid': 'in the front, entirely behind the front axle (front-mid engine)',
    mid: 'behind the seats, ahead of the rear axle (mid engine)',
    rear: 'behind the rear axle (rear engine)',
  }[spec.layout];
  const cylName = cylinderName(e);
  const disp = e.cc ? `${e.cc.toLocaleString('en-GB')} cc` : null;
  const boreStroke = e.bore ? `${e.bore} × ${e.stroke} mm` : null;
  const indText = ind.type === 'na' ? 'Naturally aspirated' : ind.type === 'sc' ? `Supercharged: ${ind.note}` : `Turbocharged: ${ind.note}`;

  if (e.kind === 'electric') {
    const fm = spec.frontMotors ?? 2;
    const rm = spec.rearMotors ?? 2;
    const perWheel = fm === 2 && rm === 2;
    set('electric-motor', {
      name: `${car} electric motors`,
      description: perWheel
        ? `${car} has no engine: four motors, one per wheel, each with its own single-speed reduction gear. Because each wheel gets its own motor, the car can speed up one wheel and slow another in a corner (torque vectoring) far faster than any mechanical differential.`
        : `${car} has no engine: ${fm + rm} electric motors, ${fm === 1 ? 'one driving the front axle through a differential' : 'one per front wheel'} and ${rm === 1 ? 'one driving the rear axle' : 'one per rear wheel'}, each with a single-speed reduction gear. The ${rm === 2 ? 'two rear motors can push the rear wheels differently in a corner (torque vectoring)' : 'motors share the torque between the axles'}.`,
      specs: [['Motors', `${fm + rm} (${fm} front, ${rm} rear)`], ['Power', e.power], ['Torque', e.torque], ['Max speed', `≈ ${e.redline.toLocaleString('en-GB')} rpm`], ['Gearbox', 'Single-speed per motor']],
    });
    const bp = spec.hybrid.batteryPos;
    set('hv-battery', {
      name: `${spec.hybrid.battery} kWh battery pack`,
      description: bp === 'h-pack'
        ? 'An H-shaped pack built into the carbon-fibre monocoque: a spine down the middle of the car and cross-packs behind the seats and under the footwell. It is part of the structure, which keeps the centre of gravity very low.'
        : bp === 'behind-seats'
          ? 'The battery sits right behind the seats, where a mid-engined car would carry its engine. Keeping the heaviest part in the middle of the car gives it the balance of a mid-engined supercar.'
          : 'A flat pack under the cabin floor between the axles: the heaviest part of the car sits as low as possible, which gives a very low centre of gravity.',
      specs: [['Capacity', `${spec.hybrid.battery} kWh`], ...(bp === 'h-pack' ? [['Cells', '6,960 cylindrical cells'], ['Voltage', '≈ 730 V']] : [['Position', bp === 'behind-seats' ? 'Behind the seats' : 'Under the floor']]), ['Cooling', 'Liquid']],
    });
    set('gearbox', { name: 'Reduction gearboxes', description: 'Electric motors spin fast and make full torque from standstill, so each needs only one fixed reduction gear instead of a multi-speed gearbox.', specs: [['Gears', '1 per motor'], ['Type', gb.name]] });
  } else if (e.kind === 'rotary') {
    set('rotor-housings', {
      name: `${e.code}: rotor housings`,
      description: `${car} uses a Wankel rotary instead of pistons: ${e.cyl === 4 ? 'four' : 'two'} rotors turn in figure-of-eight shaped housings, stacked between cast-iron end and centre plates. It is mounted ${layoutText}. Tiny for its power, it revs smoothly because nothing goes up and down.`,
      specs: [['Rotors', `${e.cyl} × 654 cc`], ['Displacement', disp], ['Power', e.power], ['Torque', e.torque], ['Redline', `${e.redline.toLocaleString('en-GB')} rpm`], ['Induction', indText]],
    });
  } else {
    set('engine-block', {
      name: `${e.code}: engine block`,
      description: `${blockStory(e)} It sits ${layoutText}${spec.reversed ? ', turned round so its flywheel faces the front of the car' : ''}.`,
      specs: [['Layout', cylName], ['Displacement', disp], ['Bore × stroke', boreStroke], ['Power', e.power], ['Torque', e.torque], ['Redline', `${e.redline.toLocaleString('en-GB')} rpm`], ['Lubrication', e.sump === 'dry' ? 'Dry sump' : 'Wet sump']].filter((r) => r[1]),
    });
    const valves = e.valves ?? (e.valvetrain === 'ohv' ? 2 : 4);
    set('cylinder-head', {
      name: e.kind === 'flat' || e.kind === 'v' || e.kind === 'w' ? 'Cylinder heads' : 'Cylinder head',
      description:
        e.valvetrain === 'ohv'
          ? 'Pushrod heads: there are no camshafts up here. One camshaft deep in the V of the block works every valve through long pushrods and rocker arms, which keeps the engine short and low so it fits under a low bonnet.'
          : `${e.kind === 'inline' ? 'One head' : 'Two heads, one per bank,'} with ${e.valvetrain === 'sohc' ? 'a single overhead camshaft each' : 'two overhead camshafts each'} and ${valves} valves per cylinder. ${e.cooling === 'air' ? 'Deep cooling fins replace the water jacket: the engine is air-cooled.' : 'Intake ports on one side, exhaust ports on the other (cross-flow).'}`,
      specs: [['Valves', `${e.cyl * valves} (${valves} per cylinder)`], ['Valvetrain', { ohv: 'Pushrod (OHV)', sohc: 'Single overhead cam (SOHC)', dohc: 'Double overhead cam (DOHC)' }[e.valvetrain]], ['Cooling', e.cooling === 'air' ? 'Air (finned)' : 'Water']],
    });
    if (e.valvetrain === 'ohv') {
      set('camshafts', { name: 'Camshaft (in block) & pushrods', description: 'A single camshaft in the middle of the V works all the valves of both banks through lifters, pushrods and rocker arms. It turns at half crank speed.', specs: [['Camshafts', '1, in the block'], ['Drive', 'Chain'], ['Valves', `${e.cyl * 2}`]] });
    } else {
      const n = e.valvetrain === 'sohc' ? (e.kind === 'inline' ? 1 : 2) : e.kind === 'inline' ? 2 : 4;
      set('camshafts', { name: n === 1 ? 'Camshaft' : 'Camshafts', specs: [['Camshafts', `${n} (${e.valvetrain.toUpperCase()})`], ['Speed', '½ × crankshaft'], ['Drive', e.camDrive === 'belt' ? 'Toothed timing belt' : 'Timing chain']] });
    }
    if (e.camDrive === 'belt') {
      set('timing-chain', { name: 'Timing belt', description: 'A toothed rubber belt, reinforced with glass or Kevlar cords, turns the camshafts from the crankshaft at exactly half its speed. It is quieter and lighter than a chain, but has to be replaced at service intervals: if it snaps, valves can hit the pistons.', specs: [['Type', 'Toothed (synchronous) belt'], ['Ratio', '2 : 1 crank : cam'], ['Service', 'Replaced at intervals']] });
    }
    set('crankshaft', {
      description: crankStory(e),
      specs: [['Throws', crankThrows(e)], ['Stroke', `${e.stroke} mm`], ['Material', 'Forged steel'], ...(e.crank ? [['Type', e.crank === 'flat' ? 'Flat-plane (180°)' : 'Cross-plane (90°)']] : [])],
    });
    set('pistons', { name: `Pistons & connecting rods (${e.cyl})`, specs: [['Count', `${e.cyl}`], ['Bore', `${e.bore} mm`], ['Stroke', `${e.stroke} mm`], ['Material', ind.type === 'na' ? 'Forged aluminium' : 'Forged aluminium, oil-cooled crowns']] });
    set('cam-cover', { name: e.kind === 'inline' ? 'Cam cover' : 'Cam covers' });
    set('ignition-coils', { specs: [['Coils', `${e.cyl}, coil-on-plug`], ['Spark plugs', `${e.cyl}`]] });
    if (e.itb) set('intake-manifold', { name: 'Individual throttle bodies', description: 'One throttle butterfly per cylinder, right at each intake port, fed from an airbox above. Each cylinder gets air with no shared plenum to fill first, which gives an instant throttle response and a sharp intake howl.', specs: [['Throttles', `${e.cyl}`], ['Airbox', 'Carbon fibre']] });
  }
  if (e.kind !== 'electric') {
    set('oil-pan', e.sump === 'dry'
      ? { name: 'Dry sump & oil tank', description: 'Instead of a deep oil pan, scavenge pumps suck oil out of a shallow pan into a separate tank. Oil cannot slosh away from the pickup in hard corners, and the engine sits lower in the car.', specs: [['System', 'Dry sump'], ['Pumps', 'Pressure + scavenge stages']] }
      : { specs: [['System', 'Wet sump'], ['Material', 'Cast aluminium']] });
    if (ind.type === 'turbo') {
      set('turbocharger', { name: ind.count > 1 ? `Turbochargers (${ind.count})` : 'Turbocharger', specs: [['Count', `${ind.count}`], ['Layout', ind.note], ['Drive', 'Exhaust gas turbine']] });
    }
    if (ind.type === 'sc') set('supercharger', { specs: [['Type', ind.note], ['Drive', 'Belt from the crankshaft'], ['Intercooler', 'Liquid-to-air, under the rotors']] });
    if (e.cooling === 'air') {
      set('cooling-fan', { name: 'Engine cooling blower', description: `${car} has no radiator. A large fan on top of the engine, belt-driven from the crankshaft, blows air down over the finned cylinders and heads; an oil cooler in the front wing removes the rest of the heat.`, specs: [['Cooling', 'Air + oil'], ['Drive', 'Belt, with the alternator in the fan hub']] });
      set('radiator', { name: 'Oil cooler', description: 'With no water cooling, engine oil carries a lot of the heat. It is pumped forward to a cooler in the front right wing and back.', specs: [['Medium', 'Engine oil'], ['Position', 'Front right wing']] });
    }
  }

  // ---- gearbox, clutch, driveline ----
  if (gb.pos !== 'none') {
    set('gearbox', {
      name: `${gb.gears}-speed ${{ manual: 'manual gearbox', dct: 'dual-clutch gearbox', auto: 'automatic gearbox', amt: 'automated gearbox', lst: 'multi-clutch gearbox' }[gb.type] ?? 'gearbox'}`,
      description: `${gb.name}. ${gearboxStory(spec)}`,
      specs: [['Type', gb.name], ['Gears', `${gb.gears} forward`], ['Position', { behind: 'Behind the engine', transaxle: 'Rear transaxle (gearbox + differential)', ahead: 'Ahead of the engine', transverse: 'Across the car' }[gb.pos]]],
    });
  }
  if (gb.type === 'lst') set('dual-clutch', { name: 'Multi-clutch pack (LST)', description: 'Koenigsegg\'s Light Speed Transmission has seven wet clutches and three gear shafts instead of a dual clutch. Any gear can be engaged from any other almost instantly, not just the next one up or down.', specs: [['Clutches', '7 wet multi-plate'], ['Gears', '9'], ['Mass', '≈ 90 kg']] });
  if (gb.name.includes('ceramic')) set('clutch-disc', { name: 'Ceramic twin-plate clutch (PCCC)', description: 'Two small 169 mm silicon-carbide ceramic clutch plates instead of one big organic one: tiny, light and very heat-resistant, so the engine can sit very low.', specs: [['Plates', '2 × 169 mm'], ['Material', 'Ceramic composite']] });

  set('differential', { name: spec.gearbox.pos === 'transaxle' || spec.gearbox.pos === 'transverse' || spec.layout === 'rear' ? 'Rear differential (in the transaxle)' : 'Rear differential', specs: [['Type', /mclaren|ferrari|porsche|lamborghini|koenigsegg|bmw|gr-supra|chevrolet/i.test(info?.id ?? '') ? 'Electronically controlled limited-slip' : 'Limited-slip'], ['Drive', spec.drive === 'AWD' ? 'Rear axle of an AWD system' : 'Rear-wheel drive']] });
  const awdText = {
    prop: 'A propshaft takes drive forward to a front differential; a multi-plate clutch decides how much torque the front wheels get.',
    electric: (spec.frontMotors ?? 2) === 1
      ? 'The front wheels are driven only by one electric motor with its own single-speed gear and differential, so there is no propshaft to the front at all.'
      : 'The front wheels are driven only by two electric motors, one per wheel, so there is no propshaft to the front at all. Each motor can push its wheel harder or brake it (torque vectoring).',
    motors: 'Every wheel has its own electric motor.',
  }[spec.awd];
  if (spec.drive === 'AWD' && spec.awd === 'prop') set('front-differential', { specs: [['Coupling', info?.id === 'nissan-gtr-nismo' ? 'ATTESA E-TS multi-plate clutch' : 'Multi-plate clutch'], ['Torque to the front', 'Variable, 0–50 %']] });
  set('driveshaft', {
    name: spec.drive === 'AWD' && spec.awd === 'prop' && spec.gearbox.pos !== 'behind' ? 'Propshafts' : 'Propeller shaft',
    description: spec.drive === 'AWD' && spec.awd === 'prop' ? `${awdText}` : base.get('driveshaft')?.description ?? PARTS.driveshaft.description,
  });
  set('half-shaft', { specs: [['Driven wheels', spec.drive === 'AWD' ? 'All four' : 'Rear'], ['Joints', 'Constant-velocity (CV)']] });
  if (spec.hybrid?.motor) {
    set('electric-motor', {
      name: spec.awd === 'electric' ? 'Electric motors (front axle + MGU-K)' : 'Hybrid electric motor',
      description: spec.hybrid.text ? `${spec.awd === 'electric' ? `${awdText} ` : ''}${spec.hybrid.text}` : `${spec.awd === 'electric' ? `${awdText} ` : ''}On the engine side: ${spec.hybrid.motor}. It adds torque to the engine's output, ${ind.type === 'turbo' ? 'fills the gaps while the turbos spool' : 'fills in low-rev torque'}, ${spec.awd === 'electric' ? 'lets the car drive on electricity alone' : 'starts the engine'} and recharges the battery under braking.`,
      specs: [['Motors', `${spec.hybrid.motors ?? (spec.awd === 'electric' ? (spec.frontMotors ?? 2) + 1 : 1)}`], ['Battery', `${spec.hybrid.battery} kWh`], ['Combined output', e.power]],
    });
    set('hv-battery', { name: `${spec.hybrid.battery} kWh hybrid battery`, specs: [['Capacity', `${spec.hybrid.battery} kWh`], ['Position', { floor: 'Under the cabin floor', tunnel: 'In the centre tunnel', 'behind-seats': 'Behind the seats' }[spec.hybrid.batteryPos]], ['Chemistry', 'Lithium-ion']] });
  }

  // ---- cooling ----
  if (spec.radiators !== 'none') {
    set('radiator', { ...(spec.radiators === 'rear' ? { name: 'Rear radiators', description: 'Two radiators in the tail, either side of the gearbox, fed by ducts in the rear wings. Moving them out of the nose puts their weight (and the coolant) behind the driver for a 48:52 balance, and leaves the nose free for crash structure.' } : {}), specs: [['Position', { front: 'Nose', side: 'Side intakes ahead of the rear wheels', both: 'Nose + side intakes', rear: 'Tail, either side of the gearbox' }[spec.radiators]], ['Coolant', 'Water-glycol']] });
  }

  // ---- parts whose generic text describes a front-engined 2.0 L turbo four ----
  const year = spec.year ?? 2015;
  const frontEng = spec.layout === 'front' || spec.layout === 'front-mid';
  if (e.kind !== 'electric') {
    if (!e.itb && e.kind !== 'rotary') {
      set('intake-manifold', {
        description: `The throttle body meters how much air enters (that is what the accelerator controls). The plenum spreads it to ${e.cyl} runners, one per cylinder${e.kind === 'v' || e.kind === 'w' ? ', fed from above the V' : ''}; injectors on the fuel rail add the fuel.`,
        specs: [['Runners', `${e.cyl}, one per cylinder`], ['Throttle', year >= 2000 ? 'Electronic (drive-by-wire)' : 'Cable-operated'], ['Fuel', year >= 1985 ? 'Electronic injection' : ind.note?.includes('injection') ? ind.note : 'Carburettors / mechanical injection']],
      });
    } else if (e.kind === 'rotary') {
      set('intake-manifold', { specs: [['Ports', 'Side intake ports, staged'], ['Throttle', 'Cable-operated'], ['Fuel', 'Electronic injection']] });
    }
    set('air-filter', { description: `Fresh air enters here and passes through a filter that stops dust from wearing the engine, then flows ${ind.type === 'turbo' ? 'to the turbo compressor inlet' : ind.type === 'sc' ? 'to the supercharger inlet' : 'straight to the throttle'}.`, specs: [['Filter', 'Pleated paper / cotton gauze'], ['Feeds', ind.type === 'turbo' ? 'Turbo compressor' : ind.type === 'sc' ? 'Supercharger' : 'Throttle body']] });
    set('engine-mounts', { description: `Rubber-and-metal mounts holding the engine ${frontEng ? 'on the front subframe' : spec.layout === 'rear' ? 'to the rear of the body shell' : 'to the rear frame behind the cabin'}. The rubber absorbs vibration so it is not felt in the cabin, while still resisting engine torque.`, specs: [['Type', year >= 2000 ? 'Hydraulic / active rubber mounts' : 'Rubber mounts'], ['Position', frontEng ? 'Front subframe' : 'Rear frame']] });
    if (ind.type === 'turbo') {
      const where = spec.layout === 'rear' ? 'on top of the engine, under the engine cover grille' : frontEng ? 'in the nose, ahead of the radiator' : 'in the side intakes ahead of the rear wheels';
      set('intercooler', { specs: [['Type', 'Air-to-air'], ['Position', where]] });
      set('charge-pipes', { description: `Pipes carrying compressed air from the turbo${ind.count > 1 ? 's' : ''} to the intercooler${spec.layout === 'rear' || !frontEng ? '' : ' in the nose'} and back to the throttle body.`, specs: [['Material', 'Aluminium + silicone joints'], ['Turbos', `${ind.count}`]] });
    }
    set('fuel-tank', {
      description: spec.layout === 'rear'
        ? 'In the nose, ahead of the footwell (the engine is in the back), inside the crash structure. An in-tank pump sends fuel all the way back to the engine.'
        : spec.layout === 'mid'
          ? 'Between the cabin and the engine, inside the wheelbase, where it is best protected in a crash and its changing weight barely moves the balance. An in-tank pump feeds the engine just behind it.'
          : 'Under or behind the seats, inside the wheelbase, where it is best protected in a crash and its changing weight affects handling least. An in-tank pump sends fuel forward to the engine.',
      specs: [['Position', spec.layout === 'rear' ? 'Front, ahead of the cabin' : spec.layout === 'mid' ? 'Behind the seats' : 'Ahead of the rear axle'], ['Pump', year >= 1980 ? 'Electric, in-tank' : 'Mechanical / electric']],
    });
    if (spec.gearbox.pos !== 'none') {
      set('flywheel', { specs: [['Type', gb.type === 'manual' ? (year >= 2000 ? 'Dual-mass' : 'Single-mass steel') : 'Flex plate / damper'], ['Ring gear', 'Starter motor drive']] });
      if (gb.type === 'manual' || gb.type === 'amt') set('clutch-disc', { specs: [['Plates', gb.name.includes('twin') ? '2' : '1'], ['Lining', year >= 2000 && /ferrari|lamborghini|pagani|koenigsegg|aston|lexus|porsche-carrera/.test(info?.id ?? '') ? 'Sintered / carbon' : 'Organic, both faces'], ['Operation', gb.type === 'amt' ? 'Hydraulic actuator, robot-controlled' : 'Foot pedal, hydraulic']] });
    }
  }
  set('battery', {
    description: `The 12 V battery powers the starter${e.kind === 'electric' ? ' electronics' : ''}, the lights and the electrics when the ${e.kind === 'electric' ? 'high-voltage system is off' : 'engine is off'}. It sits ${frontEng ? 'at the back of the car to move weight rearwards for a better front/rear balance' : 'in the nose, ahead of the footwell, away from engine heat'}.`,
    specs: [['Voltage', '12 V'], ['Type', year >= 2010 ? 'Lithium-ion / AGM' : 'Lead-acid'], ['Location', frontEng ? 'Rear of the car' : 'Front, ahead of the cabin']],
  });
  set('driveshaft', {
    specs: spec.drive === 'AWD' && spec.awd === 'prop'
      ? [['Shafts', spec.gearbox.pos === 'behind' ? 'Front + rear' : 'To the front axle'], ['Joints', 'Universal / CV joints'], ['Material', 'Steel or carbon tube']]
      : [['Construction', year >= 2000 ? 'Steel or carbon-fibre tube' : 'Steel tube'], ['Joints', 'Universal joints'], ['Runs', spec.gearbox.pos === 'transaxle' && frontEng ? 'Engine to rear transaxle' : 'Gearbox to rear axle']],
  });
  set('steering-rack', {
    description: `Rack-and-pinion steering: the pinion on the steering shaft meshes with a toothed bar (the rack) that slides left and right, pushing the tie rods that turn the wheels. ${year >= 2012 ? 'An electric motor provides power assistance.' : year >= 1985 ? 'Hydraulic power assistance comes from a pump driven off the engine.' : 'There is no power assistance at all: the driver feels everything the front tyres do.'}`,
    specs: [['Type', 'Rack & pinion'], ['Assistance', year >= 2012 ? 'Electric' : year >= 1985 ? 'Hydraulic' : 'None (manual)'], ...(spec.susp.note?.includes('rear-axle steering') ? [['Rear-axle steering', 'Yes']] : [])],
  });
  set('wheel-hub', { specs: [['Fixing', /porsche-911-gt3|porsche-918|porsche-carrera-gt|ferrari-enzo|koenigsegg|pagani/.test(info?.id ?? '') || year < 1970 ? 'Centre-lock' : '5 wheel bolts / studs'], ['Bearing', 'Double-row angular contact']] });
  set('anti-roll-bar', { specs: [['Front', 'Tubular steel'], ['Rear', 'Tubular steel'], ['Links', 'Ball-jointed drop links']] });
  set('coilover', { specs: [['Spring', 'Steel coil'], ['Damper', year >= 2005 ? 'Monotube, adaptive' : 'Telescopic, hydraulic']] });
  set('muffler', { specs: [['Type', year >= 2010 ? 'Chambered silencer with bypass valves' : 'Chambered silencer'], ['Material', 'Stainless steel']] });
  set('exhaust-pipes', { specs: [['Material', year >= 1990 ? 'Stainless steel / titanium' : 'Steel'], ['Hangers', 'Rubber isolators']] });

  // ---- suspension + brakes ----
  const sname = { wishbone: 'Double wishbone', multilink: 'Multi-link', macpherson: 'MacPherson strut', pushrod: 'Pushrod double wishbone, inboard spring/damper', trailing: 'Semi-trailing arm, torsion bar' };
  const susp = [['Front', sname[spec.susp.front]], ['Rear', spec.susp.rearText ?? sname[spec.susp.rear]], ...(spec.susp.note ? [['Special', spec.susp.note]] : [])];
  for (const id of ['lower-control-arm', 'upper-control-arm', 'coilover', 'pushrod', 'trailing-arm', 'toe-link']) set(id, { specs: [...(base.get(id)?.specs ?? PARTS[id].specs).slice(0, 1), ...susp] });
  if (spec.susp.front === 'macpherson') set('coilover', { name: 'Struts & coil-overs', description: 'At the front, a MacPherson strut: the damper is also the upper locating link of the wheel, so there is no upper wishbone. It is compact and light, leaving room for the engine.' });
  const [ff, fp] = spec.brakes.front;
  const [rf, rp] = spec.brakes.rear;
  if (spec.brakes.drum) {
    set('brake-disc', { name: 'Finned drum brakes', description: 'Before disc brakes, shoes inside a spinning drum pressed outwards against it. These drums are aluminium with a cast-iron lining and radial fins round the outside to shed heat, the best brakes of their day, but they fade with repeated hard stops as the drum heats up and expands away from the shoes.', specs: [['Front', `${ff} mm drums`], ['Rear', `${rf} mm drums`], ['Material', 'Finned aluminium, cast-iron liner']] });
    return;
  }
  set('brake-disc', {
    name: spec.brakes.ceramic ? 'Carbon-ceramic brake discs' : 'Brake discs (rotors)',
    description: spec.brakes.ceramic
      ? 'Carbon-fibre reinforced silicon carbide: about half the weight of iron discs, they do not fade even after repeated stops from very high speed and last far longer. Bolted to aluminium hats (bells).'
      : base.get('brake-disc')?.description ?? PARTS['brake-disc'].description,
    specs: [['Front', `${ff} mm`], ['Rear', `${rf} mm`], ['Material', spec.brakes.ceramic ? 'Carbon-ceramic' : 'Cast iron, vented']],
  });
  set('brake-caliper', { specs: [['Front', `${fp}-piston${fp > 1 ? ' fixed' : ' floating'}`], ['Rear', `${rp}-piston${rp > 1 ? ' fixed' : ' floating'}`], ['Material', 'Aluminium']] });
}

function cylinderName(e) {
  if (e.kind === 'flat') return `Flat-${e.cyl} (boxer), horizontally opposed`;
  if (e.kind === 'inline') return `Inline-${e.cyl}, longitudinal`;
  if (e.kind === 'w') return `W${e.cyl}: two VR8 banks at ${e.vAngle}°`;
  if (e.kind === 'v') return `V${e.cyl}, ${e.vAngle}° bank angle`;
  return e.kind;
}

function blockStory(e) {
  if (e.kind === 'flat' && e.cyl === 12) return 'Twelve cylinders lying flat in two banks of six. Strictly it is a 180° V12, not a boxer: opposite pistons share a crankpin and move the same way. Lying flat it is very low, so the engine sits on top of the gearbox and the rear deck stays low.';
  if (e.kind === 'flat') return `A horizontally opposed ${e.cyl === 4 ? 'four' : 'six'}: two banks of ${e.cyl / 2} cylinders lying flat on either side of the crankshaft, pistons punching towards each other like boxers. It is short and very low, ${e.cooling === 'air' ? 'and air-cooled: each cylinder is a separate finned barrel.' : 'which drops the centre of gravity.'}`;
  if (e.kind === 'inline' && e.cyl === 6) return '6 cylinders in one straight row along the car. An inline-6 is naturally balanced (no balance shafts needed), which is why it is famously smooth.';
  if (e.kind === 'inline') return `${e.cyl} cylinders in one straight row along the car: compact, light and simple. An inline-4's pistons pair up so the main forces cancel, but a small vibration at twice crank speed remains, which is why big fours often carry balance shafts.`;
  if (e.kind === 'w') return 'Sixteen cylinders in the space of a V8: two narrow-angle VR8 blocks set at 90° to each other on one crankshaft, each with its cylinders staggered in two zig-zag rows.';
  return `${e.cyl} cylinders in two banks of ${e.cyl / 2} at ${e.vAngle}°.${e.cyl === 12 ? ' A V12 is perfectly balanced, so it runs very smoothly.' : ''}`;
}

function crankStory(e) {
  if (e.kind === 'v' && e.cyl === 8) {
    return e.crank === 'flat'
      ? 'Flat-plane crank: all throws lie in one plane (180°), like two four-cylinder engines on one shaft. It is lighter and lets the engine rev higher, and gives the high-pitched wail of a Ferrari or McLaren.'
      : 'Cross-plane crank: throws at 90° to each other, seen end-on they form a cross. Heavy counterweights balance it perfectly, and the uneven firing between banks gives the classic V8 burble.';
  }
  if (e.kind === 'flat' && e.cyl === 12) return 'Six crankpins, each shared by two opposite connecting rods, like a V12 opened out to 180°. Seven main bearings support it.';
  if (e.kind === 'flat') return `Each pair of opposed pistons has its own crank throw 180° apart, so their forces cancel. ${e.cyl === 4 ? 'Five' : 'Seven or eight'} main bearings support it.`;
  if (e.kind === 'w') return 'One crankshaft for sixteen cylinders: each of its eight throws carries two connecting rods, one from each VR8 bank.';
  return `Each pair of opposite cylinders in a V shares one crank throw. ${e.cyl === 10 ? 'Five throws 72° apart give even firing.' : e.cyl === 12 ? 'Six throws, the same as an inline-6, make a V12 perfectly balanced.' : ''}`;
}

function crankThrows(e) {
  if (e.kind === 'flat' && e.cyl === 12) return '6 (2 rods per pin)';
  if (e.kind === 'flat' || e.kind === 'inline') return `${e.cyl}`;
  return `${e.cyl / 2} (2 rods per throw)`;
}

function gearboxStory(spec) {
  const gb = spec.gearbox;
  if (gb.pos === 'transaxle' && (spec.layout === 'front' || spec.layout === 'front-mid')) return 'It sits at the rear axle, joined to the engine by a torque tube or propshaft, which moves weight backwards for a near 50:50 balance.';
  if (gb.pos === 'transaxle') return 'Bolted straight to the back of the engine, with the differential built in at the rear axle line.';
  if (gb.pos === 'ahead' && spec.layout === 'rear') return 'It sits ahead of the rear axle with the engine behind it, the classic 911 arrangement.';
  if (gb.pos === 'ahead') return `It sits ahead of the engine in the centre tunnel; a shaft runs back through the engine's sump to the rear differential${spec.drive === 'AWD' ? ', another forward to the front axle' : ''}.`;
  if (gb.pos === 'transverse') return 'Mounted across the car behind the engine, which keeps the car short and puts its mass between the rear wheels.';
  return 'Bolted to the back of the engine; a propeller shaft takes the drive to the rear differential.';
}
