import * as THREE from 'three';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';

/**
 * DISPLAY STAND for a printed car: a rounded plinth under the car with the car's
 * name raised on a strip in front of the nose, readable from the front.
 *
 * Print space (collect.js): mm, Z up, +X = the car's nose, +Y = the car's left.
 * Two pieces, so a multi-colour printer can do the letters in another filament:
 * `stand` (the plinth) and `nameplate` (the letters, sunk 0.2 mm into it).
 * The font (MgOpen "helvetiker" bold, from three.js, free licence) is loaded only
 * when a stand is asked for.
 */

let fontPromise = null;
export function loadFont() {
  fontPromise ??= import('three/examples/fonts/helvetiker_bold.typeface.json').then((m) => new FontLoader().parse(m.default ?? m));
  return fontPromise;
}

/** Plinth outline and lettering size for a car with bounds { lo, hi } (mm). */
export function standLayout({ lo, hi }) {
  const L = hi[0] - lo[0];
  const W = hi[1] - lo[1];
  const margin = Math.max(4, 0.05 * L);
  const textH = Math.min(16, Math.max(4, 0.11 * W));
  const strip = textH * 1.9;
  const thick = Math.min(8, Math.max(3, 0.03 * L));
  const top = lo[2] + 0.3; // tyres sink in a little so they fuse with the plinth
  return {
    x0: lo[0] - margin,
    x1: hi[0] + margin + strip,
    y0: lo[1] - margin,
    y1: hi[1] + margin,
    top,
    thick,
    textH,
    textX: hi[0] + margin + strip / 2,
    radius: Math.min(10, margin * 1.4),
  };
}

/**
 * @returns pieces like collect.js makes: [{ key, label, color, order, count, lo, hi, tris }]
 * (`tris` null when `dry`: only the sizes are needed then)
 */
export function buildStand(bounds, name, font, dry = false) {
  const s = standLayout(bounds);
  const out = [];

  const lo = [s.x0, s.y0, s.top - s.thick];
  const hi = [s.x1, s.y1, s.top];
  const stand = { key: 'stand', label: 'Display stand', color: '#1c1d21', order: 50, lo, hi, count: 1, tris: null };
  out.push(stand);
  if (!dry) {
    const r = s.radius;
    const shape = new THREE.Shape();
    shape.moveTo(s.x0 + r, s.y0);
    shape.lineTo(s.x1 - r, s.y0);
    shape.quadraticCurveTo(s.x1, s.y0, s.x1, s.y0 + r);
    shape.lineTo(s.x1, s.y1 - r);
    shape.quadraticCurveTo(s.x1, s.y1, s.x1 - r, s.y1);
    shape.lineTo(s.x0 + r, s.y1);
    shape.quadraticCurveTo(s.x0, s.y1, s.x0, s.y1 - r);
    shape.lineTo(s.x0, s.y0 + r);
    shape.quadraticCurveTo(s.x0, s.y0, s.x0 + r, s.y0);
    const bevel = Math.min(1.2, s.thick * 0.25);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: s.thick - 2 * bevel,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelOffset: -bevel,
      bevelSegments: 2,
      curveSegments: 10,
    });
    geo.translate(0, 0, s.top - s.thick + bevel);
    stand.tris = soup(geo);
    stand.count = stand.tris.length / 9;
  }

  const text = plainText(name);
  if (!text) return out;
  const plate = { key: 'nameplate', label: 'Nameplate', color: '#c9ccd1', order: 51, lo: [...lo], hi: [...hi], count: 1, tris: null };
  out.push(plate);
  if (dry || !font) {
    if (!font && !dry) out.pop();
    return out;
  }
  const depth = Math.max(0.8, s.textH * 0.12);
  const geo = new TextGeometry(text, { font, size: s.textH, depth: depth + 0.2, curveSegments: 5, bevelEnabled: false });
  geo.computeBoundingBox();
  const b = geo.boundingBox;
  // fit the line across the plinth
  const room = (s.y1 - s.y0) * 0.9;
  const width = b.max.x - b.min.x;
  const k = width > room ? room / width : 1;
  geo.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, 0);
  geo.scale(k, k, 1);
  // letters run along +Y (left to right seen from the front), their tops toward the car
  geo.rotateZ(Math.PI / 2);
  geo.translate(s.textX, (s.y0 + s.y1) / 2, s.top - 0.2);
  plate.tris = soup(geo);
  plate.count = plate.tris.length / 9;
  geo.computeBoundingBox();
  plate.lo = geo.boundingBox.min.toArray();
  plate.hi = geo.boundingBox.max.toArray();
  return out;
}

/** The font has plain Latin letters only: strip accents, keep what it can draw. */
function plainText(s) {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[–—]/g, '-')
    .replace(/[^A-Za-z0-9 .,:'&+\-/]/g, '')
    .toUpperCase()
    .trim();
}

function soup(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const out = new Float32Array(g.attributes.position.array);
  geo.dispose();
  g.dispose();
  return out;
}
