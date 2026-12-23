import * as THREE from 'three';
import { Batch, cyl, rbox, box, sphere, rod, pipe, lathe, extrude, belt, at, xform } from './build.js';
import { gearGeo } from './gears.js';
import { toCar } from './layout.js';

/**
 * Parametric engine: builds THIS car's engine from its spec (src/data/powertrains.js
 * via layout.js): flat-6, inline-4/6, V6, V8 (cross- or flat-plane), V10, V12, W16
 * (two narrow-angle VR8 banks) with the right bore, stroke, bank angle, crank throws,
 * valvetrain (DOHC / SOHC / pushrod), induction (NA, 1/2/4 turbos, supercharger,
 * individual throttle bodies), wet or dry sump, water or air cooling; or a twin-rotor
 * Wankel.
 *
 * Everything is built in the ENGINE-LOCAL frame (layout.js): crank along X, timing
 * end +X, flywheel end −X. Parts go into `kit.frame`, which layout places in the car.
 * Cylinder banks are built along their own +Y and rotated about X by the bank angle.
 *
 * Returns the animation handles used by poseEngine().
 */
export function buildEngine(kit, L) {
  if (L.eng.kind === 'rotary') return buildRotary(kit, L);
  const { M, seg, frame } = kit;
  const part = (id, explode, delay, build) => kit.part(id, explode, delay, build, frame);
  const eng = L.eng;
  const e = L.spec.engine;
  const anim = { eng, cams: [], pulleys: [], turbos: [] };
  const H = eng.len / 2;
  const FRONT = H;
  const REAR = -H;
  const V = eng.banks.length > 1;
  const flat = e.kind === 'flat';
  const vr = e.kind === 'w';
  const blockW = (vr ? eng.bore * 1.5 : eng.bore) + 0.042;
  const top = eng.deckH + eng.headH;
  const coverMat = kit.coverMat;
  const rearEnd = -L.f * H; // engine-local x at the car's rear end of the engine
  const toRear = -L.f; // engine-local x direction pointing to the back of the car

  // bank helpers: (x, y', z') in a bank's own frame → engine-local
  const rot = (b, [x, y, z]) => {
    const c = Math.cos(b.a);
    const s = Math.sin(b.a);
    return [x, y * c - z * s, y * s + z * c];
  };
  // "hot vee": the turbos sit inside the V, so the exhaust ports face inwards
  const hot = V && !flat && e.induction?.type === 'turbo' && /vee/i.test(e.induction.note ?? '');
  // intake side (z' sign): left on an inline engine, except the canted 300 SL with its intake on top, to the right
  const inner = (b) => (V ? -Math.sign(b.a) * (hot ? -1 : 1) : L.spec.cant ? 1 : -1);
  const bankX = (b) => [b.x0 - eng.bore / 2 - 0.022, b.x0 + (eng.nb - 1) * eng.step + eng.bore / 2 + 0.022];
  const crankcaseW = flat ? 0.25 : V ? Math.max(0.26, 2 * Math.sin(Math.abs(eng.banks[1].a)) * 0.16 + 0.16) : 0.24;
  const ccTop = flat ? 0.13 : 0.075;
  const ccBot = flat ? -0.13 : -0.085;

  // ---------------- engine block ----------------
  part('engine-block', [0, 0.32, 0], 0.25, (g) => {
    const b = new Batch();
    // crankcase / lower block
    b.add(M.aluminium, rbox(eng.len - 0.02, ccTop - ccBot, crankcaseW, [0, (ccTop + ccBot) / 2, 0], 0.02, 2));
    for (const bk of eng.banks) {
      const [x0, x1] = bankX(bk);
      const yb = flat ? 0.1 : 0.06;
      if (eng.air) {
        // air-cooled: individual finned barrels instead of a water-jacketed block
        for (const c of eng.cyls.filter((c) => eng.banks[c.bank] === bk)) {
          const r0 = eng.bore / 2 + 0.006;
          const prof = [[0, yb]];
          for (let y = yb; y < eng.deckH - 0.008; y += 0.011) prof.push([r0, y], [r0 + 0.026, y + 0.002], [r0 + 0.026, y + 0.006], [r0, y + 0.008]);
          prof.push([r0, eng.deckH], [0, eng.deckH]);
          b.add(M.castIron, lathe(prof, seg(20), 'y', [c.x, 0, 0]).rotateX(bk.a));
        }
      } else {
        b.add(M.aluminium, rbox(x1 - x0, eng.deckH - yb, blockW, [(x0 + x1) / 2, (eng.deckH + yb) / 2, 0], 0.012).rotateX(bk.a));
        // water-jacket bulges + head-bolt bosses on both sides
        for (const sz of [1, -1]) {
          b.add(M.aluminium, rbox(x1 - x0 - 0.04, (eng.deckH - yb) * 0.5, 0.02, [(x0 + x1) / 2, eng.deckH * 0.72, sz * (blockW / 2 + 0.006)], 0.008).rotateX(bk.a));
          for (let i = 0; i <= eng.nb; i++) {
            const x = bk.x0 - eng.step / 2 + i * eng.step;
            b.add(M.aluminium, cyl(0.009, (eng.deckH - yb) * 0.85, 8, 'y', [x, (eng.deckH + yb) / 2, sz * (blockW / 2 + 0.004)]).rotateX(bk.a));
          }
        }
      }
      // bores visible on the deck once the head is lifted
      for (const c of eng.cyls.filter((c) => eng.banks[c.bank] === bk)) {
        const bore = new THREE.CircleGeometry(eng.bore / 2, seg(28)).rotateX(-Math.PI / 2);
        b.add(M.darkMetal, at(bore, c.x, eng.deckH + 0.0008, c.dz).rotateX(bk.a));
      }
    }
    if (!flat && !eng.air) {
      // ribbed main-bearing bulkheads on the crankcase sides
      for (let i = 0; i < 6; i++) {
        const x = REAR + 0.04 + (i * (eng.len - 0.08)) / 5;
        for (const s of [1, -1]) b.add(M.aluminium, rbox(0.014, ccTop - ccBot, 0.02, [x, (ccTop + ccBot) / 2, s * (crankcaseW / 2 + 0.004)], 0.004));
      }
    }
    // oil filter and starter motor
    b.add(M.darkMetal, xform(cyl(0.037, 0.09, seg(20), 'y'), { p: [FRONT - 0.12, ccBot + 0.02, -(crankcaseW / 2 + 0.05)], r: [0.5, 0, 0] }));
    b.add(M.darkMetal, cyl(0.04, 0.13, seg(18), 'x', [REAR + 0.02, ccBot + 0.03, crankcaseW / 2 + 0.03]));
    b.build('engine-block', g);
  });

  // ---------------- oil pan / dry sump ----------------
  part('oil-pan', [0, -0.16, 0], 0.3, (g) => {
    const b = new Batch();
    const panW = Math.min(crankcaseW, 0.3);
    if (e.sump === 'dry') {
      // shallow scavenge pan + external pump + separate oil tank
      b.add(M.aluminium, rbox(eng.len - 0.06, 0.05, panW, [0, ccBot - 0.025, 0], 0.012));
      for (let i = 0; i < 8; i++) b.add(M.aluminium, box(0.004, 0.025, panW - 0.04, [REAR + 0.06 + (i * (eng.len - 0.12)) / 7, ccBot - 0.06, 0]));
      b.add(M.aluminium, cyl(0.035, 0.24, seg(16), 'x', [0.02, ccBot - 0.01, -(panW / 2 + 0.04)])); // scavenge pump stack
      const tz = -(eng.width / 2 + 0.07);
      b.add(M.aluminium, lathe([[0, -0.13], [0.06, -0.13], [0.07, -0.11], [0.07, 0.11], [0.06, 0.13], [0, 0.13]], seg(22), 'y', [rearEnd + toRear * -0.12, 0.08, tz], true));
      b.add(M.hose, pipe([[rearEnd + toRear * -0.12, -0.05, tz], [0, ccBot - 0.02, -(panW / 2 + 0.04)]], 0.012, seg(8), 10));
    } else {
      const deep = 0.14;
      b.add(M.aluminium, rbox(eng.len - 0.06, 0.02, panW + 0.02, [0, ccBot - 0.01, 0], 0.006));
      b.add(M.aluminium, rbox(eng.len * 0.5, deep, panW - 0.02, [L.f > 0 ? 0.15 * eng.len : -0.15 * eng.len, ccBot - deep / 2, 0], 0.025));
      b.add(M.aluminium, rbox(eng.len * 0.45, deep * 0.5, panW, [L.f > 0 ? -0.22 * eng.len : 0.22 * eng.len, ccBot - deep / 4, 0], 0.02));
      for (let i = 0; i < 6; i++) b.add(M.aluminium, box(0.004, deep * 0.6, panW - 0.06, [-0.1 + i * 0.03, ccBot - deep * 0.6, 0]));
    }
    b.build('oil-pan', g);
  });

  // ---------------- crankshaft ----------------
  part('crankshaft', [0, -0.06, 0], 0.32, (g) => {
    const pivot = new THREE.Group();
    const b = new Batch();
    const r = eng.r;
    // main journals between the throws
    const xs = eng.pins.map((p) => p.x).sort((a, c) => a - c);
    const mains = [xs[0] - eng.step / 2];
    for (let i = 1; i < xs.length; i++) if (xs[i] - xs[i - 1] > 0.03) mains.push((xs[i] + xs[i - 1]) / 2);
    mains.push(xs[xs.length - 1] + eng.step / 2);
    for (const x of mains) b.add(M.steel, cyl(0.03, 0.026, seg(18), 'x', [x, 0, 0]));
    for (const p of eng.pins) {
      const w = p.w === 2 ? 0.052 : 0.026;
      b.add(M.steel, cyl(0.024, w, seg(16), 'x', [p.x, Math.cos(p.phase) * r, Math.sin(p.phase) * r]));
      for (const s of [-1, 1]) {
        const wx = p.x + s * (w / 2 + 0.007);
        b.add(M.steel, rbox(0.013, r + 0.06, 0.07, [wx, r / 2, 0], 0.01).rotateX(p.phase));
        // counterweight opposite the pin
        b.add(M.steel, rbox(0.013, 0.05, 0.13, [wx, -0.045, 0], 0.02).rotateX(p.phase));
      }
    }
    b.add(M.steel, cyl(0.022, 0.12, seg(16), 'x', [FRONT + 0.03, 0, 0])); // nose: timing sprocket + damper
    b.add(M.steel, cyl(0.05, 0.02, seg(20), 'x', [REAR - 0.005, 0, 0])); // flywheel flange
    b.build('crankshaft', pivot);
    g.add(pivot);
    anim.crank = pivot;
  });

  // ---------------- pistons + rods (instanced, slider-crank) ----------------
  part('pistons', [0, 0.14, 0], 0.3, (g) => {
    const R = eng.bore / 2 - 0.0005;
    const pc = eng.pc;
    const k = R / 0.042;
    const prof = [[0, -0.024], [0.04, -0.024], [0.042, -0.018], [0.042, 0.004], [0.039, 0.006], [0.042, 0.008], [0.042, 0.013], [0.039, 0.015], [0.042, 0.017], [0.042, 0.022], [0.039, 0.024], [0.042, 0.026], [0.042, 0.03], [0.04, 0.036], [0, 0.036]]
      .map(([rr, h]) => [rr * k, h < 0 ? h * k : (h / 0.036) * pc]);
    const pistonGeo = lathe(prof, seg(26));
    const rb = new Batch();
    rb.add(M.steel,
      cyl(0.03, 0.022, seg(16), 'x', [0, 0, 0]),
      rbox(0.016, eng.rodL - 0.03, 0.022, [0, eng.rodL / 2, 0], 0.005),
      cyl(0.016, 0.022, seg(12), 'x', [0, eng.rodL, 0]),
    );
    const rodGeo = rb.build('rod').children[0].geometry;
    const n = eng.cyls.length;
    const pistons = new THREE.InstancedMesh(pistonGeo, M.aluminium, n);
    const rods = new THREE.InstancedMesh(rodGeo, M.steel, n);
    for (const m of [pistons, rods]) {
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      g.add(m);
    }
    pistons.name = 'pistons';
    rods.name = 'conrods';
    anim.pistons = { pistons, rods };
  });

  // ---------------- cylinder heads ----------------
  part('cylinder-head', [0, 0.55, 0], 0.2, (g) => {
    const b = new Batch();
    for (const bk of eng.banks) {
      const [x0, x1] = bankX(bk);
      const si = inner(bk);
      b.add(M.steel, box(x1 - x0, 0.004, blockW, [(x0 + x1) / 2, eng.deckH + 0.002, 0]).rotateX(bk.a)); // gasket
      b.add(eng.air ? M.castIron : M.aluminium, rbox(x1 - x0 + 0.006, eng.headH, blockW + 0.02, [(x0 + x1) / 2, eng.deckH + eng.headH / 2 + 0.003, 0], 0.012).rotateX(bk.a));
      for (const c of eng.cyls.filter((c) => eng.banks[c.bank] === bk)) {
        const py = eng.deckH + eng.headH * 0.42;
        b.add(M.aluminium, rbox(eng.bore * 0.6, 0.04, 0.03, [c.x, py, si * (blockW / 2 + 0.018)], 0.008).rotateX(bk.a)); // intake port
        b.add(M.aluminium, rbox(eng.bore * 0.6, 0.04, 0.03, [c.x, py, -si * (blockW / 2 + 0.018)], 0.008).rotateX(bk.a)); // exhaust port
        if (eng.air) {
          for (let i = 0; i < 4; i++) b.add(M.castIron, box(eng.bore + 0.02, 0.004, blockW + 0.05, [c.x, eng.deckH + 0.015 + i * 0.018, 0]).rotateX(bk.a)); // head fins
        }
      }
      if (eng.valvetrain === 'ohv') {
        // pushrods from the cam in the V up to rocker arms
        for (const c of eng.cyls.filter((c) => eng.banks[c.bank] === bk)) {
          for (const dx of [-0.014, 0.014]) {
            const a = rot(bk, [c.x + dx, eng.deckH + eng.headH * 0.9, si * eng.bore * 0.25]);
            b.add(M.steel, rod([c.x + dx, 0.13, 0], a, 0.0035, 6));
          }
        }
      }
    }
    b.build('cylinder-head', g);
  });

  // ---------------- camshafts (half crank speed) ----------------
  part('camshafts', [0, 0.72, 0], 0.15, (g) => {
    const shafts = [];
    if (eng.valvetrain === 'ohv') shafts.push({ p: [0, 0.13, 0], len: eng.len - 0.04, cyls: eng.cyls, off: 0 });
    else {
      for (const bk of eng.banks) {
        const [x0, x1] = bankX(bk);
        const y = eng.deckH + eng.headH * 0.78;
        const dz = vr ? eng.bore * 0.55 : eng.bore * 0.27;
        const zs = eng.valvetrain === 'sohc' ? [0] : [dz, -dz];
        zs.forEach((z, i) => shafts.push({ p: rot(bk, [(x0 + x1) / 2, y, z]), len: x1 - x0 - 0.01, cyls: eng.cyls.filter((c) => eng.banks[c.bank] === bk), off: i * 1.9 + bk.a }));
      }
    }
    for (const s of shafts) {
      const pivot = new THREE.Group();
      pivot.position.fromArray(s.p);
      const b = new Batch();
      b.add(M.steel, cyl(0.012, s.len, seg(12), 'x', [0, 0, 0]));
      for (const c of s.cyls) {
        for (const dx of eng.valvetrain === 'ohv' ? [-0.014, 0.014] : [-eng.bore * 0.2, eng.bore * 0.2]) {
          const lobe = extrude(camLobe(0.017, 0.009, seg(20)), 0.011, 0);
          lobe.translate(0, 0, -0.0055).rotateY(Math.PI / 2).rotateX(c.phase / 2);
          b.add(M.steel, at(lobe, c.x + dx - s.p[0], 0, 0));
        }
      }
      b.add(M.steel, gear(0.045, 0.012, 30, s.len / 2 + 0.02));
      b.build('camshaft', pivot);
      pivot.userData.offset = s.off;
      g.add(pivot);
      anim.cams.push(pivot);
    }
  });

  // ---------------- cam covers (rocker covers) ----------------
  part('cam-cover', [0, 0.88, 0], 0.12, (g) => {
    const b = new Batch();
    for (const bk of eng.banks) {
      const [x0, x1] = bankX(bk);
      const y = top + eng.coverH / 2;
      b.add(coverMat, rbox(x1 - x0 - 0.01, eng.coverH, blockW * 0.94, [(x0 + x1) / 2, y, 0], 0.02, 3).rotateX(bk.a));
      // ribs and a centre spine for the coils
      b.add(coverMat, rbox(x1 - x0 - 0.04, 0.012, 0.06, [(x0 + x1) / 2, y + eng.coverH / 2, 0], 0.005).rotateX(bk.a));
      const nr = Math.max(4, Math.round((x1 - x0) / 0.05));
      for (let i = 0; i < nr; i++) b.add(coverMat, box(0.005, 0.004, blockW * 0.7, [x0 + 0.03 + (i * (x1 - x0 - 0.06)) / (nr - 1), y + eng.coverH / 2 - 0.002, 0]).rotateX(bk.a));
    }
    b.build('cam-cover', g);
  });

  // ---------------- ignition coils / plug leads ----------------
  part('ignition-coils', [0, 1.05, 0], 0.08, (g) => {
    const b = new Batch();
    for (const c of eng.cyls) {
      const bk = eng.banks[c.bank];
      const y = top + eng.coverH;
      b.add(M.blackPlastic, rbox(0.04, 0.028, 0.055, [c.x, y + 0.012, c.dz * 0.6], 0.008).rotateX(bk.a));
      b.add(M.blackPlastic, cyl(0.01, eng.coverH + 0.04, seg(8), 'y', [c.x, top + 0.01, c.dz * 0.6]).rotateX(bk.a));
    }
    if (L.spec.ign === 'dist') {
      // distributor(s) at the timing end, one lead to every plug
      const twin = V && eng.cyls.length >= 12;
      const yTop = Math.max(...eng.banks.map((bk) => Math.cos(bk.a) * top));
      const capY = V ? (flat ? 0.24 : yTop + 0.09) : top + 0.1;
      const caps = twin ? eng.banks.map((bk) => [FRONT - 0.07, capY, Math.sign(bk.a) * 0.08]) : [[FRONT - 0.07, capY, 0]];
      for (const cap of caps) {
        b.add(M.blackPlastic, cyl(0.04, 0.045, seg(16), 'y', cap));
        b.add(M.aluminium, cyl(0.022, 0.07, seg(12), 'y', [cap[0], cap[1] - 0.055, cap[2]]));
      }
      for (const c of eng.cyls) {
        const p = rot(eng.banks[c.bank], [c.x, top + eng.coverH + 0.03, c.dz * 0.6]);
        const cap = caps[twin ? c.bank : 0];
        b.add(M.blackPlastic, pipe([p, [p[0], Math.max(p[1], cap[1]) + 0.05, (p[2] + cap[2]) / 2], [cap[0], cap[1] + 0.03, cap[2]]], 0.004, seg(6), 18));
      }
    }
    b.build('ignition-coils', g);
  });

  // ---------------- timing drive + cover (timing end, +X) ----------------
  const camPts = anim.cams.map((c) => ({ y: c.position.y, z: c.position.z, r: 0.047 }));
  part('timing-chain', [0.25, 0, 0], 0.22, (g) => {
    const b = new Batch();
    const chainX = FRONT + 0.025;
    // one chain per bank: crank sprocket + that bank's cams
    const groups = eng.valvetrain === 'ohv' ? [[camPts[0]]] : eng.banks.map((bk) => camPts.filter((p) => Math.abs(Math.atan2(p.z, p.y) - bk.a) < 0.7));
    for (const grp of e.camDrive === 'gears' ? groups : []) {
      let from = { y: 0, z: 0, r: 0.033 };
      b.add(M.darkMetal, gearGeo(from.r, 16, 0.018).translate(chainX, 0, 0));
      for (const to of grp.filter(Boolean)) {
        const d = Math.hypot(to.y - from.y, to.z - from.z);
        const gap = d - from.r - to.r;
        const n = Math.max(0, Math.round(gap / 0.07)); // idler gears across the gap
        const r = n ? gap / (2 * n) : 0;
        for (let i = 0; i < n; i++) {
          const t = (from.r + r * (2 * i + 1)) / d;
          b.add(M.steel, gearGeo(r, Math.max(10, Math.round(r * 480)), 0.014).translate(chainX, from.y + (to.y - from.y) * t, from.z + (to.z - from.z) * t));
        }
        b.add(M.darkMetal, gearGeo(to.r, 24, 0.018).translate(chainX, to.y, to.z));
        from = to;
      }
    }
    for (const grp of e.camDrive === 'gears' ? [] : groups) {
      const pts = [{ y: 0, z: 0, r: 0.033 }, ...grp].filter(Boolean);
      if (pts.length < 2) continue;
      if (pts.length === 2) pts.push({ y: (pts[0].y + pts[1].y) / 2 + 0.03 * Math.sign(pts[1].z || 1), z: (pts[0].z + pts[1].z) / 2 - 0.04, r: 0.018 }); // guide
      b.add(M.darkMetal, belt(hull(pts), chainX, 0.012, 0.006, 10));
    }
    b.build('timing-chain', g);
  });
  part('timing-cover', [0.36, 0.05, 0], 0.18, (g) => {
    const b = new Batch();
    b.add(M.aluminium, rbox(0.035, ccTop - ccBot + 0.04, crankcaseW, [FRONT + 0.045, (ccTop + ccBot) / 2, 0], 0.03, 3));
    for (const bk of eng.banks) {
      b.add(M.aluminium, rbox(0.035, top - 0.05, blockW + 0.02, [FRONT + 0.045, (top + 0.05) / 2, 0], 0.03, 3).rotateX(bk.a));
    }
    b.add(M.aluminium, cyl(0.05, 0.04, seg(20), 'x', [FRONT + 0.06, flat ? 0.16 : 0.15, 0])); // water pump boss
    b.build('timing-cover', g);
  });

  // ---------------- accessory drive ----------------
  const BX = FRONT + 0.11;
  const wide = Math.min(0.24, crankcaseW / 2 + 0.07);
  const pulleys = [
    { id: 'wp', y: 0.17, z: 0, r: 0.045 },
    { id: 'ac', y: -0.02, z: wide, r: 0.05 },
    { id: 'crank', y: 0, z: 0, r: 0.075 },
    { id: 'tens', y: 0.08, z: -0.13, r: 0.03 },
    { id: 'alt', y: 0.2, z: -wide + 0.03, r: 0.032 },
  ].filter((p) => p.id !== 'ac' || L.spec.ac !== false);
  // a Formula 1 engine has no belt drive, alternator or air conditioning
  const accessories = L.spec.type !== 'f1';
  if (accessories) part('accessory-drive', [0.48, 0, 0], 0.2, (g) => {
    const b = new Batch();
    b.add(M.hose, belt(hull(pulleys.map((p) => ({ ...p, r: p.r + 0.002 }))), BX, 0.022, 0.005, 10));
    b.build('belt', g);
    for (const p of pulleys) {
      const pivot = new THREE.Group();
      pivot.position.set(BX, p.y, p.z);
      const pb = new Batch();
      pb.add(M.steel, lathe([[0.008, -0.016], [p.r, -0.016], [p.r - 0.004, -0.01], [p.r, -0.004], [p.r - 0.004, 0.002], [p.r, 0.008], [p.r, 0.016], [0.008, 0.016]], seg(26), 'x'));
      const n = p.r > 0.04 ? 5 : 3;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        pb.add(M.steel, cyl(p.r * 0.16, 0.036, 8, 'x', [0, Math.cos(a) * p.r * 0.55, Math.sin(a) * p.r * 0.55]));
      }
      pb.build(`pulley-${p.id}`, pivot);
      pivot.userData.ratio = 0.075 / p.r;
      g.add(pivot);
      anim.pulleys.push(pivot);
    }
  });
  if (accessories) part('alternator', [0.12, 0.22, -0.3], 0.18, (g) => {
    const b = new Batch();
    const al = pulleys.find((p) => p.id === 'alt');
    const ac = pulleys.find((p) => p.id === 'ac');
    b.add(M.aluminium, cyl(0.062, 0.11, seg(22), 'x', [FRONT + 0.01, al.y, al.z]));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      b.add(M.aluminium, box(0.1, 0.006, 0.01, [FRONT + 0.01, al.y + Math.cos(a) * 0.063, al.z + Math.sin(a) * 0.063]));
    }
    b.add(M.aluminium, rod([FRONT + 0.06, al.y, al.z], [BX, al.y, al.z], 0.008, 8));
    if (ac) {
      b.add(M.aluminium, cyl(0.055, 0.12, seg(20), 'x', [FRONT + 0.0, ac.y, ac.z])); // A/C compressor
      b.add(M.aluminium, rod([FRONT + 0.06, ac.y, ac.z], [BX, ac.y, ac.z], 0.008, 8));
    }
    b.build('alternator', g);
  });

  // ---------------- intake ----------------
  const intakePorts = eng.cyls.map((c) => {
    const bk = eng.banks[c.bank];
    return { c, bk, p: rot(bk, [c.x, eng.deckH + eng.headH * 0.42, inner(bk) * (blockW / 2 + 0.03)]) };
  });
  let throttle; // engine-local point where air enters the intake (for air filter / charge pipes)
  if (e.induction?.type === 'sc' && V) {
    // supercharger sits in the V: the intake manifold is its intercooler bricks under it
    const scY = Math.max(...eng.banks.map((bk) => Math.cos(bk.a) * top)) + 0.02;
    part('intake-manifold', [0, 0.35, 0], 0.16, (g) => {
      const b = new Batch();
      b.add(M.aluminium, rbox(eng.len - 0.1, 0.07, 0.3, [0, scY - 0.01, 0], 0.015));
      for (let i = 0; i < 14; i++) b.add(M.darkMetal, box(0.006, 0.05, 0.28, [-eng.len / 2 + 0.08 + i * ((eng.len - 0.16) / 13), scY - 0.01, 0]));
      for (const ip of intakePorts) b.add(M.aluminium, pipe([ip.p, [ip.p[0], scY - 0.04, ip.p[2] * 0.45]], 0.018, seg(10), 6));
      b.build('intake-manifold', g);
    });
    part('supercharger', [0, 0.7, 0], 0.1, (g) => {
      const b = new Batch();
      const y = scY + 0.11;
      b.add(M.darkMetal, rbox(eng.len - 0.14, 0.15, 0.24, [-0.02, y, 0], 0.04, 3));
      for (let i = 0; i < 10; i++) b.add(M.darkMetal, box(0.006, 0.02, 0.22, [-eng.len / 2 + 0.12 + i * ((eng.len - 0.26) / 9), y + 0.08, 0]));
      b.add(M.darkMetal, lathe([[0, 0], [0.06, 0], [0.05, 0.12], [0, 0.12]], seg(20), 'x', [eng.len / 2 - 0.09, y, 0])); // snout
      b.add(M.steel, cyl(0.055, 0.03, seg(22), 'x', [eng.len / 2 + 0.05, y, 0])); // drive pulley
      b.add(M.aluminium, cyl(0.06, 0.09, seg(22), 'x', [eng.len / 2 - 0.15, y + 0.06, 0.0])); // throttle body
      b.build('supercharger', g);
    });
    throttle = [eng.len / 2 - 0.1, scY + 0.17, 0];
  } else {
    part('intake-manifold', [0, 0.32, -0.2], 0.16, (g) => {
      const b = new Batch();
      if (L.spec.fuel === 'carb') {
        // carburettors on short runners: in the V, or beside an inline head
        const n = L.spec.carbs ?? Math.ceil(eng.cyls.length / 2);
        const yTop = Math.max(...eng.banks.map((bk) => Math.cos(bk.a) * top));
        const yC = V ? (flat ? 0.27 : yTop + 0.03) : eng.deckH * 0.95;
        const zC = V ? 0 : -(blockW / 2 + 0.15);
        const span = eng.len - 0.12;
        const xs = Array.from({ length: n }, (_, i) => (n === 1 ? 0 : -span / 2 + (i * span) / (n - 1)));
        for (const x of xs) {
          b.add(M.aluminium, rbox(Math.min(0.09, span / n), 0.06, 0.1, [x, yC, zC], 0.012));
          b.add(M.darkMetal, box(0.03, 0.035, 0.035, [x, yC - 0.005, zC + 0.065])); // float chamber
          for (const dz of [-0.025, 0.025]) b.add(M.aluminium, lathe([[0.016, 0], [0.018, 0.035], [0.026, 0.055]], seg(14), 'y', [x, yC + 0.03, zC + dz]));
        }
        for (const ip of intakePorts) {
          const x = xs.reduce((best, v) => (Math.abs(v - ip.p[0]) < Math.abs(best - ip.p[0]) ? v : best), xs[0]);
          b.add(M.aluminium, pipe([ip.p, [ip.p[0], (ip.p[1] + yC) / 2 + 0.02, (ip.p[2] + zC) / 2], [x, yC - 0.03, zC]], 0.018, seg(10), 12));
        }
        throttle = [FRONT - 0.04, yC + 0.12, zC];
      } else if (hot) {
        // turbos fill the V, so each bank is fed from its own plenum on the outside
        const y = eng.deckH * 0.75;
        const zP = eng.width / 2 + 0.05;
        for (const ip of intakePorts) {
          const z = Math.sign(ip.p[2] || 1) * zP;
          b.add(M.aluminium, pipe([ip.p, [ip.p[0], ip.p[1] + 0.02, (ip.p[2] + z) / 2], [ip.p[0], y, z]], 0.018, seg(10), 12));
        }
        for (const s of [1, -1]) b.add(M.aluminium, cyl(0.055, eng.len - 0.08, seg(20), 'x', [0, y, s * zP]));
        const tb = [FRONT + 0.02, y, 0];
        b.add(M.aluminium, pipe([[FRONT - 0.05, y, -zP], [FRONT + 0.02, y + 0.02, -zP * 0.5], tb, [FRONT + 0.02, y + 0.02, zP * 0.5], [FRONT - 0.05, y, zP]], 0.028, seg(12), 24));
        b.add(M.aluminium, cyl(0.038, 0.07, seg(18), 'x', tb)); // throttle body
        throttle = [FRONT + 0.06, y, 0];
      } else if (e.itb) {
        // individual throttle bodies: one short trumpet per cylinder
        for (const ip of intakePorts) {
          const out = flat ? [ip.p[0], ip.p[1] + 0.12, ip.p[2] * 0.5] : [ip.p[0], ip.p[1] + 0.1, ip.p[2] * 0.4];
          b.add(M.aluminium, pipe([ip.p, [ip.p[0], (ip.p[1] + out[1]) / 2 + 0.02, (ip.p[2] + out[2]) / 2], out], 0.02, seg(12), 10));
          b.add(M.aluminium, lathe([[0.022, 0], [0.024, 0.04], [0.034, 0.07], [0.036, 0.074]], seg(16), 'y', out));
          b.add(M.darkMetal, cyl(0.004, 0.06, 6, 'x', [out[0], out[1] - 0.01, out[2]])); // throttle spindle
        }
        // carbon airbox over the trumpets
        const ys = intakePorts.map((ip) => ip.p[1]);
        const yA = Math.max(...ys) + (flat ? 0.24 : 0.22);
        b.add(M.blackPlastic, rbox(eng.len - 0.08, 0.07, flat ? 0.4 : 0.32, [0, yA, 0], 0.03, 3));
        throttle = [FRONT - 0.04, yA, 0];
      } else {
        let plenum;
        if (V) plenum = [0, Math.max(...eng.banks.map((bk) => Math.cos(bk.a) * top)) + 0.05, 0];
        else if (flat) plenum = [0, 0.29, 0];
        else plenum = [0, eng.deckH * 0.85, -(blockW / 2 + 0.16)];
        const pr = V || flat ? 0.065 : 0.055;
        b.add(M.aluminium, lathe([[0, -0.5], [0.6, -0.5], [1, -0.4], [1, 0.4], [0.7, 0.5], [0, 0.5]].map(([r, h]) => [r * pr, h * (eng.len - 0.06)]), seg(20), 'x', plenum, true));
        for (const ip of intakePorts) {
          const mid = V || flat ? [ip.p[0], (ip.p[1] + plenum[1]) / 2 + 0.03, ip.p[2] * 0.55] : [ip.p[0], ip.p[1] + 0.06, (ip.p[2] + plenum[2]) / 2];
          b.add(M.aluminium, pipe([ip.p, mid, [ip.p[0], plenum[1] - (V || flat ? pr * 0.5 : 0), plenum[2] + (V || flat ? 0 : pr * 0.4)]], 0.018, seg(10), 12));
        }
        const tb = [FRONT - 0.02, plenum[1], plenum[2]];
        b.add(M.aluminium, cyl(0.038, 0.07, seg(18), 'x', tb)); // throttle body
        b.add(M.blackPlastic, rbox(0.04, 0.05, 0.04, [tb[0], tb[1] + 0.05, tb[2]], 0.008));
        throttle = [FRONT + 0.03, plenum[1], plenum[2]];
      }
      // fuel rails + injectors
      for (const bk of L.spec.fuel === 'carb' ? [] : eng.banks) {
        const [x0, x1] = bankX(bk);
        b.add(M.aluminium, cyl(0.009, x1 - x0, 8, 'x', rot(bk, [(x0 + x1) / 2, eng.deckH + eng.headH * 0.75, inner(bk) * (blockW / 2 + 0.012)])));
      }
      b.build('intake-manifold', g);
    });
    if (e.induction?.type === 'sc') {
      part('supercharger', [0, 0.25, -0.55], 0.1, (g) => {
        const b = new Batch();
        const z = -(blockW / 2 + 0.3);
        const y = eng.deckH * 0.45;
        b.add(M.darkMetal, rbox(0.26, 0.14, 0.14, [eng.len / 2 - 0.2, y, z], 0.05, 3));
        for (let i = 0; i < 6; i++) b.add(M.darkMetal, box(0.006, 0.15, 0.15, [eng.len / 2 - 0.3 + i * 0.04, y, z]));
        b.add(M.steel, cyl(0.045, 0.03, seg(20), 'x', [eng.len / 2 + 0.02, y, z])); // drive pulley
        b.add(M.aluminium, pipe([[eng.len / 2 - 0.2, y + 0.07, z], [eng.len / 2 - 0.2, eng.deckH * 0.8, z], [eng.len / 2 - 0.2, eng.deckH * 0.85, -(blockW / 2 + 0.16)]], 0.03, seg(12), 12));
        b.build('supercharger', g);
      });
    }
  }

  // ---------------- exhaust headers → collectors (and turbos) ----------------
  const tCount = e.induction?.type === 'turbo' ? e.induction.count : 0;
  const collectors = []; // engine-local exits, one per pipe that continues downstream
  const outSide = (bk) => -inner(bk);
  const bankOut = eng.banks.map((bk) => {
    const ports = eng.cyls.filter((c) => eng.banks[c.bank] === bk).map((c) => ({ c, p: rot(bk, [c.x, eng.deckH + eng.headH * 0.42, outSide(bk) * (blockW / 2 + 0.03)]) }));
    const out = rot(bk, [0, 0, outSide(bk)]);
    const side = V ? Math.sign(out[2]) : 1;
    return { bk, ports, side };
  });
  const turbos = [];
  if (tCount) {
    if (!V) {
      // inline: all on the exhaust (right) side, split front / rear
      const z = blockW / 2 + 0.17;
      if (tCount === 1) turbos.push({ p: [0, eng.deckH * 0.55, z], feeds: [bankOut[0].ports] });
      else {
        const half = Math.ceil(bankOut[0].ports.length / 2);
        turbos.push({ p: [-eng.len * 0.22, eng.deckH * 0.5, z], feeds: [bankOut[0].ports.slice(0, half)] });
        turbos.push({ p: [eng.len * 0.22, eng.deckH * 0.5, z], feeds: [bankOut[0].ports.slice(half)] });
      }
    } else if (hot) {
      // turbos inside the V
      const y = eng.deckH * 0.85;
      if (tCount === 1) turbos.push({ p: [rearEnd - toRear * 0.08, y, 0], feeds: bankOut.map((o) => o.ports) });
      else for (const [i, o] of bankOut.entries()) turbos.push({ p: [rearEnd - toRear * (0.09 + (tCount > 2 && i > 1 ? 0.22 : 0)), y, Math.sign(o.bk.a) * 0.075], feeds: [o.ports] });
    } else if (tCount === 1 && !flat) {
      // a single turbo on a vee engine (Formula 1 layout): high at the back
      turbos.push({ p: [rearEnd + toRear * 0.05, eng.deckH * 0.8, 0], feeds: bankOut.map((o) => o.ports) });
    } else if (tCount === 1) {
      // 930: single turbo behind the engine, fed by both banks
      turbos.push({ p: [rearEnd + toRear * 0.16, -0.02, 0.18 * L.f], feeds: bankOut.map((o) => o.ports) });
    } else {
      for (const o of bankOut) {
        const z = o.side * (eng.width / 2 + 0.06);
        const per = tCount / 2;
        for (let k = 0; k < per; k++) {
          const x = per === 1 ? rearEnd - toRear * eng.len * 0.18 : rearEnd - toRear * (eng.len * 0.15 + k * eng.len * 0.4);
          const ports = per === 1 ? o.ports : o.ports.filter((_, i) => (i < o.ports.length / 2) === (k === 1));
          turbos.push({ p: [x, flat ? -0.08 : 0.05, z], feeds: [ports] });
        }
      }
    }
  }
  part('exhaust-manifold', [0, 0.1, 0.32], 0.16, (g) => {
    const b = new Batch();
    if (turbos.length) {
      for (const t of turbos) {
        for (const ports of t.feeds) {
          for (const { p } of ports) {
            const mid = [p[0] * 0.7 + t.p[0] * 0.3, (p[1] + t.p[1]) / 2, p[2] + (t.p[2] - p[2]) * 0.6];
            b.add(M.exhaust, pipe([p, [p[0], p[1] - 0.02, p[2] + Math.sign(p[2] || 1) * (hot ? -0.04 : 0.04)], mid, [t.p[0] + 0.03, t.p[1] + 0.03, t.p[2]]], 0.018, seg(10), 16));
          }
        }
        collectors.push([t.p[0] + toRear * 0.12, t.p[1] - 0.02, t.p[2]]);
      }
    } else {
      // tuned headers: equal-length primaries into one collector per bank
      for (const o of bankOut) {
        const z = (V || flat ? o.side : outSide(o.bk)) * (eng.width / 2 + 0.06);
        const col = [rearEnd - toRear * 0.06, flat ? -0.14 : -0.06, z];
        for (const { p } of o.ports) {
          b.add(M.exhaust, pipe([p, [p[0], p[1] - 0.02, p[2] + Math.sign(p[2] || 1) * 0.05], [p[0] * 0.6 + col[0] * 0.4, (p[1] + col[1]) / 2, col[2]], col], 0.018, seg(10), 18));
        }
        b.add(M.exhaust, lathe([[0.03, 0], [0.045, 0.06], [0.03, 0.1]], seg(16), 'x', [col[0] - (toRear > 0 ? 0 : 0.1), col[1], col[2]]));
        collectors.push([col[0] + toRear * 0.1, col[1], col[2]]);
      }
    }
    // heat shields
    for (const o of bankOut) {
      if (!o.ports.length) continue;
      const p0 = o.ports[0].p;
      b.add(M.aluminium, rbox(eng.len * 0.8, 0.08, 0.008, [0, p0[1] - 0.05, p0[2] + Math.sign(p0[2] || 1) * (hot ? -0.07 : 0.07)], 0.004));
    }
    b.build('exhaust-manifold', g);
  });

  if (turbos.length) {
    part('turbocharger', [0, 0.32, 0.45], 0.1, (g) => {
      for (const t of turbos) {
        const b = new Batch();
        const [x, y, z] = t.p;
        const s = toRear; // turbine (hot side) towards the back of the car
        b.add(M.castIron, xform(new THREE.TorusGeometry(0.045, 0.024, seg(10), seg(22)), { p: [x + s * 0.03, y, z], r: [0, Math.PI / 2, 0] }));
        b.add(M.castIron, cyl(0.048, 0.06, seg(20), 'x', [x + s * 0.03, y, z]));
        b.add(M.castIron, cyl(0.033, 0.06, seg(16), 'x', [x + s * 0.08, y, z])); // outlet
        b.add(M.aluminium, cyl(0.03, 0.05, seg(16), 'x', [x - s * 0.02, y, z])); // bearing housing
        b.add(M.aluminium, xform(new THREE.TorusGeometry(0.048, 0.022, seg(10), seg(22)), { p: [x - s * 0.07, y, z], r: [0, Math.PI / 2, 0] }));
        b.add(M.aluminium, cyl(0.034, 0.07, seg(20), 'x', [x - s * 0.11, y, z], 0.04, true)); // inlet
        b.add(M.castIron, cyl(0.012, 0.05, 8, 'y', [x + s * 0.04, y + 0.06, z])); // wastegate actuator
        b.build('turbocharger', g);
        const wheel = new THREE.Group();
        wheel.position.set(x - s * 0.09, y, z);
        const wb = new Batch();
        wb.add(M.aluminium, cyl(0.008, 0.05, 10, 'x', [0, 0, 0], 0.016));
        for (let i = 0; i < 7; i++) wb.add(M.aluminium, box(0.04, 0.002, 0.058).rotateX((i / 7) * Math.PI * 2));
        wb.build('compressor-wheel', wheel);
        g.add(wheel);
        anim.turbos.push(wheel);
        t.cold = [x - s * 0.07, y + 0.06, z]; // compressor outlet
        t.inlet = [x - s * 0.15, y, z];
      }
    });
  }

  // ---------------- engine mounts ----------------
  part('engine-mounts', [0, -0.1, 0], 0.35, (g) => {
    const b = new Batch();
    const mz = crankcaseW / 2 + 0.03;
    for (const s of [1, -1]) {
      b.add(M.darkMetal, rbox(0.08, 0.06, 0.04, [0.05, ccBot + 0.02, s * mz], 0.008));
      b.add(M.darkMetal, cyl(0.03, 0.05, seg(14), 'y', [0.05, ccBot - 0.06, s * (mz + 0.05)]));
      b.add(M.darkMetal, rod([0.05, ccBot + 0.01, s * mz], [0.05, ccBot - 0.04, s * (mz + 0.05)], 0.012, 8));
    }
    b.build('engine-mounts', g);
  });

  anim.collectors = collectors;
  anim.turbosSpec = turbos;
  anim.throttle = throttle;
  return anim;
}

