/**
 * "Night Garage": the app's background music, composed in code and rendered with
 * an OfflineAudioContext (tools/music/render.mjs runs this in Chromium). Nothing is
 * sampled or recorded, so there is no licence to track.
 *
 * Slow deep-house / lounge in D minor at 96 bpm: a warm detuned pad, a sub bass that
 * breathes with a soft kick, FM electric piano with a dotted-eighth echo, quiet hats
 * and a bell line, all in a shared hall reverb. 32 bars (80 s) that loop seamlessly:
 * the reverb and release tails that run past the end are folded back onto the start,
 * and every LFO completes a whole number of cycles in the loop.
 *
 *   bars  0– 7  pad, sub, shaker, sparse piano chords
 *   bars  8–15  + kick, off-beat hats, piano motif
 *   bars 16–23  + bell line
 *   bars 24–31  kick and bell drop out, back to the intro feel
 *
 * Returns { sampleRate, loopSeconds, left, right } where the channels hold the loop
 * plus PAD_SECONDS of its own beginning (decoders that keep MP3 padding then still
 * loop over music, not silence).
 */
export const BPM = 96;
export const BARS = 32;
export const PAD_SECONDS = 1;

export async function compose({ sampleRate = 44100 } = {}) {
  const beat = 60 / BPM;
  const bar = beat * 4;
  const loop = bar * BARS; // 80 s
  const tail = 8;
  const ac = new OfflineAudioContext(2, Math.ceil((loop + tail) * sampleRate), sampleRate);
  const rnd = mulberry32(7);

  // ---------- buses ----------
  const master = ac.createGain();
  master.gain.value = 0.9;
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -18;
  comp.knee.value = 12;
  comp.ratio.value = 2.5;
  comp.attack.value = 0.02;
  comp.release.value = 0.25;
  const air = ac.createBiquadFilter(); // tame fizz: this sits under engine sounds
  air.type = 'highshelf';
  air.frequency.value = 9000;
  air.gain.value = -4;
  master.connect(air).connect(comp).connect(ac.destination);

  const reverb = ac.createConvolver();
  reverb.buffer = hallIR(ac, 3.6, rnd);
  const revOut = ac.createGain();
  revOut.gain.value = 0.55;
  reverb.connect(revOut).connect(master);

  const delay = ac.createDelay(2);
  delay.delayTime.value = beat * 0.75; // dotted eighth
  const fb = ac.createGain();
  fb.gain.value = 0.38;
  const dlp = ac.createBiquadFilter();
  dlp.type = 'lowpass';
  dlp.frequency.value = 2600;
  const dOut = ac.createStereoPanner();
  dOut.pan.value = 0.35;
  delay.connect(dlp).connect(fb).connect(delay);
  dlp.connect(dOut).connect(master);
  const dRev = ac.createGain();
  dRev.gain.value = 0.4;
  dlp.connect(dRev).connect(reverb);

  // sidechain "pump" for pad + bass, only while the kick plays
  const pump = ac.createGain();
  pump.connect(master);
  const pumpRev = ac.createGain();
  pumpRev.gain.value = 0.5;
  pump.connect(pumpRev).connect(reverb);

  const send = (node, dry, wet, wetTo = reverb) => {
    const d = ac.createGain();
    d.gain.value = dry;
    node.connect(d).connect(master);
    const w = ac.createGain();
    w.gain.value = wet;
    node.connect(w).connect(wetTo);
  };

  // ---------- harmony ----------
  // two bars per chord, eight-bar cycle; voicings move by step
  const CHORDS = [
    { root: 38, notes: [53, 57, 60, 64] }, // Dm9      (F A C E over D)
    { root: 34, notes: [53, 57, 60, 62] }, // Bbmaj9   (F A C D over Bb)
    { root: 31, notes: [53, 57, 58, 62] }, // Gm9      (F A Bb D over G)
    { root: 33, notes: [52, 55, 57, 62], alt: [52, 55, 57, 61] }, // A7sus4 → A7
  ];
  const MOTIFS = [
    [[0, 69], [1.5, 72], [3, 76], [4.5, 74], [6, 72]],
    [[0, 74], [1.5, 77], [3, 76], [4.5, 72], [6, 69]],
    [[0, 70], [1.5, 74], [3, 77], [4.5, 81], [6, 77]],
    [[0, 76], [1.5, 74], [3, 69], [4.5, 67], [6, 73]],
  ];
  const BELL = [[0, 81, 6], [8, 79, 6], [16, 77, 6], [24, 76, 4], [28, 73, 3]]; // per 8-bar cycle, in beats

  const lfoHz = 6 / loop; // pad filter sweep: 6 whole cycles per loop
  const padFilter = ac.createBiquadFilter();
  padFilter.type = 'lowpass';
  padFilter.frequency.value = 1100;
  padFilter.Q.value = 0.7;
  const lfo = ac.createOscillator();
  lfo.frequency.value = lfoHz;
  const lfoAmt = ac.createGain();
  lfoAmt.gain.value = 450;
  lfo.connect(lfoAmt).connect(padFilter.frequency);
  lfo.start(0);
  const padBus = ac.createGain();
  padBus.gain.value = 0.85;
  padFilter.connect(padBus).connect(pump);

  const bassBus = ac.createGain();
  bassBus.gain.value = 1;
  const bassLp = ac.createBiquadFilter();
  bassLp.type = 'lowpass';
  bassLp.frequency.value = 220;
  bassBus.connect(bassLp).connect(pump);

  // ---------- piano bus: autopan tremolo + echo ----------
  const epPan = ac.createStereoPanner();
  const panLfo = ac.createOscillator();
  panLfo.frequency.value = Math.round(2.4 * loop) / loop; // whole cycles per loop
  const panAmt = ac.createGain();
  panAmt.gain.value = 0.3;
  panLfo.connect(panAmt).connect(epPan.pan);
  panLfo.start(0);
  const epBus = ac.createGain();
  epBus.gain.value = 1;
  epBus.connect(epPan);
  send(epPan, 0.9, 0.35);
  const epEcho = ac.createGain();
  epEcho.gain.value = 0.22;
  epPan.connect(epEcho).connect(delay);

  const bellBus = ac.createGain();
  send(bellBus, 0.55, 0.6);
  const bellEcho = ac.createGain();
  bellEcho.gain.value = 0.3;
  bellBus.connect(bellEcho).connect(delay);

  const hatBus = ac.createBiquadFilter();
  hatBus.type = 'highpass';
  hatBus.frequency.value = 6500;
  send(hatBus, 1, 0.12);

  const kickBus = ac.createGain();
  kickBus.gain.value = 0.75;
  kickBus.connect(master);

  const noiseBuf = whiteNoise(ac, 1, rnd);

  // ---------- score ----------
  for (let b = 0; b < BARS; b += 2) {
    const cycle = Math.floor(b / 8);
    const ci = (b / 2) % 4;
    const ch = CHORDS[ci];
    const t0 = b * bar;
    const len = bar * 2;
    const kickOn = b >= 8 && b < 24;

    // pad: 3 detuned saws per note, slow swell
    for (const n of ch.notes) pad(t0, len, n, !!ch.alt && !ch.alt.includes(n));

    // sub bass: sustained root, re-struck each bar; octave lift on beat 4 of bar 2
    bass(t0, bar * 0.98, ch.root);
    bass(t0 + bar, bar * 0.72, ch.root);
    bass(t0 + bar + beat * 3, beat * 0.9, ch.root + (kickOn ? 12 : 7), 0.5);

    // piano
    if (cycle === 0 || cycle === 3) {
      // sparse chord stabs: beat 1 and the "and" of 3
      epChord(t0, ch.notes.map((n) => n + 12), 0.5);
      epChord(t0 + beat * 2.5, ch.notes.slice(1).map((n) => n + 12), 0.32);
      epChord(t0 + bar + beat * 1.5, (ch.alt ?? ch.notes).map((n) => n + 12), 0.36);
    } else {
      for (const [at, n] of MOTIFS[ci]) ep(t0 + at * beat, n, beat * 1.2, 0.55 + 0.1 * rnd());
      epChord(t0 + bar * 1 + beat * 2, (ch.alt ?? ch.notes).map((n) => n + 12), 0.25);
    }

    // drums
    for (let i = 0; i < 8; i++) {
      const t = t0 + i * beat;
      if (kickOn) {
        kick(t, i % 4 === 0 ? 1 : 0.85);
        duck(t);
      }
      // off-beat hat from bar 8 to 27, quieter in the intro/outro
      if (b >= 8 && b < 28) hat(t + beat / 2, 0.1, 0.32);
      // swung sixteenth shaker everywhere
      for (let s = 0; s < 4; s++) {
        const swing = s % 2 ? beat * 0.04 : 0;
        const acc = s === 2 ? 0.55 : s === 0 ? 0.35 : 0.22;
        hat(t + (s * beat) / 4 + swing, 0.035, acc * (kickOn ? 0.7 : 0.5));
      }
    }
  }

  // bell line in the third cycle
  for (const [at, n, durBeats] of BELL) bell(16 * bar + at * beat, n, durBeats * beat);

  // ---------- render + fold the tail back over the start ----------
  const out = await ac.startRendering();
  const N = Math.round(loop * sampleRate);
  const P = Math.round(PAD_SECONDS * sampleRate);
  const chans = [0, 1].map((c) => {
    const d = out.getChannelData(c);
    const res = new Float32Array(N + P);
    res.set(d.subarray(0, N));
    for (let i = N; i < d.length; i++) res[i - N] += d[i];
    res.set(res.subarray(0, P), N); // continuation pad
    return res;
  });
  // normalize to -1 dBFS peak; loudness is matched later with ffmpeg
  let peak = 0;
  for (const c of chans) for (let i = 0; i < c.length; i++) peak = Math.max(peak, Math.abs(c[i]));
  const g = 0.89 / peak;
  for (const c of chans) for (let i = 0; i < c.length; i++) c[i] *= g;
  return { sampleRate, loopSeconds: loop, left: chans[0], right: chans[1] };

  // ---------- instruments ----------
  /** `moves`: the note steps down a semitone halfway (A7sus4 → A7: D → C#). */
  function pad(t, dur, midi, moves) {
    const f = mtof(midi);
    const env = ac.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.03, t + 1.1);
    env.gain.setValueAtTime(0.03, t + dur - 0.05);
    env.gain.setTargetAtTime(0, t + dur - 0.05, 0.7);
    env.connect(padFilter);
    [-11, 0, 9].forEach((cents, i) => {
      const o = ac.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = cents;
      if (moves) o.frequency.setValueAtTime(mtof(midi - 1), t + bar);
      const p = ac.createStereoPanner();
      p.pan.value = [-0.6, 0, 0.6][i];
      o.connect(p).connect(env);
      o.start(t);
      o.stop(t + dur + 5);
    });
    const s = ac.createOscillator(); // body an octave down
    s.type = 'triangle';
    s.frequency.value = f / 2;
    if (moves) s.frequency.setValueAtTime(mtof(midi - 1) / 2, t + bar);
    const sg = ac.createGain();
    sg.gain.value = 0.5;
    s.connect(sg).connect(env);
    s.start(t);
    s.stop(t + dur + 5);
  }

  function bass(t, dur, midi, level = 1) {
    const f = mtof(midi);
    const env = ac.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.32 * level, t + 0.02);
    env.gain.setTargetAtTime(0.22 * level, t + 0.03, 0.4);
    env.gain.setTargetAtTime(0, t + dur, 0.08);
    env.connect(bassBus);
    const o = ac.createOscillator();
    o.frequency.value = f;
    o.connect(env);
    const o2 = ac.createOscillator(); // a little second harmonic so phones can hear it
    o2.type = 'triangle';
    o2.frequency.value = f * 2;
    const g2 = ac.createGain();
    g2.gain.value = 0.18;
    o2.connect(g2).connect(env);
    for (const x of [o, o2]) {
      x.start(t);
      x.stop(t + dur + 0.6);
    }
  }

  function ep(t, midi, dur, vel) {
    const f = mtof(midi);
    const car = ac.createOscillator();
    car.frequency.value = f;
    const mod = ac.createOscillator();
    mod.frequency.value = f;
    const idx = ac.createGain(); // FM index: bright attack that mellows
    idx.gain.setValueAtTime(f * 1.6 * vel, t);
    idx.gain.setTargetAtTime(f * 0.25, t, 0.25);
    mod.connect(idx).connect(car.frequency);
    const tine = ac.createOscillator();
    tine.frequency.value = f * 4.02;
    const tg = ac.createGain();
    tg.gain.setValueAtTime(0.12 * vel, t);
    tg.gain.setTargetAtTime(0, t, 0.06);
    const env = ac.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.11 * vel, t + 0.006);
    env.gain.setTargetAtTime(0.03 * vel, t + 0.01, 0.9);
    env.gain.setTargetAtTime(0, t + dur, 0.25);
    car.connect(env);
    tine.connect(tg).connect(env);
    env.connect(epBus);
    for (const x of [car, mod, tine]) {
      x.start(t);
      x.stop(t + dur + 1.5);
    }
  }

  function epChord(t, notes, vel) {
    notes.forEach((n, i) => ep(t + i * 0.012, n, beat * 1.8, vel));
  }

  function bell(t, midi, dur) {
    const f = mtof(midi);
    const car = ac.createOscillator();
    car.frequency.value = f;
    const mod = ac.createOscillator();
    mod.frequency.value = f * 3.5; // inharmonic: glassy bell
    const idx = ac.createGain();
    idx.gain.setValueAtTime(f * 0.9, t);
    idx.gain.setTargetAtTime(f * 0.08, t, 0.5);
    mod.connect(idx).connect(car.frequency);
    const env = ac.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.06, t + 0.01);
    env.gain.setTargetAtTime(0, t + 0.02, dur / 3);
    car.connect(env).connect(bellBus);
    for (const x of [car, mod]) {
      x.start(t);
      x.stop(t + dur * 2);
    }
  }

  function kick(t, vel) {
    const o = ac.createOscillator();
    o.frequency.setValueAtTime(115, t);
    o.frequency.exponentialRampToValueAtTime(44, t + 0.11);
    const env = ac.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.75 * vel, t + 0.004);
    env.gain.setTargetAtTime(0, t + 0.02, 0.11);
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 180; // soft and round, no click
    o.connect(env).connect(lp).connect(kickBus);
    o.start(t);
    o.stop(t + 0.7);
  }

  function duck(t) {
    pump.gain.setValueAtTime(1, t);
    pump.gain.linearRampToValueAtTime(0.62, t + 0.015);
    pump.gain.setTargetAtTime(1, t + 0.06, 0.12);
  }

  function hat(t, decay, vel) {
    const s = ac.createBufferSource();
    s.buffer = noiseBuf;
    s.playbackRate.value = 0.9 + 0.2 * rnd();
    const env = ac.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.09 * vel, t + 0.002);
    env.gain.setTargetAtTime(0, t + 0.003, decay);
    const p = ac.createStereoPanner();
    p.pan.value = (rnd() - 0.5) * 0.5;
    s.connect(env).connect(p).connect(hatBus);
    s.start(t, rnd() * 0.5);
    s.stop(t + decay * 8);
  }
}

function mtof(m) {
  return 440 * 2 ** ((m - 69) / 12);
}

function whiteNoise(ac, seconds, rnd) {
  const b = ac.createBuffer(1, Math.floor(ac.sampleRate * seconds), ac.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1;
  return b;
}

/** Stereo hall impulse response: decorrelated noise, exponential decay, darkening tail. */
function hallIR(ac, seconds, rnd) {
  const n = Math.floor(ac.sampleRate * seconds);
  const b = ac.createBuffer(2, n, ac.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const x = i / n;
      const k = 0.15 + 0.8 * x; // one-pole low-pass gets darker over time
      lp += (rnd() * 2 - 1 - lp) * (1 - k);
      const pre = i < ac.sampleRate * 0.02 ? 0 : 1; // 20 ms pre-delay
      d[i] = lp * Math.exp(-x * 6.5) * pre;
    }
  }
  return b;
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
