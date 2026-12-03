/**
 * Background music: "Night Garage" (public/audio/music.mp3), a slow deep-house /
 * lounge loop composed in code for this app (tools/music/compose.js), so it needs
 * no licence. ~800 KB, fetched only once music actually starts.
 *
 * The car always wins:
 *  - the track is mastered to -18 LUFS and plays at -28 LUFS at the default volume,
 *    while a synthesized engine idles at about -18 to -21 LUFS and revs or a horn
 *    reach about -11;
 *  - while the engine runs, music ducks 6 dB, and 10 dB under the horn;
 *  - while engine sound is on, music can never be louder than that ducked level
 *    scaled by the engine volume, whatever the music slider says.
 *
 * The loop is decoded once into an AudioBuffer and played with a looping
 * AudioBufferSourceNode: an <audio loop> element leaves a gap at the seam on most
 * browsers (MP3 padding), which is audible in sustained pads.
 */
const TRACK_URL = `${import.meta.env?.BASE_URL ?? '/'}audio/music.mp3`;
const LOOP_SECONDS = 80; // 32 bars at 96 bpm (tools/music/compose.js); the file has 1 s more
const MAX_GAIN = 1.26; // slider at 100 %: -16 LUFS
const DUCK_ENGINE = 0.5; // -6 dB while the engine runs
const DUCK_HORN = 0.32; // -10 dB under the horn
const DEFAULT_ENGINE_GAIN = 0.49; // engine master gain at the default sound volume (0.7²)
const DEFAULT_MUSIC_GAIN = MAX_GAIN * 0.25; // music slider default 0.5 → 0.5²

export class Music {
  constructor(ac, out) {
    this.ac = ac;
    this.gain = ac.createGain();
    this.gain.gain.value = 0;
    this.gain.connect(out);
    this.buffer = null;
    this.loading = null;
    this.source = null;
    this.level = -1;
  }

  /** Start (fetches and decodes the track the first time). */
  async play() {
    this.wanted = true;
    if (this.source) return;
    try {
      this.buffer ??= await (this.loading ??= this.#load());
    } catch (e) {
      this.loading = null;
      console.warn('[music] could not load', e);
      return;
    }
    if (!this.wanted || this.source) return;
    const s = this.ac.createBufferSource();
    s.buffer = this.buffer;
    s.loop = true;
    s.loopStart = 0;
    s.loopEnd = Math.min(LOOP_SECONDS, this.buffer.duration);
    s.connect(this.gain);
    s.start();
    this.source = s;
    // fade in from silence
    const t = this.ac.currentTime;
    this.gain.gain.cancelScheduledValues(t);
    this.gain.gain.setValueAtTime(0, t);
    this.gain.gain.setTargetAtTime(Math.max(0, this.level), t, 1.2);
  }

  stop() {
    this.wanted = false;
    const s = this.source;
    if (!s) return;
    this.source = null;
    const t = this.ac.currentTime;
    this.gain.gain.cancelScheduledValues(t);
    this.gain.gain.setValueAtTime(this.gain.gain.value, t);
    this.gain.gain.setTargetAtTime(0, t, 0.25);
    s.stop(t + 1.5);
  }

  /**
   * @param {number} volume  music slider 0..1
   * @param {object} car     { soundGain: engine master gain (0 = muted), running, horn }
   */
  mix(volume, { soundGain, running, horn }) {
    let g = MAX_GAIN * volume * volume;
    if (soundGain > 0 && (running || horn)) {
      const duck = horn ? DUCK_HORN : DUCK_ENGINE;
      // never above the default ducked level, scaled with the engine volume
      g = Math.min(g * duck, DEFAULT_MUSIC_GAIN * duck * (soundGain / DEFAULT_ENGINE_GAIN));
    }
    if (Math.abs(g - this.level) < 1e-4) return;
    const down = g < this.level;
    this.level = g;
    if (!this.source) return;
    // duck fast, recover slowly, like a broadcast ducker
    this.gain.gain.setTargetAtTime(g, this.ac.currentTime, down ? 0.08 : 0.9);
  }

  async #load() {
    const res = await fetch(TRACK_URL);
    if (!res.ok) throw new Error(`${res.status} ${TRACK_URL}`);
    const data = await res.arrayBuffer();
    // Safari < 14.1 only has the callback form
    return new Promise((ok, fail) => {
      const p = this.ac.decodeAudioData(data, ok, fail);
      p?.catch?.(fail);
    });
  }
}
