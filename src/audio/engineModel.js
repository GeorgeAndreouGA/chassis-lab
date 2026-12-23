/**
 * Engine + gearbox state machine that feeds the sound synth and the rev counter.
 * Pure JS (no Web Audio, no DOM) so it is cheap and easy to test.
 *
 * Phases: off → crank (starter motor) → run → (stop) → off.
 *
 * In neutral (not driving) the throttle free-revs the engine against its flywheel,
 * bouncing off the rev limiter. While driving, engine speed follows road speed
 * through the selected gear; an automatic picks gears from rpm and throttle, with
 * a short ignition cut on each upshift.
 *
 * Electric profiles (`electric: true`): no starter, no idle (the motor stands
 * still with the car), one fixed reduction gear, no limiter bounce or pops.
 *
 * update() returns a list of one-shot events for the synth:
 *   { type: 'start' } { type: 'ready' } (electric) { type: 'shift' } { type: 'bov', amount } { type: 'pop', amount }
 */
const CRANK_TIME = 0.75; // s of starter motor before the engine catches
const SHIFT_TIME = 0.16; // s of ignition cut per upshift
const ACCEL_MAX = 3.5; // m/s², matches car/animations.js so sound and wheels agree
const BRAKE_MAX = 7.5;

export class EngineModel {
  constructor(profile) {
    this.setProfile(profile);
    this.phase = 'off';
    this.rpm = 0;
    this.throttle = 0; // smoothed 0..1
    this.load = 0; // what the engine is working against (0 = overrun, 1 = wide open)
    this.speed = 0; // m/s
    this.gear = 0; // 0 = neutral, 1..n
    this.boost = 0;
    this.cut = 0; // 0..1 ignition cut (limiter, upshift); synth ducks the tone
    this.overrun = 0; // 0..1 how strongly the engine is being dragged with the throttle shut
    this.t = 0;
    this.phaseTime = 0;
    this.shiftTimer = 0;
    this.limiterTimer = 0;
    this.popTimer = 0;
    this.rand = mulberry32(7);
  }

  setProfile(p) {
    this.p = p;
    if (this.gear > p.gears.length) this.gear = p.gears.length;
  }

  get rpmNorm() {
    return Math.min(1, this.rpm / this.p.redline);
  }

  /** Engine rpm the wheels would force in gear g at the current speed. */
  rpmInGear(g, speed = this.speed) {
    const { gears, finalDrive, tyreRadius } = this.p;
    return (speed / (2 * Math.PI * tyreRadius)) * 60 * gears[g - 1] * finalDrive;
  }

  /**
   * @param {number} dt seconds
   * @param {{running:boolean, driving:boolean, targetKmh:number, throttle:number, brake:boolean}} input
   */
  update(dt, input) {
    const events = [];
    this.t += dt;
    this.phaseTime += dt;
    const cut = this.override ? this.#follow(dt, this.override, events) : this.#drive(dt, input, events);
    this.#common(dt, input, events, cut);
    return events;
  }

