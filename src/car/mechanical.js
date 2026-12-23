import * as THREE from 'three';
import { damp, clamp } from '../core/math.js';
import { makeSeg } from './mech/build.js';
import { buildEngine, poseEngine } from './mech/engine.js';
import { buildDrivetrain } from './mech/drivetrain.js';
import { buildCooling } from './mech/cooling.js';
import { buildChassis } from './mech/chassis.js';
import { computeLayout, toCar } from './mech/layout.js';
import { describeCar, describeStructure } from './mech/describe.js';
import { loadCarInfo } from '../data/carInfo.js';
import { buildCombustion } from './mech/combustion.js';
import { poseGearTrain } from './mech/gears.js';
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
 * Animation (render-on-demand friendly: update() returns true only while moving and
 * the mechanical layer is on screen):
 *  - The engine follows the SOUND's engine model (audio/engineModel.js, handed over
 *    by main.js as 'engine:model'): the same rpm the rev counter shows, starter
 *    cranking, idle, free revs, the limiter, gear changes, run-down when switched off.
 *    Without it (no audio module) a simple idle / speed estimate stands in.
 *  - crank, pistons/rods (slider-crank per bank), cams at half speed, pulleys,
 *    flywheel + clutch, fans; Wankel rotors orbit at 1/3 speed; a combustion glow in
 *    each cylinder as it fires (mech/combustion.js, in firing order, none during an
 *    ignition cut); turbos spin with boost.
 *  - the gearbox: input gears with the crank, every output gear at input / ratio,
 *    the engaged gear lit and locked to the output shaft (mech/gears.js); automatics
 *    show planetary sets.
 *  - electric motors: rotors at road speed × reduction.
 *  - Slow motion: state.engineSlowMo × real speed for all of it, so it reads at 30 fps.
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
  let engineModel = null; // audio/engineModel.js, the one the sound and the rev counter use
  let outAngle = 0; // gearbox output shaft
  let motorAngle = 0; // electric motor rotors
  bus?.on('engine:model', (m) => (engineModel = m));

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
    for (const m of built.driveline?.gears?.mats ?? []) m.dispose();
    built.combustion?.dispose();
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
      frame.position.set(L.eng.x, L.eng.crankY, L.eng.z);
      frame.rotation.y = L.eng.yaw ?? (L.f < 0 ? Math.PI : 0);
      frame.rotation.x = L.eng.roll ?? 0;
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
    built.combustion = engine ? buildCombustion(engine) : null;
    if (built.combustion) built.groups.push(built.combustion.mesh);
    describeCar(spec, info);
    // the structure ("Carbon-fibre monocoque", ...) comes from the car's description file
    loadCarInfo(info?.id).then((d) => {
      if (built?.id === info?.id) describeStructure(d?.specs?.chassis);
    });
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
    .toggle('combustion', 'Combustion glow')
    .note('Turn the engine on and pick Ghost (or the exploded view): pistons fire, the crank, cams, gears and turbos turn in step with the engine sound and the rev counter. Real time matches the sound; slow-mo lets you follow every stroke.');

  return {
    get rpm() {
      return rpm;
    },
    get spec() {
      return built?.spec ?? null;
    },
    update(dt) {
      if (!built) return false;
      const m = engineModel;
      const slow = state.get('engineSlowMo') ?? 0.1;
      const onScreen = anchors.mechanical.visible;

      // ---- engine speed: the sound's engine model, else a simple estimate ----
      let firing = false;
      if (m) {
        rpm = m.p?.electric ? 0 : m.rpm;
        firing = m.phase === 'run' && m.cut < 0.5 && m.overrun < 0.5; // no fuel on the limiter, upshift cuts or overrun
      } else {
        const running = state.get('engineRunning');
        const max = built.redline * 0.9;
        const target = running ? (state.get('driving') ? clamp(state.get('speedKmh') * 38, IDLE_RPM, max) : IDLE_RPM) : 0;
        if (rpm !== target) {
          rpm = damp(rpm, target, running ? 3 : 1.5, dt);
          if (Math.abs(rpm - target) < 5) rpm = target;
        }
        firing = running && rpm > IDLE_RPM * 0.6;
      }
      firing = firing && state.get('combustion') !== false;
      const omega = (rpm / 60) * Math.PI * 2 * slow;
      let moved = false;
      if (rpm > 0) {
        theta = (theta + omega * dt) % (Math.PI * 12);
        moved = true;
      }

      // ---- road speed → output shaft, motors ----
      const speed = m ? m.speed : state.get('driving') ? state.get('speedKmh') / 3.6 : 0;
      const tyreR = m?.p?.tyreRadius ?? 0.33;
      const wheelOmega = (speed / tyreR) * slow; // rad/s, slowed like the engine
      const gears = built.driveline.gears;
      const nGears = gears?.n ?? 0;
      const profGears = m?.p?.gears?.length ?? nGears;
      const gear = m && m.gear > 0 && nGears ? Math.max(1, Math.min(nGears, Math.round((m.gear * nGears) / Math.max(1, profGears)))) : 0;
      if (speed > 0.01) {
        const fd = m?.p?.finalDrive ?? 3.5;
        outAngle = (outAngle - wheelOmega * fd * dt) % (Math.PI * 1e3);
        motorAngle = (motorAngle + wheelOmega * (m?.p?.electric ? (m.p.gears?.[0] ?? 1) * fd : 9) * dt) % (Math.PI * 1e3);
        moved = true;
      }

      if (!onScreen) return false; // hidden under the closed body: nothing to draw
      if (moved || built.combustionLit) {
        if (built.engine) poseEngine(built.engine, theta);
        for (const s of built.driveline.crankSpinners) s.rotation.x = theta;
        if (gears) {
          const locked = gears.kind === 'layshaft' && gear > 0 ? -theta / gears.pairs[gear - 1].ratio + gears.pairs[gear - 1].out.userData.offset : outAngle;
          poseGearTrain(gears, theta, locked, gear);
        }
        for (const r of built.driveline.rotors) {
          if (r.axis === 'x') r.pivot.rotation.x = motorAngle * r.dir;
          else r.pivot.rotation.z = -motorAngle * r.dir;
        }
        // turbos: shaft speed follows boost (spooled) on top of exhaust flow (rpm)
        const boost = m?.boost ?? 0;
        for (const t of built.engine?.turbos ?? []) t.rotation.x += omega * dt * (2 + 10 * boost) * (0.4 + rpm / 6000);
        if (built.cooling.fan) built.cooling.fan.rotation.x -= Math.min(omega, 40) * dt * 0.8;
      }
      built.combustionLit = built.combustion?.pose(theta, firing && rpm > 0) ?? false;

      // ---- driveline follows the wheels ----
      const w = anchors.corners.RR.spin.rotation.z;
      if (w !== lastWheel) {
        lastWheel = w;
        for (const h of built.driveline.halfShafts) h.pivot.rotation.z = w; // every wheel turns the same way in car space
        for (const p of built.driveline.props) p.spin.rotation.x = -w * p.ratio;
        moved = true;
      }
      return moved || built.combustionLit;
    },
  };
}
