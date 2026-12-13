import * as THREE from 'three';
import { XREstimatedLight } from 'three/addons/webxr/XREstimatedLight.js';
import { createArOverlay } from './overlay.js';

/**
 * AR on Android (and any browser with WebXR immersive-ar): the live scene is drawn over the
 * camera image, at real size.
 *
 *   1. Aim. A hit test from the middle of the screen finds the floor; the car follows it
 *      (a ring shows the room it needs). Walls and tables tilted too far are ignored.
 *   2. Tap to put it down. After that one finger turns it, two fingers turn and resize it
 *      (1:1 down to a model on your desk), a tap on a door or lid opens it, and the buttons
 *      switch lights, engine, horn, ghost, explode and paint like the keyboard does.
 *
 * The car, its animations, the engine sound and the state are the page's own: this module
 * only reparents the car under an anchor, hides the garage, and takes over the frame loop
 * until the session ends (main.js skips its own loop while `active`). It draws with its own
 * camera so the orbit camera is left exactly as it was.
 *
 * Needs https:// (or localhost); ui/arPanel.js explains that when it is missing.
 */

const OPENING = ['doorL', 'doorR', 'hood', 'trunk'];
const SCALE_STEPS = [1, 1 / 4, 1 / 10, 1 / 24]; // real size, 1:4, 1:10, 1:24
const MIN_SCALE = 1 / 40;
const MAX_SCALE = 1.6;
const TAP_MS = 450;
const TAP_PX = 9;

const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3();
const _m = new THREE.Matrix4();

