import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Luxury garage / showroom backdrop.
 *
 * Built for the Pi 5 budget: ~12 draw calls, no real-time lights of its own.
 *  - Walls and ceiling are unlit (MeshBasicMaterial) with the lighting BAKED into
 *    canvas textures: cove washes, LED strip halos, grazing light on the walnut
 *    slats, ambient occlusion behind the furniture.
 *  - Every LED fixture (hex ceiling grid, wall strips, coves, turntable ring) is one
 *    merged mesh with HDR vertex colours. They are what the car reflects.
 *  - The floor is honed (matte) porcelain tile with a baked lightmap. It is a
 *    Lambert surface on purpose: no specular term and no environment map, so
 *    nothing reflects in it (no floor reflections, by request).
 *
 * Room frame = car frame: +X forward, +Y up, origin at the car's centre on the floor.
 * Every face points into the room, so from outside (zoomed far out, top view)
 * back-face culling turns the nearest walls and the ceiling into a cutaway.
 */
export const ROOM = Object.freeze({ x: 13, z: 10, h: 5.4 });
export const PLATFORM_R = 3.3;

const SIDE_STRIPS = [-11, -3.75, 0, 3.75, 11]; // vertical LED strips on the side walls (x)
const PILLARS = [-7.5, 7.5]; // pillar positions on both side walls (x)
const CABINETS = { x0: 1.0, x1: 6.6, depth: 0.6, height: 0.9 }; // on the -Z wall
const TIRES = { x0: -6.4, x1: -1.6, rows: [1.15, 1.95] }; // display on the +Z wall
const HEX = { x: 4.4, z: 2.9, side: 0.48, y: ROOM.h - 0.3 };
const DOOR = { w: 7, h: 3.6 }; // sectional door on the +X wall
const SIGN = { w: 5.6, h: 0.7, y: 3.35 };
// Matte floor: the baked light map carries the room's light (there is no IBL term).
const FLOOR_LIGHTMAP = 2.6;
const TILE_SHADE = 84; // honed grey porcelain (sRGB 0-255); was darker when the floor was a mirror

// HDR emissive levels (linear). Tone mapping takes them to white; bloom on ultra.
const LED = {
  hex: [9, 9, 9.4],
  ceiling: [6, 6, 6.3],
  wall: [4.5, 4.6, 5],
  cove: [3.2, 3.2, 3.4],
  ring: [2.6, 3.6, 5],
  warm: [3.2, 2.5, 1.8],
  door: [4, 4, 4.3],
};

