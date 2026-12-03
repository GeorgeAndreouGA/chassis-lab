import * as THREE from 'three';
import { damp, clamp } from '../core/math.js';
import { makeSeg } from './mech/build.js';
import { buildEngine, poseEngine } from './mech/engine.js';
import { buildDrivetrain } from './mech/drivetrain.js';
import { buildCooling } from './mech/cooling.js';
import { buildChassis } from './mech/chassis.js';
import { computeLayout, toCar } from './mech/layout.js';
import { describeCar } from './mech/describe.js';
import { powertrainFor } from '../data/powertrains.js';
import { VIEWS } from '../core/cameraRig.js';

/**
 * MECHANICAL — owner: "mechanical & exploded view" thread.
 *
 * Builds THIS car's real mechanical layout once its model has loaded (the wheel
 * centres and body size come from the model), from src/data/powertrains.js:
 *   mech/layout.js      where the engine sits, its banks / crank throws / bore / stroke
 *   mech/engine.js      the engine itself (flat, inline, V, W, Wankel), heads, cams,
 *                       pistons, intake, exhaust headers, turbos / supercharger
 *   mech/drivetrain.js  clutch / dual clutch / converter, gearbox where it really is,
 *                       props, diffs, half shafts, hybrid + EV motors and batteries,
 *                       exhaust, fuel tank, 12 V battery
 *   mech/cooling.js     radiators, fans, intercoolers, charge pipes, air filters
 *   mech/chassis.js     crash structure, subframes, steering, suspension type, brakes
 *   mech/describe.js    part-inspector text rewritten for the car
 *
 * Every part is merged to one mesh per material and registered with an explode
 * offset. A different car (car:loaded with another id) rebuilds everything.
 *
 * Animation (render-on-demand friendly: update() returns true only while moving):
 *  - engineRunning: crank, pistons/rods (slider-crank per bank), cams at half speed,
 *    pulleys, flywheel + clutch, turbos, fans; Wankel rotors orbit at 1/3 speed.
 *    Slow motion: state.engineSlowMo × real rpm, so it reads at 30 fps.
 *  - driving: propshafts and half shafts follow the wheels.
 */
const IDLE_RPM = 850;

