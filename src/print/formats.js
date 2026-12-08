/**
 * File writers for the 3D print export (runs in the print worker):
 * indexed meshes from triangle soups, binary STL, 3MF (with colours), and ZIP.
 * No dependencies; ZIP entries are deflated with the browser's CompressionStream.
 */

/** Triangle soup → indexed mesh (vertices welded on a 1 µm grid). */
export function weld(tris) {
  const nIn = tris.length / 3;
  let size = 1;
  while (size < nIn * 2) size <<= 1;
  const mask = size - 1;
  const table = new Int32Array(size).fill(-1);
  const q = new Int32Array(nIn * 3); // quantized coords of unique vertices
  const pos = new Float32Array(nIn * 3);
  const idx = new Uint32Array(nIn);
  let nv = 0;
  for (let i = 0; i < nIn; i++) {
    const x = Math.round(tris[i * 3] * 1000);
    const y = Math.round(tris[i * 3 + 1] * 1000);
    const z = Math.round(tris[i * 3 + 2] * 1000);
    let hsh = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & mask;
    for (;;) {
      const v = table[hsh];
      if (v < 0) {
        table[hsh] = nv;
        q[nv * 3] = x;
        q[nv * 3 + 1] = y;
        q[nv * 3 + 2] = z;
        pos[nv * 3] = tris[i * 3];
        pos[nv * 3 + 1] = tris[i * 3 + 1];
        pos[nv * 3 + 2] = tris[i * 3 + 2];
        idx[i] = nv++;
        break;
      }
      if (q[v * 3] === x && q[v * 3 + 1] === y && q[v * 3 + 2] === z) {
        idx[i] = v;
        break;
      }
      hsh = (hsh + 1) & mask;
    }
  }
  // drop triangles that collapsed to a line or a point
  let w = 0;
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i], b = idx[i + 1], c = idx[i + 2];
    if (a === b || b === c || a === c) continue;
    idx[w++] = a;
    idx[w++] = b;
    idx[w++] = c;
  }
  return { pos: pos.slice(0, nv * 3), idx: idx.slice(0, w) };
}

/** Drops vertices no triangle uses (after simplification). */
export function compact({ pos, idx }) {
  const map = new Int32Array(pos.length / 3).fill(-1);
  const out = new Float32Array(pos.length);
  const nidx = new Uint32Array(idx.length);
  let nv = 0;
  for (let i = 0; i < idx.length; i++) {
    const v = idx[i];
    if (map[v] < 0) {
      map[v] = nv;
      out[nv * 3] = pos[v * 3];
      out[nv * 3 + 1] = pos[v * 3 + 1];
      out[nv * 3 + 2] = pos[v * 3 + 2];
      nv++;
    }
    nidx[i] = map[v];
  }
  return { pos: out.slice(0, nv * 3), idx: nidx };
}

/** Moves a mesh so it sits on the bed (z = 0) centred on x/y. Returns its size. */
export function placeOnBed(meshes) {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const { pos } of meshes) {
    for (let i = 0; i < pos.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        if (pos[i + k] < lo[k]) lo[k] = pos[i + k];
        if (pos[i + k] > hi[k]) hi[k] = pos[i + k];
      }
    }
  }
  if (lo[0] === Infinity) return [0, 0, 0];
  const shift = [-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]];
  for (const { pos } of meshes) for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) pos[i + k] += shift[k];
  return hi.map((v, k) => v - lo[k]);
}

/** Binary STL of one or more indexed meshes. */
export function stl(meshes, title = 'Chassis Lab') {
  const n = meshes.reduce((s, m) => s + m.idx.length / 3, 0);
  const buf = new ArrayBuffer(84 + n * 50);
  const dv = new DataView(buf);
  const head = new TextEncoder().encode(`${title} - binary STL, millimetres`.slice(0, 79));
  new Uint8Array(buf, 0, 80).set(head);
  dv.setUint32(80, n, true);
  let o = 84;
  for (const { pos, idx } of meshes) {
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
      const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      dv.setFloat32(o, nx, true);
      dv.setFloat32(o + 4, ny, true);
      dv.setFloat32(o + 8, nz, true);
      o += 12;
      for (const p of [a, b, c]) {
        dv.setFloat32(o, pos[p], true);
        dv.setFloat32(o + 4, pos[p + 1], true);
        dv.setFloat32(o + 8, pos[p + 2], true);
        o += 12;
      }
      o += 2; // attribute byte count
    }
  }
  return new Uint8Array(buf);
}

/**
 * 3MF package: one object per mesh, each with its own colour (basematerials), all
 * placed on one build plate. Slicers (Bambu Studio, PrusaSlicer, Cura) open the
 * objects as separate parts, so each can get its own filament.
 * @param objects [{ name, color '#rrggbb', pos, idx }]
 */
