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
    set('electric-motor', {
      name: `${car} electric motors`,
      description: `${car} has no engine: four permanent-magnet motors, one per wheel, each with its own single-speed reduction gear. Because each wheel gets its own motor, the car can speed up one wheel and slow another in a corner (torque vectoring) far faster than any mechanical differential.`,
      specs: [['Motors', '4 (2 front, 2 rear)'], ['Power', e.power], ['Torque', e.torque], ['Max speed', `≈ ${e.redline.toLocaleString('en-GB')} rpm`], ['Gearbox', 'Single-speed per motor']],
    });
    set('hv-battery', {
      name: `${spec.hybrid.battery} kWh battery pack`,
      description: `An H-shaped pack built into the carbon-fibre monocoque: a spine down the middle of the car and cross-packs behind the seats and under the footwell. It is part of the structure, which keeps the centre of gravity very low.`,
      specs: [['Capacity', `${spec.hybrid.battery} kWh`], ['Cells', '6,960 cylindrical cells'], ['Voltage', '≈ 730 V'], ['Cooling', 'Liquid']],
    });
    set('gearbox', { name: 'Reduction gearboxes', description: 'Electric motors spin fast and make full torque from standstill, so each needs only one fixed reduction gear instead of a multi-speed gearbox.', specs: [['Gears', '1 per motor'], ['Type', gb.name]] });
  } else if (e.kind === 'rotary') {
    set('rotor-housings', {
      name: `${e.code}: rotor housings`,
      description: `${car} uses a Wankel rotary instead of pistons: two rotors turn in figure-of-eight shaped housings, stacked between cast-iron end and centre plates. It is mounted ${layoutText}. Tiny for its power, it revs smoothly because nothing goes up and down.`,
      specs: [['Rotors', '2 × 654 cc'], ['Displacement', disp], ['Power', e.power], ['Torque', e.torque], ['Redline', `${e.redline.toLocaleString('en-GB')} rpm`], ['Induction', indText]],
    });
  } else {
    set('engine-block', {
      name: `${e.code}: engine block`,
      description: `${blockStory(e)} It sits ${layoutText}${spec.reversed ? ', turned round so its flywheel faces the front of the car' : ''}.`,
      specs: [['Layout', cylName], ['Displacement', disp], ['Bore × stroke', boreStroke], ['Power', e.power], ['Torque', e.torque], ['Redline', `${e.redline.toLocaleString('en-GB')} rpm`], ['Lubrication', e.sump === 'dry' ? 'Dry sump' : 'Wet sump']].filter((r) => r[1]),
    });
    const valves = e.valvetrain === 'ohv' ? 2 : 4;
    set('cylinder-head', {
      name: e.kind === 'flat' || e.kind === 'v' || e.kind === 'w' ? 'Cylinder heads' : 'Cylinder head',
      description:
        e.valvetrain === 'ohv'
          ? 'Pushrod heads: there are no camshafts up here. One camshaft deep in the V of the block works every valve through long pushrods and rocker arms, which keeps the engine short and low so it fits under a low bonnet.'
          : `${e.kind === 'inline' ? 'One head' : `${e.kind === 'w' ? 'Two' : 'Two'} heads, one per bank,`} with ${e.valvetrain === 'sohc' ? 'a single overhead camshaft each' : 'two overhead camshafts each'}. ${e.cooling === 'air' ? 'Deep cooling fins replace the water jacket: the engine is air-cooled.' : 'Intake ports on one side, exhaust ports on the other (cross-flow).'}`,
      specs: [['Valves', `${e.cyl * valves} (${valves} per cylinder)`], ['Valvetrain', { ohv: 'Pushrod (OHV)', sohc: 'Single overhead cam (SOHC)', dohc: 'Double overhead cam (DOHC)' }[e.valvetrain]], ['Cooling', e.cooling === 'air' ? 'Air (finned)' : 'Water']],
    });
    if (e.valvetrain === 'ohv') {
      set('camshafts', { name: 'Camshaft (in block) & pushrods', description: 'A single camshaft in the middle of the V works all the valves of both banks through lifters, pushrods and rocker arms. It turns at half crank speed.', specs: [['Camshafts', '1, in the block'], ['Drive', 'Chain'], ['Valves', `${e.cyl * 2}`]] });
    } else {
      const n = e.valvetrain === 'sohc' ? (e.kind === 'inline' ? 1 : 2) : e.kind === 'inline' ? 2 : 4;
      set('camshafts', { specs: [['Camshafts', `${n} (${e.valvetrain.toUpperCase()})`], ['Speed', '½ × crankshaft'], ['Drive', 'Timing chain']] });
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
      set('turbocharger', { name: ind.count > 1 ? `Turbochargers (${ind.count})` : 'Turbocharger', specs: [['Count', `${ind.count}`], ['Layout', ind.note], ['Wastegate', 'Electronic']] });
    }
    if (ind.type === 'sc') set('supercharger', { specs: [['Type', ind.note], ['Drive', 'Belt from the crankshaft'], ['Intercooler', 'Liquid-to-air, under the rotors']] });
    if (e.cooling === 'air') {
      set('cooling-fan', { name: 'Engine cooling blower', description: 'The 930 has no radiator. A large fan on top of the engine, belt-driven from the crankshaft, blows air down over the finned cylinders and heads; an oil cooler in the front wing removes the rest of the heat.', specs: [['Cooling', 'Air + oil'], ['Drive', 'Belt, with the alternator in the fan hub']] });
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
    electric: 'The front wheels are driven only by two electric motors, one per wheel, so there is no propshaft to the front at all. Each motor can push its wheel harder or brake it (torque vectoring).',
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
      description: `${spec.awd === 'electric' ? `${awdText} ` : ''}A further motor ${spec.hybrid.motor} adds torque to the engine's output, fills the gaps while the turbos spool, starts the engine and recharges the battery under braking.`,
      specs: [['Motors', spec.awd === 'electric' ? '3' : '1'], ['Battery', `${spec.hybrid.battery} kWh`], ['Combined output', e.power]],
    });
    set('hv-battery', { name: `${spec.hybrid.battery} kWh hybrid battery`, specs: [['Capacity', `${spec.hybrid.battery} kWh`], ['Position', { floor: 'Under the cabin floor', tunnel: 'In the centre tunnel', 'behind-seats': 'Behind the seats' }[spec.hybrid.batteryPos]], ['Chemistry', 'Lithium-ion']] });
  }

  // ---- cooling ----
  if (spec.radiators !== 'none') {
    set('radiator', { specs: [['Position', { front: 'Nose', side: 'Side intakes ahead of the rear wheels', both: 'Nose + side intakes' }[spec.radiators]], ['Coolant', 'Water-glycol']] });
  }

  // ---- suspension + brakes ----
  const sname = { wishbone: 'Double wishbone', multilink: 'Multi-link', macpherson: 'MacPherson strut', pushrod: 'Pushrod double wishbone, inboard spring/damper', trailing: 'Semi-trailing arm, torsion bar' };
  const susp = [['Front', sname[spec.susp.front]], ['Rear', sname[spec.susp.rear]], ...(spec.susp.note ? [['Special', spec.susp.note]] : [])];
  for (const id of ['lower-control-arm', 'upper-control-arm', 'coilover', 'pushrod', 'trailing-arm', 'toe-link']) set(id, { specs: [...(base.get(id)?.specs ?? PARTS[id].specs).slice(0, 1), ...susp] });
  if (spec.susp.front === 'macpherson') set('coilover', { name: 'Struts & coil-overs', description: 'At the front, a MacPherson strut: the damper is also the upper locating link of the wheel, so there is no upper wishbone. It is compact and light, leaving room for the engine.' });
  const [ff, fp] = spec.brakes.front;
  const [rf, rp] = spec.brakes.rear;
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
  if (e.kind === 'flat') return `A horizontally opposed six: two banks of three cylinders lying flat on either side of the crankshaft, pistons punching towards each other like boxers. It is short and very low, ${e.cooling === 'air' ? 'and air-cooled: each cylinder is a separate finned barrel.' : 'which drops the centre of gravity.'}`;
  if (e.kind === 'inline') return `${e.cyl} cylinders in one straight row along the car. An inline-6 is naturally balanced (no balance shafts needed), which is why it is famously smooth.`;
  if (e.kind === 'w') return 'Sixteen cylinders in the space of a V8: two narrow-angle VR8 blocks set at 90° to each other on one crankshaft, each with its cylinders staggered in two zig-zag rows.';
  return `${e.cyl} cylinders in two banks of ${e.cyl / 2} at ${e.vAngle}°.${e.cyl === 12 ? ' A V12 is perfectly balanced, so it runs very smoothly.' : ''}`;
}

