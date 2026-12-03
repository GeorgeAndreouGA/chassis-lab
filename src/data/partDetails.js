/**
 * Deeper engineering notes for the part inspector (src/ui/partInspector.js), keyed by
 * the same part ids as src/data/parts.js. All fields optional:
 *
 *   how        how it works, the physics or mechanism in plain words
 *   materials  what it is made of and why
 *   fact       one memorable fact ("Did you know?")
 *
 * Kept apart from parts.js so the threads that own the parts can keep editing their
 * short descriptions without merge conflicts. Add an entry when you add a part.
 */
export const PART_DETAILS = {
  // ---------------- engine ----------------
  'engine-block': {
    how: 'Combustion pressure pushes the pistons down inside the bores; the block resists those forces and carries them into the crankshaft main bearings. Water jackets around the bores carry coolant, and drillings (oil galleries) feed pressurised oil to every bearing.',
    materials: 'Mostly cast aluminium alloy (A356 / A319) for lightness, with iron cylinder liners or a thermally sprayed iron coating on the bores for wear resistance. Heavy-duty and diesel blocks often stay cast iron or compacted graphite iron for strength.',
    fact: 'An aluminium block can save 40 kg or more over an iron one, but aluminium expands about twice as much with heat, so piston clearances are designed for a fully warm engine.',
  },
  'cylinder-head': {
    how: 'Each combustion chamber is a small dome in the head. The valves seal against hardened seats in it, the spark plug sits in the middle, and carefully shaped ports guide the air in with "tumble" so the fuel mixes and burns quickly.',
    materials: 'Cast aluminium (good at moving heat away from the chambers), with pressed-in valve seats and guides of sintered steel or bronze. Race heads are often CNC-machined from solid billet.',
    fact: 'Four valves per cylinder give more curtain area than two big ones and let the spark plug sit in the centre, which is why almost every modern performance engine uses them.',
  },
  camshafts: {
    how: 'The lobe shape (its profile) sets how far each valve opens (lift), for how long (duration) and when. Variable valve timing turns the cam slightly relative to its sprocket with an oil-pressure phaser, to trade low-rpm torque against high-rpm power.',
    materials: 'Chilled cast iron or forged steel, with the lobes induction-hardened. Many modern cams are "assembled": hollow steel tubes with lobes shrunk on, which saves weight.',
    fact: 'At 6,500 rpm each intake valve opens and closes about 54 times every second.',
  },
  'cam-cover': {
    how: 'Seals the top of the head with a rubber gasket. Inside it is a labyrinth oil separator: blow-by gas that leaks past the piston rings is routed back to the intake (PCV), and the separator keeps the oil mist from going with it.',
    materials: 'Glass-reinforced nylon or magnesium on modern engines, cast aluminium on older ones. Rubber or silicone gasket.',
    fact: 'Crankcase ventilation became law in the 1960s: before that, engines simply vented oily blow-by gas into the air through a road draft tube.',
  },
  'ignition-coils': {
    how: 'A coil is a transformer: current builds a magnetic field in a primary winding of a few hundred turns, the ECU cuts it, and the collapsing field induces tens of kilovolts in a secondary winding of thousands of turns. The spark is timed to the crank angle to a fraction of a degree.',
    materials: 'Copper windings around a laminated iron core, potted in epoxy. The spark plug has a ceramic (alumina) insulator and iridium or platinum electrode tips that last 100,000 km.',
    fact: 'The spark fires slightly before the piston reaches the top (ignition advance), because the flame needs a couple of milliseconds to spread across the chamber.',
  },
  pistons: {
    how: 'Rings seal the gap: the top ring holds the combustion pressure, the second scrapes oil and helps sealing, the third controls oil on the bore. The rod pivots on a gudgeon pin at the piston and on a bearing at the crank, turning up-and-down into rotation.',
    materials: 'Pistons: aluminium-silicon alloy, cast or forged (forged for turbo engines). Rods: forged steel, or titanium in exotic engines. Rings: cast iron or steel with chrome or nitride coatings.',
    fact: 'At high rpm the piston stops and reverses direction twice every revolution, with accelerations above 2,000 g.',
  },
  crankshaft: {
    how: 'Offset crank pins turn each rod\'s push into torque. Counterweights opposite the pins balance the rotating mass, and oil fed through drillings forms a thin film that the shaft actually floats on in its bearings.',
    materials: 'Forged steel (often micro-alloyed or nitrided), or cast nodular iron on cheaper engines. Bearing shells are steel backed with a soft aluminium-tin or copper-lead lining.',
    fact: 'The oil film between crank and bearing is only a few thousandths of a millimetre thick, yet the metal surfaces never touch while the engine runs.',
  },
  'oil-pan': {
    how: 'Holds the engine oil. A pickup pipe near the bottom feeds the oil pump; baffles stop the oil sloshing away from the pickup under hard cornering or braking. Race and supercar engines use a "dry sump" instead: a shallow pan with scavenge pumps and a separate tank.',
    materials: 'Pressed steel or cast aluminium (a cast pan can also stiffen the block-to-gearbox joint).',
    fact: 'A dry sump lets the engine sit lower in the car, lowering the centre of gravity, and stops oil starvation in long high-g corners.',
  },
  'timing-chain': {
    how: 'Locks the camshafts to the crankshaft at exactly 2 : 1. A hydraulic tensioner keeps the chain tight as it wears and stretches, and plastic guide rails stop it from flapping.',
    materials: 'Hardened steel roller or silent (inverted-tooth) chain; guides of nylon on steel backing. Some engines use a toothed rubber belt reinforced with glass fibre instead, which is quieter but needs replacing.',
    fact: 'On an "interference" engine, a broken timing belt or chain lets pistons hit open valves, which can wreck the engine in a single revolution.',
  },
  'timing-cover': {
    how: 'Closes the front of the engine around the timing drive, keeps the oil spray in, and carries the front crankshaft seal. Often the water pump and oil pump mount to it.',
    materials: 'Die-cast aluminium or magnesium, sealed with a liquid gasket.',
  },
  'accessory-drive': {
    how: 'One serpentine belt from the crank pulley drives the alternator, water pump and A/C compressor. An automatic spring tensioner keeps it tight; pulley diameters set each accessory\'s speed ratio.',
    materials: 'Poly-V belt of EPDM rubber with polyester or aramid cords. Pulleys of steel or aluminium, the crank pulley usually with a rubber torsional damper.',
    fact: 'The crank pulley is often a harmonic damper: a heavy outer ring on rubber that soaks up the crankshaft\'s twisting vibration.',
  },
  alternator: {
    how: 'A spinning electromagnet (the rotor) inside three-phase stator windings generates AC; a diode bridge rectifies it to DC and a regulator holds about 14 V to charge the battery and run the car.',
    materials: 'Copper windings, laminated steel cores, aluminium housing, silicon diodes.',
    fact: 'Many modern cars use "smart charging": the alternator mostly charges while the car coasts or brakes, a little like mild energy recovery.',
  },
  'intake-manifold': {
    how: 'A plenum (a calm air reservoir) feeds runners to each cylinder. Runner length is tuned so pressure waves arrive at the valve just as it opens, pushing a little extra air in (ram tuning).',
    materials: 'Glass-filled nylon on most modern engines (light and it stays cool), cast aluminium on older or high-boost engines, carbon fibre on exotic ones.',
    fact: 'Some engines switch between long and short runners with flaps, to get the tuning benefit at both low and high rpm.',
  },
  'exhaust-manifold': {
    how: 'Gathers hot exhaust from each port. On a turbo engine it is kept short to deliver the gas energy to the turbine quickly; on a naturally aspirated engine, equal-length "headers" use pulse tuning to help pull gas out of the cylinders.',
    materials: 'High-silicon cast iron or cast stainless steel, or thin-wall stainless tube for headers. Exotic cars use Inconel, a nickel alloy that copes with 1,000 °C.',
    fact: 'Under full load a turbo manifold can glow cherry red, around 900 °C.',
  },
  turbocharger: {
    how: 'Exhaust gas spins a turbine; a shaft connects it to a compressor that squeezes intake air, so more air (and fuel) fits in each cylinder. A wastegate bypasses exhaust around the turbine to cap the boost pressure.',
    materials: 'Turbine wheel: Inconel or titanium-aluminide (it runs red hot). Compressor wheel: forged or billet aluminium. Housing: cast iron or stainless on the hot side, aluminium on the cold side. Shaft runs in oil-fed bearings or ball bearings.',
    fact: 'A small turbo spins at well over 200,000 rpm, faster than a jet engine\'s main shaft.',
  },
  'engine-mounts': {
    how: 'Hold the engine to the chassis while isolating its vibration. Rubber blocks soak up the buzz; hydraulic mounts add a fluid chamber that damps low-frequency shake; some sports cars switch mounts stiffer in sport mode.',
    materials: 'Natural rubber bonded to steel or aluminium brackets, sometimes filled with glycol.',
  },
  radiator: {
    how: 'Hot coolant from the engine flows through thin tubes; air passing over thin fins takes the heat away. A thermostat keeps coolant away from the radiator until the engine is warm, then regulates it around 90 °C.',
    materials: 'Brazed aluminium tubes and fins, plastic end tanks. Coolant is water with ethylene glycol, which lowers the freezing point and raises the boiling point.',
    fact: 'The cooling system is pressurised to about 1.1 bar, which raises the coolant boiling point to roughly 120 °C.',
  },
  'cooling-fan': {
    how: 'Pulls air through the radiator when the car is slow or stopped and there is no ram air. An electric fan switches on from a temperature sensor, so it costs no power at speed.',
    materials: 'Glass-filled polypropylene or nylon blades, brushless DC motor.',
  },
  intercooler: {
    how: 'Compressing air makes it hot, and hot air is less dense. The intercooler cools the boosted charge back down, so more oxygen fits in the cylinder and the engine is less prone to knock.',
    materials: 'Brazed aluminium bar-and-plate or tube-and-fin core. Air-to-air (cooled by the airflow) or air-to-water (with its own coolant circuit and small radiator).',
    fact: 'Every 10 °C the charge air is cooled adds roughly 3 % to its density.',
  },
  'charge-pipes': {
    how: 'Carry the pressurised air from the turbo to the intercooler and on to the throttle. Smooth bends and few joints keep pressure loss and turbo lag low; clamps and couplers must hold under boost.',
    materials: 'Aluminium or stainless tube joined with silicone couplers and T-bolt clamps.',
  },
  'air-filter': {
    how: 'Traps dust before it can scour the cylinders and turbo. The airbox is tuned to calm the airflow and quieten intake roar; a cold-air inlet draws from outside the hot engine bay.',
    materials: 'Pleated cellulose or synthetic paper; oiled cotton gauze on performance filters. Plastic airbox.',
    fact: 'An engine breathes roughly 10,000 litres of air for every litre of fuel it burns.',
  },

  // ---------------- drivetrain ----------------
  flywheel: {
    how: 'Its inertia smooths the separate power pulses of the cylinders and gives the clutch a friction face. A dual-mass flywheel has two halves connected by springs that filter out the engine\'s torsional vibration before it reaches the gearbox.',
    materials: 'Cast iron or steel; lightweight race flywheels are aluminium with a steel friction insert. Starter ring gear shrunk onto the rim.',
    fact: 'A lighter flywheel lets the engine rev up and down faster, which is why race cars use them, at the cost of a rougher idle.',
  },
  'clutch-disc': {
    how: 'Clamped between flywheel and pressure plate, it transmits torque by friction. Press the pedal and the clamp releases so you can change gear. Small springs in the hub soften the take-up and absorb drivetrain shocks.',
    materials: 'Organic friction material (resins, aramid and copper fibres) riveted to a spring-steel disc; sintered metal or ceramic pads in racing clutches. Carbon-ceramic multi-plate clutches in high-end cars.',
  },
  'pressure-plate': {
    how: 'A diaphragm spring (a cone-shaped steel disc) presses the clutch disc against the flywheel. The release bearing pushes the centre of the spring, which flexes and pulls the plate back.',
    materials: 'Cast iron pressure ring, pressed steel cover, spring-steel diaphragm.',
  },
  gearbox: {
    how: 'Pairs of gears with different tooth counts trade speed for torque. Synchronisers (cone clutches) match the speed of a gear to its shaft before a dog clutch locks it, so gears change without grinding. A dual-clutch box keeps the next gear pre-selected on a second shaft and swaps clutches in milliseconds.',
    materials: 'Case-hardened alloy steel gears and shafts (ground and shot-peened), brass or carbon-lined synchro rings, aluminium or magnesium casing.',
    fact: 'A modern dual-clutch gearbox can change gear in under 100 ms with no gap in drive, faster than any human with a manual.',
  },
  driveshaft: {
    how: 'Carries torque from the gearbox at the front to the differential at the rear. Universal or constant-velocity joints let it work at an angle as the suspension moves; it has to stay below its "whirling" speed, where it would start to bow and vibrate.',
    materials: 'Steel or aluminium tube; carbon-fibre propshafts are lighter and can be longer without whirling.',
    fact: 'In a crash, many carbon propshafts are designed to collapse lengthways instead of punching into the cabin.',
  },
  differential: {
    how: 'In a corner the outer wheel travels further than the inner one. The bevel gears inside the differential let the two wheels turn at different speeds while sharing the torque. A limited-slip diff (clutch, Torsen or electronic) limits that difference so an unloaded wheel cannot spin away the power.',
    materials: 'Hypoid ring and pinion gears of case-hardened steel, cast iron or aluminium housing, special hypoid gear oil.',
    fact: 'The final drive ratio (here about 3.5 : 1) multiplies torque one last time before the wheels; it is chosen together with tyre size to set the top speed in top gear.',
  },
  'half-shaft': {
    how: 'Short shafts from the diff to each wheel. A constant-velocity (CV) joint at each end keeps the rotation smooth even when the suspension moves and, at the front of a front-drive car, when the wheel steers.',
    materials: 'Induction-hardened steel bar; CV joints with steel balls in hardened races, packed with grease and sealed by rubber boots.',
    fact: 'A torn CV boot lets the grease out and grit in; the clicking noise when turning is the joint wearing out.',
  },

  // ---------------- exhaust ----------------
  'catalytic-converter': {
    how: 'A ceramic honeycomb with a huge surface area is coated with precious metals. At over 250 °C they convert carbon monoxide to CO₂, unburnt fuel to CO₂ and water, and nitrogen oxides back to nitrogen. Oxygen sensors before and after it keep the fuel mixture exactly right.',
    materials: 'Cordierite ceramic or metal foil substrate, platinum, palladium and rhodium washcoat, stainless steel shell. Petrol cars also gain a particulate filter (GPF).',
    fact: 'Stretched out flat, the inside surface of a catalytic converter would cover several football pitches.',
  },
  'exhaust-pipes': {
    how: 'Route the gas under the car. Flexible joints decouple the engine\'s movement, rubber hangers isolate vibration, and pipe diameter is a balance between low back-pressure and keeping gas speed up.',
    materials: 'Aluminised or stainless steel; titanium on lightweight performance systems.',
  },
  muffler: {
    how: 'Reduces noise by reflection (chambers that make pressure waves cancel each other) and absorption (perforated pipes wrapped in fibre packing). Active exhausts open a valve to bypass the silencer for more sound.',
    materials: 'Stainless steel shell, basalt or glass-fibre packing; titanium on lightweight systems.',
    fact: 'Some modern cars also play engine sound through the cabin speakers, because sound insulation and particulate filters make the real exhaust very quiet.',
  },

  // ---------------- fuel & electrical ----------------
  'fuel-tank': {
    how: 'An in-tank electric pump feeds fuel forward; a swirl pot keeps the pickup submerged in hard corners. Vapours go to a charcoal canister and are burned by the engine instead of escaping. Mounted ahead of the rear axle, inside the wheelbase, where it is safest in a crash.',
    materials: 'Multi-layer HDPE plastic (with a vapour barrier layer) moulded to fill odd spaces, or steel. Race cars use a rubber bladder inside a box.',
  },
  battery: {
    how: 'Six lead-acid cells of about 2.1 V in series make 12.6 V. It cranks the starter (hundreds of amps for a few seconds) and buffers the electrical system; the alternator recharges it.',
    materials: 'Lead and lead-dioxide plates in sulphuric acid, polypropylene case; AGM batteries hold the acid in glass mat. Lightweight lithium-iron-phosphate starter batteries in many supercars.',
    fact: 'Placing the battery in the boot rather than the engine bay is a cheap way to move weight towards the rear axle.',
  },

  // ---------------- chassis ----------------
  'crash-rails': {
    how: 'Box-section beams that fold up like a concertina in a frontal crash, turning the car\'s kinetic energy into bending of metal, so the cabin decelerates more gently and stays intact.',
    materials: 'High-strength or ultra-high-strength steel, or extruded aluminium, with designed trigger points where folding begins. Supercars use carbon crash structures that crush into fragments.',
    fact: 'A good crumple zone stretches a 50 km/h impact from a few milliseconds to about 70–100 ms, which cuts peak deceleration on the occupants many times over.',
  },
  'bumper-beam': {
    how: 'A cross beam behind the bumper cover spreads an impact across both crash rails. Bolt-on crash boxes behind it absorb small knocks and are cheap to replace.',
    materials: 'Roll-formed boron steel or aluminium extrusion; foam absorber in front for pedestrian protection.',
  },
  'front-subframe': {
    how: 'A separate frame bolted under the front of the body that carries the suspension arms, steering rack and often the engine. It can be assembled on the line as one module, and rubber bushes in its mounts filter noise from the road.',
    materials: 'Welded pressed steel or hollow-cast aluminium.',
  },
  'rear-subframe': {
    how: 'Carries the rear suspension and the differential, and isolates their noise and vibration from the cabin through bushings. Sports cars often bolt it solid for sharper response.',
    materials: 'Welded steel or cast and extruded aluminium.',
  },

  // ---------------- suspension & steering ----------------
  'anti-roll-bar': {
    how: 'A torsion bar linking the left and right wheels. In a corner the outer wheel pushes up and the inner drops, twisting the bar, which resists body roll. Making the front bar stiffer than the rear moves the balance towards understeer, and vice versa.',
    materials: 'Spring steel, solid or hollow (hollow saves weight for nearly the same stiffness). Active systems use an electric motor in the middle of the bar.',
    fact: 'Stiffness goes up with the fourth power of the bar diameter: a bar 10 % thicker is about 46 % stiffer.',
  },
  'steering-rack': {
    how: 'A pinion gear on the steering shaft moves a toothed rack sideways; tie rods at its ends push the steering arms. An electric motor adds assistance depending on speed, and the rack ratio sets how quickly the car turns per turn of the wheel.',
    materials: 'Steel rack and pinion in an aluminium housing, rubber bellows; brushless electric motor and torque sensor.',
    fact: 'Variable-ratio racks have teeth spaced differently in the middle and at the ends, so the steering is calm on the motorway but quick in tight turns.',
  },
  'steering-shaft': {
    how: 'Connects the steering wheel to the rack through universal joints, so it can route around the engine and pedals. It is designed to collapse in a crash so it cannot be pushed towards the driver.',
    materials: 'Steel tube and shaft with telescopic or mesh collapsible sections.',
  },
  'lower-control-arm': {
    how: 'Locates the bottom of the wheel and carries most of the cornering and braking loads into the subframe. Its geometry, together with the upper arm, sets how camber changes as the suspension moves.',
    materials: 'Forged or cast aluminium on performance cars, pressed steel on everyday cars. Rubber or polyurethane bushings, ball joint at the wheel end.',
  },
  'upper-control-arm': {
    how: 'With the lower arm it forms a double-wishbone: a shorter upper arm tilts the top of the tyre inwards as the wheel rises, keeping the tread flat on the road when the body rolls in a corner.',
    materials: 'Forged aluminium or steel; spherical joints on race cars.',
    fact: 'The Porsche 992 GT3 was the first road-going 911 with double wishbones at the front, a layout borrowed from its racing cars.',
  },
  'toe-link': {
    how: 'Controls toe angle, the direction the wheel points when seen from above. Rear suspension is often designed to toe in slightly under cornering load, which makes the car stable.',
    materials: 'Steel or aluminium rod with adjustable threaded ends for wheel alignment.',
  },
  coilover: {
    how: 'A coil spring holds the car up and stores the energy from bumps; the damper inside it turns motion into heat by forcing oil through small valves, so the spring does not keep bouncing. Adjustable versions change ride height and damping.',
    materials: 'Chrome-silicon spring steel, steel or aluminium damper body, nitrogen-charged oil. Adaptive dampers use solenoid valves or magnetorheological fluid that thickens in a magnetic field.',
    fact: 'Magnetorheological dampers can change their stiffness about 1,000 times a second.',
  },
  knuckle: {
    how: 'The upright that holds the wheel bearing. The control arms and the steering tie rod bolt to it, the brake caliper mounts to it, and at the front it pivots to steer.',
    materials: 'Cast or forged aluminium on performance cars, cast iron or steel on others.',
  },
  'wheel-hub': {
    how: 'A sealed double-row angular-contact ball bearing lets the wheel spin while carrying the car\'s weight and cornering loads. The wheel studs and an ABS sensor ring are part of the hub unit.',
    materials: 'Bearing steel (high-carbon chromium) races and balls, forged steel flange.',
  },

  // ---------------- brakes ----------------
  'brake-disc': {
    how: 'Brakes turn the car\'s motion into heat. The pads squeeze the disc and friction does the work; internal vanes pump air through the disc to cool it, and drilled or slotted faces clear gas and dust.',
    materials: 'Grey cast iron (absorbs heat well and is cheap), or carbon-ceramic (silicon carbide with carbon fibre) on supercars: about half the weight, almost no fade, and very long life.',
    fact: 'Stopping a 1,500 kg car from 200 km/h releases about 2.3 MJ of heat, enough to bring 7 litres of water to the boil.',
  },
  'brake-caliper': {
    how: 'Hydraulic pressure from the pedal pushes pistons that clamp the pads onto the disc. A fixed caliper has pistons on both sides (monobloc on performance cars); a floating caliper has pistons on one side and slides to pull the other pad in.',
    materials: 'Cast or forged aluminium (monobloc), cast iron on everyday cars. Pistons of steel, aluminium or phenolic resin; rubber seals that also pull the pistons back slightly.',
  },
  'brake-pads': {
    how: 'The sacrificial friction material. Grip rises with temperature until it reaches its operating window; above it the pads "fade". Wear sensors warn when the pad is nearly gone.',
    materials: 'Organic, semi-metallic or ceramic compounds bonded to a steel backing plate, with an anti-squeal shim.',
  },
  'brake-booster': {
    how: 'Multiplies the driver\'s pedal force. A vacuum booster uses the pressure difference across a diaphragm; modern cars often use an electric booster that can also brake on its own for collision avoidance and blend with regenerative braking.',
    materials: 'Pressed steel shell with a rubber diaphragm, or an electric motor with a ball screw.',
  },

  // ---------------- body ----------------
  'body-shell': {
    how: 'In a monocoque the skin, floor, pillars and roof together form one load-carrying structure. Torsional stiffness (resistance to twisting) matters most: a stiff shell lets the suspension do its job precisely and stops squeaks.',
    materials: 'Mix of mild, high-strength and press-hardened boron steels, aluminium castings and sheets, and on supercars a carbon-fibre tub with aluminium or carbon panels.',
    fact: 'A modern sports car body shell resists more than 30,000 Nm of twist per degree, several times stiffer than cars of the 1990s.',
  },
  door: {
    how: 'A door is a structural part: the side-impact beam inside spreads a side crash into the pillars and sill. Hinges at the front and a latch at the rear lock it into the body ring so it also stiffens the car.',
    materials: 'Steel or aluminium inner and outer panels, boron-steel impact beam; carbon fibre on many supercars.',
    fact: 'Butterfly and scissor doors on supercars are partly practical: high sills of a carbon tub make a normal door awkward to climb through.',
  },
  hood: {
    how: 'The latch holds it at the front and hinges at the windscreen keep it from flying open into the screen at speed. Many cars have "active" hinges that pop the hood up a few centimetres when a pedestrian is hit, to give a softer landing over the hard engine.',
    materials: 'Aluminium or steel skin over a stamped inner frame; carbon fibre on lightweight versions.',
  },
  'trunk-lid': {
    how: 'Gas struts hold it open; their gas pressure rises as they compress, so a heavy lid feels light. On mid- and rear-engined cars the luggage compartment may be at the front and the rear lid covers the engine.',
    materials: 'Steel, aluminium, or SMC / carbon composite (easy to mould into spoilers).',
  },
  wheel: {
    how: 'The tyre is the only contact with the road: four contact patches about the size of a postcard each. Unsprung mass (wheel, tyre, brake, hub) is what the springs cannot isolate, so a lighter wheel lets the tyre follow bumps better.',
    materials: 'Cast or flow-formed aluminium, forged aluminium or magnesium on performance cars, carbon fibre on a few hypercars. Tyres: natural and synthetic rubber, silica, steel belts and nylon or aramid plies.',
    fact: 'A tyre\'s load index and speed rating are on its sidewall: "97Y" means 730 kg per tyre at up to 300 km/h.',
  },
};
