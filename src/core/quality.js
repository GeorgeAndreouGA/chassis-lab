/**
 * ADAPTIVE QUALITY — owner: "adaptive quality" thread.
 *
 * Contract (used by main.js, keep these signatures):
 *   const q = new Quality(renderer, gpu, state, bus)
 *   q.settings            -> current tier settings object (see TIERS)
 *   q.tier                -> 'low' | 'medium' | 'high' | 'ultra'
 *   q.beginFrame()/q.endFrame(dtMs, continuous) -> called around every rendered frame;
 *                            `continuous` is true while animations/camera keep rendering
 *   q.pixelRatio          -> effective pixel ratio to use this frame
 *   emits bus 'quality:change' { tier, settings } whenever settings change
 *
 * How it works
 * ------------
 * The app renders on demand, so there are two very different situations:
 *
 *  1. Motion (orbiting, doors swinging, driving): frames arrive back to back and must
 *     hit the frame budget. Dynamic resolution scales the pixel ratio down (never
 *     below the tier's `minScale`) from a rolling window of frame times, and back up
 *     when there is headroom. If the minimum scale still misses the budget, `auto`
 *     drops a tier; sustained headroom at full scale raises one.
 *  2. Still: a single frame costs nothing next to the idle GPU, so ~250 ms after
 *     motion stops we restore full resolution and draw one crisp "refine" frame.
 *     Higher tiers render above the display's pixel ratio (supersampling) for stills.
 *
 * Tier changes recompile shaders (clearcoat, shadows), which stalls the Pi for a few
 * hundred ms, so they have a cooldown, a warm-up during which frame times are
 * ignored, and a per-session memory of tiers that already failed (hysteresis).
 *
 * Debug: `?quality=low|medium|high|ultra` forces a tier; `?autoquality=0` freezes
 * tier switching; `window.chassis.app.quality.stats` shows the controller state.
 */

/**
 * Tier settings. Pi 5 (VideoCore VII) at 1080p starts on `medium`: MSAA from the
 * context, clearcoat paint, no shadow maps, no post-processing.
 *
 *  maxPixelRatio  hard cap on the backing-store pixel ratio
 *  supersample    multiplier over devicePixelRatio for still frames (capped by max)
 *  minScale       lowest dynamic-resolution scale while moving
 *  shadows        real-time shadow map from the key light (baked contact shadow otherwise)
 *  bloom          UnrealBloom via EffectComposer (renderModes.render)
 *  detail         geometry detail hint for procedural generators (segments multiplier)
 *  envSize        cube face size of the garage reflection capture (baked once at start-up)
 *  garageTex      resolution scale of the garage's baked canvas textures (start-up)
 *  floorMirror    planar car reflection in the floor: target size as a fraction of the
 *                 canvas, 0 = off (box-projected garage reflections still show)
 */
export const TIERS = {
  low: {
    maxPixelRatio: 0.75, supersample: 1, minScale: 0.5,
    envSize: 128, garageTex: 0.5, floorMirror: 0,
    shadows: false, shadowSize: 512, bloom: false, clearcoat: false, detail: 0.6,
    bloomStrength: 0, bloomRadius: 0, bloomThreshold: 1,
  },
  medium: {
    maxPixelRatio: 1.0, supersample: 1, minScale: 0.6,
    envSize: 256, garageTex: 1, floorMirror: 0,
    shadows: false, shadowSize: 1024, bloom: false, clearcoat: true, detail: 1.0,
    bloomStrength: 0, bloomRadius: 0, bloomThreshold: 1,
  },
  high: {
    maxPixelRatio: 1.5, supersample: 1.25, minScale: 0.7,
    envSize: 512, garageTex: 1, floorMirror: 0.5,
    shadows: true, shadowSize: 1024, bloom: false, clearcoat: true, detail: 1.0,
    bloomStrength: 0, bloomRadius: 0, bloomThreshold: 1,
  },
  ultra: {
    maxPixelRatio: 2.0, supersample: 1.5, minScale: 0.75,
    envSize: 512, garageTex: 1, floorMirror: 0.75,
    shadows: true, shadowSize: 2048, bloom: true, clearcoat: true, detail: 1.4,
    // Threshold above 1.0 (HDR, pre tone mapping): emissive lamps (headlights, DRL,
    // brake lights) glow, paint reflections of the studio do not.
    bloomStrength: 0.45, bloomRadius: 0.3, bloomThreshold: 1.0,
  },
};

export const TIER_ORDER = ['low', 'medium', 'high', 'ultra'];

/**
 * Phones and tablets (core/device.js). Their screens are 2-3x devicePixelRatio but
 * small, so a pixel ratio of 1 looks soft; 1.5 on a 390 px wide phone is ~0.75 MP,
 * still well under the Pi's 2 MP at 1080p. Dynamic resolution scales down from here.
 * No supersampling: the panel is already dense. Phones never auto-raise to ultra
 * (bloom + 2048 shadows): heat and battery matter more than the last 5%.
 */
