import { clamp } from './engineModel.js';

/**
 * Synthesized engine sound, driven every frame by an EngineModel.
 *
 * Built only from native Web Audio nodes (oscillators, biquads, a waveshaper),
 * which run in the browser's audio thread in C++, so the main thread on the Pi
 * only sets a handful of parameters per frame.
 *
 *   tone   : one oscillator at the engine *cycle* frequency with a custom
 *            PeriodicWave. Its energy sits on the firing harmonics (cylinders per
 *            cycle) with a little between them, which is what makes a V8 burble,
 *            an inline-6 smooth and a rotary buzz. → drive → waveshaper → exhaust
 *            low-pass (opens with rpm and load) → exhaust resonance peak.
 *   noise  : looped white noise, pulsed at the firing frequency, band-passed:
 *            combustion texture.
 *   intake : band-passed noise under load at high rpm.
 *   turbo  : sine whine that follows boost, plus a blow-off "pssh" on lift.
 *   one-shots: starter motor, overrun pops/crackles, upshift bark.
 */
export class EngineSynth {
  constructor(ac, out, noiseBuffer) {
    this.ac = ac;
    this.noiseBuffer = noiseBuffer;
    this.out = ac.createGain(); // everything engine-related, before the ignition cut
    this.cutGain = ac.createGain();
    this.out.connect(this.cutGain).connect(out);
    this.bus = out;
    this.nodes = null;
  }

  /** (Re)build the voice for a profile. Cheap: a dozen nodes. */
  setProfile(p) {
    this.dispose();
    this.p = p;
    if (p.electric) {
      this.#buildElectric(p);
      return;
    }
    const ac = this.ac;
    const t = ac.currentTime;
    const n = {};

    // --- tone ---
    n.osc = ac.createOscillator();
    n.osc.setPeriodicWave(buildWave(ac, p));
    n.osc.frequency.value = 10;
    n.pre = ac.createGain();
    n.shaper = ac.createWaveShaper();
    n.shaper.curve = shaperCurve(p.tone.drive);
    n.shaper.oversample = 'none';
    n.lp = ac.createBiquadFilter();
    n.lp.type = 'lowpass';
    n.lp.Q.value = p.tone.q;
    n.formant = ac.createBiquadFilter();
    n.formant.type = 'peaking';
    [n.formant.frequency.value, n.formant.gain.value, n.formant.Q.value] = p.tone.formant;
    n.toneGain = ac.createGain();
    n.toneGain.gain.value = 0;
    n.osc.connect(n.pre).connect(n.shaper).connect(n.lp).connect(n.formant).connect(n.toneGain).connect(this.out);

    // --- combustion noise, pulsed at the firing frequency ---
    n.noise = ac.createBufferSource();
    n.noise.buffer = this.noiseBuffer;
    n.noise.loop = true;
    n.noiseBp = ac.createBiquadFilter();
    n.noiseBp.type = 'bandpass';
    n.noiseBp.Q.value = 0.9;
    n.noiseAm = ac.createGain();
    n.noiseAm.gain.value = 0.5;
    n.pulse = ac.createOscillator(); // firing-rate amplitude modulation
    n.pulse.type = 'sine';
    n.pulseDepth = ac.createGain();
    n.pulseDepth.gain.value = 0.5;
    n.pulse.connect(n.pulseDepth).connect(n.noiseAm.gain);
    n.noiseGain = ac.createGain();
    n.noiseGain.gain.value = 0;
    n.noise.connect(n.noiseBp).connect(n.noiseAm).connect(n.noiseGain).connect(n.lp);

    // --- intake roar ---
    n.intakeBp = ac.createBiquadFilter();
    n.intakeBp.type = 'bandpass';
    n.intakeBp.Q.value = 1.3;
    n.intakeGain = ac.createGain();
    n.intakeGain.gain.value = 0;
    n.noise.connect(n.intakeBp).connect(n.intakeGain).connect(this.out);

    // --- turbo whine ---
    if (p.turbo) {
      n.turbo = ac.createOscillator();
      n.turbo.type = 'sine';
      n.turbo2 = ac.createOscillator();
      n.turbo2.type = 'triangle';
      n.turboGain = ac.createGain();
      n.turboGain.gain.value = 0;
      n.turbo2Gain = ac.createGain();
      n.turbo2Gain.gain.value = 0.3;
      n.turbo.connect(n.turboGain);
      n.turbo2.connect(n.turbo2Gain).connect(n.turboGain);
      n.turboGain.connect(this.out);
      n.turbo.start(t);
      n.turbo2.start(t);
    }

    n.osc.start(t);
    n.noise.start(t, Math.random() * 1.5);
    n.pulse.start(t);
    this.nodes = n;
  }

