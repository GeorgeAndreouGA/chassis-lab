/**
 * Small canvas charts for the test lab card (src/perf/index.js). Each draw call
 * repaints the whole canvas: a few hundred path points, only when something on it
 * changes, so it costs nothing on a Pi.
 */
import { G, powerAt, rpmInGear, driveForce, resistanceN, gripForce } from './physics.js';

export const POWER_COLOR = '#ffa43a';
export const TORQUE_COLOR = '#4fc3ff';
const GEAR_COLORS = ['#4fc3ff', '#37e08c', '#ffd23f', '#ffa43a', '#ff6b7a', '#c08cff', '#6fe3e0', '#d8dde6', '#9fb4ff'];
const GRID = 'rgba(255,255,255,0.08)';
const MUTED = '#8c94a1';
const TEXT = '#e8ebf0';

/** Sizes the backing store to the CSS box; returns a context in CSS pixels, or null if hidden. */
function begin(canvas) {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return null;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  g.font = '10px system-ui, sans-serif';
  g.lineJoin = 'round';
  return { g, w, h };
}

/** A step that gives about `n` gridlines up to max. */
function step(max, n) {
  const raw = max / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
}

function frame(g, box, { xMax, yMax, yRight, xLabel, yLabel, yRightLabel, xStep, yColor = MUTED, rightColor = MUTED }) {
  const { x0, y0, x1, y1 } = box;
  const X = (v) => x0 + (v / xMax) * (x1 - x0);
  const Y = (v) => y1 - (v / yMax) * (y1 - y0);
  g.strokeStyle = GRID;
  g.lineWidth = 1;
  g.fillStyle = MUTED;
  g.textBaseline = 'middle';
  const ys = step(yMax, 4);
  for (let v = 0; v <= yMax * 1.001; v += ys) {
    line(g, x0, Y(v), x1, Y(v));
    g.textAlign = 'right';
    g.fillStyle = yColor;
    g.fillText(short(v), x0 - 4, Y(v));
  }
  if (yRight) {
    g.textAlign = 'left';
    g.fillStyle = rightColor;
    const rs = step(yRight, 4);
    for (let v = 0; v <= yRight * 1.001; v += rs) g.fillText(short(v), x1 + 4, y1 - (v / yRight) * (y1 - y0));
  }
  g.fillStyle = MUTED;
  g.textAlign = 'center';
  g.textBaseline = 'top';
  const xs = xStep ?? step(xMax, 6);
  for (let v = 0; v <= xMax * 1.001; v += xs) {
    line(g, X(v), y0, X(v), y1);
    g.fillText(short(v), X(v), y1 + 4);
  }
  g.textAlign = 'right';
  g.fillText(xLabel, x1, y1 + 16);
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  g.fillStyle = yColor;
  g.fillText(yLabel, 2, y0 - 7);
  if (yRightLabel) {
    g.textAlign = 'right';
    g.fillStyle = rightColor;
    g.fillText(yRightLabel, x1 + (box.r - 2), y0 - 7);
  }
  return { X, Y };
}

function line(g, ax, ay, bx, by) {
  g.beginPath();
  g.moveTo(ax, ay);
  g.lineTo(bx, by);
  g.stroke();
}

function curve(g, points, color, width = 2, dash = []) {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.setLineDash(dash);
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();
  g.setLineDash([]);
}

function dot(g, x, y, color) {
  g.fillStyle = color;
  g.strokeStyle = '#0d0f13';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(x, y, 4.5, 0, Math.PI * 2);
  g.fill();
  g.stroke();
}

const short = (v) => (v >= 10000 ? `${+(v / 1000).toFixed(1)}k` : `${+v.toFixed(1)}`);

const pad = (w, h, r = 34) => ({ x0: 34, y0: 18, x1: w - r, y1: h - 30, r });

/**
 * Power (PS) and torque (Nm) against engine speed.
 * @returns {(px:number)=>number} rpm under a canvas x, for inspecting by pointer
 */
