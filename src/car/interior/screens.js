import * as THREE from 'three';
import { damp, clamp } from '../../core/math.js';
import { WHEEL } from './steering.js';

/**
 * Instrument cluster + centre display, drawn into ONE canvas atlas so both screens
 * share the shared `screen` material (one shader, one texture upload per redraw).
 *
 * Redraws are throttled (≤ 30 Hz) and only happen while a value on screen changes,
 * so an idling car costs zero GPU/CPU time.
 *
 * Also contains a tiny drivetrain model so the gauges show plausible, explainable
 * numbers: engine speed follows road speed through the gearbox and final drive.
 */
export const ATLAS = { w: 1024, h: 1024 };
// regions in canvas pixels [x, y, w, h]
const CLUSTER = [0, 0, 1024, 384];
const CENTER = [0, 400, 1024, 584];

/** UV rectangle [u0, v0, u1, v1] of a canvas region (texture flipY = true). */
const uvRect = ([x, y, w, h]) => [x / ATLAS.w, 1 - (y + h) / ATLAS.h, (x + w) / ATLAS.w, 1 - y / ATLAS.h];
export const UV = { cluster: uvRect(CLUSTER), center: uvRect(CENTER) };

export const DRIVETRAIN = {
  gears: [3.62, 2.19, 1.41, 1.0, 0.83, 0.68],
  finalDrive: 3.46,
  idle: 850,
  redline: 7000,
  upshift: 3200, // relaxed automatic shift point (rpm)
};

/** Road speed (km/h) → { gear (1-based), rpm } for a relaxed automatic. */
export function gearbox(kmh, wheelRadius) {
  const wheelRpm = ((kmh / 3.6) / (2 * Math.PI * wheelRadius)) * 60;
  const { gears, finalDrive, idle, upshift } = DRIVETRAIN;
  let g = 0;
  while (g < gears.length - 1 && wheelRpm * gears[g] * finalDrive > upshift) g++;
  const rpm = Math.max(idle, wheelRpm * gears[g] * finalDrive);
  return { gear: g + 1, rpm };
}

export function createScreens(ctx, wheelRadius) {
  const { state, materials: M } = ctx;
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS.w;
  canvas.height = ATLAS.h;
  const g = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  M.screen.map = tex;
  M.screen.color.set('#ffffff');
  M.screen.needsUpdate = true;

  const live = { rpm: 0, speed: 0, gear: 'P', sweep: -1, blink: false };
  let shown = null; // signature of what is on screen
  let since = 1;
  let wasRunning = state.get('engineRunning');
  let centerDirty = true;
  state.on('*', () => (centerDirty = true));

  function frameData(dt, time) {
    const running = state.get('engineRunning');
    const driving = state.get('driving');
    if (running && !wasRunning) live.sweep = 0; // needle sweep self-test on start
    wasRunning = running;

    if (ctx.vehicle && Number.isFinite(ctx.vehicle.speed)) {
      live.speed = Math.abs(ctx.vehicle.speed) * 3.6; // published by animations.js
    } else {
      const targetSpeed = driving ? state.get('speedKmh') : 0;
      live.speed = damp(live.speed, targetSpeed, 2.2, dt);
      if (Math.abs(live.speed - targetSpeed) < 0.05) live.speed = targetSpeed;
    }
    const gb = gearbox(live.speed, wheelRadius);
    let targetRpm = running ? gb.rpm : 0;
    let speedNeedle = live.speed;
    if (live.sweep >= 0) {
      live.sweep += dt / 1.6;
      const k = live.sweep < 0.5 ? Math.sin(live.sweep * Math.PI) : Math.sin(live.sweep * Math.PI) ** 2;
      targetRpm = Math.max(targetRpm, k * 8000);
      speedNeedle = Math.max(speedNeedle, k * 280);
      if (live.sweep >= 1) live.sweep = -1;
    }
    live.rpm = live.sweep >= 0 ? targetRpm : damp(live.rpm, targetRpm, 5, dt);
    if (Math.abs(live.rpm - targetRpm) < 2) live.rpm = targetRpm;
    live.speedNeedle = speedNeedle;
    live.gear = !running ? (driving ? 'N' : 'P') : driving && live.speed > 0.5 ? `D${gb.gear}` : driving ? 'D' : 'P';
    live.blink = state.get('hazards') && time % 0.8 < 0.4;
    live.running = running;
  }

  function signature() {
    return [
      Math.round(live.rpm / 10),
      Math.round(live.speedNeedle * 4),
      live.gear,
      live.blink,
      live.running,
    ].join('|');
  }

  function draw() {
    drawCluster(g, CLUSTER, live, state);
    if (centerDirty || live.running) drawCenter(g, CENTER, live, state);
    centerDirty = false;
    tex.needsUpdate = true;
  }

  draw();
  shown = signature();

  return {
    texture: tex,
    /** @returns true when the atlas was redrawn */
    update(dt, time) {
      frameData(dt, time);
      since += dt;
      const sig = signature();
      if ((sig !== shown || centerDirty) && since >= 1 / 30) {
        since = 0;
        shown = sig;
        draw();
        return true;
      }
      // keep the loop alive while values are still settling
      return sig !== shown || centerDirty;
    },
  };
}

