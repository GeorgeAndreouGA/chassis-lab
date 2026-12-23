/**
 * Turns a car's powertrain spec (src/data/powertrains.js) and its real wheel
 * positions into the numbers the mechanical builders need: where the engine
 * sits, its cylinder banks, crank throws, bore and stroke in metres, where the
 * gearbox and differentials go.
 *
 * Car space (see dimensions.js): +X forward, +Y up, +Z right, metres.
 *
 * Engine-local frame: crank axis along X at y = 0, z = 0. The TIMING end (cam
 * drive, accessory belt) is +X, the FLYWHEEL end is −X. The engine frame group
 * is placed at (eng.x, eng.crankY, 0) and turned 180° about Y when the engine
 * is reversed (flywheel towards the front of the car), so carX = eng.x + f·x,
 * carZ = f·z with f = ±1.
 *
 * A transverse engine lies across the car: the frame is turned by eng.yaw (−90°),
 * timing end to the right, flywheel and gearbox to the left, so carX = eng.x − z,
 * carZ = eng.z + x.
 */

const DEG = Math.PI / 180;

/** Crank-pin phase tables (degrees), one entry per crank throw. */
const PIN_PHASES = {
  inline3: [0, 240, 120],
  inline4: [0, 180, 180, 0],
  inline5: [0, 144, 216, 288, 72], // firing order 1-2-4-5-3
  inline6: [0, 120, 240, 240, 120, 0],
  v6: [0, 120, 240],
  v8cross: [0, 90, 270, 180],
  v8flat: [0, 180, 180, 0],
  v10: [0, 144, 288, 72, 216],
  v12: [0, 120, 240, 240, 120, 0],
  w16: [0, 90, 270, 180, 180, 270, 90, 0],
};

/**
 * @param spec  powertrain entry
 * @param car   { axleF, axleR, trackF, trackR, wheelR, wheelY, front, rear, halfWidth, top }
 */