export function drawDyno(canvas, car, { rpm = null, upTo = null } = {}) {
  const c = begin(canvas);
  if (!c) return () => 0;
  const { g, w, h } = c;
  const xMax = Math.ceil((car.limiter + 200) / 1000) * 1000;
  const psMax = car.torque.peakW / 735.5;
  const from = car.electric ? 100 : car.idle;
  const yMax = psMax * 1.12;
  const yRight = car.torque.peakNm * 1.12;
  const box = pad(w, h);
  const { X, Y } = frame(g, box, { xMax, yMax, yRight, xLabel: car.electric ? 'motor rpm' : 'rpm', yLabel: 'PS', yRightLabel: 'Nm', yColor: POWER_COLOR, rightColor: TORQUE_COLOR, xStep: xMax > 12000 ? 4000 : xMax > 9000 ? 2000 : 1000 });
  if (!car.electric) {
    g.fillStyle = 'rgba(255, 80, 60, 0.14)';
    g.fillRect(X(car.redline), box.y0, X(xMax) - X(car.redline), box.y1 - box.y0);
  }
  const power = [];
  const torque = [];
  for (let r = from; r <= car.limiter; r += (car.limiter - from) / 160) {
    power.push([X(r), Y(powerAt(car, r) / 735.5)]);
    torque.push([X(r), box.y1 - (car.torque.at(r) / yRight) * (box.y1 - box.y0)]);
  }
  if (upTo != null) {
    // dyno pull: a faint full curve with the measured part drawn over it
    g.globalAlpha = 0.18;
    curve(g, power, POWER_COLOR);
    curve(g, torque, TORQUE_COLOR);
    g.globalAlpha = 1;
    const n = Math.max(2, Math.round(((upTo - from) / (car.limiter - from)) * (power.length - 1)) + 1);
    curve(g, power.slice(0, n), POWER_COLOR, 2.5);
    curve(g, torque.slice(0, n), TORQUE_COLOR, 2.5);
  } else {
    curve(g, power, POWER_COLOR);
    curve(g, torque, TORQUE_COLOR);
  }
  if (rpm != null && rpm >= from * 0.9) {
    const r = Math.min(car.limiter, Math.max(from, rpm));
    g.strokeStyle = 'rgba(232,235,240,0.5)';
    g.lineWidth = 1;
    line(g, X(r), box.y0, X(r), box.y1);
    dot(g, X(r), Y(powerAt(car, r) / 735.5), POWER_COLOR);
    dot(g, X(r), box.y1 - (car.torque.at(r) / yRight) * (box.y1 - box.y0), TORQUE_COLOR);
  }
  return (px) => Math.min(car.limiter, Math.max(from, ((px - box.x0) / (box.x1 - box.x0)) * xMax));
}

const topKmh = (car) => Math.ceil(Math.max(car.vmax * 3.6 * 1.08, 100) / 50) * 50;

/** Engine rpm against road speed, one line per gear (the "saw tooth"). */
export function drawGears(canvas, car, { v = null, gear = 0 } = {}) {
  const c = begin(canvas);
  if (!c) return;
  const { g, w, h } = c;
  const xMax = topKmh(car);
  const yMax = Math.ceil((car.limiter + 200) / 1000) * 1000;
  const box = pad(w, h, 16);
  const { X, Y } = frame(g, box, { xMax, yMax, xLabel: 'km/h', yLabel: 'rpm' });
  g.strokeStyle = 'rgba(255, 80, 60, 0.45)';
  line(g, box.x0, Y(car.redline), box.x1, Y(car.redline));
  for (let i = 1; i <= car.gears.length; i++) {
    const vEnd = Math.min(xMax / 3.6, car.limiter / rpmInGear(car, i, 1));
    const vStart = car.electric ? 0 : Math.min(vEnd, car.idle / rpmInGear(car, i, 1));
    const color = GEAR_COLORS[(i - 1) % GEAR_COLORS.length];
    const on = !gear || gear === i;
    g.globalAlpha = on ? 1 : 0.45;
    curve(g, [[X(vStart * 3.6), Y(rpmInGear(car, i, vStart))], [X(vEnd * 3.6), Y(rpmInGear(car, i, vEnd))]], color, on && gear ? 3 : 2);
    g.fillStyle = color;
    g.textAlign = 'center';
    g.textBaseline = 'bottom';
    g.fillText(car.electric ? 'single' : i, X(vEnd * 3.6) - (car.electric ? 14 : 2), Y(rpmInGear(car, i, vEnd)) - 2);
    g.globalAlpha = 1;
  }
  if (v != null && gear) dot(g, X(v * 3.6), Y(Math.min(car.limiter, rpmInGear(car, gear, v))), TEXT);
}