// ---------------------------------------------------------------------------
// drawing
// ---------------------------------------------------------------------------
const C = {
  bg: '#04070b',
  dim: '#2a3440',
  ink: '#d9e4ee',
  sub: '#7f8fa0',
  accent: '#ff6a2b',
  red: '#ff2a2a',
  green: '#35e07a',
  blue: '#3d9bff',
  amber: '#ffb020',
};

function font(px, weight = 600) {
  return `${weight} ${px}px "Inter", "Segoe UI", "Helvetica Neue", Arial, sans-serif`;
}

function dial(g, cx, cy, r, value, max, majors, minorPer, label, unit, redFrom, alpha) {
  const a0 = Math.PI * 0.75;
  const a1 = Math.PI * 2.25;
  const ang = (v) => a0 + (a1 - a0) * clamp(v / max, 0, 1);
  g.save();
  g.globalAlpha = alpha;
  // bezel glow ring
  const grad = g.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * 1.05);
  grad.addColorStop(0, '#0b1219');
  grad.addColorStop(1, '#04070b');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(cx, cy, r * 1.04, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = 3;
  g.strokeStyle = '#1d2733';
  g.stroke();
  // red zone
  if (redFrom) {
    g.beginPath();
    g.arc(cx, cy, r * 0.93, ang(redFrom), a1);
    g.strokeStyle = C.red;
    g.lineWidth = 10;
    g.stroke();
  }
  // live arc
  g.beginPath();
  g.arc(cx, cy, r * 0.93, a0, ang(value));
  g.strokeStyle = 'rgba(255,106,43,0.35)';
  g.lineWidth = 10;
  g.stroke();
  // ticks
  const n = majors * minorPer;
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    const major = i % minorPer === 0;
    const r0 = r * (major ? 0.78 : 0.84);
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    g.lineTo(cx + Math.cos(a) * r * 0.88, cy + Math.sin(a) * r * 0.88);
    g.strokeStyle = redFrom && (i / n) * max >= redFrom ? C.red : major ? C.ink : C.sub;
    g.lineWidth = major ? 4 : 2;
    g.stroke();
    if (major) {
      g.fillStyle = C.ink;
      g.font = font(r * 0.15, 600);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const v = (i / n) * max;
      const txt = max > 1000 ? String(Math.round(v / 1000)) : String(Math.round(v));
      g.fillText(txt, cx + Math.cos(a) * r * 0.64, cy + Math.sin(a) * r * 0.64);
    }
  }
  g.fillStyle = C.sub;
  g.font = font(r * 0.11, 500);
  g.textAlign = 'center';
  g.fillText(label, cx, cy + r * 0.42);
  g.fillText(unit, cx, cy + r * 0.56);
  // needle
  const a = ang(value);
  g.save();
  g.translate(cx, cy);
  g.rotate(a);
  g.shadowColor = C.accent;
  g.shadowBlur = 14;
  g.fillStyle = C.accent;
  g.beginPath();
  g.moveTo(-r * 0.12, -4);
  g.lineTo(r * 0.9, -1.5);
  g.lineTo(r * 0.9, 1.5);
  g.lineTo(-r * 0.12, 4);
  g.closePath();
  g.fill();
  g.restore();
  g.fillStyle = '#10161d';
  g.beginPath();
  g.arc(cx, cy, r * 0.1, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#3a4654';
  g.lineWidth = 3;
  g.stroke();
  g.restore();
}

function bar(g, x, y, w, h, frac, color, label) {
  g.fillStyle = '#121a23';
  g.fillRect(x, y, w, h);
  g.fillStyle = color;
  g.fillRect(x, y, w * clamp(frac, 0, 1), h);
  g.fillStyle = C.sub;
  g.font = font(18, 500);
  g.textAlign = 'left';
  g.fillText(label, x, y - 8);
}

