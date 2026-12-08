import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createMaterials } from '../car/materials.js';

/**
 * A car for compare mode: a static model, no doors, mechanicals or audio.
 *
 * Memory: compare shows two cars at once, so it always loads the LIGHT copies
 * (car-mobile.glb, else car-lite.glb), never car.glb. Two light copies are about
 * 1 M triangles and 1024 px textures, less than a single full-detail car in the
 * garage, so the Pi 5 and phones stay inside the budget of the "one car at a time"
 * rule (core/unload.js).
 *
 * The model is placed with its footprint centred on the origin, tyres on y = 0,
 * nose towards +X (the bake already puts it in car space).
 */
const BASE = import.meta.env?.BASE_URL ?? './';
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

const LAMP = { drl: ['#eef4ff', 2.4], tail: ['#ff0800', 0.8], head: ['#f4f8ff', 0] };

export function lightFile(info) {
  return info.fileMobile ?? info.fileLite ?? info.file;
}

export async function loadCompareCar(info, onProgress) {
  const file = lightFile(info);
  const total = info.mobile?.bytes ?? info.baked?.liteBytes ?? 0;
  const gltf = await loader.loadAsync(`${BASE}${file}`, (e) => onProgress?.(e.loaded / (e.total || total || 1)));
  const model = gltf.scene;
  const rt = info.runtime ?? {};
  const M = createMaterials();
  if (rt.paintColor) M.paint.color.set(rt.paintColor);

  const byName = new Map();
  model.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of [o.material].flat()) {
      if (!byName.has(m.name)) byName.set(m.name, new Set());
      byName.get(m.name).add(m);
    }
  });
  // same per-material fixes and shared-material swaps as the garage (car/model.js)
  for (const [name, props] of Object.entries(rt.overrides ?? {})) {
    for (const m of byName.get(name) ?? []) {
      for (const [k, v] of Object.entries(props)) {
        if (m[k]?.isColor) m[k].set(v);
        else m[k] = v;
      }
      m.needsUpdate = true;
    }
  }
  const swap = new Map();
  for (const [key, names] of Object.entries(rt.materials ?? {})) {
    const shared = M[key];
    if (!shared) continue;
    for (const n of names) {
      for (const orig of byName.get(n) ?? []) {
        for (const slot of ['map', 'normalMap', 'aoMap', 'roughnessMap', 'metalnessMap']) {
          if (orig[slot] && !shared[slot]) shared[slot] = orig[slot];
        }
        if (key === 'paint' && !rt.paintColor) M.paint.color.copy(orig.color);
        swap.set(orig, shared);
      }
    }
  }
  // lamps: daytime running lights and tail lights on, like a parked car with the engine running
  for (const [name, roles] of Object.entries(rt.lights ?? {})) {
    const role = roles.find((r) => LAMP[r]);
    if (!role) continue;
    for (const m of byName.get(name) ?? []) {
      m.emissive ??= new THREE.Color();
      m.emissive.set(LAMP[role][0]);
      m.emissiveIntensity = LAMP[role][1];
    }
  }
  model.traverse((o) => {
    if (!o.isMesh) return;
    if (Array.isArray(o.material)) o.material = o.material.map((m) => swap.get(m) ?? m);
    else o.material = swap.get(o.material) ?? o.material;
    o.userData.solid = o.material;
  });

  // footprint centred on the origin, tyres on the floor
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const centre = box.getCenter(new THREE.Vector3());
  model.position.x -= centre.x;
  model.position.z -= centre.z;
  model.position.y -= box.min.y;
  const holder = new THREE.Group();
  holder.name = `compare:${info.id}`;
  holder.add(model);
  holder.updateMatrixWorld(true);

  return { info, holder, model, materials: M, dims: measure(holder, rt), paint: M.paint.color.clone() };
}

/**
 * Size taken from the model itself: overall length, width (body, mirrors included
 * if the model has them) and height, plus wheelbase and track from the wheel
 * groups when the bake tagged them.
 */
function measure(holder, rt) {
  const box = new THREE.Box3().setFromObject(holder);
  const size = box.getSize(new THREE.Vector3());
  const c = {};
  for (const [id, name] of Object.entries(rt.wheels ?? {})) {
    const node = holder.getObjectByName(name);
    if (node) c[id] = new THREE.Box3().setFromObject(node).getCenter(new THREE.Vector3());
  }
  const mid = (a, b) => (a && b ? a.clone().add(b).multiplyScalar(0.5) : null);
  const front = mid(c.FL, c.FR);
  const rear = mid(c.RL, c.RR);
  const wheelbase = front && rear ? Math.abs(front.x - rear.x) : null;
  const track = c.FL && c.FR ? Math.abs(c.FL.z - c.FR.z) : null;
  const plausible = (v, lo, hi) => (v != null && v > lo && v < hi ? v : null);
  return {
    length: size.x,
    width: size.z,
    height: size.y,
    wheelbase: plausible(wheelbase, 1.8, 3.6),
    track: plausible(track, 1.1, 2.0),
    box,
  };
}

/** Swap every mesh between its own material and a shared see-through ghost. */
export function setGhost(car, ghost) {
  car.holder.traverse((o) => {
    if (!o.isMesh) return;
    o.material = ghost ?? o.userData.solid;
  });
}
