import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DIM } from './dimensions.js';
import { createSurface } from './surface.js';
import { trimTexture } from '../config/textures.js';
import { lerp } from '../core/math.js';

/**
 * EXTERIOR DETAIL — owner: body/integration thread.
 *
 * The parts that make the procedural body read as a finished car at close range:
 *
 *   front   gloss-black grille surround with a diamond mesh insert, corner intakes
 *           with mesh, carbon splitter that follows the bumper plan shape, emblem
 *   hood    twin heat-extractor vents (move with the hood)
 *   sides   carbon sill blades, flush door handles, chrome beltline and roof-rail
 *           trim, fuel filler door
 *   glass   black ceramic frit bands (built by body.js), wipers, shark-fin antenna
 *   rear    carbon diffuser with strakes, quad exhaust tips, gloss-black lower
 *           valance, number plate, wordmark, carbon ducktail lip on the trunk
 *
 * Decals are projected onto the painted surface (car/surface.js), so they follow
 * any change to the body loft. Everything is batched into ONE mesh per material
 * per moving part: the whole kit costs ~16 draw calls.
 */
export function addBodyDetail(ctx, shell, body) {
  const { anchors, materials: M } = ctx;
  const detail = ctx.quality?.settings?.detail ?? 1;
  const res = (n) => Math.max(3, Math.round(n * detail));
  anchors.root.updateMatrixWorld(true);
  paintDetailTextures(M);

  const surf = createSurface(anchors, M);
  const batch = new Batch();
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  // a hair off the centre line: a ray exactly at z = 0 grazes the seam where the
  // loft's two halves meet at the nose / tail and can slip through
  const fromFront = (y, z) => [V(4, y, z + 7e-4), V(-1, 0, 0)];
  const fromRear = (y, z) => [V(-4, y, z + 7e-4), V(1, 0, 0)];
  const fromSide = (x, y, side) => [V(x, y, side * 3), V(0, 0, -side)];
  const fromTop = (x, z) => [V(x, 3, z), V(0, -1, 0)];
  /** Horizontal ray towards a vertical axis at x = cx (wraps round the nose/tail corners). */
  const around = (cx, theta, y, side, rear = false) => {
    const dir = V(rear ? -Math.cos(theta) : Math.cos(theta), 0, side * Math.sin(theta));
    return [V(cx, y, 0).addScaledVector(dir, 3), dir.negate()];
  };
  const decal = (parent, shape, ns, nt, offset, material, uv) => {
    const m = surf.patch(shape, ns, nt, offset, material, 'detail');
    if (!m) return null;
    if (uv) remapUV(m.geometry, uv);
    batch.add(parent, material, m.geometry);
    return m.geometry;
  };
  const meshUV = (p) => [p.z * 9, p.y * 9]; // ~11 cm per texture tile
  const L = DIM.halfLength;

  // ---------------- front ----------------
  // centre grille: trapezoid, wider at the bottom
  const grille = (inset) => (s, t) => {
    const y = lerp(0.322 + inset, 0.46 - inset, t);
    const hw = lerp(0.4, 0.33, t) - inset * 1.4;
    return fromFront(y, lerp(-hw, hw, s));
  };
  decal(shell, grille(0), res(30), res(8), 0.0025, M.blackGloss);
  decal(shell, grille(0.012), res(30), res(8), 0.0045, M.grilleMesh, meshUV);
  // corner intakes under the headlamps
  for (const side of [1, -1]) {
    const intake = (inset) => (s, t) => {
      const th = THREE.MathUtils.degToRad(lerp(34 + inset * 200, 60 - inset * 160, s));
      const y = lerp(0.3 + inset + 0.03 * s, 0.43 - inset - 0.04 * s * s, t);
      return around(1.55, th, y, side);
    };
    decal(shell, intake(0), res(14), res(6), 0.0025, M.blackGloss);
    decal(shell, intake(0.01), res(14), res(6), 0.0045, M.grilleMesh, meshUV);
  }
  // emblem above the grille
  decal(shell, (s, t) => fromFront(lerp(0.475, 0.545, t), lerp(-0.035, 0.035, s)), 8, 8, 0.004, M.badge, (p, s, t) => [s * 0.25, t]);

  // splitter: a carbon blade that follows the bumper's plan outline
  {
    const n = res(40);
    const outer = [];
    const inner = [];
    for (let i = 0; i <= n; i++) {
      const z = lerp(-0.84, 0.84, i / n);
      const hit = surf.cast(...fromFront(0.285, z));
      const x = hit ? hit.point.x : 1.9;
      outer.push(new THREE.Vector2(x + 0.04 - 0.02 * (Math.abs(z) / 0.84) ** 4, z));
      inner.push(new THREE.Vector2(x - 0.16, z));
    }
    const shape = new THREE.Shape([...outer, ...inner.reverse()]);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.014, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 1, curveSegments: 4 });
    geo.rotateX(Math.PI / 2); // shape (x, z) -> car (x, *, z), extruded downwards
    geo.translate(0, 0.262, 0);
    remapUV(geo, (p) => [p.x * 4, p.z * 4]);
    batch.add(shell, M.carbon, geo);
  }

  // ---------------- hood vents ----------------
  for (const side of [1, -1]) {
    const vent = (inset) => (s, t) => {
      const x = lerp(1.5 + inset, 1.78 - inset, s);
      const z = side * lerp(0.26 + inset + 0.05 * s, 0.44 - inset + 0.02 * s, t);
      return fromTop(x, z);
    };
    decal(anchors.hood, vent(0), res(10), 6, 0.0025, M.blackGloss);
    decal(anchors.hood, vent(0.01), res(10), 6, 0.0045, M.grilleMesh, (p) => [p.x * 9, p.z * 9]);
  }

  // ---------------- sides ----------------
  // carbon sill blades between the arches
  {
    const x0 = DIM.axleFrontX - DIM.archRadius - 0.03;
    const x1 = DIM.axleRearX + DIM.archRadius + 0.03;
    for (const side of [1, -1]) {
      const rows = [];
      const n = res(36);
      for (let i = 0; i <= n; i++) {
        const x = lerp(x1, x0, i / n);
        const hit = surf.cast(...fromSide(x, 0.262, side));
        const z = hit ? Math.abs(hit.point.z) : body.halfWidth(x);
        const taper = Math.min(1, Math.min(i, n - i) / (n * 0.06)); // ends blend into the arches
        // profile (out, up) around the sill: a thin blade that kicks out at the bottom
        const prof = [[-0.01, 0.06], [0.004, 0.05], [0.012 + 0.016 * taper, 0.012], [0.014 + 0.018 * taper, 0.0], [-0.04, -0.004]];
        rows.push(prof.map(([o, u]) => new THREE.Vector3(x, 0.232 + u, side * (z + o))));
      }
      const geo = skin(rows, side < 0);
      remapUV(geo, (p) => [p.x * 4, p.y * 4]);
      batch.add(shell, M.carbon, geo);
    }
  }

  // flush door handles: a dark recess with a chrome pull bar, on each door
  for (const [door, side] of [[anchors.doorR, 1], [anchors.doorL, -1]]) {
    const targets = [];
    door.traverse((o) => o.isMesh && o.material === M.paint && targets.push(o));
    const ds = createSurface(anchors, M, targets);
    const handle = (inset, h) => (s, t) => fromSide(lerp(0.22 + inset, 0.44 - inset, s), lerp(0.78 + inset * 0.5, 0.78 + h - inset * 0.5, t), side);
    const g1 = ds.patch(handle(0, 0.03), 10, 3, 0.0015, M.panelGap, 'handle');
    const g2 = ds.patch(handle(0.012, 0.03), 10, 3, 0.0045, M.chrome, 'handle');
    if (g1) batch.add(door, M.panelGap, g1.geometry);
    if (g2) batch.add(door, M.chrome, g2.geometry);
  }

  // chrome beltline strip along the top of each door, and along the roof rail
  for (const [door, side] of [[anchors.doorR, 1], [anchors.doorL, -1]]) {
    const rows = [];
    const n = res(40);
    const p = new THREE.Vector3();
    for (let i = 0; i <= n; i++) {
      const x = lerp(DIM.doorX[0] + 0.02, DIM.doorX[1] - 0.02, i / n);
      body.lowerSection(x, side > 0 ? body.U_BELT : 0.5 - body.U_BELT, p);
      const z = Math.abs(p.z);
      rows.push([[-0.004, 0.006], [0.004, 0.004], [0.005, -0.004], [-0.006, -0.005]].map(([o, u]) => new THREE.Vector3(x, p.y + u - 0.006, side * (z + o))));
    }
    batch.add(door, M.chrome, skin(rows, side < 0));
  }
  {
    const [g0, g1] = body.ghSpan;
    for (const side of [1, -1]) {
      const rows = [];
      const n = res(60);
      const p = new THREE.Vector3();
      const q = new THREE.Vector3();
      for (let i = 0; i <= n; i++) {
        const x = lerp(g0 + 0.12, g1 - 0.08, i / n);
        const u = side > 0 ? 0.2 : 0.8;
        body.greenhouseSection(x, u, p);
        body.greenhouseSection(x, side > 0 ? u - 0.012 : u + 0.012, q); // direction down the glass
        const down = q.sub(p).normalize();
        const out = new THREE.Vector3(0, 0, side).addScaledVector(down, -down.z * side).normalize();
        rows.push([[0, 0], [0.004, 0.003], [0.004, 0.011], [0, 0.014]].map(([o, d]) => p.clone().addScaledVector(out, o + 0.001).addScaledVector(down, d - 0.002)));
      }
      batch.add(shell, M.chrome, skin(rows, side < 0));
    }
  }

  // fuel filler door (right rear quarter): a panel-gap ring with a flush cap
  decal(shell, (s, t) => {
    const a = s * Math.PI * 2;
    const r = lerp(0.043, 0.047, t);
    return fromSide(-1.88 + r * Math.cos(a), 0.7 + r * Math.sin(a), 1);
  }, res(28), 1, 0.0012, M.panelGap);

  // ---------------- glass furniture ----------------
  // wipers parked at the base of the windscreen
  {
    const p = new THREE.Vector3();
    const q = new THREE.Vector3();
    const xw = body.ghSpan[1] - 0.075;
    for (const [u0, u1] of [[0.29, 0.47], [0.53, 0.7]]) {
      body.greenhouseSection(xw, u0, p);
      body.greenhouseSection(xw + 0.03, u1, q);
      p.y += 0.012;
      q.y += 0.012;
      batch.add(shell, M.blackPlastic, bar(p, q, 0.012, 0.012));
      // arm: from the pivot on the cowl to the blade's middle
      const mid = p.clone().lerp(q, 0.45).add(V(0.008, 0.006, 0));
      const pivot = p.clone().add(V(0.05, -0.012, -0.02 * Math.sign(q.z - p.z)));
      batch.add(shell, M.blackGloss, bar(pivot, mid, 0.01, 0.008));
    }
  }
  // shark-fin antenna on the roof, just ahead of the rear window
  {
    const xa = -0.82;
    const p = new THREE.Vector3();
    body.greenhouseSection(xa, 0.5, p);
    const fin = new THREE.Shape();
    fin.moveTo(0.09, 0);
    fin.quadraticCurveTo(0.0, 0.0, -0.075, 0.0);
    fin.quadraticCurveTo(-0.07, 0.05, -0.04, 0.062);
    fin.quadraticCurveTo(0.02, 0.06, 0.09, 0);
    const geo = new THREE.ExtrudeGeometry(fin, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.006, bevelSegments: 3, curveSegments: 8 });
    geo.translate(0, -0.004, -0.015);
    geo.rotateZ(-0.06);
    geo.translate(xa, p.y, 0);
    batch.add(shell, M.blackGloss, geo);
  }

  // ---------------- rear ----------------
  // gloss-black lower valance across the rear bumper (radial rays wrap the corners)
  for (const side of [1, -1]) {
    decal(shell, (s, t) => {
      const th = THREE.MathUtils.degToRad(lerp(0.2, 62, s));
      return around(-1.75, th, lerp(0.392 + 0.008 * s * s, 0.45 - 0.03 * s ** 3, t), side, true);
    }, res(24), res(5), 0.002, M.blackGloss);
  }
  // number plate (EU size 520 × 110 mm) in a gloss-black surround
  decal(shell, (s, t) => fromRear(lerp(0.495, 0.635, t), lerp(-0.29, 0.29, s)), res(16), 4, 0.002, M.blackGloss);
  decal(shell, (s, t) => fromRear(lerp(0.51, 0.62, t), lerp(-0.26, 0.26, s)), res(16), 4, 0.0045, M.plate, (p, s, t) => [s, t]);
  // wordmark between the tail lamp and the plate
  decal(shell, (s, t) => fromRear(lerp(0.655, 0.69, t), lerp(-0.17, 0.17, s)), res(16), 3, 0.004, M.badge, (p, s, t) => [0.25 + s * 0.75, t]);

  // diffuser: carbon ramp rising to the tail, vertical strakes, and a black back
  // panel that closes the gap under the bumper (the silencer hides behind it)
  {
    const hw = 0.52;
    const [xa, ya, xb, yb] = [-1.7, 0.2, -2.19, 0.262];
    const quad = (pts) => {
      const g = new THREE.BufferGeometry();
      const [a, b, c, d] = pts;
      const arr = [a, b, c, a, c, d, a, c, b, a, d, c].flatMap((v) => [v.x, v.y, v.z]); // both faces
      g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
      g.computeVertexNormals();
      return g;
    };
    const ramp = quad([V(xa, ya, -hw), V(xb, yb, -hw + 0.03), V(xb, yb, hw - 0.03), V(xa, ya, hw)]);
    remapUV(ramp, (p) => [p.x * 4, p.z * 4]);
    batch.add(shell, M.carbon, ramp);
    const backPanel = quad([V(xb + 0.01, yb, -hw), V(xb + 0.01, 0.4, -hw), V(xb + 0.01, 0.4, hw), V(xb + 0.01, yb, hw)]);
    batch.add(shell, M.blackPlastic, backPanel);
    const ang = Math.atan2(yb - ya, xa - xb);
    const len = Math.hypot(xa - xb, yb - ya);
    for (const z of [-0.24, -0.08, 0.08, 0.24]) {
      const strake = new THREE.BoxGeometry(len * 0.92, 0.07, 0.007);
      strake.rotateZ(-ang);
      strake.translate((xa + xb) / 2 - 0.02, (ya + yb) / 2 + 0.035, z);
      remapUV(strake, (p) => [p.x * 4, p.y * 4]);
      batch.add(shell, M.carbon, strake);
    }
  }
  // quad exhaust tips: outer polished sleeve, inner dark pipe
  {
    const n = res(28);
    const sleeve = new THREE.CylinderGeometry(0.043, 0.04, 0.12, n, 1, true);
    const lip = new THREE.TorusGeometry(0.042, 0.004, 6, n);
    const inner = new THREE.CylinderGeometry(0.033, 0.033, 0.1, n, 1, true);
    const back = new THREE.CircleGeometry(0.034, n);
    for (const zc of [0.38, -0.38]) {
      for (const dz of [-0.048, 0.048]) {
        const z = zc + dz;
        const place = (g, rx, rz, x) => {
          const c = g.clone();
          if (rz) c.rotateZ(rz);
          if (rx) c.rotateY(rx);
          c.translate(x, 0.31, z);
          return c;
        };
        batch.add(shell, M.exhaustTip, place(sleeve, 0, Math.PI / 2, -L + 0.07));
        batch.add(shell, M.exhaustTip, place(lip, Math.PI / 2, 0, -L + 0.012));
        batch.add(shell, M.blackPlastic, place(inner, 0, Math.PI / 2, -L + 0.075));
        batch.add(shell, M.blackPlastic, place(back, -Math.PI / 2, 0, -L + 0.1));
      }
    }
  }

  // carbon ducktail lip on the trunk lid's trailing edge (moves with the lid)
  {
    const rows = [];
    const n = res(36);
    const xe = DIM.trunkX[0] + 0.02;
    for (let i = 0; i <= n; i++) {
      const z = lerp(-0.5, 0.5, i / n);
      const hit = surf.cast(...fromTop(xe, z));
      if (!hit) continue;
      const y = hit.point.y;
      const e = (Math.abs(z) / 0.5) ** 6; // taper off at the ends
      const h = 0.03 * (1 - e);
      rows.push([[0.05, -0.002], [0.0, h * 0.6], [-0.04, h], [-0.045, h - 0.006], [-0.03, -0.004]].map(([dx, dy]) => new THREE.Vector3(xe + dx, y + dy, z)));
    }
    // rows run along z; skin wants rows along the sweep, which they are
    const geo = skin(rows, true);
    remapUV(geo, (p) => [p.z * 4, p.x * 4]);
    batch.add(anchors.trunk, M.carbon, geo);
  }

  batch.flush();
}

