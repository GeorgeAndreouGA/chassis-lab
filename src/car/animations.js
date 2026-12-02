import * as THREE from 'three';
import { DIM, CORNERS } from './dimensions.js';
import { clamp, damp } from '../core/math.js';

/**
 * ANIMATIONS — owner: "lights & animations" thread.
 *
 * Everything here is physically motivated but cheap (no per-frame allocation, no
 * geometry rebuilds) and returns `true` from update() only while something moves,
 * so the GPU idles when the car is still.
 *
 *  - Closing panels run on damped springs. Doors swing on an inclined hinge axis
 *    (they rise slightly as they open), overshoot a touch against the check strap
 *    and bounce off the seal when slammed. Hood and trunk ease like gas struts and
 *    show the struts themselves.
 *  - Steering uses true Ackermann geometry: the inner front wheel turns more than
 *    the outer one so all four wheels roll around one turn centre. Each wheel spins
 *    at its own speed (the differential at work) and the steering wheel turns at a
 *    13:1 ratio (about 2.5 turns lock to lock).
 *  - Driving: speed follows the slider with realistic acceleration/braking limits,
 *    the body pitches (dive/squat) and rolls in corners, the floor rolls past
 *    underneath (moving grid that also curves when you steer).
 *  - Turntable spins up/down smoothly, hoist eases, engine idle adds a slight shake.
 *
 * Publishes `ctx.vehicle` = { speed (m/s), accel (m/s²), braking, steer, yawRate }
 * for other modules (lights use it for automatic brake lights).
 *
 * Steering wheel hook for the interior thread: if a Group named `steeringWheel`
 * exists under anchors.interior, it is rotated about its LOCAL X axis (= the column
 * axis, pointing forwards) by the steering-wheel angle; positive = clockwise as the
 * driver sees it (right turn). Its rest rotation is preserved.
 */

const DOOR_MAX = THREE.MathUtils.degToRad(66);
const DOOR_TILT = THREE.MathUtils.degToRad(3.5); // hinge axis lean → door lifts as it opens
const HOOD_MAX = THREE.MathUtils.degToRad(57);
const TRUNK_MAX = THREE.MathUtils.degToRad(60);
const STEER_MAX = THREE.MathUtils.degToRad(35); // mean road-wheel angle at full lock
const STEER_RATIO = 13;
const HOIST_HEIGHT = 1.4;
const ACCEL_MAX = 3.5; // m/s²
const BRAKE_MAX = 7.5;
const PITCH_GAIN = 0.0035; // rad per m/s²
const ROLL_GAIN = 0.006; // rad per m/s² of lateral acceleration
const ROLL_MAX = THREE.MathUtils.degToRad(4);

/**
 * Damped spring (semi-implicit Euler, sub-stepped for stability).
 * `bounce` < 0 disables the hard stop at 0; otherwise velocity is reflected with
 * that restitution when the value tries to pass below 0 (a panel hitting its seal).
 */
class Spring {
  constructor(freq, zeta, bounce = -1) {
    this.x = 0;
    this.v = 0;
    this.freq = freq;
    this.zeta = zeta;
    this.bounce = bounce;
  }

  step(target, dt, freq = this.freq, zeta = this.zeta) {
    if (Math.abs(this.x - target) < 1e-4 && Math.abs(this.v) < 1e-3) {
      const moved = this.x !== target;
      this.x = target;
      this.v = 0;
      return moved;
    }
    const n = Math.ceil(dt / (1 / 240));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      const a = freq * freq * (target - this.x) - 2 * zeta * freq * this.v;
      this.v += a * h;
      this.x += this.v * h;
      if (this.bounce >= 0 && this.x < 0) {
        this.x = 0;
        this.v = -this.v * this.bounce;
      }
    }
    return true;
  }
}

