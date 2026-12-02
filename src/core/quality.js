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
 * TODO (thread): dynamic resolution scaling from frame-time history, automatic tier
 * drop/raise with hysteresis, Pi 5 (VideoCore VII) tuned defaults, bloom on ultra
 * via EffectComposer, shadow map toggling, geometry detail hint for generators.
 */
export const TIERS = {
  low: { maxPixelRatio: 0.75, minScale: 0.5, shadows: false, shadowSize: 512, bloom: false, clearcoat: false, detail: 0.6 },
  medium: { maxPixelRatio: 1.0, minScale: 0.6, shadows: false, shadowSize: 1024, bloom: false, clearcoat: true, detail: 1.0 },
  high: { maxPixelRatio: 1.5, minScale: 0.75, shadows: true, shadowSize: 1024, bloom: false, clearcoat: true, detail: 1.0 },
  ultra: { maxPixelRatio: 2.0, minScale: 1.0, shadows: true, shadowSize: 2048, bloom: true, clearcoat: true, detail: 1.4 },
};

export class Quality {
  constructor(renderer, gpu, state, bus) {
    this.renderer = renderer;
    this.gpu = gpu;
    this.state = state;
    this.bus = bus;
    this.scale = 1;
    this.fps = 0;
    this._acc = 0;
    this._frames = 0;
    this.tier = this.#initialTier();
    state.on('quality', (v) => this.setTier(v === 'auto' ? this.#initialTier() : v));
  }

  #initialTier() {
    const forced = new URLSearchParams(location.search).get('quality');
    if (forced && TIERS[forced]) return forced;
    if (this.gpu.isSoftware) return 'low';
    if (this.gpu.isPi || this.gpu.isMobile) return 'medium';
    return 'high';
  }

  get settings() {
    return TIERS[this.tier];
  }

  get pixelRatio() {
    return Math.min(window.devicePixelRatio, this.settings.maxPixelRatio) * this.scale;
  }

  setTier(tier) {
    if (!TIERS[tier]) return;
    this.tier = tier;
    this.scale = 1;
    this.bus.emit('quality:change', { tier, settings: this.settings });
  }

  beginFrame() {}

  endFrame(dtMs) {
    this._acc += dtMs;
    this._frames++;
    if (this._acc >= 1000) {
      this.fps = (this._frames * 1000) / this._acc;
      this._acc = 0;
      this._frames = 0;
    }
  }
}
