import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { carVariant } from '../core/device.js';
import { PARTS } from '../data/parts.js';
import { trimWheels } from './wheelTrim.js';
import { VIEWS } from '../core/cameraRig.js';
import { cutPanels } from './panels.js';
import { createBays } from './bays.js';

/**
 * REAL CAR MODEL — owner: body/integration thread.
 *
 * Loads a baked, licensed car model (public/cars/<id>/car.glb, made by
 * tools/cars/bake.mjs, already in car space: nose +X, roof +Y, tyres on y = 0)
 * and hooks it into the rest of the app, driven by the car's `runtime` block in
 * public/cars/manifest.json:
 *
 *   materials   { paint: [names], glass: [...], rim: [...], ... }  model materials
 *               replaced by the shared library entry with that key, so the
 *               configurator, render modes and quality tiers work on them
 *   overrides   { material name: { color, metalness, roughness, opacity, ... } }
 *   shell       extra material names that turn into ghosts in x-ray mode
 *   lights      { material name: [roles in priority order] } emissive lamps. Roles:
 *               head, highBeam, drl, tail, brake, reverse, indicatorL, indicatorR.
 *               Lamp materials shared front/rear or left/right are split by the
 *               bake (`split`) into "<name>@FL", "@BR", ...
 *   wheels      { FL, FR, RL, RR: group } spinning parts (tyre, rim, disc), moved
 *               into the corner spin groups; the corners move to the real centres
 *   brakes      { FL, ...: group } calipers: steer with the wheel but do not spin
 *   pivots      { doorL|doorR|hood|trunk: { group?, hinge: 'front'|'rear'|[x,y,z],
 *               style?, axis?, angle?, cut? } } opening panels. `cut` outlines a
 *               panel that the bake left welded to the body (src/car/panels.js);
 *               `style` is how a door opens: swing (default), scissor, butterfly,
 *               dihedral or gullwing (see PANEL_STYLES). `bay: true` on a lid
 *               whose model is hollow underneath fills it while open (bays.js).
 *   steeringWheel { group, axis?: [x,y,z] } (axis found from the rim if omitted)
 *   driverEye   [x, y, z] cabin camera (default: behind and above the wheel hub)
 *
 * Group names are made by tools/cars/bake.mjs (`groups`).
 *
 * Loading is async: the module returns immediately and the car fades in when the
 * GLB arrives (`ctx.bus` gets `car:loaded` with the manifest entry).
 */

const BASE = import.meta.env?.BASE_URL ?? '/';
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

export async function loadManifest() {
  const res = await fetch(`${BASE}cars/manifest.json`);
  if (!res.ok) throw new Error(`cars/manifest.json: HTTP ${res.status}`);
  return res.json();
}