export function createMechanical(ctx) {
  const { anchors, materials: M, parts, state, quality, ui, bus } = ctx;
  const seg = makeSeg(quality?.settings?.detail ?? 1);

  let built = null; // { id, groups: [], mats: [], engine, driveline, cooling, redline }
  let theta = 0;
  let rpm = 0;
  let lastWheel = null;

  function part(id, explode, delay, build, parent = anchors.mechanical) {
    const g = new THREE.Group();
    g.name = id;
    build(g);
    g.traverse((o) => {
      if (o.isMesh) o.castShadow = o.receiveShadow = true;
    });
    parent.add(g);
    parts.register(g, { id, explode, delay });
    built.groups.push(g);
    return g;
  }

  function dispose() {
    if (!built) return;
    const geos = new Set();
    for (const g of built.groups) {
      parts.unregister?.(g);
      g.traverse((o) => o.geometry && geos.add(o.geometry));
      g.removeFromParent();
    }
    for (const geo of geos) geo.dispose();
    for (const m of built.mats) m.dispose();
    if (built.frame) built.frame.removeFromParent();
    built = null;
  }

  /** Package numbers from the loaded model: wheel centres + body bounds. */
  function measure() {
    const c = anchors.corners;
    const box = new THREE.Box3().setFromObject(anchors.body);
    const size = box.getSize(new THREE.Vector3());
    const axleF = (c.FL.group.position.x + c.FR.group.position.x) / 2;
    const axleR = (c.RL.group.position.x + c.RR.group.position.x) / 2;
    const wheelY = (c.RL.group.position.y + c.RR.group.position.y) / 2;
    const wheelYF = (c.FL.group.position.y + c.FR.group.position.y) / 2;
    const ok = Number.isFinite(box.min.x) && size.x > 2.5;
    return {
      axleF,
      axleR,
      wheelY,
      wheelYF,
      wheelR: ctx.carModel?.wheelRadius ?? wheelY,
      front: ok ? box.max.x : axleF + 1.0,
      rear: ok ? box.min.x : axleR - 1.0,
      halfWidth: ok ? Math.min(1.05, size.z / 2) : 0.95,
      top: ok ? box.max.y : 1.2,
    };
  }

  function build(info) {
    dispose();
    const spec = powertrainFor(info?.id);
    const car = measure();
    const L = computeLayout(spec, car);
    built = { id: info?.id, groups: [], mats: [], spec };
    const coverMat = new THREE.MeshStandardMaterial({ name: 'camCover', color: spec.engine.cover ?? '#2b2d31', metalness: 0.45, roughness: 0.42 });
    const ceramicMat = new THREE.MeshStandardMaterial({ name: 'ceramicDisc', color: '#3b3d40', metalness: 0.35, roughness: 0.55 });
    built.mats.push(coverMat, ceramicMat);

    const kit = { M, seg, part, anchors, coverMat, ceramicMat };
    let engine = null;
    if (L.eng) {
      // engine frame: crank axis at (x, crankY, 0), turned round if the flywheel faces forward
      const frame = new THREE.Group();
      frame.name = 'engineFrame';
      frame.position.set(L.eng.x, L.eng.crankY, 0);
      if (L.f < 0) frame.rotation.y = Math.PI;
      anchors.mechanical.add(frame);
      built.frame = frame;
      kit.frame = frame;
      engine = buildEngine(kit, L);
    }
    built.engine = engine;
    built.driveline = buildDrivetrain(kit, L, engine ?? {});
    built.cooling = buildCooling(kit, L, engine ?? {});
    buildChassis(kit, L);
    built.redline = spec.engine.redline ?? 6500;
    describeCar(spec, info);
    if (engine) poseEngine(engine, theta);

    // the "Engine" camera view looks at this car's engine (or motors / battery)
    const look = L.eng ? toCar(L, [0, 0.15, 0]) : [car.axleR + 0.6, 0.35, 0];
    const dir = L.eng && L.eng.x < 0 ? -1 : 1;
    VIEWS.engine.target = look;
    VIEWS.engine.pos = [look[0] + dir * 1.9, look[1] + 1.6, 1.5];

    bus?.emit('mechanical:built', { id: info?.id, spec });
    ctx.invalidate?.();
  }

  bus?.on('car:loaded', (info) => {
    if (built?.id === info?.id) return; // second detail level of the same car
    build(info);
  });

  ui?.section('Motion', 'Engine')
    .slider('engineSlowMo', 'Animation speed', 0.02, 1, 0.01, (v) => (v >= 0.995 ? 'real time' : `×${v.toFixed(2)} slow-mo`))
    .note('Turn the engine on and open the exploded view to watch pistons, crank and cams move.');

  return {
    get rpm() {
      return rpm;
    },
    get spec() {
      return built?.spec ?? null;
    },
    update(dt) {
      if (!built) return false;
      let changed = false;

      // ---- engine speed ----
      const running = state.get('engineRunning');
      const driving = state.get('driving');
      const max = built.redline * 0.9;
      const target = running ? (driving ? clamp(state.get('speedKmh') * 38, IDLE_RPM, max) : IDLE_RPM) : 0;
      if (rpm !== target) {
        rpm = damp(rpm, target, running ? 3 : 1.5, dt);
        if (Math.abs(rpm - target) < 5) rpm = target;
      }
      if (rpm > 0) {
        const slow = state.get('engineSlowMo') ?? 0.1;
        const omega = (rpm / 60) * Math.PI * 2 * slow;
        theta = (theta + omega * dt) % (Math.PI * 12);
        poseEngine(built.engine, theta);
        for (const s of built.driveline.crankSpinners) s.rotation.x = theta;
        for (const t of built.engine?.turbos ?? []) t.rotation.x += omega * dt * 6 * (rpm / 3000);
        if (built.cooling.fan) built.cooling.fan.rotation.x -= Math.min(omega, 40) * dt * 0.8;
        changed = true;
      }

      // ---- driveline follows the wheels ----
      const w = anchors.corners.RR.spin.rotation.z;
      if (w !== lastWheel) {
        lastWheel = w;
        for (const h of built.driveline.halfShafts) h.pivot.rotation.z = w; // every wheel turns the same way in car space
        for (const p of built.driveline.props) p.spin.rotation.x = -w * p.ratio;
        changed = true;
      }
      return changed;
    },
  };
}
