import * as THREE from 'three';
import { collectTriangles } from '../aero/voxel.js';

/**
 * The Size tab of the test lab: dimension lines around the car, a person for scale
 * and a tape measure (tap two points). Lines are one LineSegments in the scene (not
 * under the car, so 3D print and AR never see them); the numbers are DOM labels
 * moved to their point each frame the camera changes.
 */
const PERSON_M = 1.78;

export function createMeasure(app, car) {
  const { scene, camera, invalidate } = app;
  const { anchors } = car;
  const group = new THREE.Group();
  group.name = 'measureFx'; // lives in the scene, not under the car: never printed or exported
  group.visible = false;
  scene.add(group);
  const layer = document.createElement('div');
  layer.className = 'dim-layer';
  layer.hidden = true;
  document.body.append(layer);

  const lineMat = new THREE.LineBasicMaterial({ color: 0x4fc3ff, depthTest: false, depthWrite: false, transparent: true, opacity: 0.9, fog: false });
  const tapeMat = new THREE.LineBasicMaterial({ color: 0xffd23f, depthTest: false, depthWrite: false, transparent: true, fog: false });
  const dims = new THREE.LineSegments(new THREE.BufferGeometry(), lineMat);
  const tape = new THREE.LineSegments(new THREE.BufferGeometry(), tapeMat);
  for (const l of [dims, tape]) {
    l.renderOrder = 20;
    l.frustumCulled = false;
    l.raycast = () => {};
    group.add(l);
  }
  const person = createPerson();
  group.add(person);

  const labels = []; // { el, at: Vector3, set: 'dim' | 'person' | 'tape' }
  const show = { dims: true, person: true, tape: false };
  let size = null;
  const points = [];

  function label(set, at, text, cls = '') {
    const el = document.createElement('div');
    el.className = `dim-label ${cls}`.trim();
    el.textContent = text;
    layer.append(el);
    labels.push({ el, at, set });
    return el;
  }
  function clearLabels(set) {
    for (let i = labels.length - 1; i >= 0; i--) {
      if (labels[i].set !== set) continue;
      labels[i].el.remove();
      labels.splice(i, 1);
    }
  }

  /** Measures the car as it stands (call with doors and lids closed). */
  function measure() {
    const tris = car.model.withLod ? car.model.withLod('lite', () => collectTriangles(anchors)) : collectTriangles(anchors);
    if (tris.length < 900) return null;
    const box = new THREE.Box3();
    const v = new THREE.Vector3();
    for (let i = 0; i < tris.length; i += 3) box.expandByPoint(v.set(tris[i], tris[i + 1], tris[i + 2]));
    const c = anchors.corners;
    const frontX = (c.FL.group.position.x + c.FR.group.position.x) / 2;
    const rearX = (c.RL.group.position.x + c.RR.group.position.x) / 2;
    size = {
      xmin: box.min.x,
      xmax: box.max.x,
      zmin: box.min.z,
      zmax: box.max.z,
      height: box.max.y,
      length: box.max.x - box.min.x,
      width: box.max.z - box.min.z,
      frontX,
      rearX,
      wheelbase: frontX - rearX,
      trackF: Math.abs(c.FL.group.position.z - c.FR.group.position.z),
      trackR: Math.abs(c.RL.group.position.z - c.RR.group.position.z),
      overF: box.max.x - frontX,
      overR: rearX - box.min.x,
    };
    build();
    return size;
  }

  function build() {
    clearLabels('dim');
    clearLabels('person');
    const s = size;
    const pos = [];
    const seg = (a, b) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
    const P = (x, y, z) => new THREE.Vector3(x, y, z);
    // a dimension: the line, end ticks, thin extension lines from the car, and the number
    // (`at`: where along the line the number sits, so neighbours do not collide)
    const dim = (a, b, tick, from, text, at = 0.5) => {
      seg(a, b);
      for (const [p, i] of [[a, 0], [b, 1]]) {
        seg(p.clone().add(tick), p.clone().sub(tick));
        if (from?.[i]) seg(from[i], p);
      }
      label('dim', a.clone().lerp(b, at), text);
    };
    const near = s.zmax + 0.4; // the side facing the default camera
    const far = near + (app.device?.phone ? 0.8 : 0.45);
    const tickZ = P(0, 0, 0.07);
    const tickX = P(0.07, 0, 0);
    const y = 0.01;
    // along the side, chained like a drawing: rear overhang, wheelbase, front overhang; then the length.
    // A phone has room for the four main ones; the rest are in the list.
    const all = !app.device?.phone;
    if (all) dim(P(s.xmin, y, near), P(s.rearX, y, near), tickZ, [P(s.xmin, y, s.zmax), P(s.rearX, y, s.zmax)], `Overhang ${m(s.overR)}`);
    dim(P(s.rearX, y, near), P(s.frontX, y, near), tickZ, [P(s.rearX, y, s.zmax), P(s.frontX, y, s.zmax)], `Wheelbase ${m(s.wheelbase)}`, 0.62);
    if (all) dim(P(s.frontX, y, near), P(s.xmax, y, near), tickZ, [null, P(s.xmax, y, s.zmax)], `Overhang ${m(s.overF)}`);
    dim(P(s.xmin, y, far), P(s.xmax, y, far), tickZ, [P(s.xmin, y, near), P(s.xmax, y, near)], `Length ${m(s.length)}`, app.device?.phone ? 0.2 : 0.34);
    // across the ends
    const nose = s.xmax + 0.4;
    const tail = s.xmin - 0.4;
    const halfF = s.trackF / 2;
    const halfR = s.trackR / 2;
    if (all) dim(P(nose, y, -halfF), P(nose, y, halfF), tickX, [P(s.frontX, y, -halfF), P(s.frontX, y, halfF)], `Front track ${m(s.trackF)}`);
    dim(P(nose + 0.45, y, s.zmin), P(nose + 0.45, y, s.zmax), tickX, [P(s.xmax, y, s.zmin), P(s.xmax, y, s.zmax)], `Width ${m(s.width)}`);
    if (all) dim(P(tail, y, -halfR), P(tail, y, halfR), tickX, [P(s.rearX, y, -halfR), P(s.rearX, y, halfR)], `Rear track ${m(s.trackR)}`);
    dim(P(tail, 0, far), P(tail, s.height, far), tickX, [P(s.xmin, 0, far), P(s.xmin, s.height, far)], `Height ${m(s.height)}`);
    dims.geometry.dispose();
    dims.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    person.position.set(s.frontX - s.wheelbase * 0.35, 0, s.zmin - 0.95);
    label('person', P(person.position.x, PERSON_M + 0.14, person.position.z), `${PERSON_M.toFixed(2)} m person`, 'ghost');
    visibility();
  }

  function visibility() {
    dims.visible = show.dims;
    person.visible = show.person && !!size;
    tape.visible = show.tape;
    for (const l of labels) l.el.hidden = !(l.set === 'dim' ? show.dims : l.set === 'person' ? show.person : show.tape);
    invalidate();
  }

  // ---------------------------------------------------------------- tape measure
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  /** A tap on the canvas: the car (or the floor) under the finger. Returns metres once two are set. */
  function tap(e) {
    if (!show.tape) return null;
    const r = app.renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObject(anchors.root, true).find((h) => solid(h.object));
    let p = hit?.point;
    if (!p) p = raycaster.ray.intersectPlane(floor, new THREE.Vector3());
    if (!p || p.length() > 12) return null;
    if (points.length === 2) points.length = 0;
    anchors.root.updateMatrixWorld(true);
    points.push(anchors.root.worldToLocal(p.clone())); // car space, so it turns with the turntable
    return drawTape();
  }

  function drawTape() {
    clearLabels('tape');
    const pos = [];
    const mark = (p) => {
      for (const d of [[0.04, 0, 0], [0, 0.04, 0], [0, 0, 0.04]]) pos.push(p.x - d[0], p.y - d[1], p.z - d[2], p.x + d[0], p.y + d[1], p.z + d[2]);
    };
    for (const p of points) mark(p);
    let dist = null;
    if (points.length === 2) {
      const [a, b] = points;
      pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
      dist = a.distanceTo(b);
      label('tape', a.clone().lerp(b, 0.5), m(dist), 'tape');
    }
    tape.geometry.dispose();
    tape.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    visibility();
    return dist;
  }

  // ---------------------------------------------------------------- per frame
  const world = new THREE.Vector3();
  const toCam = new THREE.Vector3();
  let last = '';
  return {
    measure,
    tap,
    get size() {
      return size;
    },
    get show() {
      return show;
    },
    set(key, on) {
      show[key] = on;
      if (key === 'tape' && !on) {
        points.length = 0;
        drawTape();
      }
      last = '';
      visibility();
    },
    open(on) {
      group.visible = on;
      layer.hidden = !on;
      last = '';
      if (!on) {
        points.length = 0;
        clearLabels('tape');
        tape.geometry.dispose();
        tape.geometry = new THREE.BufferGeometry();
        show.tape = false;
      }
      invalidate();
    },
    /** Keeps the lines on the car and the labels on the lines. */
    update() {
      if (!group.visible) return;
      group.position.copy(anchors.root.position);
      group.quaternion.copy(anchors.root.quaternion);
      group.updateMatrixWorld();
      // the person turns to face the camera
      toCam.copy(camera.position);
      group.worldToLocal(toCam);
      const turn = Math.atan2(toCam.x - person.position.x, toCam.z - person.position.z);
      if (Math.abs(person.rotation.y - turn) > 1e-3) {
        person.rotation.y = turn;
        invalidate();
      }
      const w = window.innerWidth;
      const h = window.innerHeight;
      camera.updateMatrixWorld();
      const sig = `${camera.matrixWorld.elements.join()}|${camera.projectionMatrix.elements.join()}|${group.rotation.y}|${group.position.y}|${w}x${h}|${labels.length}`;
      if (sig === last) return;
      last = sig;
      for (const l of labels) {
        world.copy(l.at).applyMatrix4(group.matrixWorld).project(camera);
        const off = world.z > 1 || Math.abs(world.x) > 1.25 || Math.abs(world.y) > 1.1;
        l.el.style.visibility = off ? 'hidden' : '';
        if (off) continue;
        const half = l.el.offsetWidth / 2 + 4; // a number at the edge of the screen stays whole
        const x = Math.min(w - half, Math.max(half, ((world.x + 1) / 2) * w));
        l.el.style.transform = `translate(-50%, -50%) translate(${x.toFixed(1)}px, ${(((1 - world.y) / 2) * h).toFixed(1)}px)`;
      }
    },
  };
}