export function createModel(ctx) {
  const { anchors, materials: M, state, bus, parts, invalidate } = ctx;
  const holder = new THREE.Group();
  holder.name = 'realCar';
  anchors.body.add(holder);

  const lamps = createLamps(ctx);
  const bays = createBays(ctx);
  ctx.carModel = { ready: null, info: null };
  const panels = {}; // key -> { style, hinge, axis (car space), angle } for animations.js

  // Level of detail: a light copy (car-mobile.glb) loads first and is drawn while
  // the camera or the car moves; the full-detail car.glb takes over whenever
  // everything is still (render-on-demand then draws one sharp frame).
  const lods = { full: [], lite: [] };
  let showing = null;
  let first = true;
  let pinned = null; // a detail level held by AR (pinLod)
  const lightMaps = new Set(); // shared-material textures that came from the light copy

  ctx.carModel.ready = (async () => {
    // landing page (no ?car= in the URL): the car hub is shown first and nothing
    // loads until the visitor picks a car (ui/carHub.js reloads with ?car=<id>)
    if (ctx.landing) return null;
    const manifest = await loadManifest();
    const want = new URLSearchParams(location.search).get('car') || state.get('car') || manifest.default;
    const info = manifest.cars.find((c) => c.id === want) ?? manifest.cars[0];
    ctx.carModel.info = info;
    // each car brings its own synthesized engine sound (id from data/engineProfiles.js)
    if (info.runtime?.engineProfile) state.set('engineProfile', info.runtime.engineProfile);
    // which files: phones get only car-mobile.glb (core/device.js)
    const files = carVariant(info, ctx.device ?? { detail: 'full' });
    const sizes = {
      [info.file]: info.baked?.bytes,
      [info.fileLite]: info.baked?.liteBytes,
      [info.fileMobile]: info.mobile?.bytes,
    };
    for (const [i, [lod, file]] of files.entries()) {
      // gzip hides Content-Length, so fall back to the size the bake recorded
      const onProgress = (e) =>
        bus.emit('car:progress', { file, step: i, steps: files.length, loaded: e.loaded, total: e.total || sizes[file] || 0 });
      const gltf = await loader.loadAsync(`${BASE}${file}`, onProgress);
      const model = gltf.scene;
      holder.add(model);
      model.updateMatrixWorld(true);
      // a sloppy car-lite.glb (car without a phone copy) has fused pieces: cut it loosely
      install(model, info.runtime ?? {}, lod, lod === 'lite' && file !== info.fileMobile);
      // (a pinned detail level, AR, stays while the other copy finishes loading)
      show(pinned && lods.full.length && lods.lite.length ? pinned : lod === 'full' ? 'full' : 'lite');
      bus.emit('car:loaded', info);
      invalidate();
    }
    return info;
  })().catch((err) => {
    console.error('[car] failed to load model', err);
    bus.emit('car:error', err);
  });

  function show(lod) {
    if (showing === lod) return false;
    showing = lod;
    for (const [k, list] of Object.entries(lods)) for (const o of list) o.visible = k === lod;
    return true;
  }

  /** Called every frame by main.js; returns true when the detail level changed. */
  ctx.carModel.setMoving = (moving) => {
    if (!lods.full.length || !lods.lite.length) return false;
    if (pinned) return show(pinned);
    const tier = ctx.quality?.tier;
    const lite = moving && tier !== 'high' && tier !== 'ultra';
    return show(lite ? 'lite' : 'full');
  };

  /** Hold one detail level (AR keeps the light copy: the phone camera never stops moving); null lets the tiers choose again. */
  ctx.carModel.pinLod = (lod) => {
    pinned = lod;
    return lod && lods.full.length && lods.lite.length ? show(lod) : false;
  };

  /**
   * Run `fn` with a given detail level shown, then restore. The garage floor mirror
   * draws the light copy: in a blurred reflection the full mesh is wasted work.
   */
  ctx.carModel.withLod = (lod, fn) => {
    if (!lods.full.length || !lods.lite.length || showing === lod) return fn();
    const prev = showing;
    show(lod);
    try {
      return fn();
    } finally {
      show(prev);
    }
  };

  function install(model, rt, lod, loose) {
    // doors and lids welded into the body mesh: cut them out first (panels.js).
    const t0 = performance.now();
    const cut = cutPanels(model, rt.pivots, { loose });
    const trimmed = trimWheels(model, rt);
    if (trimmed) console.info(`[car] ${lod}: ${trimmed} non-wheel pieces moved out of the wheel groups`);
    if (cut) console.info(`[car] ${lod}: ${cut} panel pieces cut in ${Math.round(performance.now() - t0)} ms`);
    const byName = new Map();
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true;
      o.userData.lod = lod;
      lods[lod].push(o);
      // GLTFLoader may clone a material (e.g. for meshes without normals), so one
      // name can map to several instances: keep them all.
      for (const m of [o.material].flat()) {
        if (!byName.has(m.name)) byName.set(m.name, new Set());
        byName.get(m.name).add(m);
      }
    });

    // ---- per-material fixes (e.g. lamp lenses exported as dark mirrors) ----
    for (const [name, props] of Object.entries(rt.overrides ?? {})) {
      for (const m of byName.get(name) ?? []) {
        for (const [k, v] of Object.entries(props)) {
          if (m[k]?.isColor) m[k].set(v);
          else m[k] = v;
        }
        m.needsUpdate = true;
      }
    }

    // ---- shared materials (configurator + render modes act on them) ----
    const swap = new Map(); // model material -> replacement
    for (const [key, names] of Object.entries(rt.materials ?? {})) {
      const shared = M[key];
      if (!shared) continue;
      for (const n of names) {
        for (const orig of byName.get(n) ?? []) {
          // keep the model's detail maps (leather grain, tyre lettering, rim normal map);
          // the full copy's sharper ones replace those the light copy brought first
          for (const slot of ['map', 'normalMap', 'aoMap', 'roughnessMap', 'metalnessMap']) {
            const tex = orig[slot];
            if (!tex) continue;
            if (shared[slot] && !(lod === 'full' && lightMaps.has(shared[slot]))) continue;
            shared[slot]?.dispose(); // frees GPU memory; re-uploads if anything else uses it
            shared[slot] = tex;
            if (lod === 'lite') lightMaps.add(tex);
          }
          if (key === 'paint' && first) state.set('paintColor', rt.paintColor ?? `#${orig.color.getHexString()}`);
          swap.set(orig, shared);
        }
      }
    }
    for (const n of rt.shell ?? []) for (const m of byName.get(n) ?? []) m.userData.xray = 'shell';
    model.traverse((o) => {
      if (!o.isMesh) return;
      if (Array.isArray(o.material)) o.material = o.material.map((m) => swap.get(m) ?? m);
      else o.material = swap.get(o.material) ?? o.material;
    });

    // ---- lamps ----
    lamps.bind(byName, rt.lights ?? {});
    ctx.carModel.lampPoints ??= lamps.points(model);

    // ---- wheels: corners move to the model's wheel centres ----
    // Wheel groups (tyre, rim, disc, hub) spin; brake groups (calipers) only steer.
    const box = new THREE.Box3();
    const centre = new THREE.Vector3();
    const factory = new Map();
    for (const [id, name] of Object.entries(rt.wheels ?? {})) {
      const node = model.getObjectByName(name);
      const corner = anchors.corners[id];
      if (!node || !corner) continue;
      if (first) {
        box.setFromObject(node).getCenter(centre); // car space: holder sits at the body origin
        corner.group.position.copy(centre);
        // the corner is a registered (explodable) part: its rest position moves too,
        // or the exploded view's update snaps the wheel back to the default corner
        corner.group.userData.basePos?.copy(centre);
        corner.group.updateMatrixWorld(true);
      }
      const wrap = child(corner.spin, 'factoryWheel');
      wrap.attach(node); // keeps its placement, now spins and steers with the corner
      const brake = model.getObjectByName(rt.brakes?.[id]);
      if (brake) child(corner.steer, 'factoryBrake').attach(brake);
      factory.set(id, wrap);
    }
    ctx.carModel.factoryWheels = factory;
    if (factory.size && first) {
      const radius = box.setFromObject(factory.values().next().value).getSize(centre).y / 2;
      ctx.carModel.wheelRadius = radius;
      bus.emit('wheels:factory', factory);
    }

    // ---- closing panels: hinge on the front (doors) or rear (hood) edge ----
    // Models often skin panels one-sided; an open lid would show nothing from
    // below. Give painted panel meshes a dark inner side (same geometry).
    // Pushed back in depth so it never fights with a panel's own inner faces.
    Object.assign(M.paintInner, { polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4 });
    for (const [key, p] of Object.entries(rt.pivots ?? {})) {
      const node = model.getObjectByName(p.group ?? key);
      const add = [];
      node?.traverse((o) => o.isMesh && o.material === M.paint && add.push(o));
      for (const o of add) {
        const inner = new THREE.Mesh(o.geometry, M.paintInner);
        inner.name = 'panelInner';
        inner.userData.lod = lod;
        lods[lod].push(inner);
        o.add(inner);
      }
    }
    const openable = new Set();
    for (const [key, p] of Object.entries(rt.pivots ?? {})) {
      const pivot = anchors[key];
      const node = model.getObjectByName(p.group ?? key);
      if (!pivot || !node) continue;
      if (!first) {
        // the hinge is already placed; the panel must be closed while we attach
        const q = pivot.quaternion.clone();
        pivot.quaternion.identity();
        pivot.updateMatrixWorld(true);
        pivot.attach(node);
        pivot.quaternion.copy(q);
        openable.add(key);
        continue;
      }
      box.setFromObject(node);
      const motion = panelMotion(key, p, box);
      pivot.position.copy(motion.hinge);
      pivot.quaternion.identity();
      pivot.updateMatrixWorld(true);
      pivot.attach(node);
      motion.axis = openAxis(motion, box);
      panels[key] = motion;
      openable.add(key);
      if (key === 'hood' || key === 'trunk') bays.add(key, pivot, p, new THREE.Box3().setFromObject(model));
    }
    if (first) {
      ctx.carModel.openable = openable;
      ctx.carModel.panels = panels;
      ctx.carModel.labels = panelLabels(ctx.carModel.info, rt);
    }

    // ---- steering wheel (animations.js turns a group named steeringWheel about local X) ----
    const sw = rt.steeringWheel && model.getObjectByName(rt.steeringWheel.group);
    const swPivot = anchors.interior.getObjectByName('steeringWheel');
    if (sw && swPivot) {
      const q = swPivot.quaternion.clone();
      swPivot.quaternion.copy(swPivot.userData.rest ?? q);
      swPivot.updateMatrixWorld(true);
      swPivot.attach(sw);
      swPivot.quaternion.copy(q);
    } else if (sw) {
      const pivot = new THREE.Group();
      pivot.name = 'steeringWheel';
      box.setFromObject(sw).getCenter(pivot.position);
      const axis = rt.steeringWheel.axis ? new THREE.Vector3(...rt.steeringWheel.axis) : columnAxis(sw);
      if (axis.x < 0) axis.negate(); // local X points forwards, down the column
      pivot.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), axis.normalize());
      anchors.interior.add(pivot);
      pivot.updateMatrixWorld(true);
      pivot.attach(sw);
      pivot.userData.rest = pivot.quaternion.clone();
      // driver's eye: behind and above the wheel hub, unless the manifest says otherwise
      const eye = rt.driverEye ?? [pivot.position.x - 0.68, pivot.position.y + 0.24, pivot.position.z];
      setEye(eye);
    } else if (rt.driverEye) {
      setEye(rt.driverEye); // no separate steering wheel in this model
    }

    // ---- inspectable parts (once: both detail levels share the anchors) ----
    if (!first) return;
    first = false;
    parts.register(holder, { id: 'body-shell', explode: [0, 1.9, 0] });
    const doorExplode = { doorL: [0, 1.6, -1.3], doorR: [0, 1.6, 1.3], hood: [0.7, 2.1, 0], trunk: [-0.7, 2.1, 0] };
    const doorIds = { doorL: 'door', doorR: 'door', hood: 'hood', trunk: 'trunk-lid' };
    for (const k of openable) parts.register(anchors[k], { id: doorIds[k], explode: doorExplode[k], delay: 0.15 });
    describe();
  }

  function setEye(eye) {
    VIEWS.cabin.pos = eye;
    VIEWS.cabin.target = [eye[0] + 1, eye[1] - 0.06, eye[2]];
  }

  function child(parent, name) {
    let g = parent.getObjectByName(name);
    if (!g) {
      g = new THREE.Group();
      g.name = name;
      parent.add(g);
    }
    g.updateMatrixWorld(true);
    return g;
  }

  function describe() {
    const info = ctx.carModel.info;
    if (!info || !PARTS['body-shell']) return;
    const s = info.specs ?? {};
    PARTS['body-shell'] = {
      ...PARTS['body-shell'],
      name: `${info.name} body`,
      specs: [
        ...(s.length ? [['Length', `${s.length} mm`]] : []),
        ...(s.weight ? [['Kerb weight', `${s.weight} kg`]] : []),
        ...(s.layout ? [['Layout', s.layout]] : []),
        ['3D model', `${info.source?.author ?? 'unknown'} · ${info.source?.license ?? ''}`],
      ],
    };
  }

  return {
    update(dt, time) {
      // the mechanical layer: whole when inspecting, else only in open engine bays (bays.js)
      const a = bays.sync();
      return lamps.update(dt, time) || a;
    },
  };
}

