import * as THREE from 'three';
import { damp, smoothstep } from '../core/math.js';
import { PARTS } from '../data/parts.js';
import './exploded.css';

/**
 * EXPLODED VIEW — owner: "mechanical & exploded view" thread.
 *
 * 1. Motion: moves every registered part from its rest position (userData.basePos)
 *    by userData.explode × eased(state.explode), staggered by userData.explodeDelay,
 *    so the body lifts away first and the mechanicals then separate.
 * 2. Labels: while exploded, an HTML overlay names the parts with leader lines.
 *    One label per part id (the instance nearest the camera), greedy de-cluttering
 *    so labels never overlap. Click a label = click the part (info card).
 *    DOM only: moving labels never costs a WebGL frame.
 * 3. Isolate system: state.isolateSystem hides every mesh whose part belongs to
 *    another system (systems come from src/data/parts.js), e.g. show only Brakes.
 *
 * State: explode (0..1), explodeLabels (bool), isolateSystem ('all' | system).
 * Keys: L toggles labels.
 */
const MAX_LABELS = 22;
const NS = 'http://www.w3.org/2000/svg';

export function createExploded(ctx) {
  const { state, parts, camera, renderer, anchors, bus, ui, invalidate } = ctx;
  let t = 0;

  // ---------------- labels overlay ----------------
  const overlay = document.createElement('div');
  overlay.className = 'xp-overlay';
  overlay.hidden = true;
  const svg = document.createElementNS(NS, 'svg');
  svg.classList.add('xp-lines');
  overlay.append(svg);
  (renderer?.domElement ?? document.body).after(overlay);

  /** id → { el, line, dot, w, h } (created lazily: parts may register after us) */
  const labels = new Map();
  let selectedId = null;
  let dirty = true;
  let shown = false;
  const lastCam = new THREE.Matrix4();
  const lastRoot = new THREE.Matrix4();
  let lastT = -1;
  let lastSize = '';

  function label(id) {
    let l = labels.get(id);
    if (l) return l;
    const info = PARTS[id];
    if (!info) return null;
    const el = document.createElement('button');
    el.className = 'xp-label';
    el.type = 'button';
    el.textContent = info.name;
    const sys = document.createElement('small');
    sys.textContent = info.system;
    el.append(sys);
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const obj = l.object;
      if (obj) bus.emit('part:select', { id, object: obj });
    });
    const line = document.createElementNS(NS, 'line');
    const dot = document.createElementNS(NS, 'circle');
    dot.setAttribute('r', '2.5');
    svg.append(line, dot);
    overlay.append(el);
    l = { el, line, dot, w: 0, h: 0, object: null, on: true };
    labels.set(id, l);
    return l;
  }

  function hideLabel(l) {
    if (!l.on) return;
    l.on = false;
    l.el.style.visibility = 'hidden';
    l.line.style.visibility = 'hidden';
    l.dot.style.visibility = 'hidden';
  }

  // ids ordered by importance: order of keys in PARTS (mechanical first), then the rest
  const order = Object.keys(PARTS);
  const rank = (id) => {
    const i = order.indexOf(id);
    return i < 0 ? 1e6 : i;
  };

  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  const centre = new THREE.Vector3();
  const camPos = new THREE.Vector3();

  function meshVisible(obj) {
    let any = false;
    obj.traverseVisible((o) => {
      if ((o.isMesh || o.isInstancedMesh) && o.material?.visible !== false) any = true;
    });
    if (!any) return false;
    for (let p = obj; p; p = p.parent) if (!p.visible) return false;
    return true;
  }

  function layout(opacity) {
    const W = window.innerWidth;
    const H = window.innerHeight;
    camera.updateMatrixWorld();
    camPos.setFromMatrixPosition(camera.matrixWorld);
    anchors.root.updateMatrixWorld(true);
    centre.set(0, 0.6, 0).applyMatrix4(anchors.root.matrixWorld).project(camera);
    const cx = (centre.x * 0.5 + 0.5) * W;
    const cy = (-centre.y * 0.5 + 0.5) * H;

    // one candidate per id: the visible instance nearest the camera
    const byId = new Map();
    for (const o of parts.items) {
      const id = o.userData.partId;
      if (!PARTS[id] || !meshVisible(o)) continue;
      box.setFromObject(o);
      if (box.isEmpty()) continue;
      box.getCenter(v);
      const d = v.distanceToSquared(camPos);
      const cur = byId.get(id);
      if (!cur || d < cur.d) byId.set(id, { id, object: o, world: v.clone(), d });
    }

    // interleave systems (round-robin by rank) so every visible system gets labels
    const bySys = new Map();
    for (const c of [...byId.values()].sort((a, b) => rank(a.id) - rank(b.id))) {
      const s = PARTS[c.id].system;
      if (!bySys.has(s)) bySys.set(s, []);
      bySys.get(s).push(c);
    }
    const cands = [];
    for (let i = 0; cands.length < byId.size; i++) for (const list of bySys.values()) if (list[i]) cands.push(list[i]);
    const si = cands.findIndex((c) => c.id === selectedId);
    if (si > 0) cands.unshift(cands.splice(si, 1)[0]);
    // keep clear of the UI chrome
    const placed = [];
    for (const el of document.querySelectorAll('.topbar, .panel, .info-card:not([hidden]), .hint, .hud')) {
      const r = el.getBoundingClientRect();
      if (r.width) placed.push({ x: r.left - 4, y: r.top - 4, w: r.width + 8, h: r.height + 8 });
    }
    const used = new Set();
    for (const c of cands) {
      if (used.size >= MAX_LABELS && c.id !== selectedId) break;
      const p = c.world.clone().project(camera);
      if (p.z > 1 || p.z < -1 || Math.abs(p.x) > 1.05 || Math.abs(p.y) > 1.05) continue;
      const ax = (p.x * 0.5 + 0.5) * W;
      const ay = (-p.y * 0.5 + 0.5) * H;
      const l = label(c.id);
      if (!l) continue;
      if (!l.w) {
        l.el.style.visibility = 'hidden';
        l.w = l.el.offsetWidth || c.id.length * 7 + 16;
        l.h = l.el.offsetHeight || 22;
      }
      // push the label away from the car's screen centre, try a few leader lengths/angles
      let dx = ax - cx;
      let dy = ay - cy;
      const n = Math.hypot(dx, dy) || 1;
      dx /= n;
      dy /= n;
      let spot = null;
      for (const len of [34, 64, 96]) {
        for (const rot of [0, 0.5, -0.5, 1.0, -1.0]) {
          const cs = Math.cos(rot);
          const sn = Math.sin(rot);
          const ux = dx * cs - dy * sn;
          const uy = dx * sn + dy * cs;
          const ex = ax + ux * len;
          const ey = ay + uy * len;
          const lx = ux >= 0 ? ex : ex - l.w;
          const ly = ey - l.h / 2;
          if (lx < 8 || ly < 8 || lx + l.w > W - 8 || ly + l.h > H - 8) continue;
          const r = { x: lx - 3, y: ly - 3, w: l.w + 6, h: l.h + 6 };
          if (placed.some((q) => r.x < q.x + q.w && r.x + r.w > q.x && r.y < q.y + q.h && r.y + r.h > q.y)) continue;
          spot = { r, ex, ey, lx, ly };
          break;
        }
        if (spot) break;
      }
      if (!spot) continue;
      placed.push(spot.r);
      // leader endpoints also block labels (keeps anchors readable)
      placed.push({ x: ax - 4, y: ay - 4, w: 8, h: 8 });
      used.add(c.id);
      l.object = c.object;
      l.on = true;
      const sel = c.id === selectedId;
      l.el.classList.toggle('sel', sel);
      l.el.style.visibility = 'visible';
      l.el.style.opacity = String(opacity);
      l.el.style.transform = `translate(${spot.lx.toFixed(1)}px, ${spot.ly.toFixed(1)}px)`;
      l.line.setAttribute('x1', ax.toFixed(1));
      l.line.setAttribute('y1', ay.toFixed(1));
      l.line.setAttribute('x2', spot.ex.toFixed(1));
      l.line.setAttribute('y2', spot.ey.toFixed(1));
      l.line.classList.toggle('sel', sel);
      l.line.style.visibility = 'visible';
      l.line.style.opacity = String(opacity);
      l.dot.setAttribute('cx', ax.toFixed(1));
      l.dot.setAttribute('cy', ay.toFixed(1));
      l.dot.style.visibility = 'visible';
      l.dot.style.opacity = String(opacity);
    }
    for (const [id, l] of labels) if (!used.has(id)) hideLabel(l);
  }

  function updateLabels() {
    const opacity = state.get('explodeLabels') ? smoothstep(0.55, 0.9, t) : 0;
    if (opacity <= 0.001) {
      if (shown) {
        overlay.hidden = true;
        shown = false;
      }
      return;
    }
    if (!shown) {
      overlay.hidden = false;
      shown = true;
      dirty = true;
    }
    camera.updateMatrixWorld();
    const size = `${window.innerWidth}x${window.innerHeight}`;
    if (!dirty && t === lastT && size === lastSize && lastCam.equals(camera.matrixWorld) && lastRoot.equals(anchors.root.matrixWorld)) return;
    dirty = false;
    lastT = t;
    lastSize = size;
    layout(opacity);
    lastCam.copy(camera.matrixWorld);
    lastRoot.copy(anchors.root.matrixWorld);
  }

  bus.on('part:select', (sel) => {
    selectedId = sel?.id ?? null;
    dirty = true;
  });
  state.on('explodeLabels', () => (dirty = true));
  window.addEventListener('resize', () => (dirty = true));
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement) return;
    if (e.key === 'l' || e.key === 'L') state.toggle('explodeLabels');
  });

  // ---------------- isolate system ----------------
  function applyIsolation(system) {
    anchors.root.traverse((o) => {
      if (!(o.isMesh || o.isInstancedMesh || o.isLine || o.isPoints)) return;
      const part = parts.resolve(o);
      const sys = part ? PARTS[part.userData.partId]?.system : null;
      const show = system === 'all' || sys === system;
      if (!show && o.visible) {
        o.visible = false;
        o.userData.isoHidden = true;
      } else if (show && o.userData.isoHidden) {
        o.visible = true;
        delete o.userData.isoHidden;
      }
    });
    dirty = true;
    invalidate?.();
  }
  state.on('isolateSystem', applyIsolation);

  // UI: built once the car's mechanical layer exists (it is made per car after the model
  // loads), so the system list is complete. Falls back to the body parts if that fails.
  let uiBuilt = false;
  const buildUi = () => {
    if (uiBuilt) return;
    uiBuilt = true;
    const systems = [];
    for (const o of parts.items) {
      const s = PARTS[o.userData.partId]?.system;
      if (s && !systems.includes(s)) systems.push(s);
    }
    ui?.section('Inspect', 'Isolate a system')
      .segmented('isolateSystem', [['all', 'All'], ...systems.map((s) => [s, s])])
      .toggle('explodeLabels', 'Part labels in exploded view (L)')
      .note('Pick a system to see only its parts. Combine with the Explode slider to take it apart.');
    if (state.get('isolateSystem') !== 'all') applyIsolation(state.get('isolateSystem'));
  };
  // a rebuilt mechanical layer: re-apply explode offsets, isolation and labels
  let repose = false;
  bus.on('mechanical:built', () => {
    buildUi();
    repose = true;
    dirty = true;
    for (const l of labels.values()) l.object = null;
    if (state.get('isolateSystem') !== 'all') applyIsolation(state.get('isolateSystem'));
  });
  bus.on('car:error', () => queueMicrotask(buildUi));

  return {
    update(dt) {
      const target = state.get('explode');
      let moved = false;
      if (repose || Math.abs(target - t) >= 1e-4) {
        repose = false;
        t = Math.abs(target - t) < 0.001 ? target : damp(t, target, 4, dt);
        for (const o of parts.items) {
          const d = o.userData.explodeDelay || 0;
          const k = Math.min(1, Math.max(0, (t - d) / (1 - d)));
          const e = k * k * (3 - 2 * k);
          o.position.copy(o.userData.basePos).addScaledVector(o.userData.explode, e);
        }
        moved = true;
      }
      updateLabels();
      return moved;
    },
  };
}
