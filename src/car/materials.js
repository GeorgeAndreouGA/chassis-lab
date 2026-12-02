import * as THREE from 'three';

/**
 * Shared material library. Modules MUST reuse these instances instead of creating
 * look-alike materials, so the configurator can restyle the whole car by mutating
 * one object (and so the Pi compiles as few shader programs as possible).
 *
 * Owner of paint/wheel/interior presets: "configurator" thread (src/config/).
 * Add new shared materials here; keep names stable.
 */
export function createMaterials() {
  const m = {
    // Exterior
    paint: new THREE.MeshPhysicalMaterial({
      name: 'paint', color: '#b3121f', metalness: 0.55, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.03,
    }),
    paintInner: new THREE.MeshStandardMaterial({ name: 'paintInner', color: '#1b1c1f', roughness: 0.8, side: THREE.BackSide }),
    panelGap: new THREE.MeshStandardMaterial({ name: 'panelGap', color: '#050506', roughness: 0.7 }),
    glass: new THREE.MeshPhysicalMaterial({
      name: 'glass', color: '#0c1116', metalness: 0, roughness: 0.03, transparent: true, opacity: 0.38,
      side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.6,
    }),
    headliner: new THREE.MeshStandardMaterial({ name: 'headliner', color: '#2a2b2e', roughness: 0.95, side: THREE.BackSide }),
    chrome: new THREE.MeshStandardMaterial({ name: 'chrome', color: '#f2f4f7', metalness: 1, roughness: 0.08 }),
    blackGloss: new THREE.MeshStandardMaterial({ name: 'blackGloss', color: '#08090a', metalness: 0.2, roughness: 0.18 }),
    blackPlastic: new THREE.MeshStandardMaterial({ name: 'blackPlastic', color: '#111214', roughness: 0.65 }),
    grille: new THREE.MeshStandardMaterial({ name: 'grille', color: '#0b0c0e', metalness: 0.4, roughness: 0.45 }),
    // Exterior detail (car/bodyDetail.js paints their canvas maps on first use)
    grilleMesh: new THREE.MeshStandardMaterial({ name: 'grilleMesh', color: '#ffffff', metalness: 0.35, roughness: 0.42 }),
    carbon: new THREE.MeshPhysicalMaterial({
      name: 'carbon', color: '#ffffff', metalness: 0.2, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.05,
    }),
    badge: new THREE.MeshStandardMaterial({ name: 'badge', color: '#e9ecf0', metalness: 1, roughness: 0.16, alphaTest: 0.5 }),
    plate: new THREE.MeshStandardMaterial({ name: 'plate', color: '#ffffff', roughness: 0.38, metalness: 0.05 }),
    exhaustTip: new THREE.MeshStandardMaterial({ name: 'exhaustTip', color: '#9aa0a8', metalness: 1, roughness: 0.22, side: THREE.DoubleSide }),

    // Wheels
    rubber: new THREE.MeshStandardMaterial({ name: 'rubber', color: '#141415', roughness: 0.92 }),
    // Tyre: map + bumpMap (tread, sidewall lettering) are painted by car/wheels.js
    tyre: new THREE.MeshStandardMaterial({ name: 'tyre', color: '#ffffff', roughness: 0.88 }),
    rim: new THREE.MeshStandardMaterial({ name: 'rim', color: '#c9ccd1', metalness: 0.9, roughness: 0.28 }),
    caliper: new THREE.MeshStandardMaterial({ name: 'caliper', color: '#d4a017', metalness: 0.3, roughness: 0.4 }),
    brakeDisc: new THREE.MeshStandardMaterial({ name: 'brakeDisc', color: '#7d7f82', metalness: 0.85, roughness: 0.45 }),

    // Interior
    leather: new THREE.MeshStandardMaterial({ name: 'leather', color: '#3a2a22', roughness: 0.62 }),
    alcantara: new THREE.MeshStandardMaterial({ name: 'alcantara', color: '#202124', roughness: 0.98 }),
    trim: new THREE.MeshStandardMaterial({ name: 'trim', color: '#1a1b1d', metalness: 0.3, roughness: 0.35 }),
    carpet: new THREE.MeshStandardMaterial({ name: 'carpet', color: '#151618', roughness: 1 }),
    stitch: new THREE.MeshStandardMaterial({ name: 'stitch', color: '#c8a27c', roughness: 0.75 }),
    screen: new THREE.MeshBasicMaterial({ name: 'screen', color: '#ffffff', toneMapped: false }),

    // Mechanical
    castIron: new THREE.MeshStandardMaterial({ name: 'castIron', color: '#55585c', metalness: 0.7, roughness: 0.55 }),
    aluminium: new THREE.MeshStandardMaterial({ name: 'aluminium', color: '#b8bcc2', metalness: 0.9, roughness: 0.35 }),
    steel: new THREE.MeshStandardMaterial({ name: 'steel', color: '#8a8e94', metalness: 0.85, roughness: 0.4 }),
    darkMetal: new THREE.MeshStandardMaterial({ name: 'darkMetal', color: '#2b2d31', metalness: 0.6, roughness: 0.5 }),
    exhaust: new THREE.MeshStandardMaterial({ name: 'exhaust', color: '#6b5a4c', metalness: 0.8, roughness: 0.5 }),
    spring: new THREE.MeshStandardMaterial({ name: 'spring', color: '#c62828', metalness: 0.4, roughness: 0.4 }),
    hose: new THREE.MeshStandardMaterial({ name: 'hose', color: '#0e0e10', roughness: 0.75 }),

    // Lamps (emissive; lights module drives emissiveIntensity)
    lampWhite: new THREE.MeshStandardMaterial({ name: 'lampWhite', color: '#dfe6ee', emissive: '#e9f1ff', emissiveIntensity: 0.0, roughness: 0.2 }),
    lampRed: new THREE.MeshStandardMaterial({ name: 'lampRed', color: '#3a0205', emissive: '#ff1a1a', emissiveIntensity: 0.4, roughness: 0.25 }),
    lampAmber: new THREE.MeshStandardMaterial({ name: 'lampAmber', color: '#3a2405', emissive: '#ff9a1a', emissiveIntensity: 0.0, roughness: 0.25 }),
    ambientStrip: new THREE.MeshBasicMaterial({ name: 'ambientStrip', color: '#ff8a3d', toneMapped: false }),
    // Per-function lamp materials so each function can be switched on its own (lights module)
    lampDrl: new THREE.MeshStandardMaterial({ name: 'lampDrl', color: '#cfd6de', emissive: '#f2f7ff', emissiveIntensity: 0.0, roughness: 0.2 }),
    lampBrake: new THREE.MeshStandardMaterial({ name: 'lampBrake', color: '#2a0104', emissive: '#ff0010', emissiveIntensity: 0.0, roughness: 0.25 }),
    lampAmberL: new THREE.MeshStandardMaterial({ name: 'lampAmberL', color: '#3a2405', emissive: '#ff8c0a', emissiveIntensity: 0.0, roughness: 0.25 }),
    lampAmberR: new THREE.MeshStandardMaterial({ name: 'lampAmberR', color: '#3a2405', emissive: '#ff8c0a', emissiveIntensity: 0.0, roughness: 0.25 }),
    lampLens: new THREE.MeshStandardMaterial({
      name: 'lampLens', color: '#ffffff', metalness: 0, roughness: 0.04, transparent: true, opacity: 0.14, depthWrite: false, envMapIntensity: 1.4,
    }),
  };
  return m;
}