// ---------------------------------------------------------------------------

/**
 * How each kind of door opens: the hinge axis direction (magnitudes per car
 * axis; the signs are solved per panel so it rises and moves outwards), how far
 * it turns, and where the hinge sits on the panel's bounds.
 *   swing      ordinary door: near-vertical axis at the front edge
 *   scissor    Lamborghini: turns up about a sideways axis at the front
 *   butterfly  McLaren, LaFerrari, Nevera: up and out about an axis along the A-pillar
 *   dihedral   Koenigsegg: swings out and rotates up to stand by the front wing
 *   gullwing   hinged along the roof line
 *   lid        bonnet / boot / engine cover: sideways axis at the hinge edge
 */
const PANEL_STYLES = {
  swing: { axis: [0, 1, 0.06], angle: 66, want: [0, 0, 1] },
  scissor: { axis: [0, 0.12, 1], angle: 78, want: [0, 1, 0.15] },
  butterfly: { axis: [0.28, 0.5, 1], angle: 72, want: [0, 1, 0.6] },
  dihedral: { axis: [0.25, 1, 0.95], angle: 92, want: [0, 1, 0.8] },
  gullwing: { axis: [1, 0, 0], angle: 75, want: [0, 1, 0.5] },
  lid: { axis: [0, 0, 1], angle: 57, want: [0, 1, 0] },
};