export function createGarage({ texScale = 1, anisotropy = 4 } = {}) {
  const group = new THREE.Group();
  group.name = 'garage';
  const { x: RX, z: RZ, h: H } = ROOM;
  const tex = (canvas, srgb = true) => {
    const t = new THREE.CanvasTexture(canvas);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = anisotropy;
    return t;
  };
  const px = (m) => Math.max(256, Math.round(m * texScale));
  const unlit = (map) => new THREE.MeshBasicMaterial({ map });
  const noise = noisePattern(256);

  // ---------------- shell ----------------
  const sideTex = [-1, 1].map((side) => tex(paintSideWall(px(2048), noise, side)));
  const wallMinus = plane(2 * RX, H, unlit(sideTex[0]));
  wallMinus.position.set(0, H / 2, -RZ);
  const wallPlus = plane(2 * RX, H, unlit(sideTex[1]));
  wallPlus.rotation.y = Math.PI;
  wallPlus.position.set(0, H / 2, RZ);

  const back = plane(2 * RZ, H, unlit(tex(paintBackWall(px(2048), noise))));
  back.rotation.y = Math.PI / 2;
  back.position.set(-RX, H / 2, 0);

  const front = plane(2 * RZ, H, unlit(tex(paintFrontWall(px(2048), noise))));
  front.rotation.y = -Math.PI / 2;
  front.position.set(RX, H / 2, 0);

  const ceiling = plane(2 * RX, 2 * RZ, unlit(tex(paintCeiling(px(1024), noise))));
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = H;

  for (const m of [wallMinus, wallPlus, back, front, ceiling]) group.add(m);

  // ---------------- floor ----------------
  const tileMap = tex(paintTiles(px(1024), noise));
  tileMap.wrapS = tileMap.wrapT = THREE.RepeatWrapping;
  tileMap.repeat.set((2 * RX) / 4.8, (2 * RZ) / 4.8); // the canvas holds 4 × 4 tiles of 1.2 m
  const lightMap = tex(paintFloorLight(px(1024)));
  const floorMat = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    map: tileMap,
    lightMap,
    lightMapIntensity: FLOOR_LIGHTMAP,
  });
  const floor = plane(2 * RX, 2 * RZ, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.name = 'floor';
  floor.receiveShadow = true;
  group.add(floor);

  // Turntable platform: one matte disc, flush with the floor, turns with the car.
  const platformMat = new THREE.MeshLambertMaterial({
    map: tex(paintPlatform(px(1024))),
    lightMap: tex(paintPlatformLight(256)), // radial, so it is right at any turntable angle
    lightMapIntensity: FLOOR_LIGHTMAP,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const platform = new THREE.Mesh(new THREE.CircleGeometry(PLATFORM_R, 96), platformMat);
  platform.rotation.x = -Math.PI / 2;
  platform.name = 'platform';
  platform.receiveShadow = true;
  group.add(platform);

  // ---------------- LED fixtures ----------------
  // One merged mesh per kind of fixture (7 draw calls), so the atmosphere (core/atmosphere.js)
  // can dim and tint each kind on its own: the ceiling hex stays lit for a spotlight look
  // while the wall strips go out, and so on.
  const groups = Object.fromEntries(['hex', 'ceiling', 'wall', 'cove', 'door', 'warm', 'ring'].map((k) => [k, new QuadBuilder()]));
  buildHexLight(groups.hex);
  for (const z of [-6.4, 6.4]) groups.ceiling.strip([-10.5, H - 0.02, z], [10.5, H - 0.02, z], 0.07, [0, -1, 0], LED.ceiling);
  for (const side of [-1, 1]) {
    const z = side * (RZ - 0.01);
    const n = [0, 0, -side];
    for (const x of SIDE_STRIPS) groups.wall.strip([x, 0.35, z], [x, H - 0.55, z], 0.045, n, LED.wall);
    // floor and ceiling coves
    groups.cove.strip([-RX, 0.1, z], [RX, 0.1, z], 0.025, n, LED.cove);
    groups.cove.strip([-RX, H - 0.32, z], [RX, H - 0.32, z], 0.025, n, LED.cove);
    // pillar channels
    for (const x of PILLARS) {
      const zf = side * (RZ - 0.4 - 0.005);
      groups.wall.strip([x, 0.3, zf], [x, H - 0.45, zf], 0.05, n, LED.wall);
    }
  }
  for (const sx of [-1, 1]) {
    const x = sx * (RX - 0.01);
    const n = [-sx, 0, 0];
    groups.cove.strip([x, 0.1, -RZ], [x, 0.1, RZ], 0.025, n, LED.cove);
    groups.cove.strip([x, H - 0.32, -RZ], [x, H - 0.32, RZ], 0.025, n, LED.cove);
  }
  // door frame on the front wall
  {
    const x = RX - 0.015;
    const n = [-1, 0, 0];
    const w = DOOR.w / 2 + 0.12;
    const top = DOOR.h + 0.12;
    groups.door.strip([x, 0.02, -w], [x, top, -w], 0.04, n, LED.door);
    groups.door.strip([x, 0.02, w], [x, top, w], 0.04, n, LED.door);
    groups.door.strip([x, top, -w], [x, top, w], 0.04, n, LED.door);
  }
  // warm backsplash above the workbench
  groups.warm.strip([CABINETS.x0, CABINETS.height + 0.04, -RZ + 0.012], [CABINETS.x1, CABINETS.height + 0.04, -RZ + 0.012], 0.02, [0, 0, 1], LED.warm);
  // turntable ring
  groups.ring.ring(PLATFORM_R + 0.005, PLATFORM_R + 0.035, 0.0025, 128, LED.ring);
  const ledMats = {};
  for (const [name, builder] of Object.entries(groups)) {
    ledMats[name] = new THREE.MeshBasicMaterial({ vertexColors: true });
    const m = new THREE.Mesh(builder.geometry(), ledMats[name]);
    m.name = name === 'hex' ? 'garageLights' : `garageLights-${name}`;
    group.add(m);
  }

  // ---------------- backlit sign ----------------
  const signMat = new THREE.MeshBasicMaterial({ map: tex(paintSign()), transparent: true, depthWrite: false, color: new THREE.Color(2.4, 2.4, 2.5) });
  const sign = plane(SIGN.w, SIGN.h, signMat);
  sign.rotation.y = Math.PI / 2;
  sign.position.set(-RX + 0.02, SIGN.y, 0);
  group.add(sign);

  // ---------------- furniture ----------------
  const dark = [];
  const metal = [];
  const rubber = [];
  for (const side of [-1, 1]) {
    for (const x of PILLARS) dark.push(box(0.8, H, 0.4, x, H / 2, side * (RZ - 0.2)));
  }
  buildCabinets(dark, metal);
  buildTires(rubber, metal);
  // platform trim ring (static, the disc inside it turns)
  metal.push(ringGeo(PLATFORM_R + 0.035, PLATFORM_R + 0.12, 0.002, 128));

  const furniture = [
    [dark, new THREE.MeshStandardMaterial({ color: '#0b0c0e', roughness: 0.22, metalness: 0.2 })],
    [metal, new THREE.MeshStandardMaterial({ color: '#c3c7cc', roughness: 0.3, metalness: 1 })],
    [rubber, new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.85, metalness: 0 })],
  ];
  const furnitureMats = furniture.map(([, mat]) => mat);
  for (const [geos, mat] of furniture) {
    const m = new THREE.Mesh(mergeGeometries(geos.map(nonIndexed)), mat);
    m.receiveShadow = true;
    group.add(m);
  }

  // Nothing in the garage is pickable or casts real-time shadows on the car.
  group.traverse((o) => {
    if (o.isMesh) {
      o.raycast = () => {};
      o.castShadow = false;
      o.matrixAutoUpdate = o === platform;
      o.updateMatrix();
    }
  });

  // Handles for core/atmosphere.js: it tints these to change the time of day. Every material
  // here is baked or emissive, so a colour multiplier is a complete relighting of the room.
  const shell = [wallMinus, wallPlus, back, front, ceiling].map((m) => m.material);
  return { group, floor, platform, floorMat, platformMat, tileMap, shell, ledMats, signMat, furnitureMats, lightMapIntensity: FLOOR_LIGHTMAP };
}

