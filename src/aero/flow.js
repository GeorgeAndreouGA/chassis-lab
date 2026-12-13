/**
 * AERO step 2: the airflow around the car (pure maths, runs in a worker).
 *
 * The car is a grid of cells (voxel.js, flow space: the air blows along +i). We
 * solve POTENTIAL FLOW on it: ideal, frictionless, incompressible air, where the
 * velocity is the slope of a potential φ and ∇²φ = 0 everywhere in the air. The air
 * cannot go through the car or the ground (zero flow across them), blows at speed 1
 * at the inlet and leaves at the outlet. A few hundred sweeps of successive
 * over-relaxation (SOR) settle it. That is not a full CFD run, but it puts the
 * stagnation point on the nose, speeds the air up over the roof and under the floor,
 * and bends it around wings, mirrors and wheels, from the car's real shape.
 *
 * Ideal flow would close up again behind the car (no drag at all), so the air that a
 * body leaves behind it is modelled as a "dead water" wake: a tapering teardrop
 * behind every part of the car that the solver treats as solid, like a real separated wake.
 *
 * Outputs (all in car space again): streamlines with speed and travel time along
 * them, a pressure field for painting the body, and the car's frontal area.
 *
 * Speeds are in units of the free-stream speed (1 = the car's speed). Pressure is
 * the coefficient Cp = 1 − (v/U)² (1 at the stagnation point, negative where air is
 * fast).
 */

const cell = (g, i, j, k) => i + g.nx * (j + g.ny * k);

// ---------------------------------------------------------------------------
// Solid: fill the inside of the car
// ---------------------------------------------------------------------------

/**
 * Solid cells = the surface plus everything the outside air cannot reach (flooded
 * from the domain boundary, through cells that are not surface). Car models are thin
 * shells with gaps in them (between a tyre and its arch, grilles, missing inner
 * panels), and a flood that gets in through a gap would leave the car hollow. So when
 * the result holds much less than the car's envelope (everything between the lowest
 * and highest surface in each column), the gaps are closed (a morphological closing,
 * 1 then 2 cells, which only fills narrow gaps and leaves the outline alone) and the
 * flood is tried again. If even that leaves a hollow car, the envelope is used.
 */
export function fillSolid(g) {
  const { nx, ny, nz, surf } = g;
  const N = nx * ny * nz;
  const envelope = envelopeSolid(g);
  let envCount = 0;
  for (let n = 0; n < N; n++) envCount += envelope[n];

  const attempt = (barrier) => {
    const reached = flood(g, barrier);
    const solid = new Uint8Array(N);
    let count = 0;
    for (let n = 0; n < N; n++) {
      if (barrier[n] || !reached[n]) {
        solid[n] = 1;
        count++;
      }
    }
    return { solid, count };
  };

  let best = attempt(surf);
  let how = 'filled';
  if (best.count < envCount * 0.93) {
    for (const r of [1, 2]) {
      const t = attempt(closing(g, surf, r));
      if (t.count > best.count * 1.02) {
        best = t;
        how = `sealed${r}`;
      }
      if (best.count >= envCount * 0.93) break;
    }
  }
  // still hollow: a car does not hold less than ~70% of its envelope. Roadsters (open cockpit) and cars with tunnels can, so only a really empty result falls back
  if (best.count < envCount * 0.6) {
    best = { solid: envelope, count: envCount };
    how = 'envelope';
  }
  return { solid: best.solid, how, cells: best.count, envelope: envCount };
}