function panelMotion(key, p, box) {
  const door = key === 'doorL' || key === 'doorR';
  const style = door ? p.style ?? 'swing' : 'lid';
  const def = PANEL_STYLES[style] ?? PANEL_STYLES.swing;
  const out = key === 'doorL' ? -1 : 1; // left door is on −Z
  const outer = out < 0 ? box.min.z : box.max.z;
  const h = box.max.y - box.min.y;
  const hinge = new THREE.Vector3();
  if (Array.isArray(p.hinge)) hinge.fromArray(p.hinge);
  else if (!door) hinge.set(p.hinge === 'front' ? box.max.x : box.min.x, box.max.y, 0);
  else if (style === 'gullwing') hinge.set((box.min.x + box.max.x) / 2, box.max.y, out < 0 ? box.max.z : box.min.z);
  else {
    const front = p.hinge === 'rear' ? box.min.x : box.max.x - 0.04;
    const y = { swing: 0.5, scissor: 0.4, butterfly: 0.85, dihedral: 0.35 }[style] ?? 0.5;
    hinge.set(front, box.min.y + h * y, outer * 0.97);
  }
  const want = new THREE.Vector3(...def.want);
  want.z *= out;
  if (key === 'trunk' || key === 'hood') want.set(0, 1, 0);
  return {
    style,
    hinge,
    raw: new THREE.Vector3(...(p.axis ?? def.axis)),
    want,
    angle: THREE.MathUtils.degToRad(p.angle ?? (key === 'trunk' ? 60 : def.angle)),
  };
}

