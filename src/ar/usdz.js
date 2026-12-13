import * as THREE from 'three';
import { MeshoptSimplifier } from 'meshoptimizer';

/**
 * iPhone / iPad AR: Safari has no WebXR, but AR Quick Look opens a USDZ file at real size
 * on the floor of the room. This turns the car on screen into one, in the browser:
 *
 *   1. collect   every visible mesh of the car as it stands (paint colour, wheel style,
 *                open doors, exploded view...) into car space, merged per material
 *   2. simplify  meshoptimizer takes it down to a triangle budget (a 500k-triangle car
 *                makes a USDZ that is hundreds of MB of text; ~100k looks the same in Quick Look)
 *   3. write     three's USDZExporter (UsdPreviewSurface materials, textures as PNG, zip)
 *
 * Quick Look cannot recolour, animate or hide parts: what is shown at the moment of export
 * is what appears in the room. The result is a Blob; ui/arPanel.js hands it to
 * `<a rel="ar" href="blob:...">`, which is how Safari opens Quick Look.
 */

const SKIP_NAMES = new Set(['panelInner', 'rollingRoad', 'lightFloorFx']); // as in print/collect.js
const MAPS = ['map', 'normalMap', 'aoMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap', 'clearcoatMap', 'clearcoatRoughnessMap'];
const tick = () => new Promise((r) => setTimeout(r, 0));

/**
 * @param car      the car module from createCar (anchors, model, ghost)
 * @param state    settings store
 * @param opts     { budget: triangles, maxTexture: px, yaw: radians the car is turned by, onProgress(f, text) }
 * @returns { blob, bytes, triangles, sourceTriangles, textures, meshes, ms }
 */
export async function buildUsdz({ car, state }, opts = {}) {
  const { budget = 150000, maxTexture = 1024, yaw = -0.6, onProgress = () => {} } = opts;
  const t0 = performance.now();

  onProgress(0.02, 'Collecting the car…');
  await tick();
  const buckets = collect(car, state);
  let source = 0;
  for (const b of buckets) source += b.idx.length / 3;
  if (!source) throw new Error('Nothing to export: the car has no visible parts yet.');

  // ---- simplify to the budget ----
  await MeshoptSimplifier.ready;
  const ratio = Math.min(1, budget / source);
  const group = new THREE.Group();
  group.rotation.y = yaw; // a three-quarter view when it lands in the room
  let done = 0;
  let triangles = 0;
  for (const b of buckets) {
    const mesh = finish(b, ratio);
    if (mesh) {
      group.add(mesh);
      triangles += mesh.geometry.index.count / 3;
    }
    done += b.idx.length / 3;
    onProgress(0.05 + 0.5 * (done / source), `Simplifying… ${Math.round((100 * done) / source)}%`);
    await tick();
  }
  group.updateMatrixWorld(true);

  // ---- write ----
  onProgress(0.58, 'Writing the AR file…');
  await tick();
  const { USDZExporter } = await import('three/addons/exporters/USDZExporter.js');
  const textures = countTextures(group);
  const bytes = await new USDZExporter().parseAsync(group, {
    quickLookCompatible: true,
    maxTextureSize: maxTexture,
    ar: { anchoring: { type: 'plane' }, planeAnchoring: { alignment: 'horizontal' } },
  });
  for (const mesh of group.children) {
    mesh.geometry.dispose();
    if (mesh.material.userData.arClone) mesh.material.dispose(); // only the copies made here, never the live materials
  }
  onProgress(1, 'Ready');
  return {
    blob: new Blob([bytes], { type: 'model/vnd.usdz+zip' }),
    bytes: bytes.length,
    triangles,
    sourceTriangles: source,
    textures,
    meshes: group.children.length,
    ms: Math.round(performance.now() - t0),
  };
}

// ---------------------------------------------------------------------------------------