/** Morphological closing: dilate the cells r times, then erode r times (the ground and centre plane count as solid). */
function closing(g, cells, r) {
  const { nx, ny, nz } = g;
  const N = nx * ny * nz;
  let a = new Uint8Array(cells);
  const step = (src, dilate) => {
    const out = new Uint8Array(N);
    for (let k = 0; k < nz; k++) {
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const n = i + nx * (j + ny * k);
          const here = src[n];
          if (dilate) {
            if (here || (i > 0 && src[n - 1]) || (i < nx - 1 && src[n + 1]) || (j > 0 && src[n - nx]) || (j < ny - 1 && src[n + nx]) || (k > 0 && src[n - nx * ny]) || (k < nz - 1 && src[n + nx * ny])) out[n] = 1;
          } else if (
            here &&
            (i === 0 || src[n - 1]) &&
            (i === nx - 1 || src[n + 1]) &&
            (j === 0 || src[n - nx]) &&
            (j === ny - 1 || src[n + nx]) &&
            (k === 0 || src[n - nx * ny]) &&
            (k === nz - 1 || src[n + nx * ny])
          ) out[n] = 1;
        }
      }
    }
    return out;
  };
  for (let t = 0; t < r; t++) a = step(a, true);
  for (let t = 0; t < r; t++) a = step(a, false);
  // a closing never removes what was there
  for (let n = 0; n < N; n++) if (cells[n]) a[n] = 1;
  return a;
}

/** Cells the outside air reaches without crossing `barrier` (6-connected flood from the open faces). */
function flood(g, barrier) {
  const { nx, ny, nz } = g;
  const N = nx * ny * nz;
  const seen = new Uint8Array(N);
  const stack = new Int32Array(N);
  let sp = 0;
  const push = (n) => {
    if (!barrier[n] && !seen[n]) {
      seen[n] = 1;
      stack[sp++] = n;
    }
  };
  // open faces: inlet, outlet, top, far side. The ground and the centre plane are walls.
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) {
    push(cell(g, 0, j, k));
    push(cell(g, nx - 1, j, k));
  }
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) push(cell(g, i, ny - 1, k));
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) push(cell(g, i, j, nz - 1));
  const sx = 1;
  const sy = nx;
  const sz = nx * ny;
  while (sp) {
    const n = stack[--sp];
    const i = n % nx;
    const j = ((n / nx) | 0) % ny;
    const k = (n / sz) | 0;
    if (i > 0) push(n - sx);
    if (i < nx - 1) push(n + sx);
    if (j > 0) push(n - sy);
    if (j < ny - 1) push(n + sy);
    if (k > 0) push(n - sz);
    if (k < nz - 1) push(n + sz);
  }
  return seen;
}

/** Everything between the lowest and the highest surface cell of each (i, k) column. */
function envelopeSolid(g) {
  const { nx, ny, nz, surf } = g;
  const out = new Uint8Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) {
    for (let i = 0; i < nx; i++) {
      let lo = -1;
      let hi = -1;
      for (let j = 0; j < ny; j++) {
        if (surf[cell(g, i, j, k)]) {
          if (lo < 0) lo = j;
          hi = j;
        }
      }
      if (lo >= 0) for (let j = lo; j <= hi; j++) out[cell(g, i, j, k)] = 1;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Wake: a dead-water teardrop behind the car
// ---------------------------------------------------------------------------

/**
 * Behind each column of solid cells (a line of cells along the flow) comes a wake
 * as long as `length` × the column's distance from the edge of the car's silhouette
 * (seen from the front): long and deep in the middle, tapering to nothing at the
 * edges. Returns a mask of the wake cells (air that the solver treats as solid).
 */
export function wakeMask(g, solid, { length = 3.2, max = 3.0 } = {}) {
  const { nx, ny, nz, h } = g;
  const iEnd = new Int32Array(ny * nz).fill(-1);
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      const base = nx * (j + ny * k);
      for (let i = nx - 1; i >= 0; i--) {
        if (solid[base + i]) {
          iEnd[j + ny * k] = i;
          break;
        }
      }
    }
  }
  // distance (in cells) to the silhouette's edge: two chamfer passes. The ground and the centre plane are not edges.
  const INF = 1e6;
  const D = new Float32Array(ny * nz);
  for (let n = 0; n < D.length; n++) D[n] = iEnd[n] >= 0 ? INF : 0;
  const at = (j, k) => (j < 0 || k < 0 ? INF : j >= ny || k >= nz ? 0 : D[j + ny * k]);
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      const n = j + ny * k;
      if (D[n] === 0) continue;
      D[n] = Math.min(D[n], at(j - 1, k) + 1, at(j, k - 1) + 1, at(j - 1, k - 1) + 1.414, at(j - 1, k + 1) + 1.414);
    }
  }
  for (let k = nz - 1; k >= 0; k--) {
    for (let j = ny - 1; j >= 0; j--) {
      const n = j + ny * k;
      if (D[n] === 0) continue;
      D[n] = Math.min(D[n], at(j + 1, k) + 1, at(j, k + 1) + 1, at(j + 1, k + 1) + 1.414, at(j + 1, k - 1) + 1.414);
    }
  }
  const wake = new Uint8Array(nx * ny * nz);
  const reach = new Int32Array(ny * nz);
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      const n = j + ny * k;
      const e = iEnd[n];
      if (e < 0) continue;
      const len = Math.min(max, length * (D[n] - 0.5) * h) / h; // cells
      if (len < 1) continue;
      reach[n] = e + Math.floor(len);
      const base = nx * n;
      const last = Math.min(nx - 8, e + Math.floor(len));
      for (let i = e + 1; i <= last; i++) {
        const c = nx * (j + ny * k) + i;
        if (!solid[c]) wake[c] = 1;
      }
    }
  }
  return wake;
}

