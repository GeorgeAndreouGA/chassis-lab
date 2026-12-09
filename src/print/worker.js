import { solidify } from './solid.js';
import { weld, placeOnBed, stl, threeMF, zip, compact, dropDuplicateFaces, splitNonManifold, checkClosed } from './formats.js';
import { MeshoptSimplifier } from 'meshoptimizer';

/**
 * 3D print worker: remeshes and writes the files off the main thread, so the
 * page (and the Pi) stays responsive while a car is turned into a print.
 *
 * in:  { pieces: [{ key, label, color, tris }], opts: { format, solid, voxel, maxVoxels,
 *        whole, base, title, scale, pose } }
 * out: { type: 'progress', f, text } … then { type: 'done', blob, name, stats } or { type: 'error', message }
 */
self.onmessage = async ({ data }) => {
  try {
    const res = await run(data.pieces, data.opts);
    self.postMessage({ type: 'done', ...res });
  } catch (err) {
    console.error(err);
    self.postMessage({ type: 'error', message: err?.message ?? String(err) });
  }
};

const say = (f, text) => self.postMessage({ type: 'progress', f, text });

async function run(pieces, o) {
  const ext = o.format === '3mf' ? '3mf' : 'stl';
  const stats = { triangles: 0, files: 0, voxel: null, size: null, open: 0, over: 0 };

  /** One piece (or the merged car) → indexed mesh, solid or as modelled. */
  const build = async (tris, f0, f1, label) => {
    if (!o.solid) return weld(tris);
    const m = solidify(tris, {
      voxel: o.voxel,
      maxVoxels: o.maxVoxels,
      progress: (f) => say(f0 + (f1 - f0) * 0.8 * f, `${label}: making it solid`),
    });
    stats.voxel = Math.max(stats.voxel ?? 0, m.voxel);
    if (!m.idx.length) return m;
    // flat areas come out of the voxels as millions of tiny triangles: merge them
    // while keeping every point within a few hundredths of a millimetre
    // (well under what a printer resolves)
    say(f0 + (f1 - f0) * 0.85, `${label}: simplifying`);
    await MeshoptSimplifier.ready;
    const [idx] = MeshoptSimplifier.simplify(m.idx, m.pos, 3, 0, Math.min(0.05, m.voxel * 0.15), ['ErrorAbsolute']);
    // where the simplifier squeezed a thin wall flat or pinched two walls together,
    // put the surface right again (slicers would flag those edges)
    const flat = compact({ pos: m.pos, idx: dropDuplicateFaces(idx) });
    let fixed = splitNonManifold(flat);
    if (fixed !== flat) fixed = compact(fixed);
    let c = checkClosed(fixed);
    if (c.open && fixed.idx !== flat.idx) {
      // a pinch the split could not untangle: a pinched edge beats a hole
      fixed = flat;
      c = checkClosed(flat);
    }
    stats.open += c.open;
    stats.over += c.over;
    return { pos: fixed.pos, idx: fixed.idx, voxel: m.voxel };
  };

  const write = async (objects, title) => {
    stats.triangles += objects.reduce((n, m) => n + m.idx.length / 3, 0);
    stats.files++;
    if (ext === 'stl') return [stl(objects, title)];
    return threeMF(objects, { title });
  };

  if (o.whole) {
    let objects;
    if (o.solid) {
      // one closed solid: every piece melted together (wheels held on by the axles)
      const total = pieces.reduce((n, p) => n + p.tris.length, 0);
      const all = new Float32Array(total);
      let at = 0;
      for (const p of pieces) {
        all.set(p.tris, at);
        at += p.tris.length;
        p.tris = null;
      }
      say(0, 'Making the car solid');
      const m = await build(all, 0, 0.85, 'Car');
      objects = [{ ...m, name: o.title, color: pieces.find((p) => p.key === 'body')?.color ?? '#b3121f' }];
    } else {
      objects = pieces.map((p, i) => {
        say((0.85 * i) / pieces.length, `${p.label}: welding`);
        return { ...weld(p.tris), name: p.label, color: p.color };
      });
    }
    stats.size = placeOnBed(objects);
    say(0.88, `Writing ${ext.toUpperCase()}`);
    const data = await write(objects, o.title);
    return { blob: new Blob(data, { type: mime(ext) }), name: `${o.base}.${ext}`, stats };
  }

  // every part: one file per piece, each centred on its own bed, in one zip
  const entries = [];
  const lines = [
    `${o.title} — printable parts`,
    `Scale 1:${o.scale}, millimetres, Z up. Pose: ${o.pose}.`,
    o.solid ? 'Each part is a closed solid (watertight), ready to slice. Flat parts (doors, lids, wheels) are laid flat on the bed.' : 'Parts are the original model surfaces: they may need a repair pass (most slicers do it on import).',
    '',
  ];
  for (const [i, p] of pieces.entries()) {
    const f0 = i / pieces.length;
    const f1 = (i + 1) / pieces.length;
    say(f0 * 0.92, `${p.label} (${i + 1}/${pieces.length})`);
    const m = await build(p.tris, f0 * 0.92, f1 * 0.92, p.label);
    p.tris = null;
    if (!m.idx.length) continue;
    layFlat(m);
    const size = placeOnBed([m]);
    const file = `${String(i + 1).padStart(2, '0')}-${slug(p.label)}.${ext}`;
    const data = await write([{ ...m, name: p.label, color: p.color }], `${o.title} - ${p.label}`);
    entries.push({ name: file, data, store: ext === '3mf' });
    lines.push(`${file}  ${p.label}  ${size.map((v) => v.toFixed(1)).join(' × ')} mm`);
  }
  entries.push({ name: 'README.txt', data: new TextEncoder().encode(lines.join('\n') + '\n') });
  say(0.95, 'Packing the zip');
  const data = await zip(entries);
  return { blob: new Blob(data, { type: 'application/zip' }), name: `${o.base}-parts-${ext}.zip`, stats };
}

/**
 * Turns a part so its thinnest side is its height (a door or a wheel lies flat on
 * the bed instead of standing on its edge): 90° about X or Y, never mirrored.
 */
function layFlat({ pos }) {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      if (pos[i + k] < lo[k]) lo[k] = pos[i + k];
      if (pos[i + k] > hi[k]) hi[k] = pos[i + k];
    }
  }
  const d = hi.map((v, k) => v - lo[k]);
  const thin = d[0] < d[1] ? 0 : 1;
  if (d[thin] > 0.6 * d[2]) return;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    if (thin === 1) {
      pos[i + 1] = -z; // about X: y → z
      pos[i + 2] = y;
    } else {
      pos[i] = -z; // about Y: x → z
      pos[i + 2] = x;
    }
  }
}

function mime(ext) {
  return ext === '3mf' ? 'model/3mf' : 'model/stl';
}

function slug(s) {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
}
