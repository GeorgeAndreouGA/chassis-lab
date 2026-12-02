import * as THREE from 'three';
import { DIM } from './dimensions.js';
import { loft } from './loft.js';
import { addBodyDetail } from './bodyDetail.js';
import { monotone, sgnpow, samples, smoothstep } from '../core/math.js';

/**
 * CAR BODY — owner: body/integration thread.
 *
 * A 2+2 GT coupe built procedurally from lofted cross-sections. The lower body,
 * doors, hood and trunk lid all come from ONE loft grid, split into buckets, so
 * closed panels line up perfectly and opening them reveals the cabin and engine bay.
 * The greenhouse (glass + roof + pillars) is a second loft sitting on the beltline.
 *
 * Exports the profile functions so other modules can snap parts to the surface
 * (e.g. lamps use `lowerSection`).
 */

// ---------- profile curves (side view and plan view) ----------
const L = DIM.halfLength;
const topCurve = monotone([
  [-2.25, 0.66], [-2.2, 0.82], [-2.08, 0.9], [-1.85, 0.94], [-1.5, 0.95],
  [-0.6, 0.93], [0.4, 0.915], [0.98, 0.885], [1.45, 0.83], [1.9, 0.74], [2.15, 0.66], [2.25, 0.56],
]);
const baseBottom = monotone([
  [-2.25, 0.4], [-2.15, 0.27], [-1.95, 0.215], [1.95, 0.215], [2.12, 0.25], [2.25, 0.33],
]);
const roofCurve = monotone([
  [-1.66, 0.8], [-1.4, 0.98], [-1.0, 1.17], [-0.6, 1.29], [-0.2, 1.33],
  [0.15, 1.32], [0.45, 1.25], [0.75, 1.07], [1.08, 0.78],
]);

const U_BELT = 0.085; // section parameter where the greenhouse meets the body
const AXLES = [DIM.axleFrontX, DIM.axleRearX];
const G = 0.0035; // panel gap half-width along x (m)
const GU = 0.0022; // panel gap half-width around the section (u)

export function halfWidth(x) {
  const t = Math.min(1, Math.abs(x) / L);
  const m = x > 0 ? 3.6 : 4.2; // nose rounder than the tail, both with a defined corner
  const env = Math.pow(Math.max(0, 1 - Math.pow(t, m)), 1 / m);
  let w = 0.875;
  w += 0.034 * Math.exp(-(((x - AXLES[0]) / 0.5) ** 2)); // front fender flare
  w += 0.05 * Math.exp(-(((x - AXLES[1]) / 0.56) ** 2)); // rear haunch, wider than the front
  w -= 0.012 * Math.exp(-(((x + 0.05) / 0.55) ** 2)); // "coke bottle" waist at the doors
  // the envelope multiplies everything, so the ends close to exactly zero width
  return w * env * (1 - 0.025 * Math.max(0, x) / L);
}

const bump = (v, c, s) => Math.exp(-(((v - c) / s) ** 2));
const window1 = (x, a, b, soft) => smoothstep(a - soft, a + soft, x) * (1 - smoothstep(b - soft, b + soft, x));

/**
 * Surface sculpting on top of the base super-ellipse section, as offsets in the
 * normalised section frame (h: 0 bottom .. 1 top, zn: 0 centre .. 1 side).
 *  - shoulder crease: a sharp feature line running nose to tail
 *  - door scallop: the flank below the crease is pulled in on the doors
 *  - fender peaks: the front wings stand proud of the hood, the rear haunches
 *    rise over the rear wheels
 *  - hood power bulge along the centre line
 */
function sculptZ(x, h) {
  const crease = 0.022 * Math.exp(-Math.abs(h - 0.6) / 0.05) * window1(x, -2.05, 2.0, 0.15);
  const scallop = -0.032 * bump(h, 0.36, 0.11) * window1(x, -0.95, 0.95, 0.35);
  return crease + scallop;
}
function sculptY(x, zn) {
  const fender = 0.028 * bump(zn, 0.8, 0.14) * window1(x, 1.0, 2.0, 0.22);
  const haunch = 0.02 * bump(zn, 0.84, 0.13) * window1(x, -1.9, -0.95, 0.25);
  const bulge = 0.012 * bump(zn, 0, 0.26) * window1(x, 1.08, 1.95, 0.12);
  return fender + haunch + bulge;
}

export function bottomAt(x) {
  let b = baseBottom(x);
  for (const xa of AXLES) {
    const dx = x - xa;
    if (Math.abs(dx) < DIM.archRadius) b = Math.max(b, DIM.wheelRadius + Math.sqrt(DIM.archRadius ** 2 - dx * dx));
  }
  return b;
}

export const topAt = topCurve;

