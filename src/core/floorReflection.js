import * as THREE from 'three';

/**
 * Cheap reflections for the polished garage floor (plane y = 0).
 *
 * 1. Box-projected environment (all tiers, ~free): the environment map is captured
 *    from inside the garage, so instead of treating it as infinitely far away we
 *    intersect each reflected ray with the room box first ("parallax-corrected
 *    cubemap"). The LED strips and walls then land in the right place on the floor
 *    and slide correctly as the camera moves, for one extra ray/box test per pixel.
 *
 * 2. Planar mirror of the car (opt-in per tier): the scene minus the garage is
 *    rendered from the mirrored camera into a reduced-resolution target with alpha.
 *    The floor shader blends it over the box-projected reflection, slightly blurred
 *    by the surface roughness, and the PBR Fresnel term weights it like any other
 *    reflection. It costs one extra pass over the car, so the Pi's medium tier
 *    leaves it off unless the user switches it on.
 */
export function createFloorReflection(renderer, { boxMin, boxMax, probe }) {
  const uniforms = {
    uBoxMin: { value: boxMin.clone() },
    uBoxMax: { value: boxMax.clone() },
    uProbePos: { value: probe.clone() },
    uReflectBoost: { value: 1.0 },
    uMirrorOn: { value: 0 },
    uMirrorMap: { value: null },
    uMirrorMatrix: { value: new THREE.Matrix4() },
    uMirrorTexel: { value: new THREE.Vector2(1 / 512, 1 / 512) },
  };

  const pars = THREE.ShaderChunk.envmap_physical_pars_fragment.replace(
    'reflectVec = inverseTransformDirection( reflectVec, viewMatrix );',
    'reflectVec = inverseTransformDirection( reflectVec, viewMatrix );\n\t\t\treflectVec = floorBoxProject( reflectVec );',
  );
  if (pars === THREE.ShaderChunk.envmap_physical_pars_fragment) {
    console.warn('floorReflection: envmap chunk changed, box projection disabled');
  }

  /** Patch a MeshStandardMaterial lying on the floor plane. */
  function patch(material) {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vFloorWorld;')
        .replace('#include <fog_vertex>', '#include <fog_vertex>\n\tvFloorWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
        .replace('#include <envmap_physical_pars_fragment>', pars)
        .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\n${FRAG_MIRROR}`);
    };
    material.customProgramCacheKey = () => 'garage-floor';
  }

  // ------------------------------------------------------------ planar mirror
  const mirrorCam = new THREE.PerspectiveCamera();
  const normal = new THREE.Vector3(0, 1, 0);
  const plane = new THREE.Plane(normal, 0);
  const clipPlane = new THREE.Vector4();
  const q = new THREE.Vector4();
  const camPos = new THREE.Vector3();
  const view = new THREE.Vector3();
  const lookAt = new THREE.Vector3();
  const target = new THREE.Vector3();
  const rotation = new THREE.Matrix4();
  const size = new THREE.Vector2();
  const clear = new THREE.Color();
  let rt = null;
  let scale = 0;

  function setScale(s) {
    scale = s;
    if (!s && rt) {
      rt.dispose();
      rt = null;
    }
    uniforms.uMirrorOn.value = 0;
  }

  /**
   * Render the mirror image. `hide` are objects that must not appear in it (the
   * garage itself, floor decals, the contact shadow).
   */
  function render(scene, camera, hide) {
    if (!scale) {
      uniforms.uMirrorOn.value = 0;
      return;
    }
    renderer.getDrawingBufferSize(size);
    const w = Math.max(64, Math.round(size.x * scale));
    const h = Math.max(64, Math.round(size.y * scale));
    if (!rt || rt.width !== w || rt.height !== h) {
      rt?.dispose();
      rt = new THREE.WebGLRenderTarget(w, h, {
        type: renderer.capabilities.isWebGL2 ? THREE.HalfFloatType : THREE.UnsignedByteType,
        samples: 0,
      });
      uniforms.uMirrorMap.value = rt.texture;
      uniforms.uMirrorTexel.value.set(1 / w, 1 / h);
    }

    // Mirrored virtual camera (same maths as three's Reflector, plane y = 0).
    camera.updateMatrixWorld();
    camPos.setFromMatrixPosition(camera.matrixWorld);
    if (camPos.y <= 0.001) {
      uniforms.uMirrorOn.value = 0;
      return;
    }
    rotation.extractRotation(camera.matrixWorld);
    lookAt.set(0, 0, -1).applyMatrix4(rotation).add(camPos);
    view.copy(camPos);
    view.y = -view.y;
    target.copy(lookAt);
    target.y = -target.y;
    mirrorCam.position.copy(view);
    mirrorCam.up.set(0, 1, 0).applyMatrix4(rotation).reflect(normal);
    mirrorCam.lookAt(target);
    mirrorCam.far = camera.far;
    mirrorCam.updateMatrixWorld();
    mirrorCam.projectionMatrix.copy(camera.projectionMatrix);

    uniforms.uMirrorMatrix.value
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(mirrorCam.projectionMatrix)
      .multiply(mirrorCam.matrixWorldInverse);

    // Oblique near plane = the floor, so nothing below it ends up in the mirror.
    plane.applyMatrix4(mirrorCam.matrixWorldInverse);
    clipPlane.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    plane.set(normal, 0);
    const p = mirrorCam.projectionMatrix.elements;
    q.x = (Math.sign(clipPlane.x) + p[8]) / p[0];
    q.y = (Math.sign(clipPlane.y) + p[9]) / p[5];
    q.z = -1.0;
    q.w = (1.0 + p[10]) / p[14];
    clipPlane.multiplyScalar(2.0 / clipPlane.dot(q));
    p[2] = clipPlane.x;
    p[6] = clipPlane.y;
    p[10] = clipPlane.z + 1.0 - 0.003;
    p[14] = clipPlane.w;
    mirrorCam.projectionMatrixInverse.copy(mirrorCam.projectionMatrix).invert();

    // Render with a transparent background so only the car lands in the target.
    const vis = hide.map((o) => o.visible);
    for (const o of hide) o.visible = false;
    const bg = scene.background;
    const fog = scene.fog;
    const autoShadow = renderer.shadowMap.autoUpdate;
    const oldTarget = renderer.getRenderTarget();
    const oldAlpha = renderer.getClearAlpha();
    renderer.getClearColor(clear);
    scene.background = null;
    scene.fog = null;
    renderer.shadowMap.autoUpdate = false; // the key light's shadow does not depend on the view
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, mirrorCam);
    renderer.setRenderTarget(oldTarget);
    renderer.setClearColor(clear, oldAlpha);
    renderer.shadowMap.autoUpdate = autoShadow;
    scene.background = bg;
    scene.fog = fog;
    hide.forEach((o, i) => (o.visible = vis[i]));
    uniforms.uMirrorOn.value = 1;
  }

  return {
    uniforms,
    patch,
    setScale,
    render,
    get scale() {
      return scale;
    },
    dispose() {
      rt?.dispose();
    },
  };
}

const FRAG_PARS = /* glsl */ `
varying vec3 vFloorWorld;
uniform vec3 uBoxMin;
uniform vec3 uBoxMax;
uniform vec3 uProbePos;
uniform float uReflectBoost;
uniform float uMirrorOn;
uniform sampler2D uMirrorMap;
uniform mat4 uMirrorMatrix;
uniform vec2 uMirrorTexel;

// Parallax-corrected cubemap lookup: hit the room box, look up from the probe.
vec3 floorBoxProject( vec3 dir ) {
  vec3 rmax = ( uBoxMax - vFloorWorld ) / dir;
  vec3 rmin = ( uBoxMin - vFloorWorld ) / dir;
  vec3 r = max( rmax, rmin );
  float t = min( min( r.x, r.y ), r.z );
  return normalize( vFloorWorld + dir * t - uProbePos );
}
`;

const FRAG_MIRROR = /* glsl */ `
  radiance *= uReflectBoost;
  if ( uMirrorOn > 0.5 ) {
    vec4 mc = uMirrorMatrix * vec4( vFloorWorld, 1.0 );
    vec2 muv = mc.xy / mc.w;
    // polished, not a mirror: widen the kernel with roughness
    vec2 o = uMirrorTexel * ( 0.75 + 10.0 * material.roughness );
    vec4 m = texture2D( uMirrorMap, muv ) * 0.36;
    m += texture2D( uMirrorMap, muv + vec2( o.x, o.y ) ) * 0.16;
    m += texture2D( uMirrorMap, muv + vec2( -o.x, o.y ) ) * 0.16;
    m += texture2D( uMirrorMap, muv + vec2( o.x, -o.y ) ) * 0.16;
    m += texture2D( uMirrorMap, muv + vec2( -o.x, -o.y ) ) * 0.16;
    // the target is premultiplied (cleared to transparent black)
    radiance = radiance * ( 1.0 - m.a ) + m.rgb * uReflectBoost;
  }
`;