// ---------------------------------------------------------------------------
// Potential flow: successive over-relaxation, coarse grid first
// ---------------------------------------------------------------------------

function sor(g, blocked, phi, iterations, omega, tol) {
  const { nx, ny, nz, h } = g;
  const L = nx * h;
  const sy = nx;
  const sz = nx * ny;
  let it = 0;
  let worst = 0;
  for (; it < iterations; it++) {
    worst = 0;
    for (let colour = 0; colour < 2; colour++) {
      for (let k = 0; k < nz; k++) {
        for (let j = 0; j < ny; j++) {
          let i = (colour + j + k) & 1;
          const base = nx * (j + ny * k);
          for (; i < nx; i += 2) {
            const n = base + i;
            if (blocked[n]) continue;
            let sum = 0;
            let cnt = 0;
            if (i > 0) {
              if (!blocked[n - 1]) {
                sum += phi[n - 1];
                cnt++;
              }
            }
            if (i < nx - 1) {
              if (!blocked[n + 1]) {
                sum += phi[n + 1];
                cnt++;
              }
            }
            if (j > 0 && !blocked[n - sy]) {
              sum += phi[n - sy];
              cnt++;
            }
            if (j < ny - 1 && !blocked[n + sy]) {
              sum += phi[n + sy];
              cnt++;
            }
            if (k > 0 && !blocked[n - sz]) {
              sum += phi[n - sz];
              cnt++;
            }
            if (k < nz - 1 && !blocked[n + sz]) {
              sum += phi[n + sz];
              cnt++;
            }
            let value;
            if (i === 0) value = cnt ? (sum - h) / cnt : phi[n]; // inlet: ghost cell φ − h
            else if (i === nx - 1) value = (sum + 2 * L) / (cnt + 2); // outlet: φ = L on the face
            else value = cnt ? sum / cnt : phi[n];
            const d = value - phi[n];
            phi[n] += omega * d;
            const a = d < 0 ? -d : d;
            if (a > worst) worst = a;
          }
        }
      }
    }
    if (worst < tol * h) {
      it++;
      break;
    }
  }
  return { iterations: it, residual: worst / h };
}

/** The same grid with cells twice as big (solid where at least 3 of the 8 children are). */
function coarsen(g, blocked) {
  const nx = g.nx >> 1;
  const ny = g.ny >> 1;
  const nz = g.nz >> 1;
  const out = new Uint8Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        let c = 0;
        for (let dk = 0; dk < 2; dk++) for (let dj = 0; dj < 2; dj++) for (let di = 0; di < 2; di++) c += blocked[cell(g, 2 * i + di, 2 * j + dj, 2 * k + dk)];
        out[i + nx * (j + ny * k)] = c >= 3 ? 1 : 0;
      }
    }
  }
  return { grid: { nx, ny, nz, h: g.h * 2 }, blocked: out };
}