/** What is on screen, merged per material, in car space (+X forward, +Y up, tyres on y = 0). */
function collect(car, state) {
  const mode = state.get('renderMode');
  if (mode === 'xray') state.set('renderMode', 'realistic'); // the ghost body would export as see-through paint
  try {
    // the light copy where the model has one: the full one is far more than a phone can write out
    const run = () => (car.ghost ? car.ghost.withReal(gather) : gather());
    return car.model.withLod ? car.model.withLod('lite', run) : run();
  } finally {
    if (mode === 'xray') state.set('renderMode', mode);
  }

  function gather() {
    const { root } = car.anchors;
    root.updateMatrixWorld(true);
    const toCar = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const mtx = new THREE.Matrix4();
    const inst = new THREE.Matrix4();
    const map = new Map(); // material → bucket
    root.traverse((o) => {
      if (!o.isMesh || o.isSkinnedMesh || SKIP_NAMES.has(o.name) || o.userData.ghostKeep) return;
      if (!visibleUp(o, root)) return;
      const geo = o.geometry;
      if (!geo?.attributes?.position) return;
      const mats = [o.material].flat();
      const groups = mats.length > 1 && geo.groups.length ? geo.groups : [{ start: 0, count: Infinity, materialIndex: 0 }];
      const n = o.isInstancedMesh ? o.count : 1;
      for (let k = 0; k < n; k++) {
        mtx.multiplyMatrices(toCar, o.matrixWorld);
        if (o.isInstancedMesh) {
          o.getMatrixAt(k, inst);
          mtx.multiply(inst);
        }
        for (const g of groups) {
          const m = mats[g.materialIndex ?? 0];
          if (skipMaterial(m)) continue;
          let b = map.get(m);
          if (!b) map.set(m, (b = bucket(m)));
          append(b, geo, g, mtx);
        }
      }
    });
    return [...map.values()].filter((b) => b.idx.length);
  }
}

function skipMaterial(m) {
  if (!m || m.visible === false || m.colorWrite === false || m.opacity === 0) return true;
  if (m.blending === THREE.AdditiveBlending) return true; // glows, light cones
  return /floor|decal|shadow|beam/i.test(m.name ?? '');
}

function visibleUp(o, root) {
  for (let p = o; p; p = p.parent) {
    if (!p.visible) return false;
    if (p === root) return true;
  }
  return false;
}

// growable typed array (a car is millions of pushes: plain arrays would cost far more memory)
class Buf {
  constructor(Type) {
    this.Type = Type;
    this.a = new Type(4096);
    this.length = 0;
  }
  push(v) {
    if (this.length === this.a.length) {
      const b = new this.Type(this.a.length * 2);
      b.set(this.a);
      this.a = b;
    }
    this.a[this.length++] = v;
  }
  done() {
    return this.a.subarray(0, this.length);
  }
}

function bucket(material) {
  const uv = MAPS.some((k) => material[k]);
  return { material, uv, pos: new Buf(Float32Array), nor: new Buf(Float32Array), tex: new Buf(Float32Array), idx: new Buf(Uint32Array), vcount: 0, noNormals: false };
}

const _n = new THREE.Matrix3();
const _v = new THREE.Vector3();

function append(b, geo, g, mtx) {
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const uv = geo.attributes.uv;
  const index = geo.index;
  const total = index ? index.count : pos.count;
  const a0 = Math.max(geo.drawRange.start, g.start);
  const a1 = Math.min(geo.drawRange.start + geo.drawRange.count, g.start + g.count, total);
  const tris = Math.floor((a1 - a0) / 3);
  if (tris <= 0) return;
  const flip = mtx.determinant() < 0;
  _n.getNormalMatrix(mtx);
  if (!nor) b.noNormals = true;
  const remap = new Int32Array(pos.count).fill(-1);
  for (let t = 0; t < tris; t++) {
    for (let c = 0; c < 3; c++) {
      const corner = flip ? (c === 0 ? 0 : 3 - c) : c;
      const vi = index ? index.getX(a0 + 3 * t + corner) : a0 + 3 * t + corner;
      let ni = remap[vi];
      if (ni < 0) {
        ni = remap[vi] = b.vcount++;
        _v.fromBufferAttribute(pos, vi).applyMatrix4(mtx);
        b.pos.push(_v.x);
        b.pos.push(_v.y);
        b.pos.push(_v.z);
        if (nor) {
          _v.fromBufferAttribute(nor, vi).applyMatrix3(_n).normalize();
          b.nor.push(_v.x);
          b.nor.push(_v.y);
          b.nor.push(_v.z);
        } else {
          b.nor.push(0);
          b.nor.push(1);
          b.nor.push(0);
        }
        if (b.uv) {
          b.tex.push(uv ? uv.getX(vi) : 0);
          b.tex.push(uv ? uv.getY(vi) : 0);
        }
      }
      b.idx.push(ni);
    }
  }
}

