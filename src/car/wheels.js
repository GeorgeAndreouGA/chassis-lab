import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { DIM } from './dimensions.js';
import { PARTS } from '../data/parts.js';
import { powertrainFor } from '../data/powertrains.js';

/**
 * WHEELS — owner: "configurator" thread.
 *
 * Fills each corner's `spin` group (ctx.anchors.corners[id].spin) with a tyre and a
 * rim. Geometry faces local +Z (outwards) on both sides; the axle is local Z.
 *
 * Everything is procedural:
 *  - tyre: a revolved cross-section (bead, bulging sidewall, shoulder, tread) with
 *    a canvas colour + bump map for the tread pattern and sidewall lettering,
 *  - rim: revolved barrel and lip, plus a dished face mesh whose spoke "windows"
 *    come from per-style bands and which is dished (concave) towards the hub,
 *  - lug nuts, valve and centre cap.
 *
 * The tyre outer radius is fixed (DIM.wheelRadius); a bigger rim means a lower
 * sidewall, exactly like plus-sizing a real car. One geometry set is shared by the
 * four corners: 4 draw calls per wheel (tyre, rim, chrome, cap).
 */

const IN = 0.0254;
const R = DIM.wheelRadius;
const W = DIM.tyreWidth;
const PCD = 0.112 / 2; // 5 × 112 mm bolt circle
const HUB_R = 0.075; // solid hub area around the lug nuts

/**
 * Spoke designs. `bands(rf)` describes rings of spoke "windows" (the holes in the
 * wheel face) between radii ri and ro: n windows, spokes `spokeIn` wide at ri and
 * `spokeOut` wide at ro (metres), `sweep` twists them (radians across the band),
 * `phase` rotates the ring by a fraction of a window. `dish` is how far the hub
 * sits behind the rim lip (concavity).
 */
export const WHEEL_STYLES = {
  factory: {
    label: 'Factory',
    info: "The car's own wheels, as the manufacturer fits them. Colour and finish still apply.",
    factory: true, // uses the model's wheels (model.js); bands only draw the button icon
    dish: 0.02,
    bands: (rf) => [{ n: 10, ri: HUB_R + 0.008, ro: rf - 0.016, spokeIn: 0.016, spokeOut: 0.02, phase: 0.25 }],
  },
  sport5: {
    label: 'Sport 5',
    info: 'Five wide spokes: simple, strong and easy to clean. Big openings cool the brakes.',
    dish: 0.032,
    bands: (rf) => [{ n: 5, ri: HUB_R + 0.008, ro: rf - 0.016, spokeIn: 0.05, spokeOut: 0.034 }],
  },
  mesh10: {
    label: 'Mesh 10',
    info: 'Ten spokes splitting into a fine mesh. Many thin spokes spread the load and look intricate, at the cost of weight.',
    dish: 0.024,
    bands: (rf) => {
      const rm = HUB_R + (rf - HUB_R) * 0.46;
      return [
        { n: 10, ri: HUB_R + 0.008, ro: rm - 0.005, spokeIn: 0.017, spokeOut: 0.012 },
        { n: 20, ri: rm + 0.005, ro: rf - 0.014, spokeIn: 0.01, spokeOut: 0.009, phase: 0.5 },
      ];
    },
  },
  turbine: {
    label: 'Turbine',
    info: 'Curved, swept blades like a turbine. Directional designs can pump air through the wheel to cool the brakes.',
    dish: 0.016,
    bands: (rf) => [{ n: 14, ri: HUB_R + 0.01, ro: rf - 0.016, spokeIn: 0.015, spokeOut: 0.017, sweep: 0.6 }],
  },
  aero: {
    label: 'Aero',
    info: 'A mostly closed face. Smoothing the airflow over the wheel cuts drag by a few percent, which adds range on EVs.',
    dish: 0.008,
    bands: (rf) => {
      // constant-width slots: spoke width grows with radius
      const n = 10;
      const ri = rf - 0.064;
      const ro = rf - 0.02;
      const w = 0.021;
      return [{ n, ri, ro, spokeIn: (2 * Math.PI * ri) / n - w, spokeOut: (2 * Math.PI * ro) / n - w, sweep: 0.25 }];
    },
  },
};

export const RIM_SIZES = [18, 19, 20];

