import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { cutPanels, components } from '../../src/car/panels.js';

// Authoring view for panel cuts: see panels.html.
const q = new URLSearchParams(location.search);
const W = 1600;
const H = 1200;
const wrap = document.getElementById('wrap');
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H);
renderer.setScissorTest(true);
wrap.append(renderer.domElement);
const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight('#ffffff', '#555566', 2.2));
const sun = new THREE.DirectionalLight('#ffffff', 1.4);
sun.position.set(2, 5, -3);
scene.add(sun);
const sun2 = new THREE.DirectionalLight('#ffffff', 1.0);
sun2.position.set(-2, 3, 4);
scene.add(sun2);

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const PANEL_COLORS = { doorL: '#ff3b3b', doorR: '#ff3b3b', hood: '#3bff6a', trunk: '#3b8cff' };
let manifest;
let buffer;
let model;
let grid;

async function init() {
  manifest = await (await fetch('/cars/manifest.json')).json();
  const car = manifest.cars.find((c) => c.id === q.get('car')) ?? manifest.cars[0];
  const file = q.get('file') ?? (car.fileMobile || car.file);
  buffer = await (await fetch(`/${file}`)).arrayBuffer();
  window.carInfo = car;
  await run(car.runtime?.pivots ?? {});
}

/** Re-load the model, cut it with `pivots`, colour and draw it. Returns stats. */
async function run(pivots, opts = {}) {
  if (model) scene.remove(model);
  const gltf = await loader.parseAsync(buffer.slice(0), '/');
  model = gltf.scene;
  scene.add(model);
  model.updateMatrixWorld(true);
  resolveAuto(model, pivots);
  const t0 = performance.now();
  const made = cutPanels(model, pivots, { loose: /lite/.test(q.get('file') ?? '') });
  const ms = performance.now() - t0;
  const color = opts.color ?? q.get('color') ?? 'panels';
  const hideRest = opts.only ?? false;
  const stats = {};
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.userData.origMat = o.material.name;
    let panel = null;
    for (let p = o.parent; p && p !== model; p = p.parent) if (PANEL_COLORS[p.name] || pivots[p.name]) panel = p.name;
    if (panel) {
      const t = o.geometry.index ? o.geometry.index.count / 3 : 0;
      stats[panel] = (stats[panel] ?? 0) + t;
      const k = `${panel}:${o.material.name}`;
      stats[k] = (stats[k] ?? 0) + t;
    }
    if (color === 'pieces') {
      const g = o.geometry;
      const n = g.attributes.position.count;
      const P = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        P[i * 3] = g.attributes.position.getX(i);
        P[i * 3 + 1] = g.attributes.position.getY(i);
        P[i * 3 + 2] = g.attributes.position.getZ(i);
      }
      const idx = g.index ? g.index.array : Uint32Array.from({ length: n }, (_, i) => i);
      const c = components(idx, n, P);
      const col = new Float32Array(n * 3);
      const tmp = new THREE.Color();
      for (let i = 0; i < n; i++) {
        tmp.setHSL(((c.of[i] * 0.618) % 1 + 1) % 1, 0.65, 0.55);
        col.set([tmp.r, tmp.g, tmp.b], i * 3);
      }
      const ng = g.clone();
      ng.setAttribute('color', new THREE.BufferAttribute(col, 3));
      o.geometry = ng;
      o.material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    } else {
      const c = panel ? PANEL_COLORS[panel] ?? '#ff00ff' : '#9aa0aa';
      o.material = new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide, transparent: !panel && hideRest, opacity: !panel && hideRest ? 0.12 : 1 });
    }
  });
  draw(opts.views);
  return { made, ms: Math.round(ms), tris: stats, resolved: Object.fromEntries(Object.entries(pivots).map(([k, p]) => [k, (p.cut ?? []).map((c) => c.y)])) };
}

/**
 * A lid outline with `y: 'auto'`: its floor is the lowest point of the body skin
 * inside the outline (rays straight down), minus `drop` (default 4 cm), so the lid
 * takes the skin but not what sits deeper in the bay.
 */
