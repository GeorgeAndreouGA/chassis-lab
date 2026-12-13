import { fillSolid, wakeMask, solvePotential, velocity, traceLines, pressureField, measure } from './flow.js';

/**
 * One airflow computation, from the voxelised car to everything the view draws
 * (worker.js runs it off the main thread; tools can run it in Node).
 *
 * in:   grid { nx, ny, nz, h, x0, surf, bounds } from voxel.js, and options
 *       { lines: number of seed rows ('density'), iterations, coarseIterations, wake: {length,max} }
 * out:  { lines: [{ pts, speed, tau, mirror }], cp (bytes), grid dims, frontalArea,
 *         wake, stats }
 */
export function runJob(grid, opts = {}, progress) {
  const t0 = Date.now();
  const g = grid;
  const { bounds } = g;
  progress?.(0.02, 'Filling the car');
  const filled = fillSolid(g);
  const car = filled.solid;
  const { frontalArea } = measure(g, car);

  progress?.(0.08, 'Shaping the wake');
  const wake = wakeMask(g, car, opts.wake);
  const blocked = new Uint8Array(car);
  for (let n = 0; n < blocked.length; n++) if (wake[n]) blocked[n] = 1;

  const solved = solvePotential(g, blocked, {
    iterations: opts.iterations ?? 220,
    coarseIterations: opts.coarseIterations ?? 180,
    progress: (f) => progress?.(0.1 + 0.7 * f, 'Solving the airflow'),
  });
  progress?.(0.82, 'Following the air');
  const vel = velocity(g, blocked, solved.phi);

  const seeds = makeSeeds(bounds, opts.density ?? 1);
  const lines = traceLines(g, blocked, vel, seeds, {
    stepCells: 0.6,
    keep: g.h > 0.055 ? 1 : 2,
    endX: bounds.xmin - 2.6,
  });
  // slow swirls inside the dead-water wake: it is the one place the ideal flow cannot show
  lines.push(...wakeSwirls(g, wake, Math.round(26 * (opts.density ?? 1))));
  progress?.(0.95, 'Pressure');
  const cp = opts.pressure === false ? null : pressureField(g, blocked, vel, car);
  return {
    lines,
    top: topProfile(g, car),
    cp,
    grid: { nx: g.nx, ny: g.ny, nz: g.nz, h: g.h, x0: g.x0 },
    frontalArea,
    wakeCells: countOf(wake),
    stats: { how: filled.how, solid: filled.cells, envelope: filled.envelope, iterations: solved.iterations, residual: solved.residual, ms: Date.now() - t0, lines: lines.length },
  };
}

/** Height of the car (m) at each i along the flow: where to hang the force arrows. */
function topProfile(g, solid) {
  const { nx, ny, nz, h } = g;
  const top = new Float32Array(nx);
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      const base = nx * (j + ny * k);
      for (let i = 0; i < nx; i++) if (solid[base + i] && (j + 1) * h > top[i]) top[i] = (j + 1) * h;
    }
  }
  return top;
}

/** Helical loops that drift slowly backwards inside the wake, so the dead water looks alive. */
function wakeSwirls(g, wake, count) {
  const { nx, ny, nz, h, x0 } = g;
  const cells = [];
  for (let n = 0; n < wake.length; n++) if (wake[n]) cells.push(n);
  if (cells.length < 50) return [];
  const r = rng(11);
  const out = [];
  for (let c = 0; c < count; c++) {
    const n = cells[Math.floor(r() * cells.length)];
    const i = n % nx;
    const j = Math.floor(n / nx) % ny;
    const k = Math.floor(n / (nx * ny));
    const x = x0 - (i + 0.5) * h;
    const y = (j + 0.5) * h;
    const z = (k + 0.5) * h;
    const rad = 0.035 + r() * 0.09;
    const turn = (4 + r() * 4) * (r() < 0.5 ? -1 : 1);
    const phase = r() * 6.283;
    const pts = [];
    const speed = [];
    const tau = [];
    let t = 0;
    const steps = 34;
    const drift = 0.5 + r() * 0.7; // metres travelled backwards
    for (let a = 0; a <= steps; a++) {
      const f = a / steps;
      const px = x - f * drift;
      const ang = phase + f * turn * Math.PI;
      const py = y + Math.sin(ang) * rad * (0.4 + f);
      const pz = Math.abs(z + Math.cos(ang) * rad * (0.4 + f));
      const ci = Math.floor((x0 - px) / h);
      const cj = Math.floor(py / h);
      const ck = Math.floor(pz / h);
      if (ci < 0 || ci >= nx || cj < 0 || cj >= ny || ck >= nz || !wake[ci + nx * (cj + ny * ck)]) break;
      pts.push(px, py, pz);
      const sp = 0.22 + 0.12 * Math.abs(Math.sin(ang * 0.5));
      speed.push(sp);
      if (a) t += Math.hypot(pts[a * 3] - pts[a * 3 - 3], pts[a * 3 + 1] - pts[a * 3 - 2], pts[a * 3 + 2] - pts[a * 3 - 1]) / sp;
      tau.push(t);
    }
    if (pts.length >= 24) out.push({ pts: Float32Array.from(pts), speed: Float32Array.from(speed), tau: Float32Array.from(tau), mirror: true, wake: true });
  }
  return out;
}

function countOf(a) {
  let c = 0;
  for (let i = 0; i < a.length; i++) c += a[i];
  return c;
}

/** Deterministic noise so the seeds do not look like a grid. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Starting points of the lines: a plane well ahead of the nose, dense where the car is.
 * A row down the centreline (the classic smoke wand) plus rows spread across the half width.
 */
export function makeSeeds(bounds, density = 1) {
  const r = rng(7);
  const x = bounds.xmax + 1.35;
  const H = bounds.ymax;
  const W = bounds.zmax;
  const seeds = [];
  // centreline wand: every 6 cm up the profile
  const nWand = Math.round((14 + (H + 0.55) / 0.075) * Math.min(1, density));
  for (let a = 0; a < nWand; a++) {
    const f = (a + 0.5) / nWand;
    seeds.push({ x, y: 0.035 + f * (H + 0.5), z: 0.012, mirror: false });
  }
  // the rest: rows at growing offsets from the centreline
  const nz = Math.max(3, Math.round(8 * density));
  const ny = Math.max(6, Math.round(15 * density));
  for (let c = 0; c < nz; c++) {
    const z = ((c + 0.55) / nz) * (W + 0.5);
    for (let a = 0; a < ny; a++) {
      const f = (a + r() * 0.6) / ny;
      // a little denser low down, where the wheels and the floor are
      seeds.push({ x, y: 0.03 + Math.pow(f, 1.15) * (H + 0.45), z: z + (r() - 0.5) * 0.04, mirror: true });
    }
  }
  return seeds;
}
