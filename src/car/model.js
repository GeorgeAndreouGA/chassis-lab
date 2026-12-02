import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { PARTS } from '../data/parts.js';
import { VIEWS } from '../core/cameraRig.js';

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
 *   pivots      { doorL|doorR|hood|trunk: { group, hinge: 'front'|'rear'|[x,y,z] } }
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
  ctx.carModel = { ready: null, info: null };

  ctx.carModel.ready = (async () => {
    const manifest = await loadManifest();
    const info = manifest.cars.find((c) => c.id === (state.get('car') || manifest.default)) ?? manifest.cars[0];
    const gltf = await loader.loadAsync(`${BASE}${info.file}`);
    const model = gltf.scene;
    holder.add(model);
    model.updateMatrixWorld(true);
    install(model, info.runtime ?? {});
    ctx.carModel.info = info;
    bus.emit('car:loaded', info);
    invalidate();
    return info;
  })().catch((err) => {
    console.error('[car] failed to load model', err);
    bus.emit('car:error', err);
  });

  function install(model, rt) {
    const byName = new Map();
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true;
      for (const m of [o.material].flat()) if (!byName.has(m.name)) byName.set(m.name, m);
    });

    // ---- per-material fixes (e.g. lamp lenses exported as dark mirrors) ----
    for (const [name, props] of Object.entries(rt.overrides ?? {})) {
      const m = byName.get(name);
      if (!m) continue;
      for (const [k, v] of Object.entries(props)) {
        if (m[k]?.isColor) m[k].set(v);
        else m[k] = v;
      }
      m.needsUpdate = true;
    }

    // ---- shared materials (configurator + render modes act on them) ----
    const swap = new Map(); // model material -> replacement
    for (const [key, names] of Object.entries(rt.materials ?? {})) {
      const shared = M[key];
      if (!shared) continue;
      for (const n of names) {
        const orig = byName.get(n);
        if (!orig) continue;
        // keep the model's detail maps (leather grain, tyre lettering, rim normal map)
        for (const slot of ['map', 'normalMap', 'aoMap', 'roughnessMap', 'metalnessMap']) {
          if (orig[slot] && !shared[slot]) shared[slot] = orig[slot];
        }
        if (key === 'paint' && orig.color) state.set('paintColor', `#${orig.color.getHexString()}`);
        swap.set(orig, shared);
      }
    }
    for (const n of rt.shell ?? []) {
      const m = byName.get(n);
      if (m) m.userData.xray = 'shell';
    }
    model.traverse((o) => {
      if (!o.isMesh) return;
      if (Array.isArray(o.material)) o.material = o.material.map((m) => swap.get(m) ?? m);
      else o.material = swap.get(o.material) ?? o.material;
    });

    // ---- lamps ----
    lamps.bind(byName, rt.lights ?? {});

    // ---- wheels: corners move to the model's wheel centres ----
    // Wheel groups (tyre, rim, disc, hub) spin; brake groups (calipers) only steer.
    const box = new THREE.Box3();
    const centre = new THREE.Vector3();
    const factory = new Map();
    for (const [id, name] of Object.entries(rt.wheels ?? {})) {
      const node = model.getObjectByName(name);
      const corner = anchors.corners[id];
      if (!node || !corner) continue;
      box.setFromObject(node).getCenter(centre); // car space: holder sits at the body origin
      corner.group.position.copy(centre);
      corner.group.updateMatrixWorld(true);
      const wrap = new THREE.Group();
      wrap.name = 'factoryWheel';
      corner.spin.add(wrap);
      wrap.updateMatrixWorld(true);
      wrap.attach(node); // keeps its placement, now spins and steers with the corner
      const brake = model.getObjectByName(rt.brakes?.[id]);
      if (brake) {
        const bw = new THREE.Group();
        bw.name = 'factoryBrake';
        corner.steer.add(bw);
        bw.updateMatrixWorld(true);
        bw.attach(brake);
      }
      factory.set(id, wrap);
    }
    ctx.carModel.factoryWheels = factory;
    if (factory.size) {
      const radius = box.setFromObject(factory.values().next().value).getSize(centre).y / 2;
      ctx.carModel.wheelRadius = radius;
      bus.emit('wheels:factory', factory);
    }

    // ---- closing panels: hinge on the front (doors) or rear (hood) edge ----
    const openable = new Set();
    for (const [key, p] of Object.entries(rt.pivots ?? {})) {
      const pivot = anchors[key];
      const node = model.getObjectByName(p.group);
      if (!pivot || !node) continue;
      box.setFromObject(node);
      if (Array.isArray(p.hinge)) pivot.position.fromArray(p.hinge);
      else if (key === 'hood' || key === 'trunk') {
        pivot.position.set(p.hinge === 'front' ? box.max.x : box.min.x, box.max.y, 0);
      } else {
        const outer = key === 'doorL' ? box.min.z : box.max.z;
        pivot.position.set(p.hinge === 'rear' ? box.min.x : box.max.x - 0.04, (box.min.y + box.max.y) / 2, outer * 0.97);
      }
      pivot.updateMatrixWorld(true);
      pivot.attach(node);
      openable.add(key);
    }
    ctx.carModel.openable = openable;

    // ---- steering wheel (animations.js turns a group named steeringWheel about local X) ----
    const sw = rt.steeringWheel && model.getObjectByName(rt.steeringWheel.group);
    if (sw) {
      const pivot = new THREE.Group();
      pivot.name = 'steeringWheel';
      box.setFromObject(sw).getCenter(pivot.position);
      const axis = rt.steeringWheel.axis ? new THREE.Vector3(...rt.steeringWheel.axis) : columnAxis(sw);
      if (axis.x < 0) axis.negate(); // local X points forwards, down the column
      pivot.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), axis.normalize());
      anchors.interior.add(pivot);
      pivot.updateMatrixWorld(true);
      pivot.attach(sw);
      // driver's eye: behind and above the wheel hub, unless the manifest says otherwise
      const eye = rt.driverEye ?? [pivot.position.x - 0.5, pivot.position.y + 0.32, pivot.position.z];
      VIEWS.cabin.pos = eye;
      VIEWS.cabin.target = [eye[0] + 1, eye[1] - 0.06, eye[2]];
    }

    // ---- inspectable parts ----
    parts.register(holder, { id: 'body-shell', explode: [0, 1.9, 0] });
    const doorExplode = { doorL: [0, 1.6, -1.3], doorR: [0, 1.6, 1.3], hood: [0.7, 2.1, 0], trunk: [-0.7, 2.1, 0] };
    const doorIds = { doorL: 'door', doorR: 'door', hood: 'hood', trunk: 'trunk-lid' };
    for (const k of openable) parts.register(anchors[k], { id: doorIds[k], explode: doorExplode[k], delay: 0.15 });
    describe();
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

  // The procedural mechanical layer is a generic package, not this car's real one,
  // so in the plain realistic view it would poke through the bodywork. Show it
  // when inspecting: x-ray, clay, blueprint or the exploded view.
  function syncMechanical() {
    const show = state.get('renderMode') !== 'realistic' || state.get('explode') > 0.001;
    if (anchors.mechanical.visible === show) return false;
    anchors.mechanical.visible = show;
    return true;
  }

  return {
    update(dt, time) {
      const a = syncMechanical();
      return lamps.update(dt, time) || a;
    },
  };
}

// ---------------------------------------------------------------------------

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
      const mat = byName.get(name);
      if (!mat) {
        console.warn(`[car] no lamp material ${name}`);
        continue;
      }
      mat.emissive ??= new THREE.Color();
      lamps.push({ mat, roles, key: '' });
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

  const _c = new THREE.Color();
  return {
    bind,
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