/** Pick the signs of the axis so the panel's centre moves where `want` points. */
function openAxis(m, box) {
  const c = box.getCenter(new THREE.Vector3()).sub(m.hinge);
  let best = null;
  let bestScore = -Infinity;
  const q = new THREE.Quaternion();
  for (const sx of [1, -1]) {
    for (const sy of [1, -1]) {
      for (const sz of [1, -1]) {
        const a = new THREE.Vector3(m.raw.x * sx, m.raw.y * sy, m.raw.z * sz).normalize();
        q.setFromAxisAngle(a, m.angle);
        const score = c.clone().applyQuaternion(q).sub(c).dot(m.want);
        if (score > bestScore + 1e-6) {
          bestScore = score;
          best = a;
        }
      }
    }
  }
  return best;
}

/** What to call the lids: a mid-engined car's front lid is a frunk, its rear one the engine cover. */
function panelLabels(info, rt) {
  const layout = info?.specs?.layout ?? '';
  const engineBehind = /^(mid|rear)/i.test(layout);
  const electric = /electric/i.test(layout);
  return {
    doorL: 'Left door',
    doorR: 'Right door',
    hood: engineBehind || electric ? 'Frunk' : 'Hood',
    trunk: engineBehind ? 'Engine cover' : 'Trunk',
    ...(rt.labels ?? {}),
  };
}