/** Lower body cross-section. u: 0 = right side (+z), .25 = top, .5 = left, .75 = bottom. */
export function lowerSection(x, u, out = new THREE.Vector3()) {
  const th = u * Math.PI * 2;
  const s = Math.sin(th);
  const c = Math.cos(th);
  const t = topCurve(x);
  const b = bottomAt(x);
  const cy = (t + b) / 2;
  // round the top edge of the nose and tail over in elevation, so the ends close
  // smoothly instead of pinching into a tall vertical knife edge
  const d = (L - Math.abs(x)) / 0.1;
  const endK = d >= 1 ? 1 : Math.sqrt(Math.max(0, 1 - (1 - d) ** 2));
  const hy = (t - b) / 2;
  const w = halfWidth(x);
  const yn = s >= 0 ? Math.pow(s, 2 / 3.2) * (0.45 + 0.55 * endK) : -Math.pow(-s, 2 / 6);
  const zn = sgnpow(c, s >= 0 ? 2 / 3.4 : 2 / 7) * (1 - 0.06 * Math.max(0, s) ** 2);
  const h = 0.5 + yn / 2;
  let y = cy + hy * yn;
  let z = w * zn * (1 + sculptZ(x, h) / 0.88);
  if (s > 0) y += sculptY(x, Math.abs(zn)) * Math.pow(s, 0.5);
  return out.set(x, y, z);
}

const _base = new THREE.Vector3();
/** Greenhouse cross-section (open loop, u: 0 = right beltline, .5 = roof centre, 1 = left). */
export function greenhouseSection(x, u, out = new THREE.Vector3()) {
  lowerSection(x, U_BELT, _base);
  const yb = _base.y - 0.004;
  const zb = _base.z * 0.992;
  const h = Math.max(0, roofCurve(x) - yb);
  const th = u * Math.PI;
  const s = Math.sin(th);
  const c = Math.cos(th);
  const k = Math.pow(s, 2 / 2.4);
  const hw = zb * (1 - 0.3 * Math.pow(s, 1.4));
  return out.set(x, yb + h * k, hw * sgnpow(c, 2 / 4.2));
}

// greenhouse opening along x (where it has height) – the body top is open there
function findGreenhouseSpan() {
  let x0 = null;
  let x1 = null;
  const p = new THREE.Vector3();
  for (let x = -2.0; x <= 1.3; x += 0.002) {
    greenhouseSection(x, 0.5, p);
    lowerSection(x, U_BELT, _base);
    if (p.y - _base.y > 0.006) {
      if (x0 === null) x0 = x;
      x1 = x;
    }
  }
  return [x0, x1];
}

// ---------- classification of loft quads into panels ----------
/** Maps u into the range's frame so ranges that wrap below 0 work. */
function inU(u, u0) {
  return u0 < 0 && u > 0.5 ? u - 1 : u;
}

function panel(x, u, x0, x1, u0, u1, key) {
  const uu = inU(u, u0);
  if (x < x0 - G || x > x1 + G || uu < u0 - GU || uu > u1 + GU) return null;
  if (x < x0 + G || x > x1 - G || uu < u0 + GU || uu > u1 - GU) return 'gap';
  return key;
}