export const m = (v) => `${v.toFixed(2)} m`;

/** On screen and really a surface (not a glow, decal or hidden layer). */
function solid(o) {
  if (o.material?.visible === false || o.material?.blending === THREE.AdditiveBlending || o.name === 'rollingRoad') return false;
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
}

/** A plain standing figure, 1.78 m, drawn as a flat silhouette. */
function createPerson() {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0x4fc3ff, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false, fog: false });
  const body = new THREE.Shape();
  // right half from the feet up, mirrored for the left
  const half = [
    [0.03, 0], [0.17, 0], [0.15, 0.06], [0.14, 0.5], [0.17, 0.86], [0.19, 0.98], [0.2, 1.2], [0.23, 0.84],
    [0.29, 0.84], [0.28, 1.2], [0.25, 1.44], [0.18, 1.5], [0.06, 1.54],
  ];
  body.moveTo(0, 0.82);
  for (const [x, y] of half) body.lineTo(x, y);
  for (let i = half.length - 1; i >= 0; i--) body.lineTo(-half[i][0], half[i][1]);
  body.lineTo(0, 0.82);
  const head = new THREE.Shape();
  head.absarc(0, PERSON_M - 0.12, 0.12, 0, Math.PI * 2);
  for (const shape of [body, head]) {
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape, 24), mat);
    mesh.raycast = () => {};
    g.add(mesh);
  }
  return g;
}
