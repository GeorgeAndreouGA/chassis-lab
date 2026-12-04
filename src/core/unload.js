import * as THREE from 'three';

/**
 * ONE CAR AT A TIME — the Pi 5 only has room for a single car.
 *
 * Every car is its own page load (ui/carHub.js navigates to ?car=<id>), so the
 * app never holds two cars by itself. But Chromium's back/forward cache keeps
 * the pages you just left alive, WebGL context and all, so it can go back to
 * them instantly: after switching through a few cars, several full-detail
 * models (hundreds of MB of geometry and textures each) were still in GPU and
 * system memory, and freeing them waited on garbage collection.
 *
 * So when the page is hidden for good or for the back/forward cache we free
 * everything ourselves, straight away: every geometry, material and texture in
 * the scene, render targets, the audio context, and finally the WebGL context.
 * A page brought back from the cache has nothing left to draw, so it reloads,
 * which loads just that one car again.
 */
export function freeOnLeave({ renderer, scene, audio, extra = [] }) {
  let freed = false;

  function free() {
    if (freed) return;
    freed = true;
    try {
      audio?.dispose?.();
    } catch {
      /* the page is going away; keep freeing the rest */
    }
    const seen = new Set();
    const drop = (r) => {
      if (!r || seen.has(r)) return;
      seen.add(r);
      r.dispose?.();
      // a cached page keeps its JS heap: let go of the big CPU-side copies too
      if (r.isBufferGeometry) {
        r.index = null;
        r.attributes = {};
        r.morphAttributes = {};
      } else if (r.isTexture) {
        r.image?.close?.(); // ImageBitmap from GLTFLoader
        r.source.data = null;
      }
    };
    scene.traverse((o) => {
      drop(o.geometry);
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!m) continue;
        for (const v of Object.values(m)) if (v?.isTexture) drop(v);
        drop(m);
      }
      if (o.isLight) drop(o.shadow?.map);
    });
    if (scene.environment?.isTexture) drop(scene.environment);
    if (scene.background?.isTexture) drop(scene.background);
    for (const r of extra) drop(r);
    renderer.renderLists.dispose();
    renderer.dispose();
    renderer.forceContextLoss(); // hands the GPU memory back now, not at the next GC
    THREE.Cache.clear();
  }

  // pagehide (not unload) keeps the page eligible for the back/forward cache, but
  // whatever is cached is now an empty shell of a few KB
  addEventListener('pagehide', free);
  addEventListener('pageshow', (e) => {
    if (e.persisted && freed) location.reload();
  });
  return free;
}