function resolveAuto(root, pivots) {
  const ray = new THREE.Raycaster();
  root.updateMatrixWorld(true);
  for (const p of Object.values(pivots)) {
    for (const c of p.cut ?? []) {
      if (c.y !== 'auto' || !c.top) continue;
      const xs = c.top.map((q) => q[0]);
      const zs = c.top.map((q) => q[1]);
      let low = Infinity;
      for (let i = 1; i < 12; i++) {
        for (let j = 1; j < 12; j++) {
          const x = Math.min(...xs) + ((Math.max(...xs) - Math.min(...xs)) * i) / 12;
          const z = Math.min(...zs) + ((Math.max(...zs) - Math.min(...zs)) * j) / 12;
          if (!pointIn(c.top, x, z)) continue;
          ray.set(new THREE.Vector3(x, 5, z), new THREE.Vector3(0, -1, 0));
          const h = ray.intersectObject(root, true).find((q) => q.face && q.object.isMesh);
          if (h) low = Math.min(low, h.point.y);
        }
      }
      c.y = [+(low - (c.drop ?? 0.04)).toFixed(3), 2.5];
      delete c.drop;
    }
  }
}
function pointIn(poly, x, y) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function makeGrid(plane) {
  const pts = [];
  const strong = [];
  const fine = window.region ? 2 : 1;
  for (let a = -30 * fine; a <= 30 * fine; a++) {
    const v = a / (10 * fine);
    const list = a % (5 * fine) === 0 ? strong : pts;
    if (plane === 'xy') list.push(v, -0.2, 0, v, 2, 0, -3, v + 0.0001, 0, 3, v + 0.0001, 0);
    else list.push(v, 0, -1.5, v, 0, 1.5, -3, 0, v, 3, 0, v);
  }
  const g = new THREE.Group();
  const mk = (arr, color, op) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    return new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: op, depthTest: false }));
  };
  g.add(mk(pts, '#ffffff', 0.13), mk(strong, '#ffd36a', 0.45));
  g.renderOrder = 10;
  return g;
}

function draw(views = (q.get('views') ?? 'left,right,top').split(',')) {
  for (const el of wrap.querySelectorAll('.lab,.title')) el.remove();
  const box = new THREE.Box3().setFromObject(model);
  const cells = views.map((_, i) => [0, (i * H) / views.length, W, H / views.length]);
  views.forEach((view, i) => {
    const [x, y, w, h] = cells[i];
    const aspect = w / h;
    const deep = view === 'top' ? box.max.z - box.min.z : box.max.y + 0.3;
    let half = Math.max((box.max.x - box.min.x) / 2, (deep / 2) * aspect) + 0.12;
    let cx = 0;
    const region = window.region; // [x0, x1, a0, a1] zoom (a = y side / z top)
    if (region) {
      half = Math.max((region[1] - region[0]) / 2, ((region[3] - region[2]) / 2) * aspect);
      cx = (region[0] + region[1]) / 2;
    }
    const cam = new THREE.OrthographicCamera(-half, half, half / aspect, -half / aspect, 0.01, 50);
    if (view === 'top') {
      const cz = region ? (region[2] + region[3]) / 2 : 0;
      cam.position.set(cx, 10, cz);
      cam.up.set(0, 0, -1);
      cam.lookAt(cx, 0, cz);
    } else {
      const cy = region ? (region[2] + region[3]) / 2 : (box.max.y - 0.25) / 2;
      cam.position.set(cx, cy, view === 'left' ? -10 : 10);
      cam.lookAt(cx, cy, 0);
    }
    cam.updateMatrixWorld();
    if (grid) scene.remove(grid);
    grid = makeGrid(view === 'top' ? 'xz' : 'xy');
    grid.position.set(0, view === 'top' ? 3 : 0, view === 'left' ? -3 : view === 'right' ? 3 : 0);
    scene.add(grid);
    renderer.setViewport(x, H - y - h, w, h);
    renderer.setScissor(x, H - y - h, w, h);
    renderer.setClearColor(i % 2 ? '#20242c' : '#1a1d24');
    renderer.clear();
    renderer.render(scene, cam);
    const label = (text, wx, wy, wz) => {
      const p = new THREE.Vector3(wx, wy, wz).project(cam);
      const el = document.createElement('div');
      el.className = 'lab';
      el.textContent = text;
      el.style.left = `${x + ((p.x + 1) / 2) * w}px`;
      el.style.top = `${y + ((1 - p.y) / 2) * h}px`;
      wrap.append(el);
    };
    const step = region ? 0.5 : 1;
    for (let a = -25; a <= 25; a += step) {
      const v = a / 10;
      if (a % 5 && view !== 'left' && view !== 'right' && view !== 'top') continue;
      if (view === 'top') {
        label(`${v}`, v, 0, region ? region[2] + 0.02 : box.min.z - 0.05);
        if (Math.abs(v) <= 1.5) label(`z${v}`, region ? region[0] + 0.04 : box.min.x - 0.06, 0, v);
      } else {
        label(`${v}`, v, region ? region[2] + 0.02 : -0.08, 0);
        if (v >= 0 && v <= 1.8) label(`y${v}`, region ? (view === 'left' ? region[1] - 0.04 : region[0] + 0.04) : view === 'left' ? box.max.x + 0.06 : box.min.x - 0.06, v, 0);
      }
    }
    const t = document.createElement('div');
    t.className = 'title';
    t.textContent = `${window.carInfo?.id} · ${view}`;
    t.style.left = `${x + 8}px`;
    t.style.top = `${y + 6}px`;
    wrap.append(t);
  });
  if (grid) scene.remove(grid);
  grid = null;
}