export const RIM_FINISHES = {
  satin: { label: 'Satin', metalness: 0.85, roughness: 0.34 },
  gloss: { label: 'Gloss', metalness: 0.6, roughness: 0.14 },
  polished: { label: 'Polished', metalness: 1.0, roughness: 0.07 },
};

/** ISO tyre size for a rim diameter with the fixed outer radius, e.g. 245/40 R19. */
export function tyreSize(rimInches) {
  const sidewall = R - (rimInches * IN) / 2;
  const aspect = Math.round(((sidewall / W) * 100) / 5) * 5;
  return `${Math.round(W * 1000)}/${aspect} R${rimInches}`;
}

export function createWheels(ctx) {
  const { anchors, materials: M, parts, state, quality, bus, invalidate } = ctx;

  // Wheel materials are shared library entries: tyre is added by this module.
  const tyreMat = M.tyre;
  const meshes = new Map(); // corner id -> { tyre, rim, chrome, cap }
  let geos = null;

  for (const c of Object.values(anchors.corners)) {
    const wheel = new THREE.Group();
    wheel.name = 'wheel';
    const set = {
      tyre: new THREE.Mesh(undefined, tyreMat),
      rim: new THREE.Mesh(undefined, M.rim),
      chrome: new THREE.Mesh(undefined, M.chrome),
      cap: new THREE.Mesh(undefined, M.blackGloss),
    };
    for (const [name, m] of Object.entries(set)) {
      m.name = `wheel-${name}`;
      m.castShadow = m.receiveShadow = true;
      wheel.add(m);
    }
    c.spin.add(wheel);
    meshes.set(c.id, set);
    parts.register(c.group, { id: 'wheel', explode: [0, 0, 0.9 * c.side], delay: 0.05 });
  }

  // Factory style: show the model's own wheels (they arrive async, see model.js)
  // and hide the procedural ones; any other style does the opposite.
  function showFactory() {
    const factory = ctx.carModel?.factoryWheels;
    const on = !!WHEEL_STYLES[state.get('wheelStyle')]?.factory && !!factory?.size;
    for (const c of Object.values(anchors.corners)) {
      c.spin.getObjectByName('wheel').visible = !on;
      const f = factory?.get(c.id);
      if (f) f.visible = on;
    }
    invalidate();
    return on;
  }
  bus?.on('wheels:factory', () => {
    showFactory();
    rebuild();
  });

  let builtKey = '';
  function rebuild() {
    if (showFactory()) return updateInfo('factory', null, ctx.carModel?.info?.id);
    let style = WHEEL_STYLES[state.get('wheelStyle')] ? state.get('wheelStyle') : 'sport5';
    if (WHEEL_STYLES[style].factory) style = 'sport5'; // model not loaded (yet)
    const size = RIM_SIZES.includes(state.get('rimSize')) ? state.get('rimSize') : 19;
    const detail = quality?.settings?.detail ?? 1;
    const key = `${style}|${size}|${detail}`;
    if (key === builtKey) return;
    builtKey = key;
    const old = geos;
    geos = buildWheel(style, size, detail);
    for (const set of meshes.values()) {
      for (const k of Object.keys(set)) set[k].geometry = geos[k];
    }
    if (old) for (const g of Object.values(old)) g.dispose();
    updateTyreTextures(tyreMat, size);
    updateInfo(style, size);
    invalidate();
  }

  state.on('wheelStyle', rebuild);
  state.on('rimSize', rebuild);
  bus?.on('quality:change', rebuild);
  rebuild();
  return {};
}

function updateInfo(style, size, carId) {
  const s = WHEEL_STYLES[style];
  const info = PARTS.wheel;
  if (!info) return;
  if (s.factory) {
    info.description = `${s.label}: ${s.info} Pick another design to compare spoke layouts and rim sizes.`;
    // what is known about the real car's wheels
    const car = carId ? powertrainFor(carId) : null;
    info.specs = [['Wheels', 'Factory fitment']];
    if (car?.type === 'f1') info.specs.push(['Rim size', car.year >= 2022 ? '18 in' : '13 in']);
    if (car?.hub === 'centre' && car.sourced.has('hub')) info.specs.push(['Fixing', 'Single centre-lock nut']);
    return;
  }
  info.description = `${s.label}: ${s.info} The tyre's outer diameter stays the same at every rim size, so a bigger rim means a lower, stiffer sidewall: sharper steering, but a harsher ride.`;
  info.specs = [
    ['Rim', `${size} × 8.5 in, ${s.label}`],
    ['Tyre', tyreSize(size)],
    ['Sidewall height', `${Math.round((R - (size * IN) / 2) * 1000)} mm`],
    ['Outer diameter', `${Math.round(R * 2000)} mm`],
  ];
}