// ====================================================================== geometry

function plane(w, h, material) {
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
}

function box(w, h, d, x, y, z) {
  return new THREE.BoxGeometry(w, h, d).translate(x, y, z);
}

function nonIndexed(g) {
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k);
  return n;
}

function ringGeo(r0, r1, y, segs) {
  return new THREE.RingGeometry(r0, r1, segs).rotateX(-Math.PI / 2).translate(0, y, 0);
}

/** Collects coloured quads/rings into one non-indexed geometry with HDR vertex colours. */
class QuadBuilder {
  pos = [];
  nor = [];
  col = [];

  quad(a, b, c, d, n, color) {
    const A = new THREE.Vector3(...a);
    const e1 = new THREE.Vector3(...b).sub(A);
    const e2 = new THREE.Vector3(...c).sub(A);
    const flip = e1.cross(e2).dot(new THREE.Vector3(...n)) < 0;
    const tris = flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d];
    for (const p of tris) {
      this.pos.push(...p);
      this.nor.push(...n);
      this.col.push(...color);
    }
  }

  /** Flat strip of `width` from a to b lying on a surface with normal n. */
  strip(a, b, width, n, color) {
    const A = new THREE.Vector3(...a);
    const B = new THREE.Vector3(...b);
    const side = new THREE.Vector3(...n).cross(B.clone().sub(A)).normalize().multiplyScalar(width / 2);
    const p = (v, s) => v.clone().addScaledVector(side, s).toArray();
    this.quad(p(A, -1), p(B, -1), p(B, 1), p(A, 1), n, color);
  }

  ring(r0, r1, y, segs, color) {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const P = (r, a) => [Math.cos(a) * r, y, Math.sin(a) * r];
      this.quad(P(r0, a0), P(r1, a0), P(r1, a1), P(r0, a1), [0, 1, 0], color);
    }
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}

/** Hexagonal LED grid over the car with a rectangular frame (classic detailing-studio light). */
function buildHexLight(led) {
  const { x: hx, z: hz, side: s, y } = HEX;
  const down = [0, -1, 0];
  const w = 0.042;
  const seen = new Set();
  const dx = 1.5 * s;
  const dz = Math.sqrt(3) * s;
  for (let i = -Math.ceil(hx / dx); i <= Math.ceil(hx / dx); i++) {
    for (let j = -Math.ceil(hz / dz) - 1; j <= Math.ceil(hz / dz) + 1; j++) {
      const cx = i * dx;
      const cz = j * dz + (Math.abs(i) % 2 ? dz / 2 : 0);
      if (Math.abs(cx) + s > hx + 1e-6 || Math.abs(cz) + dz / 2 > hz + 1e-6) continue;
      for (let k = 0; k < 6; k++) {
        const a0 = (k / 6) * Math.PI * 2;
        const a1 = ((k + 1) / 6) * Math.PI * 2;
        const p0 = [cx + Math.cos(a0) * s, y, cz + Math.sin(a0) * s];
        const p1 = [cx + Math.cos(a1) * s, y, cz + Math.sin(a1) * s];
        const key = [(p0[0] + p1[0]) / 2, (p0[2] + p1[2]) / 2].map((v) => v.toFixed(3)).join();
        if (seen.has(key)) continue;
        seen.add(key);
        led.strip(p0, p1, w, down, LED.hex);
      }
    }
  }
  // frame around the grid
  const fx = hx + 0.35;
  const fz = hz + 0.35;
  const c = [
    [-fx, y, -fz],
    [fx, y, -fz],
    [fx, y, fz],
    [-fx, y, fz],
  ];
  for (let k = 0; k < 4; k++) led.strip(c[k], c[(k + 1) % 4], 0.06, down, LED.hex);
}