function telltale(g, x, y, color, on, kind) {
  g.save();
  g.globalAlpha = on ? 1 : 0.12;
  g.strokeStyle = color;
  g.fillStyle = color;
  g.lineWidth = 3;
  if (on) {
    g.shadowColor = color;
    g.shadowBlur = 10;
  }
  if (kind === 'beam') {
    g.beginPath();
    g.ellipse(x - 6, y, 10, 13, 0, Math.PI * 0.5, Math.PI * 1.5, true);
    g.closePath();
    g.stroke();
    for (let i = -1; i <= 1; i++) {
      g.beginPath();
      g.moveTo(x + 8, y + i * 7);
      g.lineTo(x + 22, y + i * 7 + 3);
      g.stroke();
    }
  } else if (kind === 'hazard') {
    g.beginPath();
    g.moveTo(x, y - 14);
    g.lineTo(x + 15, y + 12);
    g.lineTo(x - 15, y + 12);
    g.closePath();
    g.stroke();
    g.beginPath();
    g.moveTo(x, y - 5);
    g.lineTo(x + 7, y + 7);
    g.lineTo(x - 7, y + 7);
    g.closePath();
    g.stroke();
  } else if (kind === 'brake') {
    g.beginPath();
    g.arc(x, y, 13, 0, Math.PI * 2);
    g.stroke();
    g.font = font(20, 800);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('!', x, y + 1);
  } else if (kind === 'door') {
    g.strokeRect(x - 12, y - 12, 24, 24);
    g.beginPath();
    g.moveTo(x + 12, y - 12);
    g.lineTo(x + 22, y - 4);
    g.lineTo(x + 22, y + 18);
    g.lineTo(x + 12, y + 12);
    g.stroke();
  } else if (kind === 'engine') {
    g.strokeRect(x - 14, y - 8, 26, 18);
    g.fillRect(x - 6, y - 14, 10, 6);
    g.fillRect(x + 12, y - 2, 6, 6);
  }
  g.restore();
}

function drawCluster(g, [X, Y, W, H], live, state) {
  g.save();
  g.beginPath();
  g.rect(X, Y, W, H);
  g.clip();
  g.fillStyle = C.bg;
  g.fillRect(X, Y, W, H);
  const on = live.running || live.sweep >= 0;
  const alpha = on ? 1 : 0.28;
  dial(g, X + 205, Y + 200, 168, live.rpm, 8000, 8, 4, 'RPM', '×1000', DRIVETRAIN.redline, alpha);
  dial(g, X + W - 205, Y + 200, 168, live.speedNeedle, 280, 7, 4, 'SPEED', 'km/h', 0, alpha);

  // centre column
  const cx = X + W / 2;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.globalAlpha = on ? 1 : 0.35;
  g.fillStyle = C.ink;
  g.font = font(92, 700);
  g.fillText(String(Math.round(live.speed)), cx, Y + 150);
  g.fillStyle = C.sub;
  g.font = font(22, 500);
  g.fillText('km/h', cx, Y + 205);
  g.fillStyle = live.gear.startsWith('D') ? C.accent : C.ink;
  g.font = font(52, 800);
  g.fillText(live.gear, cx, Y + 262);
  g.globalAlpha = on ? 1 : 0.3;
  bar(g, cx - 100, Y + 322, 90, 8, 0.72, C.ink, 'FUEL');
  bar(g, cx + 10, Y + 322, 90, 8, on ? 0.5 : 0, C.blue, 'TEMP');
  g.globalAlpha = 1;
  if (!on) {
    g.fillStyle = C.sub;
    g.font = font(22, 600);
    g.fillText('ENGINE OFF', cx, Y + 90);
  }

  // telltales
  const doors = state.get('doorL') > 0.01 || state.get('doorR') > 0.01 || state.get('hood') > 0.01 || state.get('trunk') > 0.01;
  telltale(g, cx - 112, Y + 40, C.green, state.get('headlights') || state.get('drl'), 'beam');
  telltale(g, cx - 40, Y + 40, C.red, live.blink, 'hazard');
  telltale(g, cx + 30, Y + 40, C.red, state.get('brakeLights'), 'brake');
  telltale(g, cx + 100, Y + 40, C.amber, doors, 'door');
  g.restore();
}

