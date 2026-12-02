import * as THREE from 'three';

/**
 * Surface projection, shared by lights.js and bodyDetail.js: decals that hug
 * whatever shape the body loft has.
 */

/**
 * Ray-casts against the painted body (shell + closing panels) and builds thin
 * conformal patches from a grid of rays. Geometry is in car (root) space.
 * `targets` (optional) limits the rays to some meshes, e.g. one door.
 */
export function createSurface(anchors, M, targets = null) {
  if (!targets) {
    targets = [];
    anchors.body.traverse((o) => o.isMesh && o.material === M.paint && targets.push(o));
  }
  const rc = new THREE.Raycaster();
  const toCar = anchors.root.matrixWorld.clone().invert();
  const nm = new THREE.Matrix3();
  const _n = new THREE.Vector3();

  function cast(origin, dir) {
    const o = origin.clone().applyMatrix4(anchors.root.matrixWorld);
    const d = dir.clone().transformDirection(anchors.root.matrixWorld);
    rc.set(o, d);
    const hit = rc.intersectObjects(targets, false)[0];
    if (!hit) return null;
    // interpolate the mesh's smooth vertex normals: flat face normals of the thin
    // slivers where the loft closes at the nose / tail point sideways and would
    // sink a decal into the paint there
    const nAttr = hit.object.geometry.attributes.normal;
    let normal = hit.face.normal.clone();
    if (nAttr && hit.barycoord) {
      const { a, b, c } = hit.face;
      const w = hit.barycoord;
      normal = new THREE.Vector3()
        .addScaledVector(_n.fromBufferAttribute(nAttr, a), w.x)
        .addScaledVector(_n.fromBufferAttribute(nAttr, b), w.y)
        .addScaledVector(_n.fromBufferAttribute(nAttr, c), w.z);
    }
    normal.applyMatrix3(nm.getNormalMatrix(hit.object.matrixWorld)).normalize();
    normal.transformDirection(toCar);
    if (normal.dot(dir) > 0) normal.negate();
    return { point: hit.point.applyMatrix4(toCar), normal };
  }

  /**
   * shape(s, t) -> [origin, dir] for s,t in [0,1]. u = s, v = t in the UVs.
   */
  function patch(shape, ns, nt, offset, material, name) {
    const pos = [];
    const nor = [];
    const uv = [];
    const ok = [];
    for (let j = 0; j <= nt; j++) {
      for (let i = 0; i <= ns; i++) {
        const s = i / ns;
        const t = j / nt;
        const hit = cast(...shape(s, t));
        ok.push(!!hit);
        const p = hit ? hit.point.addScaledVector(hit.normal, offset) : new THREE.Vector3();
        const n = hit ? hit.normal : new THREE.Vector3(0, 1, 0);
        pos.push(p.x, p.y, p.z);
        nor.push(n.x, n.y, n.z);
        uv.push(s, t);
      }
    }
    if (!ok.some(Boolean)) return null;
    const idx = [];
    const row = ns + 1;
    const _a = new THREE.Vector3();
    const _b = new THREE.Vector3();
    const _c = new THREE.Vector3();
    const _n = new THREE.Vector3();
    for (let j = 0; j < nt; j++) {
      for (let i = 0; i < ns; i++) {
        const a = j * row + i;
        const b = a + 1;
        const c = a + row;
        const d = c + 1;
        if (!(ok[a] && ok[b] && ok[c] && ok[d])) continue;
        // orient each quad so its face normal agrees with the surface normal
        _a.fromArray(pos, a * 3);
        _b.fromArray(pos, b * 3).sub(_a);
        _c.fromArray(pos, c * 3).sub(_a);
        _n.fromArray(nor, a * 3);
        if (_b.cross(_c).dot(_n) >= 0) idx.push(a, b, c, b, d, c);
        else idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = name;
    return mesh;
  }

  return { cast, patch };
}