export function createBody(ctx) {
  const { anchors, materials: M, parts, quality } = ctx;
  const detail = quality?.settings?.detail ?? 1;
  const [ghX0, ghX1] = findGreenhouseSpan();
  const [dx0, dx1] = DIM.doorX;
  const [hx0, hx1] = DIM.hoodX;
  const [tx0, tx1] = DIM.trunkX;
  const U_DOOR_LO = -0.105;
  const HOOD_U = [0.185, 0.315];

  const keyX = [];
  for (const v of [dx0, dx1, hx0, hx1, tx0, tx1]) keyX.push(v - G, v + G);
  for (const xa of AXLES) {
    const r = DIM.archRadius;
    keyX.push(xa - r - 0.002, xa - r + 0.002, xa + r - 0.002, xa + r + 0.002);
  }
  keyX.push(ghX0, ghX1);
  const keyU = [];
  for (const v of [U_DOOR_LO + 1, U_BELT, 0.5 - U_BELT, 0.5 - U_DOOR_LO, HOOD_U[0], HOOD_U[1]]) keyU.push(v - GU, v + GU);
  keyU.push(U_BELT, 0.5 - U_BELT, 0.68, 0.82);
  // the flanks hold the crease and the scallop: sample them much more densely
  // than the roof and floor, which are smooth
  const flankStep = 0.0042 / detail;
  for (let v = -0.075; v < U_BELT; v += flankStep) keyU.push((v + 1) % 1, 0.5 - v);

  const stations = samples(-L, L, Math.round(132 * detail), keyX);
  const around = samples(0, 1, Math.round(72 * detail), keyU).filter((u) => u < 1);

  const lower = loft({
    stations,
    around,
    section: lowerSection,
    insets: { gap: 0.004 },
    classify(x, u) {
      if (u > 0.68 && u < 0.82) return null; // open underside (floor pan + mechanicals live there)
      if (x > ghX0 && x < ghX1 && u > U_BELT && u < 0.5 - U_BELT) return null; // cabin opening
      return (
        panel(x, u, dx0, dx1, U_DOOR_LO, U_BELT, 'doorR') ||
        panel(x, u, dx0, dx1, 0.5 - U_BELT, 0.5 - U_DOOR_LO, 'doorL') ||
        panel(x, u, hx0, hx1, HOOD_U[0], HOOD_U[1], 'hood') ||
        panel(x, u, tx0, tx1, HOOD_U[0], HOOD_U[1], 'trunk') ||
        'body'
      );
    },
  });

  const FRIT_X = 0.055;
  const FRIT_U = 0.022;
  const ghStations = samples(ghX0, ghX1, Math.round(84 * detail), [dx0, dx1, -0.98, 0.2, ghX1 - FRIT_X, 0.2 + FRIT_X, ghX0 + FRIT_X, -0.98 - FRIT_X]);
  const ghAround = samples(0, 1, Math.round(52 * detail), [0.2, 0.25, 0.75, 0.8, 0.25 + 0.022, 0.75 - 0.022]);
  const upper = loft({
    stations: ghStations,
    around: ghAround,
    section: greenhouseSection,
    closed: false,
    classify(x, u) {
      const right = u < 0.2;
      const left = u > 0.8;
      if (!right && !left) {
        if (u <= 0.25 || u >= 0.75) return 'roof'; // roof rails, running down as A-pillars
        if (x > -0.98 && x < 0.2) return 'roof';
        // black ceramic frit band round the bonded screens (hides the adhesive)
        const edge = u < 0.25 + FRIT_U || u > 0.75 - FRIT_U || x > ghX1 - FRIT_X || x < 0.2 + FRIT_X && x > 0 ||
          x < ghX0 + FRIT_X || (x > -0.98 - FRIT_X && x < 0);
        return edge ? 'frit' : 'glass';
      }
      if (x > dx0 && x < dx1) return right ? 'doorR_glass' : 'doorL_glass';
      if (x < -0.98) return 'roof'; // C-pillar (fastback)
      return 'glass';
    },
  });

  const mesh = (geo, mat, name) => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    return m;
  };
  const painted = (geo, name, parent, inner = M.paintInner) => {
    const g = new THREE.Group();
    g.name = name;
    g.add(mesh(geo, M.paint, name), mesh(geo, inner, `${name}-inner`));
    parent.add(g);
    return g;
  };

  // static shell
  const shell = new THREE.Group();
  shell.name = 'shell';
  painted(lower.get('body'), 'body', shell);
  shell.add(mesh(lower.get('gap'), M.panelGap, 'panel-gaps'));
  const gh = new THREE.Group();
  gh.name = 'greenhouse';
  painted(upper.get('roof'), 'roof', gh, M.headliner);
  gh.add(mesh(upper.get('glass'), M.glass, 'glass'));
  if (upper.get('frit')) gh.add(mesh(upper.get('frit'), M.blackGloss, 'glass-frit'));
  shell.add(gh);
  anchors.body.add(shell);

  // opening panels: geometry is built in car space, re-centred on each pivot
  const attach = (pivot, geos) => {
    const off = pivot.position.clone().negate();
    for (const [geo, kind] of geos) {
      geo.translate(off.x, off.y, off.z);
      if (kind === 'glass') pivot.add(mesh(geo, M.glass, 'window'));
      else painted(geo, pivot.name, pivot);
    }
  };
  const hingeZ = halfWidth(dx1) * 0.97;
  anchors.doorR.position.set(dx1, 0.6, hingeZ);
  anchors.doorL.position.set(dx1, 0.6, -hingeZ);
  anchors.hood.position.set(hx0, topCurve(hx0), 0);
  anchors.trunk.position.set(tx1, topCurve(tx1), 0);
  attach(anchors.doorR, [[lower.get('doorR'), 'paint'], [upper.get('doorR_glass'), 'glass']]);
  attach(anchors.doorL, [[lower.get('doorL'), 'paint'], [upper.get('doorL_glass'), 'glass']]);
  attach(anchors.hood, [[lower.get('hood'), 'paint']]);
  attach(anchors.trunk, [[lower.get('trunk'), 'paint']]);

  addDetails(ctx, shell);
  addBodyDetail(ctx, shell, { lowerSection, greenhouseSection, halfWidth, U_BELT, ghSpan: [ghX0, ghX1] });

  // inspectable parts and exploded-view offsets
  parts.register(shell, { id: 'body-shell', explode: [0, 1.9, 0] });
  parts.register(anchors.doorR, { id: 'door', explode: [0, 1.6, 1.3], delay: 0.1 });
  parts.register(anchors.doorL, { id: 'door', explode: [0, 1.6, -1.3], delay: 0.1 });
  parts.register(anchors.hood, { id: 'hood', explode: [0.7, 2.1, 0], delay: 0.15 });
  parts.register(anchors.trunk, { id: 'trunk-lid', explode: [-0.7, 2.1, 0], delay: 0.15 });

  return {};
}

