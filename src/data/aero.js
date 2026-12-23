/**
 * AERO DATA per car, for the Aero view (src/aero/).
 *
 * The airflow itself is computed from each car's real 3D shape. The numbers that a
 * shape alone cannot give (how "slippery" the paint is, how hard the wings and floor
 * press the car down) are written here, one line per car:
 *
 *   id: T(Cd, downforce, 'kit tags', 'note', estimated?)
 *
 *   Cd         drag coefficient (about 0.26 for the slipperiest road cars, 0.4 for a brick)
 *   downforce  kg pressing the whole car down at 200 km/h (negative = the car lifts).
 *              It grows with the square of speed, so the view scales it from here.
 *   kit        what makes the downforce: splitter canards floor diffuser wing activeWing spoiler
 *   est        true when the maker published nothing and it is an engineering estimate
 *
 * The figures are approximate: published numbers where there are some (Enzo, One:1,
 * Senna, P1, Jesko, 488 Pista, SF90, i8…), estimates from the car's body style and
 * aero parts otherwise. A new car works without an entry (a plain default is used),
 * but `npm run check:cars` lists it so someone can add one.
 */

const T = (cd, downforce, kit = '', note = '', est = false) => ({ cd, downforce, kit: kit.split(' ').filter(Boolean), note, est });

export const KITS = {
  splitter: ['Front splitter', 'A flat lip under the nose. Air piles up on top of it and is starved underneath, so the front is pushed down.'],
  canards: ['Canards', 'Small winglets on the nose corners. They steer air around the front wheels and add a little front downforce.'],
  floor: ['Shaped floor', 'A smooth underbody. The air under the car speeds up and its pressure drops, so the car is sucked to the road (ground effect).'],
  diffuser: ['Rear diffuser', 'The floor rises towards the tail, so the fast air under the car slows down gradually. That keeps the low pressure under the car and pulls the rear down.'],
  wing: ['Rear wing', 'An upside-down aerofoil. The air pushes it down, and the tail with it. The price is extra drag.'],
  activeWing: ['Active aero', 'A wing or flaps that move with speed and braking: flat for low drag on the straight, steep for grip, and straight up as an air brake.'],
  spoiler: ['Spoiler / ducktail', 'A lip on the tail that makes the air leave cleanly, which trims rear lift for very little drag.'],
};

/** How much of the downforce each kit part carries (front / floor / rear). */
const SHARE = {
  splitter: [1, 0, 0],
  canards: [0.6, 0, 0],
  floor: [0, 1.2, 0],
  diffuser: [0, 1, 0],
  wing: [0, 0, 2],
  activeWing: [0, 0, 1.6],
  spoiler: [0, 0, 0.7],
};