/**
 * Steering column axis = the direction in which the wheel rim is thinnest: the
 * eigenvector of the smallest eigenvalue of the vertex covariance (power iteration
 * on trace·I − C).
 */
function columnAxis(object) {
  const pts = [];
  const v = new THREE.Vector3();
  object.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(object.parent.matrixWorld).invert();
  object.traverse((o) => {
    if (!o.isMesh) return;
    const pos = o.geometry.attributes.position;
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    const step = Math.max(1, Math.floor(pos.count / 4000));
    for (let i = 0; i < pos.count; i += step) pts.push(v.fromBufferAttribute(pos, i).applyMatrix4(m).clone());
  });
  const mean = new THREE.Vector3();
  for (const p of pts) mean.add(p);
  mean.divideScalar(pts.length || 1);
  const c = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (const p of pts) {
    const d = [p.x - mean.x, p.y - mean.y, p.z - mean.z];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) c[i * 3 + j] += d[i] * d[j];
  }
  const tr = c[0] + c[4] + c[8];
  const a = c.map((x, i) => (i % 4 === 0 ? tr - x : -x));
  let x = new THREE.Vector3(1, 0.1, 0.1);
  for (let k = 0; k < 64; k++) {
    x = new THREE.Vector3(
      a[0] * x.x + a[1] * x.y + a[2] * x.z,
      a[3] * x.x + a[4] * x.y + a[5] * x.z,
      a[6] * x.x + a[7] * x.y + a[8] * x.z,
    ).normalize();
  }
  return x;
}

/**
 * Lamps: the model's lamp materials glow (emissive) as the lights state asks.
 * Each lamp material lists its roles in priority order, e.g. a front strip that is
 * both DRL and indicator: ["indicatorL", "drl"] (it flashes amber while indicating).
 * No real light sources (Pi budget): the bloom pass on ultra makes them flare.
 */
const LAMP_COLORS = {
  head: '#f4f8ff', highBeam: '#f4f8ff', drl: '#eef4ff', tail: '#ff0800', brake: '#ff0000',
  reverse: '#f4f8ff', indicatorL: '#ff8c0a', indicatorR: '#ff8c0a',
};
const OFF_GLOW = { tail: 0.05, brake: 0.05 }; // tinted lens glass when off

