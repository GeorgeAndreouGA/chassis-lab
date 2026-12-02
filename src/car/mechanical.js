import * as THREE from 'three';
import { damp, clamp } from '../core/math.js';
import { makeSeg } from './mech/build.js';
import { buildEngine, poseEngine } from './mech/engine.js';
import { buildDrivetrain, FINAL_DRIVE } from './mech/drivetrain.js';
import { buildChassis } from './mech/chassis.js';

/**
 * MECHANICAL — owner: "mechanical & exploded view" thread.
 *
 * Builds the powertrain, chassis, suspension and brakes (all procedural):
 *   mech/engine.js      turbo inline-4: block, head, cams, pistons, crank, timing,
 *                       accessory drive, manifolds, turbo, cooling + charge air
 *   mech/drivetrain.js  clutch, gearbox, propshaft, diff, half shafts, exhaust,
 *                       fuel tank, battery
 *   mech/chassis.js     crash structure, subframes, anti-roll bars, steering,
 *                       brake booster, wishbones, coilovers, knuckles, brakes
 *
 * Every part is merged to one mesh per material and registered with an explode
 * offset and an entry in src/data/mechanicalParts.js.
 *
 * Animation (render-on-demand friendly: update() returns true only while moving):
 *  - engineRunning: crank, pistons/rods (slider-crank), cams at half speed,
 *    pulleys by diameter ratio, flywheel + clutch, turbo, fan. Shown in slow motion
 *    (state.engineSlowMo × real rpm) so the motion is readable at 30 fps.
 *  - driving: propshaft and half shafts follow the rear wheels.
 */
const IDLE_RPM = 850;

export function createMechanical(ctx) {
  const { anchors, materials: M, parts, state, quality, ui } = ctx;
  const seg = makeSeg(quality?.settings?.detail ?? 1);

  const part = (id, explode, delay, build, parent = anchors.mechanical) => {
    const g = new THREE.Group();
    g.name = id;
    build(g);
    parent.add(g);
    parts.register(g, { id, explode, delay });
    return g;
  };

  const kit = { M, seg, part, anchors };
  const engine = buildEngine(kit);
  const driveline = buildDrivetrain(kit);
  buildChassis(kit);

  let theta = 0;
  let rpm = 0;
  let lastWheel = null;
  poseEngine(engine, theta);

  ui?.section('Motion', 'Engine')
    .slider('engineSlowMo', 'Animation speed', 0.02, 1, 0.01, (v) => (v >= 0.995 ? 'real time' : `×${v.toFixed(2)} slow-mo`))
    .note('Turn the engine on and open the exploded view to watch pistons, crank and cams move.');

  return {
    get rpm() {
      return rpm;
    },
    update(dt) {
      let changed = false;

      // ---- engine speed ----
      const running = state.get('engineRunning');
      const driving = state.get('driving');
      const target = running ? (driving ? clamp(state.get('speedKmh') * 38, IDLE_RPM, 6500) : IDLE_RPM) : 0;
      if (rpm !== target) {
        rpm = damp(rpm, target, running ? 3 : 1.5, dt);
        if (Math.abs(rpm - target) < 5) rpm = target;
      }
      if (rpm > 0) {
        const slow = state.get('engineSlowMo') ?? 0.1;
        const omega = (rpm / 60) * Math.PI * 2 * slow;
        theta = (theta + omega * dt) % (Math.PI * 8);
        poseEngine(engine, theta);
        for (const s of driveline.crankSpinners) s.rotation.x = theta;
        if (engine.turbo) engine.turbo.rotation.x += omega * dt * 6 * (rpm / 3000);
        if (engine.fan) engine.fan.rotation.x -= Math.min(omega, 40) * dt * 0.8;
        changed = true;
      }

      // ---- driveline follows the rear wheels ----
      const w = anchors.corners.RR.spin.rotation.z;
      if (w !== lastWheel) {
        lastWheel = w;
        for (const h of driveline.halfShafts) h.rotation.z = w;
        if (driveline.prop) driveline.prop.rotation.x = -w * FINAL_DRIVE;
        changed = true;
      }
      return changed;
    },
  };
}