  /**
   * Electric drive unit (`profile.electric`). An EV has no combustion, so what you
   * hear is the motor and its gearing, all locked to motor speed:
   *   - electromagnetic whine: the stator field turns at pole pairs × shaft speed;
   *     its harmonics (`orders`, in multiples of shaft speed) give the clean,
   *     rising "turbine" tone,
   *   - reduction gear mesh: teeth × shaft speed, a thinner tone above it,
   *   - inverter switching: a faint fixed carrier tone that steps down the
   *     scale at low speed and fades as the motor speeds up,
   *   - tyre and wind noise, rising with road speed (it dominates at speed).
   * Regenerative braking (throttle off while rolling) keeps the whine, a bit
   * duller and quieter.
   */
  #buildElectric(p) {
    const ac = this.ac;
    const t = ac.currentTime;
    const e = p.motor;
    const n = { whines: [] };
    n.lp = ac.createBiquadFilter();
    n.lp.type = 'lowpass';
    n.lp.Q.value = 0.7;
    n.lp.frequency.value = 9000;
    n.toneGain = ac.createGain();
    n.toneGain.gain.value = 0;
    n.lp.connect(n.toneGain).connect(this.out);
    for (const [order, gain, type] of [...e.orders.map(([o, g]) => [o, g, 'sine']), [e.gearTeeth / e.gearRatio, e.gearGain, 'triangle']]) {
      const osc = ac.createOscillator();
      osc.type = type;
      osc.frequency.value = 1;
      const g = ac.createGain();
      g.gain.value = gain;
      osc.connect(g).connect(n.lp);
      osc.start(t);
      n.whines.push({ osc, g, order });
      n[`w${n.whines.length}`] = osc; // flat keys so dispose() stops them
      n[`wg${n.whines.length}`] = g;
    }
    n.inv = ac.createOscillator();
    n.inv.type = 'square';
    n.inv.frequency.value = e.inverter[0];
    n.invBp = ac.createBiquadFilter();
    n.invBp.type = 'bandpass';
    n.invBp.Q.value = 4;
    n.invGain = ac.createGain();
    n.invGain.gain.value = 0;
    n.inv.connect(n.invBp).connect(n.invGain).connect(this.out);
    n.inv.start(t);
    // road: tyre roar + wind, from the shared noise loop
    n.noise = ac.createBufferSource();
    n.noise.buffer = this.noiseBuffer;
    n.noise.loop = true;
    n.roadLp = ac.createBiquadFilter();
    n.roadLp.type = 'lowpass';
    n.roadLp.frequency.value = 500;
    n.roadGain = ac.createGain();
    n.roadGain.gain.value = 0;
    n.noise.connect(n.roadLp).connect(n.roadGain).connect(this.out);
    n.noise.start(t, Math.random() * 1.5);
    this.nodes = n;
  }

  #updateElectric(m) {
    const n = this.nodes;
    const p = this.p;
    const e = p.motor;
    const t = this.ac.currentTime;
    const tc = 0.03;
    const shaftHz = Math.max(m.rpm, 0) / 60;
    const r = m.rpmNorm;
    const on = m.phase === 'off' ? 0 : 1;
    for (const w of n.whines) w.osc.frequency.setTargetAtTime(Math.max(1, shaftHz * w.order), t, tc);
    // the whine is loudest under power, still clear on regen, silent at a standstill
    const drive = Math.max(m.load, 0.45 * m.overrun);
    const level = p.gain * on * Math.min(1, shaftHz / 25) * (0.18 + 0.5 * drive + 0.32 * r);
    n.toneGain.gain.setTargetAtTime(level * 0.35, t, tc);
    n.lp.frequency.setTargetAtTime(3000 + 9000 * (0.4 + 0.6 * drive) * (1 - 0.3 * m.overrun), t, tc);
    // inverter carrier: steps through a few fixed pitches at low motor speed
    const [f0, f1] = e.inverter;
    const step = Math.min(3, Math.floor(r * 12));
    const fInv = f0 + ((f1 - f0) * step) / 3;
    n.inv.frequency.setTargetAtTime(fInv, t, 0.01);
    n.invBp.frequency.setTargetAtTime(fInv, t, 0.01);
    n.invGain.gain.setTargetAtTime(on * e.inverterGain * drive * Math.max(0, 1 - r * 4), t, tc);
    const v = m.speed / 90; // ~0..1 over 0..324 km/h
    n.roadLp.frequency.setTargetAtTime(300 + 2500 * Math.min(1, v), t, 0.1);
    n.roadGain.gain.setTargetAtTime(e.road * Math.min(1, v * 1.6) ** 1.5, t, 0.1);
  }

  /** "Ready": two soft rising notes when the drive system switches on. */
  #ready() {
    const ac = this.ac;
    const t = ac.currentTime;
    [[660, 0], [990, 0.14]].forEach(([f, d]) => {
      const o = ac.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const g = ac.createGain();
      g.gain.setValueAtTime(0, t + d);
      g.gain.linearRampToValueAtTime(0.08, t + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0005, t + d + 0.5);
      o.connect(g).connect(this.bus);
      o.start(t + d);
      o.stop(t + d + 0.55);
      o.onended = () => g.disconnect();
    });
  }

  /** Push the model's state into the audio graph. Called once per frame. */
  update(m) {
    const n = this.nodes;
    if (!n) return;
    const p = this.p;
    if (p.electric) {
      this.#updateElectric(m);
      return;
    }
    const t = this.ac.currentTime;
    const tc = 0.025; // parameter smoothing time constant (s)
    const rpm = Math.max(m.rpm, 1);
    const r = m.rpmNorm;
    const load = m.load;
    const on = m.phase === 'off' ? 0 : 1;

    const cycleHz = rpm / 60 / p.cycleRevs;
    const fireHz = cycleHz * p.firings;
    n.osc.frequency.setTargetAtTime(cycleHz, t, tc);
    n.pulse.frequency.setTargetAtTime(fireHz, t, tc);

    // timbre: more drive and a more open exhaust with load and revs; overrun goes thin
    n.pre.gain.setTargetAtTime(0.6 + p.tone.drive * (0.6 + 1.6 * load), t, tc);
    const [lo, hi] = p.tone.lp;
    const cutoff = lo + (hi - lo) * Math.pow(r, 1.2) * (0.55 + 0.45 * load) * (1 - 0.25 * m.overrun);
    n.lp.frequency.setTargetAtTime(clamp(cutoff, 120, 16000), t, tc);
    n.noiseBp.frequency.setTargetAtTime(clamp(fireHz * 2.5, 80, 9000), t, tc);
    n.intakeBp.frequency.setTargetAtTime(900 + 3200 * r, t, tc);

    // loudness rises with revs and load; the starter phase is quieter
    const crank = m.phase === 'crank' ? 0.25 : 1;
    const level = p.gain * on * crank * (0.24 + 0.38 * load + 0.38 * r) * (1 - 0.35 * m.overrun);
    n.toneGain.gain.setTargetAtTime(level * 0.5, t, tc);
    n.noiseGain.gain.setTargetAtTime(on * p.tone.noise * (0.25 + 0.75 * load) * (0.3 + 0.7 * r), t, tc);
    n.intakeGain.gain.setTargetAtTime(on * p.tone.intake * 0.12 * load * r * r, t, 0.05);

    if (n.turbo) {
      const b = m.boost;
      const [w0, w1] = p.turbo.whine;
      n.turbo.frequency.setTargetAtTime(w0 + (w1 - w0) * b, t, 0.08);
      n.turbo2.frequency.setTargetAtTime((w0 + (w1 - w0) * b) * 1.51, t, 0.08);
      n.turboGain.gain.setTargetAtTime(on * p.turbo.gain * b * b, t, 0.06);
    }

    // ignition cut (limiter bounce, upshift) ducks the engine voice
    this.cutGain.gain.setTargetAtTime(1 - 0.55 * m.cut, t, 0.006);
  }

  /** One-shot events from the model. */
  trigger(ev) {
    if (!this.nodes) return;
    if (this.p.electric) {
      if (ev.type === 'ready') this.#ready();
      return;
    }
    if (ev.type === 'start') this.#starter();
    else if (ev.type === 'pop') this.#pop(ev.amount);
    else if (ev.type === 'bov') this.#bov(ev.amount);
    else if (ev.type === 'shift' && !ev.down) this.#pop(0.35 * this.p.pops + 0.1); // upshift bark
  }

  #burst(duration, { type = 'lowpass', freq = 1000, q = 0.7, gain = 0.3, attack = 0.002, sweepTo = null, to = this.bus }) {
    const ac = this.ac;
    const t = ac.currentTime;
    const src = ac.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = ac.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + duration);
    f.Q.value = q;
    const g = ac.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0005, t + duration);
    src.connect(f).connect(g).connect(to);
    src.start(t, Math.random() * 1.5, duration + 0.05);
    src.onended = () => g.disconnect();
  }

  #pop(amount) {
    const a = clamp(amount, 0, 1);
    // a crack (bright, very short) on top of a thump (dark, a bit longer)
    this.#burst(0.025 + 0.02 * Math.random(), { type: 'highpass', freq: 1800, gain: 0.35 * a });
    this.#burst(0.06 + 0.05 * Math.random(), { type: 'lowpass', freq: 500 + 900 * Math.random(), q: 2, gain: 0.7 * a });
  }

  #bov(amount) {
    const p = this.p;
    if (!p.turbo) return;
    const a = clamp(amount, 0, 1) * p.turbo.bov;
    this.#burst(0.45, { type: 'bandpass', freq: 3800, sweepTo: 1600, q: 1.2, gain: 0.22 * a, attack: 0.01 });
  }

  #starter() {
    const ac = this.ac;
    const t = ac.currentTime;
    const osc = ac.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(70, t);
    osc.frequency.linearRampToValueAtTime(150, t + 0.25);
    const lfo = ac.createOscillator(); // compression lumps
    lfo.frequency.value = 6;
    const lfoGain = ac.createGain();
    lfoGain.gain.value = 25;
    lfo.connect(lfoGain).connect(osc.frequency);
    const f = ac.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 900;
    f.Q.value = 0.8;
    const g = ac.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.06, t + 0.05);
    g.gain.setValueAtTime(0.06, t + 0.7);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.85);
    osc.connect(f).connect(g).connect(this.bus);
    osc.start(t);
    lfo.start(t);
    osc.stop(t + 0.9);
    lfo.stop(t + 0.9);
    osc.onended = () => g.disconnect();
  }

  dispose() {
    const n = this.nodes;
    if (!n) return;
    for (const node of Object.values(n)) {
      try {
        node.stop?.();
      } catch {
        /* already stopped */
      }
      node.disconnect?.(); // skips plain bookkeeping (the electric voice's whine list)
    }
    this.nodes = null;
  }
}