// ---------------------------------------------------------------------------

/** Collects geometry per (parent, material) and bakes each into one mesh. */
class Batch {
  constructor() {
    this.groups = new Map();
  }

  add(parent, material, geo) {
    const key = `${parent.uuid}:${material.uuid}`;
    let g = this.groups.get(key);
    if (!g) this.groups.set(key, (g = { parent, material, geos: [] }));
    let clean = geo.index ? geo.toNonIndexed() : geo;
    if (!clean.attributes.normal) clean.computeVertexNormals();
    if (!clean.attributes.uv) clean.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(clean.attributes.position.count * 2), 2));
    for (const name of Object.keys(clean.attributes)) if (!['position', 'normal', 'uv'].includes(name)) clean.deleteAttribute(name);
    clean.morphAttributes = {};
    g.geos.push(clean);
  }

  flush() {
    for (const { parent, material, geos } of this.groups.values()) {
      const geo = mergeGeometries(geos, false);
      if (!geo) continue;
      // geometry was built in car space; parents other than the static shell are pivots
      if (parent.name !== 'shell') geo.translate(...parent.position.clone().negate().toArray());
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, material);
      mesh.name = `detail-${material.name}`;
      parent.add(mesh);
    }
    this.groups.clear();
  }
}

/** Rewrites a geometry's UVs from its positions: fn(position, s, t) -> [u, v]. */
function remapUV(geo, fn) {
  const pos = geo.attributes.position;
  const old = geo.attributes.uv;
  const uv = new Float32Array(pos.count * 2);
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const [u, v] = fn(p, old ? old.getX(i) : 0, old ? old.getY(i) : 0);
    uv[i * 2] = u;
    uv[i * 2 + 1] = v;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** Skins rows of points (each row = one cross-section, same count) into a closed-ish strip surface. */
function skin(rows, flip = false) {
  const nr = rows.length;
  const nc = rows[0].length;
  const pos = [];
  for (const row of rows) for (const p of row) pos.push(p.x, p.y, p.z);
  const idx = [];
  for (let i = 0; i < nr - 1; i++) {
    for (let j = 0; j < nc - 1; j++) {
      const a = i * nc + j;
      const b = a + 1;
      const c = a + nc;
      const d = c + 1;
      if (flip) idx.push(a, b, c, b, d, c);
      else idx.push(a, c, b, b, c, d);
    }
  }
  // end caps (fan) so the strips read as solid parts
  const cap = (i, rev) => {
    const base = i * nc;
    for (let j = 1; j < nc - 1; j++) {
      const t = [base, base + j, base + j + 1];
      if (rev !== flip) t.reverse();
      idx.push(...t);
    }
  };
  cap(0, false);
  cap(nr - 1, true);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  const flat = geo.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}

/** A thin box from a to b (cross-section w × h, h roughly along +y). */
function bar(a, b, w, h) {
  const len = a.distanceTo(b);
  const g = new THREE.BoxGeometry(len, h, w);
  const dir = b.clone().sub(a).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
  g.applyQuaternion(q);
  const mid = a.clone().add(b).multiplyScalar(0.5);
  g.translate(mid.x, mid.y, mid.z);
  return g;
}

// ---------------------------------------------------------------------------
// Canvas textures (painted once; the materials are shared library instances)
// ---------------------------------------------------------------------------

let painted = false;
function paintDetailTextures(M) {
  if (painted || typeof document === 'undefined') return;
  painted = true;

  // diamond mesh insert: dark cells with bright, raised webs (map + bump)
  const mesh = canvas(256, 256, (g, w, h) => {
    g.fillStyle = '#020203';
    g.fillRect(0, 0, w, h);
    const n = 6;
    const cw = w / n;
    const ch = h / n;
    g.strokeStyle = '#ffffff';
    g.lineWidth = 9;
    g.lineJoin = 'round';
    for (let i = -1; i <= n; i++) {
      for (let j = -1; j <= n; j++) {
        const cx = (i + 0.5) * cw + (j % 2 ? cw / 2 : 0);
        const cy = (j + 0.5) * ch;
        g.beginPath();
        g.moveTo(cx, cy - ch * 0.62);
        g.lineTo(cx + cw * 0.5, cy);
        g.lineTo(cx, cy + ch * 0.62);
        g.lineTo(cx - cw * 0.5, cy);
        g.closePath();
        g.stroke();
      }
    }
  });
  const meshCol = texture(mesh, true);
  const meshBump = texture(mesh, false);
  M.grilleMesh.map = meshCol;
  M.grilleMesh.color.set('#2a2d31');
  M.grilleMesh.bumpMap = meshBump;
  M.grilleMesh.bumpScale = 3;

  // exterior carbon: same weave as the interior trim, on its own texture object
  const carbonSrc = trimTexture('carbon');
  if (carbonSrc) {
    const c = carbonSrc.clone();
    c.repeat.set(1, 1);
    c.needsUpdate = true;
    M.carbon.map = c;
  }

  // badge atlas: [emblem | wordmark] as an alpha mask on polished metal
  const badge = canvas(1024, 256, (g) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, 1024, 256);
    g.fillStyle = '#fff';
    g.strokeStyle = '#fff';
    // emblem: ring around two forward chevrons (an original mark)
    g.lineWidth = 18;
    g.beginPath();
    g.arc(128, 128, 104, 0, Math.PI * 2);
    g.stroke();
    g.lineWidth = 22;
    g.lineJoin = 'miter';
    for (const dx of [-28, 22]) {
      g.beginPath();
      g.moveTo(88 + dx, 70);
      g.lineTo(140 + dx, 128);
      g.lineTo(88 + dx, 186);
      g.stroke();
    }
    g.font = '700 118px "Inter", "Helvetica Neue", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if ('letterSpacing' in g) g.letterSpacing = '18px';
    g.fillText('CHASSIS LAB', 640, 134, 740);
  });
  const badgeTex = texture(badge, false);
  M.badge.alphaMap = badgeTex;

  // number plate
  const plate = canvas(1024, 220, (g) => {
    g.fillStyle = '#f4f4f0';
    g.fillRect(0, 0, 1024, 220);
    g.strokeStyle = '#111';
    g.lineWidth = 10;
    g.strokeRect(10, 10, 1004, 200);
    g.fillStyle = '#1d3f8f';
    g.fillRect(15, 15, 92, 190);
    g.fillStyle = '#fff';
    g.font = '700 56px Arial, sans-serif';
    g.textAlign = 'center';
    g.fillText('CL', 61, 175);
    g.fillStyle = '#111';
    g.font = '700 150px "DIN Alternate", "Arial Narrow", Arial, sans-serif';
    g.textBaseline = 'middle';
    g.fillText('LAB 2026', 560, 118, 860);
  });
  M.plate.map = texture(plate, true);
  for (const m of [M.grilleMesh, M.carbon, M.badge, M.plate]) m.needsUpdate = true;
}

function canvas(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  paint(c.getContext('2d'), w, h);
  return c;
}

function texture(c, color) {
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
