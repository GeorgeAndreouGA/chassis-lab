import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/**
 * Render modes for inspection:
 *  - realistic: normal PBR
 *  - xray:      body panels and glass become ghosts so the interior and mechanicals show
 *  - clay:      everything uniform matte white (form study)
 *  - blueprint: cyan wireframe on navy (engineering look)
 *
 * `render()` is the single place the frame is drawn; the quality thread can swap in
 * an EffectComposer here for bloom on the ultra tier.
 */
export function createRenderModes({ renderer, scene, camera, state, materials: M, env, quality, bus, invalidate }) {
  const ghostable = [M.paint, M.paintInner, M.glass, M.headliner, M.panelGap];
  const saved = new Map(ghostable.map((m) => [m, { transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite }]));
  const clay = new THREE.MeshStandardMaterial({ color: '#e8e6e1', roughness: 0.7 });
  const blueprint = new THREE.MeshBasicMaterial({ color: '#7fd3ff', wireframe: true, transparent: true, opacity: 0.28 });
  const bgDefault = env.background.clone();
  const bgBlueprint = new THREE.Color('#0a1a33');

  // The car model's other outer-shell materials (bumpers, trim, lamp lenses) ghost
  // too: model.js tags them with userData.xray = 'shell' when the car loads.
  function collectShell() {
    scene.traverse((o) => {
      for (const m of o.isMesh ? [o.material].flat() : []) {
        if (m.userData.xray !== 'shell' || saved.has(m)) continue;
        ghostable.push(m);
        saved.set(m, { transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite });
      }
    });
  }

  function apply(mode) {
    collectShell();
    for (const m of ghostable) {
      const s = saved.get(m);
      const ghost = mode === 'xray';
      m.transparent = ghost || s.transparent;
      m.opacity = ghost ? (m === M.glass ? 0.06 : 0.12) : s.opacity;
      m.depthWrite = ghost ? false : s.depthWrite;
      m.needsUpdate = true;
    }
    scene.overrideMaterial = mode === 'clay' ? clay : mode === 'blueprint' ? blueprint : null;
    scene.background = mode === 'blueprint' ? bgBlueprint : bgDefault;
    env.garage.visible = mode !== 'blueprint';
    env.contactShadow.visible = mode !== 'blueprint';
  }
  state.on('renderMode', apply, true);
  bus?.on('car:loaded', () => apply(state.get('renderMode')));

  // ---------- render hook (owner: adaptive quality) ----------
  const post = createPost({ renderer, scene, camera, quality, bus, state });
  if (quality && invalidate) quality.invalidate = invalidate;

  return {
    render() {
      if (post.active()) post.render();
      else renderer.render(scene, camera);
    },
    /** Puts the background / garage / override material of the current mode back (after AR changed them). */
    refresh: () => apply(state.get('renderMode')),
  };
}

/**
 * Post-processing for the `ultra` tier: MSAA HDR render target → bloom → tone map.
 * Built lazily and disposed when the tier drops, so lower tiers pay nothing (no extra
 * render targets in the Pi's shared memory). Bloom is skipped in blueprint mode.
 */
function createPost({ renderer, scene, camera, quality, bus, state }) {
  let composer = null;
  let bloom = null;
  const size = new THREE.Vector2();
  let lastW = 0;
  let lastH = 0;
  let lastPR = 0;

  function build() {
    const s = quality.settings;
    renderer.getSize(size);
    const pr = renderer.getPixelRatio();
    // HalfFloat keeps emissive values above 1.0 so only lamps cross the threshold.
    // 4× MSAA on the scene target keeps the edges the context MSAA gives other tiers.
    const target = new THREE.WebGLRenderTarget(size.x * pr, size.y * pr, {
      type: THREE.HalfFloatType,
      samples: 4,
    });
    composer = new EffectComposer(renderer, target);
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), s.bloomStrength, s.bloomRadius, s.bloomThreshold);
    composer.addPass(bloom);
    composer.addPass(new OutputPass()); // tone mapping + sRGB, as renderer.render does
    lastW = lastH = lastPR = 0;
  }

  function dispose() {
    if (!composer) return;
    for (const pass of composer.passes) pass.dispose?.();
    composer.dispose();
    composer = null;
    bloom = null;
  }

  function sync() {
    const s = quality.settings;
    if (!s.bloom) return dispose();
    if (!composer) build();
    bloom.strength = s.bloomStrength;
    bloom.radius = s.bloomRadius;
    bloom.threshold = s.bloomThreshold;
  }

  if (quality && bus) {
    bus.on('quality:change', sync);
    sync();
  }

  return {
    active: () => !!composer && state.get('renderMode') !== 'blueprint',
    render() {
      renderer.getSize(size);
      const pr = renderer.getPixelRatio();
      if (size.x !== lastW || size.y !== lastH || pr !== lastPR) {
        lastW = size.x;
        lastH = size.y;
        lastPR = pr;
        composer.setPixelRatio(pr);
        composer.setSize(size.x, size.y);
      }
      // The direct path clears to scene.background and applies fog after tone
      // mapping; OutputPass tone maps both. Pre-compensate so ultra matches the
      // other tiers instead of crushing the studio backdrop to black.
      const bg = scene.background;
      if (bg?.isColor) scene.background = untone(bgTmp.copy(bg), renderer.toneMapping);
      if (scene.fog) {
        fogSaved.copy(scene.fog.color);
        untone(scene.fog.color, renderer.toneMapping);
      }
      composer.render();
      scene.background = bg;
      scene.fog?.color.copy(fogSaved);
    },
  };
}

const bgTmp = new THREE.Color();
const fogSaved = new THREE.Color();

/** Inverse of three's NeutralToneMapping toe for dark linear colours (in place). */
export function untone(c, toneMapping) {
  if (toneMapping !== THREE.NeutralToneMapping) return c;
  const inv = (y) => (y < 0.04 ? Math.sqrt(y / 6.25) : y + 0.04);
  return c.setRGB(inv(c.r), inv(c.g), inv(c.b));
}