function buildCabinets(dark, metal) {
  const { x0, x1, depth, height } = CABINETS;
  const z = -ROOM.z;
  const units = Math.round((x1 - x0) / 0.8);
  const uw = (x1 - x0) / units;
  // carcass + recessed plinth
  dark.push(box(x1 - x0, height - 0.1, depth - 0.02, (x0 + x1) / 2, 0.1 + (height - 0.1) / 2, z + depth / 2 - 0.01));
  dark.push(box(x1 - x0, 0.1, depth - 0.08, (x0 + x1) / 2, 0.05, z + depth / 2 - 0.04));
  // drawer fronts with gaps, and bar handles
  const rows = [0.13, 0.37, 0.61];
  const dh = 0.22;
  for (let u = 0; u < units; u++) {
    const cx = x0 + uw * (u + 0.5);
    for (const y0 of rows) {
      dark.push(box(uw - 0.008, dh, 0.02, cx, y0 + dh / 2, z + depth + 0.0));
      metal.push(box(uw * 0.55, 0.014, 0.022, cx, y0 + dh - 0.035, z + depth + 0.022));
    }
  }
  // brushed stainless worktop
  metal.push(box(x1 - x0 + 0.04, 0.04, depth + 0.04, (x0 + x1) / 2, height - 0.02, z + depth / 2 + 0.01));
}

function buildTires(rubber, metal) {
  const { x0, x1, rows } = TIRES;
  const n = 4;
  const z = ROOM.z - 0.14;
  for (const y of rows.map((r) => r + 0.3)) {
    for (let i = 0; i < n; i++) {
      const x = x0 + ((x1 - x0) * (i + 0.5)) / n;
      rubber.push(new THREE.TorusGeometry(0.27, 0.1, 10, 36).scale(1, 1, 1.15).translate(x, y, z));
      metal.push(new THREE.CircleGeometry(0.19, 32).rotateY(Math.PI).translate(x, y, z - 0.04));
      metal.push(box(0.05, 0.05, 0.12, x, y + 0.38, ROOM.z - 0.06));
    }
  }
}

// ====================================================================== baked textures
// Each painter works in metres → pixels. Walls: canvas top = top of the wall.

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** Tileable grain used to break up the flat paint (drawn as a pattern, cheap). */
function noisePattern(size) {
  const c = canvas(size, size);
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  let seed = 1337;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 128 + (rnd() - 0.5) * 255;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

function grain(g, noise, alpha) {
  g.save();
  g.globalAlpha = alpha;
  g.globalCompositeOperation = 'overlay';
  g.fillStyle = g.createPattern(noise, 'repeat');
  g.fillRect(0, 0, g.canvas.width, g.canvas.height);
  g.restore();
}

/** Additive elliptical glow centred at (x, y) px with radii rx, ry. */
function glow(g, x, y, rx, ry, rgb, a) {
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.translate(x, y);
  g.scale(1, ry / rx);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx);
  gr.addColorStop(0, `rgba(${rgb},${a})`);
  gr.addColorStop(0.35, `rgba(${rgb},${a * 0.45})`);
  gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr;
  g.fillRect(-rx, -rx, 2 * rx, 2 * rx);
  g.restore();
}

/** Additive linear band: from y0 (full) to y1 (zero). */
function band(g, y0, y1, rgb, a, x0 = 0, x1 = g.canvas.width) {
  g.save();
  g.globalCompositeOperation = 'lighter';
  const gr = g.createLinearGradient(0, y0, 0, y1);
  gr.addColorStop(0, `rgba(${rgb},${a})`);
  gr.addColorStop(0.25, `rgba(${rgb},${a * 0.4})`);
  gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr;
  g.fillRect(x0, Math.min(y0, y1), x1 - x0, Math.abs(y1 - y0));
  g.restore();
}

