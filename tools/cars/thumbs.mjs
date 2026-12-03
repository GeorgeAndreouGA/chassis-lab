#!/usr/bin/env node
/**
 * Car hub thumbnails: public/cars/<id>/thumb.webp (480 × 270, ~15–30 KB each).
 *
 *   node tools/cars/thumbs.mjs              every car without a thumb.webp
 *   node tools/cars/thumbs.mjs --all        every car (re-render)
 *   node tools/cars/thumbs.mjs <id> [...]   just these cars
 *
 * Renders each car in the real app (Vite dev server + headless Chromium through
 * Playwright), in the garage, from a front three-quarter angle framed on the car's
 * bounding box, with the UI hidden. Uses the phone model (?detail=mobile): it loads
 * fast and looks the same at thumbnail size. The car hub (src/ui/carHub.js) shows a
 * placeholder for a car that has no thumbnail yet.
 *
 * Needs Playwright with a Chromium build (pre-installed in the cloud sessions; on
 * another machine: `npx playwright install chromium`).
 */
import { createServer } from 'vite';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { readManifest, ROOT } from './manifest.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const W = 480;
const H = 270;
const SCALE = 2; // render at 2× and downsample: cleaner edges

const args = process.argv.slice(2);
const all = args.includes('--all');
const ids = args.filter((a) => !a.startsWith('--'));
const manifest = await readManifest();
const thumbPath = (id) => join(ROOT, 'public', 'cars', id, 'thumb.webp');
const todo = manifest.cars
  .filter((c) => c.file)
  .filter((c) => (ids.length ? ids.includes(c.id) : all || !existsSync(thumbPath(c.id))));
if (!todo.length) {
  console.log('thumbs: nothing to do (pass --all to re-render)');
  process.exit(0);
}

const server = await createServer({ root: ROOT, logLevel: 'error', server: { port: 0, host: '127.0.0.1' } });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W * SCALE, height: H * SCALE }, deviceScaleFactor: 1 });
let failed = 0;
for (const car of todo) {
  const t0 = Date.now();
  try {
    const url = `${base}?car=${car.id}&detail=mobile&device=desktop&quality=high&autoquality=0`;
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.loader.done', { timeout: 240_000 });
    await page.addStyleTag({ content: 'body > *:not(#viewport) { display: none !important; }' });
    await page.evaluate(() => {
      const { THREE, app, car, rig } = window.chassis;
      app.state.set('turntable', false);
      // visible meshes only (Box3.setFromObject also counts hidden layers and floor decals)
      const box = new THREE.Box3();
      const shown = (o) => {
        for (; o; o = o.parent) if (!o.visible) return false;
        return true;
      };
      car.anchors.root.updateMatrixWorld(true);
      car.anchors.root.traverse((o) => {
        if (o.isMesh && shown(o) && o.material?.visible !== false && !/FloorFx|rollingRoad/.test(o.name)) box.expandByObject(o);
      });
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      // front three-quarter, slightly above the roof line (+X is forward)
      const dir = new THREE.Vector3(0.78, 0.26, 0.58).normalize();
      // a longer lens than the app's: less perspective distortion at thumbnail size
      app.camera.fov = 30;
      app.camera.updateProjectionMatrix();
      const fov = THREE.MathUtils.degToRad(app.camera.fov);
      const hFov = 2 * Math.atan(Math.tan(fov / 2) * app.camera.aspect);
      const radius = 0.5 * Math.hypot(size.x, size.z);
      const dist = Math.max(radius / Math.tan(hFov / 2), (size.y * 1.4) / Math.tan(fov / 2));
      rig.tween = null;
      rig.controls.target.copy(center).add(new THREE.Vector3(0, -size.y * 0.1, 0));
      app.camera.position.copy(rig.controls.target).addScaledVector(dir, dist);
      rig.controls.update();
      app.invalidate();
    });
    // let the full-detail swap, LOD and any fade settle
    await page.waitForTimeout(2500);
    const png = await page.locator('#viewport').screenshot({ type: 'png' });
    const out = thumbPath(car.id);
    const info = await sharp(png).resize(W, H, { kernel: 'lanczos3' }).webp({ quality: 78, effort: 6 }).toFile(out);
    console.log(`thumbs: ${car.id} ${(info.size / 1024).toFixed(1)} KB (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  } catch (err) {
    failed++;
    console.error(`thumbs: ${car.id} FAILED: ${err.message}`);
  }
}
await browser.close();
await server.close();
process.exit(failed ? 1 : 0);
