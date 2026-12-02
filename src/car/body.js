import * as THREE from 'three';
import { DIM } from './dimensions.js';
import { loft } from './loft.js';
import { monotone, sgnpow, samples } from '../core/math.js';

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
  [-1.62, 0.86], [-1.35, 1.03], [-1.0, 1.21], [-0.6, 1.33], [-0.2, 1.37],
  [0.15, 1.36], [0.45, 1.28], [0.75, 1.1], [1.06, 0.84],
]);

const U_BELT = 0.172; // section parameter where the greenhouse meets the body
const AXLES = [DIM.axleFrontX, DIM.axleRearX];
const G = 0.0035; // panel gap half-width along x (m)
const GU = 0.0022; // panel gap half-width around the section (u)

export function halfWidth(x) {
  const t = Math.min(1, Math.abs(x) / L);
  const m = x > 0 ? 3.0 : 4.0; // rounder nose, squarer tail
  let w = 0.885 * Math.pow(Math.max(0, 1 - Math.pow(t, m)), 1 / m);
  for (const xa of AXLES) w += 0.03 * Math.exp(-(((x - xa) / 0.5) ** 2)); // fender flares
  return w * (1 - 0.025 * Math.max(0, x) / L);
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
  const hy = (t - b) / 2;
  const w = halfWidth(x);
  const y = s >= 0 ? cy + hy * Math.pow(s, 2 / 3.2) : cy - hy * Math.pow(-s, 2 / 6);
  const z = w * sgnpow(c, s >= 0 ? 2 / 3.4 : 2 / 7) * (1 - 0.06 * Math.max(0, s) ** 2);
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
function inU(u, u0, u1) {
  // supports ranges that wrap below 0
  const uu = u0 < 0 && u > 0.5 ? u - 1 : u;
  return uu;
}

function panel(x, u, x0, x1, u0, u1, key) {
  const uu = inU(u, u0, u1);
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

  const stations = samples(-L, L, Math.round(170 * detail), keyX);
  const around = samples(0, 1, Math.round(110 * detail), keyU).filter((u) => u < 1);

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

  const ghStations = samples(ghX0, ghX1, Math.round(110 * detail), [dx0, dx1, -0.98, 0.2]);
  const ghAround = samples(0, 1, Math.round(56 * detail), [0.22, 0.28, 0.72, 0.78]);
  const upper = loft({
    stations: ghStations,
    around: ghAround,
    section: greenhouseSection,
    closed: false,
    classify(x, u) {
      const right = u < 0.22;
      const left = u > 0.78;
      if (!right && !left) {
        if ((u >= 0.22 && u <= 0.28) || (u >= 0.72 && u <= 0.78)) return 'roof'; // roof rails / A-pillars
        return x > -0.98 && x < 0.2 ? 'roof' : 'glass';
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

  // inspectable parts and exploded-view offsets
  parts.register(shell, { id: 'body-shell', explode: [0, 1.9, 0] });
  parts.register(anchors.doorR, { id: 'door', explode: [0, 1.6, 1.3], delay: 0.1 });
  parts.register(anchors.doorL, { id: 'door', explode: [0, 1.6, -1.3], delay: 0.1 });
  parts.register(anchors.hood, { id: 'hood', explode: [0.7, 2.1, 0], delay: 0.15 });
  parts.register(anchors.trunk, { id: 'trunk-lid', explode: [-0.7, 2.1, 0], delay: 0.15 });

  return {};
}

/** Small exterior details: mirrors, grille, arch liners, exhaust tips, side skirts. */
function addDetails(ctx, shell) {
  const { anchors, materials: M } = ctx;
  const p = new THREE.Vector3();

  // wing mirrors ride on the doors
  for (const [pivot, side] of [[anchors.doorR, 1], [anchors.doorL, -1]]) {
    const mirror = new THREE.Group();
    const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), M.paint);
    cap.scale.set(0.1, 0.055, 0.09);
    const glass = new THREE.Mesh(new THREE.CircleGeometry(1, 24), M.chrome);
    glass.scale.set(0.075, 0.042, 1);
    glass.rotation.y = -Math.PI / 2;
    glass.position.x = -0.07;
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, 0.08), M.blackPlastic);
    stalk.position.set(0.01, -0.03, -side * 0.06);
    mirror.add(cap, glass, stalk);
    lowerSection(0.72, side > 0 ? U_BELT : 0.5 - U_BELT, p);
    mirror.position.set(p.x, p.y + 0.06, p.z + side * 0.1).sub(pivot.position);
    pivot.add(mirror);
  }

  // front grille + lower intake (dark recess set into the nose)
  const grille = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.95, 6, 16), M.grille);
  grille.rotation.x = Math.PI / 2;
  grille.scale.set(1, 1, 0.9);
  grille.position.set(2.205, 0.37, 0);
  shell.add(grille);

  // wheel arch liners
  const linerGeo = new THREE.CylinderGeometry(DIM.archRadius - 0.01, DIM.archRadius - 0.01, 0.34, 32, 1, true, -Math.PI / 2, Math.PI);
  const linerMat = M.blackPlastic.clone();
  linerMat.side = THREE.DoubleSide;
  linerMat.name = 'archLiner';
  for (const xa of AXLES) {
    for (const side of [1, -1]) {
      const liner = new THREE.Mesh(linerGeo, linerMat);
      liner.rotation.x = Math.PI / 2;
      liner.rotation.z = Math.PI;
      liner.rotation.y = Math.PI / 2;
      liner.position.set(xa, DIM.wheelRadius, side * (halfWidth(xa) - 0.2));
      liner.rotation.set(Math.PI / 2, 0, 0);
      liner.position.set(xa, DIM.wheelRadius, side * (halfWidth(xa) - 0.19));
      shell.add(liner);
    }
  }

  // side skirts
  for (const side of [1, -1]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.035, 0.04), M.blackGloss);
    skirt.position.set(0.0, 0.225, side * (halfWidth(0) - 0.005));
    shell.add(skirt);
  }

  // rear diffuser + twin exhaust tips
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.04, 1.2), M.blackPlastic);
  diffuser.position.set(-2.12, 0.29, 0);
  diffuser.rotation.z = -0.25;
  shell.add(diffuser);
  const tipGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.16, 24, 1, true);
  const tipMat = M.chrome.clone();
  tipMat.side = THREE.DoubleSide;
  for (const z of [-0.42, 0.42]) {
    const tip = new THREE.Mesh(tipGeo, tipMat);
    tip.rotation.z = Math.PI / 2;
    tip.position.set(-2.2, 0.3, z);
    shell.add(tip);
  }
}
