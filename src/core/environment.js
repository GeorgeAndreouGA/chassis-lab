import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/**
 * Studio environment with "baked" lighting:
 *  - Image based lighting from a PMREM-filtered RoomEnvironment, generated once at
 *    start-up. Reflections and ambient light then cost a single texture lookup.
 *  - A canvas-painted contact shadow under the car instead of a real-time shadow map.
 *  - One directional key light whose shadow map is only enabled on high tiers.
 */
export function createEnvironment(renderer, scene) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  scene.environment = envTex;
  scene.environmentIntensity = 0.9;

  const bg = new THREE.Color('#0d0f13');
  scene.background = bg;
  scene.fog = new THREE.Fog(bg, 14, 30);

  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(4, 7, 3);
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  Object.assign(key.shadow.camera, { left: -3.5, right: 3.5, top: 3.5, bottom: -3.5, near: 1, far: 20 });
  scene.add(key);

  const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x1a1c20, 0.35);
  scene.add(hemi);

  // Floor: radial fade into the background + subtle engineering grid.
  const floorTex = new THREE.CanvasTexture(paintFloor(1024));
  floorTex.colorSpace = THREE.SRGBColorSpace;
  floorTex.anisotropy = 4;
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(14, 64),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.82, metalness: 0.0 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  floor.name = 'floor';
  scene.add(floor);

  // Baked contact shadow (moves with the car on the ground, fades with the hoist).
  const shadowTex = new THREE.CanvasTexture(paintContactShadow(512));
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(5.6, 2.9),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, toneMapped: false }),
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.002;
  contactShadow.renderOrder = 1;
  contactShadow.name = 'contactShadow';
  scene.add(contactShadow);

  return { envTex, key, hemi, floor, floorTex, contactShadow, background: bg };
}

function paintFloor(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const r = size / 2;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, '#2a2d33');
  grad.addColorStop(0.35, '#1c1f24');
  grad.addColorStop(1, '#0d0f13');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  // grid: 0.5 m cells on a 28 m disc
  const cell = (size / 28) * 0.5;
  g.lineWidth = 1;
  for (let p = r % cell; p < size; p += cell) {
    const alpha = 0.06;
    g.strokeStyle = `rgba(160,180,210,${alpha})`;
    g.beginPath();
    g.moveTo(p, 0);
    g.lineTo(p, size);
    g.moveTo(0, p);
    g.lineTo(size, p);
    g.stroke();
  }
  // fade the grid out towards the edge
  const fade = g.createRadialGradient(r, r, r * 0.25, r, r, r);
  fade.addColorStop(0, 'rgba(13,15,19,0)');
  fade.addColorStop(1, 'rgba(13,15,19,1)');
  g.fillStyle = fade;
  g.fillRect(0, 0, size, size);
  return c;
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
  g.fillStyle = 'rgba(0,0,0,0.55)';
  roundRect(g, cx - 2.2 * sx, cy - 0.88 * sy, 4.4 * sx, 1.76 * sy, 0.6 * sx);
  g.fill();
  g.filter = 'blur(6px)';
  g.fillStyle = 'rgba(0,0,0,0.7)';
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
