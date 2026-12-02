/**
 * Educational descriptions for every inspectable part, keyed by part id.
 * Each module adds the entries for the parts it registers.
 *
 * { name, system, description, specs: [[label, value], ...] }
 * Specs are representative values for a ~300 hp front-engine RWD coupe.
 */
export const PARTS = {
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
  wheel: {
    name: 'Wheel & tyre',
    system: 'Wheels',
    description:
      'Cast aluminium rim with a performance tyre. The configurator rewrites this text with the chosen design and size.',
    specs: [['Rim', '19 × 8.5 in'], ['Tyre', '245/40 R19 97Y'], ['Bolt pattern', '5 × 112 mm']],
  },
};
