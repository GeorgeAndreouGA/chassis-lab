import * as THREE from 'three';

/**
 * Procedural canvas textures for interior trim. Generated once, on demand, and
 * cached: a 512² texture costs ~1.4 MB of GPU memory with mipmaps.
 */
const cache = new Map();

export function trimTexture(kind) {
  if (cache.has(kind)) return cache.get(kind);
  const painter = { carbon: paintCarbon, aluminium: paintBrushed, wood: paintWood }[kind];
  if (!painter) return null;
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  painter(c.getContext('2d'), 512);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.repeat.set(kind === 'carbon' ? 3 : 1.5, kind === 'carbon' ? 3 : 1.5);
  cache.set(kind, tex);
  return tex;
}

/** Interior trim presets: how the shared `trim` material looks for each option. */
export const TRIMS = {
  carbon: {
    label: 'Carbon', short: 'Carbon',
    color: '#ffffff', metalness: 0.25, roughness: 0.28,
    info: '2×2 twill carbon fibre: woven carbon tows set in epoxy resin. Stiff and light, the weave shows through the lacquer.',
  },
  aluminium: {
    label: 'Aluminium', short: 'Aluminium',
    color: '#ffffff', metalness: 1.0, roughness: 0.32,
    info: 'Brushed aluminium. Abrasive brushing leaves fine parallel scratches that stretch reflections in one direction.',
  },
  wood: {
    label: 'Open-pore wood', short: 'Wood',
    color: '#ffffff', metalness: 0.0, roughness: 0.55,
    info: 'Open-pore walnut veneer: a thin slice of real wood on an aluminium backing, finished with oil instead of a thick lacquer.',
  },
};

// 2×2 twill: each tow passes over two and under two, shifted by one per row.
function paintCarbon(g, size) {
  const n = 16;
  const cell = size / n;
  g.fillStyle = '#0b0c0e';
  g.fillRect(0, 0, size, size);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const horizontal = ((x + y) >> 1) % 2 === 0;
      const x0 = x * cell;
      const y0 = y * cell;
      const grad = horizontal
        ? g.createLinearGradient(x0, y0, x0, y0 + cell)
        : g.createLinearGradient(x0, y0, x0 + cell, y0);
      grad.addColorStop(0, '#16181b');
      grad.addColorStop(0.5, horizontal ? '#3a3e44' : '#2a2d32');
      grad.addColorStop(1, '#121417');
      g.fillStyle = grad;
      g.fillRect(x0 + 0.5, y0 + 0.5, cell - 1, cell - 1);
      // individual filaments
      g.strokeStyle = 'rgba(255,255,255,0.035)';
      g.lineWidth = 1;
      for (let k = 2; k < cell; k += 3) {
        g.beginPath();
        if (horizontal) {
          g.moveTo(x0, y0 + k);
          g.lineTo(x0 + cell, y0 + k);
        } else {
          g.moveTo(x0 + k, y0);
          g.lineTo(x0 + k, y0 + cell);
        }
        g.stroke();
      }
    }
  }
}

function paintBrushed(g, size) {
  g.fillStyle = '#b9bdc3';
  g.fillRect(0, 0, size, size);
  const rnd = mulberry(7);
  for (let i = 0; i < 2600; i++) {
    const y = rnd() * size;
    const l = 0.6 + rnd() * 0.4;
    g.strokeStyle = `rgba(${l > 0.8 ? 255 : 60},${l > 0.8 ? 255 : 64},${l > 0.8 ? 255 : 70},${0.04 + rnd() * 0.07})`;
    g.lineWidth = 0.5 + rnd();
    const x = rnd() * size;
    const len = size * (0.3 + rnd() * 0.9);
    g.beginPath();
    g.moveTo(x - len / 2, y);
    g.lineTo(x + len / 2, y);
    g.stroke();
    // wrap so the texture tiles
    g.beginPath();
    g.moveTo(x - len / 2 + (x < size / 2 ? size : -size), y);
    g.lineTo(x + len / 2 + (x < size / 2 ? size : -size), y);
    g.stroke();
  }
}

function paintWood(g, size) {
  const rnd = mulberry(3);
  // growth rings: wavy bands, periodic in x so the texture tiles
  const img = g.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const t = (x / size) * Math.PI * 2;
      const wave = Math.sin(t * 2 + y * 0.013) * 6 + Math.sin(t * 5 + y * 0.05) * 2;
      const ring = Math.sin((y + wave) * 0.32) * 0.5 + 0.5;
      const fine = Math.sin((y + wave * 1.7) * 1.9) * 0.5 + 0.5;
      const v = ring * 0.65 + fine * 0.35;
      const k = (y * size + x) * 4;
      d[k] = 70 + v * 55;
      d[k + 1] = 42 + v * 34;
      d[k + 2] = 22 + v * 18;
      d[k + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  // open pores
  for (let i = 0; i < 5000; i++) {
    g.fillStyle = `rgba(20,10,5,${0.15 + rnd() * 0.25})`;
    g.fillRect(rnd() * size, rnd() * size, 1 + rnd() * 3, 1);
  }
}

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
