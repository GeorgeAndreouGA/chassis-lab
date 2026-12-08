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
    this.inspecting = null; // { dist, radius, autoRotate } while the part inspector is open
    this.current = 'exterior';
    this.fit = 1; // >1 pulls orbit views back on narrow (portrait) screens, see setAspect
    this.baseFov = camera.fov;
    this.photo = false; // photo mode (ui/photoMode.js): free-camera limits
    this.lens = null; // photo mode lens: field of view in degrees along the long screen edge
    this.#applyLimits(VIEWS.exterior);
    camera.position.set(...VIEWS.exterior.pos);
    this.controls.target.set(...VIEWS.exterior.target);
  }

  /** Smoothly fly to a named preset. `carRoot` lets cabin views follow the hoist. */
  go(name, carRoot) {
    const v = VIEWS[name];
    if (!v) return;
    this.inspecting = null;
    this.controls.autoRotate = false;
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

  /**
   * Photo mode: fly to an arbitrary pose (world space) and orbit freely from there,
   * close in, low down and with panning. `setPhoto(false)` restores the normal limits.
   */
  setPhoto(on) {
    this.photo = !!on;
    if (!on) this.lens = null;
    if (!this.tween && !this.inspecting) this.#applyLimits(VIEWS[this.current] ?? {});
  }

  flyTo(toPos, toTarget, { dur = 1.1 } = {}) {
    this.inspecting = null;
    this.controls.autoRotate = false;
    this.current = 'photo';
    this.state.set('hoist', 0);
    this.tween = { t: 0, dur, fromPos: this.camera.position.clone(), fromTarget: this.controls.target.clone(), toPos, toTarget, view: {} };
    this.controls.enabled = false;
  }

  #applyLimits(v = {}) {
    const c = this.controls;
    if (this.photo && !v.cabin) {
      Object.assign(c, { enableZoom: true, enablePan: true, minDistance: 0.25, maxDistance: MAX_DISTANCE, rotateSpeed: 0.5 });
      c.minPolarAngle = 0.02;
      c.maxPolarAngle = Math.PI * 0.6; // a little past horizontal: low shots looking up
      return;
    }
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
    if (this.lens) {
      // photo mode lens: the angle spans the screen width (36 mm of film), so the car
      // fits across a portrait phone the same as across a landscape screen
      const t = Math.tan(THREE.MathUtils.degToRad(this.lens / 2));
      this.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(t / aspect));
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
      this.invalidate();
      return;
    }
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
    if (this.inspecting) {
      // the part inspector keeps its own framing
    } else if (this.tween) {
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

  /**
   * Part inspector: fly to orbit a single part (world-space centre + bounding radius).
   * Full 360° rotation (all azimuths, pole to pole), zoom in close, optional auto-spin.
   * `release()` returns to the view that was active before.
   */
  focus(center, radius, { autoRotate = true, fit = 1, dir: from = null } = {}) {
    const r = Math.max(0.04, radius);
    const half = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const halfH = Math.atan(Math.tan(half) * Math.min(1, this.camera.aspect));
    const dist = (r / Math.sin(Math.min(half, halfH))) * 1.18 * fit;
    // keep the current viewing direction, slightly from above, so the fly-in reads as a zoom
    // `dir` (world space, optional): look at the part from this side (learn mode's tours)
    const dir = from ? from.clone().normalize() : this.camera.position.clone().sub(this.controls.target).normalize();
    if (!from) {
      if (Math.abs(dir.y) > 0.9 || !Number.isFinite(dir.x)) dir.set(0.75, 0.35, 0.55).normalize();
      dir.y = Math.max(dir.y, 0.25);
      dir.normalize();
    }
    const toTarget = center.clone();
    const toPos = center.clone().addScaledVector(dir, Math.min(dist, MAX_DISTANCE - 0.3));
    this.inspecting = { dist, radius: r, autoRotate };
    this.tween = { t: 0, dur: 0.9, fromPos: this.camera.position.clone(), fromTarget: this.controls.target.clone(), toPos, toTarget, view: null };
    this.controls.enabled = false;
    this.controls.autoRotate = false;
  }

  /** Leave the part inspector and fly back to the last named view. */
  release(carRoot) {
    if (!this.inspecting) return;
    this.inspecting = null;
    this.controls.autoRotate = false;
    this.go(this.current, carRoot);
  }

  setAutoRotate(on) {
    if (this.inspecting) this.inspecting.autoRotate = on;
    this.controls.autoRotate = !!on && !!this.inspecting && !this.tween;
    this.invalidate();
  }

  #applyInspectLimits() {
    const c = this.controls;
    const { dist, radius } = this.inspecting;
    Object.assign(c, {
      enableZoom: true,
      enablePan: false,
      minDistance: Math.max(0.06, radius * 0.7),
      maxDistance: Math.max(dist * 3, 1.5),
      rotateSpeed: 0.7,
      autoRotateSpeed: 3, // one turn every ~20 s
      minPolarAngle: 0,
      maxPolarAngle: Math.PI,
    });
    c.autoRotate = this.inspecting.autoRotate;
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
        if (tw.view) this.#applyLimits(tw.view);
        else if (this.inspecting) this.#applyInspectLimits();
        this.controls.enabled = true;
        this.tween = null;
        this.controls.update();
      }
      return true;
    }
    return this.controls.update(dt);
  }
}
