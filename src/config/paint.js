import * as THREE from 'three';

/**
 * Automotive paint on the SHARED `materials.paint` (MeshPhysicalMaterial).
 *
 * A real paint job is a stack: e-coat → primer → base coat (pigment, plus aluminium
 * or mica flakes for metallic / pearl) → clear coat. We model it as:
 *  - base layer: colour + metalness/roughness of the base coat,
 *  - metallic flakes: a procedural per-fragment normal jitter on the BASE layer only,
 *    so the clear coat above stays mirror smooth (that is exactly why metallic paint
 *    sparkles under a glassy surface),
 *  - clear coat: three's clearcoat lobe (its roughness gives gloss vs matte clear),
 *  - pearl: thin-film iridescence (mica pigments shift hue with viewing angle).
 *
 * Flakes need no texture and no UVs: cells are hashed from the object-space
 * position (scaled to metres), and they fade out once a flake is smaller than a
 * pixel, which avoids shimmering and costs a handful of ALU ops on the Pi.
 */

/** Named colour presets, shown in the configurator. */
export const PAINT_COLORS = [
  ['Signal Red', '#b3121f'],
  ['Garnet', '#5e0b15'],
  ['Sunset Orange', '#e0561b'],
  ['Solar Yellow', '#e8b41c'],
  ['Racing Green', '#123d2b'],
  ['Lagoon Blue', '#1f6f9f'],
  ['Midnight Blue', '#0f2a5c'],
  ['Ultraviolet', '#4b2a7a'],
  ['Copper', '#8a4b2a'],
  ['Arctic White', '#e9ebee'],
  ['Liquid Silver', '#a9adb3'],
  ['Graphite', '#3b3e43'],
  ['Obsidian', '#0b0c0e'],
];

/**
 * Finishes. `flake` is the flake tilt strength, `flakeScale` flakes per metre.
 * Values are tuned by eye against the studio environment.
 */
export const PAINT_FINISHES = {
  gloss: {
    label: 'Gloss',
    metalness: 0.0, roughness: 0.22, clearcoatRoughness: 0.02, flake: 0, iridescence: 0,
    info: 'Solid pigment under a polished clear coat. Reflections stay sharp because the clear coat is smooth.',
  },
  metallic: {
    label: 'Metallic',
    metalness: 0.6, roughness: 0.34, clearcoatRoughness: 0.03, flake: 0.32, flakeScale: 1500, iridescence: 0,
    info: 'Aluminium flakes in the base coat catch the light at different angles, so the colour sparkles and changes brightness around curves.',
  },
  pearl: {
    label: 'Pearl',
    metalness: 0.3, roughness: 0.3, clearcoatRoughness: 0.03, flake: 0.18, flakeScale: 3400, iridescence: 0.6,
    info: 'Mica pigments act as thin films. Light interferes inside them, so the hue shifts as you walk around the car.',
  },
  matte: {
    label: 'Matte',
    metalness: 0.35, roughness: 0.6, clearcoatRoughness: 0.62, flake: 0.08, flakeScale: 2600, iridescence: 0,
    info: 'A matte clear coat has a micro-rough surface that scatters reflections. It cannot be machine-polished without becoming glossy.',
  },
};

export function createPaint(materials, quality) {
  const paint = materials.paint;
  const uniforms = {
    uFlakeStrength: { value: 0 },
    uFlakeScale: { value: 2600 },
  };
  let finish = PAINT_FINISHES.metallic;

  paint.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFlakePos;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        // object-space position in metres (undo the mesh scale so flake size is constant)
        vFlakePos = position * vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vFlakePos;
        uniform float uFlakeStrength;
        uniform float uFlakeScale;
        vec3 flakeHash(vec3 p) {
          p = fract(p * vec3(0.1031, 0.1030, 0.0973));
          p += dot(p, p.yxz + 33.33);
          return fract((p.xxy + p.yxx) * p.zyx);
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        if (uFlakeStrength > 0.0) {
          vec3 fp = vFlakePos * uFlakeScale;
          vec3 h = flakeHash(floor(fp));
          // fade flakes out when they get smaller than ~1 pixel (no aliasing / shimmer)
          float px = length(fwidth(fp));
          float fade = 1.0 - smoothstep(0.4, 1.2, px);
          vec3 tilt = (viewMatrix * vec4(h * 2.0 - 1.0, 0.0)).xyz;
          normal = normalize(normal + tilt * uFlakeStrength * fade);
          // far away, flakes blur into a slightly rougher base coat
          roughnessFactor = min(1.0, roughnessFactor + uFlakeStrength * 0.35 * (1.0 - fade));
        }`,
      );
  };
  paint.customProgramCacheKey = () => 'chassis-paint-v1';

  function apply() {
    const f = finish;
    const detail = quality?.settings?.detail ?? 1;
    paint.metalness = f.metalness;
    paint.roughness = f.roughness;
    paint.clearcoatRoughness = f.clearcoatRoughness;
    uniforms.uFlakeStrength.value = detail < 0.8 ? 0 : f.flake; // low tier: no flakes
    uniforms.uFlakeScale.value = f.flakeScale ?? 2600;
    const irid = f.iridescence;
    if ((paint.iridescence > 0) !== (irid > 0)) paint.needsUpdate = true; // define changes
    paint.iridescence = irid;
    paint.iridescenceIOR = 1.45;
    paint.iridescenceThicknessRange = [260, 620];
  }

  return {
    setFinish(name) {
      finish = PAINT_FINISHES[name] ?? PAINT_FINISHES.metallic;
      apply();
    },
    setColor(hex) {
      paint.color.set(hex);
    },
    refresh: apply,
  };
}