/** Potential φ (units: metres, free stream 1) for the blocked cells. */
export function solvePotential(g, blocked, { iterations = 220, coarseIterations = 180, omega = 1.9, tol = 3e-4, progress } = {}) {
  const { nx, ny, nz, h } = g;
  const phi = new Float32Array(nx * ny * nz);
  const c = coarsen(g, blocked);
  const cg = c.grid;
  const cphi = new Float32Array(cg.nx * cg.ny * cg.nz);
  for (let k = 0; k < cg.nz; k++) for (let j = 0; j < cg.ny; j++) for (let i = 0; i < cg.nx; i++) cphi[i + cg.nx * (j + cg.ny * k)] = (i + 0.5) * cg.h;
  progress?.(0.05);
  const a = sor(cg, c.blocked, cphi, coarseIterations, 1.9, tol);
  progress?.(0.3);
  // fine grid: start from the coarse answer (nearest cell) where the air is, the free stream elsewhere
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const ci = Math.min(cg.nx - 1, i >> 1);
        const cj = Math.min(cg.ny - 1, j >> 1);
        const ck = Math.min(cg.nz - 1, k >> 1);
        phi[i + nx * (j + ny * k)] = c.blocked[ci + cg.nx * (cj + cg.ny * ck)] ? (i + 0.5) * h : cphi[ci + cg.nx * (cj + cg.ny * ck)] + ((i & 1 ? 0.25 : -0.25) * h);
      }
    }
  }
  const b = sor(g, blocked, phi, iterations, omega, tol);
  progress?.(0.9);
  return { phi, iterations: a.iterations + b.iterations, residual: b.residual };
}

/** Velocity (flow space, three Float32Arrays) = slope of φ; zero in blocked cells. */
export function velocity(g, blocked, phi) {
  const { nx, ny, nz, h } = g;
  const N = nx * ny * nz;
  const u = new Float32Array(N);
  const v = new Float32Array(N);
  const w = new Float32Array(N);
  const sy = nx;
  const sz = nx * ny;
  const ok = (n) => !blocked[n];
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const n = i + nx * (j + ny * k);
        if (blocked[n]) continue;
        const p = phi[n];
        const hasM = i > 0 && ok(n - 1);
        const hasP = i < nx - 1 && ok(n + 1);
        u[n] = hasM && hasP ? (phi[n + 1] - phi[n - 1]) / (2 * h) : hasM ? (p - phi[n - 1]) / h : hasP ? (phi[n + 1] - p) / h : i === 0 ? 1 : 0;
        const jm = j > 0 && ok(n - sy);
        const jp = j < ny - 1 && ok(n + sy);
        v[n] = jm && jp ? (phi[n + sy] - phi[n - sy]) / (2 * h) : jm ? (p - phi[n - sy]) / h : jp ? (phi[n + sy] - p) / h : 0;
        const km = k > 0 && ok(n - sz);
        const kp = k < nz - 1 && ok(n + sz);
        w[n] = km && kp ? (phi[n + sz] - phi[n - sz]) / (2 * h) : km ? (p - phi[n - sz]) / h : kp ? (phi[n + sz] - p) / h : 0;
        // a wall (the ground, the centre plane) takes no flow through it
        if (j === 0 && v[n] < 0) v[n] = 0;
        if (k === 0 && w[n] < 0) w[n] = 0;
      }
    }
  }
  return { u, v, w };
}

// ---------------------------------------------------------------------------
// Streamlines
// ---------------------------------------------------------------------------

/** Velocity at a point (grid units) with trilinear weights over the air cells only. Returns false when all eight corners are blocked. */
function sample(g, blocked, vel, gx, gy, gz, out) {
  const { nx, ny, nz } = g;
  const fx = gx - 0.5;
  const fy = gy - 0.5;
  const fz = gz - 0.5;
  let i0 = Math.floor(fx);
  let j0 = Math.floor(fy);
  let k0 = Math.floor(fz);
  const tx = fx - i0;
  const ty = fy - j0;
  const tz = fz - k0;
  let su = 0;
  let sv = 0;
  let sw = 0;
  let sum = 0;
  for (let dk = 0; dk < 2; dk++) {
    const k = k0 + dk;
    if (k < 0 || k >= nz) continue;
    const wk = dk ? tz : 1 - tz;
    for (let dj = 0; dj < 2; dj++) {
      const j = j0 + dj;
      if (j < 0 || j >= ny) continue;
      const wj = dj ? ty : 1 - ty;
      for (let di = 0; di < 2; di++) {
        const i = i0 + di;
        if (i < 0 || i >= nx) continue;
        const n = i + nx * (j + ny * k);
        if (blocked[n]) continue;
        const wgt = (di ? tx : 1 - tx) * wj * wk;
        su += vel.u[n] * wgt;
        sv += vel.v[n] * wgt;
        sw += vel.w[n] * wgt;
        sum += wgt;
      }
    }
  }
  if (sum < 1e-4) return false;
  out[0] = su / sum;
  out[1] = sv / sum;
  out[2] = sw / sum;
  return true;
}