export function createAnimations(ctx) {
  const { anchors, state, materials: M, ui } = ctx;

  const doorL = new Spring(5.2, 0.62, 0.18);
  const doorR = new Spring(5.2, 0.62, 0.18);
  const hood = new Spring(3.0, 1.0, 0.12);
  const trunk = new Spring(3.0, 1.0, 0.12);
  const hoist = new Spring(2.2, 1.0);
  const steer = new Spring(9, 0.9);
  const pitch = new Spring(7, 0.45); // suspension: a little underdamped so it settles with a bob
  const roll = new Spring(7, 0.5);
  let speed = 0;
  let accel = 0;
  const wheelPhase = { FR: 0, FL: 0, RR: 0, RL: 0 };
  let ttSpeed = 0;
  const ground = { x: 0, z: 0, yaw: 0 }; // car pose on the (virtual) ground

  const vehicle = { speed: 0, accel: 0, braking: false, steer: 0, yawRate: 0 };
  ctx.vehicle = vehicle;

  // ---------- door hinge axes (inclined) ----------
  const axisR = new THREE.Vector3(0, Math.cos(DOOR_TILT), -Math.sin(DOOR_TILT));
  const axisL = new THREE.Vector3(0, Math.cos(DOOR_TILT), Math.sin(DOOR_TILT));

  // ---------- gas struts (hood, trunk) ----------
  const struts = createStruts(ctx);

  // ---------- sprung mass (body roll / pitch / idle shake) ----------
  const sprung = [anchors.body, anchors.interior, anchors.mechanical];
  for (const g of sprung) g.userData.restPos = g.position.clone();
  const PIVOT = new THREE.Vector3(0.1, 0.42, 0); // ≈ CG height / roll axis
  const qBody = new THREE.Quaternion();
  const eBody = new THREE.Euler();
  const _v = new THREE.Vector3();

  // ---------- rolling floor ----------
  const road = createRoad(ctx);

  // ---------- steering wheel hook ----------
  let wheelObj;
  let wheelRest;
  const qWheel = new THREE.Quaternion();
  const X = new THREE.Vector3(1, 0, 0);

  queueMicrotask(() => {
    ui.section('Motion', 'Quick actions')
      .button('Open everything', () => ['doorL', 'doorR', 'hood', 'trunk'].forEach((k) => state.set(k, 1)))
      .button('Close everything', () => ['doorL', 'doorR', 'hood', 'trunk'].forEach((k) => state.set(k, 0)))
      .slider('hoist', 'Lift (hoist)', 0, 1, 0.01, (v) => `${(v * HOIST_HEIGHT).toFixed(2)} m`)
      .note('Steering uses Ackermann geometry: the inner wheel turns more than the outer one. While driving, each wheel spins at its own speed, which is what the differential allows.');
  });

  return {
    update(dt, time) {
      let changed = false;

      // ----- closing panels -----
      const dL = state.get('doorL');
      const dR = state.get('doorR');
      // slam faster than you open
      if (doorL.step(dL, dt, dL < doorL.x ? 6.5 : 5.2)) changed = true;
      if (doorR.step(dR, dt, dR < doorR.x ? 6.5 : 5.2)) changed = true;
      const h = state.get('hood');
      const t = state.get('trunk');
      if (hood.step(h, dt, h < hood.x ? 4.2 : 3.0, h < hood.x ? 0.85 : 1.0)) changed = true;
      if (trunk.step(t, dt, t < trunk.x ? 4.2 : 3.0, t < trunk.x ? 0.85 : 1.0)) changed = true;
      anchors.doorR.quaternion.setFromAxisAngle(axisR, doorR.x * DOOR_MAX);
      anchors.doorL.quaternion.setFromAxisAngle(axisL, -doorL.x * DOOR_MAX);
      anchors.hood.rotation.z = hood.x * HOOD_MAX;
      anchors.trunk.rotation.z = -trunk.x * TRUNK_MAX;
      struts.update(hood.x, trunk.x, state.get('explode'));

      // ----- hoist / turntable -----
      if (hoist.step(state.get('hoist'), dt)) changed = true;
      anchors.root.position.y = Math.max(0, hoist.x) * HOIST_HEIGHT;
      const ttTarget = state.get('turntable') ? 0.25 : 0;
      if (ttSpeed !== ttTarget || ttSpeed !== 0) {
        ttSpeed = damp(ttSpeed, ttTarget, 1.6, dt);
        if (Math.abs(ttSpeed - ttTarget) < 1e-4) ttSpeed = ttTarget;
        anchors.root.rotation.y += ttSpeed * dt;
        changed = true;
      }

      // ----- steering (Ackermann) -----
      if (steer.step(clamp(state.get('steer'), -1, 1), dt)) changed = true;
      const delta = steer.x * STEER_MAX; // bicycle-model angle, + = right
      const L = DIM.wheelbase;
      // signed lateral position of the turn centre on the rear-axle line (+Z = right)
      const C = Math.abs(delta) > 1e-5 ? L / Math.tan(delta) : Infinity;
      for (const c of Object.values(anchors.corners)) {
        if (!c.front) continue;
        const z = (c.side * DIM.track) / 2;
        const a = Number.isFinite(C) ? Math.atan(L / (C - z)) : 0;
        c.steer.rotation.y = -a; // rotation +Y turns the wheel to the left
      }
      wheelObj ??= anchors.interior.getObjectByName('steeringWheel');
      if (wheelObj) {
        wheelRest ??= wheelObj.quaternion.clone();
        wheelObj.quaternion.copy(wheelRest).multiply(qWheel.setFromAxisAngle(X, delta * STEER_RATIO));
      }

      // ----- driving -----
      const target = state.get('driving') ? state.get('speedKmh') / 3.6 : 0;
      const prev = speed;
      if (speed !== target) {
        const a = clamp((target - speed) * 1.8, -BRAKE_MAX, ACCEL_MAX);
        speed += a * dt;
        if ((a > 0 && speed > target) || (a < 0 && speed < target) || Math.abs(speed - target) < 0.01) speed = target;
      }
      accel = damp(accel, dt > 0 ? (speed - prev) / dt : 0, 12, dt);
      if (Math.abs(accel) < 1e-3) accel = 0;
      const yawRate = Number.isFinite(C) ? speed / C : 0; // rad/s, + = turning right
      if (speed > 0) {
        changed = true;
        for (const c of Object.values(anchors.corners)) {
          const z = (c.side * DIM.track) / 2;
          const dx = c.front ? L : 0;
          const r = Number.isFinite(C) ? Math.hypot(dx, C - z) : 1;
          const v = Number.isFinite(C) ? Math.abs(yawRate) * r : speed;
          wheelPhase[c.id] += (v / DIM.wheelRadius) * dt;
          c.spin.rotation.z = c.side > 0 ? -wheelPhase[c.id] : wheelPhase[c.id];
        }
        // car pose on the ground: heading along +X, + yaw turns toward +Z
        ground.yaw += yawRate * dt;
        ground.x += Math.cos(ground.yaw) * speed * dt;
        ground.z += Math.sin(ground.yaw) * speed * dt;
      }
      Object.assign(vehicle, { speed, accel, braking: accel < -0.8 && speed > 0.05, steer: steer.x, yawRate });
      if (road.update(dt, ground, speed, state.get('driving'))) changed = true;

      // ----- body motion: dive / squat, roll, idle shake -----
      const latAcc = clamp(speed * yawRate, -9.81, 9.81); // tyres saturate around 1 g
      if (pitch.step(clamp(accel * PITCH_GAIN, -0.03, 0.03), dt)) changed = true;
      if (roll.step(clamp(-latAcc * ROLL_GAIN, -ROLL_MAX, ROLL_MAX), dt)) changed = true;
      let shake = 0;
      if (state.get('engineRunning')) {
        // inline-4 idle: 2 firing pulses per rev at ~800 rpm ≈ 27 Hz, plus a slow rock
        shake = 0.0006 * Math.sin(time * 2 * Math.PI * 27) + 0.0005 * Math.sin(time * 2 * Math.PI * 1.3);
        changed = true;
      }
      eBody.set(roll.x + shake, 0, pitch.x);
      qBody.setFromEuler(eBody);
      for (const g of sprung) {
        g.quaternion.copy(qBody);
        // rotate about PIVOT instead of the origin
        _v.copy(PIVOT).applyQuaternion(qBody);
        g.position.copy(g.userData.restPos).add(PIVOT).sub(_v);
      }

      return changed;
    },
  };
}

