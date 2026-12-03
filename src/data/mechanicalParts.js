/**
 * Educational text for the mechanical parts (owner: mechanical thread).
 * Merged into PARTS in src/data/parts.js. Same shape:
 * { name, system, description, specs: [[label, value], ...] }
 *
 * Reference vehicle: ~300 hp front-engine, rear-wheel-drive 2+2 coupe with a
 * turbocharged 2.0 L inline-4 and a 6-speed manual gearbox.
 */
const ENGINE = 'Engine';
const AIR = 'Air & cooling';
const DRIVE = 'Drivetrain';
const EXHAUST = 'Exhaust';
const FUEL = 'Fuel & electrical';
const CHASSIS = 'Chassis';
const STEER = 'Steering';
const SUSP = 'Suspension';
const BRAKES = 'Brakes';

export const MECHANICAL_PARTS = {
  // ---------------- engine ----------------
  'engine-block': {
    name: 'Engine block',
    system: ENGINE,
    description:
      'The main casting of the engine. It holds the four cylinder bores the pistons slide in, the main bearings the crankshaft turns in, and passages for coolant and oil. Mounted lengthways (longitudinally) to drive the rear wheels.',
    specs: [['Layout', 'Inline-4, longitudinal'], ['Displacement', '1,998 cc'], ['Bore × stroke', '86 × 86 mm (square)'], ['Material', 'Cast iron / aluminium'], ['Output', '≈ 300 hp, 400 Nm']],
  },
  'cylinder-head': {
    name: 'Cylinder head',
    system: ENGINE,
    description:
      'Bolted on top of the block, it closes the cylinders and forms the combustion chambers. Intake ports on one side bring air in, exhaust ports on the other let burnt gas out (a "cross-flow" head). The head gasket seals the joint.',
    specs: [['Valves', '16 (4 per cylinder)'], ['Valvetrain', 'DOHC, bucket tappets'], ['Compression ratio', '9.5 : 1'], ['Material', 'Cast aluminium']],
  },
  camshafts: {
    name: 'Camshafts',
    system: ENGINE,
    description:
      'Two shafts with egg-shaped lobes. As they turn, each lobe pushes a valve open and its spring closes it. They turn at exactly half crankshaft speed, because each cylinder breathes once every two revolutions in a four-stroke engine.',
    specs: [['Arrangement', 'Double overhead cam (DOHC)'], ['Speed', '½ × crankshaft'], ['Drive', 'Timing chain'], ['Variable timing', 'Intake + exhaust']],
  },
  'cam-cover': {
    name: 'Cam cover (valve cover)',
    system: ENGINE,
    description: 'A light cover sealing the top of the head so oil splashed onto the cams stays inside. The oil filler cap sits on it.',
    specs: [['Material', 'Magnesium / plastic'], ['Function', 'Oil seal, crankcase ventilation']],
  },
  'ignition-coils': {
    name: 'Ignition coils & spark plugs',
    system: ENGINE,
    description:
      'Each cylinder has its own coil sitting directly on its spark plug. The coil steps 12 V up to tens of thousands of volts so a spark jumps across the plug gap and lights the compressed fuel-air mixture.',
    specs: [['Type', 'Coil-on-plug'], ['Firing order', '1-3-4-2'], ['Spark voltage', '≈ 30–40 kV']],
  },
  pistons: {
    name: 'Pistons & connecting rods',
    system: ENGINE,
    description:
      'The burning mixture pushes each piston down; the connecting rod turns that straight-line push into rotation of the crankshaft (a slider-crank). Turn the engine on and explode the view to watch the four strokes: intake, compression, power, exhaust.',
    specs: [['Pistons', 'Forged aluminium, 3 rings'], ['Rods', 'Forged steel, 130 mm'], ['Mean piston speed', '≈ 18 m/s at 6,500 rpm']],
  },
  crankshaft: {
    name: 'Crankshaft',
    system: ENGINE,
    description:
      'Turns the up-and-down motion of the pistons into rotation. Its throws are offset 180° so cylinders 1 & 4 move together and 2 & 3 move opposite them. Counterweights balance the throws to reduce vibration.',
    specs: [['Main bearings', '5'], ['Throws', '4, at 180°'], ['Material', 'Forged steel'], ['Idle / redline', '850 / 6,500 rpm']],
  },
  'oil-pan': {
    name: 'Oil pan (sump)',
    system: ENGINE,
    description: 'Holds the engine oil under the crankshaft. A pump draws oil from here and feeds it under pressure to the bearings, cams and turbo; it then drains back down. Fins help it shed heat.',
    specs: [['Capacity', '≈ 5.5 L'], ['System', 'Wet sump'], ['Material', 'Cast aluminium']],
  },
  'timing-chain': {
    name: 'Timing chain',
    system: ENGINE,
    description:
      'Links the crankshaft to the camshafts so the valves open at exactly the right moment for each piston position. The sprockets on the cams are twice the size of the one on the crank, giving the 2 : 1 reduction.',
    specs: [['Ratio', '2 : 1'], ['Tensioner', 'Hydraulic'], ['Service life', 'Lifetime of the engine']],
  },
  'timing-cover': {
    name: 'Timing cover',
    system: ENGINE,
    description: 'Encloses the timing chain at the front of the engine and keeps it bathed in oil. The water pump is mounted on it.',
    specs: [['Material', 'Cast aluminium']],
  },
  'accessory-drive': {
    name: 'Accessory belt drive',
    system: ENGINE,
    description:
      'A ribbed (serpentine) belt from the crankshaft pulley drives the water pump, alternator and A/C compressor. Smaller pulleys spin faster: the alternator turns about 2.5× crank speed. A spring tensioner keeps the belt tight.',
    specs: [['Belt', '6-rib poly-V'], ['Driven', 'Water pump, alternator, A/C'], ['Alternator ratio', '≈ 2.5 : 1']],
  },
  alternator: {
    name: 'Alternator & A/C compressor',
    system: FUEL,
    description: 'The alternator is a belt-driven generator that recharges the battery and powers the electrics while the engine runs. The A/C compressor (lower right) pumps refrigerant for the air conditioning.',
    specs: [['Alternator output', '14 V, 180 A'], ['A/C refrigerant', 'R1234yf']],
  },
  'intake-manifold': {
    name: 'Intake manifold & throttle',
    system: ENGINE,
    description:
      'The throttle body meters how much air enters (that is what the accelerator controls). The plenum spreads it to four equal-length runners, one per cylinder. Injectors on the fuel rail spray fuel directly into each cylinder.',
    specs: [['Injection', 'Direct, ≈ 200 bar'], ['Runners', '4, equal length'], ['Throttle', 'Electronic, 60 mm']],
  },
  'exhaust-manifold': {
    name: 'Exhaust manifold',
    system: EXHAUST,
    description: 'Collects the hot exhaust gas from the four exhaust ports and feeds it into the turbocharger. A heat shield protects nearby parts from the ≈ 900 °C gas.',
    specs: [['Material', 'Cast stainless steel'], ['Gas temperature', 'up to ≈ 950 °C']],
  },
  turbocharger: {
    name: 'Turbocharger',
    system: AIR,
    description:
      'Exhaust gas spins a turbine wheel (rear, cast-iron housing). It shares a shaft with a compressor wheel (front, aluminium housing) that squeezes fresh air into the engine, so more fuel can burn and power rises without a bigger engine. The wastegate limits boost.',
    specs: [['Max boost', '≈ 1.4 bar'], ['Shaft speed', 'up to ≈ 200,000 rpm'], ['Type', 'Twin-scroll, wastegated']],
  },
  'engine-mounts': {
    name: 'Engine mounts',
    system: ENGINE,
    description: 'Rubber-and-metal mounts holding the engine on the front subframe. The rubber absorbs vibration so it is not felt in the cabin, while still resisting engine torque.',
    specs: [['Type', 'Hydraulic rubber mounts'], ['Count', '2 + gearbox mount']],
  },

  // ---------------- air & cooling ----------------
  radiator: {
    name: 'Radiator & coolant hoses',
    system: AIR,
    description:
      'Hot coolant from the engine flows through thin tubes with fins; air passing through the grille carries the heat away. The upper hose brings hot coolant from the thermostat; the lower hose returns it cooled to the water pump.',
    specs: [['Coolant', 'Water + glycol, ≈ 8 L'], ['Opening temperature', 'Thermostat ≈ 90 °C'], ['Core', 'Aluminium, brazed']],
  },
  'cooling-fan': {
    name: 'Cooling fan',
    system: AIR,
    description: 'An electric fan behind the radiator pulls air through it when the car is slow or stopped and there is no ram air from driving. The shroud makes sure it pulls through the whole core.',
    specs: [['Drive', 'Electric, PWM controlled'], ['Power', '≈ 600 W']],
  },
  intercooler: {
    name: 'Intercooler',
    system: AIR,
    description:
      'Compressing air heats it up. The intercooler is an air-to-air radiator that cools the boosted air back down before it enters the engine; cooler air is denser, so it holds more oxygen and the engine makes more power with less risk of knock.',
    specs: [['Type', 'Air-to-air, front mounted'], ['Charge-air cooling', '≈ 120 °C → 45 °C']],
  },
  'charge-pipes': {
    name: 'Charge-air pipes',
    system: AIR,
    description: 'Aluminium pipes carrying compressed air from the turbo down to the intercooler and back up to the throttle body.',
    specs: [['Diameter', '60 mm'], ['Pressure', 'up to ≈ 1.4 bar boost']],
  },
  'air-filter': {
    name: 'Air filter box',
    system: AIR,
    description: 'Fresh air enters here and passes through a paper filter that stops dust from wearing the engine, then flows to the turbo compressor inlet.',
    specs: [['Filter', 'Pleated paper'], ['Service', 'Every ≈ 30,000 km']],
  },

  // ---------------- drivetrain ----------------
  flywheel: {
    name: 'Flywheel',
    system: DRIVE,
    description:
      'A heavy disc bolted to the end of the crankshaft. Its inertia smooths out the individual power pulses, and its face is the surface the clutch grips. The toothed ring around it is what the starter motor turns.',
    specs: [['Type', 'Dual-mass'], ['Ring gear', '132 teeth']],
  },
  'clutch-disc': {
    name: 'Clutch disc',
    system: DRIVE,
    description:
      'A disc with friction lining on both faces, splined to the gearbox input shaft. When it is clamped between flywheel and pressure plate the engine drives the gearbox; pressing the pedal releases it so you can change gear. Springs in the hub soak up shocks.',
    specs: [['Diameter', '240 mm'], ['Lining', 'Organic, both faces'], ['Damper springs', '6']],
  },
  'pressure-plate': {
    name: 'Pressure plate',
    system: DRIVE,
    description: 'Bolted to the flywheel, its diaphragm spring clamps the clutch disc. Pressing the clutch pedal pushes the spring fingers in the middle, which pulls the plate back and frees the disc.',
    specs: [['Spring', 'Diaphragm'], ['Clamp load', '≈ 7 kN']],
  },
  gearbox: {
    name: 'Gearbox (transmission)',
    system: DRIVE,
    description:
      'Engines only make useful power over a band of speeds, so the gearbox offers six ratios: low gears multiply torque to pull away, high gears let the engine turn slowly at motorway speed. The bellhousing at the front encloses the clutch.',
    specs: [['Type', '6-speed manual'], ['1st / 6th', '4.11 : 1 / 0.85 : 1'], ['Synchromesh', 'All forward gears']],
  },
  driveshaft: {
    name: 'Propeller shaft',
    system: DRIVE,
    description:
      'A long steel tube carrying the drive from the gearbox back to the rear axle. Universal joints at each end let it work at an angle as the suspension moves; a centre bearing stops it whipping at speed. It spins 3.46× faster than the wheels.',
    specs: [['Construction', 'Two-piece steel tube'], ['Joints', '2 universal joints'], ['Speed', 'Wheel speed × 3.46']],
  },
  differential: {
    name: 'Differential',
    system: DRIVE,
    description:
      'Turns the drive 90° towards the wheels and reduces speed by the final-drive ratio. Its gears let the outer wheel turn faster than the inner one in a corner. A limited-slip unit stops all the power going to a wheel that loses grip.',
    specs: [['Final drive', '3.46 : 1'], ['Type', 'Limited-slip (clutch pack)'], ['Housing', 'Cast iron, finned cover']],
  },
  'half-shaft': {
    name: 'Half shafts (drive shafts)',
    system: DRIVE,
    description: 'Carry torque from the differential to each rear wheel. Constant-velocity (CV) joints at both ends, protected by rubber boots, let them flex with the suspension without the speed fluctuating.',
    specs: [['Joints', 'CV, tripod inner / ball outer'], ['Material', 'Hardened steel']],
  },

  // ---------------- exhaust ----------------
  'catalytic-converter': {
    name: 'Downpipe & catalytic converter',
    system: EXHAUST,
    description:
      'Inside the can a ceramic honeycomb coated with platinum, palladium and rhodium converts harmful carbon monoxide, unburnt fuel and nitrogen oxides into CO₂, water and nitrogen. The oxygen sensor tells the engine computer how well it is burning.',
    specs: [['Type', 'Three-way catalyst'], ['Light-off', '≈ 250 °C'], ['Sensor', 'Wideband lambda']],
  },
  'exhaust-pipes': {
    name: 'Exhaust pipes & resonator',
    system: EXHAUST,
    description: 'Carry the gas under the floor to the rear. The resonator is tuned to cancel specific drone frequencies at cruising speed. Rubber hangers isolate the pipes from the body.',
    specs: [['Diameter', '63.5 mm'], ['Material', 'Stainless steel']],
  },
  muffler: {
    name: 'Rear muffler',
    system: EXHAUST,
    description: 'A transverse silencer whose internal chambers and perforated tubes reduce exhaust noise before the gas exits the twin tailpipes.',
    specs: [['Type', 'Transverse, chambered'], ['Outlets', '2 × 90 mm tips']],
  },

  // ---------------- fuel & electrical ----------------
  'fuel-tank': {
    name: 'Fuel tank',
    system: FUEL,
    description:
      'Sits under the rear seat, inside the wheelbase, where it is best protected in a crash and its changing weight affects handling least. The saddle shape straddles the propshaft. An in-tank pump sends fuel forward to the engine.',
    specs: [['Capacity', '60 L'], ['Material', 'Multi-layer HDPE'], ['Pump', 'Electric, in-tank']],
  },
  battery: {
    name: '12 V battery',
    system: FUEL,
    description: 'Mounted in the trunk rather than the engine bay to move weight rearwards for a better front/rear balance, and to keep it away from engine heat. Powers the starter and the electrics when the engine is off.',
    specs: [['Type', 'AGM, 12 V'], ['Capacity', '80 Ah'], ['Location', 'Trunk, left side']],
  },

  // ---------------- chassis ----------------
  'crash-rails': {
    name: 'Crash rails',
    system: CHASSIS,
    description: 'Longitudinal box-section members at the front and rear of the body structure. In a collision they fold in a controlled way, absorbing energy before it reaches the passenger cell.',
    specs: [['Material', 'High-strength steel'], ['Design', 'Progressive fold zones']],
  },
  'bumper-beam': {
    name: 'Bumper beam & crash cans',
    system: CHASSIS,
    description: 'An aluminium beam behind each bumper, bolted on through crash cans. In low-speed knocks the cans crush and can be replaced cheaply, protecting the rails behind them.',
    specs: [['Material', 'Extruded aluminium'], ['Low-speed absorption', 'up to ≈ 15 km/h']],
  },
  'front-subframe': {
    name: 'Front subframe',
    system: CHASSIS,
    description: 'A separate frame bolted under the front of the body. It carries the engine mounts, the lower control arms and the steering rack, so suspension loads are spread into the body and noise is isolated.',
    specs: [['Material', 'Welded steel'], ['Carries', 'Engine, lower arms, steering rack']],
  },
  'rear-subframe': {
    name: 'Rear subframe',
    system: CHASSIS,
    description: 'Holds the differential and all rear suspension links. Mounted to the body through rubber bushes so road and gear noise are filtered out.',
    specs: [['Material', 'Welded steel'], ['Mounts', '4 rubber bushes']],
  },
  'anti-roll-bar': {
    name: 'Anti-roll bars',
    system: SUSP,
    description:
      'A torsion bar linking the left and right suspension. When the car leans in a corner one side compresses and the other extends, twisting the bar, which resists the lean. Stiffer front or rear bars tune understeer vs oversteer.',
    specs: [['Front', '26 mm tube'], ['Rear', '20 mm tube'], ['Links', 'Ball-jointed drop links']],
  },

  // ---------------- steering ----------------
  'steering-rack': {
    name: 'Steering rack & tie rods',
    system: STEER,
    description:
      'Rack-and-pinion steering: the pinion on the steering shaft meshes with a toothed bar (the rack) that slides left and right, pushing the tie rods that turn the wheels. An electric motor provides power assistance.',
    specs: [['Type', 'Rack & pinion, electric assist'], ['Ratio', '14 : 1'], ['Lock to lock', '2.4 turns']],
  },
  'steering-shaft': {
    name: 'Steering shaft',
    system: STEER,
    description: 'Connects the steering wheel to the rack pinion. Universal joints let it bend around the engine, and it collapses in a frontal crash to protect the driver.',
    specs: [['Joints', '2 universal joints'], ['Crash', 'Collapsible']],
  },

  // ---------------- suspension ----------------
  'lower-control-arm': {
    name: 'Lower control arm (wishbone)',
    system: SUSP,
    description: 'An A-shaped link from the subframe to the bottom of the wheel upright. Rubber bushes at the inner end let it pivot up and down; a ball joint at the outer end lets the wheel steer. It carries the coilover spring load.',
    specs: [['Material', 'Forged steel'], ['Inner pivots', '2 rubber bushes'], ['Outer', 'Ball joint']],
  },
  'upper-control-arm': {
    name: 'Upper control arm (wishbone)',
    system: SUSP,
    description:
      'The shorter upper link of the double-wishbone suspension. Because it is shorter than the lower arm, the wheel tilts in at the top (negative camber) as the body leans, keeping the tyre flat on the road in corners.',
    specs: [['Material', 'Forged aluminium'], ['Geometry', 'Short-long arm (SLA)']],
  },
  'toe-link': {
    name: 'Toe link',
    system: SUSP,
    description: 'A rear multi-link rod that controls which way the rear wheel points (toe). Its geometry makes the outer rear wheel steer slightly inwards under cornering load, which keeps the car stable.',
    specs: [['Adjustment', 'Eccentric bolt'], ['Effect', 'Passive rear steer']],
  },
  coilover: {
    name: 'Coilover (spring + damper)',
    system: SUSP,
    description:
      'The coil spring carries the weight of the car and lets the wheel move over bumps. The damper (shock absorber) inside it forces oil through small valves, turning motion into heat so the car does not keep bouncing.',
    specs: [['Spring rate', 'F 45 N/mm · R 55 N/mm'], ['Damper', 'Monotube, adaptive'], ['Travel', '≈ 110 mm']],
  },
  knuckle: {
    name: 'Knuckle (upright)',
    system: SUSP,
    description: 'The part the wheel bearing sits in. The wishbones attach at top and bottom, the tie rod or toe link pulls on its arm, and the brake caliper bolts to it. At the front it pivots for steering.',
    specs: [['Material', 'Forged aluminium'], ['Bearing', 'Sealed hub unit']],
  },
  'wheel-hub': {
    name: 'Wheel hub & studs',
    system: SUSP,
    description: 'Spins on the wheel bearing inside the knuckle. The brake disc and the wheel bolt onto its flange; at the rear, the half shaft drives it through splines.',
    specs: [['Stud pattern', '5 × 112 mm'], ['Bearing', 'Double-row angular contact']],
  },

  // ---------------- brakes ----------------
  'brake-disc': {
    name: 'Brake disc (rotor)',
    system: BRAKES,
    description:
      'Spins with the wheel. When the pads squeeze it, friction turns the car\'s motion into heat. Internal vanes pump air through it (ventilated disc) and drilled holes help shed heat and gas so the brakes do not fade.',
    specs: [['Front', '345 × 30 mm, vented'], ['Rear', '330 × 26 mm, vented'], ['Material', 'Cast iron']],
  },
  'brake-caliper': {
    name: 'Brake caliper',
    system: BRAKES,
    description:
      'A hydraulic clamp straddling the disc. Pressing the pedal pushes fluid into it; pistons inside push the pads onto both faces of the disc. Fixed multi-piston calipers clamp evenly and are stiff.',
    specs: [['Front', '4-piston fixed'], ['Rear', '2-piston fixed'], ['Fluid', 'DOT 4']],
  },
  'brake-pads': {
    name: 'Brake pads',
    system: BRAKES,
    description: 'Friction blocks bonded to steel backing plates. They are the wear part of the brakes: they get thinner as they turn the car\'s energy into heat.',
    specs: [['Compound', 'Low-metallic'], ['New thickness', '≈ 12 mm']],
  },
  'brake-booster': {
    name: 'Brake booster & master cylinder',
    system: BRAKES,
    description:
      'The brake pedal pushes into the booster, which uses vacuum to multiply the driver\'s force. The master cylinder converts that push into hydraulic pressure that travels down the brake lines to every caliper.',
    specs: [['Boost ratio', '≈ 7 : 1'], ['Circuits', '2 (diagonal split)'], ['Line pressure', 'up to ≈ 150 bar']],
  },

  // ---------------- per-car hardware (src/data/powertrains.js) ----------------
  supercharger: {
    name: 'Supercharger',
    system: AIR,
    description:
      'A belt-driven air pump sitting in the V of the engine. Two meshing screw-shaped rotors squeeze air into the cylinders, so boost arrives instantly with no turbo lag, at the cost of some crankshaft power to drive it.',
    specs: [['Type', 'Roots / twin-screw'], ['Drive', 'Belt from the crankshaft']],
  },
  'rotor-housings': {
    name: 'Rotor housings',
    system: ENGINE,
    description:
      'A Wankel engine has no cylinders: each rotor turns inside an oval-ish (epitrochoid) housing. The three chambers between the rotor and the housing grow and shrink as it turns, doing intake, compression, power and exhaust all at once around the housing.',
    specs: [['Rotors', '2'], ['Material', 'Aluminium, chrome-plated running surface']],
  },
  rotors: {
    name: 'Rotors',
    system: ENGINE,
    description:
      'Triangular rotors with spring-loaded apex seals at each tip. Each rotor turns at one third of the eccentric shaft speed while orbiting around it, and every face fires once per rotor revolution: three power strokes per rotor turn.',
    specs: [['Seals', 'Apex, side and corner seals'], ['Speed', '⅓ × eccentric shaft']],
  },
  'eccentric-shaft': {
    name: 'Eccentric shaft',
    system: ENGINE,
    description: 'The Wankel\'s crankshaft: a straight shaft with an offset lobe for each rotor. The rotors push on the lobes and turn the shaft, which drives the clutch and gearbox.',
    specs: [['Lobes', '2, 180° apart'], ['Function', 'Output shaft']],
  },
  'electric-motor': {
    name: 'Electric motor',
    system: DRIVE,
    description:
      'A permanent-magnet synchronous motor. The inverter feeds its stator coils with three-phase AC whose frequency sets the speed; magnets in the rotor follow the rotating field. It drives the wheels and, when braking, works as a generator to recharge the battery.',
    specs: [['Type', 'Permanent-magnet synchronous'], ['Cooling', 'Liquid']],
  },
  'hv-battery': {
    name: 'High-voltage battery',
    system: FUEL,
    description: 'Hundreds or thousands of lithium-ion cells in series and parallel, with liquid cooling and a battery management system. It stores the energy for the electric motors and takes it back under braking.',
    specs: [['Chemistry', 'Lithium-ion'], ['Cooling', 'Liquid']],
  },
  inverter: {
    name: 'Inverter',
    system: FUEL,
    description: 'Power electronics that turn the battery\'s direct current into the three-phase alternating current the motors need, switching thousands of times a second. It sets motor torque and runs regenerative braking.',
    specs: [['Switches', 'Silicon-carbide or IGBT transistors'], ['Cooling', 'Liquid']],
  },
  'front-differential': {
    name: 'Front differential & coupling',
    system: DRIVE,
    description:
      'On an all-wheel-drive car with a propshaft to the front, this unit splits drive between the front wheels. A clutch pack in front of it decides how much torque goes to the front axle at any moment.',
    specs: [['Coupling', 'Multi-plate clutch'], ['Function', 'Front torque split']],
  },
  'dual-clutch': {
    name: 'Dual-clutch pack',
    system: DRIVE,
    description:
      'Two clutches in one drum: one drives the odd gears, the other the even gears. The next gear is already engaged on the idle shaft, so a shift is just one clutch opening while the other closes, in a few hundredths of a second.',
    specs: [['Clutches', '2 × wet multi-plate'], ['Shift time', '< 100 ms']],
  },
  'torque-converter': {
    name: 'Torque converter',
    system: DRIVE,
    description:
      'A fluid coupling between engine and automatic gearbox: an impeller on the engine side throws oil at a turbine on the gearbox side. It multiplies torque when pulling away and a lock-up clutch makes it a solid link once moving.',
    specs: [['Lock-up', 'Clutch, from 1st gear'], ['Fluid', 'ATF']],
  },
  pushrod: {
    name: 'Pushrod & rocker',
    system: SUSP,
    description:
      'Race-car suspension: when the wheel rises, a diagonal pushrod turns a rocker mounted on the chassis, which compresses a spring and damper lying inside the body. Taking them out of the wheel area cuts unsprung mass and frees the airflow.',
    specs: [['Spring/damper', 'Inboard'], ['Rocker', 'Machined aluminium']],
  },
  'trailing-arm': {
    name: 'Semi-trailing arm & torsion bar',
    system: SUSP,
    description:
      'A triangular arm that pivots on an axis angled across the car, ahead of the wheel. The springing comes from a steel torsion bar running across the car that twists as the arm moves.',
    specs: [['Spring', 'Transverse torsion bar'], ['Arm', 'Cast / pressed steel']],
  },
};