// ---------------------------------------------------------------------------
// Wankel rotary (13B-REW twin-turbo, R26B four-rotor)
// ---------------------------------------------------------------------------
function buildRotary(kit, L) {
  const { M, seg, frame } = kit;
  const part = (id, explode, delay, build) => kit.part(id, explode, delay, build, frame);
  const eng = L.eng;
  const anim = { eng, rotors: [], pulleys: [], turbos: [], cams: [] };
  const H = eng.len / 2;
  const e = eng.rotorE;
  const R = eng.rotorR;
  const wall = 0.035;
  const plate = 0.025;
  // housing / plate x positions from the rear: plate, housing, plate, housing, plate (one housing per rotor)
  const xs = [];
  let x = -H + 0.03;
  for (let i = 0; i < 2 * eng.cyl + 1; i++) {
    const w = i % 2 ? eng.housingW : plate;
    xs.push({ x: x + w / 2, w, housing: i % 2 === 1 });
    x += w;
  }
  const trochoid = (scale = 1, grow = 0, n = 72) => {
    const pts = [];
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      const y = e * Math.cos(3 * t) + R * Math.cos(t);
      const z = e * Math.sin(3 * t) + R * Math.sin(t);
      const k = Math.hypot(y, z);
      pts.push([(y / k) * (k * scale + grow), (z / k) * (k * scale + grow)]);
    }
    return pts;
  };
  // rotor housings are taller (along y) than wide: trochoid long axis vertical
  const housingGeo = (w) => {
    const shape = new THREE.Shape(trochoid(1, wall + 0.02, 48).map(([u, v]) => new THREE.Vector2(u, v)));
    shape.holes.push(new THREE.Path(trochoid(1, 0, 72).reverse().map(([u, v]) => new THREE.Vector2(u, v))));
    const g = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false, curveSegments: 4 });
    // shape (u, v) → engine (y, z); extrusion along +Z → engine +X
    g.translate(0, 0, -w / 2).rotateY(Math.PI / 2);
    return g;
  };

  part('rotor-housings', [0, 0.36, 0], 0.25, (g) => {
    const b = new Batch();
    for (const s of xs) {
      if (s.housing) {
        b.add(M.aluminium, housingGeo(s.w).translate(s.x, 0, 0));
        // spark plugs (leading + trailing) on the intake-free side
        for (const dy of L.spec.plugs === 3 ? [-0.07, -0.01, 0.05] : [-0.04, 0.03]) b.add(M.steel, cyl(0.008, 0.05, 8, 'z', [s.x, dy, -(R + e + 0.055)]));
      } else {
        b.add(M.castIron, rbox(s.w, 2 * (R + e) + 0.09, 2 * (R - e) + 0.12, [s.x, 0, 0], 0.03));
      }
    }
    // tension bolts through the stack
    for (const [y, z] of [[0.16, 0.08], [0.16, -0.08], [-0.16, 0.08], [-0.16, -0.08], [0, 0.12], [0, -0.12]]) b.add(M.steel, cyl(0.006, eng.len - 0.05, 8, 'x', [0, y, z]));
    b.build('rotor-housings', g);
  });

  part('rotors', [0, 0.1, -0.5], 0.3, (g) => {
    // Reuleaux-like rotor with three flanks and a recess in each face
    const n = seg(36);
    const pts = [];
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      // apices at 0, 120, 240 degrees
      const k = Math.cos(3 * t);
      const r = R - e * 2.2 * (1 - k) * 0.5 - 0.003;
      pts.push([Math.cos(t) * r, Math.sin(t) * r]);
    }
    for (const [i, s] of xs.filter((s) => s.housing).entries()) {
      const pivot = new THREE.Group();
      pivot.position.set(s.x, 0, 0);
      const b = new Batch();
      const geo = extrude(pts, s.w - 0.004, 0.003);
      geo.translate(0, 0, -(s.w - 0.004) / 2).rotateY(Math.PI / 2);
      b.add(M.castIron, geo);
      b.add(M.steel, cyl(0.06, s.w + 0.004, seg(24), 'x', [0, 0, 0])); // internal gear
      b.build('rotor', pivot);
      pivot.userData.phase = i * Math.PI;
      g.add(pivot);
      anim.rotors.push(pivot);
    }
  });

  part('eccentric-shaft', [0, -0.06, 0], 0.32, (g) => {
    const pivot = new THREE.Group();
    const b = new Batch();
    b.add(M.steel, cyl(0.022, eng.len + 0.16, seg(16), 'x', [0.04, 0, 0]));
    for (const [i, s] of xs.filter((s) => s.housing).entries()) {
      const ph = i * Math.PI;
      b.add(M.steel, cyl(0.05, s.w * 0.8, seg(22), 'x', [s.x, Math.cos(ph) * e, Math.sin(ph) * e])); // eccentric lobe
    }
    b.add(M.steel, cyl(0.05, 0.02, seg(20), 'x', [-H - 0.005, 0, 0]));
    b.build('eccentric-shaft', pivot);
    g.add(pivot);
    anim.crank = pivot;
  });

  part('oil-pan', [0, -0.15, 0], 0.3, (g) => {
    const b = new Batch();
    b.add(M.aluminium, rbox(eng.len - 0.04, 0.1, 0.24, [0, -(R + e) - 0.09, 0], 0.02));
    b.build('oil-pan', g);
  });

  const BX = H + 0.08;
  const pulleys = [
    { id: 'crank', y: 0, z: 0, r: 0.07 },
    { id: 'wp', y: 0.17, z: 0.04, r: 0.045 },
    { id: 'alt', y: 0.2, z: -0.16, r: 0.032 },
    { id: 'ac', y: -0.05, z: 0.21, r: 0.05 },
  ].filter((p) => p.id !== 'ac' || L.spec.ac !== false);
  part('accessory-drive', [0.45, 0, 0], 0.2, (g) => {
    const b = new Batch();
    b.add(M.hose, belt(hull(pulleys.map((p) => ({ ...p, r: p.r + 0.002 }))), BX, 0.02, 0.005, 10));
    b.build('belt', g);
    for (const p of pulleys) {
      const pivot = new THREE.Group();
      pivot.position.set(BX, p.y, p.z);
      const pb = new Batch();
      pb.add(M.steel, lathe([[0.008, -0.014], [p.r, -0.014], [p.r, 0.014], [0.008, 0.014]], seg(24), 'x'));
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        pb.add(M.steel, cyl(p.r * 0.15, 0.032, 8, 'x', [0, Math.cos(a) * p.r * 0.55, Math.sin(a) * p.r * 0.55]));
      }
      pb.build(`pulley-${p.id}`, pivot);
      pivot.userData.ratio = 0.07 / p.r;
      g.add(pivot);
      anim.pulleys.push(pivot);
    }
  });
  part('alternator', [0.12, 0.2, -0.3], 0.18, (g) => {
    const b = new Batch();
    b.add(M.aluminium, cyl(0.06, 0.1, seg(22), 'x', [H - 0.02, 0.2, -0.16]));
    if (L.spec.ac !== false) b.add(M.aluminium, cyl(0.055, 0.11, seg(20), 'x', [H - 0.02, -0.05, 0.21]));
    b.build('alternator', g);
  });

  // intake: long runners over the top (left), or open trumpets on a racing four-rotor
  const trumpets = /trumpet/i.test(L.spec.engine.induction?.note ?? '');
  part('intake-manifold', [0, 0.35, -0.2], 0.16, (g) => {
    const b = new Batch();
    const plenum = [0.02, R + e + 0.12, -0.05];
    if (!trumpets) b.add(M.aluminium, rbox(eng.len + 0.06, 0.09, 0.2, plenum, 0.03, 3));
    for (const s of xs.filter((s) => s.housing)) {
      for (const dz of [-0.03, 0.03]) {
        b.add(M.aluminium, pipe([[s.x + dz, plenum[1] - 0.04, plenum[2] - 0.06], [s.x + dz, 0.1, -(R + e + 0.03)], [s.x + dz, 0.02, -(R + e + 0.03)]], 0.017, seg(10), 14));
        if (trumpets) b.add(M.aluminium, cyl(0.017, 0.07, seg(14), 'y', [s.x + dz, plenum[1] - 0.005, plenum[2] - 0.06], 0.029, true));
      }
    }
    if (!trumpets) b.add(M.aluminium, cyl(0.035, 0.07, seg(18), 'x', [H + 0.03, plenum[1], plenum[2]])); // throttle body
    b.build('intake-manifold', g);
    anim.throttle = [H + 0.07, plenum[1], plenum[2]];
  });
  // exhaust: to the sequential turbos, or straight to the tail pipes on the naturally aspirated R26B
  const turbos = L.spec.engine.induction?.type === 'turbo' ? [
    { p: [-0.05, -0.02, R + e + 0.16] },
    { p: [0.12, 0.1, R + e + 0.14] },
  ] : [];
  const collectors = [];
  part('exhaust-manifold', [0, 0.1, 0.32], 0.16, (g) => {
    const b = new Batch();
    for (const s of xs.filter((s) => s.housing)) {
      const ends = turbos.length ? turbos.map((t) => [t.p[0] + 0.03, t.p[1], t.p[2]]) : [[-H - 0.06, -0.08, R + e + 0.12]];
      for (const end of ends) b.add(M.exhaust, pipe([[s.x, -0.04, R + e + 0.03], [s.x, -0.03, R + e + 0.09], end], 0.02, seg(10), 12));
    }
    b.build('exhaust-manifold', g);
    collectors.push([-H - 0.06, -0.08, R + e + 0.12]);
  });
  if (turbos.length) part('turbocharger', [0, 0.32, 0.45], 0.1, (g) => {
    for (const t of turbos) {
      const b = new Batch();
      const [x, y, z] = t.p;
      b.add(M.castIron, xform(new THREE.TorusGeometry(0.04, 0.02, seg(10), seg(20)), { p: [x - 0.03, y, z], r: [0, Math.PI / 2, 0] }));
      b.add(M.castIron, cyl(0.042, 0.05, seg(18), 'x', [x - 0.03, y, z]));
      b.add(M.aluminium, cyl(0.026, 0.04, seg(14), 'x', [x + 0.01, y, z]));
      b.add(M.aluminium, xform(new THREE.TorusGeometry(0.042, 0.02, seg(10), seg(20)), { p: [x + 0.05, y, z], r: [0, Math.PI / 2, 0] }));
      b.add(M.aluminium, cyl(0.03, 0.05, seg(18), 'x', [x + 0.09, y, z], 0.034, true));
      b.build('turbocharger', g);
      const wheel = new THREE.Group();
      wheel.position.set(x + 0.08, y, z);
      const wb = new Batch();
      for (let i = 0; i < 7; i++) wb.add(M.aluminium, box(0.035, 0.002, 0.05).rotateX((i / 7) * Math.PI * 2));
      wb.build('compressor-wheel', wheel);
      g.add(wheel);
      anim.turbos.push(wheel);
      t.cold = [x + 0.05, y + 0.05, z];
      t.inlet = [x + 0.13, y, z];
    }
  });
  part('engine-mounts', [0, -0.1, 0], 0.35, (g) => {
    const b = new Batch();
    for (const s of [1, -1]) {
      b.add(M.darkMetal, rbox(0.08, 0.06, 0.04, [0, -0.08, s * 0.2], 0.008));
      b.add(M.darkMetal, cyl(0.03, 0.05, seg(14), 'y', [0, -0.16, s * 0.25]));
    }
    b.build('engine-mounts', g);
  });

  anim.collectors = collectors;
  anim.turbosSpec = turbos;
  return anim;
}