window.run = run;
window.ready = init();

/**
 * Pieces near a point (car space): material, triangle count and bounds of every
 * connected piece with a vertex within `r` metres. For sizing cut outlines.
 */
window.probe = (x, y, z, r = 0.05) => {
  const out = [];
  const v = new THREE.Vector3();
  model.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(model.matrixWorld).invert();
  model.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry;
    const pos = g.attributes.position;
    const n = pos.count;
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    const P = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m);
      P.set([v.x, v.y, v.z], i * 3);
    }
    const idx = g.index ? g.index.array : Uint32Array.from({ length: n }, (_, i) => i);
    const c = components(idx, n, P);
    const hits = new Set();
    for (let i = 0; i < n; i++) {
      if (c.of[i] < 0) continue;
      const d = Math.hypot(P[i * 3] - x, P[i * 3 + 1] - y, P[i * 3 + 2] - z);
      if (d < r) hits.add(c.of[i]);
    }
    for (const h of hits) {
      const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      let cnt = 0;
      for (let i = 0; i < n; i++) {
        if (c.of[i] !== h) continue;
        cnt++;
        for (let k = 0; k < 3; k++) {
          b[k] = Math.min(b[k], P[i * 3 + k]);
          b[k + 3] = Math.max(b[k + 3], P[i * 3 + k]);
        }
      }
      let tris = 0;
      for (let t = 0; t < idx.length; t += 3) if (c.of[idx[t]] === h) tris++;
      out.push({ mat: o.material.name ?? '', origMat: o.userData.origMat, tris, verts: cnt, min: b.slice(0, 3).map((q) => +q.toFixed(3)), max: b.slice(3).map((q) => +q.toFixed(3)) });
    }
  });
  return out.sort((a, b) => b.tris - a.tris);
};

/**
 * First guess for a car: the pieces hit by rays at the door, side window, bonnet
 * and rear deck (car space bounds, so outlines can be drawn around them).
 */