export const AERO = {
  // ---- modern supercars and hypercars ----
  'porsche-911-gt3': T(0.34, 190, 'splitter floor diffuser wing', 'The swan-neck wing hangs from above, so the underside, where the downforce is made, meets clean air.'),
  'ferrari-sf90': T(0.34, 250, 'splitter floor diffuser activeWing', 'A "shut-off Gurney" flap on the rear deck rises to add downforce and lies flat for speed.'),
  'ferrari-sf90-xx': T(0.38, 320, 'splitter floor diffuser wing', 'The XX version adds a fixed wing and a larger diffuser on top of the SF90.', true),
  'ferrari-f40': T(0.34, 60, 'splitter floor diffuser wing', 'A big fixed wing and a flat underbody: modest downforce by today\'s standards, but a revolution in 1987.', true),
  'ferrari-laferrari': T(0.33, 330, 'splitter floor diffuser activeWing', 'Active flaps front and rear move to the best position for speed, corner and braking.', true),
  'ferrari-296-gtb': T(0.34, 180, 'splitter floor diffuser activeWing', 'A retractable rear wing: tucked in for low drag, raised when braking or cornering hard.', true),
  'ferrari-488-pista': T(0.35, 240, 'splitter floor diffuser spoiler', 'The "S-duct" in the nose and blown rear spoiler give 20% more downforce than the 488 GTB.'),
  'ferrari-f8-tributo': T(0.34, 200, 'splitter floor diffuser spoiler', 'An S-duct in the nose lets air out over the bonnet and presses the front down.', true),
  'ferrari-458-italia': T(0.335, 140, 'splitter floor diffuser spoiler', 'Small winglets in the front grilles steer air through the radiators.'),
  'ferrari-enzo': T(0.36, 153, 'splitter floor diffuser activeWing', 'Ferrari quoted 344 kg at 300 km/h. A flap at the back adjusts with speed.'),
  'lamborghini-revuelto': T(0.35, 300, 'splitter floor diffuser activeWing', 'Active flaps at the nose and tail, and a large diffuser, work together.', true),
  'lamborghini-centenario': T(0.35, 280, 'splitter floor diffuser activeWing', 'A huge rear diffuser, an adjustable wing and big front splitter.', true),
  'lamborghini-aventador-svj': T(0.38, 260, 'splitter canards floor diffuser wing activeWing', 'ALA (Aerodinamica Lamborghini Attiva): flaps in the splitter and wing open and close by themselves.', true),
  'lamborghini-huracan-sto': T(0.36, 170, 'splitter canards floor diffuser wing', 'The roof "shark fin" and adjustable rear wing are straight from the racing car.', true),
  'lamborghini-murcielago': T(0.33, 0, 'floor activeWing', 'The rear wing pops up at 130 km/h to cancel the lift of the wide tail.', true),
  'ferrari-f50': T(0.37, 100, 'splitter floor diffuser wing', 'A fixed rear wing and a shaped underside, developed in the wind tunnel as one piece with the body.', true),
  'porsche-959': T(0.31, 0, 'floor spoiler', 'Designed to make no lift: a rounded nose, a closed floor and the rear wing that loops over the tail.'),
  'lamborghini-diablo': T(0.31, -30, 'splitter', 'A slippery wedge that makes little downforce without the optional rear wing.', true),
  'jaguar-xj220': T(0.37, 100, 'floor diffuser spoiler', 'Tunnels under the floor suck the car down, one of the first road cars to use ground effect.', true),
  'jaguar-e-type': T(0.4, -60, '', 'Sleek and shaped by an aircraft aerodynamicist, but with nothing to hold it down at speed.', true),
  'shelby-cobra-427': T(0.5, -60, '', 'A short open roadster with a blunt nose: a lot of drag and nothing to hold it down. It relies on power and low weight.', true),
  'chevrolet-corvette-c7-z06': T(0.37, 150, 'splitter floor diffuser spoiler', 'A front splitter, big cooling openings and a tall rear spoiler trade some top speed for grip.', true),
  'maserati-mc20': T(0.38, 100, 'splitter floor diffuser spoiler', 'No big wing: the floor and the diffuser do most of the work, so the body can stay clean.', true),
  'alfa-romeo-8c': T(0.34, 20, 'diffuser spoiler', 'A rounded coupé with a short kicked-up tail that keeps the rear settled.', true),
  'alpine-a110': T(0.32, 50, 'floor diffuser', 'A flat floor and a rear diffuser give downforce without a wing.', true),
  'lamborghini-countach': T(0.4, -40, 'splitter wing', 'The famous wing is there partly to cut the lift; without it the Countach floats at speed.', true),
  'lamborghini-miura': T(0.37, -80, '', 'No aerodynamic parts at all: the nose lifts noticeably as speed climbs.', true),
  'mclaren-720s-spider': T(0.33, 200, 'splitter floor diffuser activeWing', 'The rear wing is hinged to rise as an air brake under hard braking.', true),
  'mclaren-p1': T(0.34, 363, 'splitter floor diffuser activeWing', 'McLaren quoted 600 kg at 257 km/h. The rear wing slides up and tilts.'),
  'mclaren-senna': T(0.37, 512, 'splitter canards floor diffuser activeWing', 'McLaren quoted 800 kg at 250 km/h. Aero blades at the front and a big active wing share the load.'),
  'mclaren-765lt': T(0.34, 250, 'splitter floor diffuser activeWing', 'About 25% more downforce than the 720S, with a longer tail and bigger active wing.', true),
  'mclaren-artura': T(0.32, 150, 'splitter floor diffuser activeWing', 'A hybrid with an active rear wing built in to the tail.', true),
  'pagani-huayra': T(0.31, 150, 'splitter floor diffuser activeWing', 'Four flaps (two at the front, two at the back) move independently to steer the airflow, like a fly-by-wire aircraft.', true),
  'pagani-zonda-c12': T(0.33, 30, 'splitter diffuser wing', 'A small fixed rear wing and a flat floor: a 1999 supercar before downforce became fashionable.', true),
  'pagani-utopia': T(0.35, 150, 'splitter floor diffuser activeWing', 'Active flaps and a hidden diffuser keep the retro shape slippery.', true),
  'koenigsegg-one1': T(0.4, 361, 'splitter floor diffuser wing', 'Koenigsegg quoted 610 kg at about 260 km/h: the "1:1" in the name is 1 hp per kg of weight.', true),
  'koenigsegg-jesko': T(0.35, 640, 'splitter canards floor diffuser wing activeWing', 'Up to 1,000 kg of downforce at 250 km/h in the Attack package, a huge double-element wing.'),
  'koenigsegg-agera-r': T(0.33, 180, 'splitter floor diffuser activeWing', 'About 400 kg at 300 km/h. The rear wing is adjustable.'),
  'koenigsegg-regera': T(0.36, 150, 'splitter floor diffuser activeWing', 'A rear wing that grows out of the tail when needed.', true),
  'bugatti-chiron': T(0.36, 140, 'splitter floor diffuser activeWing', 'In Top Speed mode the car drops and the wing lies flat: 420 km/h needs very low drag.', true),
  'bugatti-veyron': T(0.36, 110, 'splitter floor diffuser activeWing', 'At 220 km/h the wing rises; in the top-speed key mode it lowers for 407 km/h.', true),
  'bugatti-divo': T(0.38, 220, 'splitter canards floor diffuser activeWing', 'A track-focused Chiron with a bigger wing and bold NACA ducts.', true),
  'rimac-nevera': T(0.3, 330, 'splitter floor diffuser activeWing', 'Active front flaps, rear wing and a movable diffuser tune the car every few milliseconds.', true),
  'porsche-carrera-gt': T(0.39, 120, 'floor diffuser activeWing', 'A flat carbon underbody does the work; the rear wing rises at 120 km/h.', true),
  'porsche-918-spyder': T(0.36, 150, 'splitter floor diffuser activeWing', 'Wing and front flaps move through three set-ups.', true),
  'porsche-930-turbo': T(0.4, -10, 'spoiler', 'The "whale tail" cuts the lift of the 911\'s tail and feeds air to the intercooler.', true),
  'porsche-718-cayman-gt4': T(0.33, 70, 'splitter floor diffuser wing', 'Fixed wing with a flat underbody and a real rear diffuser.', true),
  'chevrolet-corvette-c8': T(0.3, 90, 'splitter floor diffuser spoiler', 'The mid-engine layout lets the C8 have a front splitter and a real diffuser.', true),
  'chevrolet-camaro-zl1': T(0.4, 140, 'splitter canards diffuser wing', 'The 1LE package adds dive planes and a big wing: more than 1 g of grip from air alone at speed.', true),
  'ford-gt': T(0.35, 150, 'splitter floor diffuser activeWing', 'The "flying buttresses" at the rear are hollow tunnels that guide air to the wing and diffuser.', true),
  'ford-mustang-shelby-gt500': T(0.38, 90, 'splitter spoiler', 'A track pack adds a bigger wing and splitter. Without it the wing is a spoiler.', true),
  'dodge-viper-srt': T(0.364, 60, 'splitter spoiler', 'A long bonnet with side vents; the tail spoiler is mostly there to hold the rear down.', true),
  'dodge-challenger-hellcat': T(0.37, -25, 'splitter spoiler', 'A big flat-sided coupé: at high speed the front axle goes light.', true),
  'aston-martin-valkyrie': T(0.38, 650, 'splitter floor diffuser activeWing', 'Two huge underbody tunnels (a "venturi") make most of the downforce, like an F1 car.', true),
  'aston-martin-valhalla': T(0.36, 200, 'splitter floor diffuser activeWing', 'Active rear wing and underbody tunnels.', true),
  'aston-martin-v12-vantage': T(0.37, 80, 'splitter floor diffuser wing', 'A big splitter and rear wing, which a Vantage of this class needs for 322 km/h.', true),
  'aston-martin-v8-vantage-s': T(0.34, 20, 'splitter spoiler diffuser', 'A GT car: its aero is about stability, not grip.', true),
  'aston-martin-db5': T(0.4, -60, '', 'Nothing but shape. A 1960s GT lifts at speed.', true),
  'mercedes-amg-one': T(0.4, 420, 'splitter canards floor diffuser activeWing', 'Straight from Formula 1: active front flaps and a rear wing that can act as a drag-reducer.', true),
  'mercedes-amg-gt-black-series': T(0.37, 220, 'splitter canards floor diffuser activeWing', 'A two-piece wing that tilts (like the ones on race cars) and a big front splitter.', true),
  'mercedes-sls-amg': T(0.36, 30, 'splitter diffuser activeWing', 'A spoiler rises from the boot lid above 120 km/h.', true),
  'mercedes-300sl': T(0.37, -60, '', 'A 1954 car made of shape alone. The "gullwing" doors are for the tube frame.', true),
  'audi-r8': T(0.35, 70, 'splitter floor diffuser spoiler', 'A flat underbody and a rear diffuser let the road car work like a racing car.', true),
  'bmw-m4-csl': T(0.36, 40, 'splitter diffuser spoiler', 'Carbon splitter, a "duckbill" lip on the boot lid.', true),
  'bmw-m3-e46-csl': T(0.33, 10, 'splitter spoiler', 'The "CSL" boot lip and front splitter, with carbon roof and a flat floor.', true),
  'bmw-m1': T(0.38, -20, 'splitter spoiler', 'A 1978 racing homologation car with the first front splitter you could buy.', true),
  'bmw-i8': T(0.26, 20, 'floor diffuser', 'Cd 0.26: BMW\'s air curtains and a smooth underbody give a slippery electric hybrid.'),
  'lotus-emira': T(0.34, 40, 'splitter floor diffuser spoiler', 'A road car with a sealed underbody and a duckbill spoiler.', true),
  'lotus-evija': T(0.35, 400, 'splitter floor diffuser activeWing', 'Tunnels pass through the rear wings so the air flows through the car, not around it.', true),
  'tesla-roadster': T(0.28, 60, 'spoiler diffuser', 'An electric car has no engine to cool, so the nose can be smooth.', true),
  'honda-nsx': T(0.33, 20, 'floor diffuser spoiler', 'Air intakes feed the turbos and engine, and a sealed underbody does the rest.', true),

  // ---- Japanese sports and rally cars ----
  'nissan-gtr-nismo': T(0.28, 100, 'splitter canards floor diffuser wing', 'The Nismo adds front canards, a bigger carbon wing and re-cut bumpers; Nissan cut front lift compared with the standard car.', true),
  'nissan-skyline-r34': T(0.34, 30, 'splitter wing', 'The adjustable carbon wing was one of the first on a road car.', true),
  'nissan-silvia-s15': T(0.32, 20, 'splitter wing', 'A tall rear wing and a front lip, in the style of the Japanese tuning scene.', true),
  'nissan-350z': T(0.3, 0, 'spoiler', 'Smooth shapes, a lip spoiler and a nearly neutral balance.', true),
  'toyota-supra-mk4': T(0.32, 50, 'splitter wing', 'The Supra\'s big wing is functional: it makes lift close to zero at its 250 km/h limit.', true),
  'toyota-gr-supra': T(0.29, 10, 'spoiler diffuser', 'Small duckbill spoiler and a clean floor.', true),
  'toyota-ae86': T(0.36, -30, '', 'Stock shape, no aero: the Hachi-Roku is light, so its stability is thanks to the low weight.', true),
  'mazda-rx7': T(0.31, 30, 'splitter wing', 'The rear wing is part of the car\'s design and balances the low, flat nose.', true),
  'honda-s2000': T(0.33, -10, 'spoiler', 'A pure open roadster with a tiny lip spoiler. With the roof down the cabin makes drag.', true),
  'lexus-lfa': T(0.31, 40, 'splitter floor diffuser activeWing', 'The rear wing rises at 80 km/h, and the carbon floor is sealed.', true),
  'mitsubishi-lancer-evo-ix': T(0.35, 30, 'splitter wing', 'The big wing and front lip are tuned for rally stages, not top speed.', true),
  'subaru-impreza-wrx-sti': T(0.35, 30, 'splitter wing', 'A tall wing above the roofline gets clean air.', true),

  // ---- rally cars ----
  'lancia-delta-integrale': T(0.4, 10, 'spoiler', 'A boxy hatchback with a roof spoiler: easy to build, but plenty of drag.', true),
  'lancia-stratos': T(0.4, 30, 'splitter spoiler', 'The short wedge shape and a small rear spoiler keep the car steady for rally speeds.', true),
  'lancia-037': T(0.4, 50, 'splitter wing', 'A tall rear wing and rear spoilers help hold the tail down on fast stages.', true),
  'audi-sport-quattro-s1': T(0.43, 80, 'splitter wing', 'The huge rear wing and the front splitter add downforce, and a lot of drag.', true),
  'peugeot-205-t16': T(0.45, 120, 'splitter canards wing', 'This Pikes Peak version has a front wing, canards and a huge rear wing. Hill-climb speeds make all of it worth the drag.', true),
  'ford-rs200': T(0.4, 70, 'splitter wing', 'Big ducts feed the radiators, and the rear wing balances the nose.', true),
  'subaru-impreza-wrc': T(0.4, 70, 'splitter wing', 'The bonnet scoop feeds the intercooler, and the tall wing gets clean air.', true),
  'toyota-gr-yaris-wrc': T(0.4, 100, 'splitter canards diffuser wing', 'Rally1 rules allow a big wing, front dive planes and a rear diffuser. The wide arches also guide air around the wheels.', true),

  // ---- classics ----
  'ferrari-250-gto': T(0.36, -30, 'spoiler', 'The small tail lip was added after wind-tunnel tests to keep the tail down at high speed.', true),
  'ferrari-testarossa': T(0.36, -40, '', 'The side "strakes" are there to guide air into the side radiators.', true),
  'porsche-917k': T(0.5, 150, 'spoiler', 'The short tail ends in raised edges that press the rear wheels onto the road, a compromise for twisty circuits.', true),
  'porsche-962c': T(0.4, 750, 'splitter floor diffuser wing', 'Two tunnels under the car (ground effect) suck it onto the road, and the big wing adds to that.', true),
  'ford-gt40-mk2': T(0.4, 20, 'spoiler', 'A low, smooth shape and a small tail lip: this car was built for straight-line speed, not for downforce.', true),
  'mazda-787b': T(0.42, 800, 'splitter floor diffuser wing', 'A tall rear wing and underbody tunnels keep the car planted through the Porsche curves, at the price of drag on the straights.', true),
  'mclaren-f1-gtr': T(0.38, 300, 'splitter diffuser wing', 'The long tail, big rear wing and front splitter of the Longtail F1 give a flat, stable car at over 300 km/h.', true),
  'mercedes-clk-gtr': T(0.37, 280, 'splitter floor diffuser wing', 'A deep splitter, flat floor and a wide rear wing: a road-going version of the GT1 racer.', true),
  'ferrari-499p': T(0.5, 950, 'splitter canards floor diffuser wing', 'Prototypes make most of their downforce with the floor and diffuser; the wing balances it and the canards steer air around the front wheels.', true),
  'porsche-963': T(0.5, 950, 'splitter canards floor diffuser wing', 'A long, low shape with a big diffuser and a high rear wing: it needs a lot of downforce for the Mulsanne straight and the fast curves.', true),
  'jaguar-xjr-9': T(0.4, 800, 'splitter floor diffuser wing', 'Ground-effect tunnels under the car and a big rear wing press it down; the long tail also keeps the air attached.', true),
  'ferrari-sf23': T(0.9, 1300, 'splitter canards floor diffuser wing activeWing', 'Since 2022 the floor does most of the work: two tunnels under the car suck it onto the road. The rear flap opens (DRS) on the straights.', true),
  'mclaren-mcl60': T(0.9, 1300, 'splitter canards floor diffuser wing activeWing', 'A wide front wing and the tunnels under the floor press the car down; the rear flap opens (DRS) on the straights.', true),
  'mercedes-w14': T(0.9, 1300, 'splitter canards floor diffuser wing activeWing', 'The floor and diffuser make most of the downforce. The wings steer the air around the wheels and the rear flap opens (DRS) on the straights.', true),
  'redbull-rb19': T(0.9, 1350, 'splitter canards floor diffuser wing activeWing', 'The most efficient car of its year: strong downforce from the floor, with the rear flap opening (DRS) on the straights.', true),
  'ferrari-f2004': T(0.85, 1000, 'splitter canards floor diffuser wing', 'No tunnels under the floor in 2004: the wings and the rear diffuser make the downforce, and the nose and barge boards guide the air.', true),
  'mclaren-mp4-4': T(0.9, 600, 'wing canards', 'A flat floor, a front wing with end plates and a single rear wing. Without ground effect the car lives on its wings.', true),
};