// ---------------------------------------------------------------------------

/** Sort pulley/sprocket centres counter-clockwise (as seen from +X) for belt(). */
function hull(pts) {
  const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  const cz = pts.reduce((s, p) => s + p.z, 0) / pts.length;
  const ang = (p) => {
    const a = Math.atan2(p.z - cz, p.y - cy);
    return a < 0 ? a + Math.PI * 2 : a;
  };
  return [...pts].sort((a, b) => ang(a) - ang(b));
}

/** Egg-shaped cam lobe outline: base circle + lift nose (pointing +X). */
function camLobe(base, lift, n) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const c = Math.cos(a);
    const r = base + lift * Math.pow(Math.max(0, c), 3);
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return pts;
}

/** Sprocket: toothed disc in the YZ plane at local x. */
function gear(r, w, teeth, x) {
  const pts = [];
  const n = teeth * 2;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = i % 2 ? r : r - 0.005;
    pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
  }
  const g = extrude(pts, w, 0);
  g.translate(0, 0, -w / 2).rotateY(Math.PI / 2);
  return g.translate(x, 0, 0);
}

/**
 * Poses the moving engine parts for crank angle `theta` (radians, about +X).
 * Piston engines: slider-crank per cylinder in its bank's frame (with the VR row
 * offset). Wankel: rotors orbit the eccentric at shaft speed and turn at 1/3 of it.
 */
