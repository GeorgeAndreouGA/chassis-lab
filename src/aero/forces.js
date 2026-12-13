import * as THREE from 'three';

/**
 * AERO: force arrows on the car.
 *
 *   green, pointing down  downforce: at the nose (splitter), through the middle of the
 *                         car (the floor and diffuser, drawn see-through) and on the
 *                         tail (wing or spoiler). Red and pointing up if the car lifts.
 *   orange, pointing back drag, pushing on the nose.
 *
 * Arrow length follows the force at the chosen speed. Where the arrows sit comes from the
 * car's measured height profile (aero/job.js `top`), so on a car with a tall wing the rear
 * arrow stands over the wing. Each arrow carries a label with its number.
 */

const GREEN = '#37e08c';
const RED = '#ff5a4a';
const ORANGE = '#ffa43a';

export function createForces({ labelScale = 1 } = {}) {
  const group = new THREE.Group();
  group.name = 'aeroForces';
  const shaftGeo = new THREE.CylinderGeometry(1, 1, 1, 14, 1, false);
  shaftGeo.translate(0, 0.5, 0); // base at the origin, grows along +y
  const headGeo = new THREE.ConeGeometry(1, 1, 18, 1, false);
  headGeo.translate(0, 0.5, 0);
  const arrows = {};

  const make = (key, color, { through = false } = {}) => {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: through ? 0.55 : 0.95, depthTest: !through, depthWrite: false, toneMapped: false });
    const shaft = new THREE.Mesh(shaftGeo, mat);
    const head = new THREE.Mesh(headGeo, mat);
    const label = makeLabel(labelScale);
    const g = new THREE.Group();
    g.add(shaft, head);
    group.add(label.sprite); // in car space, not turned with the arrow
    g.renderOrder = 20;
    for (const o of [shaft, head, label.sprite]) {
      o.raycast = () => {};
      o.renderOrder = 20;
    }
    group.add(g);
    arrows[key] = { g, shaft, head, mat, label, through };
    return arrows[key];
  };
  make('front', GREEN);
  make('floor', GREEN, { through: true });
  make('rear', GREEN);
  make('drag', ORANGE);

  /** Places an arrow: its tip at `tip`, pointing along `dir` (unit), `len` long. */
  const place = (a, tip, dir, len, color) => {
    const head = Math.min(0.2, len * 0.42);
    const r = Math.min(0.045, 0.015 + len * 0.03);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    // the arrow is built pointing +y with its base at the origin: base = tip − dir·len
    const base = tip.clone().addScaledVector(dir, -len);
    a.g.position.copy(base);
    a.g.quaternion.copy(q);
    a.shaft.scale.set(r, len - head, r);
    a.head.position.set(0, len - head, 0);
    a.head.scale.set(r * 2.6, head, r * 2.6);
    a.mat.color.set(color);
    // the label: above a downforce arrow's tail, below a lift arrow's, above the middle of a horizontal one
    const lp = a.label.sprite.position;
    if (Math.abs(dir.y) > 0.5) lp.copy(dir.y < 0 ? base : tip).add(new THREE.Vector3(0, 0.13 * labelScale, 0));
    else lp.copy(tip).addScaledVector(dir, -len / 2).add(new THREE.Vector3(0, 0.15 * labelScale, 0));
    a.g.visible = true;
    a.label.sprite.visible = true;
  };

  return {
    group,
    /**
     * @param geo     { xmin, xmax, ymax, top(x) → height, wingX } the car's measured shape (car space)
     * @param f       { front, floor, rear (kg, − = lift), dragN, dragLabel }
     */
    set(geo, f) {
      const L = geo.xmax - geo.xmin;
      const len = (kg) => THREE.MathUtils.clamp((Math.abs(kg) / 180) * 0.5, 0.14, 1.25);
      const sets = [
        ['front', geo.xmax - 0.1 * L, f.front, 'Front'],
        ['floor', geo.xmin + 0.34 * L, f.floor, 'Floor + diffuser'],
        ['rear', geo.rearX, f.rear, geo.hasWing ? 'Wing' : 'Rear'],
      ];
      for (const [key, x, kg, name] of sets) {
        const a = arrows[key];
        const up = kg < 0;
        const dir = new THREE.Vector3(0, up ? 1 : -1, 0);
        const l = len(kg);
        // downforce: the tip touches the body from above; lift: the arrow rises from the body
        const surface = key === 'floor' ? geo.floorY : geo.top(x);
        const tip = new THREE.Vector3(x, up ? surface + l : surface, 0);
        place(a, tip, dir, l, up ? RED : GREEN);
        a.label.set(`${name}  ${up ? '−' : ''}${Math.round(Math.abs(kg))} kg`, up ? RED : GREEN);
        a.g.visible = a.label.sprite.visible = Math.abs(kg) >= 1;
      }
      // drag: tip on the nose, tail ahead of it
      const d = arrows.drag;
      const dl = THREE.MathUtils.clamp((f.dragN / 900) * 0.4, 0.16, 0.6);
      place(d, new THREE.Vector3(geo.xmax + 0.03, geo.ymax * 0.5, 0), new THREE.Vector3(-1, 0, 0), dl, ORANGE);
      d.label.set(`Drag  ${f.dragLabel}`, ORANGE);
    },
    dispose() {
      shaftGeo.dispose();
      headGeo.dispose();
      for (const a of Object.values(arrows)) {
        a.mat.dispose();
        a.label.dispose();
      }
    },
  };
}

/** A text sprite: rounded dark plate, coloured text, redrawn when the text changes. */
function makeLabel(scale = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 80;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.84 * scale, 0.175 * scale, 1);
  let last = '';
  return {
    sprite,
    set(text, color) {
      const key = text + color;
      if (key === last) return;
      last = key;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = 'rgba(10, 12, 17, 0.82)';
      roundRect(ctx, 4, 6, canvas.width - 8, canvas.height - 12, 20);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = color;
      ctx.stroke();
      ctx.fillStyle = '#f2f5f9';
      ctx.font = '600 34px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 2, canvas.width - 30);
      tex.needsUpdate = true;
    },
    dispose() {
      tex.dispose();
      mat.dispose();
    },
  };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
