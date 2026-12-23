import { edgeTable, triTable } from 'three/addons/objects/MarchingCubes.js';
import { joinLoose } from './clean.js';

/**
 * WATERTIGHT REMESH for 3D printing (runs in the print worker).
 *
 * Car models made for screens are thin, open, overlapping skins: a slicer cannot
 * tell inside from outside. This turns any triangle soup into one closed,
 * manifold solid:
 *
 *   1. on a voxel grid, the exact distance from each voxel near the model to the
 *      nearest triangle
 *   2. voxels within one voxel of a triangle are wall: flood the air from outside
 *      through everything else; whatever the air cannot reach is solid
 *      (a closed cabin fills in; with the windows left out it stays open)
 *   3. strut loose pieces onto the rest and drop unprintable specks (clean.js)
 *   4. extract the surface one voxel out from the model (marching cubes on the
 *      distance, so it is sub-voxel accurate: no terraces on smooth panels).
 *      Paper-thin panels come out two voxels thick, gaps under two voxels close.
 *
 * The result is closed by construction (the grid is padded with air on every side).
 *
 * @param tris   Float32Array, 9 floats per triangle, millimetres
 * @param voxel  wanted voxel size in mm; raised when the grid would exceed maxVoxels
 * @param join   { maxGap (mm) } passed to joinLoose; null leaves pieces as they are
 * @returns { pos: Float32Array, idx: Uint32Array, voxel, joined, loose }
 */
export function solidify(tris, { voxel = 0.35, maxVoxels = 48e6, join = {}, progress = () => {} } = {}) {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < tris.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const v = tris[i + k];
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
  }
  if (lo[0] === Infinity) return { pos: new Float32Array(0), idx: new Uint32Array(0), voxel, joined: 0, loose: 0 };
  const pad = 4;
  const span = hi.map((v, k) => Math.max(v - lo[k], 1e-3));
  let h = voxel;
  const cells = (hh) => span.reduce((n, d) => n * (Math.ceil(d / hh) + 2 * pad + 1), 1);
  while (cells(h) > maxVoxels) h *= 1.08;
  const nx = Math.ceil(span[0] / h) + 2 * pad + 1;
  const ny = Math.ceil(span[1] / h) + 2 * pad + 1;
  const nz = Math.ceil(span[2] / h) + 2 * pad + 1;
  const ox = lo[0] - pad * h;
  const oy = lo[1] - pad * h;
  const oz = lo[2] - pad * h;
  const nxy = nx * ny;
  const N = nx * ny * nz;

  // ---- 1. distance to the nearest triangle, near the surface ----
  // bytes: 0..254 = 0..2 voxels, 255 = farther. The wall (and the iso level) is
  // at 1 voxel: thin skins come out 2 voxels thick, gaps under 2 voxels close.
  const Q = 127.5; // bytes per voxel of distance
  const R = 1.6; // voxels around each triangle that get a distance
  const dist = new Uint8Array(N).fill(255);
  const inv = 1 / h;
  const nTri = tris.length / 9;
  const P = new Float64Array(9);
  for (let t = 0; t < nTri; t++) {
    const o = t * 9;
    for (let k = 0; k < 9; k += 3) {
      P[k] = (tris[o + k] - ox) * inv;
      P[k + 1] = (tris[o + k + 1] - oy) * inv;
      P[k + 2] = (tris[o + k + 2] - oz) * inv;
    }
    const x0 = Math.max(0, Math.ceil(Math.min(P[0], P[3], P[6]) - R));
    const x1 = Math.min(nx - 1, Math.floor(Math.max(P[0], P[3], P[6]) + R));
    const y0 = Math.max(0, Math.ceil(Math.min(P[1], P[4], P[7]) - R));
    const y1 = Math.min(ny - 1, Math.floor(Math.max(P[1], P[4], P[7]) + R));
    const z0 = Math.max(0, Math.ceil(Math.min(P[2], P[5], P[8]) - R));
    const z1 = Math.min(nz - 1, Math.floor(Math.max(P[2], P[5], P[8]) + R));
    for (let z = z0; z <= z1; z++) {
      for (let y = y0; y <= y1; y++) {
        let i = x0 + nx * y + nxy * z;
        for (let x = x0; x <= x1; x++, i++) {
          const d = Math.sqrt(pointTriangle2(x, y, z, P));
          if (d < 2) {
            const q = (d * Q) | 0;
            if (q < dist[i]) dist[i] = q;
          }
        }
      }
    }
    if ((t & 0x1ffff) === 0) progress(0.4 * (t / nTri));
  }
  progress(0.4);

  // ---- 2. flood the outside air through everything that is not wall ----
  const WALL = Q; // 1 voxel
  const AIR = 1;
  const seen = new Uint8Array(N);
  let stack = new Int32Array(1 << 16);
  let sp = 0;
  const open = (i) => seen[i] === 0 && dist[i] > WALL;
  const push = (i) => {
    if (sp === stack.length) {
      const s = new Int32Array(stack.length * 2);
      s.set(stack);
      stack = s;
    }
    stack[sp++] = i;
  };
  push(0);
  while (sp) {
    const idx = stack[--sp];
    if (!open(idx)) continue;
    const x = idx % nx;
    const row = idx - x;
    const yz = row / nx;
    const y = yz % ny;
    const z = (yz - y) / ny;
    let l = x;
    while (l > 0 && open(row + l - 1)) l--;
    let r = x;
    while (r < nx - 1 && open(row + r + 1)) r++;
    for (let i = l; i <= r; i++) seen[row + i] = AIR;
    const near = [];
    if (y > 0) near.push(row - nx);
    if (y < ny - 1) near.push(row + nx);
    if (z > 0) near.push(row - nxy);
    if (z < nz - 1) near.push(row + nxy);
    for (const nr of near) {
      for (let i = l; i <= r; i++) {
        if (open(nr + i) && (i === l || !open(nr + i - 1))) push(nr + i);
      }
    }
  }
  progress(0.55);

  // inside = walls + every pocket the air cannot reach (a closed cabin fills in)
  for (let i = 0; i < N; i++) if (seen[i] !== AIR && dist[i] > WALL) dist[i] = 0;

  // ---- 3. no loose pieces ----
  const joins = join ? joinLoose(dist, { nx, ny, nz, h, wall: WALL, q: Q }, join) : { joined: 0, loose: 0 };

  // ---- 4. surface at exactly one voxel from the model (sub-voxel accurate) ----
  const mesh = march(dist, nx, ny, nz, WALL, [ox, oy, oz], h, (f) => progress(0.55 + 0.4 * f));
  taubin(mesh, 3); // irons out the marching-cubes facets
  progress(1);
  return { ...mesh, ...joins, voxel: h };
}