// ---------------------------------------------------------------------------
// Geometry

function buildWheel(style, size, detail) {
  const seg = Math.max(48, Math.round(96 * detail));
  const rr = (size * IN) / 2; // rim (bead seat) radius
  const zLip = W / 2 - 0.012; // outer edge of the rim lip
  const zFace = zLip - 0.012; // front of the spoke face at the rim
  const rf = rr - 0.006; // radius of the spoke face
  const S = WHEEL_STYLES[style];

  // ---- tyre ---------------------------------------------------------------
  const hs = R - rr; // sidewall height
  const side = (k) => [
    // [r, z] from the bead up to the shoulder on the side with sign k
    [rr + 0.004, k * 0.4 * W],
    [rr + 0.2 * hs, k * 0.465 * W],
    [rr + 0.5 * hs, k * 0.5 * W],
    [rr + 0.78 * hs, k * 0.494 * W],
    [R - 0.014, k * 0.47 * W],
    [R - 0.004, k * 0.44 * W],
    [R, k * 0.405 * W],
  ];
  const tread = [];
  for (let i = 1; i < 12; i++) tread.push([R, (-0.405 + (0.81 * i) / 12) * W]);
  // inner bead → inner sidewall → tread → outer sidewall → outer bead
  const tyreProfile = [...side(-1), ...tread, ...side(1).reverse()];
  const tyre = revolve(tyreProfile, seg);

  // ---- rim barrel + lip (one profile; corners kept crisp by duplicated points) ----
  const zBack = -W / 2 + 0.012;
  const barrel = [
    [rr + 0.004, zLip - 0.024], // hidden under the tyre bead
    [rr + 0.013, zLip - 0.01],
    [rr + 0.0125, zLip - 0.002],
    [rr + 0.009, zLip],
    [rr + 0.002, zLip - 0.0005],
    [rr - 0.004, zLip - 0.004],
    [rr - 0.006, zFace - 0.004],
    [rr - 0.007, zFace - 0.012],
    [rr - 0.007, (zFace + zBack) / 2],
    [rr - 0.012, zBack + 0.03],
    [rr - 0.012, zBack + 0.004],
    [rr + 0.006, zBack],
  ];
  const rimParts = [revolve(barrel, seg)];

  // ---- spoke face ----------------------------------------------------------
  const faceZ = (r) => {
    // concave dish: the face curves back towards the hub
    const t = clamp01((r - HUB_R) / (rf - HUB_R));
    return zFace - S.dish * (1 - Math.sin((t * Math.PI) / 2));
  };
  const faceSlope = (r) => {
    const t = (r - HUB_R) / (rf - HUB_R);
    if (t <= 0 || t >= 1) return 0;
    return (S.dish * Math.cos((t * Math.PI) / 2) * Math.PI) / 2 / (rf - HUB_R);
  };
  rimParts.push(spokeFace(S.bands(rf), { r0: HUB_R - 0.014, rf, faceZ, faceSlope, depth: 0.017, detail }));

  // hub boss the lug nuts sit on
  const hubZ = faceZ(HUB_R); // front of the face at the hub
  const boss = revolve(
    [
      [HUB_R - 0.002, hubZ - 0.004],
      [HUB_R - 0.006, hubZ + 0.004],
      [HUB_R - 0.012, hubZ + 0.006],
      [0.001, hubZ + 0.006],
    ],
    seg,
  );
  rimParts.push(boss);
  const rim = mergeGeometries(rimParts.map(nonIndexed));

  // ---- lug nuts, valve, cap ring (chrome) -------------------------------------
  const chromeParts = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + Math.PI / 10;
    const nut = new THREE.CylinderGeometry(0.0085, 0.0095, 0.02, 6);
    nut.rotateX(Math.PI / 2);
    nut.translate(Math.cos(a) * PCD, Math.sin(a) * PCD, hubZ + 0.012);
    chromeParts.push(nut);
    const tip = new THREE.SphereGeometry(0.0062, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    tip.rotateX(Math.PI / 2);
    tip.translate(Math.cos(a) * PCD, Math.sin(a) * PCD, hubZ + 0.022);
    chromeParts.push(tip);
  }
  const valve = new THREE.CylinderGeometry(0.004, 0.005, 0.022, 8);
  valve.rotateX(Math.PI / 2);
  const va = Math.PI / 5; // between two spokes on every style
  valve.translate(Math.cos(va) * (rr - 0.014), Math.sin(va) * (rr - 0.014), zFace - 0.006);
  chromeParts.push(valve);
  const capRing = new THREE.TorusGeometry(0.0305, 0.0028, 8, 40);
  capRing.translate(0, 0, hubZ + 0.0105);
  chromeParts.push(capRing);
  const emblem = new THREE.CylinderGeometry(0.0105, 0.0105, 0.0012, 24);
  emblem.rotateX(Math.PI / 2);
  emblem.translate(0, 0, hubZ + 0.0178);
  chromeParts.push(emblem);
  const chrome = mergeGeometries(chromeParts.map(nonIndexed));

  // ---- centre cap ---------------------------------------------------------------
  const cap = revolve(
    [
      [0.03, hubZ + 0.006],
      [0.029, hubZ + 0.013],
      [0.022, hubZ + 0.0165],
      [0.0005, hubZ + 0.0175],
    ],
    32,
  );

  for (const g of [tyre, rim, chrome, cap]) g.computeBoundingSphere();
  return { tyre, rim, chrome, cap };
}

