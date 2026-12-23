import * as THREE from 'three';
import { Batch, cyl, rbox, box, pipe, lathe, xform } from './build.js';
import { toCar } from './layout.js';

/**
 * Cooling and charge air, placed where each car really has them:
 *   front radiator pack in the nose, side radiators in the intakes ahead of the
 *   rear wheels (mid engines), or none at all (air-cooled 930: engine-driven blower
 *   on top of the engine + an oil cooler in the front wing);
 *   intercoolers in the nose (front engines), in the side intakes (mid engines) or
 *   on top of the engine (930); the charge pipes from the turbos through them to
 *   the throttle; air filters.
 * Returns { fan } for the animation.
 */
export function buildCooling(kit, L, engAnim) {
  const { M, seg, part } = kit;
  const { spec, car } = L;
  const eng = L.eng;
  const anim = {};
  const wy = car.wheelY;
  const hw = car.halfWidth;
  const rads = spec.radiators;
  const front = spec.layout === 'front' || spec.layout === 'front-mid';
  const RAD_X = car.front - 0.32;
  const radY = wy + 0.12;
  const radHalf = Math.min(0.4, hw - 0.3);
  // water pump outlet on the engine's timing end
  const pump = eng ? toCar(L, [eng.len / 2 + 0.06, eng.kind === 'rotary' ? 0.17 : 0.15, 0]) : [car.axleR + 0.4, wy + 0.15, 0];

  const radiator = (b, p, w, h, yaw = 0) => {
    const g = new Batch();
    g.add(M.darkMetal, box(0.03, h, w));
    for (let i = 0; i < Math.round(h / 0.02); i++) g.add(M.aluminium, box(0.032, 0.004, w, [0, -h / 2 + 0.01 + i * 0.02, 0]));
    for (const s of [1, -1]) g.add(M.hose, rbox(0.05, h + 0.04, 0.045, [0, 0, s * (w / 2 + 0.02)], 0.01));
    const grp = g.build('rad');
    for (const m of grp.children) b.add(m.material, xform(m.geometry, { p, r: [0, yaw, 0] }));
  };

  if (rads === 'front' || rads === 'both') {
    part('radiator', [0.65, 0.05, 0], 0.08, (g) => {
      const b = new Batch();
      radiator(b, [RAD_X, radY, 0], radHalf * 2, 0.34);
      // long hoses: up front (front engines) or down the sills to a mid / rear engine
      if (front) {
        b.add(M.hose, pipe([pump, [pump[0] + 0.15, pump[1] + 0.05, -0.15], [RAD_X - 0.1, radY + 0.12, -radHalf + 0.05], [RAD_X - 0.02, radY + 0.12, -radHalf]], 0.02, seg(10), 20));
        b.add(M.hose, pipe([[pump[0], pump[1] - 0.12, 0.05], [pump[0] + 0.15, radY - 0.1, 0.2], [RAD_X - 0.02, radY - 0.12, radHalf]], 0.02, seg(10), 20));
      } else {
        for (const s of [1, -1]) {
          // coolant lines run inside the sills, clear of the front wheels
          const FXa = car.axleF;
          const RXa = car.axleR;
          const back = pump[0] < RXa ? Math.max(pump[0] + 0.25, RXa - 0.2) : RXa + 0.55;
          b.add(M.aluminium, pipe([
            [RAD_X - 0.04, radY - 0.12, s * radHalf * 0.8], [FXa - 0.05, 0.2, s * 0.4], [FXa - 0.45, 0.17, s * 0.5],
            [RXa + 0.8, 0.17, s * 0.5], [back, 0.2, s * 0.3], [pump[0], pump[1] - 0.1, s * 0.12],
          ], 0.016, seg(8), 60));
        }
      }
      b.build('radiator', g);
    });
    if (spec.type !== 'f1') part('cooling-fan', [0.42, 0.05, 0], 0.1, (g) => {
      const b = new Batch();
      const fx = RAD_X - 0.035;
      b.add(M.blackPlastic, rbox(0.02, 0.36, radHalf * 2 - 0.04, [fx, radY, 0], 0.01));
      for (const z of radHalf > 0.3 ? [-radHalf * 0.5, radHalf * 0.5] : [0]) {
        b.add(M.blackPlastic, lathe([[0.15, -0.025], [0.16, -0.025], [0.16, 0.02], [0.15, 0.02]], seg(28), 'x', [fx - 0.025, radY, z]));
        b.add(M.blackPlastic, cyl(0.04, 0.05, seg(18), 'x', [fx - 0.045, radY, z]));
      }
      b.build('fan-shroud', g);
      const fan = new THREE.Group();
      fan.position.set(fx - 0.07, radY, radHalf > 0.3 ? -radHalf * 0.5 : 0);
      const fb = new Batch();
      fb.add(M.blackPlastic, cyl(0.032, 0.03, seg(16), 'x'));
      for (let i = 0; i < 7; i++) fb.add(M.blackPlastic, xform(rbox(0.006, 0.12, 0.045, [0, 0.085, 0], 0.003), { r: [0, 0.45, 0] }).rotateX((i / 7) * Math.PI * 2));
      fb.build('fan', fan);
      g.add(fan);
      anim.fan = fan;
    });
  }
  if (rads === 'side' || rads === 'both') {
    part('radiator', [0.1, 0.25, 0], 0.08, (g) => {
      const b = new Batch();
      const x = car.axleR + 0.78;
      for (const s of [1, -1]) {
        radiator(b, [x, wy + 0.16, s * (hw - 0.2)], 0.36, 0.32, s * 0.55);
        b.add(M.hose, pipe([[x - 0.05, wy + 0.1, s * (hw - 0.3)], [x - 0.3, wy, s * 0.35], [pump[0], pump[1] - 0.05, s * 0.1]], 0.02, seg(10), 18));
      }
      b.build('radiator', g);
    });
  }
  if (rads === 'rear') {
    // radiators in the tail, either side of the gearbox, fed by ducts in the rear wings (Lexus LFA)
    part('radiator', [-0.45, 0.2, 0], 0.08, (g) => {
      const b = new Batch();
      const x = car.rear + 0.32;
      for (const s of [1, -1]) {
        radiator(b, [x, wy + 0.12, s * (hw - 0.32)], 0.34, 0.3, s * 0.35);
        b.add(M.hose, pipe([[x + 0.05, wy + 0.08, s * (hw - 0.42)], [x + 0.35, wy - 0.02, s * 0.45], [car.axleR + 0.3, 0.2, s * 0.45], [car.axleF - 0.4, 0.18, s * 0.45], [pump[0] - 0.1, pump[1] - 0.05, s * 0.12]], 0.018, seg(8), 40));
      }
      b.build('radiator', g);
    });
    part('cooling-fan', [-0.3, 0.2, 0], 0.1, (g) => {
      const b = new Batch();
      const x = car.rear + 0.29;
      for (const s of [1, -1]) {
        b.add(M.blackPlastic, xform(lathe([[0.13, -0.02], [0.14, -0.02], [0.14, 0.02], [0.13, 0.02]], seg(24), 'x'), { p: [x, wy + 0.12, s * (hw - 0.32)], r: [0, s * 0.35, 0] }));
        b.add(M.blackPlastic, xform(cyl(0.035, 0.04, seg(16), 'x'), { p: [x, wy + 0.12, s * (hw - 0.32)], r: [0, s * 0.35, 0] }));
      }
      b.build('fan-shroud', g);
    });
  }
  // 917: the big fan lies flat on top of the flat-12; on the 911 it stands upright
  const flatFan = rads === 'none' && spec.layout === 'mid';
  if (flatFan && eng) {
    part('cooling-fan', [0, 0.6, 0], 0.1, (g) => {
      const b = new Batch();
      const p = [eng.x, eng.crankY + 0.34, 0];
      b.add(M.blackPlastic, lathe([[0.2, -0.04], [0.22, -0.04], [0.22, 0.04], [0.2, 0.04]], seg(36), 'y', p));
      b.add(M.blackPlastic, rbox(eng.len, 0.05, 0.62, [eng.x, eng.crankY + 0.27, 0], 0.02));
      b.build('fan-shroud', g);
      const mount = new THREE.Group();
      mount.position.fromArray(p);
      mount.rotation.z = Math.PI / 2; // the fan's spin axis (x) points up
      const fan = new THREE.Group();
      const fb = new Batch();
      for (let i = 0; i < 12; i++) fb.add(M.aluminium, xform(rbox(0.03, 0.13, 0.004, [0, 0.125, 0], 0.002), { r: [0.4, 0, 0] }).rotateX((i / 12) * Math.PI * 2));
      fb.add(M.aluminium, cyl(0.07, 0.04, seg(18), 'x'));
      fb.build('fan', fan);
      mount.add(fan);
      g.add(mount);
      anim.fan = fan;
    });
    part('radiator', [0.65, 0.05, 0], 0.08, (g) => {
      // engine oil coolers in the nose, oil lines down the sills
      const b = new Batch();
      const p = [car.front - 0.34, wy + 0.04, 0];
      radiator(b, p, 0.5, 0.2);
      for (const s of [1, -1]) b.add(M.hose, pipe([[p[0] - 0.03, p[1] - 0.05, s * 0.24], [car.axleF - 0.3, 0.18, s * 0.5], [car.axleR + 0.8, 0.18, s * 0.5], [eng.x + eng.len / 2, eng.crankY - 0.1, s * 0.2]], 0.014, seg(8), 40));
      b.build('radiator', g);
    });
  }
  if (rads === 'none' && eng && !flatFan) {
    // air-cooled: an upright blower on top of the engine, driven off the crank by a belt
    part('cooling-fan', [0, 0.6, 0], 0.1, (g) => {
      const p = toCar(L, [eng.len / 2 - 0.05, 0.36, 0]);
      const b = new Batch();
      b.add(M.blackPlastic, lathe([[0.15, -0.06], [0.17, -0.06], [0.17, 0.06], [0.15, 0.06]], seg(32), 'x', p));
      b.add(M.blackPlastic, rbox(0.5, 0.06, 0.7, [p[0] + L.f * 0.25 * -1, p[1] - 0.14, 0], 0.02)); // cooling shroud over the barrels
      b.add(M.aluminium, cyl(0.06, 0.16, seg(20), 'x', [p[0] - L.f * 0.12, p[1], 0])); // alternator in the fan hub
      b.build('fan-shroud', g);
      const fan = new THREE.Group();
      fan.position.fromArray(p);
      const fb = new Batch();
      for (let i = 0; i < 11; i++) fb.add(M.aluminium, xform(rbox(0.04, 0.1, 0.004, [0, 0.1, 0], 0.002), { r: [0.4, 0, 0] }).rotateX((i / 11) * Math.PI * 2));
      fb.add(M.aluminium, cyl(0.05, 0.05, seg(18), 'x'));
      fb.build('fan', fan);
      g.add(fan);
      anim.fan = fan;
    });
    part('radiator', [0.5, 0.1, 0.3], 0.08, (g) => {
      // engine oil cooler in the front right wing, oil lines down the sill
      const b = new Batch();
      const p = [car.front - 0.3, wy + 0.04, hw - 0.28];
      radiator(b, p, 0.3, 0.2);
      b.add(M.hose, pipe([[p[0] - 0.05, p[1] - 0.05, p[2]], [car.axleF - 0.2, 0.18, hw - 0.25], [car.axleR + 0.4, 0.18, hw - 0.25], [eng.x, eng.crankY - 0.1, 0.25]], 0.012, seg(8), 40));
      b.build('radiator', g);
    });
  }

  // -------- charge air --------
  const turbos = engAnim?.turbosSpec ?? [];
  const isTurbo = eng && turbos.length && spec.engine.induction?.type === 'turbo';
  if (isTurbo) {
    const ics = [];
    const topMounted = /top-mounted/i.test(spec.engine.induction.note ?? '');
    const nose = front && !topMounted; // pipes run to an intercooler in the nose
    if (spec.layout === 'rear' || topMounted) ics.push({ p: toCar(L, [-L.f * eng.len * 0.1, 0.42, 0]), w: 0.5, h: 0.06, d: 0.3, flat: true });
    else if (front) ics.push({ p: [car.front - 0.16, wy - 0.05, 0], w: Math.min(0.72, hw * 2 - 0.5), h: 0.14, d: 0.05 });
    else for (const s of [1, -1]) ics.push({ p: [car.axleR + 0.55, wy + 0.25, s * (hw - 0.26)], w: 0.3, h: 0.22, d: 0.05, yaw: s * 0.5 });
    part('intercooler', nose ? [0.85, -0.05, 0] : [0, 0.5, 0], 0.05, (g) => {
      const b = new Batch();
      for (const ic of ics) {
        const core = box(ic.d, ic.h, ic.w);
        b.add(M.aluminium, xform(core, { p: ic.p, r: [0, ic.yaw ?? 0, 0] }));
        const n = Math.round(ic.h / 0.012);
        for (let i = 0; i < n; i++) b.add(M.darkMetal, xform(box(ic.d + 0.002, 0.004, ic.w), { p: [ic.p[0], ic.p[1] - ic.h / 2 + 0.006 + i * 0.012, ic.p[2]], r: [0, ic.yaw ?? 0, 0] }));
      }
      b.build('intercooler', g);
    });
    part('charge-pipes', [0.4, 0.25, 0], 0.07, (g) => {
      const b = new Batch();
      const thr = toCar(L, engAnim.throttle ?? [eng.len / 2, 0.3, 0]);
      turbos.forEach((t, i) => {
        const cold = toCar(L, t.cold ?? t.p);
        const ic = ics[Math.min(i, ics.length - 1)];
        if (ics.length > 1) {
          // one turbo per side: each through its own side intercooler
          const icS = ics.find((q) => Math.sign(q.p[2]) === Math.sign(cold[2])) ?? ic;
          b.add(M.aluminium, pipe([cold, [(cold[0] + icS.p[0]) / 2, cold[1] + 0.15, (cold[2] + icS.p[2]) / 2], [icS.p[0] - 0.05, icS.p[1], icS.p[2]]], 0.026, seg(12), 20));
          b.add(M.aluminium, pipe([[icS.p[0] + 0.05, icS.p[1] + 0.05, icS.p[2]], [(icS.p[0] + thr[0]) / 2, thr[1] + 0.1, icS.p[2] * 0.5], thr], 0.026, seg(12), 20));
        } else {
          // each turbo enters the intercooler at its own end; one outlet goes to the throttle
          const side = Math.sign(cold[2]) || 1;
          const into = nose ? [ic.p[0] - 0.03, ic.p[1], side * (ic.w / 2 - 0.05)] : [ic.p[0], ic.p[1], ic.p[2] + 0.1];
          const down = nose ? [cold[0] + 0.12, (cold[1] + ic.p[1]) / 2, side * Math.max(Math.abs(cold[2]), ic.w / 2 - 0.05)] : [(cold[0] + ic.p[0]) / 2, Math.max(cold[1], ic.p[1]) + 0.08, (cold[2] + ic.p[2]) / 2];
          const pts = nose ? [cold, down, [ic.p[0] - 0.12, ic.p[1] + 0.02, into[2]], into] : [cold, down, into];
          b.add(M.aluminium, pipe(pts, 0.026, seg(12), 28));
          if (i === 0) {
            const other = turbos.length > 1 && Math.sign(toCar(L, turbos[1].cold ?? turbos[1].p)[2]) !== side;
            const oz = nose ? (other ? 0 : -side * (ic.w / 2 - 0.05)) : 0;
            const out = nose ? [ic.p[0] - 0.03, ic.p[1] + (other ? ic.h / 2 : 0), oz] : [ic.p[0], ic.p[1], ic.p[2] - 0.1];
            const route = front
              ? [out, [out[0] - 0.12, out[1] + 0.06, oz], [thr[0] + 0.15, thr[1], thr[2] * 0.5 + oz * 0.5], thr]
              : [out, [(out[0] + thr[0]) / 2, Math.max(out[1], thr[1]) + 0.05, out[2] * 0.5], thr];
            b.add(M.aluminium, pipe(route, 0.026, seg(12), 28));
          }
        }
      });
      b.build('charge-pipes', g);
    });
  }

  // -------- air filters --------
  if (eng) {
    part('air-filter', [0.3, 0.35, 0.1], 0.06, (g) => {
      const b = new Batch();
      if (isTurbo) {
        for (const t of turbos) {
          const inlet = toCar(L, t.inlet ?? t.p);
          const dir = Math.sign(inlet[0] - toCar(L, t.p)[0]) || 1;
          b.add(M.blackPlastic, pipe([inlet, [inlet[0] + dir * 0.08, inlet[1] + 0.03, inlet[2]]], 0.035, seg(12), 4));
          const cone = lathe([[0.04, 0], [0.06, 0.02], [0.06, 0.12], [0.03, 0.15], [0, 0.15]], seg(18), 'x', [0, 0, 0], true);
          if (dir < 0) cone.rotateY(Math.PI);
          b.add(M.darkMetal, cone.translate(inlet[0] + dir * 0.08, inlet[1] + 0.03, inlet[2]));
        }
      } else {
        const thr = toCar(L, engAnim.throttle ?? [eng.len / 2, 0.3, 0]);
        const box0 = [thr[0] + L.f * 0.18, thr[1] + 0.04, thr[2] + 0.22];
        b.add(M.blackPlastic, rbox(0.22, 0.12, 0.2, box0, 0.03, 3));
        b.add(M.blackPlastic, pipe([[box0[0] - L.f * 0.1, box0[1], box0[2] - 0.08], [thr[0] + L.f * 0.04, thr[1], thr[2]]], 0.035, seg(12), 10));
      }
      b.build('air-filter', g);
    });
  }
  return anim;
}
