import * as THREE from 'three';

/**
 * Registry of inspectable / explodable parts.
 *
 *   parts.register(object3d, { id: 'engine-block', explode: [0, 0.4, 0] })
 *
 * - `id` must exist in src/data/parts.js (name, system, description, specs).
 * - `explode` is the offset (in the object's PARENT space, metres) applied when
 *   the exploded view is fully open (state.explode = 1). Call register() AFTER
 *   the object has its final rest position.
 * - Any mesh inside the object becomes clickable and resolves to this part.
 */
export class PartRegistry {
  items = [];

  register(object, { id, explode = [0, 0, 0], delay = 0 } = {}) {
    object.userData.partId = id;
    object.userData.basePos = object.position.clone();
    object.userData.explode = new THREE.Vector3(...explode);
    object.userData.explodeDelay = delay; // 0..0.5, staggers the animation
    this.items.push(object);
    return object;
  }

  /** Forgets a part (when a car's mechanical layer is rebuilt). */
  unregister(object) {
    const i = this.items.indexOf(object);
    if (i >= 0) this.items.splice(i, 1);
  }

  /** Walks up from a hit object to the registered part root, or null. */
  resolve(object) {
    let o = object;
    while (o) {
      if (o.userData?.partId) return o;
      o = o.parent;
    }
    return null;
  }

  byId(id) {
    return this.items.filter((o) => o.userData.partId === id);
  }
}