function chip(g, x, y, w, text, on, color) {
  g.fillStyle = on ? color : '#141c26';
  g.globalAlpha = on ? 0.9 : 1;
  roundRect(g, x, y, w, 46, 12);
  g.fill();
  g.globalAlpha = 1;
  g.fillStyle = on ? '#071018' : C.sub;
  g.font = font(22, 700);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, x + w / 2, y + 24);
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function drawCenter(g, [X, Y, W, H], live, state) {
  g.save();
  g.beginPath();
  g.rect(X, Y, W, H);
  g.clip();
  const bg = g.createLinearGradient(X, Y, X, Y + H);
  bg.addColorStop(0, '#0a1119');
  bg.addColorStop(1, '#05080c');
  g.fillStyle = bg;
  g.fillRect(X, Y, W, H);

  // status bar
  g.fillStyle = C.ink;
  g.font = font(30, 800);
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText('CHASSIS LAB', X + 36, Y + 44);
  g.fillStyle = C.sub;
  g.font = font(22, 500);
  g.fillText('Vehicle status', X + 260, Y + 46);
  const amb = state.get('ambientColor');
  g.fillStyle = state.get('ambientLight') ? amb : '#333';
  g.beginPath();
  g.arc(X + W - 48, Y + 44, 12, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = C.sub;
  g.textAlign = 'right';
  g.fillText('Ambient', X + W - 72, Y + 46);
  g.fillStyle = '#18222d';
  g.fillRect(X + 30, Y + 82, W - 60, 2);

  // top-view car with opening panels
  const px = X + 70;
  const py = Y + 120;
  const cw = 380;
  const ch = 190;
  g.save();
  g.translate(px + cw / 2, py + ch / 2 + 40);
  g.strokeStyle = '#8fa3b8';
  g.lineWidth = 4;
  roundRect(g, -ch / 2 - 5, -cw / 2 + 0, ch + 10, cw, 60);
  g.stroke();
  // greenhouse
  g.strokeStyle = '#4d5f73';
  roundRect(g, -ch / 2 + 28, -cw / 2 + 120, ch - 56, 170, 30);
  g.stroke();
  const open = (k) => state.get(k) > 0.01;
  g.lineWidth = 7;
  g.lineCap = 'round';
  // hood (front at top)
  g.strokeStyle = open('hood') ? C.amber : '#4d5f73';
  g.beginPath();
  g.moveTo(-ch / 2 + 30, -cw / 2 + 105);
  g.lineTo(ch / 2 - 30, -cw / 2 + 105);
  g.stroke();
  g.strokeStyle = open('trunk') ? C.amber : '#4d5f73';
  g.beginPath();
  g.moveTo(-ch / 2 + 30, cw / 2 - 55);
  g.lineTo(ch / 2 - 30, cw / 2 - 55);
  g.stroke();
  // doors (hinge at front)
  for (const [k, s] of [['doorL', -1], ['doorR', 1]]) {
    const o = state.get(k);
    g.strokeStyle = o > 0.01 ? C.amber : '#8fa3b8';
    g.save();
    g.translate((s * (ch + 10)) / 2, -cw / 2 + 125);
    g.rotate(-s * o * 1.1);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, 150);
    g.stroke();
    g.restore();
  }
  g.restore();
  g.fillStyle = C.sub;
  g.font = font(20, 500);
  g.textAlign = 'center';
  g.fillText('FRONT', px + cw / 2, Y + 118);

  // drive data
  const dx = X + 520;
  let dy = Y + 130;
  const row = (label, value, color = C.ink) => {
    g.textAlign = 'left';
    g.fillStyle = C.sub;
    g.font = font(22, 500);
    g.fillText(label, dx, dy);
    g.textAlign = 'right';
    g.fillStyle = color;
    g.font = font(30, 700);
    g.fillText(value, X + W - 40, dy);
    dy += 56;
  };
  const steerRoad = state.get('steer') * WHEEL.maxRoadAngle * (180 / Math.PI);
  row('Engine', live.running ? 'Running' : 'Off', live.running ? C.green : C.sub);
  row('Engine speed', `${Math.round(live.rpm)} rpm`);
  row('Road speed', `${Math.round(live.speed)} km/h`);
  row('Gear', live.gear, live.gear.startsWith('D') ? C.accent : C.ink);
  row('Front wheel angle', `${steerRoad.toFixed(1)}°`);
  row('Steering wheel', `${(steerRoad * WHEEL.ratio).toFixed(0)}°`);

  // light chips
  const cy = Y + H - 70;
  chip(g, X + 40, cy, 200, 'Headlights', state.get('headlights'), C.green);
  chip(g, X + 260, cy, 130, 'DRL', state.get('drl'), C.green);
  chip(g, X + 410, cy, 170, 'Hazards', state.get('hazards'), C.amber);
  chip(g, X + 600, cy, 170, 'Brake', state.get('brakeLights'), C.red);
  chip(g, X + 790, cy, 194, 'Ambient', state.get('ambientLight'), amb);
  g.restore();
}
