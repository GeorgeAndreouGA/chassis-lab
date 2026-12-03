#!/usr/bin/env node
/**
 * Renders the background music (tools/music/compose.js) in headless Chromium and
 * encodes it for the app:  npm run music:render
 *
 *   public/audio/music.mp3   ~80 s seamless loop + 1 s continuation, 80 kbps stereo
 *
 * The file is loudness-normalized to TARGET_LUFS so the in-app gains
 * (src/audio/music.js) mean the same thing whenever the track is re-rendered.
 * Needs ffmpeg with libmp3lame and the preinstalled Playwright Chromium.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const TARGET_LUFS = -18;
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const browser = await chromium.launch();
const page = await browser.newPage();
await page.route('http://chassis.local/**', (route) => {
  const path = join(root, new URL(route.request().url()).pathname);
  const type = { '.js': 'text/javascript', '.html': 'text/html' }[extname(path)] ?? 'application/octet-stream';
  try {
    route.fulfill({ body: readFileSync(path), contentType: type });
  } catch {
    route.fulfill({ status: 404, body: '' });
  }
});
await page.goto('http://chassis.local/tools/music/blank.html');
console.log('rendering…');
const wav = await page.evaluate(async () => {
  const { compose } = await import('/tools/music/compose.js');
  const r = await compose();
  // 16-bit stereo WAV → base64
  const n = r.left.length;
  const buf = new ArrayBuffer(44 + n * 4);
  const v = new DataView(buf);
  const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + n * 4, true);
  str(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 2, true);
  v.setUint32(24, r.sampleRate, true);
  v.setUint32(28, r.sampleRate * 4, true);
  v.setUint16(32, 4, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) {
    v.setInt16(44 + i * 4, Math.max(-1, Math.min(1, r.left[i])) * 32767, true);
    v.setInt16(46 + i * 4, Math.max(-1, Math.min(1, r.right[i])) * 32767, true);
  }
  let s = '';
  const u = new Uint8Array(buf);
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
});
await browser.close();

const tmp = join(tmpdir(), `chassis-music-${process.pid}.wav`);
writeFileSync(tmp, Buffer.from(wav, 'base64'));
const lufs = Number(/I:\s+(-?[\d.]+) LUFS/.exec(measure(tmp))[1]);
const gainDb = TARGET_LUFS - lufs;
console.log(`loudness ${lufs} LUFS → gain ${gainDb.toFixed(1)} dB`);

const out = join(root, 'public/audio/music.mp3');
mkdirSync(dirname(out), { recursive: true });
execFileSync('ffmpeg', [
  '-hide_banner', '-loglevel', 'error', '-y', '-i', tmp,
  '-af', `volume=${gainDb.toFixed(2)}dB,alimiter=limit=0.94:level=disabled`,
  '-c:a', 'libmp3lame', '-b:a', '80k', '-ar', '44100',
  '-metadata', 'title=Night Garage', '-metadata', 'artist=Chassis Lab',
  out,
]);
rmSync(tmp);
console.log(`wrote ${out}  ${(readFileSync(out).length / 1024).toFixed(0)} KB  (${measure(out).match(/I:\s+(-?[\d.]+) LUFS/)[1]} LUFS)`);

function measure(file) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' });
  return r.stderr.slice(r.stderr.lastIndexOf('Summary:'));
}