export function createArSession(app, { car, audio, modes, weather, leaveOtherModes }) {
  const { renderer, scene, state, bus, env, parts, device, invalidate } = app;
  const camera = new THREE.PerspectiveCamera(60, 1, 0.02, 80);

  const anchor = new THREE.Group();
  anchor.name = 'arAnchor';
  anchor.visible = false;
  scene.add(anchor);
  const ring = makeRing();
  anchor.add(ring);

  const actions = {
    exit: () => end(),
    move: () => setMode('placing'),
    cycleScale: () => {
      const i = SCALE_STEPS.findIndex((s) => Math.abs(s - scale) < 1e-3);
      setScale(SCALE_STEPS[(i + 1) % SCALE_STEPS.length]);
    },
  };
  let overlay = null;

  let session = null;
  let active = false;
  let starting = false;
  let hitSource = null;
  let hasOverlay = false;
  let mode = 'placing'; // placing | placed
  let scale = 1;
  let yaw = 0;
  let seen = false; // a floor has been found since the session began
  let valid = false; // the latest aim point is on a floor
  let saved = null;
  let estimated = null; // XREstimatedLight, false when this browser cannot make one
  let lastTrouble = 0;
  const clock = new THREE.Clock();
  const target = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let dims = { length: 4.5, width: 1.9, height: 1.2 };

  // ---------- gestures (overlay surface) ----------
  const pointers = new Map();
  let pinch = null;
  let tap = null;
  function bindGestures(surface) {
    surface.addEventListener('pointerdown', (e) => {
      try {
        surface.setPointerCapture(e.pointerId);
      } catch {
        /* a pointer that is already gone */
      }
      audio.controls.unlock(); // the first touch also wakes the audio
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) tap = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
      else {
        if (tap) tap.moved = true;
        pinch = pinchStart();
      }
    });
    surface.addEventListener('pointermove', (e) => {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      p.x = e.clientX;
      p.y = e.clientY;
      if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > TAP_PX) tap.moved = true;
      if (pointers.size === 1) {
        if (tap?.moved) yaw += dx * 0.011; // one finger turns the car
      } else if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(b.x - a.x, b.y - a.y);
        const ang = Math.atan2(b.y - a.y, b.x - a.x);
        scale = clamp(pinch.scale * (d / Math.max(1, pinch.d)), MIN_SCALE, MAX_SCALE);
        yaw = pinch.yaw - wrap(ang - pinch.ang);
        syncScale();
      }
    });
    const lift = (e) => {
      if (!pointers.has(e.pointerId)) return;
      const wasOne = pointers.size === 1;
      pointers.delete(e.pointerId);
      pinch = null;
      if (pointers.size === 1) {
        // one finger left after a pinch: carry on turning from here without a jump
        if (tap) tap.moved = true;
      }
      if (e.type === 'pointerup' && wasOne && tap && !tap.moved && performance.now() - tap.t < TAP_MS) onTap(e);
      if (!pointers.size) tap = null;
    };
    surface.addEventListener('pointerup', lift);
    surface.addEventListener('pointercancel', lift);
  }
  function pinchStart() {
    const [a, b] = [...pointers.values()];
    return { d: Math.hypot(b.x - a.x, b.y - a.y), ang: Math.atan2(b.y - a.y, b.x - a.x), scale, yaw };
  }

  function onTap(e) {
    if (mode === 'placing') return place();
    // placed: a tap on a door, hood or trunk opens or closes it
    const part = pick(e);
    const key = part && OPENING.find((k) => car.anchors[k] === part);
    if (key && car.model.openable?.has(key)) state.set(key, state.get(key) > 0.5 ? 0 : 1);
  }

  function pick(e) {
    const r = overlay.surface.getBoundingClientRect();
    return pickAt(e.clientX, e.clientY, r);
  }
  function pickAt(x, y, r = overlay.surface.getBoundingClientRect()) {
    ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    const cam = renderer.xr.getCamera().cameras?.[0] ?? camera;
    raycaster.setFromCamera(ndc, cam);
    const hit = raycaster
      .intersectObject(car.anchors.root, true)
      .find((h) => shown(h.object) && h.object.material?.visible !== false);
    return hit ? parts.resolve(hit.object) : null;
  }

  // ---------- state ----------
  function setMode(m) {
    mode = m;
    ring.visible = m === 'placing';
    overlay?.mode(m);
    status();
  }

  function place() {
    if (!valid) return;
    setMode('placed');
  }

  function setScale(s) {
    scale = s;
    syncScale();
  }
  function syncScale() {
    const label =
      Math.abs(scale - 1) < 0.015 ? '1:1' : scale > 1 ? `×${scale.toFixed(1)}` : `1:${Math.round(1 / scale)}`;
    overlay?.scale(label);
    status();
  }

  function status() {
    if (!overlay) return;
    if (mode === 'placing') {
      overlay.status(
        !seen
          ? 'Move your phone slowly over the floor to scan it'
          : valid
            ? `Tap to place · needs about ${(dims.length * scale).toFixed(1)} × ${(dims.width * scale).toFixed(1)} m`
            : 'Aim at the floor',
      );
    } else {
      const real = Math.abs(scale - 1) < 0.015;
      overlay.status(real ? `Real size · ${dims.length.toFixed(2)} m long` : `Model at ${scale < 1 ? `1:${Math.round(1 / scale)}` : `×${scale.toFixed(1)}`} · pinch to resize`);
    }
  }

  // ---------- start / end ----------
  async function start() {
    if (active || starting) return;
    if (!navigator.xr) throw new Error('WebXR is not available here');
    starting = true;
    try {
      if (!overlay) {
        overlay = createArOverlay(app, { car, audio, actions });
        bindGestures(overlay.surface);
      }
      // must run inside the tap that opened AR (a browser rule), so nothing is awaited before it
      const s = await navigator.xr.requestSession('immersive-ar', {
        requiredFeatures: ['hit-test'],
        optionalFeatures: ['dom-overlay', 'light-estimation'],
        domOverlay: { root: overlay.root },
      });
      await begin(s);
    } catch (err) {
      const s = session;
      teardown();
      s?.end().catch(() => {});
      throw err;
    }
  }

  function onSessionEnd() {
    teardown();
  }

  async function begin(s) {
    session = s;
    hasOverlay = !!s.domOverlayState;
    leaveOtherModes?.();
    enterScene();

    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType('local');
    renderer.xr.setFramebufferScaleFactor(device.phone ? 0.8 : 1);
    // the light estimate (real room light + reflections) is optional: any failure leaves the garage light on.
    // One object for the page's life: it listens for every session start by itself.
    if (estimated === null) {
      try {
        estimated = new XREstimatedLight(renderer);
        estimated.addEventListener('estimationstart', useEstimate);
        estimated.addEventListener('estimationend', stopEstimate);
      } catch (err) {
        console.info('[ar] no light estimation', err);
        estimated = false;
      }
    }
    // three's own cleanup (render target, pixel ratio) has run by the time 'sessionend' arrives
    renderer.xr.addEventListener('sessionend', onSessionEnd);
    if (!hasOverlay) session.addEventListener('select', onSelect);
    await renderer.xr.setSession(session);

    const viewer = await session.requestReferenceSpace('viewer');
    hitSource = await session.requestHitTestSource({ space: viewer });

    active = true;
    starting = false;
    clock.getDelta();
    renderer.setAnimationLoop(onFrame);
    bus.emit('ar:change', { active: true });
  }

  function end() {
    if (session) session.end().catch(() => teardown());
    else teardown();
  }

  /** The page's car, put under the anchor and the garage put away. */
  function enterScene() {
    const { root } = car.anchors;
    bus.emit('part:select', null);
    saved = {
      background: scene.background,
      fog: scene.fog,
      cast: env.key.castShadow,
      turntable: state.get('turntable'),
      rootYaw: root.rotation.y,
      exposure: renderer.toneMappingExposure,
      clearAlpha: renderer.getClearAlpha(),
    };
    state.set('turntable', false);
    env.garage.visible = false;
    env.key.castShadow = false;
    scene.background = null;
    scene.fog = null;
    renderer.setClearAlpha(0); // transparent where nothing is drawn: that is where the camera image shows
    renderer.toneMappingExposure = weather?.exposure ?? 1; // the Scene tab's mood keeps its own exposure
    weather?.setAr(true); // no garage rain, glare or beams around the car
    anchor.add(root, env.contactShadow);
    root.rotation.y = 0;
    car.model.pinLod?.('lite'); // the phone camera never holds still: the light copy
    document.body.classList.add('ar');
    overlay.show(true);

    measure();
    scale = 1;
    yaw = 0;
    seen = false;
    valid = false;
    anchor.visible = false;
    anchor.scale.setScalar(1);
    setMode('placing');
    syncScale();
  }

  function leaveScene() {
    const { root } = car.anchors;
    scene.add(root, env.contactShadow);
    root.rotation.y = saved.rootYaw;
    env.contactShadow.position.set(0, 0.003, 0);
    env.contactShadow.rotation.set(-Math.PI / 2, 0, 0);
    anchor.visible = false;
    car.model.pinLod?.(null);
    env.garage.visible = true;
    env.key.castShadow = saved.cast;
    scene.background = saved.background;
    scene.fog = saved.fog;
    weather?.setAr(false);
    renderer.toneMappingExposure = saved.exposure;
    renderer.setClearAlpha(saved.clearAlpha);
    if (saved.turntable) state.set('turntable', true);
    modes.refresh(); // the render mode's own background / garage / override material
    document.body.classList.remove('ar');
    overlay.show(false);
    saved = null;
  }

  function teardown() {
    if (!active && !starting && !session && !saved) return;
    renderer.setAnimationLoop(null);
    renderer.xr.removeEventListener('sessionend', onSessionEnd);
    hitSource?.cancel?.();
    hitSource = null;
    stopEstimate();
    session?.removeEventListener('select', onSelect);
    session = null;
    renderer.xr.enabled = false;
    pointers.clear();
    pinch = tap = null;
    if (saved) leaveScene();
    active = false;
    starting = false;
    bus.emit('ar:change', { active: false });
    // the browser may have resized the page for the camera: lay it out again
    window.dispatchEvent(new Event('resize'));
    invalidate();
  }

  // no DOM overlay (some headsets, older browsers): a tap anywhere places or moves the car
  function onSelect() {
    if (mode === 'placing') place();
    else setMode('placing');
  }

  // ---------- real room light ----------
  let sceneEnv = null;
  function useEstimate() {
    if (!estimated || !session) return;
    scene.add(estimated);
    if (estimated.environment) {
      sceneEnv = scene.environment;
      scene.environment = estimated.environment;
    }
    env.key.visible = false; // the estimate has its own directional light
    env.hemi.visible = false;
  }
  function stopEstimate() {
    if (!estimated || !estimated.parent) return;
    scene.remove(estimated);
    if (sceneEnv) scene.environment = sceneEnv;
    sceneEnv = null;
    env.key.visible = true;
    env.hemi.visible = true;
  }

  // ---------- size of the car, for the ring and the "needs this much room" line ----------
  function measure() {
    const info = car.model.info;
    const size = info?.baked?.size;
    if (size?.length === 3) dims = { length: size[0], width: size[2], height: size[1] };
    else {
      const holder = car.anchors.body.getObjectByName('realCar');
      if (holder) {
        const b = new THREE.Box3().setFromObject(holder);
        const v = b.getSize(new THREE.Vector3());
        dims = { length: v.x, width: v.z, height: v.y };
      }
    }
    // a ring just outside the car's footprint
    const r = Math.hypot(dims.length, dims.width) / 2 + 0.25;
    ring.scale.setScalar(r);
  }

  // ---------- frame ----------
  function onFrame(time, xrFrame) {
    if (!active) return;
    const dt = Math.min(clock.getDelta(), 0.1);
    if (xrFrame) aim(xrFrame, dt);

    car.update(dt, clock.elapsedTime);
    audio.update(dt);
    weather?.tickAr(dt);
    // everything the page might switch back while the camera is live
    if (scene.background) scene.background = null;
    if (env.garage.visible) env.garage.visible = false;
    const { root } = car.anchors;
    env.contactShadow.material.opacity = 1 - Math.min(1, root.position.y * 1.5);
    env.contactShadow.rotation.z = root.rotation.y;
    anchor.rotation.y = yaw;
    anchor.scale.setScalar(scale);
    ring.material.opacity = 0.55 + 0.25 * Math.sin(time / 380);
    renderer.render(scene, camera);
  }

  function aim(frame, dt) {
    if (mode !== 'placing') return;
    const refSpace = renderer.xr.getReferenceSpace();
    let results = [];
    try {
      results = hitSource ? frame.getHitTestResults(hitSource) : [];
    } catch (err) {
      if (performance.now() - lastTrouble > 5000) console.info('[ar] hit test', err);
      lastTrouble = performance.now();
    }
    let floor = null;
    for (const r of results) {
      const pose = r.getPose(refSpace);
      if (!pose) continue;
      _m.fromArray(pose.transform.matrix);
      _up.set(_m.elements[4], _m.elements[5], _m.elements[6]);
      if (_up.y > 0.8) {
        floor = _m.clone();
        break;
      }
    }
    const was = valid;
    valid = !!floor;
    if (floor) {
      floor.decompose(_p, _q, _s);
      target.copy(_p);
      if (!seen) {
        seen = true;
        anchor.position.copy(target);
        faceViewer(frame, refSpace);
      }
      anchor.position.lerp(target, Math.min(1, dt * 14)); // a little smoothing: hit tests jitter
      anchor.visible = true;
    }
    // no floor under the aim point right now: the car stays where it last was, dimmed by the ring colour
    ring.material.color.set(valid ? 0x4fc3ff : 0xffb36b);
    if (was !== valid || !seen) status();
  }

  /** First placement: turn the car so its nose points at the viewer, a little to one side. */
  function faceViewer(frame, refSpace) {
    const pose = frame.getViewerPose(refSpace);
    if (!pose) return;
    const c = pose.transform.position;
    const a = Math.atan2(c.z - target.z, c.x - target.x);
    yaw = -(a + 0.6);
  }

  return {
    start,
    end,
    get active() {
      return active || starting;
    },
    get overlay() {
      return overlay;
    },
    /** Debug / tests: where the car stands and how it is turned. */
    get pose() {
      return { position: anchor.position.toArray(), yaw, scale, mode, seen, valid };
    },
    __test: {
      get anchor() {
        return anchor;
      },
      /** which opening part (doorL, hood...) is under a screen point, or null */
      hit(x, y) {
        const part = pickAt(x, y);
        return (part && OPENING.find((k) => car.anchors[k] === part)) ?? null;
      },
    },
  };
}

function makeRing() {
  const geo = new THREE.RingGeometry(0.94, 1, 96).rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({ color: 0x4fc3ff, transparent: true, opacity: 0.7, depthWrite: false, toneMapped: false });
  const m = new THREE.Mesh(geo, mat);
  m.name = 'arRing';
  m.position.y = 0.004;
  m.renderOrder = 2;
  m.raycast = () => {};
  return m;
}

function shown(o) {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