export async function threeMF(objects, { title = 'Chassis Lab', designer = 'Chassis Lab' } = {}) {
  const enc = new TextEncoder();
  const parts = [];
  let chunk = '';
  const out = (s) => {
    chunk += s;
    if (chunk.length > 1 << 20) {
      parts.push(enc.encode(chunk));
      chunk = '';
    }
  };
  const esc = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]);
  const num = (v) => {
    const r = Math.round(v * 1000) / 1000;
    return Object.is(r, -0) ? '0' : String(r);
  };
  out('<?xml version="1.0" encoding="UTF-8"?>\n');
  out('<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n');
  out(`<metadata name="Title">${esc(title)}</metadata>\n<metadata name="Designer">${esc(designer)}</metadata>\n<metadata name="Application">Chassis Lab</metadata>\n`);
  out('<resources>\n<basematerials id="1">\n');
  for (const o of objects) out(`<base name="${esc(o.name)}" displaycolor="${(o.color || '#9a9ca1').toUpperCase()}FF"/>\n`);
  out('</basematerials>\n');
  objects.forEach((o, i) => {
    out(`<object id="${i + 2}" type="model" name="${esc(o.name)}" pid="1" pindex="${i}">\n<mesh>\n<vertices>\n`);
    const p = o.pos;
    for (let v = 0; v < p.length; v += 3) out(`<vertex x="${num(p[v])}" y="${num(p[v + 1])}" z="${num(p[v + 2])}"/>\n`);
    out('</vertices>\n<triangles>\n');
    const t = o.idx;
    for (let k = 0; k < t.length; k += 3) out(`<triangle v1="${t[k]}" v2="${t[k + 1]}" v3="${t[k + 2]}"/>\n`);
    out('</triangles>\n</mesh>\n</object>\n');
  });
  out('</resources>\n<build>\n');
  objects.forEach((o, i) => out(`<item objectid="${i + 2}"/>\n`));
  out('</build>\n</model>\n');
  parts.push(enc.encode(chunk));

  return zip([
    {
      name: '[Content_Types].xml',
      data: enc.encode(
        '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>\n',
      ),
    },
    {
      name: '_rels/.rels',
      data: enc.encode(
        '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>\n',
      ),
    },
    { name: '3D/3dmodel.model', data: parts },
  ]);
}

// ---------------------------------------------------------------------------
// ZIP (PKWARE APPNOTE): deflate when the browser can, store otherwise.

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(chunks) {
  let c = 0xffffffff;
  for (const b of chunks) for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function deflate(chunks) {
  if (typeof CompressionStream === 'undefined') return null;
  const stream = new Blob(chunks).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * @param entries [{ name, data: Uint8Array | Uint8Array[], store?: true }]
 * @returns Uint8Array[] (the zip, as parts for a Blob)
 */
export async function zip(entries) {
  const enc = new TextEncoder();
  const out = [];
  const central = [];
  let offset = 0;
  const d = new Date();
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  for (const e of entries) {
    const chunks = [e.data].flat();
    const size = chunks.reduce((s, c) => s + c.length, 0);
    const crc = crc32(chunks);
    const packed = e.store ? null : await deflate(chunks);
    const method = packed && packed.length < size ? 8 : 0;
    const body = method === 8 ? [packed] : chunks;
    const csize = method === 8 ? packed.length : size;
    const name = enc.encode(e.name);
    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, 0x04034b50, true);
    head.setUint16(4, 20, true);
    head.setUint16(6, 0x0800, true); // UTF-8 names
    head.setUint16(8, method, true);
    head.setUint16(10, time, true);
    head.setUint16(12, date, true);
    head.setUint32(14, crc, true);
    head.setUint32(18, csize, true);
    head.setUint32(22, size, true);
    head.setUint16(26, name.length, true);
    head.setUint16(28, 0, true);
    out.push(new Uint8Array(head.buffer), name, ...body);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true);
    cd.setUint16(6, 20, true);
    cd.setUint16(8, 0x0800, true);
    cd.setUint16(10, method, true);
    cd.setUint16(12, time, true);
    cd.setUint16(14, date, true);
    cd.setUint32(16, crc, true);
    cd.setUint32(20, csize, true);
    cd.setUint32(24, size, true);
    cd.setUint16(28, name.length, true);
    cd.setUint32(42, offset, true);
    central.push(new Uint8Array(cd.buffer), name);
    offset += 30 + name.length + csize;
  }
  const cdSize = central.reduce((s, c) => s + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  return [...out, ...central, new Uint8Array(end.buffer)];
}

/** Edges used by exactly one triangle (0 = closed surface) and by more than two (non-manifold). */
export function checkClosed({ idx }) {
  const edges = new Map();
  for (let i = 0; i < idx.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const a = idx[i + k];
      const b = idx[i + ((k + 1) % 3)];
      const key = a < b ? a * 4294967296 + b : b * 4294967296 + a;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  let open = 0;
  let over = 0;
  for (const n of edges.values()) {
    if (n === 1) open++;
    else if (n > 2) over++;
  }
  return { open, over };
}
