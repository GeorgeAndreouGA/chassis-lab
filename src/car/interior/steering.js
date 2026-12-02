import * as THREE from 'three';
import { Batch, sweep, slab } from './kit.js';

/**
 * Flat-bottomed sport steering wheel + column.
 *
 * Frames: `column` sits at the wheel hub with local +X pointing down the column into
 * the dash. `spin` (child of column) rotates about local X for steering. Everything
 * the driver sees is on the -X side.
 */
export const WHEEL = {
  hub: [0.3, 0.765, -0.38], // overridden with DIM.seatZ by the caller
  tilt: 0.35, // rad, column angle below horizontal
  radius: 0.183,
  ratio: 13, // steering ratio (matches animations.js STEER_RATIO)
  maxRoadAngle: (35 * Math.PI) / 180, // road-wheel angle at steer = ±1 (animations.js STEER_MAX)
};

export function buildSteering(M, hub, detail = 1) {
  const column = new THREE.Group();
  column.name = 'steering-column';
  column.position.set(...hub);
  column.rotation.z = -WHEEL.tilt;
  const spin = new THREE.Group();
  spin.name = 'steeringWheel'; // animations.js turns this about local X
  column.add(spin);

  // ---------- rim ----------
  const R = WHEEL.radius;
  const flatY = -R * 0.83;
  const ctrl = [];
  for (let k = 0; k <= 15; k++) {
    const a = -Math.PI * 0.28 + (k / 15) * Math.PI * 1.56; // from lower right, over the top, to lower left
    ctrl.push(new THREE.Vector3(0, R * Math.sin(a), R * Math.cos(a)));
  }
  ctrl.push(new THREE.Vector3(0, flatY + 0.012, -R * 0.52));
  ctrl.push(new THREE.Vector3(0, flatY, -R * 0.2));
  ctrl.push(new THREE.Vector3(0, flatY, R * 0.2));
  ctrl.push(new THREE.Vector3(0, flatY + 0.012, R * 0.52));
  const curve = new THREE.CatmullRomCurve3(ctrl, true, 'centripetal');
  const n = Math.round(110 * detail);
  const m = Math.round(14 * detail);
  const X = new THREE.Vector3(1, 0, 0);
  const rows = [];
  const angles = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const c = curve.getPointAt(t % 1);
    const tan = curve.getTangentAt(t % 1);
    const nrm = new THREE.Vector3().crossVectors(tan, X).normalize();
    if (nrm.dot(c) < 0) nrm.negate(); // outward in the wheel plane
    const ang = Math.atan2(c.y, c.z); // pi/2 = 12 o'clock
    angles.push(ang);
    // thicker grips at quarter-to-three
    const grip = Math.exp(-(((Math.abs(Math.cos(ang)) - 1) / 0.25) ** 2)) * (c.y > -0.05 ? 1 : 0);
    const a = 0.0148 * (1 + 0.12 * grip);
    const b = 0.0128 * (1 + 0.2 * grip);
    const ring = [];
    for (let j = 0; j < m; j++) {
      const ph = (j / m) * Math.PI * 2;
      ring.push(c.clone().addScaledVector(nrm, a * Math.cos(ph)).addScaledVector(X, b * Math.sin(ph)));
    }
    rows.push(ring);
  }
  const rim = sweep(rows, {
    tag: (i) => {
      const ang = (angles[i] + angles[i + 1]) / 2;
      const d = Math.abs(Math.atan2(Math.sin(ang - Math.PI / 2), Math.cos(ang - Math.PI / 2)));
      if (d < 0.045) return 'marker';
      if (d < 0.62) return 'top';
      return 'grip';
    },
  });
  const wb = new Batch('steering-wheel');
  wb.addBuckets(rim, { marker: M.stitch, top: M.alcantara, grip: M.leather });

  // ---------- spokes + hub ----------
  const spokeMat = M.blackGloss;
  for (const s of [1, -1]) {
    // horizontal spokes (3 and 9 o'clock), slightly swept back towards the column
    wb.put(slab(0.12, 0.05, 0.022, 0.014, 0.004), spokeMat, [0.012, -0.012, s * 0.115], [0, Math.PI / 2, 0]);
    wb.put(slab(0.1, 0.006, 0.004, 0.003, 0.0012), M.aluminium, [-0.0005, 0.006, s * 0.118], [0, Math.PI / 2, 0]);
    // button clusters on the spokes
    for (let k = 0; k < 2; k++) {
      for (let q = 0; q < 2; q++) {
        wb.put(slab(0.018, 0.012, 0.006, 0.004, 0.0015), M.blackPlastic, [-0.0045, -0.022 + q * 0.016, s * (0.088 + k * 0.024)], [0, Math.PI / 2, 0]);
      }
    }
    // thumb rollers
    wb.put(new THREE.CylinderGeometry(0.008, 0.008, 0.01, 16), M.aluminium, [-0.006, -0.03, s * 0.152], [0, 0, Math.PI / 2]);
  }
  // lower spoke (V shape)
  for (const s of [1, -1]) {
    wb.put(slab(0.024, 0.11, 0.02, 0.01, 0.004), spokeMat, [0.012, -0.085, s * 0.022], [s * 0.3, Math.PI / 2, 0]);
  }
  wb.put(slab(0.03, 0.028, 0.006, 0.006, 0.002), M.aluminium, [-0.001, -0.133, 0], [0, Math.PI / 2, 0]);
  // airbag hub: padded leather cushion with a chrome-ringed emblem
  wb.put(slab(0.135, 0.1, 0.045, 0.035, 0.012, 10), M.leather, [0.006, 0.004, 0], [0, Math.PI / 2, 0]);
  wb.put(new THREE.TorusGeometry(0.016, 0.0022, 8, 40), M.chrome, [-0.0175, 0.004, 0], [0, Math.PI / 2, 0]);
  wb.put(new THREE.CircleGeometry(0.0145, 32), M.blackGloss, [-0.0172, 0.004, 0], [0, -Math.PI / 2, 0]);
  // shift paddles (rotate with the wheel)
  for (const s of [1, -1]) {
    wb.put(slab(0.1, 0.03, 0.005, 0.012, 0.0018), M.aluminium, [0.042, 0.01, s * 0.12], [0, Math.PI / 2, s * 0.05]);
  }
  // hub boss to the column
  wb.put(new THREE.CylinderGeometry(0.03, 0.036, 0.045, 24), M.blackPlastic, [0.04, 0, 0], [0, 0, Math.PI / 2]);
  spin.add(wb.build());

  // ---------- column shroud + stalks (do not rotate) ----------
  const cb = new Batch('steering-column');
  const shroudPts = [];
  for (let k = 0; k <= 8; k++) {
    const t = k / 8;
    shroudPts.push(new THREE.Vector2(0.036 + 0.014 * Math.sin(t * Math.PI * 0.5) + 0.004 * Math.sin(t * Math.PI), 0.06 + t * 0.24));
  }
  const shroud = new THREE.LatheGeometry(shroudPts, Math.round(28 * detail));
  cb.put(shroud, M.blackPlastic, [0, 0, 0], [0, 0, -Math.PI / 2], [1, 1, 0.82]);
  cb.put(new THREE.CircleGeometry(0.036, 28), M.blackPlastic, [0.06, 0, 0], [0, -Math.PI / 2, 0], [1, 1, 0.82]);
  for (const s of [1, -1]) {
    const stalk = new THREE.CylinderGeometry(0.0055, 0.0075, 0.13, 12);
    cb.put(stalk, M.blackPlastic, [0.085, 0.012, s * 0.095], [s * 1.25, 0.2 * s, 0]);
    cb.put(new THREE.CylinderGeometry(0.0085, 0.0085, 0.03, 12), M.aluminium, [0.075, 0.016, s * 0.157], [s * 1.25, 0.2 * s, 0]);
  }
  column.add(cb.build());

  return { column, spin };
}
