/**
 * Real mechanical layout of every car in the lineup (owner: mechanical thread).
 *
 * The mechanical layer (src/car/mechanical.js) builds each car's own engine,
 * gearbox, driveline, hybrid/EV hardware, suspension and brakes from these
 * numbers, and the part inspector text for those parts is written from them
 * (src/car/mech/describe.js). Public spec-sheet values for the version of the car
 * named in src/data/cars/<id>.json, rounded.
 *
 * engine
 *   kind        'flat' | 'inline' | 'v' | 'w' | 'rotary' | 'electric'
 *   cyl         cylinders (rotors for a Wankel)
 *   vAngle      bank angle in degrees (v / w)
 *   bore, stroke   mm
 *   cc          displacement
 *   crank       'cross' | 'flat' (V8 crankshaft type)
 *   valvetrain  'dohc' | 'sohc' | 'ohv'
 *   induction   { type: 'na' | 'turbo' | 'sc', count, note }
 *   itb         individual throttle bodies (one per cylinder)
 *   sump        'dry' | 'wet'
 *   cooling     'water' | 'air'
 *   cover       cam-cover colour (what you see when you open the engine lid)
 * layout        'front' | 'front-mid' | 'mid' | 'rear'
 * reversed      engine turned round: flywheel faces the front of the car
 * gearbox       { type: 'manual' | 'dct' | 'auto' | 'amt' | 'lst' | 'single', gears,
 *                 pos: 'behind' | 'transaxle' | 'ahead' | 'transverse', name }
 *                 behind      bolted to the engine, propshaft to the rear axle
 *                 transaxle   gearbox and differential in one unit at the rear axle
 *                             (mid engine: right behind it; front engine: torque tube)
 *                 ahead       gearbox in front of the engine (911, Lamborghini V12)
 *                 transverse  mounted across the car behind the engine
 * drive         'RWD' | 'AWD';  awd: 'prop' (propshaft to a front diff) | 'electric'
 *                 (front axle driven by two motors) | 'motors' (one motor per wheel)
 * hybrid        { motor: where, battery: kWh, batteryPos: 'floor'|'tunnel'|'behind-seats' }
 * susp          { front, rear }: 'wishbone' | 'macpherson' | 'pushrod' | 'multilink' |
 *                 'trailing'; note = special hardware
 * brakes        { front: [disc mm, pistons], rear: [mm, pistons], ceramic }
 * radiators     'front' | 'side' | 'both' | 'none' (air-cooled)
 */

const W = 'water';

