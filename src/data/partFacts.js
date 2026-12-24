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
 *   steer       'none' | 'hyd' | 'eh' (electro-hydraulic) | 'elec' | 'power' (assisted,
 *               type not known)
 *   fuel        'carb' | 'mech' (mechanical injection) | 'efi' | 'varies'
 *               (missing: electronic from 1990, otherwise "fuel injection")
 *   ign         'dist' (distributor). Missing: one coil per cylinder from 2000 on
 *   plugs       spark plugs per cylinder, when not 1
 *   diff        'ediff' (electronic limited-slip) | 'lsd' (mechanical) | 'limited'
 *               (limited-slip, kind not known) | 'open'
 *   hub         'centre' (single centre-lock nut) | 'bolts'
 *   cat         'none' | 'market' (depends on where it was sold) | 'unknown'
 *   ac          false: no air conditioning compressor
 *   servo       false: no brake booster
 *   silencer    false: open exhaust pipes
 *   stressed    true: the engine is a structural part of the chassis
 *   rearAxle    'live' | 'swing' (what the 'trailing' rear suspension really is)
 *   awdLink     what shares the drive between the axles (four-wheel drive with a propshaft)
 *   tank        'front' | 'sills' | 'sides' (of the engine) | 'chassis' (built into the tub):
 *               somewhere other than the layout suggests
 *   carbs       number of carburettors
 *   steerType   steering box type ('box': kind not known), on cars with no steering rack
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

const F1 = { type: 'f1', steer: 'hyd', fuel: 'efi', hub: 'centre', cat: 'none', ac: false, servo: false, silencer: false, stressed: true };
const PROTO = { type: 'proto', hub: 'centre', ac: false };
const OLD_PROTO = { ...PROTO, cat: 'none', silencer: false };
const RALLY = { type: 'rally', ac: false };
const GROUP_B = { ...RALLY, cat: 'none' };