/** Squared distance from point (x, y, z) to triangle P[0..8] (Ericson, closest point). */
function pointTriangle2(px, py, pz, P) {
  const ax = P[0], ay = P[1], az = P[2];
  const abx = P[3] - ax, aby = P[4] - ay, abz = P[5] - az;
  const acx = P[6] - ax, acy = P[7] - ay, acz = P[8] - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  let qx, qy, qz;
  if (d1 <= 0 && d2 <= 0) {
    qx = ax; qy = ay; qz = az;
  } else {
    const bpx = px - P[3], bpy = py - P[4], bpz = pz - P[5];
    const d3 = abx * bpx + aby * bpy + abz * bpz;
    const d4 = acx * bpx + acy * bpy + acz * bpz;
    const cpx = px - P[6], cpy = py - P[7], cpz = pz - P[8];
    const d5 = abx * cpx + aby * cpy + abz * cpz;
    const d6 = acx * cpx + acy * cpy + acz * cpz;
    const vc = d1 * d4 - d3 * d2;
    const vb = d5 * d2 - d1 * d6;
    const va = d3 * d6 - d5 * d4;
    if (d3 >= 0 && d4 <= d3) {
      qx = P[3]; qy = P[4]; qz = P[5];
    } else if (vc <= 0 && d1 >= 0 && d3 <= 0) {
      const v = d1 / (d1 - d3 || 1e-30);
      qx = ax + v * abx; qy = ay + v * aby; qz = az + v * abz;
    } else if (d6 >= 0 && d5 <= d6) {
      qx = P[6]; qy = P[7]; qz = P[8];
    } else if (vb <= 0 && d2 >= 0 && d6 <= 0) {
      const w = d2 / (d2 - d6 || 1e-30);
      qx = ax + w * acx; qy = ay + w * acy; qz = az + w * acz;
    } else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
      const w = (d4 - d3) / (d4 - d3 + (d5 - d6) || 1e-30);
      qx = P[3] + w * (P[6] - P[3]); qy = P[4] + w * (P[7] - P[4]); qz = P[5] + w * (P[8] - P[5]);
    } else {
      const den = 1 / (va + vb + vc || 1e-30);
      const v = vb * den;
      const w = vc * den;
      qx = ax + abx * v + acx * w; qy = ay + aby * v + acy * w; qz = az + abz * v + acz * w;
    }
  }
  const dx = px - qx, dy = py - qy, dz = pz - qz;
  return dx * dx + dy * dy + dz * dz;
}

