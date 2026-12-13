import * as THREE from 'three';
import { PARTS } from '../data/parts.js';
import { buildStand } from './stand.js';

/**
 * 3D PRINT: gathers the triangles of the car as it stands, in print space.
 *
 * Print space: millimetres at the chosen scale, Z up (the bed), X along the car,
 * Y towards the car's left (car space is +X forward, +Y up, +Z right, so print
 * (X, Y, Z) = s·(x, −z, y), a proper rotation: winding and normals survive).
 *
 * The car is split into PIECES (one file each in "every part" mode):
 *   body shell → body panels (paint), windows (glass), lamps, interior & trim
 *   doors / hood / trunk (whatever this car opens), each wheel (rim + brake) and
 *   its tyre, steering wheel, every mechanical part (engine block, gearbox, ...)
 *
 * What counts: meshes that are on screen (the full-detail model, the wheel style
 * chosen in the configurator, bays under open lids), plus the whole mechanical
 * layer when `mechanical` is set. Floor decals and the dark inner copy of
 * panels are left out.
 */

const SKIP_NAMES = new Set(['panelInner', 'rollingRoad', 'lightFloorFx', 'aeroFx']);
const SIDE = { FL: 'front left', FR: 'front right', RL: 'rear left', RR: 'rear right' };

/** Sorting and colour of the fixed pieces (mechanical parts follow). */
const FIXED = {
  body: { label: 'Body shell', order: 0 },
  glass: { label: 'Windows', order: 1, color: '#9fc6d8' },
  lights: { label: 'Lamps & lenses', order: 2, color: '#e9edf2' },
  trim: { label: 'Interior & trim', order: 3 },
  doorL: { order: 4 },
  doorR: { order: 5 },
  hood: { order: 6 },
  trunk: { order: 7 },
  steering: { label: 'Steering wheel', order: 8 },
  axles: { label: 'Axles (holds the wheels on)', order: 9, color: '#5b5f66' },
  other: { label: 'Other', order: 99 },
};

/**
 * @param ctx  { car, parts, materials, state } from main.js
 * @param opts { scale (denominator, e.g. 24), mechanical, glass, axles, minSize (mm), keys?: Set,
 *               stand, font (for the nameplate, stand.js loadFont), dry (count and measure only) }
 * @returns { pieces: [{ key, label, color, order, tris: Float32Array | null, count, lo, hi }], size: [x, y, z] mm }
 */