/** Soft dark patch (ambient occlusion). */
function shade(g, x, y, w, h, blur, a) {
  g.save();
  g.filter = `blur(${blur}px)`;
  g.fillStyle = `rgba(0,0,0,${a})`;
  g.fillRect(x, y, w, h);
  g.restore();
}

const COOL = '205,218,255';
const WHITE = '235,238,245';
const WARM = '255,196,140';

function panelWall(g, W, H, ppm, noise) {
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#131417');
  grad.addColorStop(0.5, '#1b1d21');
  grad.addColorStop(1, '#16171a');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  grain(g, noise, 0.05);
  // large-format panels 1.25 m wide, two rows, 4 mm shadow gaps with a lit lower lip
  g.lineWidth = Math.max(1, ppm * 0.006);
  for (let x = 0; x < W; x += 1.25 * ppm) {
    g.fillStyle = 'rgba(5,6,8,0.9)';
    g.fillRect(x, 0, g.lineWidth, H);
    g.fillStyle = 'rgba(70,74,82,0.25)';
    g.fillRect(x + g.lineWidth, 0, 1, H);
  }
  for (const y of [0.15, 2.7]) {
    const py = H - y * ppm;
    g.fillStyle = 'rgba(5,6,8,0.9)';
    g.fillRect(0, py, W, g.lineWidth);
    g.fillStyle = 'rgba(70,74,82,0.25)';
    g.fillRect(0, py + g.lineWidth, W, 1);
  }
  // black recessed skirting
  g.fillStyle = '#08090a';
  g.fillRect(0, H - 0.15 * ppm, W, 0.15 * ppm);
}

function paintSideWall(width, noise, side) {
  const { x: RX, h: RH } = ROOM;
  const L = 2 * RX;
  const ppm = width / L;
  const c = canvas(width, RH * ppm);
  const g = c.getContext('2d');
  const W = c.width;
  const H = c.height;
  const X = (x) => (side < 0 ? x + RX : RX - x) * ppm; // world x → px
  const Y = (y) => H - y * ppm;
  panelWall(g, W, H, ppm, noise);

  // pillars and furniture occlude the ambient light
  for (const x of PILLARS) shade(g, X(x) - 0.75 * ppm, 0, 1.5 * ppm, H, 0.35 * ppm, 0.45);
  if (side < 0) shade(g, X(CABINETS.x0), Y(CABINETS.height + 0.05), X(CABINETS.x1) - X(CABINETS.x0), 0.95 * ppm, 0.08 * ppm, 0.6);
  if (side > 0) {
    for (const r of TIRES.rows) shade(g, X(TIRES.x1), Y(r + 0.75), X(TIRES.x0) - X(TIRES.x1), 0.7 * ppm, 0.12 * ppm, 0.35);
  }

  // baked light: coves, strip halos, bounce from the hex panel
  band(g, Y(0.1), Y(1.4), COOL, 0.28);
  band(g, Y(RH - 0.32), Y(RH - 1.9), COOL, 0.24);
  band(g, Y(RH - 0.32), Y(RH), COOL, 0.3);
  for (const x of SIDE_STRIPS) glow(g, X(x), Y(RH / 2 - 0.1), 0.85 * ppm, 2.6 * ppm, COOL, 0.32);
  glow(g, X(0), Y(RH * 0.75), 6 * ppm, 2.2 * ppm, WHITE, 0.07);
  if (side < 0) glow(g, (X(CABINETS.x0) + X(CABINETS.x1)) / 2, Y(CABINETS.height + 0.2), 3.4 * ppm, 0.45 * ppm, WARM, 0.35);
  grain(g, noise, 0.03);
  return c;
}

