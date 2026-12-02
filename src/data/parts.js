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

  // ---------- interior (cabin) ----------
  'cabin-floor': {
    name: 'Floor pan & transmission tunnel',
    system: 'Interior',
    description:
      'The pressed-steel floor ties the sills together and is a key part of the crash structure. The raised tunnel down the middle makes room for the gearbox and propeller shaft of this rear-wheel-drive car; the carpet on top hides sound-deadening mats.',
    specs: [['Floor', 'Pressed steel, 0.8–1.2 mm'], ['Tunnel', 'Houses gearbox + prop shaft'], ['Insulation', 'Bitumen pads + felt']],
  },
  'seat-front': {
    name: 'Front sport seat',
    system: 'Interior',
    description:
      'A bucket seat holds the occupant laterally with raised side bolsters. The centre insert uses grippy Alcantara with stitched channels; the back is a stiff composite shell. The slots near the shoulders let a racing harness pass through.',
    specs: [['Shell', 'Glass-fibre composite'], ['Adjustment', 'Fore/aft rails, recline'], ['Mass', '≈ 14 kg'], ['H-point above floor', '≈ 0.15 m']],
  },
  'seat-rear': {
    name: 'Rear seats (2+2)',
    system: 'Interior',
    description:
      'Two occasional seats mounted on a raised pan above the rear axle. In a 2+2 coupe they trade legroom for a low roofline, so they suit children or short trips.',
    specs: [['Layout', '2 individual buckets'], ['Child seat anchors', 'ISOFIX'], ['Seat pan', 'Over rear axle kick-up']],
  },
  dashboard: {
    name: 'Dashboard (instrument panel)',
    system: 'Interior',
    description:
      'The dash hides the cross-car beam, HVAC unit, ducts and wiring. Its top is covered in non-reflective Alcantara so it does not mirror in the windscreen. Four vents blow conditioned air from the climate unit behind it.',
    specs: [['Structure', 'Magnesium cross-car beam'], ['Vents', '4 adjustable'], ['Passenger airbag', 'Behind upper panel']],
  },
  'instrument-cluster': {
    name: 'Instrument cluster',
    system: 'Electrical',
    description:
      'A digital display behind the steering wheel. The rev counter and speedometer here are live: engine speed is computed from road speed through the current gear ratio and the final drive, exactly as in the real drivetrain.',
    specs: [['Gear ratios', '3.62 / 2.19 / 1.41 / 1.00 / 0.83 / 0.68'], ['Final drive', '3.46'], ['Idle', '850 rpm'], ['Redline', '7000 rpm']],
  },
  infotainment: {
    name: 'Centre display',
    system: 'Electrical',
    description:
      'The central touchscreen for media, navigation and vehicle settings. Here it shows vehicle status: which panels are open, light states, and live drivetrain data such as gear, engine speed and steering angles.',
    specs: [['Size', '≈ 13 in'], ['Bus', 'CAN + automotive Ethernet']],
  },
  'steering-wheel': {
    name: 'Steering wheel & column',
    system: 'Steering',
    description:
      'Turns the front wheels through the column and rack. With a 13 : 1 steering ratio, turning the road wheels 35° takes about 455° at the rim. The flat bottom gives knee room; shift paddles sit behind the spokes.',
    specs: [['Steering ratio', '13 : 1'], ['Lock to lock', '≈ 2.5 turns'], ['Diameter', '366 mm'], ['Airbag', 'In hub']],
  },
  'center-console': {
    name: 'Centre console',
    system: 'Interior',
    description:
      'Sits on the transmission tunnel between the seats and carries the gear selector, drive-mode dial, electric parking brake, start button, cupholders and an armrest with storage.',
    specs: [['Gear selector', 'Shift-by-wire'], ['Parking brake', 'Electric (EPB)']],
  },
  'pedal-box': {
    name: 'Pedal box',
    system: 'Controls',
    description:
      'A hanging brake pedal (pivot under the dash) and a floor-hinged "organ" throttle, plus a dead pedal for the left foot. The brake pedal moves when the brake lights come on; the throttle opens while driving.',
    specs: [['Brake', 'Hanging, servo-assisted'], ['Throttle', 'Drive-by-wire'], ['Footrest', 'Aluminium dead pedal']],
  },
  'door-card': {
    name: 'Door card (door trim)',
    system: 'Interior',
    description:
      'The trim panel clipped to the inside of the door. It carries the armrest, the interior handle, window switches, a map pocket and a speaker. Behind it sit the window regulator and the side-impact beam.',
    specs: [['Fixing', 'Push clips + screws'], ['Speaker', '165 mm woofer'], ['Ambient light', 'LED light guide']],
  },
  'rear-view-mirror': {
    name: 'Rear-view mirror & sun visors',
    system: 'Interior',
    description: 'The mirror is bonded to the windscreen; the overhead console holds the reading lights. The sun visors swing down to block glare.',
    specs: [['Mirror', 'Auto-dimming'], ['Mount', 'Bonded to windscreen']],
  },
};