export function collectPieces(ctx, opts) {
  const { car, parts, materials: M } = ctx;
  const { anchors } = car;
  const model = car.model;
  const s = 1000 / opts.scale;
  // the ghost cutaway swaps materials, and x-ray ghosts every shell material
  // (transparent paint would read as glass): collect from the real ones
  const real = () => (car.ghost ? car.ghost.withReal(gather) : gather());
  const run = () => (car.aero?.withReal ? car.aero.withReal(real) : real()); // the Aero view's pressure paint swaps materials too
  const mode = ctx.state.get('renderMode');
  if (mode === 'xray') ctx.state.set('renderMode', 'realistic');
  try {
    return model.withLod ? model.withLod('full', run) : run();
  } finally {
    if (mode === 'xray') ctx.state.set('renderMode', mode);
  }

  function gather() {
    anchors.root.updateMatrixWorld(true);
    const toCar = new THREE.Matrix4().copy(anchors.root.matrixWorld).invert();
    // car → print: scale, Y up → Z up
    const toPrint = new THREE.Matrix4().set(s, 0, 0, 0, 0, 0, -s, 0, 0, s, 0, 0, 0, 0, 0, 1).multiply(toCar);
    const lightNames = new Set(Object.keys(model.info?.runtime?.lights ?? {}));
    const labels = model.labels ?? {};
    const cornerOf = new Map(Object.entries(anchors.corners).map(([id, c]) => [c.group, id]));
    const pivots = new Map(['doorL', 'doorR', 'hood', 'trunk'].map((k) => [anchors[k], k]));
    const holder = anchors.body.getObjectByName('realCar');
    const mechNames = new Map(); // registered mechanical group → unique key
    const pieces = new Map();

    const piece = (key, label, order, color) => {
      let p = pieces.get(key);
      if (!p) pieces.set(key, (p = { key, label, order, color, chunks: [], count: 0, lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] }));
      return p;
    };

    const dryBox = new THREE.Box3();
    const mesh = new THREE.Matrix4();
    const inst = new THREE.Matrix4();
    const box = new THREE.Box3();
    anchors.root.traverse((o) => {
      if (!(o.isMesh || o.isInstancedMesh) || o.isSkinnedMesh || SKIP_NAMES.has(o.name)) return;
      if (o.userData.ghostKeep) return; // gears, motor rotors, combustion glow: sealed inside their cases
      if (!onScreen(o)) return;
      const mats = [o.material].flat();
      if (mats.every(skipMaterial)) return;
      const geo = o.geometry;
      if (!geo?.attributes?.position) return;

      // which piece each material of this mesh goes to
      const target = mats.map((m) => classify(o, m));
      if (!opts.glass) for (let i = 0; i < target.length; i++) if (target[i]?.key === 'glass') target[i] = null;
      if (opts.keys) for (let i = 0; i < target.length; i++) if (target[i] && !opts.keys.has(target[i].key)) target[i] = null;
      if (target.every((t) => !t)) return;

      const count = o.isInstancedMesh ? o.count : 1;
      for (let k = 0; k < count; k++) {
        mesh.multiplyMatrices(toPrint, o.matrixWorld);
        if (o.isInstancedMesh) {
          o.getMatrixAt(k, inst);
          mesh.multiply(inst);
        }
        // drop specks a printer cannot make (bolts, badges) when asked
        if (opts.minSize > 0) {
          if (!geo.boundingBox) geo.computeBoundingBox();
          box.copy(geo.boundingBox).applyMatrix4(mesh);
          const d = box.getSize(new THREE.Vector3());
          if (Math.max(d.x, d.y, d.z) < opts.minSize) continue;
        }
        addTriangles(geo, mats, target, mesh, opts.dry);
      }
    });

    if (opts.axles) addAxles(piece, toPrint, opts);

    const list = [...pieces.values()]
      .filter((p) => p.count > 0)
      .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label));
    for (const p of list) {
      p.tris = opts.dry ? null : concat(p.chunks, p.count * 9);
      delete p.chunks;
      if (p.tris) bounds(p.tris, p.lo, p.hi);
    }
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (const p of list) grow({ lo, hi }, p.lo, p.hi);

    // display stand with the car's name, under the whole car (its own part file
    // in "every part" mode); the car's tyres sink 0.3 mm into it so they fuse
    if (opts.stand && lo[0] !== Infinity && (!opts.keys || opts.keys.has('stand') || opts.keys.has('nameplate'))) {
      const name = `${model.info?.name ?? 'Car'}  1:${opts.scale}`;
      for (const part of buildStand(opts.standBounds ?? { lo: [...lo], hi: [...hi] }, name, opts.font, opts.dry)) {
        if (opts.keys && !opts.keys.has(part.key)) continue;
        list.push(part);
        grow({ lo, hi }, part.lo, part.hi);
      }
    }
    return { pieces: list, size: lo[0] === Infinity ? [0, 0, 0] : hi.map((v, i) => v - lo[i]) };

    // ---------------------------------------------------------------------
    function onScreen(o) {
      for (let p = o; p; p = p.parent) {
        // the whole mechanical layer on request, even where the view hides it
        if (opts.mechanical && (p === anchors.mechanical || p.parent === anchors.mechanical)) return true;
        if (!p.visible) return false;
        if (p === anchors.root) return true;
      }
      return false;
    }

    function skipMaterial(m) {
      if (!m || m.visible === false || m.colorWrite === false) return true;
      if (m.blending === THREE.AdditiveBlending) return true; // glows, light cones
      return /floor|decal|shadow|beam/i.test(m.name ?? '');
    }

    function classify(o, m) {
      if (skipMaterial(m)) return null;
      const glass = m === M.glass || (m.transparent && m.opacity < 0.6);
      const root = parts.resolve(o);
      const color = colorOf(m);
      if (root && root === holder) {
        if (glass) return piece('glass', FIXED.glass.label, FIXED.glass.order, FIXED.glass.color);
        if (lightNames.has(m.name)) return piece('lights', FIXED.lights.label, FIXED.lights.order, FIXED.lights.color);
        if (m === M.paint) return piece('body', FIXED.body.label, FIXED.body.order, color);
        return piece('trim', FIXED.trim.label, FIXED.trim.order, '#3b3d42');
      }
      if (root && pivots.has(root)) {
        const k = pivots.get(root);
        if (glass) return piece('glass', FIXED.glass.label, FIXED.glass.order, FIXED.glass.color);
        return piece(k, labels[k] ?? k, FIXED[k].order, ctx.state.get('paintColor'));
      }
      if (root && cornerOf.has(root)) {
        const id = cornerOf.get(root);
        const tyre = m === M.tyre || /tyre|tire|rubber/i.test(m.name ?? '');
        return tyre
          ? piece(`tyre${id}`, `Tyre (${SIDE[id]})`, 20 + order4(id), '#202124')
          : piece(`wheel${id}`, `Wheel (${SIDE[id]})`, 10 + order4(id), colorOf(m));
      }
      if (root && root.userData.partId) {
        let key = mechNames.get(root);
        if (!key) {
          const id = root.userData.partId;
          const base = PARTS[id]?.name ?? id;
          let n = 1;
          let label = base;
          const used = new Set([...pieces.values()].map((p) => p.label));
          while (used.has(label)) label = `${base} ${++n}`;
          key = `mech:${id}${n > 1 ? `-${n}` : ''}`;
          mechNames.set(root, key);
          piece(key, label, 100, colorOf(m));
        }
        return pieces.get(key);
      }
      for (let p = o; p; p = p.parent) if (p.name === 'steeringWheel') return piece('steering', FIXED.steering.label, FIXED.steering.order, '#26272b');
      return piece('other', FIXED.other.label, FIXED.other.order, colorOf(m));
    }

    function addTriangles(geo, mats, target, mtx, dry) {
      const pos = geo.attributes.position;
      const index = geo.index;
      const start = geo.drawRange.start;
      const end = Math.min(geo.drawRange.start + geo.drawRange.count, index ? index.count : pos.count);
      const groups = mats.length > 1 && geo.groups.length ? geo.groups : [{ start: 0, count: Infinity, materialIndex: 0 }];
      const flip = mtx.determinant() < 0;
      const e = mtx.elements;
      for (const g of groups) {
        const t = target[g.materialIndex ?? 0];
        if (!t) continue;
        const a0 = Math.max(start, g.start);
        const a1 = Math.min(end, g.start + g.count);
        const n = Math.max(0, Math.floor((a1 - a0) / 3));
        if (!n) continue;
        t.count += n;
        if (dry) {
          // a dry run only measures: the mesh's box is close enough
          if (!geo.boundingBox) geo.computeBoundingBox();
          dryBox.copy(geo.boundingBox).applyMatrix4(mtx);
          grow(t, dryBox.min.toArray(), dryBox.max.toArray());
          continue;
        }
        const out = new Float32Array(n * 9);
        let w = 0;
        for (let i = a0; w < out.length; i += 3) {
          for (let c = 0; c < 3; c++) {
            const corner = flip ? (c === 0 ? 0 : 3 - c) : c;
            const vi = index ? index.getX(i + corner) : i + corner;
            const x = pos.getX(vi);
            const y = pos.getY(vi);
            const z = pos.getZ(vi);
            out[w++] = e[0] * x + e[4] * y + e[8] * z + e[12];
            out[w++] = e[1] * x + e[5] * y + e[9] * z + e[13];
            out[w++] = e[2] * x + e[6] * y + e[10] * z + e[14];
          }
        }
        t.chunks.push(out);
      }
    }
  }

  /**
   * The wheels of a game model float in the arches: nothing holds them to the body.
   * A printed car needs axles, so each axle gets a rod between its wheel centres and
   * a post up into the body (hidden under the floor; merged by the solid remesh).
   */
  function addAxles(piece, toPrint, o) {
    const c = anchors.corners;
    const r = model.wheelRadius ?? 0.33;
    const p = piece('axles', FIXED.axles.label, FIXED.axles.order, FIXED.axles.color);
    const geos = [];
    for (const [a, b] of [['FL', 'FR'], ['RL', 'RR']]) {
      const pa = c[a].group.position;
      const pb = c[b].group.position;
      const len = pa.distanceTo(pb);
      const rod = new THREE.CylinderGeometry(r * 0.16, r * 0.16, len, 20);
      rod.rotateX(Math.PI / 2); // along Z (across the car)
      rod.translate((pa.x + pb.x) / 2, (pa.y + pb.y) / 2, (pa.z + pb.z) / 2);
      geos.push(rod);
      const postH = r * 1.15;
      const post = new THREE.BoxGeometry(r * 0.5, postH, r * 0.6);
      post.translate((pa.x + pb.x) / 2, (pa.y + pb.y) / 2 + postH / 2, (pa.z + pb.z) / 2);
      geos.push(post);
    }
    if (o.dry) {
      const m = toPrint.clone().multiply(anchors.root.matrixWorld);
      for (const g of geos) {
        p.count += g.index.count / 3;
        g.computeBoundingBox();
        const b = g.boundingBox.applyMatrix4(m);
        grow(p, b.min.toArray(), b.max.toArray());
        g.dispose();
      }
      return;
    }
    for (const g of geos) {
      // the corners are children of the root: root space → world → print
      const m = toPrint.clone().multiply(anchors.root.matrixWorld);
      const out = new Float32Array(g.index.count * 3);
      const pos = g.attributes.position;
      const v = new THREE.Vector3();
      for (let i = 0; i < g.index.count; i++) {
        v.fromBufferAttribute(pos, g.index.getX(i)).applyMatrix4(m);
        out[i * 3] = v.x;
        out[i * 3 + 1] = v.y;
        out[i * 3 + 2] = v.z;
      }
      p.chunks.push(out);
      p.count += g.index.count / 3;
      g.dispose();
    }
  }
}

function order4(id) {
  return ['FL', 'FR', 'RL', 'RR'].indexOf(id);
}

function colorOf(m) {
  const c = m.color;
  if (!c) return '#9a9ca1';
  // textured materials often carry a white base colour: print them mid grey
  if (m.map && c.r > 0.95 && c.g > 0.95 && c.b > 0.95) return '#8a8d93';
  return `#${c.getHexString()}`;
}

function concat(chunks, n) {
  if (chunks.length === 1 && chunks[0].length === n) return chunks[0];
  const out = new Float32Array(n);
  let o = 0;
  for (const c of chunks) {
    out.set(c.subarray(0, Math.min(c.length, n - o)), o);
    o += c.length;
  }
  return out;
}

function grow(b, lo, hi) {
  for (let k = 0; k < 3; k++) {
    if (lo[k] < b.lo[k]) b.lo[k] = lo[k];
    if (hi[k] > b.hi[k]) b.hi[k] = hi[k];
  }
}

function bounds(t, lo, hi) {
  for (let i = 0; i < t.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const v = t[i + k];
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
  }
}