/**
 * Follows the air from each seed. Seeds and results are in car space (x forward).
 * Returns per line: points (x, y, z), speed (v/U) and the time the air takes to get
 * there (so the dashes drawn on the line run at the real local speed).
 */
export function traceLines(g, blocked, vel, seeds, { stepCells = 0.6, keep = 2, maxSteps = 1100, endX = -Infinity, smooth = 2 } = {}) {
  const { nx, ny, nz, h, x0 } = g;
  const lines = [];
  const vtmp = [0, 0, 0];
  const mid = [0, 0, 0];
  const ds = stepCells; // in cells
  const toX = (gi) => x0 - gi * h;
  const endI = Number.isFinite(endX) ? (x0 - endX) / h : nx - 3;
  for (const s of seeds) {
    let gi = (x0 - s.x) / h;
    let gj = s.y / h;
    let gk = Math.abs(s.z) / h;
    const pts = [];
    const spd = [];
    const tau = [];
    let t = 0;
    let stuck = 0;
    for (let step = 0; step < maxSteps; step++) {
      if (!sample(g, blocked, vel, gi, gj, gk, vtmp)) break;
      const sp = Math.hypot(vtmp[0], vtmp[1], vtmp[2]);
      if (step % keep === 0) {
        pts.push(toX(gi), gj * h, gk * h);
        spd.push(sp);
        tau.push(t);
      }
      if (sp < 0.03) {
        if (++stuck > 6) break;
        // creeping at a stagnation point: nudge along
      } else stuck = 0;
      const inv = 1 / Math.max(sp, 1e-3);
      // midpoint (RK2) in arc length
      const mi = gi + 0.5 * ds * vtmp[0] * inv;
      const mj = gj + 0.5 * ds * vtmp[1] * inv;
      const mk = gk + 0.5 * ds * vtmp[2] * inv;
      let dx = vtmp[0] * inv;
      let dy = vtmp[1] * inv;
      let dz = vtmp[2] * inv;
      if (sample(g, blocked, vel, mi, mj, mk, mid)) {
        const im = 1 / Math.max(Math.hypot(mid[0], mid[1], mid[2]), 1e-3);
        dx = mid[0] * im;
        dy = mid[1] * im;
        dz = mid[2] * im;
      }
      let f = 1;
      let ni = gi + ds * dx;
      let nj = gj + ds * dy;
      let nk = gk + ds * dz;
      // never step into the car or out through the ground / centre plane
      for (let tries = 0; tries < 4; tries++) {
        const ci = Math.floor(ni);
        const cj = Math.floor(nj);
        const ck = Math.floor(nk);
        if (ci < 0 || ci >= nx || cj >= ny || ck >= nz) break;
        if (nj < 0.02) nj = 0.02;
        if (nk < 0.0) nk = -nk;
        const cc = cell(g, ci, Math.max(0, cj), Math.max(0, ck));
        if (!blocked[cc]) break;
        f *= 0.5;
        ni = gi + ds * f * dx;
        nj = gj + ds * f * dy;
        nk = gk + ds * f * dz;
        if (tries === 3) {
          ni = NaN;
        }
      }
      if (!Number.isFinite(ni)) break;
      t += (ds * f * h) / Math.max(sp, 0.25);
      gi = ni;
      gj = Math.max(0.02, nj);
      gk = Math.abs(nk);
      if (gi >= endI || gi >= nx - 2 || gj >= ny - 1 || gk >= nz - 1) {
        pts.push(toX(gi), gj * h, gk * h);
        spd.push(sp);
        tau.push(t);
        break;
      }
    }
    if (pts.length < 12) continue;
    // a little smoothing hides the grid
    for (let pass = 0; pass < smooth; pass++) {
      for (let p = 3; p < pts.length - 3; p += 3) {
        for (let c = 0; c < 3; c++) pts[p + c] = 0.25 * pts[p - 3 + c] + 0.5 * pts[p + c] + 0.25 * pts[p + 3 + c];
      }
    }
    lines.push({ pts: Float32Array.from(pts), speed: Float32Array.from(spd), tau: Float32Array.from(tau), mirror: s.mirror !== false });
  }
  return lines;
}

