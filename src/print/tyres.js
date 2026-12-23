/**
 * Telling tyres from rims (used by collect.js). Most models name the rubber; on
 * the others rim and tyre share one material, and the shape decides.
 */

const NAMES = /tyre|tire|rubber|pneu|banden|reifen|gomma|neumatic/i;

export function isTyre(m, materials) {
  return !!m && (m === materials.tyre || NAMES.test(m.name ?? ''));
}

/**
 * A tyre is a ring: its surfaces reach the outside of the wheel and stay clear of
 * the hub. No rim comes near the outer radius, so if a good part of what is left
 * still does (a model that welds rim and tyre into one surface), everything
 * beyond three quarters of the radius is tyre.
 * @param tris   the wheel: 9 floats per triangle
 * @param centre wheel centre (z up, ground at 0), axis: unit vector of the axle
 * @param outer  triangle arrays already known as tyre (they set the outer radius)
 * @returns { rim: Float32Array, tyre: Float32Array }
 */
export function splitTyre(tris, centre, axis, outer = []) {
  const n = tris.length / 9;
  const radiusAt = (t, i) => {
    const x = t[i] - centre[0];
    const y = t[i + 1] - centre[1];
    const z = t[i + 2] - centre[2];
    const along = x * axis[0] + y * axis[1] + z * axis[2];
    return Math.sqrt(Math.max(0, x * x + y * y + z * z - along * along));
  };
  const radius = new Float32Array(n * 3);
  let R = 0;
  for (let i = 0; i < n * 3; i++) {
    radius[i] = radiusAt(tris, i * 3);
    if (radius[i] > R) R = radius[i];
  }
  for (const t of outer) for (let i = 0; i < t.length; i += 3) R = Math.max(R, radiusAt(t, i));
  // the axle's height above the ground is the tyre's radius; anything much
  // farther out is a stray bit that came with the wheel
  R = Math.min(R, centre[2] * 1.03);

  // surfaces: triangles that share a corner position
  const parent = new Int32Array(n);
  for (let t = 0; t < n; t++) parent[t] = t;
  const find = (x) => {
    while (parent[x] !== x) x = parent[x] = parent[parent[x]];
    return x;
  };
  const at = new Map(); // position → first triangle there
  for (let i = 0; i < n * 3; i++) {
    const key = `${Math.round(tris[i * 3] * 200)},${Math.round(tris[i * 3 + 1] * 200)},${Math.round(tris[i * 3 + 2] * 200)}`;
    const t = (i / 3) | 0;
    const other = at.get(key);
    if (other === undefined) at.set(key, t);
    else {
      const a = find(t);
      const b = find(other);
      if (a !== b) parent[a] = b;
    }
  }
  const lo = new Float32Array(n).fill(Infinity);
  const hi = new Float32Array(n);
  for (let i = 0; i < n * 3; i++) {
    const s = find((i / 3) | 0);
    if (radius[i] < lo[s]) lo[s] = radius[i];
    if (radius[i] > hi[s]) hi[s] = radius[i];
  }
  const rubber = new Uint8Array(n);
  let found = 0;
  for (let t = 0; t < n; t++) {
    const s = find(t);
    if (hi[s] > 0.9 * R && lo[s] > 0.55 * R) (rubber[t] = 1), found++;
  }
  const middle = (t) => (radius[t * 3] + radius[t * 3 + 1] + radius[t * 3 + 2]) / 3;
  const sizeOf = (t) => {
    const i = t * 9;
    const ux = tris[i + 3] - tris[i], uy = tris[i + 4] - tris[i + 1], uz = tris[i + 5] - tris[i + 2];
    const vx = tris[i + 6] - tris[i], vy = tris[i + 7] - tris[i + 1], vz = tris[i + 8] - tris[i + 2];
    return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  };
  let all = 0;
  let outside = 0;
  for (let t = 0; t < n; t++) {
    const a = sizeOf(t);
    all += a;
    if (!rubber[t] && middle(t) > 0.82 * R) outside += a;
  }
  if (outside > 0.06 * all) {
    for (let t = 0; t < n; t++) {
      if (!rubber[t] && middle(t) > 0.75 * R) (rubber[t] = 1), found++;
    }
  }
  const rim = new Float32Array((n - found) * 9);
  const tyre = new Float32Array(found * 9);
  let r = 0;
  let y = 0;
  for (let t = 0; t < n; t++) {
    const part = tris.subarray(t * 9, t * 9 + 9);
    if (rubber[t]) (tyre.set(part, y), (y += 9));
    else (rim.set(part, r), (r += 9));
  }
  return { rim, tyre };
}
