import * as THREE from 'three';
import { DIM } from './dimensions.js';

/**
 * WHEELS — owner: "configurator" thread.
 *
 * Fills each corner's `spin` group (ctx.anchors.corners[id].spin) with a tyre and
 * a rim. Geometry faces local +Z (outwards) on both sides; the axle is local Z.
 * TODO (thread): procedural tyre (lathe profile + tread bump map), rim styles
 * driven by state.wheelStyle ('sport5' | 'mesh10' | 'turbine' | 'aero'), rim size
 * by state.rimSize (18/19/20 in, constant tyre outer radius DIM.wheelRadius),
 * lug nuts, centre cap. Rebuild on state change, reuse materials.rim / rubber.
 *
 * Placeholder below: plain tyre + disc.
 */
export function createWheels(ctx) {
  const { anchors, materials: M, parts } = ctx;
  const tyreGeo = new THREE.CylinderGeometry(DIM.wheelRadius, DIM.wheelRadius, DIM.tyreWidth, 48, 1);
  tyreGeo.rotateX(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.01, 48);
  rimGeo.rotateX(Math.PI / 2);
  for (const c of Object.values(anchors.corners)) {
    const wheel = new THREE.Group();
    wheel.add(new THREE.Mesh(tyreGeo, M.rubber));
    const rim = new THREE.Mesh(rimGeo, M.rim);
    rim.position.z = DIM.tyreWidth / 2 + 0.002;
    wheel.add(rim);
    c.spin.add(wheel);
    parts.register(c.group, { id: 'wheel', explode: [0, 0, 0.9 * c.side], delay: 0.05 });
  }
  return {};
}