  /**
   * The test lab (src/perf) plays a simulated run or dyno sweep: `override` =
   * { rpm, gear, speed (m/s), throttle, cut } sets the engine instead of the keys.
   */
  #follow(dt, o, events) {
    const p = this.p;
    this.phase = 'run';
    this.flare = 0;
    this.shiftTimer = 0;
    this.speed = o.speed ?? 0;
    const gear = Math.min(o.gear ?? 0, p.gears.length);
    if (this.gear > 0 && gear > this.gear) {
      events.push({ type: 'shift' });
      if (p.turbo && this.boost > 0.4) events.push({ type: 'bov', amount: this.boost * 0.6 });
    }
    this.gear = gear;
    this.throttle = approach(this.throttle, o.throttle ?? 0, 14 * dt);
    this.rpm += (Math.min(o.rpm, p.limiter) - this.rpm) * Math.min(1, 25 * dt);
    return o.cut ?? 0;
  }

  /** The normal case: starter, throttle, gears, from the keys and the Motion tab. */
  #drive(dt, input, events) {
    const p = this.p;

    // ---- phase changes ----
    if (input.running && (this.phase === 'off' || this.phase === 'stop')) {
      // electric: no starter, the drive system is simply "ready"
      this.phase = p.electric || this.rpm > p.idle * 0.6 ? 'run' : 'crank';
      this.phaseTime = 0;
      if (this.phase === 'crank') events.push({ type: 'start' });
      else if (p.electric && this.rpm < 1) events.push({ type: 'ready' });
    } else if (!input.running && (this.phase === 'run' || this.phase === 'crank')) {
      this.phase = 'stop';
      this.phaseTime = 0;
    }

    // ---- road speed (same limits as the wheel animation) ----
    const target = input.driving ? input.targetKmh / 3.6 : 0;
    if (this.speed !== target) {
      const a = clamp((target - this.speed) * 1.8, -BRAKE_MAX, ACCEL_MAX);
      this.speed += a * dt;
      if ((a > 0 && this.speed > target) || (a < 0 && this.speed < target) || Math.abs(this.speed - target) < 0.01) this.speed = target;
    }
    const accelerating = input.driving && target - this.speed > 0.4;
    const decelerating = input.driving && this.speed - target > 0.4;

    // ---- throttle: the key, or an automatic "driver" chasing the speed slider ----
    let want = input.throttle;
    if (accelerating) want = Math.max(want, clamp((target - this.speed) / 6, 0.35, 1));
    if (decelerating || input.brake) want = 0;
    if (this.phase !== 'run') want = 0;
    if (input.driving && !accelerating && !decelerating && want === 0 && this.speed > 0.5) want = 0.18; // cruise
    this.throttle = approach(this.throttle, want, (want > this.throttle ? 9 : 14) * dt);

    // ---- engine speed ----
    let cut = 0;
    if (this.phase === 'off') {
      this.rpm = 0;
    } else if (this.phase === 'crank') {
      // starter turns it over at ~200 rpm with compression lumps
      this.rpm = 200 + 60 * Math.sin(this.phaseTime * 2 * Math.PI * 6);
      if (this.phaseTime > CRANK_TIME) {
        this.phase = 'run';
        this.phaseTime = 0;
        this.rpm = p.idle * 0.7;
        this.flare = 1; // catch-and-flare: overshoot idle, then settle
      }
    } else if (this.phase === 'stop') {
      this.rpm = Math.max(0, this.rpm - p.revDown * 0.35 * dt - this.rpm * 2 * dt);
      this.throttle = 0;
      if (this.rpm < 40 || (p.electric && this.speed < 0.3)) {
        this.rpm = 0;
        this.phase = 'off';
      }
    } else {
      cut = this.#runEngine(dt, input, events);
    }
    return cut;
  }

  /** Load, overrun, boost and crackle, whoever is in charge of the revs. */
  #common(dt, input, events, cut) {
    const p = this.p;
    // ---- load / overrun / boost ----
    const lugging = (input.driving || this.override?.speed > 0) && this.gear > 0 ? 1 : 0.55; // free revs carry little load
    this.load = this.phase === 'run' ? this.throttle * lugging : 0;
    const dragging = this.phase === 'run' && this.throttle < 0.08 && this.rpm > p.idle * 1.5;
    this.overrun = approach(this.overrun, dragging ? clamp((this.rpm - p.idle * 1.5) / (p.redline * 0.4), 0, 1) : 0, 6 * dt);

    if (p.turbo) {
      const tgt = this.phase === 'run' ? clamp((this.rpm - 0.3 * p.redline) / (0.45 * p.redline), 0, 1) * this.throttle : 0;
      const prev = this.boost;
      this.boost = approach(this.boost, tgt, (tgt > this.boost ? dt / p.turbo.spool : dt * 4));
      // sudden lift with boost up: blow-off valve
      if (prev > 0.35 && this.throttle < 0.15 && this.#lastThrottle > 0.5) events.push({ type: 'bov', amount: prev });
    }
    this.#lastThrottle = this.throttle;

    // ---- overrun crackle ----
    if (this.overrun > 0.05 && p.pops > 0) {
      this.popTimer -= dt;
      if (this.popTimer <= 0) {
        const r = this.rand();
        if (r < 0.35 + p.pops * 0.5) events.push({ type: 'pop', amount: this.overrun * (0.4 + 0.6 * this.rand()) * p.pops });
        this.popTimer = 0.03 + this.rand() * (0.22 - 0.12 * p.pops);
      }
    }

    this.cut = approach(this.cut, cut, 60 * dt);
  }

  #lastThrottle = 0;

  #runEngine(dt, input, events) {
    const p = this.p;
    let cut = 0;
    const idleWobble = p.idle * (1 + 0.012 * Math.sin(this.t * 5.3) + 0.008 * Math.sin(this.t * 2.1));
    const freeRev = !input.driving || this.speed < 0.3;

    if (freeRev) {
      // neutral / standstill: throttle against the flywheel
      if (this.speed < 0.3) this.gear = input.driving ? 1 : 0;
      const tgt = idleWobble + this.throttle * (p.limiter + 200 - p.idle);
      const rate = tgt > this.rpm ? p.revUp * (0.25 + 0.75 * this.throttle) : p.revDown;
      this.rpm = approach(this.rpm, tgt, rate * dt);
    } else {
      // in gear: rpm locked to the wheels, gear picked by an automatic
      const n = p.gears.length;
      if (this.gear < 1) this.gear = 1;
      const up = p.redline * (0.42 + 0.52 * this.throttle);
      const down = p.redline * (0.22 + 0.3 * this.throttle);
      if (this.shiftTimer <= 0) {
        if (this.gear < n && this.rpmInGear(this.gear) > up) {
          this.gear++;
          this.shiftTimer = SHIFT_TIME;
          this.shiftUp = true;
          events.push({ type: 'shift' });
          if (p.turbo && this.boost > 0.4) events.push({ type: 'bov', amount: this.boost * 0.6 });
        } else if (this.gear > 1 && this.rpmInGear(this.gear) < down && this.rpmInGear(this.gear - 1) < p.redline * 0.9) {
          this.gear--;
          this.shiftTimer = SHIFT_TIME * 0.6;
          this.shiftUp = false; // downshift: throttle blip to match revs, no cut
          events.push({ type: 'shift', down: true });
        }
      }
      // clutch slip off the line keeps the engine above idle (no clutch on an electric motor)
      const slip = this.gear === 1 && !p.electric ? idleWobble + this.throttle * p.redline * 0.35 * clamp(1 - this.speed / 6, 0, 1) : 0;
      const tgt = Math.max(idleWobble, this.rpmInGear(this.gear), slip);
      if (this.shiftTimer > 0) {
        this.shiftTimer -= dt;
        if (this.shiftUp) cut = 1;
        this.rpm = approach(this.rpm, tgt, (this.shiftUp ? p.revDown * 1.6 : p.revUp) * dt);
      } else {
        this.rpm += (tgt - this.rpm) * Math.min(1, 14 * dt);
      }
    }

    // electric: the inverter just holds top speed, no limiter bounce
    if (p.electric) {
      this.rpm = Math.min(this.rpm, p.limiter);
      return 0;
    }
    // rev limiter: fuel cut, rpm sags, ignition comes back, repeat (~12 Hz bounce)
    if (this.rpm >= p.limiter) {
      this.rpm = p.limiter - 220;
      this.limiterTimer = 0.025;
    }
    if (this.limiterTimer > 0) {
      this.limiterTimer -= dt;
      cut = 1;
    }

    // catch-and-flare after the starter
    if (this.flare > 0) {
      this.flare = Math.max(0, this.flare - dt * 1.1);
      const k = Math.sin(Math.min(1, (1 - this.flare) * 1.6) * Math.PI);
      this.rpm = Math.max(this.rpm, p.idle * (1 + 0.9 * k * this.flare));
    }
    return cut;
  }
}

export function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v;
}

function approach(v, target, step) {
  if (v < target) return Math.min(target, v + step);
  return Math.max(target, v - step);
}

function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
