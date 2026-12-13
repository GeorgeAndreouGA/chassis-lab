import { runJob } from './job.js';

/**
 * Aero worker: solves the airflow around a voxelised car off the main thread.
 *
 * in:  { grid: { nx, ny, nz, h, x0, surf, bounds }, opts }
 * out: { type: 'progress', f, text } … then { type: 'done', res } or { type: 'error', message }
 */
self.onmessage = ({ data }) => {
  try {
    const res = runJob(data.grid, data.opts, (f, text) => self.postMessage({ type: 'progress', f, text }));
    const transfer = [res.cp?.buffer, res.top?.buffer, ...res.lines.flatMap((l) => [l.pts.buffer, l.speed.buffer, l.tau.buffer])].filter(Boolean);
    self.postMessage({ type: 'done', res }, transfer);
  } catch (err) {
    console.error(err);
    self.postMessage({ type: 'error', message: err?.message ?? String(err) });
  }
};