function paintBackWall(width, noise) {
  const { z: RZ, h: RH } = ROOM;
  const L = 2 * RZ;
  const ppm = width / L;
  const c = canvas(width, RH * ppm);
  const g = c.getContext('2d');
  const W = c.width;
  const H = c.height;
  const Y = (y) => H - y * ppm;
  // vertical walnut slats, 70 mm with 18 mm shadow gaps
  g.fillStyle = '#050403';
  g.fillRect(0, 0, W, H);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const slat = 0.07 * ppm;
  const gap = 0.018 * ppm;
  for (let x = 0; x < W; x += slat + gap) {
    const k = 0.85 + rnd() * 0.3;
    const r = Math.round(58 * k);
    const gg = Math.round(38 * k);
    const b = Math.round(26 * k);
    g.fillStyle = `rgb(${r},${gg},${b})`;
    g.fillRect(x, 0, slat, H);
    // grain lines
    g.globalAlpha = 0.18;
    for (let i = 0; i < 3; i++) {
      g.fillStyle = rnd() > 0.5 ? '#1e130b' : '#6a4a32';
      g.fillRect(x + rnd() * slat, 0, Math.max(1, slat * 0.06), H);
    }
    g.globalAlpha = 1;
    // rounded edge: lit left edge, dark right edge
    g.fillStyle = 'rgba(255,220,180,0.10)';
    g.fillRect(x, 0, Math.max(1, slat * 0.12), H);
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(x + slat * 0.85, 0, slat * 0.15, H);
  }
  grain(g, noise, 0.06);
  // grazing light from the ceiling cove (strong at the top, fades down the slats)
  const shadeDown = g.createLinearGradient(0, 0, 0, H);
  shadeDown.addColorStop(0, 'rgba(0,0,0,0)');
  shadeDown.addColorStop(0.6, 'rgba(0,0,0,0.45)');
  shadeDown.addColorStop(1, 'rgba(0,0,0,0.25)');
  g.fillStyle = shadeDown;
  g.fillRect(0, 0, W, H);
  band(g, Y(RH - 0.32), Y(RH - 2.6), WARM, 0.34);
  band(g, Y(0.1), Y(1.1), COOL, 0.22);
  // halo behind the backlit sign
  glow(g, W / 2, Y(SIGN.y), SIGN.w * 0.75 * ppm, 0.9 * ppm, WHITE, 0.3);
  // black skirting
  g.fillStyle = '#060606';
  g.fillRect(0, H - 0.12 * ppm, W, 0.12 * ppm);
  return c;
}

function paintFrontWall(width, noise) {
  const { z: RZ, h: RH } = ROOM;
  const L = 2 * RZ;
  const ppm = width / L;
  const c = canvas(width, RH * ppm);
  const g = c.getContext('2d');
  const W = c.width;
  const H = c.height;
  const Y = (y) => H - y * ppm;
  panelWall(g, W, H, ppm, noise);
  // sectional door: 6 brushed dark-metal sections with grooves
  const dx = W / 2 - (DOOR.w / 2) * ppm;
  const dw = DOOR.w * ppm;
  const dh = DOOR.h * ppm;
  const sections = 6;
  for (let i = 0; i < sections; i++) {
    const y0 = H - dh + (dh / sections) * i;
    const gr = g.createLinearGradient(0, y0, 0, y0 + dh / sections);
    gr.addColorStop(0, '#2b2e33');
    gr.addColorStop(0.5, '#202226');
    gr.addColorStop(1, '#17181b');
    g.fillStyle = gr;
    g.fillRect(dx, y0, dw, dh / sections);
    g.fillStyle = 'rgba(0,0,0,0.8)';
    g.fillRect(dx, y0, dw, Math.max(1, 0.01 * ppm));
    // horizontal ribs
    g.fillStyle = 'rgba(255,255,255,0.035)';
    for (let r = 1; r < 4; r++) g.fillRect(dx, y0 + (dh / sections) * (r / 4), dw, 1);
  }
  // brushed streaks
  g.save();
  g.beginPath();
  g.rect(dx, H - dh, dw, dh);
  g.clip();
  g.globalAlpha = 0.05;
  g.scale(8, 1);
  g.fillStyle = g.createPattern(noise, 'repeat');
  g.fillRect(dx / 8, H - dh, dw / 8, dh);
  g.restore();
  // door window band
  g.fillStyle = 'rgba(6,8,12,0.9)';
  for (let i = 0; i < 8; i++) {
    const w = dw / 8;
    g.fillRect(dx + w * i + w * 0.12, H - dh + (dh / sections) * 1.25, w * 0.76, (dh / sections) * 0.5);
  }
  // light from the frame strips and the coves
  glow(g, dx, Y(DOOR.h / 2), 0.7 * ppm, 2.4 * ppm, COOL, 0.3);
  glow(g, dx + dw, Y(DOOR.h / 2), 0.7 * ppm, 2.4 * ppm, COOL, 0.3);
  glow(g, W / 2, Y(DOOR.h + 0.12), (DOOR.w / 2) * ppm, 0.6 * ppm, COOL, 0.25);
  band(g, Y(0.1), Y(1.2), COOL, 0.24);
  band(g, Y(RH - 0.32), Y(RH - 1.8), COOL, 0.22);
  band(g, Y(RH - 0.32), Y(RH), COOL, 0.3);
  return c;
}

