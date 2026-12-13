import * as THREE from 'three';

/**
 * Lamp spill: what the car's headlights and tail lights light up in the room.
 *
 * Four analytic "spots" (head L/R, tail L/R) are plain uniforms. Anything that wants their
 * light adds `spotLight(worldPos, normal, 1.0)` to its output: the garage walls, floor and
 * furniture (patched here with onBeforeCompile), the falling rain (core/rain.js) and the
 * beam shells (core/lampFx.js). No real light sources and no shadow maps: on a Pi a real
 * SpotLight would add per-pixel work to every material of the car, this adds ~4 cheap
 * evaluations to the room's few materials, and only while a lamp is on (uSpillOn is a
 * uniform branch).
 *
 * The beam shape is a headlight pattern, not a cone: wide and flat, a sharp cut-off just
 * above the horizon and a soft fall-off towards the ground, in the lamp's own frame
 * (f forward, r right, u up). Everything is in tangents against the forward distance:
 *   lat = |d·r| / d·f        horizontal: full inside hIn, gone at hOut
 *   ver =  d·u  / d·f        vertical: rises from vLow to a peak at vMid, ends at vHigh
 * `uSpotCol.a` is the distance attenuation 1 / (1 + dist² · a).
 */
export const SPOTS = 4;

export const SPOT_GLSL = /* glsl */ `
uniform float uSpillOn;
uniform vec4 uSpotPos[SPOTS];
uniform vec4 uSpotDir[SPOTS];
uniform vec4 uSpotCol[SPOTS];
uniform vec4 uSpotA[SPOTS];
uniform vec4 uSpotB[SPOTS];
uniform vec3 uCarUp;

// intensity of lamp i at world point p (no surface term)
float spotProfile(int i, vec3 p) {
  vec3 d = p - uSpotPos[i].xyz;
  vec3 f = uSpotDir[i].xyz;
  float lx = dot(d, f);
  if (lx < 0.05) return 0.0;
  vec3 r = normalize(cross(f, uCarUp));
  vec3 u = cross(r, f);
  vec4 A = uSpotA[i];
  float lat = abs(dot(d, r)) / lx;
  float ver = dot(d, u) / lx;
  float h = 1.0 - smoothstep(A.x, A.y, lat);
  float v = smoothstep(A.z, A.w, ver) * (1.0 - smoothstep(A.w, uSpotB[i].x, ver));
  return h * v / (1.0 + dot(d, d) * uSpotCol[i].a);
}

// light arriving at p (colour × intensity); n is the surface normal when useN is 1
vec3 spotLight(vec3 p, vec3 n, float useN) {
  vec3 acc = vec3(0.0);
  for (int i = 0; i < SPOTS; i++) {
    vec3 c = uSpotCol[i].rgb;
    if (c.r + c.g + c.b <= 0.0) continue;
    float s = spotProfile(i, p);
    if (s <= 0.0) continue;
    float facing = mix(1.0, clamp(dot(n, normalize(uSpotPos[i].xyz - p)), 0.0, 1.0), useN);
    acc += c * (s * facing);
  }
  return acc;
}
`;

export function createSpill() {
  const arr = () => Array.from({ length: SPOTS }, () => new THREE.Vector4());
  const uniforms = {
    uSpillOn: { value: 0 },
    uSpotPos: { value: arr() },
    uSpotDir: { value: arr() },
    uSpotCol: { value: arr() },
    uSpotA: { value: arr() },
    uSpotB: { value: arr() },
    uCarUp: { value: new THREE.Vector3(0, 1, 0) },
  };
  const header = `#define SPOTS ${SPOTS}\n${SPOT_GLSL}`;
  // the room's surfaces are dark and the beam grazes them: this lifts the pools to what a headlight does to a garage floor
  const gain = '6.0';

  /** Make a garage material (Basic, Lambert or Standard) pick up the lamps' light. */
  function patch(material) {
    const previous = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      previous?.call(material, shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSpillP;\nvarying vec3 vSpillN;')
        .replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nvSpillP = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvSpillN = normalize(mat3(modelMatrix) * normal);',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vSpillP;\nvarying vec3 vSpillN;\n${header}`)
        .replace(
          '#include <opaque_fragment>',
          // x6: the room's surfaces are dark and the beam grazes them, this lifts the pools to what a headlight does to a garage floor
          'if (uSpillOn > 0.0) outgoingLight += spotLight(vSpillP, normalize(vSpillN), 1.0) * diffuseColor.rgb * uSpillOn * 6.0;\n#include <opaque_fragment>',
        );
    };
    const key = material.customProgramCacheKey?.bind(material);
    material.customProgramCacheKey = () => `${key ? key() : ''}|spill${SPOTS}`;
    material.needsUpdate = true;
    return material;
  }

  return { uniforms, patch, glsl: header };
}
