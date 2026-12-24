/**
 * What each car's inspector parts are really like, beyond the numbers in
 * powertrains.js. powertrainFor() merges a car's entry into its spec, so the
 * mechanical builders and describe.js read these as spec.<field>.
 *
 * Only state what is known. A missing field means "the text makes no claim"
 * (see describe.js), never "guess".
 *
 *   type        'road' (default) | 'rally' | 'gt' (GT race car) | 'proto' (Le Mans
 *               prototype) | 'f1'
 *   steer       'none' | 'hyd' | 'eh' (electro-hydraulic) | 'elec'
 *   fuel        'carb' | 'mech' (mechanical injection) | 'efi' | 'varies'
 *               (missing: electronic from 1990, otherwise "fuel injection")
 *   ign         'dist' (distributor). Missing: one coil per cylinder from 2000 on
 *   plugs       spark plugs per cylinder, when not 1
 *   diff        'ediff' (electronic limited-slip) | 'lsd' (mechanical) | 'open'
 *   hub         'centre' (single centre-lock nut) | 'bolts'
 *   cat         'none' | 'market' (depends on where it was sold) | 'unknown'
 *   ac          false: no air conditioning compressor
 *   servo       false: no brake booster
 *   silencer    false: open exhaust pipes
 *   stressed    true: the engine is a structural part of the chassis
 *   rearAxle    'live' | 'swing' (what the 'trailing' rear suspension really is)
 *   awdLink     what shares the drive between the axles (four-wheel drive with a propshaft)
 *   tank        'front' | 'sills' | 'sides' (of the engine): somewhere other than the layout suggests
 *   carbs       number of carburettors
 *   steerType   steering box type, on the old cars that had no steering rack
 *   carbonDiscs true: carbon-carbon racing brakes
 *   hubBolts    wheel studs, when not 5
 *   bars        false: no anti-roll bars (hydraulically linked suspension)
 *   leaf        true: leaf springs on the live rear axle
 *   cant        degrees an inline engine leans to the left (its intake then sits on the right)
 *   airBarrels  true: air-cooled cylinders under water-cooled heads
 *   twin        'rear' | 'all': two spring and damper units per wheel
 *   shaftLink   true: the driveshaft is the upper link of the rear suspension
 *
 * powertrains.js has to give every car a value for some details so that the
 * model can be drawn. The cards only state those for the cars listed in SOURCED
 * below, where a source gave the value for that car.
 */

const F1 = { type: 'f1', steer: 'hyd', fuel: 'efi', diff: 'ediff', hub: 'centre', cat: 'none', ac: false, servo: false, silencer: false, stressed: true };
const PROTO = { type: 'proto', hub: 'centre', ac: false, servo: false };
const OLD_PROTO = { ...PROTO, cat: 'none', silencer: false };
const RALLY = { type: 'rally', ac: false };
const GROUP_B = { ...RALLY, cat: 'none' };