/** Normalise attributes so geometries can be merged (no uv on rim parts). */
function nonIndexed(g) {
  const out = g.index ? g.toNonIndexed() : g;
  for (const name of Object.keys(out.attributes)) if (name !== 'position' && name !== 'normal') out.deleteAttribute(name);
  return out;
}

/**
 * Revolves a polyline profile of [r, z] points around the Z axis. The visible side
 * of the surface is to the RIGHT of the direction of travel in the (r, z) plane.
 * UV: u = around, v = normalised arc length along the profile.
 */
function revolve(profile, segments) {
  const n = profile.length;
  const len = [0];
  for (let i = 1; i < n; i++) len.push(len[i - 1] + Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]));
  const total = len[n - 1] || 1;
  // 2D normals: right-hand perpendicular of the averaged tangent
  const nrm = profile.map((p, i) => {
    const a = profile[Math.max(0, i - 1)];
    const b = profile[Math.min(n - 1, i + 1)];
    const dr = b[0] - a[0];
    const dz = b[1] - a[1];
    const l = Math.hypot(dr, dz) || 1;
    return [dz / l, -dr / l];
  });
  const pos = [];
  const nor = [];
  const uv = [];
  for (let j = 0; j <= segments; j++) {
    const phi = (j / segments) * Math.PI * 2;
    const c = Math.cos(phi);
    const s = Math.sin(phi);
    for (let i = 0; i < n; i++) {
      const [r, z] = profile[i];
      pos.push(r * c, r * s, z);
      nor.push(nrm[i][0] * c, nrm[i][0] * s, nrm[i][1]);
      uv.push(j / segments, len[i] / total);
    }
  }
  const idx = [];
  for (let j = 0; j < segments; j++) {
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i;
      const b = a + 1;
      const d = a + n;
      const c = d + 1;
      idx.push(a, d, b, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

const clamp01 = (v) => Math.min(1, Math.max(0, v));

/** Rounded window ends: angular width factor over the band (0 at both ends). */
const ROUND = 5;
const endShape = (t) => Math.pow(Math.max(0, 1 - Math.pow(Math.abs(2 * t - 1), ROUND)), 1 / ROUND);

/** Angles [left, right] of window k of a band at band parameter t (0 at ri, 1 at ro). */
function windowEdges(band, k, t) {
  const { n, ri, ro, spokeIn, spokeOut, sweep = 0, phase = 0 } = band;
  const r = ri + (ro - ri) * t;
  const centre = ((k + 0.5 + phase) / n) * Math.PI * 2 + Math.PI / 2 + sweep * t;
  const spoke = spokeIn + (spokeOut - spokeIn) * t;
  const half = Math.max(0, Math.PI / n - spoke / 2 / r) * endShape(t);
  return [centre - half, centre + half];
}

/** Window outlines as 2D polygons (used for the UI thumbnails). */
export function windowPolygons(style, rf, rows = 16) {
  const out = [];
  for (const band of WHEEL_STYLES[style].bands(rf)) {
    for (let k = 0; k < band.n; k++) {
      const left = [];
      const right = [];
      for (let i = 0; i <= rows; i++) {
        const t = (1 - Math.cos((Math.PI * i) / rows)) / 2;
        const r = band.ri + (band.ro - band.ri) * t;
        const [a, b] = windowEdges(band, k, t);
        left.push([Math.cos(a) * r, Math.sin(a) * r]);
        right.push([Math.cos(b) * r, Math.sin(b) * r]);
      }
      out.push([...left, ...right.reverse()]);
    }
  }
  return out;
}

/**
 * Builds the wheel face as a structured polar mesh instead of a triangulated shape:
 * every "row" is a ring of points at one radius, laid out as n runs (one per spoke,
 * from the right edge of window k to the left edge of window k+1). Inside a band,
 * quads are only made within runs, which leaves the windows open; at the band ends
 * the windows close to zero width, so solid rings stitch on without gaps. Rows of
 * different layouts (between two bands) are zipped together by angle.
 *
 * Result: smooth analytic dish normals, crack-free, and far fewer triangles than
 * an extruded + bevelled shape.
 */
function spokeFace(bands, { r0, rf, faceZ, faceSlope, depth, detail }) {
  const pos = [];
  const nor = [];
  const front = []; // triangle indices (front face); back face mirrors them
  const walls = [];
  const A = Math.round(120 * Math.max(0.6, detail));
  const m = Math.max(8, Math.round(14 * detail)); // rows per band

  const vert = (r, a) => {
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    const s = faceSlope(r);
    const l = Math.hypot(s, 1);
    pos.push(x, y, faceZ(r));
    nor.push((-s * Math.cos(a)) / l, (-s * Math.sin(a)) / l, 1 / l);
    return pos.length / 3 - 1;
  };

  // a row in the layout of `band` at band parameter t, placed at radius r
  const row = (band, t, r) => {
    const q = Math.max(3, Math.round(A / band.n));
    const runs = [];
    for (let k = 0; k < band.n; k++) {
      const a0 = windowEdges(band, k, t)[1];
      let a1 = windowEdges(band, (k + 1) % band.n, t)[0];
      if (k + 1 === band.n) a1 += Math.PI * 2;
      const run = [];
      for (let j = 0; j <= q; j++) {
        const a = a0 + ((a1 - a0) * j) / q;
        run.push({ i: vert(r, a), a });
      }
      runs.push(run);
    }
    return runs;
  };
  const gridRuns = (ra, rb) => {
    for (let k = 0; k < ra.length; k++) {
      const A0 = ra[k];
      const B0 = rb[k];
      for (let j = 0; j < A0.length - 1; j++) {
        front.push(A0[j].i, B0[j].i, A0[j + 1].i, A0[j + 1].i, B0[j].i, B0[j + 1].i);
      }
    }
  };
  // zip two closed rows (inner `ra`, outer `rb`) by angle
  const zip = (ra, rb) => {
    const A1 = ra.flat();
    const B1 = rb.flat();
    const base = A1[0].a;
    const norm = (a) => base + ((((a - base) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI));
    const sortA = A1.map((p) => ({ ...p, a: norm(p.a) })).sort((p, q) => p.a - q.a);
    const sortB = B1.map((p) => ({ ...p, a: norm(p.a) })).sort((p, q) => p.a - q.a);
    sortA.push({ ...sortA[0], a: sortA[0].a + Math.PI * 2 });
    sortB.push({ ...sortB[0], a: sortB[0].a + Math.PI * 2 });
    let i = 0;
    let j = 0;
    // triangles that close the seam between the last and first B points before sortB[0]
    while (i < sortA.length - 1 || j < sortB.length - 1) {
      const nextA = i < sortA.length - 1 ? sortA[i + 1].a : Infinity;
      const nextB = j < sortB.length - 1 ? sortB[j + 1].a : Infinity;
      if (nextA <= nextB) {
        front.push(sortA[i].i, sortB[j].i, sortA[i + 1].i);
        i++;
      } else {
        front.push(sortA[i].i, sortB[j].i, sortB[j + 1].i);
        j++;
      }
    }
  };

  const first = bands[0];
  const last = bands[bands.length - 1];
  // hub ring → first band
  const hubRow = row(first, 0, r0);
  let prev = row(first, 0, first.ri);
  gridRuns(hubRow, prev);
  bands.forEach((band, b) => {
    if (b > 0) {
      const next = row(band, 0, band.ri);
      zip(prev, next);
      prev = next;
    }
    for (let i = 1; i <= m; i++) {
      const t = (1 - Math.cos((Math.PI * i) / m)) / 2;
      const r = band.ri + (band.ro - band.ri) * t;
      const cur = row(band, t, r);
      gridRuns(prev, cur);
      // window walls: right edge of run k-1 / left edge of run k bound window k
      for (let k = 0; k < band.n; k++) {
        const runL = (k + band.n - 1) % band.n; // its last point is window k's left edge
        const pl = prev[runL][prev[runL].length - 1].i;
        const cl = cur[runL][cur[runL].length - 1].i;
        const pr = prev[k][0].i;
        const cr = cur[k][0].i;
        walls.push([pl, cl], [cr, pr]); // left edge walks outwards, right edge inwards
      }
      prev = cur;
    }
  });
  // last band → rim, with a few rows to follow the dish
  for (let i = 1; i <= 3; i++) {
    const r = last.ro + ((rf - last.ro) * i) / 3;
    const cur = row(last, 1, r);
    gridRuns(prev, cur);
    prev = cur;
  }

  // assemble: front, back (offset + reversed), walls (own vertices, smooth normals)
  const nFront = pos.length / 3;
  const P = [...pos];
  const N = [...nor];
  for (let v = 0; v < nFront; v++) {
    P.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2] - depth);
    N.push(-nor[v * 3], -nor[v * 3 + 1], -nor[v * 3 + 2]);
  }
  const idx = [...front];
  for (let t = 0; t < front.length; t += 3) idx.push(front[t] + nFront, front[t + 2] + nFront, front[t + 1] + nFront);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setIndex(idx);

  // walls: quad from each front edge segment to the same segment on the back
  const wp = [];
  for (const [a, b] of walls) {
    const fa = [pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2]];
    const fb = [pos[b * 3], pos[b * 3 + 1], pos[b * 3 + 2]];
    const ba = [fa[0], fa[1], fa[2] - depth];
    const bb = [fb[0], fb[1], fb[2] - depth];
    wp.push(...fa, ...fb, ...ba, ...fb, ...bb, ...ba);
  }
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3));
  const merged = mergeVertices(wg, 1e-6);
  merged.computeVertexNormals();
  return mergeGeometries([g.toNonIndexed(), merged.toNonIndexed()]);
}

