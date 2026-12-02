import { damp } from '../core/math.js';

/**
 * ANIMATIONS — owner: "lights & animations" thread.
 *
 * Basic versions are wired up so the scaffold is usable. TODO (thread): door
 * swing with a slight lift + overshoot, gas-strut easing for hood/trunk, steering
 * wheel rotation linked to `steer`, floor grid scroll while driving, body roll /
 * pitch, turntable, hoist easing, engine idle shake.
 *
 * State keys: doorL, doorR, hood, trunk (0..1), driving, speedKmh, steer (-1..1),
 * turntable, hoist (0..1).
 */
const DOOR_MAX = 1.15; // rad
const HOOD_MAX = 1.0;
const TRUNK_MAX = 1.05;

export function createAnimations(ctx) {
  const { anchors, state } = ctx;
  const cur = { doorL: 0, doorR: 0, hood: 0, trunk: 0, steer: 0, hoist: 0 };
  let wheelAngle = 0;

  return {
    update(dt) {
      let changed = false;
      for (const k of Object.keys(cur)) {
        const target = state.get(k);
        if (Math.abs(cur[k] - target) > 1e-4) {
          cur[k] = damp(cur[k], target, 5, dt);
          if (Math.abs(cur[k] - target) < 1e-3) cur[k] = target;
          changed = true;
        }
      }
      anchors.doorR.rotation.y = cur.doorR * DOOR_MAX;
      anchors.doorL.rotation.y = -cur.doorL * DOOR_MAX;
      anchors.hood.rotation.z = cur.hood * HOOD_MAX;
      anchors.trunk.rotation.z = -cur.trunk * TRUNK_MAX;
      anchors.root.position.y = cur.hoist * 1.4;
      for (const c of Object.values(anchors.corners)) {
        if (c.front) c.steer.rotation.y = cur.steer * 0.5 * (c.side > 0 ? 1 : 1);
      }

      if (state.get('driving')) {
        const v = state.get('speedKmh') / 3.6;
        wheelAngle += (v / 0.34) * dt;
        for (const c of Object.values(anchors.corners)) c.spin.rotation.z = c.side > 0 ? -wheelAngle : wheelAngle;
        changed = true;
      }
      if (state.get('turntable')) {
        anchors.root.rotation.y += dt * 0.25;
        changed = true;
      }
      return changed;
    },
  };
}