export const PART_FACTS = {
  'porsche-911-gt3': { steer: 'elec', diff: 'ediff', hub: 'centre' },
  'porsche-930-turbo': { steer: 'none', fuel: 'mech', ign: 'dist', cat: 'market' },
  'porsche-carrera-gt': { steer: 'hyd', diff: 'lsd', hub: 'centre' },
  'porsche-918-spyder': { steer: 'elec', diff: 'ediff', hub: 'centre' },
  'porsche-718-cayman-gt4': { steer: 'elec', diff: 'lsd' },

  'ferrari-250-gto': { steerType: 'worm and peg', leaf: true, carbs: 6, steer: 'none', fuel: 'carb', ign: 'dist', hub: 'centre', cat: 'none', ac: false, rearAxle: 'live' },
  'ferrari-testarossa': { steer: 'none', fuel: 'mech', cat: 'market' },
  'ferrari-f40': { steer: 'none', fuel: 'efi', hub: 'centre', cat: 'market', servo: false },
  'ferrari-enzo': { hub: 'centre' },
  'ferrari-laferrari': { diff: 'ediff' },
  'ferrari-458-italia': { steer: 'hyd', diff: 'ediff', hub: 'bolts' },
  'ferrari-488-pista': { diff: 'ediff', hub: 'bolts' },
  'ferrari-f8-tributo': { diff: 'ediff', hub: 'bolts' },
  'ferrari-296-gtb': { diff: 'ediff', hub: 'bolts' },
  'ferrari-sf90': { diff: 'ediff', hub: 'bolts' },
  'ferrari-sf90-xx': { diff: 'ediff' },

  'lamborghini-miura': { carbs: 4, steer: 'none', fuel: 'carb', ign: 'dist', cat: 'none', ac: false, tank: 'front' },
  'lamborghini-countach': { carbs: 6, steer: 'none', fuel: 'carb', ign: 'dist', cat: 'market' },
  'lamborghini-murcielago': { steer: 'hyd', diff: 'lsd', awdLink: 'A viscous coupling' },
  'lamborghini-aventador-svj': { diff: 'lsd', awdLink: 'An electronically controlled multi-plate clutch' },
  'lamborghini-centenario': { hub: 'centre', awdLink: 'An electronically controlled multi-plate clutch' },
  'lamborghini-huracan-sto': { diff: 'lsd', hub: 'centre' },
  'lamborghini-revuelto': {},

  'mclaren-720s-spider': { steer: 'eh', diff: 'open', bars: false },
  'mclaren-765lt': { steer: 'eh', diff: 'open', bars: false },
  'mclaren-p1': { steer: 'eh', diff: 'open', hub: 'centre', bars: false },
  'mclaren-senna': { steer: 'eh', diff: 'open', hub: 'centre', bars: false },
  'mclaren-artura': { steer: 'eh', diff: 'ediff' },

  'ford-mustang-shelby-gt500': { steer: 'elec', diff: 'lsd', hub: 'bolts' },
  'ford-gt': { steer: 'hyd', hub: 'bolts' },
  'dodge-viper-srt': { steer: 'hyd', diff: 'lsd', hub: 'bolts' },
  'dodge-challenger-hellcat': { steer: 'hyd', diff: 'lsd', hub: 'bolts', plugs: 2 },
  'chevrolet-camaro-zl1': { steer: 'elec', diff: 'ediff', hub: 'bolts' },
  'chevrolet-corvette-c8': { steer: 'elec', diff: 'ediff', hub: 'bolts' },

  'aston-martin-db5': { carbs: 3, steer: 'none', fuel: 'carb', ign: 'dist', hub: 'centre', cat: 'none', ac: false, rearAxle: 'live' },
  'aston-martin-v8-vantage-s': { steer: 'hyd', diff: 'lsd', hub: 'bolts' },
  'aston-martin-v12-vantage': { steer: 'elec', diff: 'ediff' },
  'aston-martin-valkyrie': { carbonDiscs: true, hub: 'centre', stressed: true, ac: false },
  'aston-martin-valhalla': { diff: 'ediff' },

  'audi-r8': { steer: 'elec', diff: 'lsd', hub: 'bolts', awdLink: 'An electronically controlled multi-plate clutch' },
  'bmw-m1': { steer: 'none', fuel: 'mech', cat: 'none' },
  'bmw-m3-e46-csl': { steer: 'hyd', diff: 'lsd', hub: 'bolts' },
  'bmw-m4-csl': { steer: 'elec', diff: 'ediff', hub: 'bolts' },
  'bmw-i8': { steer: 'elec' },

  'rimac-nevera': { steer: 'elec' },
  'lotus-evija': {},
  'tesla-roadster': {},
  'lotus-emira': { steer: 'hyd' },

  'bugatti-veyron': { awdLink: 'An electronically controlled multi-plate clutch' },
  'bugatti-chiron': { awdLink: 'An electronically controlled multi-plate clutch' },
  'bugatti-divo': { awdLink: 'An electronically controlled multi-plate clutch' },
  'koenigsegg-agera-r': { hub: 'centre' },
  'koenigsegg-one1': { hub: 'centre' },
  'koenigsegg-jesko': { hub: 'centre' },
  'koenigsegg-regera': {},
  'pagani-zonda-c12': { hub: 'centre' },
  'pagani-huayra': {},
  'pagani-utopia': {},
  'mercedes-300sl': { steerType: 'recirculating ball', cant: 50, steer: 'none', fuel: 'mech', ign: 'dist', cat: 'none', ac: false, rearAxle: 'swing' },
  'mercedes-sls-amg': { steer: 'hyd', diff: 'lsd' },
  'mercedes-amg-gt-black-series': { steer: 'elec', diff: 'ediff' },
  'mercedes-amg-one': {},

  'toyota-ae86': { hubBolts: 4, fuel: 'efi', ign: 'dist', hub: 'bolts', rearAxle: 'live' },
  'toyota-supra-mk4': { steer: 'hyd', diff: 'lsd', hub: 'bolts' },
  'toyota-gr-supra': { steer: 'elec', diff: 'ediff', hub: 'bolts' },
  'lexus-lfa': { diff: 'lsd' },
  'nissan-gtr-nismo': { steer: 'hyd', diff: 'lsd', hub: 'bolts', awdLink: 'The ATTESA E-TS multi-plate clutch' },
  'nissan-350z': { steer: 'hyd', diff: 'lsd', hub: 'bolts' },
  'nissan-silvia-s15': { steer: 'hyd', diff: 'lsd', hub: 'bolts' },
  'nissan-skyline-r34': { steer: 'hyd', diff: 'ediff', hub: 'bolts', awdLink: 'The ATTESA E-TS multi-plate clutch' },
  'honda-s2000': { steer: 'elec', diff: 'lsd', hub: 'bolts' },
  'honda-nsx': { steer: 'elec', hub: 'bolts' },
  'mazda-rx7': { steer: 'hyd', diff: 'lsd', hub: 'bolts', plugs: 2 },
  'mitsubishi-lancer-evo-ix': { steer: 'hyd', diff: 'ediff', hub: 'bolts', awdLink: 'An active centre differential (ACD)' },
  'subaru-impreza-wrx-sti': { steer: 'hyd', diff: 'lsd', hub: 'bolts', awdLink: 'A driver-adjustable centre differential (DCCD)' },
  'lancia-delta-integrale': { steer: 'hyd', fuel: 'efi', diff: 'lsd', hub: 'bolts', awdLink: 'A centre differential (epicyclic, with a viscous coupling)' },

  'audi-sport-quattro-s1': { ...GROUP_B, steer: 'hyd' },
  'lancia-stratos': { ...GROUP_B, carbs: 3, steer: 'none', fuel: 'carb', ign: 'dist' },
  'lancia-037': { ...GROUP_B, fuel: 'varies' },
  'peugeot-205-t16': { ...GROUP_B },
  'ford-rs200': { ...GROUP_B, servo: false },
  'subaru-impreza-wrc': { ...RALLY, steer: 'hyd' },
  'toyota-gr-yaris-wrc': { ...RALLY, fuel: 'efi', diff: 'lsd' },

  'porsche-917k': { ...OLD_PROTO, steer: 'none', fuel: 'mech', ign: 'dist', plugs: 2 },
  'porsche-962c': { ...OLD_PROTO, fuel: 'efi' },
  'ford-gt40-mk2': { ...OLD_PROTO, carbs: 1, steer: 'none', fuel: 'carb', ign: 'dist', tank: 'sills' },
  'mazda-787b': { ...OLD_PROTO, carbonDiscs: true, fuel: 'efi', plugs: 3 },
  'jaguar-xjr-9': { ...OLD_PROTO, fuel: 'efi' },
  'mclaren-f1-gtr': { type: 'gt', steer: 'none', fuel: 'efi', hub: 'centre', cat: 'unknown', ac: false, servo: false },
  'mercedes-clk-gtr': { type: 'gt', carbonDiscs: true, hub: 'centre', cat: 'unknown' },
  'ferrari-499p': { ...PROTO, carbonDiscs: true, fuel: 'efi', cat: 'unknown' },
  'porsche-963': { ...PROTO, carbonDiscs: true, fuel: 'efi', cat: 'unknown', stressed: true },

  'ferrari-sf23': { ...F1 },
  'mclaren-mcl60': { ...F1 },
  'mercedes-w14': { ...F1 },
  'redbull-rb19': { ...F1 },
  'ferrari-f2004': { ...F1 },
  'mclaren-mp4-4': { ...F1, steer: 'none', diff: undefined },
  'ferrari-f50': { tank: 'sides', steer: 'none', servo: false, fuel: 'efi', diff: 'lsd', hub: 'centre', stressed: true },
  'porsche-959': { airBarrels: true, twin: 'all', steer: 'hyd', fuel: 'efi', diff: 'ediff', hub: 'centre', awdLink: 'An electronically controlled multi-plate clutch' },
  'lamborghini-diablo': { twin: 'rear', steer: 'hyd', fuel: 'efi', diff: 'lsd', awdLink: 'A viscous coupling' },
  'jaguar-xj220': { steer: 'none', fuel: 'efi', diff: 'lsd', hub: 'bolts' },
  'jaguar-e-type': { twin: 'rear', shaftLink: true, carbs: 3, steer: 'none', fuel: 'carb', ign: 'dist', hub: 'centre', cat: 'none', ac: false },
  'shelby-cobra-427': { carbs: 2, steer: 'none', fuel: 'carb', ign: 'dist', hub: 'centre', cat: 'none', ac: false, diff: 'lsd' },
  'chevrolet-corvette-c7-z06': { steer: 'elec', diff: 'ediff', hub: 'bolts' },
  'maserati-mc20': { plugs: 2, diff: 'lsd', hub: 'bolts' },
  'alfa-romeo-8c': { diff: 'lsd', hub: 'bolts' },
  'alpine-a110': { steer: 'elec', diff: 'open', hub: 'bolts' },
};

