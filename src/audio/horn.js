/**
 * Dual-tone car horn. Real electric horns are a pair of disc horns tuned a major
 * third or so apart (typically ~400 and ~500 Hz) whose diaphragm buzz is rich in
 * harmonics, shaped by the horn's resonance around 2–3 kHz. Synthesized, so it
 * needs no recording licence. Hold to sound.
 */
export class Horn {
  constructor(ac, out) {
    this.ac = ac;
    this.out = out;
    this.voice = null;
    this.freqs = [420, 510];
    this.tone = 0.5;
  }

  setProfile(p) {
    this.freqs = p.horn;
    this.tone = p.hornTone ?? 0.5;
  }

  press() {
    if (this.voice) return;
    const ac = this.ac;
    const t = ac.currentTime;
    const sum = ac.createGain();
    sum.gain.value = 0.5;
    const oscs = this.freqs.map((f, i) => {
      const o = ac.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = i ? 4 : -3; // two horns never match exactly: slow beating
      o.connect(sum);
      o.start(t);
      return o;
    });
    const shaper = ac.createWaveShaper();
    shaper.curve = hornCurve();
    const body = ac.createBiquadFilter();
    body.type = 'peaking';
    body.frequency.value = 2200 + 1200 * this.tone;
    body.gain.value = 8;
    body.Q.value = 1.4;
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3500 + 3000 * this.tone;
    const hp = ac.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 250;
    const env = ac.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.32, t + 0.012); // diaphragm snaps on
    env.gain.setTargetAtTime(0.26, t + 0.02, 0.08);
    sum.connect(shaper).connect(hp).connect(body).connect(lp).connect(env).connect(this.out);
    this.voice = { oscs, env };
  }

  release() {
    const v = this.voice;
    if (!v) return;
    this.voice = null;
    const t = this.ac.currentTime;
    v.env.gain.cancelScheduledValues(t);
    v.env.gain.setValueAtTime(v.env.gain.value, t);
    v.env.gain.setTargetAtTime(0, t, 0.018);
    for (const o of v.oscs) o.stop(t + 0.15);
    v.oscs[0].onended = () => v.env.disconnect();
  }

  /** A short toot, for buttons and touch screens. */
  beep(ms = 350) {
    this.press();
    setTimeout(() => this.release(), ms);
  }
}

let curve = null;
function hornCurve() {
  if (curve) return curve;
  curve = new Float32Array(512);
  for (let i = 0; i < 512; i++) {
    const x = (i / 511) * 2 - 1;
    curve[i] = Math.tanh(3 * x);
  }
  return curve;
}