window.survey = () => {
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const wheel = (n) => {
    const g = model.getObjectByName(n);
    return g ? new THREE.Box3().setFromObject(g).getCenter(new THREE.Vector3()) : null;
  };
  const fl = wheel('wheelFL');
  const rl = wheel('wheelRL');
  const fx = fl?.x ?? box.max.x - 1;
  const rx = rl?.x ?? box.min.x + 1;
  const ray = new THREE.Raycaster();
  const hitAt = (o, d) => {
    ray.set(o, d);
    const h = ray.intersectObject(model, true).find((x) => x.face && x.object.isMesh);
    if (!h) return null;
    // a vertex of the face hit: probe() then finds exactly that piece
    return new THREE.Vector3().fromBufferAttribute(h.object.geometry.attributes.position, h.face.a).applyMatrix4(h.object.matrixWorld);
  };
  const midX = fx - (fx - rx) * 0.35;
  const shots = {
    door: hitAt(new THREE.Vector3(midX, 0.55, -5), new THREE.Vector3(0, 0, 1)),
    doorHi: hitAt(new THREE.Vector3(midX, 0.8, -5), new THREE.Vector3(0, 0, 1)),
    window: hitAt(new THREE.Vector3(midX - 0.1, 1.0, -5), new THREE.Vector3(0, 0, 1)),
    hood: hitAt(new THREE.Vector3(fx + 0.15, 5, 0), new THREE.Vector3(0, -1, 0)),
    hood2: hitAt(new THREE.Vector3(fx - 0.15, 5, 0.2), new THREE.Vector3(0, -1, 0)),
    rear: hitAt(new THREE.Vector3(rx + 0.25, 5, 0.1), new THREE.Vector3(0, -1, 0)),
    rear2: hitAt(new THREE.Vector3(rx - 0.2, 5, 0.1), new THREE.Vector3(0, -1, 0)),
  };
  const out = { box: [box.min.toArray(), box.max.toArray()].map((a) => a.map((q) => +q.toFixed(2))), fx: +fx.toFixed(2), rx: +rx.toFixed(2) };
  for (const [k, p] of Object.entries(shots)) {
    if (!p) continue;
    out[k] = { at: p.toArray().map((q) => +q.toFixed(2)), pieces: window.probe(p.x, p.y, p.z, 0.0005).slice(0, 3) };
  }
  return out;
};

/** The piece under a ray from `o` along `d` (car space), see survey(). */
window.hit = (o, d) => {
  const ray = new THREE.Raycaster(new THREE.Vector3(...o), new THREE.Vector3(...d).normalize());
  const h = ray.intersectObject(model, true).find((x) => x.face && x.object.isMesh);
  if (!h) return [];
  const p = new THREE.Vector3().fromBufferAttribute(h.object.geometry.attributes.position, h.face.a).applyMatrix4(h.object.matrixWorld);
  return window.probe(p.x, p.y, p.z, 0.0005).map((r) => ({ ...r, at: h.point.toArray().map((q) => +q.toFixed(2)) }));
};

/**
 * What sits under each lid once it is cut out: rays straight down on a grid inside the
 * lid's bounds, skipping the lid itself. `solid` = share of rays that hit an upward-facing
 * surface within 45 cm of the lid (a modelled engine, tub or trim), the rest look into a void.
 */
window.bays = () => {
  const out = {};
  const ray = new THREE.Raycaster();
  const n = new THREE.Vector3();
  for (const key of ['hood', 'trunk']) {
    const g = model.getObjectByName(key);
    if (!g) continue;
    const own = new Set();
    g.traverse((o) => o.isMesh && own.add(o));
    if (!own.size) continue;
    const box = new THREE.Box3().setFromObject(g);
    let solid = 0;
    let total = 0;
    const mats = {};
    for (let i = 1; i < 8; i++) {
      for (let j = 1; j < 8; j++) {
        const x = box.min.x + ((box.max.x - box.min.x) * (0.1 + (0.8 * i) / 8));
        const z = box.min.z + ((box.max.z - box.min.z) * (0.1 + (0.8 * j) / 8));
        ray.set(new THREE.Vector3(x, 3, z), new THREE.Vector3(0, -1, 0));
        const h = ray.intersectObject(model, true).find((q) => q.face && q.object.isMesh && !own.has(q.object) && q.point.y < box.max.y);
        total++;
        if (!h) continue;
        n.copy(h.face.normal).transformDirection(h.object.matrixWorld);
        if (n.y > 0.2 && h.point.y > box.min.y - 0.45) {
          solid++;
          const m = h.object.userData.origMat ?? h.object.material.name;
          mats[m] = (mats[m] ?? 0) + 1;
        }
      }
    }
    out[key] = { solid: +(solid / total).toFixed(2), box: [box.min.toArray(), box.max.toArray()].map((v) => v.map((q) => +q.toFixed(2))), mats };
  }
  return out;
};