/** Mirrors, bulkheads and arch liners (the finer exterior kit lives in bodyDetail.js). */
function addDetails(ctx, shell) {
  const { anchors, materials: M } = ctx;
  const p = new THREE.Vector3();

  // wing mirrors ride on the doors: a teardrop cap with a flat glass face, a
  // gloss-black lower shell and a slim arm down to the door's sail panel
  const capGeo = new THREE.SphereGeometry(1, 32, 20);
  {
    const v = capGeo.attributes.position;
    for (let i = 0; i < v.count; i++) {
      let x = v.getX(i);
      const y = v.getY(i);
      if (x < 0) x *= 0.22; // flat rear face for the glass
      else x *= 1 + 0.25 * Math.max(0, -y); // drawn forward at the bottom
      v.setX(i, x);
    }
    capGeo.computeVertexNormals();
  }
  const mirrorGlassGeo = new THREE.CircleGeometry(1, 32);
  for (const [pivot, side] of [[anchors.doorR, 1], [anchors.doorL, -1]]) {
    const mirror = new THREE.Group();
    mirror.name = 'mirror';
    const cap = new THREE.Mesh(capGeo, M.paint);
    cap.scale.set(0.07, 0.052, 0.115);
    const lower = new THREE.Mesh(capGeo, M.blackGloss);
    lower.scale.set(0.066, 0.02, 0.108);
    lower.position.y = -0.034;
    const glass = new THREE.Mesh(mirrorGlassGeo, M.chrome);
    glass.rotation.set(0, -Math.PI / 2, 0);
    glass.scale.set(0.1, 0.042, 1);
    glass.position.x = -0.0165;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.016, 0.085), M.blackGloss);
    arm.position.set(0.02, -0.045, -side * 0.075);
    arm.rotation.set(side * 0.35, 0, 0);
    mirror.add(cap, lower, glass, arm);
    mirror.rotation.y = side * 0.06; // toe the caps in slightly
    lowerSection(0.8, side > 0 ? U_BELT : 0.5 - U_BELT, p);
    mirror.position.set(0.8, p.y + 0.09, side * (halfWidth(0.8) + 0.08)).sub(pivot.position);
    pivot.add(mirror);
  }

  // firewall (engine bay | cabin) and rear bulkhead (cabin | trunk), cut to the body section
  const bulkhead = (x, yMax) => {
    const shape = new THREE.Shape();
    const n = 48;
    for (let i = 0; i <= n; i++) {
      // walk the lower half of the section from right side to left side
      const u = -U_BELT + ((0.5 + 2 * U_BELT) * i) / n;
      lowerSection(x, (u + 1) % 1, p);
      const y = Math.min(p.y, yMax);
      const z = p.z * 0.985;
      if (i === 0) shape.moveTo(z, y);
      else shape.lineTo(z, y);
    }
    shape.closePath();
    const m = new THREE.Mesh(new THREE.ShapeGeometry(shape), M.paintInner.clone());
    m.material.side = THREE.DoubleSide;
    m.rotation.y = Math.PI / 2;
    m.position.x = x;
    m.name = 'bulkhead';
    return m;
  };
  shell.add(bulkhead(DIM.windshieldBaseX + 0.02, topCurve(DIM.windshieldBaseX) - 0.02));
  shell.add(bulkhead(DIM.trunkX[1] + 0.03, topCurve(DIM.trunkX[1]) - 0.03));

  // wheel arch liners
  const linerGeo = new THREE.CylinderGeometry(DIM.archRadius - 0.01, DIM.archRadius - 0.01, 0.34, 32, 1, true, -Math.PI / 2, Math.PI);
  const linerMat = M.blackPlastic.clone();
  linerMat.side = THREE.DoubleSide;
  linerMat.name = 'archLiner';
  for (const xa of AXLES) {
    for (const side of [1, -1]) {
      const liner = new THREE.Mesh(linerGeo, linerMat);
      liner.rotation.set(Math.PI / 2, 0, 0);
      liner.position.set(xa, DIM.wheelRadius, side * (halfWidth(xa) - 0.19));
      shell.add(liner);
    }
  }
}
