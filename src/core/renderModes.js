import * as THREE from 'three';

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
export function createRenderModes({ renderer, scene, camera, state, materials: M, env }) {
  const ghostable = [M.paint, M.paintInner, M.glass, M.headliner, M.panelGap];
  const saved = new Map(ghostable.map((m) => [m, { transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite }]));
  const clay = new THREE.MeshStandardMaterial({ color: '#e8e6e1', roughness: 0.7 });
  const blueprint = new THREE.MeshBasicMaterial({ color: '#7fd3ff', wireframe: true, transparent: true, opacity: 0.28 });
  const bgDefault = env.background.clone();
  const bgBlueprint = new THREE.Color('#0a1a33');

  function apply(mode) {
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
    env.floor.visible = mode !== 'blueprint';
    env.contactShadow.visible = mode !== 'blueprint';
  }
  state.on('renderMode', apply, true);

  return {
    render() {
      renderer.render(scene, camera);
    },
  };
}