/** Push at the tyres in each gear against drag + rolling resistance: they cross at top speed. */
export function drawForces(canvas, car, { v = null, gear = 0 } = {}) {
  const c = begin(canvas);
  if (!c) return;
  const { g, w, h } = c;
  const xMax = topKmh(car);
  let fMax = 0;
  for (let i = 1; i <= car.gears.length; i++) for (let u = 1; u < xMax / 3.6; u += 2) fMax = Math.max(fMax, driveForce(car, i, u));
  const yMax = (fMax / 1000) * 1.08;
  const box = pad(w, h, 16);
  const { X, Y } = frame(g, box, { xMax, yMax, xLabel: 'km/h', yLabel: 'kN at the tyres' });
  g.save();
  g.beginPath();
  g.rect(box.x0, box.y0 - 4, box.x1 - box.x0, box.y1 - box.y0 + 4);
  g.clip();
  for (let i = 1; i <= car.gears.length; i++) {
    const pts = [];
    for (let u = i === 1 ? 1 : car.idle / rpmInGear(car, i, 1); u <= car.limiter / rpmInGear(car, i, 1) && u * 3.6 <= xMax; u += 0.7) {
      pts.push([X(u * 3.6), Y(driveForce(car, i, u) / 1000)]);
    }
    g.globalAlpha = !gear || gear === i ? 1 : 0.4;
    curve(g, pts, GEAR_COLORS[(i - 1) % GEAR_COLORS.length], 2);
    g.globalAlpha = 1;
  }
  const res = [];
  const grip = [];
  for (let u = 0; u <= xMax / 3.6; u += 2) {
    res.push([X(u * 3.6), Y(resistanceN(car, u) / 1000)]);
    grip.push([X(u * 3.6), Y(gripForce(car, u) / 1000)]);
  }
  curve(g, res, '#ff5a4a', 2);
  curve(g, grip, 'rgba(232,235,240,0.55)', 1.5, [4, 4]);
  if (car.vmax) {
    const x = X(car.vmax * 3.6);
    g.strokeStyle = 'rgba(232,235,240,0.35)';
    line(g, x, box.y0, x, box.y1);
    g.fillStyle = TEXT;
    g.textAlign = 'right';
    g.textBaseline = 'top';
    g.fillText(`${Math.round(car.vmax * 3.6)} km/h`, x - 3, box.y0 + 2);
  }
  if (v != null && gear) dot(g, X(v * 3.6), Y(Math.min(driveForce(car, gear, Math.max(v, 1)), gripForce(car, v)) / 1000), TEXT);
  g.restore();
}

/** Speed and acceleration over time for a run, drawn up to `upTo` seconds. */
export function drawTrace(canvas, result, upTo) {
  const c = begin(canvas);
  if (!c) return;
  const { g, w, h } = c;
  const xMax = Math.max(result.time, 1);
  const vMax = Math.max(...result.samples.map((s) => s.v)) * 3.6;
  const aMax = Math.max(0.5, ...result.samples.map((s) => Math.abs(s.a) / G));
  const box = pad(w, h);
  const { X, Y } = frame(g, box, { xMax, yMax: vMax * 1.08, yRight: aMax * 1.2, xLabel: 'seconds', yLabel: 'km/h', yRightLabel: 'g', yColor: POWER_COLOR, rightColor: TORQUE_COLOR });
  const speed = [];
  const acc = [];
  for (const s of result.samples) {
    if (s.t > upTo) break;
    speed.push([X(s.t), Y(s.v * 3.6)]);
    acc.push([X(s.t), box.y1 - (Math.abs(s.a) / G / (aMax * 1.2)) * (box.y1 - box.y0)]);
  }
  curve(g, acc, 'rgba(79,195,255,0.75)', 1.5);
  curve(g, speed, POWER_COLOR, 2.5);
}