export const MOBILE = {
  maxPixelRatio: { low: 1.0, medium: 1.5, high: 2.0, ultra: 2.0 },
  phoneMaxAutoTier: 'high',
  phoneSettings: { garageTex: 0.5 },
};

/** Controller tuning. Frame times in ms. */
export const TUNING = {
  targetFps: 30, // performance budget from ARCHITECTURE.md (Pi 5 @ 1080p)
  raiseFps: 50, // frame rate that counts as "headroom"
  windowMs: 600, // evaluate dynamic resolution this often while moving
  minSamples: 4, // a very slow GPU must still be able to trigger a downgrade
  scaleStep: 0.05, // quantise scale so the canvas is not reallocated every window
  maxStepDown: 0.2,
  maxStepUp: 0.1,
  refineDelayMs: 250, // still-frame refine after motion stops
  warmupMs: 700, // ignore frame times after a tier/resolution change (shader compiles)
  tierCooldownMs: 4000,
  dropAfterWindows: 2, // consecutive windows at minScale and over budget
  raiseAfterMs: 5000, // sustained headroom at full scale before raising a tier
};

const STORE_KEY = 'chassis-lab:quality:';

export class Quality {
  constructor(renderer, gpu, state, bus, device = null) {
    this.renderer = renderer;
    this.gpu = gpu;
    this.device = device ?? {};
    this.state = state;
    this.bus = bus;
    this.scale = 1;
    this.fps = 0;
    /** Set by renderModes so the controller can request a refine frame. */
    this.invalidate = () => {};

    const params = new URLSearchParams(location.search);
    this._forced = TIERS[params.get('quality')] ? params.get('quality') : null;
    this._autoEnabled = params.get('autoquality') !== '0';

    this._samples = [];
    this._windowStart = 0;
    this._lastFrameAt = 0;
    this._warmUntil = 0;
    this._lastTierChange = 0;
    this._overBudgetWindows = 0;
    this._headroomSince = 0;
    this._failed = new Set(); // tiers auto already dropped out of this session
    this._refineTimer = 0;
    this._stillScale = 0;
    this._moving = false;
    this._frameMs = 0;

    this.tier = this.#initialTier();
    state.on('quality', (v) => {
      this._failed.clear();
      this.setTier(v === 'auto' ? this.#initialTier() : v);
    });
  }

  /** Detected starting tier, refined by what auto settled on last time on this GPU. */
  #initialTier() {
    if (this._forced) return this._forced;
    let base = 'high';
    if (this.gpu.isSoftware) base = 'low';
    else if (this.gpu.isPi || this.gpu.isMobile || this.device.touch) base = 'medium';
    const learned = this.#load();
    return learned && TIERS[learned] ? learned : base;
  }

