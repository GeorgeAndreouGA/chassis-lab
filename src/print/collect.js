import * as THREE from 'three';
import { PARTS } from '../data/parts.js';
import { buildStand } from './stand.js';
import { isTyre, splitTyre } from './tyres.js';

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
 * layer when `mechanical` is set. Without it the brakes and hubs belong to their
 * wheel. A system isolated in the exploded view does not limit the export. Floor
 * decals and the dark inner copy of panels are left out.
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
      if (!p) pieces.set(key, (p = { key, label, order, color, tally: new Map(), chunks: [], count: 0, lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] }));
      return p;
    };
    // where a material goes: its piece, and the colour it adds there
    const into = (color, key, label, order) => ({ p: piece(key, label, order, color), color });
    // cars with a livery have no paint of their own: their whole shell is the body
    const painted = !!model.info?.runtime?.materials?.paint;
    let hasFull = false;
    anchors.root.traverse((o) => o.userData.lod === 'full' && (hasFull = true));
    // wheels with no tyre material of their own (tyres.js)
    const bare = new Set();
    for (const [group, id] of cornerOf) {
      let named = false;
      group.traverse((o) => {
        if (o.isMesh && onScreen(o) && [o.material].flat().some((m) => isTyre(m, M))) named = true;
      });
      if (!named) bare.add(id);
    }
    // (a tyre is partly cut out of its wheel, so picking the tyre reads the wheel)
    const wanted = (key) => !opts.keys || opts.keys.has(key) || (key.startsWith('wheel') && opts.keys.has(`tyre${key.slice(5)}`));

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
      if (!opts.glass) for (let i = 0; i < target.length; i++) if (target[i]?.p.key === 'glass') target[i] = null;
      for (let i = 0; i < target.length; i++) if (target[i] && !wanted(target[i].p.key)) target[i] = null;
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

    for (const id of cornerOf.values()) cutTyre(id);
    // four wheels, one colour (models often give each wheel its own material)
    const rims = [...pieces.values()].filter((p) => p.key.startsWith('wheel'));
    const shared = new Map();
    for (const p of rims) for (const [color, n] of p.tally) shared.set(color, (shared.get(color) ?? 0) + n);
    for (const p of rims) p.tally = shared;
    if (opts.keys) for (const key of pieces.keys()) if (!opts.keys.has(key)) pieces.delete(key);
    if (opts.axles) addAxles(piece, toPrint, opts);

    const list = [...pieces.values()]
      .filter((p) => p.count > 0)
      .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label));
    for (const p of list) {
      p.tris = opts.dry ? null : concat(p.chunks, p.count * 9);
      p.color = mainColor(p.tally, p.key === 'body' && !painted) ?? p.color;
      delete p.chunks;
      delete p.tally;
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
      if (hasFull && o.userData.lod === 'lite') return false; // never both detail levels
      for (let p = o; p; p = p.parent) {
        // the whole mechanical layer on request, even where the view hides it
        if (opts.mechanical && (p === anchors.mechanical || p.parent === anchors.mechanical)) return true;
        // hidden by "isolate system" (car/exploded.js): still part of the car
        if (!p.visible && !p.userData.isoHidden) return false;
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
      const window_ = () => into(FIXED.glass.color, 'glass', FIXED.glass.label, FIXED.glass.order);
      if (root && root === holder) {
        if (glass) return window_();
        if (lightNames.has(m.name)) return into(FIXED.lights.color, 'lights', FIXED.lights.label, FIXED.lights.order);
        if (m === M.paint) return into(ctx.state.get('paintColor'), 'body', FIXED.body.label, FIXED.body.order);
        // a livery: its colours are read from the texture where the surface is
        if (!painted) return { ...into(colorOf(m), 'body', FIXED.body.label, FIXED.body.order), livery: m };
        return into('#3b3d42', 'trim', FIXED.trim.label, FIXED.trim.order);
      }
      if (root && pivots.has(root)) {
        const k = pivots.get(root);
        if (glass) return window_();
        return into(painted ? ctx.state.get('paintColor') : colorOf(m), k, labels[k] ?? k, FIXED[k].order);
      }
      // a wheel, or (without the mechanical layer) the brake and hub inside it
      let corner = root && cornerOf.get(root);
      if (!corner && !opts.mechanical && root?.userData.partId) {
        for (let p = root.parent; p && !corner; p = p.parent) corner = cornerOf.get(p);
      }
      if (corner) {
        return isTyre(m, M)
          ? into('#202124', `tyre${corner}`, `Tyre (${SIDE[corner]})`, 20 + order4(corner))
          : into(colorOf(m), `wheel${corner}`, `Wheel (${SIDE[corner]})`, 10 + order4(corner));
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
        return { p: pieces.get(key), color: colorOf(m) };
      }
      for (let p = o; p; p = p.parent) if (p.name === 'steeringWheel') return into('#26272b', 'steering', FIXED.steering.label, FIXED.steering.order);
      return into(colorOf(m), 'other', FIXED.other.label, FIXED.other.order);
    }

    /** Moves the tyre out of a wheel piece, where its material did not say so. */
    function cutTyre(id) {
      const wheel = pieces.get(`wheel${id}`);
      if (!wheel?.count) return;
      const make = () => piece(`tyre${id}`, `Tyre (${SIDE[id]})`, 20 + order4(id), '#202124');
      if (opts.dry) {
        // only the list and the sizes: the tyre is what sets them
        if (!bare.has(id)) return;
        const tyre = make();
        tyre.count = Math.ceil(wheel.count / 2);
        grow(tyre, wheel.lo, wheel.hi);
        return;
      }
      const spin = anchors.corners[id].spin;
      const centre = spin.getWorldPosition(new THREE.Vector3()).applyMatrix4(toPrint);
      const axis = new THREE.Vector3(0, 0, 1).applyQuaternion(spin.getWorldQuaternion(new THREE.Quaternion()));
      axis.transformDirection(toPrint);
      const named = pieces.get(`tyre${id}`);
      const cut = splitTyre(concat(wheel.chunks, wheel.count * 9), centre.toArray(), axis.toArray(), named?.chunks ?? []);
      if (!cut.tyre.length) return;
      wheel.chunks = [cut.rim];
      wheel.count = cut.rim.length / 9;
      const tyre = make();
      tyre.chunks.push(cut.tyre);
      tyre.count += cut.tyre.length / 9;
      // one texture for both would leave the rim tyre-black: call it alloy then
      for (const [color, n] of wheel.tally) {
        const { r, g, b } = new THREE.Color(color);
        if (0.21 * r + 0.72 * g + 0.07 * b < 0.02) (wheel.tally.delete(color), wheel.tally.set('#9ea2a9', (wheel.tally.get('#9ea2a9') ?? 0) + n));
      }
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
        const hit = target[g.materialIndex ?? 0];
        if (!hit) continue;
        const t = hit.p;
        const a0 = Math.max(start, g.start);
        const a1 = Math.min(end, g.start + g.count);
        const n = Math.max(0, Math.floor((a1 - a0) / 3));
        if (!n) continue;
        t.count += n;
        if (dry) {
          // a dry run only measures, but from the real points: the box of a
          // turned wheel would claim more bed than the wheel needs
          measure(t, pos, index, a0, a0 + n * 3, e);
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
        // the colour that covers most of a piece's surface is the piece's colour
        if (!hit.livery || !tallyLivery(t.tally, hit.livery, geo.attributes.uv, index, a0, out)) {
          t.tally.set(hit.color, (t.tally.get(hit.color) ?? 0) + area(out));
        }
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

/** Grows a piece's bounds by the vertices a0…a1 of a mesh placed with matrix elements e. */
function measure(b, pos, index, a0, a1, e) {
  const whole = a0 === 0 && a1 === (index ? index.count : pos.count);
  const n = whole ? pos.count : a1 - a0;
  for (let i = 0; i < n; i++) {
    const vi = whole ? i : index ? index.getX(a0 + i) : a0 + i;
    const x = pos.getX(vi);
    const y = pos.getY(vi);
    const z = pos.getZ(vi);
    for (let k = 0; k < 3; k++) {
      const v = e[k] * x + e[4 + k] * y + e[8 + k] * z + e[12 + k];
      if (v < b.lo[k]) b.lo[k] = v;
      if (v > b.hi[k]) b.hi[k] = v;
    }
  }
}

function area(t) {
  let sum = 0;
  for (let i = 0; i < t.length; i += 9) {
    const ux = t[i + 3] - t[i], uy = t[i + 4] - t[i + 1], uz = t[i + 5] - t[i + 2];
    const vx = t[i + 6] - t[i], vy = t[i + 7] - t[i + 1], vz = t[i + 8] - t[i + 2];
    sum += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  return sum;
}

/**
 * The colour covering most of a piece. On a livery the team colour is what one
 * expects the print to be, not the larger black floor and carbon: a strong
 * colour, or failing that a light one, wins once it covers a real share.
 */
function mainColor(tally, livery) {
  let list = [...tally];
  if (livery) {
    const total = list.reduce((sum, [, n]) => sum + n, 0);
    const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const strong = ([hex]) => {
      const c = rgb(hex);
      const max = Math.max(...c);
      return max > 60 && (max - Math.min(...c)) / max > 0.45;
    };
    const light = ([hex]) => Math.max(...rgb(hex)) >= 150;
    for (const test of [strong, light]) {
      const some = list.filter(test);
      if (some.reduce((sum, [, n]) => sum + n, 0) > 0.08 * total) {
        list = some;
        break;
      }
    }
  }
  let best = null;
  for (const entry of list) if (!best || entry[1] > best[1]) best = entry;
  return best?.[0];
}

/**
 * Adds the colours a textured surface really shows (sampled at each triangle's
 * middle, weighted by its area) to a tally. False when there is nothing to read.
 */
function tallyLivery(tally, material, uv, index, a0, tris) {
  const image = material.map && texels(material.map);
  if (!image || !uv) return false;
  const { data, width, height } = image;
  material.map.updateMatrix(); // quantized models shift their UVs through the texture
  const at = new THREE.Vector2();
  const bins = new Map(); // coarse colour → [area, r, g, b]
  for (let t = 0; t < tris.length / 9; t++) {
    let u = 0;
    let v = 0;
    for (let c = 0; c < 3; c++) {
      const vi = index ? index.getX(a0 + t * 3 + c) : a0 + t * 3 + c;
      u += uv.getX(vi) / 3;
      v += uv.getY(vi) / 3;
    }
    at.set(u, v).applyMatrix3(material.map.matrix);
    u = at.x;
    v = at.y;
    const x = Math.min(width - 1, Math.floor((u - Math.floor(u)) * width));
    let y = Math.min(height - 1, Math.floor((v - Math.floor(v)) * height));
    if (material.map.flipY) y = height - 1 - y;
    const i = (y * width + x) * 4;
    const key = ((data[i] >> 6) << 4) | ((data[i + 1] >> 6) << 2) | (data[i + 2] >> 6);
    let bin = bins.get(key);
    if (!bin) bins.set(key, (bin = [0, 0, 0, 0]));
    const a = area(tris.subarray(t * 9, t * 9 + 9));
    bin[0] += a;
    bin[1] += data[i] * a;
    bin[2] += data[i + 1] * a;
    bin[3] += data[i + 2] * a;
  }
  const tint = material.color;
  const color = new THREE.Color();
  for (const [n, r, g, b] of bins.values()) {
    if (!n) continue;
    color.setRGB(r / n / 255, g / n / 255, b / n / 255, THREE.SRGBColorSpace).multiply(tint);
    const hex = `#${color.getHexString()}`;
    tally.set(hex, (tally.get(hex) ?? 0) + n);
  }
  return true;
}

function order4(id) {
  return ['FL', 'FR', 'RL', 'RR'].indexOf(id);
}

function colorOf(m) {
  const c = m.color;
  if (!c) return '#9a9ca1';
  const texture = m.map && averageColor(m.map);
  if (texture) return `#${texture.clone().multiply(c).getHexString()}`;
  // a texture that cannot be read, on a white base: print it mid grey
  if (m.map && c.r > 0.95 && c.g > 0.95 && c.b > 0.95) return '#8a8d93';
  return `#${c.getHexString()}`;
}

const images = new WeakMap(); // texture → ImageData | null
/** A small readable copy of a texture, or null (compressed or missing image). */
function texels(map) {
  if (!images.has(map)) {
    let data = null;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 256;
      const g = canvas.getContext('2d', { willReadFrequently: true });
      g.drawImage(map.image, 0, 0, 256, 256);
      data = g.getImageData(0, 0, 256, 256);
    } catch {
      /* not an image the canvas can draw */
    }
    images.set(map, data);
  }
  return images.get(map);
}

/** The mean colour of a texture, so 3MF parts of a textured car get its real colours. */
function averageColor(map) {
  const image = texels(map);
  if (!image) return null;
  const px = image.data;
  const sum = [0, 0, 0, 0];
  for (let i = 0; i < px.length; i += 4) {
    for (let k = 0; k < 3; k++) sum[k] += px[i + k] * px[i + 3];
    sum[3] += px[i + 3];
  }
  if (!sum[3]) return null;
  return new THREE.Color().setRGB(sum[0] / sum[3] / 255, sum[1] / sum[3] / 255, sum[2] / sum[3] / 255, THREE.SRGBColorSpace);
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
