import { runJob } from './job.js';

/**
 * Runs the airflow job in a worker (src/aero/worker.js), so the page keeps
 * responding while the Pi works it out. If workers are unavailable the same code
 * runs on the main thread. `onProgress(f, text)` gets 0..1 and a short label.
 * Returns { cancel, promise }.
 */
export function computeAero(grid, opts, onProgress) {
  let worker = null;
  let dead = false;
  const promise = new Promise((resolve, reject) => {
    try {
      worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    } catch {
      worker = null;
    }
    if (!worker) {
      // no workers: let the page paint the progress label first, then do it in one go
      setTimeout(() => {
        try {
          resolve(runJob(grid, opts, onProgress));
        } catch (e) {
          reject(e);
        }
      }, 30);
      return;
    }
    worker.onmessage = ({ data }) => {
      if (dead) return;
      if (data.type === 'progress') onProgress?.(data.f, data.text);
      else if (data.type === 'done') {
        worker.terminate();
        resolve(data.res);
      } else if (data.type === 'error') {
        worker.terminate();
        reject(new Error(data.message));
      }
    };
    worker.onerror = (e) => {
      if (dead) return;
      worker?.terminate();
      reject(new Error(e.message || 'aero worker failed'));
    };
    // the surface grid is copied once: the car's own copy stays valid for a retry
    worker.postMessage({ grid, opts });
  });
  return {
    promise,
    cancel() {
      dead = true;
      worker?.terminate();
    },
  };
}
