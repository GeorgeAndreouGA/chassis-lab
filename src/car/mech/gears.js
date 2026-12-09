import * as THREE from 'three';
import { cyl, lathe } from './build.js';

/**
 * The moving insides of a gearbox, for the ghost cutaway and the animated powertrain.
 *
 * Manual and dual-clutch boxes are built as a constant-mesh layshaft box: an input
 * (main) shaft carrying one driving gear per speed, and an output shaft with one
 * free-running gear per speed. Every pair is always in mesh, so each output gear
 * turns at input / ratio. The engaged gear is locked to the output shaft by its
 * selector collar and lights up.
 *
 * Automatics (torque-converter boxes) get planetary sets instead: sun, planets on a
 * carrier and a ring gear per set.
 *
 * The gears sit inside the gearbox part's group, so they explode with the case and a
 * tap on them inspects the gearbox. Meshes are flagged `userData.ghostKeep` so the
 * ghost cutaway (car/ghost.js) leaves them solid while the case turns see-through.
 *
 * axis: { from: [x, y, z], to: [x, y, z] } the inside of the case the cluster fills
 * (car space; any direction, along X for in-line boxes, along Z for a transverse one),
 * room: radius available around that axis.
 */
export function buildGearTrain(kit, parent, axis, gb) {
  const { M, seg } = kit;
  const A = new THREE.Vector3(...axis.from);
  const B = new THREE.Vector3(...axis.to);
  const len = A.distanceTo(B);
  if (!(len > 0.12)) return null;

  const frame = new THREE.Group();
  frame.name = 'gearTrain';
  frame.position.copy(A);
  frame.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), B.clone().sub(A).normalize());
  parent.add(frame);

  const gearMat = new THREE.MeshStandardMaterial({ name: 'gearSteel', color: '#b9bcc2', metalness: 0.85, roughness: 0.32 });
  const liveMat = new THREE.MeshStandardMaterial({ name: 'gearEngaged', color: '#ffd28a', metalness: 0.6, roughness: 0.3, emissive: '#ff8a1c', emissiveIntensity: 0.9 });
  const keep = (m) => {
    m.userData.ghostKeep = true;
    m.castShadow = m.receiveShadow = true;
    return m;
  };
  const anim = { kind: gb.type === 'auto' ? 'planetary' : 'layshaft', mats: [gearMat, liveMat], frame, len };

  if (anim.kind === 'planetary') {
    const sets = Math.min(4, Math.max(3, Math.round((gb.gears ?? 8) / 2.5)));
    const room = Math.min(axis.room ?? 0.12, 0.13);
    const shaft = new THREE.Group();
    shaft.add(keep(new THREE.Mesh(cyl(0.014, len, seg(12), 'x', [len / 2, 0, 0]), gearMat)));
    frame.add(shaft);
    anim.input = shaft;
    anim.sets = [];
    for (let i = 0; i < sets; i++) {
      const x = len * ((i + 0.5) / sets);
      const ringR = room - 0.012;
      const sunR = ringR * (0.3 + 0.06 * i);
      const planR = (ringR - sunR) / 2;
      const sun = new THREE.Group();
      sun.position.x = x;
      sun.add(keep(new THREE.Mesh(gearGeo(sunR, Math.max(10, Math.round(sunR * 420)), 0.02), gearMat)));
      const carrier = new THREE.Group();
      carrier.position.x = x;
      carrier.add(keep(new THREE.Mesh(lathe([[sunR * 0.6, 0.014], [sunR + planR * 1.6, 0.014], [sunR + planR * 1.6, 0.018], [sunR * 0.6, 0.018]], seg(24), 'x'), gearMat)));
      const planets = [];
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2;
        const p = new THREE.Group();
        p.position.set(0, Math.cos(a) * (sunR + planR), Math.sin(a) * (sunR + planR));
        p.add(keep(new THREE.Mesh(gearGeo(planR * 0.96, Math.max(8, Math.round(planR * 420)), 0.018), gearMat)));
        carrier.add(p);
        planets.push(p);
      }
      const ring = new THREE.Group();
      ring.position.x = x;
      ring.add(keep(new THREE.Mesh(ringGearGeo(ringR, ringR + 0.01, Math.round(ringR * 420), 0.022), gearMat)));
      frame.add(sun, carrier, ring);
      anim.sets.push({ sun, carrier, planets, ring, sunR, planR, ringR, held: i % 2 ? 'sun' : 'ring' });
    }
    return anim;
  }

  // ---- layshaft (manual / DCT) ----
  const n = Math.max(4, Math.min(8, gb.gears ?? 6));
  const room = Math.min(axis.room ?? 0.12, 0.13);
  const C = Math.min(0.085, room * 0.72); // centre distance between the shafts
  const yIn = C * 0.38; // input shaft above, output shaft below the case axis
  const yOut = yIn - C;
  // ratio ladder 1st ≈ 3.2 … top ≈ 0.7, geometric (real boxes are close to it)
  const ratios = Array.from({ length: n }, (_, i) => 3.2 * Math.pow(0.7 / 3.2, i / (n - 1)));
  const pitch = Math.min(0.045, (len - 0.04) / n);
  const width = pitch * 0.5;
  const input = new THREE.Group();
  input.position.y = yIn;
  input.add(keep(new THREE.Mesh(cyl(0.013, len, seg(12), 'x', [len / 2, 0, 0]), gearMat)));
  const outShaft = new THREE.Group();
  outShaft.position.y = yOut;
  outShaft.add(keep(new THREE.Mesh(cyl(0.015, len, seg(12), 'x', [len / 2, 0, 0]), gearMat)));
  frame.add(input, outShaft);
  const pairs = [];
  // 1st gear (biggest output gear) sits at the far end, top gear near the clutch
  for (let i = 0; i < n; i++) {
    const x = 0.02 + pitch * (n - 1 - i + 0.5);
    const rIn = C / (1 + ratios[i]);
    const rOut = C - rIn;
    const teethIn = Math.max(11, Math.round(rIn * 520));
    const teethOut = Math.max(11, Math.round(teethIn * ratios[i]));
    const gIn = keep(new THREE.Mesh(gearGeo(rIn, teethIn, width), gearMat));
    gIn.position.x = x;
    input.add(gIn);
    const out = new THREE.Group();
    out.position.set(x, yOut, 0);
    const gOut = keep(new THREE.Mesh(gearGeo(rOut, teethOut, width), gearMat));
    out.add(gOut);
    frame.add(out);
    // half a tooth of offset so the teeth interleave at the mesh point
    out.userData.offset = Math.PI / teethOut;
    pairs.push({ ratio: ratios[i], gIn, gOut, out });
  }
  // selector collars between pairs on the output shaft (slide towards the engaged gear)
  const collars = [];
  for (let i = 0; i < n; i += 2) {
    const a = pairs[i];
    const b = pairs[i + 1] ?? null;
    const x = b ? (a.out.position.x + b.out.position.x) / 2 : a.out.position.x + pitch * 0.5;
    const c = keep(new THREE.Mesh(lathe([[0.02, -width * 0.35], [0.03, -width * 0.35], [0.03, width * 0.35], [0.02, width * 0.35]], seg(18), 'x'), gearMat));
    const g = new THREE.Group();
    g.position.set(x, 0, 0);
    g.add(c);
    outShaft.add(g);
    collars.push({ g, x, gears: b ? [i, i + 1] : [i], dx: pitch * 0.22 });
  }
  Object.assign(anim, { input, outShaft, pairs, collars, n, engaged: -1 });
  return anim;
}