/**
 * Marching cubes over a byte field (inside > iso), with shared vertices per edge
 * (two-slice caches), so the output is an indexed, closed mesh.
 */
function march(f, nx, ny, nz, iso, origin, h, progress) {
  const nxy = nx * ny;
  let pos = new Float32Array(1 << 20);
  let idx = new Uint32Array(1 << 20);
  let nv = 0;
  let ni = 0;
  let xE0 = new Int32Array(nxy), xE1 = new Int32Array(nxy);
  let yE0 = new Int32Array(nxy), yE1 = new Int32Array(nxy);
  const zE = new Int32Array(nxy);
  xE1.fill(-1);
  yE1.fill(-1);
  const v = new Float32Array(8);
  const cv = new Int32Array(12);

  const vert = (x, y, z, dx, dy, dz, a, b) => {
    if (nv * 3 + 3 > pos.length) {
      const p = new Float32Array(pos.length * 2);
      p.set(pos);
      pos = p;
    }
    // kept off the grid corners: vertices of neighbouring edges must never coincide
    // (slicers weld STL vertices by position)
    const t = Math.min(0.95, Math.max(0.05, (iso - a) / (b - a)));
    pos[nv * 3] = origin[0] + (x + dx * t) * h;
    pos[nv * 3 + 1] = origin[1] + (y + dy * t) * h;
    pos[nv * 3 + 2] = origin[2] + (z + dz * t) * h;
    return nv++;
  };

  for (let z = 0; z < nz - 1; z++) {
    // slice z's x/y edges are the previous slice z+1's
    [xE0, xE1] = [xE1, xE0];
    [yE0, yE1] = [yE1, yE0];
    xE1.fill(-1);
    yE1.fill(-1);
    zE.fill(-1);
    for (let y = 0; y < ny - 1; y++) {
      for (let x = 0; x < nx - 1; x++) {
        const i0 = x + nx * y + nxy * z;
        v[0] = f[i0];
        v[1] = f[i0 + 1];
        v[2] = f[i0 + 1 + nx];
        v[3] = f[i0 + nx];
        v[4] = f[i0 + nxy];
        v[5] = f[i0 + 1 + nxy];
        v[6] = f[i0 + 1 + nx + nxy];
        v[7] = f[i0 + nx + nxy];
        let ci = 0;
        for (let k = 0; k < 8; k++) if (v[k] < iso) ci |= 1 << k;
        const edges = edgeTable[ci];
        if (!edges) continue;
        const c = x + nx * y;
        // x edges: 0 (y,z) 2 (y+1,z) 4 (y,z+1) 6 (y+1,z+1)
        if (edges & 1) cv[0] = xE0[c] >= 0 ? xE0[c] : (xE0[c] = vert(x, y, z, 1, 0, 0, v[0], v[1]));
        if (edges & 4) cv[2] = xE0[c + nx] >= 0 ? xE0[c + nx] : (xE0[c + nx] = vert(x, y + 1, z, 1, 0, 0, v[3], v[2]));
        if (edges & 16) cv[4] = xE1[c] >= 0 ? xE1[c] : (xE1[c] = vert(x, y, z + 1, 1, 0, 0, v[4], v[5]));
        if (edges & 64) cv[6] = xE1[c + nx] >= 0 ? xE1[c + nx] : (xE1[c + nx] = vert(x, y + 1, z + 1, 1, 0, 0, v[7], v[6]));
        // y edges: 3 (x,z) 1 (x+1,z) 7 (x,z+1) 5 (x+1,z+1)
        if (edges & 8) cv[3] = yE0[c] >= 0 ? yE0[c] : (yE0[c] = vert(x, y, z, 0, 1, 0, v[0], v[3]));
        if (edges & 2) cv[1] = yE0[c + 1] >= 0 ? yE0[c + 1] : (yE0[c + 1] = vert(x + 1, y, z, 0, 1, 0, v[1], v[2]));
        if (edges & 128) cv[7] = yE1[c] >= 0 ? yE1[c] : (yE1[c] = vert(x, y, z + 1, 0, 1, 0, v[4], v[7]));
        if (edges & 32) cv[5] = yE1[c + 1] >= 0 ? yE1[c + 1] : (yE1[c + 1] = vert(x + 1, y, z + 1, 0, 1, 0, v[5], v[6]));
        // z edges: 8 (x,y) 9 (x+1,y) 10 (x+1,y+1) 11 (x,y+1)
        if (edges & 256) cv[8] = zE[c] >= 0 ? zE[c] : (zE[c] = vert(x, y, z, 0, 0, 1, v[0], v[4]));
        if (edges & 512) cv[9] = zE[c + 1] >= 0 ? zE[c + 1] : (zE[c + 1] = vert(x + 1, y, z, 0, 0, 1, v[1], v[5]));
        if (edges & 1024) cv[10] = zE[c + 1 + nx] >= 0 ? zE[c + 1 + nx] : (zE[c + 1 + nx] = vert(x + 1, y + 1, z, 0, 0, 1, v[2], v[6]));
        if (edges & 2048) cv[11] = zE[c + nx] >= 0 ? zE[c + nx] : (zE[c + nx] = vert(x, y + 1, z, 0, 0, 1, v[3], v[7]));
        const base = ci << 4;
        for (let k = 0; triTable[base + k] !== -1; k += 3) {
          if (ni + 3 > idx.length) {
            const n2 = new Uint32Array(idx.length * 2);
            n2.set(idx);
            idx = n2;
          }
          idx[ni++] = cv[triTable[base + k]];
          idx[ni++] = cv[triTable[base + k + 1]];
          idx[ni++] = cv[triTable[base + k + 2]];
        }
      }
    }
    if ((z & 15) === 0) progress(z / nz);
  }
  const out = { pos: pos.slice(0, nv * 3), idx: idx.slice(0, ni) };
  // the tables' winding depends on the inside/outside convention: make normals point out
  if (signedVolume(out) < 0) {
    for (let i = 0; i < out.idx.length; i += 3) {
      const t = out.idx[i + 1];
      out.idx[i + 1] = out.idx[i + 2];
      out.idx[i + 2] = t;
    }
  }
  return out;
}