// ---------------------------------------------------------------------------
// Tyre textures: colour (sidewall lettering) + bump (tread grooves, sipes, letters)

const TEX_W = 2048;
const TEX_H = 256;
let tyreTex = null;

function updateTyreTextures(mat, size) {
  if (!tyreTex) {
    const colour = document.createElement('canvas');
    const bump = document.createElement('canvas');
    colour.width = bump.width = TEX_W;
    colour.height = bump.height = TEX_H;
    const map = new THREE.CanvasTexture(colour);
    map.colorSpace = THREE.SRGBColorSpace;
    const bumpMap = new THREE.CanvasTexture(bump);
    for (const t of [map, bumpMap]) {
      t.wrapS = THREE.RepeatWrapping;
      t.repeat.set(3, 1); // pattern repeats three times around the tyre
      t.anisotropy = 4;
    }
    tyreTex = { colour, bump, map, bumpMap };
    mat.map = map;
    mat.bumpMap = bumpMap;
    mat.bumpScale = 1.2;
    mat.needsUpdate = true;
  }
  paintTyre(tyreTex.colour.getContext('2d'), tyreTex.bump.getContext('2d'), size);
  tyreTex.map.needsUpdate = true;
  tyreTex.bumpMap.needsUpdate = true;
}

/**
 * v (canvas y, flipped by WebGL so y=0 is v=1) follows the profile from the inner
 * bead (v=0) to the outer bead (v=1). We work out where each zone sits in v from the
 * same proportions used by the profile.
 */