// ---------------------------------------------------------------------------

/** Two gas struts each for hood and trunk, re-aimed every frame the lids move. */
function createStruts(ctx) {
  const { anchors, materials: M } = ctx;
  const cylGeo = new THREE.CylinderGeometry(0.011, 0.011, 1, 12);
  cylGeo.translate(0, 0.5, 0);
  const rodGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 1, 8);
  rodGeo.translate(0, 0.5, 0);
  const CYL = 0.22;
  const items = [];
  const add = (lid, bodyPt, lidPtCar) => {
    const cyl = new THREE.Mesh(cylGeo, M.blackGloss);
    const rod = new THREE.Mesh(rodGeo, M.chrome);
    cyl.name = rod.name = 'gas-strut';
    cyl.visible = rod.visible = false;
    anchors.body.add(cyl, rod);
    items.push({ lid, cyl, rod, base: new THREE.Vector3(...bodyPt), lidLocal: new THREE.Vector3(...lidPtCar).sub(lid.position) });
  };
  for (const z of [0.44, -0.44]) {
    add(anchors.hood, [DIM.hoodX[0] + 0.1, 0.66, z * 1.12], [DIM.hoodX[0] + 0.38, anchors.hood.position.y - 0.03, z]);
    add(anchors.trunk, [DIM.trunkX[1] - 0.1, 0.72, z * 1.12], [DIM.trunkX[1] - 0.3, anchors.trunk.position.y - 0.03, z]);
  }
  const top = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  return {
    update(hoodOpen, trunkOpen, explode) {
      for (const s of items) {
        const open = s.lid === anchors.hood ? hoodOpen : trunkOpen;
        const show = open > 0.02 && explode < 0.01;
        s.cyl.visible = s.rod.visible = show;
        if (!show) continue;
        // lid point in body space (lid pivots are direct children of body)
        top.copy(s.lidLocal).applyQuaternion(s.lid.quaternion).add(s.lid.position);
        dir.subVectors(top, s.base);
        const len = dir.length();
        dir.divideScalar(len);
        s.cyl.position.copy(s.base);
        s.cyl.quaternion.setFromUnitVectors(up, dir);
        s.cyl.scale.set(1, Math.min(CYL, len * 0.6), 1);
        s.rod.position.copy(top);
        s.rod.quaternion.setFromUnitVectors(up, dir.negate());
        s.rod.scale.set(1, Math.max(0.01, len - CYL * 0.5), 1);
      }
    },
  };
}

