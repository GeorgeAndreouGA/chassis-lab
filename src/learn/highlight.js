import * as THREE from 'three';

/**
 * Glow for learn mode: a see-through cyan copy of each mesh of the highlighted parts,
 * drawn on top of everything (no depth test), so a part shows through the ghosted
 * body in x-ray and through the parts around it. The copies share the parts'
 * geometry (no new buffers), ride along as children (so they follow the exploded
 * view and the engine animation), and are additive, so 3D print export skips them.
 *
 * Parts heavier than MAX_TRIS (the body shell) are skipped: drawing a 2 M triangle
 * model twice would hurt the Raspberry Pi; those get the box outline instead.
 */
const MAX_TRIS = 250_000;

export function createHighlight({ parts, scene }) {
  const mat = new THREE.MeshBasicMaterial({
    color: '#4fc3ff',
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  mat.name = 'learnGlow';
  const box = new THREE.Box3Helper(new THREE.Box3(), 0x4fc3ff);
  box.name = 'learnGlowBox';
  box.visible = false;
  scene.add(box);
  let glows = [];
  let boxed = null;

  function tris(o) {
    let n = 0;
    o.traverse((m) => {
      if (!m.isMesh || !m.geometry) return;
      const g = m.geometry;
      n += (g.index ? g.index.count : g.attributes.position?.count ?? 0) / 3 * (m.isInstancedMesh ? m.count : 1);
    });
    return n;
  }

  function clear() {
    for (const g of glows) g.removeFromParent();
    glows = [];
    boxed = null;
    box.visible = false;
  }

  /** Lights up every instance of these part ids. */
  function set(ids = []) {
    clear();
    for (const id of ids) {
      for (const root of parts.byId(id)) {
        if (tris(root) > MAX_TRIS) {
          boxed = root;
          continue;
        }
        const meshes = [];
        root.traverse((o) => o.isMesh && o.material?.visible !== false && o.name !== 'learnGlow' && meshes.push(o));
        for (const m of meshes) {
          const g = m.isInstancedMesh ? new THREE.InstancedMesh(m.geometry, mat, m.count) : new THREE.Mesh(m.geometry, mat);
          if (m.isInstancedMesh) {
            g.instanceMatrix = m.instanceMatrix; // shared: follows the engine animation
            g.count = m.count;
          }
          g.name = 'learnGlow';
          g.renderOrder = 10;
          g.raycast = () => {}; // taps go to the real part
          g.frustumCulled = m.frustumCulled;
          m.add(g);
          glows.push(g);
        }
      }
    }
    box.visible = !!boxed;
  }

  return {
    set,
    clear,
    /** call before rendering: keeps the outline box on a moving part */
    update() {
      if (boxed) box.box.setFromObject(boxed);
    },
    get active() {
      return glows.length > 0 || !!boxed;
    },
  };
}