export const POWERTRAINS = {
  'porsche-911-gt3': {
    engine: { kind: 'flat', cyl: 6, bore: 102, stroke: 81.5, cc: 3996, valvetrain: 'dohc', induction: { type: 'na' }, itb: true, sump: 'dry', cooling: W, cover: '#1d1e21', code: '4.0 L flat-six (MA1.75 / 9A1)', power: '375 kW (510 PS) at 8,400 rpm', torque: '470 Nm at 6,100 rpm', redline: 9000 },
    layout: 'rear',
    reversed: true,
    gearbox: { type: 'dct', gears: 7, pos: 'ahead', name: '7-speed PDK dual-clutch' },
    drive: 'RWD',
    susp: { front: 'wishbone', rear: 'multilink', note: 'rear-axle steering' },
    brakes: { front: [408, 6], rear: [380, 4], ceramic: false },
    radiators: 'front',
  },
  'porsche-930-turbo': {
    engine: { kind: 'flat', cyl: 6, bore: 97, stroke: 74.4, cc: 3299, valvetrain: 'sohc', induction: { type: 'turbo', count: 1, note: 'single KKK turbo with intercooler' }, sump: 'dry', cooling: 'air', cover: '#2a2b2e', code: '3.3 L flat-six (930/66)', power: '221 kW (300 PS) at 5,500 rpm', torque: '412 Nm at 4,000 rpm', redline: 6800 },
    layout: 'rear',
    reversed: true,
    gearbox: { type: 'manual', gears: 4, pos: 'ahead', name: '4-speed manual (930)' },
    drive: 'RWD',
    susp: { front: 'macpherson', rear: 'trailing', note: 'torsion-bar springs' },
    brakes: { front: [304, 4], rear: [309, 4], ceramic: false },
    radiators: 'none',
  },
  'porsche-carrera-gt': {
    engine: { kind: 'v', cyl: 10, vAngle: 68, bore: 98, stroke: 76, cc: 5733, valvetrain: 'dohc', induction: { type: 'na' }, itb: true, sump: 'dry', cooling: W, cover: '#2b2d31', code: '5.7 L V10 (980/01)', power: '450 kW (612 PS) at 8,000 rpm', torque: '590 Nm at 5,750 rpm', redline: 8400 },
    layout: 'mid',
    gearbox: { type: 'manual', gears: 6, pos: 'transaxle', name: '6-speed manual, ceramic twin-plate clutch (PCCC)' },
    drive: 'RWD',
    susp: { front: 'pushrod', rear: 'pushrod', note: 'inboard dampers' },
    brakes: { front: [380, 6], rear: [380, 4], ceramic: true },
    radiators: 'front',
  },
  'ferrari-f40': {
    engine: { kind: 'v', cyl: 8, vAngle: 90, crank: 'flat', bore: 82, stroke: 69.5, cc: 2936, valvetrain: 'dohc', induction: { type: 'turbo', count: 2, note: 'twin IHI turbos' }, sump: 'dry', cooling: W, cover: '#b3121f', code: '2.9 L twin-turbo V8 (F120A)', power: '351 kW (478 PS) at 7,000 rpm', torque: '577 Nm at 4,000 rpm', redline: 7750 },
    layout: 'mid',
    gearbox: { type: 'manual', gears: 5, pos: 'transaxle', name: '5-speed manual' },
    drive: 'RWD',
    susp: { front: 'wishbone', rear: 'wishbone' },
    brakes: { front: [330, 4], rear: [330, 4], ceramic: false },
    radiators: 'front',
  },
  'ferrari-laferrari': {
    engine: { kind: 'v', cyl: 12, vAngle: 65, bore: 94, stroke: 75.2, cc: 6262, valvetrain: 'dohc', induction: { type: 'na' }, sump: 'dry', cooling: W, cover: '#b3121f', code: '6.3 L V12 (F140FE)', power: '588 kW (800 cv) at 9,000 rpm + 120 kW electric', torque: '700 Nm + 200 Nm electric', redline: 9250 },
    layout: 'mid',
    gearbox: { type: 'dct', gears: 7, pos: 'transaxle', name: '7-speed dual-clutch (Getrag)' },
    drive: 'RWD',
    hybrid: { motor: 'on the gearbox (HY-KERS)', battery: 2.3, batteryPos: 'floor' },
    susp: { front: 'wishbone', rear: 'multilink' },
    brakes: { front: [398, 6], rear: [380, 4], ceramic: true },
    radiators: 'both',
  },
  'ferrari-sf90': {
    engine: { kind: 'v', cyl: 8, vAngle: 90, crank: 'flat', bore: 88, stroke: 82, cc: 3990, valvetrain: 'dohc', induction: { type: 'turbo', count: 2, note: 'twin IHI turbos' }, sump: 'dry', cooling: W, cover: '#b3121f', code: '4.0 L twin-turbo V8 (F154FC)', power: '574 kW (780 cv) + 162 kW electric', torque: '800 Nm', redline: 8000 },
    layout: 'mid',
    gearbox: { type: 'dct', gears: 8, pos: 'transaxle', name: '8-speed dual-clutch, no reverse gear' },
    drive: 'AWD',
    awd: 'electric',
    hybrid: { motor: 'MGU-K between engine and gearbox', battery: 7.9, batteryPos: 'behind-seats' },
    susp: { front: 'wishbone', rear: 'multilink' },
    brakes: { front: [398, 6], rear: [360, 4], ceramic: true },
    radiators: 'front',
  },
  'ferrari-sf90-xx': {
    engine: { kind: 'v', cyl: 8, vAngle: 90, crank: 'flat', bore: 88, stroke: 82, cc: 3990, valvetrain: 'dohc', induction: { type: 'turbo', count: 2, note: 'twin IHI turbos' }, sump: 'dry', cooling: W, cover: '#b3121f', code: '4.0 L twin-turbo V8 (F154FC)', power: '586 kW (797 cv) + electric, 772 kW total', torque: '800 Nm', redline: 8000 },
    layout: 'mid',
    gearbox: { type: 'dct', gears: 8, pos: 'transaxle', name: '8-speed dual-clutch' },
    drive: 'AWD',
    awd: 'electric',
    hybrid: { motor: 'MGU-K between engine and gearbox', battery: 7.9, batteryPos: 'behind-seats' },
    susp: { front: 'wishbone', rear: 'multilink' },
    brakes: { front: [398, 6], rear: [360, 4], ceramic: true },
    radiators: 'front',
  },
  'lamborghini-centenario': {
    engine: { kind: 'v', cyl: 12, vAngle: 60, bore: 95, stroke: 76.4, cc: 6498, valvetrain: 'dohc', induction: { type: 'na' }, sump: 'dry', cooling: W, cover: '#1c1d20', code: '6.5 L V12 (L539)', power: '566 kW (770 CV) at 8,500 rpm', torque: '690 Nm at 5,500 rpm', redline: 8600 },
    layout: 'mid',
    reversed: true,
    gearbox: { type: 'amt', gears: 7, pos: 'ahead', name: '7-speed ISR automated single-clutch' },
    drive: 'AWD',
    awd: 'prop',
    susp: { front: 'pushrod', rear: 'pushrod', note: 'horizontal inboard dampers' },
    brakes: { front: [400, 6], rear: [380, 4], ceramic: true },
    radiators: 'side',
  },
  'lamborghini-revuelto': {
    engine: { kind: 'v', cyl: 12, vAngle: 60, bore: 95, stroke: 76.4, cc: 6498, valvetrain: 'dohc', induction: { type: 'na' }, sump: 'dry', cooling: W, cover: '#1c1d20', code: '6.5 L V12 (L545)', power: '607 kW (825 CV) at 9,250 rpm + 3 motors, 747 kW total', torque: '725 Nm at 6,750 rpm', redline: 9500 },
    layout: 'mid',
    gearbox: { type: 'dct', gears: 8, pos: 'transverse', name: '8-speed dual-clutch, transverse' },
    drive: 'AWD',
    awd: 'electric',
    hybrid: { motor: 'on top of the gearbox', battery: 3.8, batteryPos: 'tunnel' },
    susp: { front: 'wishbone', rear: 'wishbone' },
    brakes: { front: [410, 10], rear: [390, 4], ceramic: true },
    radiators: 'side',
  },
  'mclaren-720s-spider': {
    engine: { kind: 'v', cyl: 8, vAngle: 90, crank: 'flat', bore: 93, stroke: 73.5, cc: 3994, valvetrain: 'dohc', induction: { type: 'turbo', count: 2, note: 'twin twin-scroll turbos' }, sump: 'dry', cooling: W, cover: '#2b2d31', code: '4.0 L twin-turbo V8 (M840T)', power: '530 kW (720 PS) at 7,500 rpm', torque: '770 Nm at 5,500 rpm', redline: 8500 },
    layout: 'mid',
    gearbox: { type: 'dct', gears: 7, pos: 'transaxle', name: '7-speed dual-clutch (SSG)' },
    drive: 'RWD',
    susp: { front: 'wishbone', rear: 'wishbone', note: 'Proactive Chassis Control II: linked hydraulic dampers, no anti-roll bars' },
    brakes: { front: [390, 6], rear: [380, 4], ceramic: true },
    radiators: 'side',
  },
  'mclaren-p1': {
    engine: { kind: 'v', cyl: 8, vAngle: 90, crank: 'flat', bore: 93, stroke: 69.9, cc: 3799, valvetrain: 'dohc', induction: { type: 'turbo', count: 2, note: 'twin turbos' }, sump: 'dry', cooling: W, cover: '#2b2d31', code: '3.8 L twin-turbo V8 (M838TQ)', power: '542 kW (737 PS) + 132 kW electric', torque: '720 Nm + 260 Nm electric', redline: 8500 },
    layout: 'mid',
    gearbox: { type: 'dct', gears: 7, pos: 'transaxle', name: '7-speed dual-clutch' },
    drive: 'RWD',
    hybrid: { motor: 'bolted to the engine', battery: 4.7, batteryPos: 'behind-seats' },
    susp: { front: 'wishbone', rear: 'wishbone', note: 'RaceActive hydropneumatic suspension' },
    brakes: { front: [390, 6], rear: [380, 4], ceramic: true },
    radiators: 'side',
  },
  'mclaren-senna': {
    engine: { kind: 'v', cyl: 8, vAngle: 90, crank: 'flat', bore: 93, stroke: 73.5, cc: 3994, valvetrain: 'dohc', induction: { type: 'turbo', count: 2, note: 'twin twin-scroll turbos' }, sump: 'dry', cooling: W, cover: '#2b2d31', code: '4.0 L twin-turbo V8 (M840TR)', power: '588 kW (800 PS) at 7,250 rpm', torque: '800 Nm at 5,500 rpm', redline: 8250 },
    layout: 'mid',
    gearbox: { type: 'dct', gears: 7, pos: 'transaxle', name: '7-speed dual-clutch' },
    drive: 'RWD',
    susp: { front: 'wishbone', rear: 'wishbone', note: 'RaceActive Chassis Control II, hydraulic' },
    brakes: { front: [390, 6], rear: [380, 4], ceramic: true },
    radiators: 'side',
  },
  'ford-mustang-shelby-gt500': {
    engine: { kind: 'v', cyl: 8, vAngle: 90, crank: 'cross', bore: 94, stroke: 93, cc: 5163, valvetrain: 'dohc', induction: { type: 'sc', count: 1, note: '2.65 L Eaton roots supercharger in the V' }, sump: 'wet', cooling: W, cover: '#1d1e21', code: '5.2 L supercharged V8 ("Predator")', power: '566 kW (770 PS) at 7,300 rpm', torque: '847 Nm at 5,000 rpm', redline: 7500 },
    layout: 'front',
    gearbox: { type: 'dct', gears: 7, pos: 'behind', name: '7-speed Tremec dual-clutch' },
    drive: 'RWD',
    susp: { front: 'macpherson', rear: 'multilink', note: 'MagneRide dampers' },
    brakes: { front: [420, 6], rear: [370, 4], ceramic: false },
    radiators: 'front',
  },
  'dodge-viper-srt': {
    engine: { kind: 'v', cyl: 10, vAngle: 90, bore: 103, stroke: 100.6, cc: 8382, valvetrain: 'ohv', induction: { type: 'na' }, sump: 'wet', cooling: W, cover: '#b3121f', code: '8.4 L V10, aluminium, pushrod', power: '481 kW (654 PS) at 6,150 rpm', torque: '814 Nm at 5,000 rpm', redline: 6400 },
    layout: 'front-mid',
    gearbox: { type: 'manual', gears: 6, pos: 'behind', name: '6-speed Tremec TR6060 manual' },
    drive: 'RWD',
    susp: { front: 'wishbone', rear: 'wishbone' },
    brakes: { front: [355, 4], rear: [355, 4], ceramic: false },
    radiators: 'front',
  },
  'aston-martin-v8-vantage-s': {
    engine: { kind: 'v', cyl: 8, vAngle: 90, crank: 'cross', bore: 91, stroke: 91, cc: 4735, valvetrain: 'dohc', induction: { type: 'na' }, sump: 'dry', cooling: W, cover: '#2b2d31', code: '4.7 L V8 (AJ37)', power: '321 kW (436 PS) at 7,300 rpm', torque: '490 Nm at 5,000 rpm', redline: 7300 },
    layout: 'front-mid',
    gearbox: { type: 'amt', gears: 7, pos: 'transaxle', name: '7-speed Sportshift II automated manual (rear transaxle)' },
    drive: 'RWD',
    susp: { front: 'wishbone', rear: 'wishbone' },
    brakes: { front: [380, 6], rear: [330, 4], ceramic: false },
    radiators: 'front',
  },
  'aston-martin-v12-vantage': {
    engine: { kind: 'v', cyl: 12, vAngle: 60, bore: 89, stroke: 69.7, cc: 5204, valvetrain: 'dohc', induction: { type: 'turbo', count: 2, note: 'twin turbos' }, sump: 'wet', cooling: W, cover: '#2b2d31', code: '5.2 L twin-turbo V12 (AE31)', power: '515 kW (700 PS) at 6,500 rpm', torque: '753 Nm at 1,800–6,000 rpm', redline: 7000 },
    layout: 'front-mid',
    gearbox: { type: 'auto', gears: 8, pos: 'transaxle', name: '8-speed ZF automatic (rear transaxle)' },
    drive: 'RWD',
    susp: { front: 'wishbone', rear: 'multilink' },
    brakes: { front: [410, 6], rear: [360, 4], ceramic: true },
    radiators: 'front',
  },
  'audi-r8': {
    engine: { kind: 'v', cyl: 10, vAngle: 90, bore: 84.5, stroke: 92.8, cc: 5204, valvetrain: 'dohc', induction: { type: 'na' }, sump: 'dry', cooling: W, cover: '#b3121f', code: '5.2 L V10 FSI', power: '449 kW (610 PS) at 8,250 rpm', torque: '560 Nm at 6,500 rpm', redline: 8700 },
    layout: 'mid',
    gearbox: { type: 'dct', gears: 7, pos: 'transaxle', name: '7-speed S tronic dual-clutch' },
    drive: 'AWD',
    awd: 'prop',
    susp: { front: 'wishbone', rear: 'wishbone', note: 'magnetic ride' },
    brakes: { front: [380, 6], rear: [356, 4], ceramic: true },
    radiators: 'front',
  },
  'bmw-m4-csl': {
    engine: { kind: 'inline', cyl: 6, bore: 84, stroke: 90, cc: 2993, valvetrain: 'dohc', induction: { type: 'turbo', count: 2, note: 'two mono-scroll turbos' }, sump: 'wet', cooling: W, cover: '#2b2d31', code: '3.0 L twin-turbo inline-6 (S58)', power: '405 kW (550 PS) at 6,250 rpm', torque: '650 Nm at 2,750–5,950 rpm', redline: 7200 },
    layout: 'front',
    gearbox: { type: 'auto', gears: 8, pos: 'behind', name: '8-speed M Steptronic (ZF)' },
    drive: 'RWD',
    susp: { front: 'macpherson', rear: 'multilink', note: 'double-joint spring strut front, five-link rear' },
    brakes: { front: [400, 6], rear: [380, 1], ceramic: true },
    radiators: 'front',
  },
  'rimac-nevera': {
    engine: { kind: 'electric', cyl: 4, cover: '#2b2d31', code: 'Four permanent-magnet synchronous motors', power: '1,408 kW (1,914 PS)', torque: '2,360 Nm', redline: 13000 },
    layout: 'mid',
    gearbox: { type: 'single', gears: 1, pos: 'none', name: 'Single-speed reduction gear per motor (two at the front, two at the rear)' },
    drive: 'AWD',
    awd: 'motors',
    hybrid: { battery: 120, batteryPos: 'h-pack' },
    susp: { front: 'wishbone', rear: 'wishbone', note: 'electronically controlled dampers' },
    brakes: { front: [390, 6], rear: [390, 6], ceramic: true },
    radiators: 'front',
  },
  'bugatti-chiron': {
    engine: { kind: 'w', cyl: 16, vAngle: 90, bore: 86, stroke: 86, cc: 7993, valvetrain: 'dohc', induction: { type: 'turbo', count: 4, note: 'four turbos, two-stage sequential' }, sump: 'dry', cooling: W, cover: '#1f2a44', code: '8.0 L quad-turbo W16', power: '1,103 kW (1,500 PS) at 6,700 rpm', torque: '1,600 Nm at 2,000–6,000 rpm', redline: 6900 },
    layout: 'mid',
    gearbox: { type: 'dct', gears: 7, pos: 'transaxle', name: '7-speed dual-clutch (Ricardo)' },
    drive: 'AWD',
    awd: 'prop',
    susp: { front: 'wishbone', rear: 'wishbone', note: 'adaptive dampers, hydraulic ride height' },
    brakes: { front: [420, 8], rear: [400, 6], ceramic: true },
    radiators: 'both',
  },
  'nissan-gtr-nismo': {
    engine: { kind: 'v', cyl: 6, vAngle: 60, bore: 95.5, stroke: 88.4, cc: 3799, valvetrain: 'dohc', induction: { type: 'turbo', count: 2, note: 'twin IHI turbos' }, sump: 'wet', cooling: W, cover: '#b3121f', code: '3.8 L twin-turbo V6 (VR38DETT)', power: '441 kW (600 PS) at 6,800 rpm', torque: '652 Nm at 3,600–5,600 rpm', redline: 7100 },
    layout: 'front-mid',
    gearbox: { type: 'dct', gears: 6, pos: 'transaxle', name: '6-speed dual-clutch (GR6), rear transaxle' },
    drive: 'AWD',
    awd: 'prop',
    susp: { front: 'wishbone', rear: 'multilink' },
    brakes: { front: [410, 6], rear: [390, 4], ceramic: true },
    radiators: 'front',
  },
  'koenigsegg-one1': {
    engine: { kind: 'v', cyl: 8, vAngle: 90, crank: 'flat', bore: 92, stroke: 95.25, cc: 5065, valvetrain: 'dohc', induction: { type: 'turbo', count: 2, note: 'twin turbos' }, sump: 'dry', cooling: W, cover: '#7a1418', code: '5.0 L twin-turbo V8', power: '1,000 kW (1,360 PS) on E85', torque: '1,371 Nm at 6,000 rpm', redline: 8250 },
    layout: 'mid',
    gearbox: { type: 'dct', gears: 7, pos: 'transaxle', name: '7-speed dual-clutch' },
    drive: 'RWD',
    susp: { front: 'pushrod', rear: 'pushrod', note: 'Triplex rear damper' },
    brakes: { front: [397, 6], rear: [380, 4], ceramic: true },
    radiators: 'both',
  },
  'koenigsegg-jesko': {
    engine: { kind: 'v', cyl: 8, vAngle: 90, crank: 'flat', bore: 92, stroke: 95.25, cc: 5065, valvetrain: 'dohc', induction: { type: 'turbo', count: 2, note: 'twin turbos with a compressed-air tank for spool-up' }, sump: 'dry', cooling: W, cover: '#7a1418', code: '5.0 L twin-turbo V8, flat-plane crank', power: '1,195 kW (1,625 PS) on E85', torque: '1,500 Nm at 5,100 rpm', redline: 8500 },
    layout: 'mid',
    gearbox: { type: 'lst', gears: 9, pos: 'transaxle', name: '9-speed Light Speed Transmission (seven wet clutches)' },
    drive: 'RWD',
    susp: { front: 'pushrod', rear: 'pushrod', note: 'Triplex dampers front and rear' },
    brakes: { front: [398, 6], rear: [380, 4], ceramic: true },
    radiators: 'both',
  },
  'pagani-zonda-c12': {
    engine: { kind: 'v', cyl: 12, vAngle: 60, bore: 89, stroke: 80.2, cc: 5987, valvetrain: 'dohc', induction: { type: 'na' }, sump: 'wet', cooling: W, cover: '#8a8e94', code: '6.0 L Mercedes-Benz V12 (M120)', power: '294 kW (400 PS) at 5,200 rpm', torque: '570 Nm at 3,800 rpm', redline: 6200 },
    layout: 'mid',
    gearbox: { type: 'manual', gears: 5, pos: 'transaxle', name: '5-speed manual' },
    drive: 'RWD',
    susp: { front: 'wishbone', rear: 'wishbone' },
    brakes: { front: [355, 4], rear: [355, 4], ceramic: false },
    radiators: 'side',
  },
  'pagani-huayra': {
    engine: { kind: 'v', cyl: 12, vAngle: 60, bore: 82.6, stroke: 93, cc: 5980, valvetrain: 'dohc', induction: { type: 'turbo', count: 2, note: 'twin turbos' }, sump: 'dry', cooling: W, cover: '#8a8e94', code: '6.0 L twin-turbo V12 (Mercedes-AMG M158)', power: '591 kW (800 PS) at 5,800 rpm', torque: '1,000 Nm at 2,000–4,500 rpm', redline: 6500 },
    layout: 'mid',
    gearbox: { type: 'amt', gears: 7, pos: 'transverse', name: '7-speed Xtrac automated single-clutch, transverse' },
    drive: 'RWD',
    susp: { front: 'wishbone', rear: 'wishbone', note: 'forged aluminium-alloy wishbones' },
    brakes: { front: [380, 6], rear: [380, 4], ceramic: true },
    radiators: 'side',
  },
  'toyota-supra-mk4': {
    engine: { kind: 'inline', cyl: 6, bore: 86, stroke: 86, cc: 2997, valvetrain: 'dohc', induction: { type: 'turbo', count: 2, note: 'sequential twin turbos' }, sump: 'wet', cooling: W, cover: '#2b2d31', code: '3.0 L twin-turbo inline-6 (2JZ-GTE)', power: '206 kW (280 PS) at 5,600 rpm', torque: '431 Nm at 4,000 rpm', redline: 6800 },
    layout: 'front',
    gearbox: { type: 'manual', gears: 6, pos: 'behind', name: '6-speed Getrag V160 manual' },
    drive: 'RWD',
    susp: { front: 'wishbone', rear: 'wishbone' },
    brakes: { front: [323, 4], rear: [324, 2], ceramic: false },
    radiators: 'front',
  },
  'toyota-gr-supra': {
    engine: { kind: 'inline', cyl: 6, bore: 82, stroke: 94.6, cc: 2998, valvetrain: 'dohc', induction: { type: 'turbo', count: 1, note: 'single twin-scroll turbo' }, sump: 'wet', cooling: W, cover: '#2b2d31', code: '3.0 L turbo inline-6 (BMW B58)', power: '285 kW (387 PS) at 5,800 rpm', torque: '500 Nm at 1,800–5,000 rpm', redline: 7000 },
    layout: 'front',
    gearbox: { type: 'auto', gears: 8, pos: 'behind', name: '8-speed ZF automatic' },
    drive: 'RWD',
    susp: { front: 'macpherson', rear: 'multilink', note: 'double-joint strut front, five-link rear' },
    brakes: { front: [348, 4], rear: [345, 1], ceramic: false },
    radiators: 'front',
  },
  'mazda-rx7': {
    engine: { kind: 'rotary', cyl: 2, cc: 1308, induction: { type: 'turbo', count: 2, note: 'sequential twin Hitachi turbos' }, sump: 'wet', cooling: W, cover: '#2b2d31', code: '1.3 L twin-rotor Wankel (13B-REW)', power: '206 kW (280 PS) at 6,500 rpm', torque: '314 Nm at 5,000 rpm', redline: 8000 },
    layout: 'front-mid',
    gearbox: { type: 'manual', gears: 5, pos: 'behind', name: '5-speed manual, Power Plant Frame to the differential' },
    drive: 'RWD',
    susp: { front: 'wishbone', rear: 'wishbone' },
    brakes: { front: [294, 4], rear: [294, 1], ceramic: false },
    radiators: 'front',
  },
  'chevrolet-corvette-c8': {
    engine: { kind: 'v', cyl: 8, vAngle: 90, crank: 'cross', bore: 103.25, stroke: 92, cc: 6162, valvetrain: 'ohv', induction: { type: 'na' }, sump: 'dry', cooling: W, cover: '#b3121f', code: '6.2 L V8 (LT2), pushrod', power: '369 kW (502 PS) at 6,450 rpm (Z51)', torque: '637 Nm at 5,150 rpm', redline: 6600 },
    layout: 'mid',
    gearbox: { type: 'dct', gears: 8, pos: 'transaxle', name: '8-speed Tremec dual-clutch' },
    drive: 'RWD',
    susp: { front: 'wishbone', rear: 'wishbone', note: 'magnetic ride (option)' },
    brakes: { front: [345, 4], rear: [350, 4], ceramic: false },
    radiators: 'both',
  },
  'dodge-challenger-hellcat': {
    engine: { kind: 'v', cyl: 8, vAngle: 90, crank: 'cross', bore: 103.9, stroke: 90.9, cc: 6166, valvetrain: 'ohv', induction: { type: 'sc', count: 1, note: '2.4 L IHI twin-screw supercharger on top of the V' }, sump: 'wet', cooling: W, cover: '#c8102e', code: '6.2 L supercharged HEMI V8 ("Hellcat")', power: '535 kW (727 PS) at 6,300 rpm', torque: '881 Nm at 4,800 rpm', redline: 6200 },
    layout: 'front',
    gearbox: { type: 'auto', gears: 8, pos: 'behind', name: '8-speed ZF 8HP90 automatic' },
    drive: 'RWD',
    susp: { front: 'wishbone', rear: 'multilink', note: 'Bilstein adaptive dampers' },
    brakes: { front: [390, 6], rear: [350, 4], ceramic: false },
    radiators: 'front',
  },
  'ford-gt': {
    engine: { kind: 'v', cyl: 6, vAngle: 60, bore: 92.5, stroke: 86.7, cc: 3497, valvetrain: 'dohc', induction: { type: 'turbo', count: 2, note: 'twin turbos, port and direct injection' }, sump: 'dry', cooling: W, cover: '#2b2d31', code: '3.5 L twin-turbo V6 (EcoBoost)', power: '476 kW (647 PS) at 6,250 rpm', torque: '746 Nm at 5,900 rpm', redline: 7000 },
    layout: 'mid',
    gearbox: { type: 'dct', gears: 7, pos: 'transaxle', name: '7-speed Getrag dual-clutch' },
    drive: 'RWD',
    susp: { front: 'pushrod', rear: 'pushrod', note: 'torsion bars, hydraulic ride height (Track mode drops 50 mm)' },
    brakes: { front: [394, 6], rear: [360, 4], ceramic: true },
    radiators: 'side',
  },
  'chevrolet-camaro-zl1': {
    engine: { kind: 'v', cyl: 8, vAngle: 90, crank: 'cross', bore: 103.25, stroke: 92, cc: 6162, valvetrain: 'ohv', induction: { type: 'sc', count: 1, note: '1.7 L Eaton supercharger in the V' }, sump: 'dry', cooling: W, cover: '#1d1e21', code: '6.2 L supercharged V8 (LT4), pushrod', power: '485 kW (659 PS) at 6,400 rpm', torque: '881 Nm at 3,600 rpm', redline: 6500 },
    layout: 'front',
    gearbox: { type: 'manual', gears: 6, pos: 'behind', name: '6-speed Tremec TR6060 manual' },
    drive: 'RWD',
    susp: { front: 'macpherson', rear: 'multilink', note: 'Multimatic DSSV spool-valve dampers' },
    brakes: { front: [390, 6], rear: [365, 4], ceramic: false },
    radiators: 'front',
  },
  'honda-nsx': {
    engine: { kind: 'v', cyl: 6, vAngle: 75, bore: 91, stroke: 89.5, cc: 3493, valvetrain: 'dohc', induction: { type: 'turbo', count: 2, note: 'twin turbos, one per bank' }, sump: 'dry', cooling: W, cover: '#2b2d31', code: '3.5 L twin-turbo V6 (JNC1)', power: '373 kW (507 PS) + three electric motors, 427 kW (581 PS) combined', torque: '550 Nm (engine), 646 Nm combined', redline: 7500 },
    layout: 'mid',
    gearbox: { type: 'dct', gears: 9, pos: 'transaxle', name: '9-speed dual-clutch' },
    drive: 'AWD',
    awd: 'electric',
    hybrid: { motor: 'direct-drive motor between engine and gearbox, twin-motor unit at the front axle', battery: 1.3, batteryPos: 'tunnel' },
    susp: { front: 'wishbone', rear: 'multilink', note: 'magnetic dampers' },
    brakes: { front: [380, 6], rear: [360, 4], ceramic: true },
    radiators: 'both',
  },
  'mitsubishi-lancer-evo-ix': {
    engine: { kind: 'inline', cyl: 4, bore: 85, stroke: 88, cc: 1997, valvetrain: 'dohc', induction: { type: 'turbo', count: 1, note: 'single twin-scroll turbo with front-mounted intercooler' }, sump: 'wet', cooling: W, cover: '#b3121f', code: '2.0 L turbo inline-4 (4G63, MIVEC)', power: '206 kW (280 PS) at 6,500 rpm', torque: '400 Nm at 3,000 rpm', redline: 7000 },
    layout: 'front',
    gearbox: { type: 'manual', gears: 6, pos: 'behind', name: '6-speed manual, transverse engine' },
    drive: 'AWD',
    awd: 'prop',
    susp: { front: 'macpherson', rear: 'multilink', note: 'Super AYC active yaw control rear differential, ACD centre differential' },
    brakes: { front: [320, 4], rear: [300, 2], ceramic: false },
    radiators: 'front',
  },
  'lexus-lfa': {
    engine: { kind: 'v', cyl: 10, vAngle: 72, bore: 88, stroke: 79, cc: 4805, valvetrain: 'dohc', induction: { type: 'na' }, itb: true, sump: 'dry', cooling: W, cover: '#1d1e21', code: '4.8 L V10 (1LR-GUE)', power: '412 kW (560 PS) at 8,700 rpm', torque: '480 Nm at 6,800 rpm', redline: 9000 },
    layout: 'front-mid',
    gearbox: { type: 'amt', gears: 6, pos: 'transaxle', name: '6-speed automated sequential (ASG), rear transaxle' },
    drive: 'RWD',
    susp: { front: 'wishbone', rear: 'multilink' },
    brakes: { front: [390, 6], rear: [360, 4], ceramic: true },
    radiators: 'side',
  },
  'toyota-ae86': {
    engine: { kind: 'inline', cyl: 4, bore: 81, stroke: 77, cc: 1587, valvetrain: 'dohc', induction: { type: 'na' }, sump: 'wet', cooling: W, cover: '#b3121f', code: '1.6 L inline-4, 16 valves (4A-GEU)', power: '96 kW (130 PS) at 6,600 rpm', torque: '149 Nm at 5,200 rpm', redline: 7600 },
    layout: 'front',
    gearbox: { type: 'manual', gears: 5, pos: 'behind', name: '5-speed manual (T50)' },
    drive: 'RWD',
    susp: { front: 'macpherson', rear: 'multilink', note: 'four-link live rear axle' },
    brakes: { front: [242, 1], rear: [258, 1], ceramic: false },
    radiators: 'front',
  },
  'ferrari-296-gtb': {
    engine: { kind: 'v', cyl: 6, vAngle: 120, bore: 88, stroke: 82, cc: 2992, valvetrain: 'dohc', induction: { type: 'turbo', count: 2, note: 'twin IHI turbos inside the 120° vee ("hot vee")' }, sump: 'dry', cooling: W, cover: '#b3121f', code: '3.0 L twin-turbo V6 (F163)', power: '488 kW (663 cv) at 8,000 rpm + 122 kW electric, 610 kW total', torque: '740 Nm', redline: 8500 },
    layout: 'mid',
    gearbox: { type: 'dct', gears: 8, pos: 'transaxle', name: '8-speed dual-clutch' },
    drive: 'RWD',
    hybrid: { motor: 'MGU-K between engine and gearbox', battery: 7.45, batteryPos: 'floor' },
    susp: { front: 'wishbone', rear: 'multilink' },
    brakes: { front: [398, 6], rear: [360, 4], ceramic: true },
    radiators: 'front',
  },
  'ferrari-488-pista': {
    engine: { kind: 'v', cyl: 8, vAngle: 90, crank: 'flat', bore: 86.5, stroke: 83, cc: 3902, valvetrain: 'dohc', induction: { type: 'turbo', count: 2, note: 'twin IHI turbos with rev sensors' }, sump: 'dry', cooling: W, cover: '#b3121f', code: '3.9 L twin-turbo V8 (F154CD)', power: '530 kW (720 cv) at 8,000 rpm', torque: '770 Nm at 3,000 rpm', redline: 8000 },
    layout: 'mid',
    gearbox: { type: 'dct', gears: 7, pos: 'transaxle', name: '7-speed dual-clutch' },
    drive: 'RWD',
    susp: { front: 'wishbone', rear: 'multilink', note: 'Side Slip Control 6.0 with Ferrari Dynamic Enhancer' },
    brakes: { front: [398, 6], rear: [360, 4], ceramic: true },
    radiators: 'front',
  },
  'bmw-m3-e46-csl': {
    engine: { kind: 'inline', cyl: 6, bore: 87, stroke: 91, cc: 3246, valvetrain: 'dohc', induction: { type: 'na', note: 'carbon-fibre intake plenum' }, itb: true, sump: 'wet', cooling: W, cover: '#8a8e94', code: '3.2 L inline-6 (S54B32)', power: '265 kW (360 PS) at 7,900 rpm', torque: '370 Nm at 4,900 rpm', redline: 8000 },
    layout: 'front',
    gearbox: { type: 'amt', gears: 6, pos: 'behind', name: '6-speed SMG II automated manual' },
    drive: 'RWD',
    susp: { front: 'macpherson', rear: 'multilink' },
    brakes: { front: [345, 1], rear: [328, 1], ceramic: false },
    radiators: 'front',
  },
  'lamborghini-huracan-sto': {
    engine: { kind: 'v', cyl: 10, vAngle: 90, bore: 84.5, stroke: 92.8, cc: 5204, valvetrain: 'dohc', induction: { type: 'na' }, sump: 'dry', cooling: W, cover: '#1c1d20', code: '5.2 L V10 (DGF)', power: '470 kW (640 CV) at 8,000 rpm', torque: '565 Nm at 6,500 rpm', redline: 8500 },
    layout: 'mid',
    gearbox: { type: 'dct', gears: 7, pos: 'transaxle', name: '7-speed LDF dual-clutch' },
    drive: 'RWD',
    susp: { front: 'wishbone', rear: 'wishbone', note: 'MagneRide dampers, rear-wheel steering' },
    brakes: { front: [390, 6], rear: [360, 4], ceramic: true },
    radiators: 'front',
  },
  'lotus-emira': {
    engine: { kind: 'v', cyl: 6, vAngle: 60, bore: 94, stroke: 83, cc: 3456, valvetrain: 'dohc', induction: { type: 'sc', count: 1, note: 'Edelbrock supercharger with water-to-air charge cooler' }, sump: 'wet', cooling: W, cover: '#2b2d31', code: '3.5 L supercharged V6 (2GR-FE based)', power: '298 kW (405 PS) at 6,800 rpm', torque: '420 Nm (manual) / 430 Nm (auto)', redline: 7000 },
    layout: 'mid',
    gearbox: { type: 'manual', gears: 6, pos: 'transaxle', name: '6-speed manual with open gate' },
    drive: 'RWD',
    susp: { front: 'wishbone', rear: 'wishbone' },
    brakes: { front: [370, 4], rear: [350, 2], ceramic: false },
    radiators: 'front',
  },
  'mercedes-amg-gt-black-series': {
    engine: { kind: 'v', cyl: 8, vAngle: 90, crank: 'flat', bore: 83, stroke: 92, cc: 3982, valvetrain: 'dohc', induction: { type: 'turbo', count: 2, note: 'two larger twin-scroll turbos inside the vee' }, sump: 'dry', cooling: W, cover: '#2b2d31', code: '4.0 L twin-turbo V8 (M178 LS2)', power: '537 kW (730 PS) at 6,700 rpm', torque: '800 Nm at 2,000–6,000 rpm', redline: 7200 },
    layout: 'front-mid',
    gearbox: { type: 'dct', gears: 7, pos: 'transaxle', name: '7-speed AMG Speedshift DCT, rear transaxle' },
    drive: 'RWD',
    susp: { front: 'wishbone', rear: 'wishbone', note: 'manually adjustable coil-overs and anti-roll bars' },
    brakes: { front: [402, 6], rear: [360, 1], ceramic: true },
    radiators: 'front',
  },
  'tesla-roadster': {
    engine: { kind: 'electric', cyl: 3, cover: '#2b2d31', code: 'Three electric motors (announced)', power: 'Not published', torque: '10,000 Nm at the wheels (announced)', redline: 20000 },
    layout: 'mid',
    gearbox: { type: 'single', gears: 1, pos: 'none', name: 'Single-speed reduction gear per motor (one front, two rear)' },
    drive: 'AWD',
    awd: 'motors',
    hybrid: { battery: 200, batteryPos: 'floor' },
    susp: { front: 'wishbone', rear: 'multilink' },
    brakes: { front: [390, 6], rear: [365, 4], ceramic: false },
    radiators: 'front',
  },
};

/** Fallback when a car has no entry yet: a generic front-engine turbo inline-4. */
export const GENERIC_POWERTRAIN = {
  engine: { kind: 'inline', cyl: 4, bore: 86, stroke: 86, cc: 1998, valvetrain: 'dohc', induction: { type: 'turbo', count: 1, note: 'single turbo' }, sump: 'wet', cooling: W, cover: '#2b2d31', code: '2.0 L turbo inline-4', power: '≈ 220 kW (300 PS)', torque: '400 Nm', redline: 6500 },
  layout: 'front',
  gearbox: { type: 'manual', gears: 6, pos: 'behind', name: '6-speed manual' },
  drive: 'RWD',
  susp: { front: 'wishbone', rear: 'multilink' },
  brakes: { front: [350, 4], rear: [330, 2], ceramic: false },
  radiators: 'front',
};

export function powertrainFor(id) {
  return POWERTRAINS[id] ?? GENERIC_POWERTRAIN;
}