/**
 * "Rolling road": a floor disc that fades in while driving and draws a grid that
 * moves (and curves) with the car's motion, so you can read speed and yaw.
 * Procedural shader, one draw call, hidden when not driving.
 */
function createRoad(ctx) {
  const { anchors, state } = ctx;
  const uniforms = {
    uPose: { value: new THREE.Vector4(1, 0, 0, 0) }, // cos(yaw), sin(yaw), x, z
    uRear: { value: DIM.axleRearX },
    uOpacity: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vCar;
      void main() {
        vCar = vec2(position.x, -position.y); // plane is rotated -90° about X: local -y = car +z
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec4 uPose;
      uniform float uRear;
      uniform float uOpacity;
      varying vec2 vCar;
      float grid(vec2 p, float cell, float w) {
        vec2 g = abs(fract(p / cell - 0.5) - 0.5) * cell;
        vec2 f = fwidth(p);
        vec2 l = 1.0 - smoothstep(vec2(w) - f, vec2(w) + f, g);
        return max(l.x, l.y);
      }
      void main() {
        // car space → ground space (rear axle is the reference point of the pose)
        vec2 r = vec2(vCar.x - uRear, vCar.y);
        vec2 gp = vec2(uPose.x * r.x - uPose.y * r.y, uPose.y * r.x + uPose.x * r.y) + uPose.zw;
        float d = length(vCar);
        float fade = 1.0 - smoothstep(4.0, 11.0, d);
        // linear colours matching the studio floor centre (#1c1f24 .. #2a2d33)
        vec3 base = vec3(0.016, 0.018, 0.022);
        float minor = grid(gp, 0.5, 0.006);
        float major = grid(gp, 5.0, 0.016);
        vec3 col = base + vec3(0.010, 0.013, 0.018) * minor + vec3(0.03, 0.045, 0.07) * major;
        gl_FragColor = vec4(col, uOpacity * fade);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(11, 64), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.001;
  mesh.renderOrder = 0;
  mesh.visible = false;
  mesh.name = 'rollingRoad';
  mesh.raycast = () => {};
  anchors.root.add(mesh);
  queueMicrotask(() => (mesh.castShadow = mesh.receiveShadow = false));
  let k = 0;
  let modeOk = true;
  state.on('renderMode', (m) => (modeOk = m === 'realistic' || m === 'xray'), true);
  return {
    update(dt, pose, speed, driving) {
      const target = (driving || speed > 0.05) && modeOk ? 1 : 0;
      let changed = false;
      if (k !== target) {
        k = damp(k, target, 3, dt);
        if (Math.abs(k - target) < 0.005) k = target;
        changed = true;
      }
      mesh.visible = k > 0;
      if (!mesh.visible) return changed;
      // keep the offset small for float precision (pattern repeats every 5 m)
      const px = pose.x % 5;
      const pz = pose.z % 5;
      uniforms.uPose.value.set(Math.cos(pose.yaw), Math.sin(pose.yaw), px, pz);
      uniforms.uOpacity.value = 0.92 * k;
      mesh.position.y = 0.001 - anchors.root.position.y;
      return changed;
    },
  };
}
