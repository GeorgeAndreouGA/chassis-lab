/**
 * Rain and thunder for the Scene tab (core/atmosphere.js emits 'weather:change' and
 * 'weather:thunder'). Synthesized live like the engine, no recordings:
 *  - rain: looped noise split into a hiss band (the drops) and a low band (the roar
 *    of heavy rain), each scaled by the rain amount;
 *  - thunder: a filtered noise burst with a long, slowly falling rumble, after a delay
 *    that matches how far the flash was.
 * It sits well below the engine and horn (the rain's loudest setting is about as loud as
 * the music's default), skips the engine compressor like the music does, and it fades in
 * and out so a weather change is never a click.
 */
const RAIN_GAIN = 0.2;
const THUNDER_GAIN = 0.55;

export class Weather {
  constructor(ac, out) {
    this.ac = ac;
    this.level = 0;
    this.master = ac.createGain();
    this.master.gain.value = 0;
    this.master.connect(out);
    this.noise = noiseBuffer(ac, 3);

    const src = ac.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    this.hiss = ac.createGain();
    this.roar = ac.createGain();
    const band = ac.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 3200;
    band.Q.value = 0.5;
    const high = ac.createBiquadFilter();
    high.type = 'highpass';
    high.frequency.value = 900;
    const low = ac.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 380;
    src.connect(band).connect(high).connect(this.hiss).connect(this.master);
    src.connect(low).connect(this.roar).connect(this.master);
    src.start();
    this.src = src;
  }

  /** rain 0..1 (0 stops it), audible 0..1 (the Sound switch and volume) */
  set(rain, audible = 1) {
    this.level = rain;
    const t = this.ac.currentTime;
    this.master.gain.setTargetAtTime(rain > 0 ? RAIN_GAIN * audible : 0, t, 0.6);
    this.hiss.gain.setTargetAtTime(0.35 + 0.65 * rain, t, 0.6);
    this.roar.gain.setTargetAtTime(Math.pow(rain, 2.2) * 1.4, t, 0.6);
  }

  thunder(delay = 1) {
    if (this.level <= 0) return;
    const ac = this.ac;
    const t0 = ac.currentTime + delay;
    const s = ac.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    const low = ac.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.setValueAtTime(900, t0);
    low.frequency.exponentialRampToValueAtTime(110, t0 + 3.5);
    const g = ac.createGain();
    // a crack, then a rumble that swells and dies, with the uneven roll of real thunder
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(THUNDER_GAIN * (delay < 1 ? 1 : 0.7), t0 + 0.04);
    g.gain.exponentialRampToValueAtTime(THUNDER_GAIN * 0.35, t0 + 0.5);
    g.gain.linearRampToValueAtTime(THUNDER_GAIN * 0.5, t0 + 1.1);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + 4.2);
    s.connect(low).connect(g).connect(this.master.context.destination);
    s.start(t0, Math.random() * 2);
    s.stop(t0 + 4.4);
  }
}

function noiseBuffer(ac, seconds) {
  const n = Math.floor(ac.sampleRate * seconds);
  const buf = ac.createBuffer(1, n, ac.sampleRate);
  const d = buf.getChannelData(0);
  let b = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1;
    b = (b + 0.02 * w) / 1.02; // gentle brown tilt, so the hiss is not harsh
    d[i] = w * 0.6 + b * 6;
  }
  return buf;
}
