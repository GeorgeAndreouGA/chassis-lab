import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { DIM } from '../car/dimensions.js';
import { easeInOutCubic } from './math.js';

/**
 * Camera presets in CAR space. `hoist` is how far the car should be lifted for
 * the view (underbody). `cabin` switches the controls to look-around mode.
 */
export const VIEWS = {
  exterior: { pos: [5.4, 1.7, 4.4], target: [0, 0.6, 0] },
  front: { pos: [6.2, 1.1, 0.0], target: [0, 0.6, 0] },
  side: { pos: [0, 1.0, 7.0], target: [0, 0.6, 0] },
  top: { pos: [0.01, 8.5, 0.0], target: [0, 0.4, 0] },
  engine: { pos: [3.1, 2.1, 1.6], target: [1.3, 0.5, 0] },
  cabin: { pos: DIM.driverEye, target: [DIM.driverEye[0] + 1, DIM.driverEye[1] - 0.06, DIM.driverEye[2]], cabin: true },
  underbody: { pos: [2.6, 0.35, 2.4], target: [0, 1.4, 0], hoist: 1 },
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
      Object.assign(c, { enableZoom: true, enablePan: true, minDistance: 2.2, maxDistance: 14, rotateSpeed: 0.6 });
      c.minPolarAngle = 0.05;
      c.maxPolarAngle = v.hoist ? Math.PI * 0.62 : Math.PI * 0.495;
    }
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