export const PART_FACTS = {
  'porsche-911-gt3': { steer: 'elec', diff: 'ediff', hub: 'centre' },
  'porsche-930-turbo': { fuel: 'mech', ign: 'dist', cat: 'market' },
  'porsche-carrera-gt': { hub: 'centre' },
  'porsche-918-spyder': { steer: 'elec', diff: 'ediff', hub: 'centre' },
  'porsche-718-cayman-gt4': { steer: 'elec', diff: 'lsd', tank: 'front' },

  'ferrari-250-gto': { steerType: 'box', leaf: true, carbs: 6, fuel: 'carb', ign: 'dist', hub: 'centre', cat: 'none', ac: false, rearAxle: 'live' },
  'ferrari-testarossa': { fuel: 'mech', cat: 'market' },
  'ferrari-f40': { steer: 'none', fuel: 'efi', hub: 'centre', cat: 'market', servo: false },
  'ferrari-enzo': { hub: 'centre' },
  'ferrari-laferrari': { diff: 'ediff' },
  'ferrari-458-italia': { diff: 'ediff' },
  'ferrari-488-pista': { diff: 'ediff' },
  'ferrari-f8-tributo': {},
  'ferrari-296-gtb': { steer: 'elec' },
  'ferrari-sf90': {},
  'ferrari-sf90-xx': {},

  'lamborghini-miura': { carbs: 4, fuel: 'carb', ign: 'dist', cat: 'none', ac: false, tank: 'front' },
  'lamborghini-countach': { carbs: 6, fuel: 'carb', ign: 'dist', cat: 'market' },
  'lamborghini-murcielago': { steer: 'hyd', diff: 'lsd', awdLink: 'A viscous coupling' },
  'lamborghini-aventador-svj': { steer: 'hyd', awdLink: 'An electronically controlled multi-plate clutch' },
  'lamborghini-centenario': { steer: 'hyd', hub: 'centre', awdLink: 'An electronically controlled multi-plate clutch' },
  'lamborghini-huracan-sto': { steer: 'elec', diff: 'lsd' },
  'lamborghini-revuelto': { steer: 'elec' },

  'mclaren-720s-spider': { steer: 'eh', diff: 'open', bars: false },
  'mclaren-765lt': { steer: 'eh', diff: 'open', bars: false },
  'mclaren-p1': { diff: 'open', hub: 'bolts', bars: false },
  'mclaren-senna': { steer: 'eh', diff: 'open', hub: 'centre', bars: false },
  'mclaren-artura': { steer: 'eh', diff: 'ediff' },

  'ford-mustang-shelby-gt500': { steer: 'elec' },
  'ford-gt': { steer: 'hyd', diff: 'lsd' },
  'dodge-viper-srt': {},
  'dodge-challenger-hellcat': { plugs: 2 },
  'chevrolet-camaro-zl1': { steer: 'elec', hub: 'bolts' },
  'chevrolet-corvette-c8': { steer: 'elec', diff: 'ediff' },

  'aston-martin-db5': { carbs: 3, fuel: 'carb', ign: 'dist', hub: 'centre', cat: 'none', ac: false, rearAxle: 'live' },
  'aston-martin-v8-vantage-s': {},
  'aston-martin-v12-vantage': { steer: 'elec' },
  'aston-martin-valkyrie': { carbonDiscs: true, hub: 'centre', stressed: true, ac: false },
  'aston-martin-valhalla': { steer: 'elec', diff: 'ediff' },

  'audi-r8': { steer: 'elec' },
  'bmw-m1': { steer: 'none', diff: 'lsd', fuel: 'mech', cat: 'none' },
  'bmw-m3-e46-csl': { steer: 'hyd', diff: 'lsd' },
  'bmw-m4-csl': { steer: 'elec', diff: 'ediff' },
  'bmw-i8': { steer: 'elec' },

  'rimac-nevera': { steer: 'elec' },
  'lotus-evija': {},
  'tesla-roadster': {},
  'lotus-emira': { steer: 'hyd', diff: 'lsd' },

  'bugatti-veyron': { awdLink: 'An electronically controlled multi-plate clutch' },
  'bugatti-chiron': { steer: 'elec', awdLink: 'An electronically controlled multi-plate clutch' },
  'bugatti-divo': { steer: 'elec' },
  'koenigsegg-agera-r': { steer: 'eh', diff: 'ediff', hub: 'centre', tank: 'chassis' },
  'koenigsegg-one1': { steer: 'eh', diff: 'ediff', hub: 'centre', tank: 'chassis' },
  'koenigsegg-jesko': { steer: 'power', diff: 'ediff', hub: 'centre', tank: 'chassis' },
  'koenigsegg-regera': { steer: 'power', hub: 'centre', tank: 'chassis' },
  'pagani-zonda-c12': { hub: 'centre' },
  'pagani-huayra': {},
  'pagani-utopia': { diff: 'ediff' },
  'mercedes-300sl': { steerType: 'recirculating ball', cant: 50, fuel: 'mech', ign: 'dist', cat: 'none', ac: false, rearAxle: 'swing' },
  'mercedes-sls-amg': { steer: 'hyd', diff: 'lsd' },
  'mercedes-amg-gt-black-series': { diff: 'ediff' },
  'mercedes-amg-one': { hub: 'centre' },

  'toyota-ae86': { hubBolts: 4, fuel: 'efi', ign: 'dist', hub: 'bolts', rearAxle: 'live' },
  'toyota-supra-mk4': { steer: 'hyd' },
  'toyota-gr-supra': { steer: 'elec', diff: 'limited' },
  'lexus-lfa': { steer: 'elec', diff: 'lsd' },
  'nissan-gtr-nismo': { steer: 'hyd', diff: 'lsd', awdLink: 'The ATTESA E-TS multi-plate clutch' },
  'nissan-350z': { diff: 'lsd' },
  'nissan-silvia-s15': { steer: 'hyd' },
  'nissan-skyline-r34': { steer: 'hyd', diff: 'ediff', awdLink: 'The ATTESA E-TS multi-plate clutch' },
  'honda-s2000': { steer: 'elec', diff: 'lsd', hub: 'bolts' },
  'honda-nsx': { steer: 'elec' },
  'mazda-rx7': { steer: 'hyd', plugs: 2 },
  'mitsubishi-lancer-evo-ix': { steer: 'hyd', diff: 'ediff', awdLink: 'An active centre differential (ACD)' },
  'subaru-impreza-wrx-sti': { steer: 'hyd', diff: 'lsd', awdLink: 'A driver-adjustable centre differential (DCCD)' },
  'lancia-delta-integrale': { steer: 'hyd', fuel: 'efi', diff: 'lsd', hub: 'bolts', awdLink: 'A centre differential (epicyclic, with a viscous coupling)' },

  'audi-sport-quattro-s1': { ...GROUP_B },
  'lancia-stratos': { ...GROUP_B, carbs: 3, fuel: 'carb', ign: 'dist' },
  'lancia-037': { ...GROUP_B, fuel: 'varies', diff: 'lsd' },
  'peugeot-205-t16': { ...GROUP_B },
  'ford-rs200': { ...GROUP_B, servo: false },
  'subaru-impreza-wrc': { ...RALLY },
  'toyota-gr-yaris-wrc': { ...RALLY, fuel: 'efi', diff: 'lsd', steer: 'hyd' },

  'porsche-917k': { ...OLD_PROTO, fuel: 'mech', ign: 'dist', plugs: 2 },
  'porsche-962c': { ...OLD_PROTO, fuel: 'efi' },
  'ford-gt40-mk2': { ...OLD_PROTO, carbs: 1, fuel: 'carb', ign: 'dist', tank: 'sills' },
  'mazda-787b': { ...OLD_PROTO, carbonDiscs: true, fuel: 'efi', plugs: 3 },
  'jaguar-xjr-9': { ...OLD_PROTO, steer: 'power', fuel: 'efi' },
  'mclaren-f1-gtr': { type: 'gt', fuel: 'efi', hub: 'centre', cat: 'unknown', ac: false, servo: false },
  'mercedes-clk-gtr': { type: 'gt', carbonDiscs: true, hub: 'centre', cat: 'unknown' },
  'ferrari-499p': { ...PROTO, carbonDiscs: true, fuel: 'efi', cat: 'unknown' },
  'porsche-963': { ...PROTO, carbonDiscs: true, steer: 'power', fuel: 'efi', cat: 'unknown', stressed: true },

  'ferrari-sf23': { ...F1 },
  'mclaren-mcl60': { ...F1, diff: 'limited' },
  'mercedes-w14': { ...F1 },
  'redbull-rb19': { ...F1 },
  'ferrari-f2004': { ...F1, diff: 'limited' },
  'mclaren-mp4-4': { ...F1, steer: undefined },
  'ferrari-f50': { tank: 'sides', steer: 'none', servo: false, fuel: 'efi', diff: 'lsd', hub: 'centre', stressed: true },
  'porsche-959': { airBarrels: true, twin: 'all', steer: 'hyd', fuel: 'efi', diff: 'ediff', hub: 'centre', awdLink: 'An electronically controlled multi-plate clutch' },
  'lamborghini-diablo': { twin: 'rear', steer: 'hyd', fuel: 'efi', awdLink: 'A viscous coupling' },
  'jaguar-xj220': { steer: 'none', fuel: 'efi', diff: 'lsd', servo: false },
  'jaguar-e-type': { twin: 'rear', shaftLink: true, carbs: 3, fuel: 'carb', ign: 'dist', hub: 'centre', cat: 'none', ac: false },
  'shelby-cobra-427': { carbs: 2, fuel: 'carb', ign: 'dist', hub: 'centre', cat: 'none', ac: false },
  'chevrolet-corvette-c7-z06': { steer: 'elec', diff: 'ediff' },
  'maserati-mc20': { steer: 'elec', plugs: 2, diff: 'limited' },
  'alfa-romeo-8c': { diff: 'lsd' },
  'alpine-a110': { steer: 'elec', tank: 'front' },
};