function createLamps(ctx) {
  const { state, ui } = ctx;
  const lamps = []; // { mat, roles, key }

  queueMicrotask(() => {
    ui.section('Lights', 'Signals')
      .segmented('indicator', [['left', '◀ Left'], ['off', 'Off'], ['right', 'Right ▶']], 'Indicator')
      .toggle('highBeam', 'High beam')
      .note('Brake lights also come on by themselves when the car slows down. Keys: , and . indicators, hold B to brake.');
  });
  const onKey = (e) => {
    if (e.target instanceof HTMLInputElement || e.repeat) return;
    if (e.key === ',') state.set('indicator', state.get('indicator') === 'left' ? 'off' : 'left');
    if (e.key === '.') state.set('indicator', state.get('indicator') === 'right' ? 'off' : 'right');
    if (e.key === 'b') state.set('brakeLights', e.type === 'keydown');
  };
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', (e) => e.key === 'b' && onKey(e));

  function bind(byName, map) {
    for (const [name, roles] of Object.entries(map)) {
      const mats = byName.get(name);
      if (!mats) {
        console.warn(`[car] no lamp material ${name}`);
        continue;
      }
      for (const mat of mats) {
        mat.emissive ??= new THREE.Color();
        lamps.push({ mat, roles, key: '' });
      }
    }
  }

  function level(role, time) {
    const head = state.get('headlights');
    const blink = Math.floor(time * 3) % 2 === 0; // 1.5 Hz, 50 % duty
    const ind = state.get('indicator');
    const hz = state.get('hazards');
    switch (role) {
      case 'head': return head ? (state.get('highBeam') ? 4.5 : 3.2) : 0;
      case 'highBeam': return head && state.get('highBeam') ? 3.5 : 0;
      case 'drl': return state.get('drl') || head ? 2.4 : 0;
      case 'tail': return head || state.get('drl') ? 0.8 : 0;
      case 'brake': return state.get('brakeLights') || ctx.vehicle?.braking ? 2.0 : 0;
      case 'reverse': return 0;
      case 'indicatorL': return (hz || ind === 'left') && blink ? 3.4 : (hz || ind === 'left') ? -1 : 0;
      case 'indicatorR': return (hz || ind === 'right') && blink ? 3.4 : (hz || ind === 'right') ? -1 : 0;
      default: return 0;
    }
  }

  /**
   * Where the head and tail lamps sit, in car space: { head: [{x,y,z}, ...], tail: [...] } with one
   * point per side (the lens face), found from the meshes that carry a lamp material. The glare,
   * beams and room light of core/lampFx.js are placed from this, so they work for every car
   * without a per-car entry. Returns null when the model has no such lamp.
   */
  function points(model) {
    const roles = new Map(lamps.map((l) => [l.mat, l.roles]));
    const boxes = { head: [], tail: [] };
    model.updateMatrixWorld(true);
    const bodyBox = new THREE.Box3().setFromObject(model);
    const bodyHalf = (bodyBox.max.z - bodyBox.min.z) / 2;
    model.traverse((o) => {
      if (!o.isMesh) return;
      const r = [o.material].flat().map((m) => roles.get(m)).find(Boolean);
      const kind = r?.some((x) => x === 'head' || x === 'highBeam') ? 'head' : r?.some((x) => x === 'tail' || x === 'brake') ? 'tail' : null;
      if (!kind) return;
      const b = new THREE.Box3().setFromObject(o);
      if (!b.isEmpty()) boxes[kind].push(b);
    });
    const out = {};
    for (const kind of ['head', 'tail']) {
      if (!boxes[kind].length) continue;
      // the lamps sit near the two outer ends of everything that carries a lamp material: this is
      // right for a pair of separate lamps and for a light bar across the tail alike
      const all = new THREE.Box3();
      for (const b of boxes[kind]) all.union(b);
      const c = all.getCenter(new THREE.Vector3());
      const w = all.max.z - all.min.z;
      const k = Math.min(0.14, w / 4);
      // a little inside the lens face: blades and light guides often stick out past the lamp itself
      const x = kind === 'head' ? c.x + 0.4 * (all.max.x - c.x) : c.x - 0.4 * (c.x - all.min.x);
      // symmetric, and inside the body (a stray lamp-material mesh on a wing end plate or
      // a mirror must not pull the glare outside the car)
      const reach = Math.max(Math.abs(all.min.z), Math.abs(all.max.z)) - k;
      const z = Math.min(reach, bodyHalf * 0.78);
      out[kind] = [
        { x, y: c.y, z: -z },
        { x, y: c.y, z },
      ];
    }
    return out.head?.length ? out : null;
  }

  const _c = new THREE.Color();
  return {
    bind,
    points,
    update(dt, time) {
      let changed = false;
      let blinking = false;
      for (const l of lamps) {
        let role = null;
        let v = 0;
        for (const r of l.roles) {
          const x = level(r, time);
          if (x === -1) {
            blinking = true; // indicator in its dark phase owns the lamp
            role = r;
            v = 0;
            break;
          }
          if (x > 0) {
            if (r.startsWith('indicator')) blinking = true;
            role = r;
            v = x;
            break;
          }
        }
        if (!role) {
          role = l.roles.find((r) => OFF_GLOW[r]) ?? l.roles[0];
          v = OFF_GLOW[role] ?? 0;
        }
        const key = `${role}|${v}`;
        if (key === l.key) continue;
        l.key = key;
        l.mat.emissive.copy(_c.set(LAMP_COLORS[role] ?? '#ffffff'));
        l.mat.emissiveIntensity = v;
        changed = true;
      }
      return changed || blinking;
    },
  };
}
