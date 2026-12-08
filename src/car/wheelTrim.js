import * as THREE from 'three';
import { components, subset } from './panels.js';

/**
 * Cleans up the baked wheel groups before the corners measure them (model.js).
 *
 * Some models merge a wheel's rim or tyre into one mesh with unrelated parts of the
 * same material (bumper trim, wheel-arch liners, suspension), so the bake's wheel
 * group holds pieces that are not the wheel. Those pieces would then spin and steer
 * with the wheel, and the corner (the wheel's pivot) would sit at the centre of the
 * whole lot instead of the hub. Here every connected piece in a wheel group that
 * does not lie inside the wheel's cylinder goes back to the body.
 *
 * The cylinder: axis across the car through the centre of the largest round mesh
 * in the group (tyre or rim), radius = that centre's height (the tyre stands on the
 * ground) plus a margin.
 *
 * Also straightens wheels a model was built with steered (runtime.wheelYaw, degrees
 * per corner), so steering starts from straight ahead.
 */
export function trimWheels(model, rt) {
  const wheels = rt.wheels ?? {};
  model.updateMatrixWorld(true);
  const toModel = new THREE.Matrix4().copy(model.matrixWorld).invert();
  const m = new THREE.Matrix4();
  const v = new THREE.Vector3();
  const box = new THREE.Box3();
  const size = new THREE.Vector3();
  let moved = 0;

  for (const [id, name] of Object.entries(wheels)) {
    const node = model.getObjectByName(name);
    if (!node) continue;
    const meshes = [];
    node.traverse((o) => o.isMesh && !o.isSkinnedMesh && meshes.push(o));

    // reference: the hub centre that most round parts (tyre, rim, disc) agree on; a
    // merged lump that happens to be square in side view does not share it
    const round = [];
    for (const mesh of meshes) {
      box.setFromObject(mesh).getSize(size);
      const d = Math.max(size.x, size.y);
      if (d < 0.2 || d > 1.0 || Math.abs(size.x - size.y) > 0.1 * d) continue;
      round.push({ d, c: box.getCenter(new THREE.Vector3()) });
    }
    if (!round.length) continue;
    let best = null;
    let bestVotes = -1;
    for (const r of round) {
      const votes = round.filter((o) => Math.hypot(o.c.x - r.c.x, o.c.y - r.c.y) < 0.04).length;
      if (votes > bestVotes || (votes === bestVotes && r.d > best.d)) {
        best = r;
        bestVotes = votes;
      }
    }
    const agree = round.filter((o) => Math.hypot(o.c.x - best.c.x, o.c.y - best.c.y) < 0.04);
    const c = agree.reduce((a, o) => (o.d > a.d ? o : a)).c.clone();
    const refD = Math.max(...agree.map((o) => o.d));
    c.applyMatrix4(toModel);
    const R = Math.max(c.y, refD / 2) * 1.07;
    const HALF_W = 0.26;
    const inside = (x, y, z) => Math.hypot(x - c.x, y - c.y) <= R && Math.abs(z - c.z) <= HALF_W;

    // only touch groups that reach outside the cylinder
    box.setFromObject(node).getSize(size);
    const tidy = size.x <= 2 * R + 0.02 && size.y <= 2 * R + 0.02 && size.z <= 2 * HALF_W;
    if (!tidy) {
      for (const mesh of meshes) {
        const g = mesh.geometry;
        const pos = g.attributes.position;
        if (!pos || g.groups?.length > 1) continue;
        m.multiplyMatrices(toModel, mesh.matrixWorld);
        const n = pos.count;
        const P = new Float32Array(n * 3);
        let out = 0;
        for (let i = 0; i < n; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(m);
          P[i * 3] = v.x;
          P[i * 3 + 1] = v.y;
          P[i * 3 + 2] = v.z;
          if (!inside(v.x, v.y, v.z)) out++;
        }
        if (!out) continue;
        const index = g.index ? g.index.array : Uint32Array.from({ length: n }, (_, i) => i);
        const comp = components(index, n, P);
        const total = new Uint32Array(comp.count);
        const hit = new Uint32Array(comp.count);
        for (let i = 0; i < n; i++) {
          const k = comp.of[i];
          if (k < 0) continue;
          total[k]++;
          if (inside(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])) hit[k]++;
        }
        const keep = [];
        const rest = [];
        for (let t = 0; t < index.length; t += 3) {
          const a = index[t];
          const b = index[t + 1];
          const d = index[t + 2];
          const k = comp.of[a];
          // a piece mostly inside (a tyre welded to a suspension link) keeps only the
          // triangles inside; a piece mostly outside goes to the body whole
          let ok = hit[k] >= 0.95 * total[k];
          if (ok && hit[k] < total[k]) {
            ok = inside((P[a * 3] + P[b * 3] + P[d * 3]) / 3, (P[a * 3 + 1] + P[b * 3 + 1] + P[d * 3 + 1]) / 3, (P[a * 3 + 2] + P[b * 3 + 2] + P[d * 3 + 2]) / 3);
          }
          (ok ? keep : rest).push(a, b, d);
        }
        if (!rest.length) continue;
        const piece = new THREE.Mesh(subset(g, rest, n), mesh.material);
        piece.name = `${mesh.name || 'mesh'}@body`;
        m.decompose(piece.position, piece.quaternion, piece.scale);
        model.add(piece);
        moved++;
        if (keep.length) mesh.geometry = subset(g, keep, n);
        else mesh.removeFromParent();
      }
    }

    // a wheel modelled steered: turn it straight about its own vertical axis
    const yaw = rt.wheelYaw?.[id];
    if (yaw) {
      const pivot = new THREE.Group();
      pivot.name = `${name}:straighten`;
      c.applyMatrix4(model.matrixWorld);
      pivot.position.copy(c);
      model.add(pivot);
      model.updateMatrixWorld(true);
      const parent = node.parent;
      pivot.attach(node);
      pivot.rotation.y = THREE.MathUtils.degToRad(yaw);
      pivot.updateMatrixWorld(true);
      parent.attach(node);
      pivot.removeFromParent();
    }
  }
  model.updateMatrixWorld(true);
  return moved;
}
