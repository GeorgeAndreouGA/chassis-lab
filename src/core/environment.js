import * as THREE from 'three';
import { createGarage, ROOM } from './garage.js';
import { createFloorReflection } from './floorReflection.js';

/**
 * Luxury garage environment with baked lighting:
 *  - The garage (garage.js) has its lighting painted into its textures and its LED
 *    fixtures as HDR emissive geometry. Nothing in it is a real-time light.
 *  - Image based lighting for the car is captured ONCE from inside that garage
 *    (cube camera at the car → PMREM), so the paint, glass and chrome reflect the
 *    hex light, the strips and the walls you actually see. After that, reflections
 *    and ambient light cost a single texture lookup.
 *  - The polished floor uses the same capture, box-projected onto the room, plus an
 *    optional planar mirror of the car on tiers that can afford it.
 *  - A canvas-painted contact shadow under the car instead of a real-time shadow map.
 *  - One directional key light whose shadow map is only enabled on high tiers.
 */
const PROBE = new THREE.Vector3(0, 1.0, 0);

export function createEnvironment(renderer, scene, quality) {
  const tier = quality?.settings ?? {};
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const garage = createGarage({ texScale: tier.garageTex ?? 1, anisotropy });

  const reflection = createFloorReflection(renderer, {
    boxMin: new THREE.Vector3(-ROOM.x, 0, -ROOM.z),
    boxMax: new THREE.Vector3(ROOM.x, ROOM.h, ROOM.z),
    probe: PROBE,
  });
  reflection.patch(garage.floorMat);
  reflection.patch(garage.platformMat);
  reflection.uniforms.uReflectBoost.value = 1.6;

  const envTex = bakeEnvironment(renderer, garage.group, tier.envSize ?? 256);
  scene.add(garage.group);
  scene.environment = envTex;
  scene.environmentIntensity = 1.0;

  // Only visible through the cutaway when the camera leaves the room.
  const bg = new THREE.Color('#07080a');
  scene.background = bg;
  scene.fog = null;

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

  // Things the floor mirror must not show (resolved lazily: car modules add some).
  let mirrorHide = null;
  const hideList = () =>
    (mirrorHide ??= [garage.group, contactShadow, ...['lightFloorFx', 'rollingRoad'].map((n) => scene.getObjectByName(n)).filter(Boolean)]);

  return {
    envTex,
    key,
    hemi,
    garage: garage.group,
    floor: garage.floor,
    floorTex: garage.tileMap,
    platform: garage.platform,
    contactShadow,
    background: bg,
    reflection,
    /** 0 = off, else mirror resolution as a fraction of the canvas. */
    setMirrorScale(s) {
      reflection.setScale(s);
    },
    /** Per rendered frame, before the main render. */
    beforeRender(camera) {
      if (!garage.group.visible) return reflection.uniforms.uMirrorOn.value = 0;
      reflection.render(scene, camera, hideList());
    },
  };
}

/**
 * Capture the garage from the car's position into an HDR cube map and pre-filter it
 * (PMREM) for every roughness level. Runs once at start-up.
 */
function bakeEnvironment(renderer, garageGroup, size) {
  const capture = new THREE.Scene();
  capture.background = new THREE.Color('#050506');
  // The PBR floor and furniture have no environment yet: give them a dim fill.
  capture.add(new THREE.AmbientLight(0xffffff, 0.6));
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
