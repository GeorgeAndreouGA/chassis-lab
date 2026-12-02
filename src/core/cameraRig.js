import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { DIM } from '../car/dimensions.js';
import { easeInOutCubic } from './math.js';

/**
 * Camera presets in CAR space. `hoist` is how far the car should be lifted for
 * the view (underbody). `cabin` switches the controls to look-around mode.
 */
/** Orbit zoom-out limit: the camera stays inside the garage (core/garage.js ROOM). */
const MAX_DISTANCE = 9.5;

export const VIEWS = {
  exterior: { pos: [5.4, 1.7, 4.4], target: [0, 0.6, 0] },
  front: { pos: [6.2, 1.1, 0.0], target: [0, 0.6, 0] },
  side: { pos: [0, 1.0, 7.0], target: [0, 0.6, 0] },
  top: { pos: [0.01, 8.5, 0.0], target: [0, 0.4, 0] },
  engine: { pos: [3.1, 2.1, 1.6], target: [1.3, 0.5, 0] },
  cabin: { pos: DIM.driverEye, target: [DIM.driverEye[0] + 1, DIM.driverEye[1] - 0.06, DIM.driverEye[2]], cabin: true },
  underbody: { pos: [3.8, 0.3, 3.4], target: [0, 1.3, 0], hoist: 1 },
};

export class CameraRig {
  constructor(camera, dom, state, invalidate) {
    this.camera = camera;
    this.state = state;
    this.invalidate = invalidate;
    this.controls = new OrbitControls(camera, dom);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.addEventListener('change', invalidate);
    this.tween = null;
    this.current = 'exterior';
    this.fit = 1; // >1 pulls orbit views back on narrow (portrait) screens, see setAspect
    this.baseFov = camera.fov;
    this.#applyLimits(VIEWS.exterior);
    camera.position.set(...VIEWS.exterior.pos);
    this.controls.target.set(...VIEWS.exterior.target);
  }

  /** Smoothly fly to a named preset. `carRoot` lets cabin views follow the hoist. */
  go(name, carRoot) {
    const v = VIEWS[name];
    if (!v) return;
    this.current = name;
    this.state.set('hoist', v.hoist ?? 0);
    const lift = (v.hoist ?? 0) * 1.4;
    const toPos = new THREE.Vector3(...v.pos);
    const toTarget = new THREE.Vector3(...v.target);
    if (!v.cabin && this.fit !== 1) {
      // pull back, but stay inside the garage (MAX_DISTANCE)
      const off = toPos.clone().sub(toTarget).multiplyScalar(this.fit);
      toPos.copy(toTarget).add(off.clampLength(0, MAX_DISTANCE - 0.2));
    }
    if (v.cabin && carRoot) {
      carRoot.localToWorld(toPos);
      carRoot.localToWorld(toTarget);
      // look-around: keep the orbit target a few cm in front of the eye
      toTarget.sub(toPos).setLength(0.05).add(toPos);
    } else if (lift) {
      toTarget.y += lift * 0.4;
    }
    this.tween = {
      t: 0,
      dur: 1.3,
      fromPos: this.camera.position.clone(),
      fromTarget: this.controls.target.clone(),
      toPos,
      toTarget,
      view: v,
    };
    this.controls.enabled = false;
  }

  #applyLimits(v) {
    const c = this.controls;
    if (v.cabin) {
      Object.assign(c, { enableZoom: false, enablePan: false, minDistance: 0.01, maxDistance: 0.2, rotateSpeed: -0.35 });
      c.minPolarAngle = 0.3;
      c.maxPolarAngle = Math.PI - 0.3;
    } else {
      Object.assign(c, { enableZoom: true, enablePan: true, minDistance: 2.2, maxDistance: MAX_DISTANCE, rotateSpeed: 0.6 });
      c.minPolarAngle = 0.05;
      c.maxPolarAngle = v.hoist ? Math.PI * 0.62 : Math.PI * 0.495;
    }
  }

  /**
   * Portrait phones: the presets are framed for a landscape screen, where a 38°
   * vertical FOV shows the whole car. On a narrow screen widen the FOV a little
   * (up to 56°, more looks fish-eyed) and pull orbit views back for the rest, so
   * the car still fits across. Call on resize; re-frames the current view.
   */
  setAspect(aspect, carRoot) {
    const ref = Math.tan(THREE.MathUtils.degToRad(this.baseFov / 2)) * 1.35 * 0.9; // ~90% of a 4:3 frame
    const k = THREE.MathUtils.clamp((1.35 - aspect) / 0.7, 0, 1);
    const fov = this.baseFov + (56 - this.baseFov) * k;
    const fit = Math.max(1, Math.min(1.45, ref / (Math.tan(THREE.MathUtils.degToRad(fov / 2)) * aspect)));
    const changed = Math.abs(fit - this.fit) > 0.01 || Math.abs(fov - this.camera.fov) > 0.1;
    this.camera.fov = fov;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    if (!changed) return;
    const old = this.fit;
    this.fit = fit;
    if (this.tween) {
      this.go(this.current, carRoot);
    } else if (!VIEWS[this.current]?.cabin) {
      // keep the user's angle, rescale the distance
      const off = this.camera.position.clone().sub(this.controls.target).multiplyScalar(fit / old).clampLength(0, MAX_DISTANCE - 0.2);
      this.camera.position.copy(this.controls.target).add(off);
      this.#applyLimits(VIEWS[this.current]);
      this.controls.update();
    }
    this.invalidate();
  }

  /** @returns {boolean} true if the camera moved this frame */
  update(dt) {
    if (this.tween) {
      const tw = this.tween;
      tw.t = Math.min(1, tw.t + dt / tw.dur);
      const k = easeInOutCubic(tw.t);
      this.camera.position.lerpVectors(tw.fromPos, tw.toPos, k);
      this.controls.target.lerpVectors(tw.fromTarget, tw.toTarget, k);
      this.camera.lookAt(this.controls.target);
      if (tw.t >= 1) {
        this.#applyLimits(tw.view);
        this.controls.enabled = true;
        this.tween = null;
        this.controls.update();
      }
      return true;
    }
    return this.controls.update(dt);
  }
}