/** Bucket → simplified mesh with an exportable material. */
function finish(b, ratio) {
  let indices = b.idx.done();
  let pos = b.pos.done();
  let nor = b.nor.done();
  let tex = b.uv ? b.tex.done() : null;
  const tris = indices.length / 3;

  if (b.noNormals) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(new THREE.BufferAttribute(indices, 1));
    g.computeVertexNormals();
    nor = g.attributes.normal.array;
  }

  if (ratio < 1 && tris > 120) {
    // Position-only, and "Permissive" so it may collapse across normal / UV seams: baked car models are
    // full of hard edges, and with normals in the error metric they barely simplify at all
    // (530k → 527k triangles). Prune then drops the specks a coarse model cannot show anyway.
    const want = Math.max(60, Math.floor(tris * ratio)) * 3;
    let [out] = MeshoptSimplifier.simplify(indices, pos, 3, want, 0.05, ['Permissive']);
    if (out.length > want * 1.3) [out] = MeshoptSimplifier.simplify(out, pos, 3, want, 0.05, ['Permissive', 'Prune']);
    indices = out;
  }

  // drop the vertices nothing uses any more
  const idx = new Uint32Array(indices);
  const [remap, count] = MeshoptSimplifier.compactMesh(idx);
  if (!count || !idx.length) return null;
  const P = new Float32Array(count * 3);
  const N = new Float32Array(count * 3);
  const T = tex ? new Float32Array(count * 2) : null;
  for (let i = 0; i < remap.length; i++) {
    const j = remap[i];
    if (j === 0xffffffff) continue;
    P[j * 3] = pos[i * 3];
    P[j * 3 + 1] = pos[i * 3 + 1];
    P[j * 3 + 2] = pos[i * 3 + 2];
    N[j * 3] = nor[i * 3];
    N[j * 3 + 1] = nor[i * 3 + 1];
    N[j * 3 + 2] = nor[i * 3 + 2];
    if (T) {
      T[j * 2] = tex[i * 2];
      T[j * 2 + 1] = tex[i * 2 + 1];
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  if (T) geo.setAttribute('uv', new THREE.BufferAttribute(T, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  const mesh = new THREE.Mesh(geo, exportMaterial(b.material));
  mesh.name = b.material.name || 'part';
  return mesh;
}

/**
 * USDZ (UsdPreviewSurface) knows standard PBR only: no transmission, no custom shaders.
 * Glass becomes a thin transparent surface; anything else non-standard becomes plain colour.
 * The live materials are never changed: a clone is made when something has to differ.
 */
function exportMaterial(m) {
  if (!m.isMeshStandardMaterial) {
    const c = new THREE.MeshStandardMaterial({ color: m.color ?? 0x888888, roughness: 0.6, metalness: 0, map: m.map ?? null });
    c.name = m.name;
    c.userData.arClone = true;
    return c;
  }
  const odd = m.transmission > 0 || MAPS.some((k) => m[k] && m[k].channel > 0);
  if (!odd) return m;
  const c = m.clone();
  c.userData.arClone = true;
  if (c.transmission > 0) {
    c.transmission = 0;
    c.transparent = true;
    c.opacity = Math.min(c.opacity, 0.25);
    c.roughness = Math.min(c.roughness, 0.1);
    c.metalness = 0;
  }
  for (const k of MAPS) if (c[k]?.channel > 0) c[k] = null; // only the first UV set is written
  return c;
}

function countTextures(group) {
  const ids = new Set();
  for (const mesh of group.children) {
    for (const k of MAPS) if (mesh.material[k]) ids.add(mesh.material[k].source.id);
  }
  return ids.size;
}