export function computeLayout(spec, car) {
  const e = spec.engine;
  const L = { spec, car, f: spec.reversed && !e.transverse ? -1 : 1 };

  if (e.kind === 'electric') {
    L.eng = null;
    return L;
  }

  const eng = { kind: e.kind, cyl: e.cyl };
  L.eng = eng;

  if (e.kind === 'rotary') {
    // 13B: two rotor housings, 80 mm wide each, plus end and centre plates
    eng.rotorE = 0.015; // eccentricity
    eng.rotorR = 0.105; // generating radius (rotor centre to apex)
    eng.housingW = 0.08;
    eng.len = e.cyl * eng.housingW + (e.cyl + 1) * 0.025 + 0.06; // e.cyl = number of rotors
    eng.width = 0.42;
    eng.height = 0.36;
  } else {
    const bore = e.bore / 1000;
    const stroke = e.stroke / 1000;
    eng.bore = bore;
    eng.r = stroke / 2;
    eng.rodL = stroke * 1.72;
    eng.pc = bore * 0.33; // piston compression height (pin to crown)
    eng.deckH = eng.r + eng.rodL + eng.pc + 0.004;
    eng.headH = e.valvetrain === 'ohv' ? 0.075 : e.valvetrain === 'sohc' ? 0.095 : 0.12;
    eng.coverH = 0.05;
    eng.valvetrain = e.valvetrain ?? 'dohc';
    eng.air = e.cooling === 'air';
    // bore spacing: bore plus a 13–16 mm bridge (air-cooled barrels need more for fins)
    eng.pitch = bore + (eng.air ? 0.03 : e.kind === 'w' ? 0.006 : 0.016);

    const banks = [];
    const cyls = [];
    const pins = [];
    let nb;
    if (e.kind === 'inline') {
      nb = e.cyl;
      banks.push({ a: 0, side: 0 });
    } else if (e.kind === 'flat') {
      nb = e.cyl / 2;
      banks.push({ a: -90 * DEG, side: -1 }, { a: 90 * DEG, side: 1 });
    } else {
      nb = e.cyl / 2;
      const h = (e.vAngle / 2) * DEG;
      banks.push({ a: -h, side: -1 }, { a: h, side: 1 });
    }
    eng.nb = nb;

    // cylinder x positions within a bank, and the bank stagger
    const vr = e.kind === 'w';
    const step = vr ? eng.pitch * 0.56 : eng.pitch; // VR banks: cylinders zig-zag in two rows
    const rowDz = vr ? eng.bore * 0.47 : 0;
    const stagger = e.kind === 'flat' && e.cyl !== 12 ? eng.pitch / 2 : e.kind === 'inline' ? 0 : 0.024;
    const span = (nb - 1) * step + stagger;
    eng.len = span + eng.bore + (vr ? 0.09 : 0.075);
    eng.bankLen = (nb - 1) * step + eng.bore + (vr ? 0.07 : 0.05) + (vr ? rowDz * 0 : 0);
    eng.step = step;
    eng.rowDz = rowDz;

    // crank throws
    let phases;
    if (e.kind === 'inline') phases = PIN_PHASES[`inline${e.cyl}`] ?? PIN_PHASES.inline4;
    else if (e.kind === 'flat') phases = e.cyl === 12 ? PIN_PHASES.v12 : e.cyl === 4 ? [0, 180] : PIN_PHASES.v6;
    else if (e.kind === 'w') phases = PIN_PHASES.w16;
    else if (e.cyl === 6) phases = PIN_PHASES.v6;
    else if (e.cyl === 8) phases = e.crank === 'flat' ? PIN_PHASES.v8flat : PIN_PHASES.v8cross;
    else if (e.cyl === 10) phases = PIN_PHASES.v10;
    else phases = PIN_PHASES.v12;

    banks.forEach((b, bi) => {
      // bank origin: first bank shifted back by half the stagger, second forward
      b.dx = banks.length > 1 ? (bi === 0 ? -stagger / 2 : stagger / 2) : 0;
      b.x0 = -((nb - 1) * step) / 2 + b.dx;
      for (let j = 0; j < nb; j++) {
        const x = b.x0 + j * step;
        const dz = vr ? (j % 2 ? rowDz : -rowDz) * 0.5 : 0;
        let phase;
        let pin;
        if (e.kind === 'flat' && e.cyl !== 12) {
          // boxer: every piston has its own throw, opposite pistons 180° apart
          phase = (phases[j] + (bi === 1 ? 180 : 0)) * DEG;
          pin = pins.length;
          pins.push({ x, phase });
        } else if (e.kind === 'inline') {
          phase = phases[j] * DEG;
          pin = pins.length;
          pins.push({ x, phase });
        } else {
          phase = phases[j % phases.length] * DEG;
          if (bi === 0) pins.push({ x: x + stagger / 2, phase, w: 2 });
          pin = j;
        }
        cyls.push({ bank: bi, x, dz, phase, pin });
      }
    });
    eng.banks = banks;
    eng.cyls = cyls;
    eng.pins = pins;

    // overall envelope (engine-local), for placing mounts, manifolds, turbos
    const top = eng.deckH + eng.headH + eng.coverH;
    let zMax = 0;
    let yMax = 0;
    for (const b of banks) {
      const s = Math.sin(b.a);
      const c = Math.cos(b.a);
      const halfW = (vr ? eng.bore * 1.5 : eng.bore) / 2 + 0.035;
      zMax = Math.max(zMax, Math.abs(s * top) + Math.abs(c) * halfW, 0.17);
      yMax = Math.max(yMax, c * top + Math.abs(s) * halfW);
    }
    eng.width = zMax * 2;
    eng.height = yMax;
  }

  // ---- placement along the car ----
  const { axleF, axleR } = car;
  const len = eng.len;
  const pos = spec.gearbox.pos;
  if (spec.layout === 'front') {
    eng.timingX = axleF + 0.16;
    eng.x = eng.timingX - len / 2;
  } else if (spec.layout === 'front-mid') {
    eng.timingX = axleF - (e.kind === 'rotary' ? 0.02 : 0.1);
    eng.x = eng.timingX - len / 2;
  } else if (spec.layout === 'rear') {
    // flywheel just behind the axle, engine hanging out behind it
    const fly = axleR - 0.24;
    eng.x = fly - len / 2;
  } else if (spec.reversed) {
    // mid engine turned round (Lamborghini V12): timing end at the back over the diff
    eng.x = axleR + 0.16 + len / 2;
  } else if (pos === 'transverse') {
    eng.x = axleR + 0.2 + len / 2;
  } else {
    eng.x = axleR + 0.34 + len / 2;
  }
  eng.flyX = eng.x - L.f * (len / 2); // car-space x of the flywheel face
  eng.z = 0;
  if (e.transverse) {
    eng.transverse = true;
    eng.yaw = -Math.PI / 2;
    eng.x = spec.layout === 'mid' ? axleR + 0.44 : axleF + 0.08;
    eng.z = 0.12; // the gearbox takes the left-hand end
    eng.flyX = eng.x;
  }

  // crank height: dry sumps let the engine sit low
  const dry = e.sump === 'dry';
  if (e.kind === 'flat') eng.crankY = car.wheelY + (dry ? 0.0 : 0.02);
  else if (e.kind === 'rotary') eng.crankY = car.wheelY + 0.08;
  else if (spec.layout === 'mid') eng.crankY = car.wheelY + (dry ? 0.01 : 0.06) + (e.kind === 'w' ? 0.04 : 0);
  else eng.crankY = car.wheelY + (dry ? 0.06 : 0.1);
  return L;
}

/** Engine-local → car-space point. */
export function toCar(L, [x, y, z]) {
  if (L.eng.transverse) return [L.eng.x - z, L.eng.crankY + y, L.eng.z + x];
  // a canted engine (300 SL) is rolled about its crank axis
  const roll = L.eng.roll ?? 0;
  const side = L.f * z;
  return [L.eng.x + L.f * x, L.eng.crankY + y * Math.cos(roll) - side * Math.sin(roll), y * Math.sin(roll) + side * Math.cos(roll)];
}
