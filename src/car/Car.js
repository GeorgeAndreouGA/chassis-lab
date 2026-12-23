import * as THREE from 'three';
import { DIM, CORNERS } from './dimensions.js';
import { createModel } from './model.js';
import { createMechanical } from './mechanical.js';
import { createWheels } from './wheels.js';
import { createAnimations } from './animations.js';
import { createExploded } from './exploded.js';
import { createGhost } from './ghost.js';
import { createConfigurator } from '../config/configurator.js';

/**
 * Assembles the car from independent modules.
 *
 * Every module is a function `createX(ctx)` that adds its objects under the
 * anchors below and returns `{ update?(dt, time): boolean, dispose?() }`.
 * `update` returns true when it changed something that needs a re-render
 * (the app renders on demand to keep the Pi cool and fast when idle).
 *
 * The body, cabin and lamps come from a real, licensed 3D model (model.js, files
 * in public/cars/). The mechanical layer, procedural wheel styles, animations,
 * exploded view and configurator are this app's own.
 *
 * Anchor hierarchy (car space, see dimensions.js):
 *   root                    moved by hoist / turntable
 *   ├─ body                 the car model (model.js)
 *   │   ├─ doorL, doorR     pivots on the door hinge axis (rotate about Y)
 *   │   ├─ hood             pivot on the rear hood hinge (rotate about Z)
 *   │   └─ trunk            pivot on the front trunk hinge (rotate about Z)
 *   ├─ interior             cabin extras (steering-wheel pivot)
 *   ├─ mechanical           powertrain, chassis, suspension
 *   └─ corners.{FR,FL,RR,RL} at the wheel centre
 *       └─ steer            rotates about Y for steering (front only)
 *           └─ spin         rotates about local Z with road speed; wheel geometry
 *                           faces local +Z (outwards) on BOTH sides
 */
export function createCar(app) {
  const root = new THREE.Group();
  root.name = 'car';
  app.scene.add(root);

  const body = named(new THREE.Group(), 'body');
  const doorL = named(new THREE.Group(), 'doorL');
  const doorR = named(new THREE.Group(), 'doorR');
  const hood = named(new THREE.Group(), 'hood');
  const trunk = named(new THREE.Group(), 'trunk');
  doorL.position.set(DIM.doorX[1], 0, -DIM.halfWidth);
  doorR.position.set(DIM.doorX[1], 0, DIM.halfWidth);
  hood.position.set(DIM.hoodX[0], DIM.beltlineY - 0.05, 0);
  trunk.position.set(DIM.trunkX[1], DIM.beltlineY, 0);
  body.add(doorL, doorR, hood, trunk);

  const interior = named(new THREE.Group(), 'interior');
  const mechanical = named(new THREE.Group(), 'mechanical');
  root.add(body, interior, mechanical);

  const corners = {};
  for (const c of CORNERS) {
    const corner = named(new THREE.Group(), `corner${c.id}`);
    corner.position.set(c.x, DIM.wheelRadius, (c.side * DIM.track) / 2);
    // left wheels are rotated 180° so local +Z always points outwards
    if (c.side < 0) corner.rotation.y = Math.PI;
    const steer = named(new THREE.Group(), 'steer');
    const spin = named(new THREE.Group(), 'spin');
    steer.add(spin);
    corner.add(steer);
    root.add(corner);
    corners[c.id] = { ...c, group: corner, steer, spin };
  }

  const anchors = { root, body, doorL, doorR, hood, trunk, interior, mechanical, corners };
  const ctx = { ...app, anchors };

  const ghost = createGhost(ctx);
  const modules = [
    createModel(ctx),
    createMechanical(ctx),
    createWheels(ctx),
    createAnimations(ctx),
    createExploded(ctx),
    ghost,
    createConfigurator(ctx),
  ].filter(Boolean);

  // Every mesh casts/receives shadows when the tier enables shadow maps
  // (the async model sets its own flags when it arrives).
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  return {
    anchors,
    model: ctx.carModel,
    ghost,
    get vehicle() {
      return ctx.vehicle; // speed, accel, braking... (animations.js)
    },
    /** { speed (m/s) } while a simulated run moves the car, else null (src/perf). */
    set driveOverride(v) {
      ctx.driveOverride = v;
    },
    update(dt, time) {
      let changed = false;
      for (const mod of modules) if (mod.update?.(dt, time)) changed = true;
      return changed;
    },
  };
}

function named(o, name) {
  o.name = name;
  return o;
}
