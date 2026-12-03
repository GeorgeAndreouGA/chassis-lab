import * as THREE from 'three';

/**
 * WHAT IS BEHIND AN OPEN LID.
 *
 * Most models are a skin: cut the bonnet or engine cover out (panels.js) and
 * there is only a black void under it. For lids the manifest marks with
 * `bay: true` (measured by window.bays() in tools/cars/panels.html) this fills
 * the opening while the lid is open in the plain realistic view:
 *
 *   engine bay   the car's own powertrain from the mechanical layer
 *                (mechanical.js, per-car specs) shows under the lid, in a
 *                dark liner whose walls follow the opening
 *   frunk / boot a carpeted luggage tub, inboard of the wheels
 *
 * Built lazily the first time a lid opens (a few hundred triangles each), so
 * loading costs nothing. In x-ray, clay, blueprint or the exploded view the
 * whole mechanical layer shows as before.
 */
export function createBays(ctx) {
  const { anchors, state } = ctx;
  const bays = []; // { key, pivot, verts, box, built: null | { mesh, engine, members } }
  let bodyBox = null;
  let liner = null;
  let tub = null;
  let mechShown; // what the mechanical layer shows: 'all', a Set of children in open engine bays, or null

  const toRoot = new THREE.Matrix4();
  const v = new THREE.Vector3();

  /** Remember a lid (called once per lid, with the panel closed and in place). */
  function add(key, pivot, spec, body) {
    if (!spec?.bay) return;
    bodyBox = body;
    anchors.root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(anchors.root.matrixWorld).invert();
    const pts = [];
    pivot.traverse((o) => {
      if (!o.isMesh || o.name === 'panelInner') return;
      const g = o.geometry;
      const pos = g.attributes.position;
      toRoot.multiplyMatrices(inv, o.matrixWorld);
      const idx = g.index ? g.index.array : null;
      const n = idx ? idx.length : pos.count;
      // every vertex once is plenty: sample a few thousand
      const step = Math.max(1, Math.floor(n / 6000));
      for (let i = 0; i < n; i += step) {
        v.fromBufferAttribute(pos, idx ? idx[i] : i).applyMatrix4(toRoot);
        pts.push(v.x, v.y, v.z);
      }
    });
    if (!pts.length) return;
    const box = new THREE.Box3();
    for (let i = 0; i < pts.length; i += 3) box.expandByPoint(v.set(pts[i], pts[i + 1], pts[i + 2]));
    bays.push({ key, pivot, pts, box, built: null });
  }

  function materials() {
    liner ??= new THREE.MeshStandardMaterial({ name: 'bayLiner', color: '#2c2d31', metalness: 0.3, roughness: 0.55, side: THREE.DoubleSide });
    tub ??= new THREE.MeshStandardMaterial({ name: 'bayTub', color: '#3a3b40', roughness: 0.95, side: THREE.DoubleSide });
  }

  /** The bay under one lid: liner walls following the opening, a floor, and what goes in it. */
  function build(bay) {
    materials();
    const { box, pts } = bay;
    const engineFrame = anchors.mechanical.getObjectByName('engineFrame');
    const ex = engineFrame?.position.x;
    const engine = engineFrame != null && ex > box.min.x - 0.1 && ex < box.max.x + 0.1;

    const half = (bodyBox.max.z - bodyBox.min.z) / 2;
    // a clamshell (wings and nose or tail lift with it) leaves the wheels and the
    // frame open to view: no tub there, only the mechanical parts it covered
    const clam = box.max.z - box.min.z > half * 2 * 0.85 || box.min.y < 0.3;
    const cz = (box.min.z + box.max.z) / 2;
    // inboard of the tyres (about 30 cm wide), and inside the lid's own edges
    const hz = Math.max(0.2, Math.min(((box.max.z - box.min.z) / 2) * 0.88, half - 0.36));
    const x0 = box.min.x + 0.05;
    const x1 = box.max.x - 0.05;

    // rim height along x: just under the lid's lowest skin over the tub's width
    const N = 10;
    const lo = new Array(N + 1).fill(Infinity);
    const hi = new Array(N + 1).fill(-Infinity);
    for (let i = 0; i < pts.length; i += 3) {
      const x = pts[i];
      if (x < x0 - 0.05 || x > x1 + 0.05 || Math.abs(pts[i + 2] - cz) > hz) continue;
      const s = Math.round(THREE.MathUtils.clamp((x - x0) / (x1 - x0), 0, 1) * N);
      lo[s] = Math.min(lo[s], pts[i + 1]);
      hi[s] = Math.max(hi[s], pts[i + 1]);
    }
    const rim = lo.map((l, s) => (Number.isFinite(l) ? Math.max(l, hi[s] - 0.15) - 0.012 : NaN));
    fill(rim);
    const rimMin = Math.min(...rim);
    const floor = engine ? 0.12 : Math.max(0.18, rimMin - 0.38);
    for (let s = 0; s <= N; s++) rim[s] = Math.max(rim[s], floor + 0.06);

    const P = [];
    const quad = (a, b, c, d) => P.push(...a, ...b, ...c, ...a, ...c, ...d);
    const X = (s) => x0 + ((x1 - x0) * s) / N;
    for (let s = 0; s < N; s++) {
      for (const z of [cz - hz, cz + hz]) quad([X(s), floor, z], [X(s + 1), floor, z], [X(s + 1), rim[s + 1], z], [X(s), rim[s], z]);
    }
    quad([x0, floor, cz - hz], [x0, floor, cz + hz], [x0, rim[0], cz + hz], [x0, rim[0], cz - hz]);
    quad([x1, floor, cz - hz], [x1, floor, cz + hz], [x1, rim[N], cz + hz], [x1, rim[N], cz - hz]);
    quad([x0, floor, cz - hz], [x1, floor, cz - hz], [x1, floor, cz + hz], [x0, floor, cz + hz]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, engine ? liner : tub);
    mesh.name = `${bay.key}Bay`;
    mesh.receiveShadow = true;
    mesh.visible = false;
    if (!clam) anchors.root.add(mesh);

    // the mechanical parts that sit in this bay
    const members = new Set();
    if (engine || clam) {
      const b = new THREE.Box3();
      const c = new THREE.Vector3();
      const inv = new THREE.Matrix4().copy(anchors.root.matrixWorld).invert();
      const top = clam ? box.max.y : Math.max(...rim) + 0.1;
      for (const o of anchors.mechanical.children) {
        b.setFromObject(o);
        if (b.isEmpty()) continue;
        b.applyMatrix4(inv).getCenter(c);
        if (c.x > box.min.x - 0.05 && c.x < box.max.x + 0.05 && c.y < top && Math.abs(c.z) < half) members.add(o);
      }
    }
    bay.built = { mesh, engine, members };
  }

  /** Neighbour fill for empty slices. */
  function fill(a) {
    const known = a.map((y, i) => (Number.isNaN(y) ? -1 : i)).filter((i) => i >= 0);
    if (!known.length) return a.fill(0.5);
    for (let i = 0; i < a.length; i++) {
      if (!Number.isNaN(a[i])) continue;
      const l = known.filter((k) => k < i).pop();
      const r = known.find((k) => k > i);
      a[i] = l == null ? a[r] : r == null ? a[l] : a[l] + ((a[r] - a[l]) * (i - l)) / (r - l);
    }
    return a;
  }

  /**
   * Per frame: bays show while their lid is open in the plain view; the mechanical
   * layer shows whole when inspecting, else only the parts in open engine bays.
   * Returns true when anything changed.
   */
  function sync() {
    const inspecting = state.get('renderMode') !== 'realistic' || state.get('explode') > 0.001;
    let changed = false;
    const shown = new Set();
    for (const bay of bays) {
      const open = !inspecting && (state.get(bay.key) || bay.pivot.quaternion.w < 0.99999);
      if (open && !bay.built) build(bay);
      if (!bay.built) continue;
      if (bay.built.mesh.visible !== open) {
        bay.built.mesh.visible = open;
        changed = true;
      }
      if (open) for (const o of bay.built.members) shown.add(o);
    }
    const want = inspecting ? 'all' : shown.size ? shown : null;
    const same = want === mechShown || (want instanceof Set && mechShown instanceof Set && want.size === mechShown.size && [...want].every((o) => mechShown.has(o)));
    if (same) return changed;
    mechShown = want;
    anchors.mechanical.visible = want !== null;
    for (const o of anchors.mechanical.children) o.visible = want === 'all' || (want instanceof Set && want.has(o));
    return true;
  }

  return { add, sync };
}
