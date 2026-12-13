import * as THREE from 'three';
import { createGarage } from './garage.js';

/**
 * Luxury garage environment with baked lighting:
 *  - The garage (garage.js) has its lighting painted into its textures and its LED
 *    fixtures as HDR emissive geometry. Nothing in it is a real-time light.
 *  - Image based lighting for the car is captured ONCE from inside that garage
 *    (cube camera at the car → PMREM), so the paint, glass and chrome reflect the
 *    hex light, the strips and the walls you actually see. After that, reflections
 *    and ambient light cost a single texture lookup.
 *  - The floor and turntable are matte Lambert surfaces with no reflections at all.
 *    They are lit by a baked light map plus the key light.
 *  - A canvas-painted contact shadow under the car instead of a real-time shadow map.
 *  - One directional key light whose shadow map is only enabled on high tiers.
 */
const PROBE = new THREE.Vector3(0, 1.0, 0);

export function createEnvironment(renderer, scene, quality, { patch } = {}) {
  const tier = quality?.settings ?? {};
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const garage = createGarage({ texScale: tier.garageTex ?? 1, anisotropy });
  // the room picks up the car's headlights (core/spill.js); patched before the first compile
  if (patch) for (const m of [...garage.shell, garage.floorMat, garage.platformMat, ...garage.furnitureMats]) patch(m);

  const envSize = tier.envSize ?? 256;
  const envTex = bakeEnvironment(renderer, garage.group, envSize, 0.6);
  scene.add(garage.group);
  scene.environment = envTex;
  scene.environmentIntensity = 1.0;

  // Only visible through the cutaway when the camera leaves the room.
  const bg = new THREE.Color('#07080a');
  scene.background = bg;
  // Mist and rain (core/atmosphere.js) fade the room with exponential fog. It is created
  // once, at density 0, and never removed: switching scene.fog on or off changes every
  // shader, and recompiling the whole car on a Pi is a stall worth avoiding.
  scene.fog = new THREE.FogExp2('#0b0d12', 0);

  // Key light ≈ the hex panel above the car (soft, slightly in front).
  const key = new THREE.DirectionalLight(0xffffff, 1.35);
  key.position.set(3, 8, 2);
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  Object.assign(key.shadow.camera, { left: -3.5, right: 3.5, top: 3.5, bottom: -3.5, near: 1, far: 20 });
  scene.add(key);

  const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x16171a, 0.25);
  scene.add(hemi);

  // Baked contact shadow (moves with the car on the ground, fades with the hoist).
  const shadowTex = new THREE.CanvasTexture(paintContactShadow(512));
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(5.6, 2.9),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, toneMapped: false }),
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.003;
  contactShadow.renderOrder = 1;
  contactShadow.name = 'contactShadow';
  contactShadow.raycast = () => {};
  scene.add(contactShadow);

  /**
   * Capture the garage again with whatever tint it has now (core/atmosphere.js calls this
   * after the time of day changed: the paint reflects the room, so the room's reflection
   * must change with it). ~one start-up bake: a few hundred ms on a Pi, so only on a change.
   */
  function rebake(ambient = 0.6) {
    const wasVisible = garage.group.visible;
    garage.group.visible = true;
    const next = bakeEnvironment(renderer, garage.group, envSize, ambient);
    scene.add(garage.group); // the capture scene took it
    garage.group.visible = wasVisible;
    const old = result.envTex;
    result.envTex = scene.environment = next;
    old.dispose();
  }

  const result = {
    envTex,
    rebake,
    key,
    hemi,
    garage: garage.group,
    floor: garage.floor,
    floorTex: garage.tileMap,
    platform: garage.platform,
    contactShadow,
    background: bg,
    // tint handles for core/atmosphere.js
    shell: garage.shell,
    ledMats: garage.ledMats,
    signMat: garage.signMat,
    furnitureMats: garage.furnitureMats,
    floorMat: garage.floorMat,
    platformMat: garage.platformMat,
    lightMapIntensity: garage.lightMapIntensity,
  };
  return result;
}

/**
 * Capture the garage from the car's position into an HDR cube map and pre-filter it
 * (PMREM) for every roughness level. Runs once at start-up.
 */
function bakeEnvironment(renderer, garageGroup, size, ambient) {
  const capture = new THREE.Scene();
  capture.background = new THREE.Color('#050506');
  // The PBR floor and furniture have no environment yet: give them a dim fill.
  capture.add(new THREE.AmbientLight(0xffffff, ambient));
  capture.add(garageGroup);
  const cubeRT = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false });
  const cubeCam = new THREE.CubeCamera(0.05, 60, cubeRT);
  cubeCam.position.copy(PROBE);
  cubeCam.update(renderer, capture);
  capture.remove(garageGroup);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromCubemap(cubeRT.texture).texture;
  pmrem.dispose();
  cubeRT.dispose();
  return envTex;
}

function paintContactShadow(size) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = Math.round(size * (2.9 / 5.6));
  const g = c.getContext('2d');
  const sx = c.width / 5.6;
  const sy = c.height / 2.9;
  const cx = c.width / 2;
  const cy = c.height / 2;
  g.filter = 'blur(18px)';
  g.fillStyle = 'rgba(0,0,0,0.6)';
  roundRect(g, cx - 2.2 * sx, cy - 0.88 * sy, 4.4 * sx, 1.76 * sy, 0.6 * sx);
  g.fill();
  g.filter = 'blur(6px)';
  g.fillStyle = 'rgba(0,0,0,0.75)';
  for (const [x, z] of [[1.35, 0.8], [1.35, -0.8], [-1.35, 0.8], [-1.35, -0.8]]) {
    g.beginPath();
    g.ellipse(cx + x * sx, cy + z * sy, 0.32 * sx, 0.14 * sy, 0, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
