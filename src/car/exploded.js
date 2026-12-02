import { damp } from '../core/math.js';

/**
 * EXPLODED VIEW — owner: "mechanical & exploded view" thread.
 *
 * Moves every registered part from its rest position (userData.basePos) by
 * userData.explode × eased(state.explode), staggered by userData.explodeDelay.
 * TODO (thread): part labels/leader lines, hover highlight, isolate-system filter,
 * x-ray interplay. The basic animation below already works for all modules.
 */
export function createExploded(ctx) {
  const { state, parts } = ctx;
  let t = 0;
  return {
    update(dt) {
      const target = state.get('explode');
      if (Math.abs(target - t) < 1e-4) return false;
      t = Math.abs(target - t) < 0.001 ? target : damp(t, target, 4, dt);
      for (const o of parts.items) {
        const d = o.userData.explodeDelay || 0;
        const k = Math.min(1, Math.max(0, (t - d) / (1 - d)));
        const e = k * k * (3 - 2 * k);
        o.position.copy(o.userData.basePos).addScaledVector(o.userData.explode, e);
      }
      return true;
    },
  };
}