function paintCeiling(width, noise) {
  const { x: RX, z: RZ } = ROOM;
  const ppm = width / (2 * RX);
  const c = canvas(width, 2 * RZ * ppm);
  const g = c.getContext('2d');
  const W = c.width;
  const H = c.height;
  const X = (x) => (x + RX) * ppm;
  const Z = (z) => (RZ - z) * ppm; // ceiling: canvas top = +Z
  g.fillStyle = '#0e0f11';
  g.fillRect(0, 0, W, H);
  grain(g, noise, 0.05);
  // acoustic panel grid, 2 m
  g.fillStyle = 'rgba(0,0,0,0.6)';
  for (let x = -RX; x <= RX; x += 2) g.fillRect(X(x), 0, 1, H);
  for (let z = -RZ; z <= RZ; z += 2) g.fillRect(0, Z(z), W, 1);
  // bounce light around the fixtures
  glow(g, X(0), Z(0), (HEX.x + 2.5) * ppm, (HEX.z + 2.5) * ppm, WHITE, 0.16);
  for (const z of [-6.4, 6.4]) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    const gr = g.createLinearGradient(0, Z(z) - 0.9 * ppm, 0, Z(z) + 0.9 * ppm);
    gr.addColorStop(0, `rgba(${WHITE},0)`);
    gr.addColorStop(0.5, `rgba(${WHITE},0.22)`);
    gr.addColorStop(1, `rgba(${WHITE},0)`);
    g.fillStyle = gr;
    g.fillRect(X(-10.5), Z(z) - 0.9 * ppm, X(10.5) - X(-10.5), 1.8 * ppm);
    g.restore();
  }
  // cove glow along the edges
  for (const [x, y, w, h] of [
    [0, 0, W, 0.8 * ppm],
    [0, H - 0.8 * ppm, W, 0.8 * ppm],
  ]) {
    band(g, y < H / 2 ? 0 : H, y < H / 2 ? h : H - h, COOL, 0.22, x, x + w);
  }
  return c;
}

/** Polished large-format porcelain: 4 × 4 tiles of 1.2 m, subtle stone veining. */
function paintTiles(size, noise) {
  const c = canvas(size, size);
  const g = c.getContext('2d');
  const t = size / 4;
  let seed = 99;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      const v = TILE_SHADE + (rnd() - 0.5) * 7;
      g.fillStyle = `rgb(${v},${v + 1},${v + 4})`;
      g.fillRect(i * t, j * t, t, t);
      // veining
      g.save();
      g.beginPath();
      g.rect(i * t, j * t, t, t);
      g.clip();
      for (let k = 0; k < 5; k++) {
        g.strokeStyle = `rgba(${rnd() > 0.5 ? '120,124,132' : '18,19,22'},${0.06 + rnd() * 0.06})`;
        g.lineWidth = 0.6 + rnd() * 1.6;
        g.beginPath();
        const x0 = i * t + rnd() * t;
        g.moveTo(x0, j * t);
        g.bezierCurveTo(i * t + rnd() * t, j * t + t * 0.3, i * t + rnd() * t, j * t + t * 0.7, x0 + (rnd() - 0.5) * t, j * t + t);
        g.stroke();
      }
      g.restore();
    }
  }
  grain(g, noise, 0.06);
  // grout lines (≈ 3 mm)
  const gw = Math.max(1.5, t * 0.0035);
  g.fillStyle = '#121315';
  for (let k = 0; k < 4; k++) {
    g.fillRect(k * t - gw / 2, 0, gw, size);
    g.fillRect(0, k * t - gw / 2, size, gw);
  }
  g.fillRect(size - gw / 2, 0, gw, size);
  g.fillRect(0, size - gw / 2, size, gw);
  return c;
}

