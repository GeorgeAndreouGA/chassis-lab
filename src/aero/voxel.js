import * as THREE from 'three';

/**
 * AERO step 1: the car as a grid of voxels, in FLOW space.
 *
 * Flow space is what the solver (flow.js) works in: the air blows along +i, so
 * i counts BACKWARDS along the car (the nose is at a small i, the tail at a big
 * one), j counts up from the ground (y) and k counts out from the centreline
 * (|z|). Only half the car is gridded: the flow is symmetric, so the left side is
 * folded onto the right and mirrored again when the lines are drawn.
 *
 *   car space   x = x0 − (i + ½)·h      y = (j + ½)·h      |z| = (k + ½)·h
 *
 * Every triangle that is on screen is sampled into the grid ("surface voxels").
 * The solver later fills the inside of the car. Nothing here needs a GPU.
 *
 * What counts: the visible car model (the light copy: it is as good at 5 cm),
 * its wheels, wings, mirrors. What does not: the mechanical layer, floor decals,
 * glows, the dark inner copy of panels, learn-mode highlights.
 */

const SKIP_NAMES = new Set(['panelInner', 'rollingRoad', 'lightFloorFx', 'learnGlow', 'aeroFx']);

/** Triangles of everything that is on screen, in car space (flat Float32Array, 9 floats each). */
export function collectTriangles(anchors) {
  const { root, mechanical, interior } = anchors;
  root.updateMatrixWorld(true);
  const toCar = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const m = new THREE.Matrix4();
  const chunks = [];
  let total = 0;
  const v = new THREE.Vector3();

  const take = (mesh) => {
    const g = mesh.geometry;
    const pos = g?.attributes?.position;
    if (!pos) return;
    m.multiplyMatrices(toCar, mesh.matrixWorld);
    const idx = g.index;
    const n = idx ? idx.count : pos.count;
    const tris = Math.floor(n / 3);
    const out = new Float32Array(tris * 9);
    for (let t = 0; t < tris; t++) {
      for (let c = 0; c < 3; c++) {
        const vi = idx ? idx.getX(t * 3 + c) : t * 3 + c;
        v.fromBufferAttribute(pos, vi).applyMatrix4(m);
        out[t * 9 + c * 3] = v.x;
        out[t * 9 + c * 3 + 1] = v.y;
        out[t * 9 + c * 3 + 2] = v.z;
      }
    }
    chunks.push(out);
    total += tris;
  };

  const visit = (o) => {
    if (!o.visible || SKIP_NAMES.has(o.name) || o === mechanical || o === interior || o.userData.ghostKeep || o.userData.aeroSkip) return;
    if (o.isMesh && !o.isSkinnedMesh) {
      const mats = [o.material].flat();
      // glows and decals are additive; nothing the wind could hit
      if (mats.some((mat) => mat?.blending === THREE.AdditiveBlending) || mats.every((mat) => mat?.visible === false)) return;
      take(o);
    }
    for (const c of o.children) visit(c);
  };
  visit(root);

  const all = new Float32Array(total * 9);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.length;
  }
  return all;
}

/**
 * Sets up the grid around the car and rasterises the triangles into `surf`
 * (1 = a surface passes through the cell).
 *
 * @param tris  flat triangles in car space
 * @param h     cell size (m)
 * @returns grid { nx, ny, nz, h, x0 } plus `surf` and the car's bounds
 */
export function voxelize(tris, h, pad = {}) {
  // ---- bounds (z folded onto the right half) ----
  let xmin = Infinity;
  let xmax = -Infinity;
  let ymax = 0;
  let zmax = 0;
  for (let i = 0; i < tris.length; i += 3) {
    const x = tris[i];
    const y = tris[i + 1];
    const z = Math.abs(tris[i + 2]);
    if (x < xmin) xmin = x;
    if (x > xmax) xmax = x;
    if (y > ymax) ymax = y;
    if (z > zmax) zmax = z;
  }
  const { front = 1.7, rear = 2.8, top = 1.5, side = 1.7 } = pad;
  const x0 = xmax + front; // the inlet face, car-space x
  // even sizes: the solver starts on a grid with cells twice as big
  const even = (n) => Math.ceil(n / 2) * 2;
  const nx = even((x0 - (xmin - rear)) / h);
  const ny = even((ymax + top) / h);
  const nz = even((zmax + side) / h);
  const surf = new Uint8Array(nx * ny * nz);

  const inv = 1 / h;
  const mark = (x, y, z) => {
    const i = Math.floor((x0 - x) * inv);
    let j = Math.floor(y * inv);
    const k = Math.floor(Math.abs(z) * inv);
    if (j < 0 && y > -2 * h) j = 0; // tyre bottoms a hair under the ground
    if (i < 0 || i >= nx || j < 0 || j >= ny || k >= nz) return;
    surf[i + nx * (j + ny * k)] = 1;
  };

  const step = h * 0.55; // sample spacing: no 6-connected gaps through a triangle
  for (let t = 0; t < tris.length; t += 9) {
    const ax = tris[t], ay = tris[t + 1], az = tris[t + 2];
    const bx = tris[t + 3], by = tris[t + 4], bz = tris[t + 5];
    const cx = tris[t + 6], cy = tris[t + 7], cz = tris[t + 8];
    const e = Math.max(Math.hypot(bx - ax, by - ay, bz - az), Math.hypot(cx - ax, cy - ay, cz - az), Math.hypot(cx - bx, cy - by, cz - bz));
    if (e < step) {
      mark((ax + bx + cx) / 3, (ay + by + cy) / 3, (az + bz + cz) / 3);
      if (e > step * 0.45) {
        mark(ax, ay, az);
        mark(bx, by, bz);
        mark(cx, cy, cz);
      }
      continue;
    }
    const n = Math.min(120, Math.ceil(e / step));
    for (let u = 0; u <= n; u++) {
      const fu = u / n;
      for (let w = 0; w <= n - u; w++) {
        const fw = w / n;
        const fa = 1 - fu - fw;
        mark(ax * fa + bx * fu + cx * fw, ay * fa + by * fu + cy * fw, az * fa + bz * fu + cz * fw);
      }
    }
  }
  return { nx, ny, nz, h, x0, surf, bounds: { xmin, xmax, ymax, zmax } };
}