// ---------------------------------------------------------------------------
// Pressure field + frontal area
// ---------------------------------------------------------------------------

/**
 * Pressure coefficient field as bytes (0..255 = Cp −2.5..+1) for a 3D texture. Blocked cells
 * take the average of their air neighbours, a few cells deep, so a point on the body surface reads the
 * air right next to it.
 */
export function pressureField(g, blocked, vel, carSolid) {
  const { nx, ny, nz } = g;
  const N = nx * ny * nz;
  const cp = new Float32Array(N);
  const known = new Uint8Array(N);
  for (let n = 0; n < N; n++) {
    if (blocked[n]) continue;
    const s2 = vel.u[n] * vel.u[n] + vel.v[n] * vel.v[n] + vel.w[n] * vel.w[n];
    cp[n] = Math.max(-2.5, Math.min(1, 1 - s2));
    known[n] = 1;
  }
  const sy = nx;
  const sz = nx * ny;
  for (let pass = 0; pass < 3; pass++) {
    const add = [];
    for (let k = 0; k < nz; k++) {
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const n = i + nx * (j + ny * k);
          if (known[n]) continue;
          let s = 0;
          let c = 0;
          if (i > 0 && known[n - 1]) (s += cp[n - 1]), c++;
          if (i < nx - 1 && known[n + 1]) (s += cp[n + 1]), c++;
          if (j > 0 && known[n - sy]) (s += cp[n - sy]), c++;
          if (j < ny - 1 && known[n + sy]) (s += cp[n + sy]), c++;
          if (k > 0 && known[n - sz]) (s += cp[n - sz]), c++;
          if (k < nz - 1 && known[n + sz]) (s += cp[n + sz]), c++;
          if (c) add.push(n, s / c);
        }
      }
    }
    for (let a = 0; a < add.length; a += 2) {
      cp[add[a]] = add[a + 1];
      known[add[a]] = 1;
    }
  }
  // the grid leaves stripes (the speed jumps from cell to cell next to a wall): blur them out
  const tmp = new Float32Array(N);
  for (let pass = 0; pass < 3; pass++) {
    for (let k = 0; k < nz; k++) {
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const n = i + nx * (j + ny * k);
          if (!known[n]) continue;
          let sum = 0;
          let c = 0;
          if (i > 0 && known[n - 1]) (sum += cp[n - 1]), c++;
          if (i < nx - 1 && known[n + 1]) (sum += cp[n + 1]), c++;
          if (j > 0 && known[n - sy]) (sum += cp[n - sy]), c++;
          if (j < ny - 1 && known[n + sy]) (sum += cp[n + sy]), c++;
          if (k > 0 && known[n - sz]) (sum += cp[n - sz]), c++;
          if (k < nz - 1 && known[n + sz]) (sum += cp[n + sz]), c++;
          tmp[n] = c ? 0.4 * cp[n] + 0.6 * (sum / c) : cp[n];
        }
      }
    }
    cp.set(tmp);
  }
  const out = new Uint8Array(N);
  for (let n = 0; n < N; n++) out[n] = known[n] ? Math.round(((cp[n] + 2.5) / 3.5) * 255) : Math.round((2.5 / 3.5) * 255);
  return out;
}

/** Frontal area (m², whole car) and the car's profile along the centreline, from the car-only solid cells. */
export function measure(g, solid) {
  const { nx, ny, nz, h } = g;
  let cols = 0;
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      const base = nx * (j + ny * k);
      for (let i = 0; i < nx; i++) {
        if (solid[base + i]) {
          cols++;
          break;
        }
      }
    }
  }
  return { frontalArea: 2 * cols * h * h };
}
