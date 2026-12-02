import { DIM } from './dimensions.js';
import { damp } from '../core/math.js';
import { buildFrontSeat, buildRearSeat } from './interior/seats.js';
import { buildDashboard } from './interior/dashboard.js';
import { buildSteering, WHEEL } from './interior/steering.js';
import { buildFloor, buildConsole, buildPedals, buildOverhead } from './interior/cabin.js';
import { buildDoorCard } from './interior/doors.js';
import { createScreens } from './interior/screens.js';

/**
 * INTERIOR (CABIN) — owner: "interior" thread.
 *
 * A fully procedural 2+2 cabin under `ctx.anchors.interior` (car space), left-hand
 * drive. Helpers live in ./interior/:
 *   kit.js        Batch (merge-by-material), sweep (profile skinning), body-skin lookup
 *   seats.js      sport buckets from one parametric pad generator (channels, bolsters, stitching)
 *   dashboard.js  swept dash clipped to the body, binnacle, vents, centre stack, screens
 *   steering.js   flat-bottom wheel + column (wheel turns with `steer`)
 *   screens.js    canvas atlas for cluster + centre display, drivetrain model for the gauges
 *   cabin.js      floor pan, tunnel, firewall, tubs, bulkhead, console, pedals, overhead
 *   doors.js      door cards contoured to the door skin (ride on anchors.doorL / doorR)
 *
 * Draw calls: every part is baked into one mesh per material (≈ 60 for the cabin).
 * Idle cost: zero. `update` only reports a change while a pedal or gauge needle moves.
 * The steering wheel group is named `steeringWheel`; animations.js turns it.
 */
export function createInterior(ctx) {
  const { anchors, materials: M, parts, state, quality } = ctx;
  const detail = quality?.settings?.detail ?? 1;
  const root = anchors.interior;
  const driverZ = -DIM.seatZ;

  // ---------- structure ----------
  const floor = buildFloor(M, detail);
  root.add(floor);
  parts.register(floor, { id: 'cabin-floor', explode: [0, 0.3, 0], delay: 0.05 });

  // ---------- seats ----------
  for (const side of [-1, 1]) {
    const seat = buildFrontSeat(M, side, detail);
    seat.position.set(DIM.frontSeatX, DIM.floorY, side * DIM.seatZ);
    root.add(seat);
    parts.register(seat, { id: 'seat-front', explode: [-0.1, 0.85, side * 0.5], delay: 0.2 });
  }
  const rearBatch = buildRearSeat(M, detail, undefined, -0.34);
  buildRearSeat(M, detail, rearBatch, 0.34);
  const rear = rearBatch.build();
  rear.position.set(DIM.rearSeatX, 0.36, 0);
  root.add(rear);
  parts.register(rear, { id: 'seat-rear', explode: [-0.45, 0.8, 0], delay: 0.25 });

  // ---------- dashboard + screens ----------
  const { dashboard, cluster, infotainment } = buildDashboard(M, { detail, driverZ, eye: DIM.driverEye });
  root.add(dashboard, cluster, infotainment);
  parts.register(dashboard, { id: 'dashboard', explode: [0.5, 1.0, 0], delay: 0.15 });
  parts.register(cluster, { id: 'instrument-cluster', explode: [0.25, 1.35, 0], delay: 0.2 });
  parts.register(infotainment, { id: 'infotainment', explode: [0.2, 1.25, 0], delay: 0.2 });

  // ---------- steering ----------
  const hub = [WHEEL.hub[0], WHEEL.hub[1], driverZ];
  const steering = buildSteering(M, hub, detail);
  root.add(steering.column);
  parts.register(steering.column, { id: 'steering-wheel', explode: [-0.35, 0.95, 0], delay: 0.22 });

  // ---------- console, pedals, overhead ----------
  const consoleGroup = buildConsole(M, detail);
  root.add(consoleGroup);
  parts.register(consoleGroup, { id: 'center-console', explode: [0, 0.6, 0], delay: 0.12 });

  const pedals = buildPedals(M, driverZ);
  root.add(pedals.group);
  parts.register(pedals.group, { id: 'pedal-box', explode: [0.3, 0.45, 0], delay: 0.1 });

  const overhead = buildOverhead(M);
  root.add(overhead);
  parts.register(overhead, { id: 'rear-view-mirror', explode: [0, 0.7, 0], delay: 0.3 });

  // ---------- door cards ride on the door pivots ----------
  for (const [pivot, side] of [[anchors.doorL, -1], [anchors.doorR, 1]]) {
    const card = buildDoorCard(M, side, detail);
    card.position.copy(pivot.position).negate();
    pivot.add(card);
    parts.register(card, { id: 'door-card', explode: [0, 0, -side * 0.32], delay: 0.3 });
  }

  // ---------- live parts ----------
  const screens = createScreens(ctx, DIM.wheelRadius);
  const cur = { brake: 0, throttle: 0 };

  return {
    update(dt, time) {
      let changed = screens.update(dt, time);

      // pedals: brake pressed with the brake lights, throttle while driving
      // (ctx.vehicle is published by animations.js when present)
      const v = ctx.vehicle;
      const tb = state.get('brakeLights') || v?.braking ? 1 : 0;
      const accel = v ? v.accel > 0.05 : state.get('driving');
      const tt = accel && state.get('engineRunning') ? (v ? Math.min(1, 0.3 + v.accel / 6) : 0.35) : 0;
      for (const [k, t] of [['brake', tb], ['throttle', tt]]) {
        if (Math.abs(cur[k] - t) > 1e-3) {
          cur[k] = damp(cur[k], t, 10, dt);
          if (Math.abs(cur[k] - t) < 2e-3) cur[k] = t;
          changed = true;
        }
      }
      pedals.brake.rotation.z = cur.brake * 0.22;
      pedals.throttle.rotation.z = -cur.throttle * 0.25;
      return changed;
    },
  };
}