function paintTyre(gc, gb, size) {
  const rr = (size * IN) / 2;
  const hs = R - rr;
  // approximate arc lengths of sidewall and tread
  const sideLen = hs * 1.08 + 0.02;
  const treadLen = 0.81 * W;
  const total = sideLen * 2 + treadLen;
  const yOf = (v) => (1 - v) * TEX_H; // canvas y for a profile v
  const vTread0 = sideLen / total;
  const vTread1 = 1 - vTread0;

  // base
  gc.fillStyle = '#1b1b1c';
  gc.fillRect(0, 0, TEX_W, TEX_H);
  gb.fillStyle = '#808080';
  gb.fillRect(0, 0, TEX_W, TEX_H);

  // tread: slightly lighter, worn-in rubber with grooves
  const y0 = yOf(vTread1);
  const y1 = yOf(vTread0);
  const th = y1 - y0;
  gc.fillStyle = '#202021';
  gc.fillRect(0, y0, TEX_W, th);
  // 4 circumferential grooves
  const grooves = [0.2, 0.4, 0.6, 0.8];
  for (const gpos of grooves) {
    const gy = y0 + th * gpos;
    gb.fillStyle = '#101010';
    gb.fillRect(0, gy - 2.5, TEX_W, 5);
    gc.fillStyle = '#0d0d0e';
    gc.fillRect(0, gy - 2.5, TEX_W, 5);
  }
  // slanted lateral sipes and shoulder blocks
  gb.strokeStyle = '#3a3a3a';
  gb.lineWidth = 3;
  const pitch = 22;
  for (let x = 0; x < TEX_W; x += pitch) {
    // shoulder blocks (outer ribs)
    for (const [a, b] of [[0, 0.2], [0.8, 1]]) {
      gb.beginPath();
      gb.moveTo(x, y0 + th * a);
      gb.lineTo(x + 6, y0 + th * b);
      gb.stroke();
    }
    // centre ribs: short sipes that do not cut through (keeps the rib stiff)
    gb.lineWidth = 1.5;
    for (const [a, b] of [[0.24, 0.33], [0.44, 0.53], [0.64, 0.73]]) {
      gb.beginPath();
      gb.moveTo(x + 11, y0 + th * a);
      gb.lineTo(x + 15, y0 + th * b);
      gb.stroke();
    }
    gb.lineWidth = 3;
  }

  // sidewall lettering (both sides); text runs around the tyre
  const label = `CHASSIS LAB   PERFORMANCE   ${tyreSize(size).replace(' R', ' ZR')} 97Y`;
  for (const outer of [true, false]) {
    // sidewall band in canvas space
    const a = outer ? yOf(1) : yOf(vTread0);
    const b = outer ? yOf(vTread1) : yOf(0);
    const mid = a + (b - a) * 0.5;
    // texels are ~5× longer radially than around the tyre: stretch text to compensate
    const ratio = total / TEX_H / ((2 * Math.PI * R) / 3 / TEX_W);
    const fontPx = Math.max(8, Math.min(15, (b - a) * 0.24));
    for (const g of [gc, gb]) {
      g.save();
      g.font = `700 ${fontPx}px system-ui, sans-serif`;
      g.textBaseline = 'middle';
      g.textAlign = 'center';
      g.fillStyle = g === gc ? '#3a3a3c' : '#c8c8c8';
      const sx = Math.min(ratio, (TEX_W * 0.9) / g.measureText(label).width);
      // read from outside, letter tops towards the tread: the outer side needs a
      // 180° turn (u runs counter-clockwise there, v runs towards the hub)
      g.translate(TEX_W / 2, mid);
      if (outer) g.scale(-sx, -1);
      else g.scale(sx, 1);
      g.fillText(label, 0, 0);
      g.restore();
      // thin rim-protector ring near the bead
      g.fillStyle = g === gc ? '#161617' : '#9a9a9a';
      const ringY = outer ? a + (b - a) * 0.14 : a + (b - a) * 0.86;
      g.fillRect(0, ringY - 1.5, TEX_W, 3);
    }
  }
}