// Car ids per detail: a source gave this car's value.
const SOURCED = {
  discF: `
    porsche-911-gt3 porsche-930-turbo porsche-carrera-gt porsche-918-spyder porsche-718-cayman-gt4
    porsche-959 ferrari-testarossa ferrari-f40 ferrari-enzo ferrari-f50 ferrari-laferrari
    ferrari-458-italia ferrari-488-pista ferrari-f8-tributo ferrari-296-gtb ferrari-sf90
    ferrari-sf90-xx lamborghini-countach lamborghini-diablo lamborghini-murcielago
    lamborghini-aventador-svj lamborghini-centenario lamborghini-huracan-sto lamborghini-revuelto
    mclaren-720s-spider mclaren-765lt mclaren-p1 mclaren-senna mclaren-artura
    ford-mustang-shelby-gt500 ford-gt ford-rs200 dodge-viper-srt dodge-challenger-hellcat
    chevrolet-camaro-zl1 chevrolet-corvette-c7-z06 chevrolet-corvette-c8 aston-martin-db5
    aston-martin-v8-vantage-s aston-martin-v12-vantage aston-martin-valhalla jaguar-e-type
    jaguar-xj220 audi-r8 bmw-m1 bmw-m3-e46-csl bmw-m4-csl bmw-i8 rimac-nevera lotus-evija lotus-emira
    maserati-mc20 alfa-romeo-8c alpine-a110 bugatti-veyron bugatti-chiron bugatti-divo
    koenigsegg-agera-r koenigsegg-one1 koenigsegg-jesko koenigsegg-regera pagani-zonda-c12
    pagani-huayra pagani-utopia mercedes-300sl mercedes-sls-amg mercedes-amg-gt-black-series
    mercedes-amg-one mercedes-clk-gtr toyota-supra-mk4 toyota-gr-supra lexus-lfa nissan-gtr-nismo
    nissan-350z nissan-silvia-s15 nissan-skyline-r34 honda-s2000 honda-nsx mazda-rx7 mazda-787b
    mitsubishi-lancer-evo-ix subaru-impreza-wrx-sti lancia-delta-integrale lancia-037 mclaren-f1-gtr
    ferrari-499p porsche-963 ferrari-sf23 mclaren-mcl60 mercedes-w14 redbull-rb19`,
  discR: `
    porsche-911-gt3 porsche-930-turbo porsche-carrera-gt porsche-918-spyder porsche-718-cayman-gt4
    porsche-959 ferrari-testarossa ferrari-f40 ferrari-laferrari ferrari-458-italia ferrari-488-pista
    ferrari-f8-tributo ferrari-296-gtb ferrari-sf90 ferrari-sf90-xx lamborghini-countach
    lamborghini-diablo lamborghini-murcielago lamborghini-aventador-svj lamborghini-centenario
    lamborghini-huracan-sto lamborghini-revuelto mclaren-720s-spider mclaren-765lt mclaren-p1
    mclaren-senna mclaren-artura ford-gt ford-rs200 dodge-viper-srt dodge-challenger-hellcat
    chevrolet-corvette-c7-z06 aston-martin-db5 aston-martin-v12-vantage aston-martin-valhalla
    jaguar-e-type jaguar-xj220 audi-r8 bmw-m1 bmw-m4-csl bmw-i8 rimac-nevera lotus-evija lotus-emira
    maserati-mc20 alfa-romeo-8c alpine-a110 bugatti-veyron bugatti-chiron bugatti-divo
    koenigsegg-agera-r koenigsegg-one1 koenigsegg-jesko koenigsegg-regera pagani-zonda-c12
    pagani-huayra pagani-utopia mercedes-300sl mercedes-sls-amg mercedes-amg-gt-black-series
    mercedes-amg-one mercedes-clk-gtr toyota-supra-mk4 toyota-gr-supra lexus-lfa nissan-gtr-nismo
    nissan-350z nissan-silvia-s15 nissan-skyline-r34 honda-s2000 honda-nsx mazda-rx7 mazda-787b
    mitsubishi-lancer-evo-ix subaru-impreza-wrx-sti lancia-delta-integrale lancia-037 mclaren-f1-gtr
    ferrari-499p porsche-963 ferrari-sf23 mclaren-mcl60 mercedes-w14 redbull-rb19`,
  pistonF: `
    porsche-911-gt3 porsche-918-spyder lamborghini-revuelto lamborghini-centenario lamborghini-diablo
    aston-martin-v8-vantage-s nissan-gtr-nismo lexus-lfa honda-nsx mercedes-amg-one
    mercedes-amg-gt-black-series mercedes-sls-amg pagani-huayra pagani-utopia koenigsegg-regera
    koenigsegg-one1 koenigsegg-agera-r koenigsegg-jesko ford-gt bugatti-veyron mclaren-f1-gtr
    ferrari-f50 jaguar-xj220 chevrolet-corvette-c7-z06 nissan-350z nissan-skyline-r34
    subaru-impreza-wrx-sti mitsubishi-lancer-evo-ix lotus-emira ford-mustang-shelby-gt500
    lancia-delta-integrale mercedes-clk-gtr ferrari-499p porsche-963 mclaren-mcl60
    chevrolet-camaro-zl1 nissan-silvia-s15`,
  pistonR: `
    porsche-911-gt3 porsche-918-spyder lamborghini-revuelto lamborghini-centenario lamborghini-diablo
    aston-martin-v8-vantage-s nissan-gtr-nismo lexus-lfa honda-nsx mercedes-amg-one
    mercedes-amg-gt-black-series mercedes-sls-amg pagani-huayra pagani-utopia koenigsegg-regera
    koenigsegg-one1 koenigsegg-agera-r koenigsegg-jesko ford-gt bugatti-veyron mclaren-f1-gtr
    ferrari-f50 jaguar-xj220 chevrolet-corvette-c7-z06 nissan-350z nissan-skyline-r34
    subaru-impreza-wrx-sti mitsubishi-lancer-evo-ix lotus-emira`,
};
const SOURCED_SETS = Object.entries(SOURCED).map(([k, v]) => [k, new Set(v.trim().split(/\s+/))]);

/** The details of this car that the cards may state: a Set of SOURCED keys. */
export const sourcedFor = (id) => new Set(SOURCED_SETS.filter(([, ids]) => ids.has(id)).map(([k]) => k));
