import * as THREE from 'three';
import { DIM } from '../dimensions.js';
import { samples, smoothstep, lerp } from '../../core/math.js';
import { Batch, sweep, slab, frame, skinZ, beltAt } from './kit.js';

/**
 * Door card (interior door trim) contoured to the inside of the door skin, with an
 * armrest, map pocket, alcantara insert, trim strip + ambient line, chrome handle,
 * window-switch pod and speaker. Built in car space; the caller re-parents it to
 * the door pivot so it swings with the door.
 */

// heights (m) of the card's horizontal bands; dense where features have edges
const Y = [
  0.33, 0.35, 0.38, 0.41, 0.44, 0.455, 0.465, 0.475, 0.5, 0.52, 0.535, 0.55, 0.565, 0.58, 0.595, 0.605, 0.612,
  0.618, 0.624, 0.628, 0.631, 0.634, 0.64, 0.66, 0.69, 0.71, 0.72, 0.73, 0.745, 0.76, 0.775, 0.79, 0.8, 0.81,
];

const BANDS = [
  [0.465, 'lower'],
  [0.52, 'mid'],
  [0.628, 'arm'],
  [0.631, 'trim'],
  [0.634, 'ambient'],
  [0.72, 'insert'],
  [9, 'top'],
];
const bandOf = (y) => BANDS.find(([top]) => y < top)[1];

export function buildDoorCard(M, side, detail = 1) {
  const [dx0, dx1] = DIM.doorX;
  const xa = dx0 + 0.035;
  const xb = dx1 - 0.03;
  const armX = [xa + 0.1, 0.42];
  const pocketX = [-0.55, 0.38];

  const offset = (x, y, yb) => {
    const ex = smoothstep(xa, xa + 0.06, x) * smoothstep(xb, xb - 0.06, x);
    let o = lerp(0.045, 0.012, smoothstep(yb - 0.075, yb, y));
    o += 0.01 * Math.exp(-(((y - (yb - 0.04)) / 0.014) ** 2)); // rolled top
    const mArm = smoothstep(armX[0] - 0.06, armX[0] + 0.06, x) * smoothstep(armX[1] + 0.04, armX[1] - 0.06, x);
    o += 0.07 * mArm * smoothstep(0.515, 0.57, y) * smoothstep(0.632, 0.61, y);
    const mPocket = smoothstep(pocketX[0] - 0.05, pocketX[0] + 0.05, x) * smoothstep(pocketX[1] + 0.05, pocketX[1] - 0.05, x);
    o += 0.028 * mPocket * smoothstep(0.36, 0.44, y) * smoothstep(0.475, 0.46, y);
    o -= 0.006 * smoothstep(0.634, 0.645, y) * smoothstep(0.72, 0.71, y); // insert sits in a shallow recess
    return 0.006 + (o - 0.006) * ex;
  };
  const cardZ = (x, y) => {
    const yb = beltAt(x)[0] - 0.004;
    const yy = Math.min(y, yb);
    return { y: yy, z: skinZ(x, yy) - offset(x, yy, yb) };
  };

  const xs = samples(xa, xb, Math.round(48 * detail), [...armX, ...pocketX]);
  const rows = xs.map((x) =>
    Y.map((y) => {
      const p = cardZ(x, y);
      return new THREE.Vector3(x, p.y, side * p.z);
    }),
  );
  const buckets = sweep(rows, {
    closed: false,
    outward: new THREE.Vector3(0, 0, -side),
    tag: (i, j) => bandOf((Y[j] + Y[j + 1]) / 2),
  });

  const b = new Batch(side > 0 ? 'door-card-R' : 'door-card-L');
  b.addBuckets(buckets, {
    lower: M.carpet,
    mid: M.blackPlastic,
    arm: M.leather,
    trim: M.trim,
    ambient: M.ambientStrip,
    insert: M.alcantara,
    top: M.leather,
  });

  const inward = [0, 0, -side];
  const at = (x, y, lift = 0) => {
    const p = cardZ(x, y);
    return [x, p.y, side * (p.z - lift)];
  };
  // interior handle in a gloss recess
  b.add(slab(0.13, 0.04, 0.006, 0.012, 0.002), M.blackGloss, frame(at(0.32, 0.68, 0.001), inward));
  b.add(slab(0.095, 0.016, 0.008, 0.006, 0.0025), M.chrome, frame(at(0.33, 0.68, 0.006), inward));
  // window-switch pod on the armrest
  const podX = 0.28;
  const podZ = side * (skinZ(podX, 0.6) - 0.095);
  b.put(slab(0.12, 0.05, 0.012, 0.012, 0.003), M.blackGloss, [podX, 0.612, podZ], [-Math.PI / 2 + 0.12, 0, 0]);
  for (const dx of [-0.025, 0.025]) {
    b.put(slab(0.03, 0.018, 0.008, 0.004, 0.002), M.blackPlastic, [podX + dx, 0.619, podZ], [-Math.PI / 2 + 0.12, 0, 0]);
  }
  // pull grip under the armrest front
  b.add(slab(0.16, 0.022, 0.01, 0.008, 0.003), M.trim, frame(at(0.15, 0.54, 0.075), [0, -0.6, -side * 0.8]));
  // speaker
  const spk = at(0.56, 0.4, 0.002);
  b.add(new THREE.CircleGeometry(0.065, Math.round(40 * detail)), M.aluminium, frame(spk, inward));
  b.add(new THREE.TorusGeometry(0.066, 0.0045, 6, Math.round(48 * detail)), M.blackGloss, frame(spk, inward));
  b.add(new THREE.CircleGeometry(0.018, 24), M.chrome, frame(at(0.56, 0.4, 0.004), inward));
  // lock pin on the top roll
  const pin = cardZ(0.66, 1);
  b.put(new THREE.CylinderGeometry(0.0045, 0.0045, 0.02, 12), M.chrome, [0.66, pin.y + 0.006, side * (pin.z - 0.012)]);
  return b.build();
}