/** Fallback for a car that has no entry yet. */
const DEFAULT = T(0.35, 30, 'splitter spoiler', '', true);

/** Aero numbers for a car id (with the share of the downforce at the front, floor and rear). */
export function aeroFor(id) {
  const a = AERO[id] ?? DEFAULT;
  const sum = [0.1, 0.2, 0.1];
  for (const k of a.kit) for (let i = 0; i < 3; i++) sum[i] += SHARE[k]?.[i] ?? 0;
  const t = sum[0] + sum[1] + sum[2];
  const share = sum.map((s) => s / t);
  // the floor's pull acts around the middle of the car; the axle balance follows from the three
  const front = share[0] + share[1] * 0.45;
  return { id, ...a, share, balanceFront: front, known: !!AERO[id] };
}

/** Physics of the Aero view's readouts. v in km/h. */
export const AIR_DENSITY = 1.225; // kg/m³ (sea level, 15 °C)

export function aeroAt(a, areaM2, vKmh, weightKg, powerKw) {
  const v = vKmh / 3.6;
  const q = 0.5 * AIR_DENSITY * v * v; // dynamic pressure, Pa
  const drag = q * a.cd * areaM2; // N
  const dragKw = (drag * v) / 1000;
  const downforce = a.downforce * (vKmh / 200) ** 2; // kg
  return {
    q,
    dragN: drag,
    dragKw,
    downforceKg: downforce,
    front: downforce * a.balanceFront,
    rear: downforce * (1 - a.balanceFront),
    zones: a.share.map((s) => downforce * s),
    ofWeight: weightKg ? downforce / weightKg : null,
    ofPower: powerKw ? dragKw / powerKw : null,
  };
}