/**
 * Per frame. inAngle = input shaft angle, outAngle = output shaft angle (driven by
 * the wheels), gear = 0 for neutral or 1..n (already mapped to this box's count).
 */
export function poseGearTrain(anim, inAngle, outAngle, gear, dGearAngle = 0) {
  if (!anim) return;
  if (anim.kind === 'planetary') {
    anim.input.rotation.x = inAngle;
    anim.sets.forEach((s, i) => {
      // one member held per set (alternating), the others follow the Willis equation
      const sun = inAngle * (1 - 0.15 * i);
      let carrier;
      let ring;
      if (s.held === 'ring') {
        ring = 0;
        carrier = (sun * s.sunR) / (s.sunR + s.ringR);
      } else {
        carrier = outAngle;
        ring = carrier * (1 + s.sunR / s.ringR) - (sun * s.sunR) / s.ringR;
      }
      s.sun.rotation.x = sun;
      s.carrier.rotation.x = carrier;
      s.ring.rotation.x = ring;
      const planetSpin = ((carrier - sun) * s.sunR) / s.planR;
      for (const p of s.planets) p.rotation.x = planetSpin;
    });
    return;
  }
  anim.input.rotation.x = inAngle;
  anim.outShaft.rotation.x = outAngle;
  for (const p of anim.pairs) p.out.rotation.x = -inAngle / p.ratio + p.out.userData.offset;
  if (gear !== anim.engaged) {
    anim.engaged = gear;
    anim.pairs.forEach((p, i) => {
      const live = i === gear - 1;
      p.gIn.material = p.gOut.material = live ? anim.mats[1] : anim.mats[0];
    });
    for (const c of anim.collars) {
      const k = c.gears.indexOf(gear - 1);
      // slide to the engaged gear's side: pair i sits further from the clutch (+x is towards 1st)
      const dir = k < 0 ? 0 : c.gears.length === 1 ? -1 : k === 0 ? 1 : -1;
      c.g.position.x = c.x + dir * c.dx;
    }
  }
}

/** Spur gear: outline with trapezoid teeth and a bore, extruded along X (centred). */
export function gearGeo(r, teeth, width) {
  const shape = new THREE.Shape();
  const addendum = Math.min(0.006, r * 0.12);
  const ro = r + addendum * 0.5;
  const ri = r - addendum;
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2;
    const s = (Math.PI * 2) / teeth;
    const pts = [
      [ri, a],
      [ro, a + s * 0.18],
      [ro, a + s * 0.42],
      [ri, a + s * 0.6],
    ];
    pts.forEach(([rr, aa], k) => {
      const x = Math.cos(aa) * rr;
      const y = Math.sin(aa) * rr;
      if (i === 0 && k === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    });
  }
  shape.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, Math.min(r * 0.45, 0.016), 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false, curveSegments: 8 });
  g.translate(0, 0, -width / 2);
  g.rotateY(Math.PI / 2); // a disc in the YZ plane, turning about X
  g.computeVertexNormals();
  return g;
}

/** Internal (ring) gear: teeth on the inside of a band, extruded along X. */
function ringGearGeo(r, rOuter, teeth, width) {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, rOuter, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  const d = 0.005;
  for (let i = 0; i < teeth; i++) {
    const a = -(i / teeth) * Math.PI * 2;
    const s = -(Math.PI * 2) / teeth;
    const pts = [
      [r, a],
      [r - d, a + s * 0.2],
      [r - d, a + s * 0.45],
      [r, a + s * 0.65],
    ];
    pts.forEach(([rr, aa], k) => {
      const x = Math.cos(aa) * rr;
      const y = Math.sin(aa) * rr;
      if (i === 0 && k === 0) hole.moveTo(x, y);
      else hole.lineTo(x, y);
    });
  }
  hole.closePath();
  shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false, curveSegments: 24 });
  g.translate(0, 0, -width / 2);
  g.rotateY(Math.PI / 2);
  g.computeVertexNormals();
  return g;
}