function crankStory(e) {
  if (e.kind === 'v' && e.cyl === 8) {
    return e.crank === 'flat'
      ? 'Flat-plane crank: all throws lie in one plane (180°), like two four-cylinder engines on one shaft. It is lighter and lets the engine rev higher, and gives the high-pitched wail of a Ferrari or McLaren.'
      : 'Cross-plane crank: throws at 90° to each other, seen end-on they form a cross. Heavy counterweights balance it perfectly, and the uneven firing between banks gives the classic V8 burble.';
  }
  if (e.kind === 'flat') return 'Each pair of opposed pistons has its own crank throw 180° apart, so their forces cancel. Seven main bearings support it.';
  if (e.kind === 'w') return 'One crankshaft for sixteen cylinders: each of its eight throws carries two connecting rods, one from each VR8 bank.';
  return `Each pair of opposite cylinders in a V shares one crank throw. ${e.cyl === 10 ? 'Five throws 72° apart give even firing.' : e.cyl === 12 ? 'Six throws, the same as an inline-6, make a V12 perfectly balanced.' : ''}`;
}

function crankThrows(e) {
  if (e.kind === 'flat' || e.kind === 'inline') return `${e.cyl}`;
  return `${e.cyl / 2} (2 rods per throw)`;
}

function gearboxStory(spec) {
  const gb = spec.gearbox;
  if (gb.pos === 'transaxle' && (spec.layout === 'front' || spec.layout === 'front-mid')) return 'It sits at the rear axle, joined to the engine by a torque tube or propshaft, which moves weight backwards for a near 50:50 balance.';
  if (gb.pos === 'transaxle') return 'Bolted straight to the back of the engine, with the differential built in at the rear axle line.';
  if (gb.pos === 'ahead' && spec.layout === 'rear') return 'It sits ahead of the rear axle with the engine behind it, the classic 911 arrangement.';
  if (gb.pos === 'ahead') return 'It sits ahead of the engine in the centre tunnel; a shaft runs back through the engine\'s sump to the rear differential, another forward to the front axle.';
  if (gb.pos === 'transverse') return 'Mounted across the car behind the engine, which keeps the car short and puts its mass between the rear wheels.';
  return 'Bolted to the back of the engine; a propeller shaft takes the drive to the rear differential.';
}
