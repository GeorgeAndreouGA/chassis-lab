import * as THREE from 'three';
import { DIM } from './dimensions.js';

/**
 * INTERIOR (CABIN) — owner: "interior" thread.
 *
 * Builds everything inside the cabin under `ctx.anchors.interior` (car space):
 * floor pan + transmission tunnel, dashboard, instrument and centre screens
 * (canvas textures, live RPM/speed when the engine runs), steering wheel +
 * column, 2 front sport seats + 2 rear seats, centre console + gear selector,
 * pedals, door cards (attach to anchors.doorL / doorR so they swing with the door),
 * ambient light strips (materials.ambientStrip).
 *
 * Use shared materials: leather, alcantara, trim, carpet, screen, ambientStrip.
 * Register inspectable parts with ctx.parts.register(obj, { id, explode })
 * and add their text to src/data/parts.js. Suggested explode: [0, 0.9, 0].
 *
 * Useful dimensions: DIM.floorY, DIM.driverEye, DIM.frontSeatX, DIM.rearSeatX,
 * DIM.seatZ, DIM.dashX. Driver is on the left (-Z).
 *
 * Placeholder below: a floor pan so the cabin is not empty.
 */
export function createInterior(ctx) {
  const { anchors, materials: M } = ctx;
  const floor = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.02, 1.55), M.carpet);
  floor.position.set(-0.2, DIM.floorY - 0.01, 0);
  anchors.interior.add(floor);
  return {
    update() {
      return false;
    },
  };
}