/** Taubin smoothing (λ = 0.5, μ = −0.53) on an indexed mesh, in place. */
export function taubin({ pos, idx }, iterations = 10) {
  const nv = pos.length / 3;
  const sum = new Float32Array(pos.length);
  const cnt = new Uint16Array(nv);
  for (let i = 0; i < idx.length; i++) cnt[idx[i]] += 2; // two neighbours per corner
  for (let it = 0; it < iterations * 2; it++) {
    const f = it % 2 ? -0.53 : 0.5;
    sum.fill(0);
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
      for (let k = 0; k < 3; k++) {
        sum[a + k] += pos[b + k] + pos[c + k];
        sum[b + k] += pos[a + k] + pos[c + k];
        sum[c + k] += pos[a + k] + pos[b + k];
      }
    }
    for (let v = 0; v < nv; v++) {
      const n = cnt[v];
      if (!n) continue;
      const o = v * 3;
      pos[o] += f * (sum[o] / n - pos[o]);
      pos[o + 1] += f * (sum[o + 1] / n - pos[o + 1]);
      pos[o + 2] += f * (sum[o + 2] / n - pos[o + 2]);
    }
  }
}

export function signedVolume({ pos, idx }) {
  let vol = 0;
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    vol +=
      pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) -
      pos[a + 1] * (pos[b] * pos[c + 2] - pos[b + 2] * pos[c]) +
      pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c]);
  }
  return vol / 6;
}