// Car ids per detail: a source gave this car's value.
const SOURCED = {
  bore: `
    porsche-911-gt3 ferrari-sf90 ferrari-f40 ferrari-laferrari lamborghini-revuelto
    lamborghini-centenario mclaren-720s-spider mclaren-p1 mclaren-senna ford-mustang-shelby-gt500
    dodge-viper-srt aston-martin-v8-vantage-s audi-r8 bmw-m4-csl porsche-930-turbo
    porsche-carrera-gt bugatti-chiron nissan-gtr-nismo koenigsegg-one1 pagani-zonda-c12
    toyota-supra-mk4 toyota-gr-supra chevrolet-corvette-c8 aston-martin-v12-vantage
    koenigsegg-jesko pagani-huayra ferrari-sf90-xx chevrolet-camaro-zl1 ford-gt
    dodge-challenger-hellcat honda-nsx mitsubishi-lancer-evo-ix lexus-lfa toyota-ae86
    ferrari-296-gtb ferrari-488-pista bmw-m3-e46-csl lamborghini-huracan-sto lamborghini-countach
    lamborghini-miura ferrari-250-gto ferrari-testarossa bmw-m1 lotus-emira
    mercedes-amg-gt-black-series mercedes-300sl aston-martin-db5 lamborghini-murcielago
    nissan-silvia-s15 subaru-impreza-wrx-sti honda-s2000 nissan-350z nissan-skyline-r34
    bugatti-veyron ferrari-enzo porsche-918-spyder lamborghini-aventador-svj mclaren-765lt
    mercedes-amg-one koenigsegg-agera-r ferrari-f8-tributo mclaren-artura koenigsegg-regera
    bugatti-divo porsche-718-cayman-gt4 aston-martin-valhalla pagani-utopia ferrari-458-italia
    mercedes-sls-amg bmw-i8 audi-sport-quattro-s1 lancia-delta-integrale lancia-stratos lancia-037
    peugeot-205-t16 ford-rs200 toyota-gr-yaris-wrc subaru-impreza-wrc porsche-917k ford-gt40-mk2
    mclaren-f1-gtr mercedes-clk-gtr porsche-963 jaguar-xjr-9 ferrari-sf23 mclaren-mcl60
    mercedes-w14 redbull-rb19 ferrari-f2004 mclaren-mp4-4 ferrari-f50 porsche-959
    lamborghini-diablo jaguar-xj220 jaguar-e-type shelby-cobra-427 chevrolet-corvette-c7-z06
    maserati-mc20 alfa-romeo-8c alpine-a110`,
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
    ferrari-499p porsche-963 ferrari-sf23 mclaren-mcl60 mercedes-w14 redbull-rb19 toyota-gr-yaris-wrc`,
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
    ferrari-499p porsche-963 ferrari-sf23 mclaren-mcl60 mercedes-w14 redbull-rb19 toyota-gr-yaris-wrc`,
  pistonF: `
    porsche-911-gt3 porsche-918-spyder lamborghini-revuelto lamborghini-centenario mclaren-senna lamborghini-diablo
    aston-martin-v8-vantage-s nissan-gtr-nismo lexus-lfa honda-nsx mercedes-amg-one
    mercedes-amg-gt-black-series mercedes-sls-amg pagani-huayra pagani-utopia koenigsegg-regera
    koenigsegg-one1 koenigsegg-agera-r koenigsegg-jesko ford-gt bugatti-veyron mclaren-f1-gtr
    ferrari-f50 jaguar-xj220 chevrolet-corvette-c7-z06 nissan-350z nissan-skyline-r34
    subaru-impreza-wrx-sti mitsubishi-lancer-evo-ix lotus-emira ford-mustang-shelby-gt500
    lancia-delta-integrale mercedes-clk-gtr ferrari-499p porsche-963 mclaren-mcl60
    chevrolet-camaro-zl1 nissan-silvia-s15`,
  pistonR: `
    porsche-911-gt3 porsche-918-spyder lamborghini-revuelto lamborghini-centenario mclaren-senna lamborghini-diablo
    aston-martin-v8-vantage-s nissan-gtr-nismo lexus-lfa honda-nsx mercedes-amg-one
    mercedes-amg-gt-black-series mercedes-sls-amg pagani-huayra pagani-utopia koenigsegg-regera
    koenigsegg-one1 koenigsegg-agera-r koenigsegg-jesko ford-gt bugatti-veyron mclaren-f1-gtr
    ferrari-f50 jaguar-xj220 chevrolet-corvette-c7-z06 nissan-350z nissan-skyline-r34
    subaru-impreza-wrx-sti mitsubishi-lancer-evo-ix lotus-emira`,
  hub: `
    porsche-911-gt3 porsche-carrera-gt porsche-918-spyder ferrari-250-gto ferrari-f40 ferrari-f50
    ferrari-enzo lamborghini-centenario mclaren-p1 mclaren-senna chevrolet-camaro-zl1
    aston-martin-db5 aston-martin-valkyrie jaguar-e-type shelby-cobra-427 honda-s2000
    lancia-delta-integrale koenigsegg-agera-r koenigsegg-one1 koenigsegg-jesko koenigsegg-regera
    mercedes-amg-one mercedes-clk-gtr mclaren-f1-gtr ferrari-499p porsche-963 porsche-917k
    porsche-962c ford-gt40-mk2 mazda-787b jaguar-xjr-9 ferrari-sf23 mclaren-mcl60 mercedes-w14
    redbull-rb19 ferrari-f2004 mclaren-mp4-4`,
  sump: `
    porsche-911-gt3 porsche-930-turbo porsche-carrera-gt porsche-918-spyder porsche-718-cayman-gt4
    porsche-959 porsche-962c ferrari-250-gto ferrari-testarossa ferrari-f40 ferrari-f50
    ferrari-488-pista ferrari-f8-tributo ferrari-sf90 ferrari-sf90-xx lamborghini-miura
    lamborghini-countach lamborghini-murcielago lamborghini-aventador-svj lamborghini-centenario
    lamborghini-huracan-sto lamborghini-revuelto mclaren-720s-spider mclaren-765lt mclaren-senna
    mclaren-artura mclaren-f1-gtr ford-gt ford-gt40-mk2 dodge-viper-srt chevrolet-corvette-c8
    chevrolet-corvette-c7-z06 aston-martin-v8-vantage-s aston-martin-valhalla jaguar-xj220 audi-r8
    bmw-m1 bmw-m4-csl maserati-mc20 alfa-romeo-8c koenigsegg-one1 koenigsegg-agera-r koenigsegg-jesko
    koenigsegg-regera pagani-huayra mercedes-300sl mercedes-sls-amg mercedes-amg-gt-black-series
    toyota-ae86 toyota-gr-supra lexus-lfa honda-nsx mazda-787b lancia-037`,
  cam: `
    ferrari-sf90 ferrari-sf90-xx ferrari-488-pista ferrari-f8-tributo ferrari-296-gtb
    ferrari-testarossa lamborghini-revuelto lamborghini-centenario lamborghini-countach
    lamborghini-miura lamborghini-murcielago lamborghini-aventador-svj lamborghini-diablo
    lamborghini-huracan-sto ford-mustang-shelby-gt500 ford-gt40-mk2 ford-rs200 shelby-cobra-427
    audi-r8 bmw-m1 bmw-m4-csl jaguar-e-type jaguar-xj220 jaguar-xjr-9 lotus-emira mclaren-f1-gtr
    toyota-gr-supra toyota-supra-mk4 toyota-ae86 honda-s2000 nissan-350z nissan-silvia-s15
    nissan-skyline-r34 subaru-impreza-wrx-sti subaru-impreza-wrc lancia-037 lancia-delta-integrale
    porsche-917k`,
  redline: `
    porsche-911-gt3 porsche-carrera-gt ferrari-296-gtb ferrari-458-italia ferrari-enzo ferrari-f50
    mclaren-720s-spider mclaren-765lt mclaren-p1 mclaren-senna mclaren-artura mclaren-f1-gtr
    bmw-m4-csl bmw-m3-e46-csl koenigsegg-one1 koenigsegg-agera-r koenigsegg-jesko koenigsegg-regera
    mercedes-amg-gt-black-series mercedes-amg-one toyota-gr-supra toyota-ae86 lexus-lfa honda-nsx
    honda-s2000 subaru-impreza-wrx-sti jaguar-e-type mazda-787b maserati-mc20 alfa-romeo-8c
    ferrari-sf23 mclaren-mcl60 mercedes-w14 redbull-rb19`,
  suspF: `
    porsche-911-gt3 ferrari-f40 ferrari-laferrari lamborghini-revuelto lamborghini-centenario
    mclaren-720s-spider mclaren-senna ford-mustang-shelby-gt500 dodge-viper-srt
    aston-martin-v8-vantage-s audi-r8 porsche-carrera-gt rimac-nevera bugatti-chiron nissan-gtr-nismo
    koenigsegg-one1 pagani-zonda-c12 toyota-supra-mk4 mazda-rx7 chevrolet-corvette-c8
    aston-martin-v12-vantage koenigsegg-jesko pagani-huayra chevrolet-camaro-zl1 ford-gt
    dodge-challenger-hellcat honda-nsx lexus-lfa toyota-ae86 lamborghini-huracan-sto
    lamborghini-countach lamborghini-miura ferrari-250-gto ferrari-testarossa bmw-m1 lotus-emira
    mercedes-amg-gt-black-series mercedes-300sl aston-martin-db5 lamborghini-murcielago
    nissan-silvia-s15 subaru-impreza-wrx-sti honda-s2000 nissan-350z nissan-skyline-r34
    bugatti-veyron ferrari-enzo porsche-918-spyder lamborghini-aventador-svj mclaren-765lt
    mercedes-amg-one koenigsegg-agera-r lotus-evija ferrari-f8-tributo mclaren-artura
    koenigsegg-regera bugatti-divo aston-martin-valhalla pagani-utopia ferrari-458-italia
    mercedes-sls-amg bmw-i8 lancia-delta-integrale lancia-037 peugeot-205-t16 ford-rs200
    toyota-gr-yaris-wrc mazda-787b mclaren-f1-gtr mercedes-clk-gtr ferrari-499p porsche-963
    jaguar-xjr-9 ferrari-sf23 mclaren-mcl60 mercedes-w14 redbull-rb19 ferrari-f2004 mclaren-mp4-4
    ferrari-f50 porsche-959 lamborghini-diablo jaguar-xj220 jaguar-e-type shelby-cobra-427
    chevrolet-corvette-c7-z06 maserati-mc20 alfa-romeo-8c alpine-a110`,
  suspR: `
    porsche-911-gt3 ferrari-f40 ferrari-laferrari lamborghini-revuelto lamborghini-centenario
    mclaren-720s-spider mclaren-senna ford-mustang-shelby-gt500 dodge-viper-srt
    aston-martin-v8-vantage-s audi-r8 bmw-m4-csl porsche-carrera-gt rimac-nevera bugatti-chiron
    nissan-gtr-nismo koenigsegg-one1 pagani-zonda-c12 toyota-gr-supra mazda-rx7 chevrolet-corvette-c8
    aston-martin-v12-vantage koenigsegg-jesko pagani-huayra chevrolet-camaro-zl1 ford-gt
    dodge-challenger-hellcat honda-nsx mitsubishi-lancer-evo-ix lexus-lfa toyota-ae86
    lamborghini-huracan-sto lamborghini-miura ferrari-250-gto ferrari-testarossa bmw-m1 lotus-emira
    mercedes-amg-gt-black-series mercedes-300sl aston-martin-db5 lamborghini-murcielago
    nissan-silvia-s15 subaru-impreza-wrx-sti honda-s2000 nissan-350z nissan-skyline-r34
    bugatti-veyron ferrari-enzo porsche-918-spyder lamborghini-aventador-svj mclaren-765lt
    mercedes-amg-one koenigsegg-agera-r lotus-evija ferrari-f8-tributo mclaren-artura
    koenigsegg-regera bugatti-divo aston-martin-valhalla pagani-utopia ferrari-458-italia
    mercedes-sls-amg bmw-i8 lancia-delta-integrale lancia-037 peugeot-205-t16 ford-rs200
    toyota-gr-yaris-wrc subaru-impreza-wrc mazda-787b mclaren-f1-gtr mercedes-clk-gtr ferrari-499p
    porsche-963 jaguar-xjr-9 ferrari-sf23 mclaren-mcl60 mercedes-w14 redbull-rb19 ferrari-f2004
    mclaren-mp4-4 ferrari-f50 porsche-959 lamborghini-diablo jaguar-xj220 shelby-cobra-427
    chevrolet-corvette-c7-z06 maserati-mc20 alfa-romeo-8c alpine-a110 jaguar-e-type`,
  rad: `
    ferrari-f40 ferrari-testarossa lamborghini-countach chevrolet-corvette-c8 lexus-lfa mazda-787b
    lancia-037 alpine-a110 porsche-911-gt3 ford-mustang-shelby-gt500 dodge-viper-srt
    aston-martin-v8-vantage-s bmw-m4-csl nissan-gtr-nismo toyota-supra-mk4 toyota-gr-supra mazda-rx7
    aston-martin-v12-vantage chevrolet-camaro-zl1 dodge-challenger-hellcat mitsubishi-lancer-evo-ix
    toyota-ae86 bmw-m3-e46-csl ferrari-250-gto mercedes-amg-gt-black-series mercedes-300sl
    aston-martin-db5 nissan-silvia-s15 subaru-impreza-wrx-sti honda-s2000 nissan-350z
    nissan-skyline-r34 mercedes-sls-amg audi-sport-quattro-s1 lancia-delta-integrale
    toyota-gr-yaris-wrc subaru-impreza-wrc porsche-959 jaguar-e-type shelby-cobra-427
    chevrolet-corvette-c7-z06 alfa-romeo-8c`,
  tank: `
    lexus-lfa ferrari-f50 jaguar-xj220 mclaren-f1-gtr alpine-a110 mercedes-300sl
    porsche-718-cayman-gt4 koenigsegg-one1 koenigsegg-agera-r koenigsegg-jesko koenigsegg-regera
    ferrari-sf23 mclaren-mcl60 mercedes-w14 redbull-rb19 ferrari-f2004 mclaren-mp4-4 ferrari-499p
    porsche-963 ford-mustang-shelby-gt500 dodge-viper-srt aston-martin-v8-vantage-s bmw-m4-csl
    nissan-gtr-nismo toyota-supra-mk4 toyota-gr-supra mazda-rx7 aston-martin-v12-vantage
    chevrolet-camaro-zl1 dodge-challenger-hellcat mitsubishi-lancer-evo-ix toyota-ae86 bmw-m3-e46-csl
    ferrari-250-gto mercedes-amg-gt-black-series aston-martin-db5 nissan-silvia-s15
    subaru-impreza-wrx-sti honda-s2000 nissan-350z nissan-skyline-r34 mercedes-sls-amg
    audi-sport-quattro-s1 lancia-delta-integrale toyota-gr-yaris-wrc subaru-impreza-wrc jaguar-e-type
    shelby-cobra-427 chevrolet-corvette-c7-z06 alfa-romeo-8c`,
  twin: `
    porsche-959 ford-rs200 jaguar-e-type`,
};
const SOURCED_SETS = Object.entries(SOURCED).map(([k, v]) => [k, new Set(v.trim().split(/\s+/))]);

/** The details of this car that the cards may state: a Set of SOURCED keys. */
export const sourcedFor = (id) => new Set(SOURCED_SETS.filter(([, ids]) => ids.has(id)).map(([k]) => k));