  #storeKey() {
    return STORE_KEY + this.gpu.name;
  }

  #load() {
    try {
      return localStorage.getItem(this.#storeKey());
    } catch {
      return null;
    }
  }

  #save(tier) {
    try {
      localStorage.setItem(this.#storeKey(), tier);
    } catch {
      /* private mode / blocked storage: learning is a nicety */
    }
  }

  get settings() {
    if (!this.device.phone) return TIERS[this.tier];
    // phones: the garage's baked canvases at half resolution (a 1024 px wall is
    // already sharper than a phone screen shows it), saves ~40 MB of GPU memory
    this._phone ??= {};
    return (this._phone[this.tier] ??= { ...TIERS[this.tier], ...MOBILE.phoneSettings });
  }

  /** True when the controller may change tiers on its own. */
  get auto() {
    return this._autoEnabled && !this._forced && this.state.get('quality') === 'auto';
  }

  /** Full-quality pixel ratio for this tier (still frames). */
  get basePixelRatio() {
    const s = this.settings;
    const dpr = window.devicePixelRatio || 1;
    if (this.device.touch) return Math.min(MOBILE.maxPixelRatio[this.tier], dpr);
    return Math.min(s.maxPixelRatio, dpr * s.supersample);
  }

  get pixelRatio() {
    // Quantise so tiny float drift never triggers a canvas reallocation.
    return Math.round(this.basePixelRatio * this.scale * 100) / 100;
  }

  /** Snapshot for the HUD / console / tests. */
  get stats() {
    return {
      tier: this.tier,
      auto: this.auto,
      scale: this.scale,
      pixelRatio: this.pixelRatio,
      fps: Math.round(this.fps),
      moving: this._moving,
      failed: [...this._failed],
    };
  }

  setTier(tier) {
    if (!TIERS[tier]) return;
    this.tier = tier;
    this.scale = 1;
    this._stillScale = 0;
    this._samples.length = 0;
    this._overBudgetWindows = 0;
    this._headroomSince = 0;
    const now = performance.now();
    this._lastTierChange = now;
    this._warmUntil = now + TUNING.warmupMs * 2;
    this.bus.emit('quality:change', { tier, settings: this.settings });
    this.invalidate();
  }

  beginFrame() {}

  /**
   * @param dtMs        time since the previous animation frame (main caps it at 100 ms)
   * @param continuous  true while something keeps the loop rendering
   */
  endFrame(dtMs, continuous = false) {
    const now = performance.now();
    // Only back-to-back frames say anything about throughput. The first frame of a
    // motion run carries the idle gap before it, so it is skipped. Wall time between
    // frames is used rather than `dtMs`, which main caps at 100 ms and would hide how
    // slow a struggling GPU really is.
    const gap = now - this._lastFrameAt;
    const backToBack = continuous && this._moving && gap < 2000;
    if (continuous && !this._moving) this.#resumeMotionScale();
    this._lastFrameAt = now;
    this._moving = continuous;
    if (backToBack) this._frameMs = this._frameMs ? this._frameMs * 0.8 + gap * 0.2 : gap;

    if (continuous) this.#scheduleRefine();
    if (!backToBack) return;

    if (now < this._warmUntil) {
      this._samples.length = 0;
      return;
    }
    if (!this._samples.length) this._windowStart = now;
    this._samples.push(gap);

    if (now - this._windowStart >= TUNING.windowMs && this._samples.length >= TUNING.minSamples) {
      this.#evaluate(now);
      this._samples.length = 0;
    }
  }

  #evaluate(now) {
    const sorted = this._samples.slice().sort((a, b) => a - b);
    const p50 = sorted[Math.floor(sorted.length * 0.5)];
    const p90 = sorted[Math.floor(sorted.length * 0.9)];
    this.fps = 1000 / p50;

    const budget = 1000 / TUNING.targetFps;
    const fast = 1000 / TUNING.raiseFps;
    const s = this.settings;
    let next = this.scale;

    if (p50 > budget * 1.05) {
      // GPU cost is roughly proportional to pixel count, i.e. scale².
      const ideal = this.scale * Math.sqrt(budget / p50) * 0.95;
      next = Math.max(ideal, this.scale - TUNING.maxStepDown);
    } else if (p90 < fast && this.scale < 1) {
      const ideal = this.scale * Math.sqrt(budget / p90) * 0.8;
      next = Math.min(ideal, this.scale + TUNING.maxStepUp);
    }
    next = Math.min(1, Math.max(s.minScale, quantise(next, TUNING.scaleStep)));
    if (next !== this.scale) {
      this.scale = next;
      this._warmUntil = now + TUNING.warmupMs * 0.5; // buffer realloc hitch
    }

    if (!this.auto || now - this._lastTierChange < TUNING.tierCooldownMs) return;

    // Tier drop: already at the lowest scale and still over budget.
    const atFloor = this.scale <= s.minScale + 1e-6;
    this._overBudgetWindows = atFloor && p50 > budget * 1.1 ? this._overBudgetWindows + 1 : 0;
    if (this._overBudgetWindows >= TUNING.dropAfterWindows) {
      const i = TIER_ORDER.indexOf(this.tier);
      if (i > 0) {
        this._failed.add(this.tier);
        this.#switch(TIER_ORDER[i - 1]);
      }
      return;
    }

    // Tier raise: full scale with lots of headroom, sustained.
    const roomy = this.scale >= 1 && p90 < fast;
    if (!roomy) {
      this._headroomSince = 0;
      return;
    }
    this._headroomSince ||= now;
    if (now - this._headroomSince >= TUNING.raiseAfterMs) {
      const up = TIER_ORDER[TIER_ORDER.indexOf(this.tier) + 1];
      const capped = this.device.phone && TIER_ORDER.indexOf(up) > TIER_ORDER.indexOf(MOBILE.phoneMaxAutoTier);
      if (up && !capped && !this._failed.has(up)) this.#switch(up);
      else this._headroomSince = now;
    }
  }

  #switch(tier) {
    this.setTier(tier);
    this.#save(tier);
  }

  /** After motion stops, go back to full resolution and draw one crisp frame. */
  #scheduleRefine() {
    clearTimeout(this._refineTimer);
    this._refineTimer = setTimeout(() => {
      this._moving = false;
      if (this.scale !== 1) {
        this._stillScale = this.scale;
        this.scale = 1;
        this.invalidate();
      }
    }, Math.max(TUNING.refineDelayMs, 3 * (this._frameMs || 0)));
  }

  /**
   * Start of a motion run: resume at the scale the controller had learned, instead
   * of running each drag at full (supersampled) resolution until the next window.
   */
  #resumeMotionScale() {
    if (this._stillScale && this.scale === 1) {
      this.scale = this._stillScale;
      this._warmUntil = performance.now() + TUNING.warmupMs * 0.5;
    }
    this._stillScale = 0;
  }
}

function quantise(v, step) {
  return Math.round(v / step) * step;
}