/** Baked irradiance on the floor: fixtures above, coves at the walls, the LED ring. */
function paintFloorLight(width) {
  const { x: RX, z: RZ } = ROOM;
  const ppm = width / (2 * RX);
  const c = canvas(width, 2 * RZ * ppm);
  const g = c.getContext('2d');
  const W = c.width;
  const H = c.height;
  const X = (x) => (x + RX) * ppm;
  const Z = (z) => (z + RZ) * ppm; // floor: canvas top = -Z
  g.fillStyle = 'rgb(46,47,52)';
  g.fillRect(0, 0, W, H);
  glow(g, X(0), Z(0), (HEX.x + 4) * ppm, (HEX.z + 4) * ppm, WHITE, 0.55);
  for (const z of [-6.4, 6.4]) glow(g, X(0), Z(z), 11 * ppm, 1.6 * ppm, WHITE, 0.22);
  // coves
  const edge = 1.3 * ppm;
  for (const [x0, y0, x1, y1] of [
    [0, 0, 0, edge],
    [0, H, 0, H - edge],
  ]) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    const gr = g.createLinearGradient(x0, y0, x1, y1);
    gr.addColorStop(0, `rgba(${COOL},0.35)`);
    gr.addColorStop(1, `rgba(${COOL},0)`);
    g.fillStyle = gr;
    g.fillRect(0, Math.min(y0, y1), W, edge);
    g.restore();
  }
  for (const [x0, x1] of [
    [0, edge],
    [W, W - edge],
  ]) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    const gr = g.createLinearGradient(x0, 0, x1, 0);
    gr.addColorStop(0, `rgba(${COOL},0.35)`);
    gr.addColorStop(1, `rgba(${COOL},0)`);
    g.fillStyle = gr;
    g.fillRect(Math.min(x0, x1), 0, edge, H);
    g.restore();
  }
  // strip pools at the walls
  for (const x of SIDE_STRIPS) {
    glow(g, X(x), Z(-RZ), 1.1 * ppm, 0.9 * ppm, COOL, 0.3);
    glow(g, X(x), Z(RZ), 1.1 * ppm, 0.9 * ppm, COOL, 0.3);
  }
  // turntable LED ring
  g.save();
  g.globalCompositeOperation = 'lighter';
  const ring = g.createRadialGradient(X(0), Z(0), (PLATFORM_R - 0.5) * ppm, X(0), Z(0), (PLATFORM_R + 0.9) * ppm);
  ring.addColorStop(0, 'rgba(120,170,255,0)');
  ring.addColorStop(0.36, 'rgba(120,170,255,0.45)');
  ring.addColorStop(1, 'rgba(120,170,255,0)');
  g.fillStyle = ring;
  g.fillRect(0, 0, W, H);
  g.restore();
  // occlusion under the furniture and at the pillars
  shade(g, X(CABINETS.x0) - 0.1 * ppm, Z(-RZ) - 0.2 * ppm, X(CABINETS.x1) - X(CABINETS.x0) + 0.2 * ppm, (CABINETS.depth + 0.3) * ppm, 0.15 * ppm, 0.6);
  for (const x of PILLARS) {
    shade(g, X(x) - 0.55 * ppm, Z(-RZ) - 0.2 * ppm, 1.1 * ppm, 0.8 * ppm, 0.15 * ppm, 0.5);
    shade(g, X(x) - 0.55 * ppm, Z(RZ) - 0.6 * ppm, 1.1 * ppm, 0.8 * ppm, 0.15 * ppm, 0.5);
  }
  return c;
}

/** Turntable top: dark lacquer with 12 radial joints and a fine centre rosette. */
/** Baked light on the turntable disc: the hex light right above it (matches the floor's centre). */
function paintPlatformLight(size) {
  const c = canvas(size, size);
  const g = c.getContext('2d');
  const r = size / 2;
  const gr = g.createRadialGradient(r, r, 0, r, r, r);
  gr.addColorStop(0, 'rgb(150,150,156)');
  gr.addColorStop(0.7, 'rgb(130,131,138)');
  gr.addColorStop(1, 'rgb(112,113,120)');
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  return c;
}

function paintPlatform(size) {
  const c = canvas(size, size);
  const g = c.getContext('2d');
  const r = size / 2;
  g.fillStyle = '#3e4046';
  g.fillRect(0, 0, size, size);
  const gr = g.createRadialGradient(r, r, 0, r, r, r);
  gr.addColorStop(0, '#4c4e55');
  gr.addColorStop(1, '#3b3d43');
  g.fillStyle = gr;
  g.beginPath();
  g.arc(r, r, r, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.85)';
  g.lineWidth = Math.max(1.5, size * 0.0018);
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    g.beginPath();
    g.moveTo(r + Math.cos(a) * r * 0.3, r + Math.sin(a) * r * 0.3);
    g.lineTo(r + Math.cos(a) * r, r + Math.sin(a) * r);
    g.stroke();
  }
  for (const k of [0.3, 0.985]) {
    g.beginPath();
    g.arc(r, r, r * k, 0, Math.PI * 2);
    g.stroke();
  }
  g.strokeStyle = 'rgba(160,170,185,0.12)';
  g.lineWidth = 1;
  for (let k = 0.05; k < 0.3; k += 0.025) {
    g.beginPath();
    g.arc(r, r, r * k, 0, Math.PI * 2);
    g.stroke();
  }
  return c;
}

function paintSign() {
  const c = canvas(2048, 256);
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '300 132px "Helvetica Neue", "Segoe UI", Arial, sans-serif';
  if ('letterSpacing' in g) g.letterSpacing = '42px';
  g.fillText('CHASSIS LAB', 1024 + 21, 112);
  g.fillRect(1024 - 260, 214, 520, 4);
  return c;
}
