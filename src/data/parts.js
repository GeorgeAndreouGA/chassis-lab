import { MECHANICAL_PARTS } from './mechanicalParts.js';

/**
 * Educational descriptions for every inspectable part, keyed by part id.
 * Each module adds the entries for the parts it registers.
 *
 * { name, system, description, specs: [[label, value], ...] }
 * Specs are representative values for a ~300 hp front-engine RWD coupe.
 */
export const PARTS = {
  ...MECHANICAL_PARTS,
  'body-shell': {
    name: 'Body shell',
    system: 'Body',
    description:
      'The painted outer skin. On a monocoque car the shell is welded to the floor pan and pillars so the whole structure carries load, which makes it stiff and light.',
    specs: [['Material', 'Steel + aluminium panels'], ['Drag coefficient', '≈ 0.30'], ['Paint layers', 'E-coat, primer, base, clear']],
  },
  door: {
    name: 'Door',
    system: 'Body',
    description:
      'A long coupe door hinged at the front edge. Inside it sits a side-impact beam, the window regulator and the lock mechanism.',
    specs: [['Hinge', 'Front, 2-point'], ['Opening angle', '≈ 65°'], ['Side-impact beam', 'Boron steel']],
  },
  hood: {
    name: 'Hood (bonnet)',
    system: 'Body',
    description: 'Covers the engine bay. Hinged at the windscreen end so it opens forwards-up and gives service access.',
    specs: [['Material', 'Aluminium'], ['Hinge', 'Rear'], ['Pedestrian safety', 'Deformable crush zone']],
  },
  'trunk-lid': {
    name: 'Trunk lid',
    system: 'Body',
    description: 'Rear deck lid covering the luggage compartment, supported by gas struts when open.',
    specs: [['Hinge', 'Front'], ['Struts', '2 × gas spring']],
  },
  greenhouse: {
    name: 'Greenhouse & glazing',
    system: 'Body',
    description:
      'Everything above the beltline: windscreen, roof, pillars and side glass. The A-pillars and roof rails form a safety cage in a rollover.',
    specs: [['Windscreen', 'Laminated glass'], ['Side glass', 'Tempered, frameless'], ['Roof', 'Steel']],
  },
  headlamp: {
    name: 'Headlamp unit',
    system: 'Lighting',
    description:
      'Twin LED projector modules behind a clear polycarbonate lens. The low beam has a sharp, asymmetric cut-off: flat on the oncoming-traffic side and kicked up about 15° on the kerb side so it lights signs without dazzling other drivers. The light guide along the top is the daytime running light, and the amber strip is the front indicator.',
    specs: [['Light source', 'LED projector ×2'], ['Low beam', '≈ 1,500 lm per side'], ['DRL', 'LED light guide'], ['Regulation', 'UN ECE R48 / R112']],
  },
  'tail-lamp': {
    name: 'Rear light bar',
    system: 'Lighting',
    description:
      'A full-width LED bar that combines the tail (position) lights, brake lights and rear indicators. Brake lights also come on automatically here when the car decelerates hard. The third brake light sits on the trunk lid edge, at eye level for the driver behind.',
    specs: [['Tail light', '≈ 4–12 cd'], ['Brake light', '≈ 60–185 cd'], ['Response', 'LED: ~0.2 s faster than a bulb']],
  },
  indicator: {
    name: 'Indicators & side repeaters',
    system: 'Lighting',
    description:
      'Amber turn signals flash at about 1.5 Hz (90 flashes a minute; the rules allow 60–120). Sequential indicators light up from the inside outwards, which makes the direction obvious at a glance. Side repeaters on the fenders show the signal to cars alongside.',
    specs: [['Flash rate', '90 / min'], ['Colour', 'Amber'], ['Self-cancel', 'When the steering returns to centre']],
  },
  wheel: {
    name: 'Wheel & tyre',
    system: 'Wheels',
    description:
      'Cast aluminium rim with a performance tyre. The configurator rewrites this text with the chosen design and size.',
    specs: [['Rim', '19 × 8.5 in'], ['Tyre', '245/40 R19 97Y'], ['Bolt pattern', '5 × 112 mm']],
  },
  headlamp: {
    name: 'Headlamp unit',
    system: 'Lighting',
    description:
      'Twin LED projector modules behind a clear polycarbonate lens. The low beam has a sharp, asymmetric cut-off: flat on the oncoming-traffic side and kicked up about 15° on the kerb side so it lights signs without dazzling other drivers. The light guide along the top is the daytime running light, and the amber strip is the front indicator.',
    specs: [['Light source', 'LED projector ×2'], ['Low beam', '≈ 1,500 lm per side'], ['DRL', 'LED light guide'], ['Regulation', 'UN ECE R48 / R112']],
  },
  'tail-lamp': {
    name: 'Rear light bar',
    system: 'Lighting',
    description:
      'A full-width LED bar that combines the tail (position) lights, brake lights and rear indicators. Brake lights also come on automatically here when the car decelerates hard. The third brake light sits on the trunk lid edge, at eye level for the driver behind.',
    specs: [['Tail light', '≈ 4–12 cd'], ['Brake light', '≈ 60–185 cd'], ['Response', 'LED: ~0.2 s faster than a bulb']],
  },
  indicator: {
    name: 'Indicators & side repeaters',
    system: 'Lighting',
    description:
      'Amber turn signals flash at about 1.5 Hz (90 flashes a minute; the rules allow 60–120). Sequential indicators light up from the inside outwards, which makes the direction obvious at a glance. Side repeaters on the fenders show the signal to cars alongside.',
    specs: [['Flash rate', '90 / min'], ['Colour', 'Amber'], ['Self-cancel', 'When the steering returns to centre']],
  },
};