const _m4 = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _qq = new THREE.Quaternion();
const _e = new THREE.Euler();
const _one = new THREE.Vector3(1, 1, 1);
export function poseEngine(anim, theta) {
  if (!anim) return;
  if (anim.crank) anim.crank.rotation.x = theta;
  const eng = anim.eng;
  if (anim.rotors) {
    for (const r of anim.rotors) {
      const a = theta + r.userData.phase;
      r.position.y = Math.cos(a) * eng.rotorE;
      r.position.z = Math.sin(a) * eng.rotorE;
      r.rotation.x = a / 3;
    }
  }
  if (anim.pistons) {
    const { pistons, rods } = anim.pistons;
    const R = eng.r;
    const Lr = eng.rodL;
    eng.cyls.forEach((c, i) => {
      const a = eng.banks[c.bank].a;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const ang = theta + c.phase - a;
      const py = Math.cos(ang) * R;
      const pz = Math.sin(ang) * R;
      const dz = c.dz - pz;
      const pistonY = py + Math.sqrt(Math.max(1e-6, Lr * Lr - dz * dz));
      _m4.compose(_p.set(c.x, pistonY * ca - c.dz * sa, pistonY * sa + c.dz * ca), _qq.setFromEuler(_e.set(a, 0, 0)), _one);
      pistons.setMatrixAt(i, _m4);
      const beta = Math.atan2(dz, pistonY - py);
      _m4.compose(_p.set(c.x, py * ca - pz * sa, py * sa + pz * ca), _qq.setFromEuler(_e.set(a + beta, 0, 0)), _one);
      rods.setMatrixAt(i, _m4);
    });
    pistons.instanceMatrix.needsUpdate = true;
    rods.instanceMatrix.needsUpdate = true;
  }
  for (const c of anim.cams ?? []) c.rotation.x = theta / 2 + c.userData.offset;
  for (const p of anim.pulleys ?? []) p.rotation.x = theta * p.userData.ratio;
}

export { toCar };