/**
 * Harmonic spectrum on the cycle frequency. Harmonic k is a firing harmonic when
 * k is a multiple of `firings`; those carry most of the energy, falling off with
 * `rolloff`. Harmonics in between come from cylinder-to-cylinder differences
 * (`uneven`), with an extra bump at half the firing order (`halfOrder`).
 */
export function buildWave(ac, p) {
  const { firings } = p;
  const { rolloff, uneven, halfOrder } = p.tone;
  const N = Math.min(160, Math.max(64, firings * 14));
  const real = new Float32Array(N + 1);
  const imag = new Float32Array(N + 1);
  const rnd = hash(firings * 131 + Math.round(rolloff * 100));
  for (let k = 1; k <= N; k++) {
    const order = k / firings; // 1 = firing frequency
    let a;
    if (k % firings === 0) a = 1 / Math.pow(order, rolloff);
    else a = (uneven * (0.4 + 0.6 * rnd())) / Math.pow(Math.max(order, 0.5), rolloff);
    if (halfOrder && firings % 2 === 0 && k % (firings / 2) === 0 && k % firings !== 0) a += halfOrder / Math.pow(order, rolloff * 0.8);
    if (firings === 2 && k === 1) a += halfOrder; // rotary: shaft-rate lump
    // random phases keep the waveform from being a sharp, buzzy pulse
    const ph = rnd() * Math.PI * 2;
    real[k] = a * Math.cos(ph);
    imag[k] = a * Math.sin(ph);
  }
  return ac.createPeriodicWave(real, imag, { disableNormalization: false });
}

function shaperCurve(drive) {
  const n = 1024;
  const curve = new Float32Array(n);
  const k = 1 + drive * 6;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    // asymmetric soft clip: a little even-harmonic warmth like a real exhaust
    curve[i] = Math.tanh(k * x + 0.15 * drive * x * x) / Math.tanh(k);
  }
  return curve;
}

function hash(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}
