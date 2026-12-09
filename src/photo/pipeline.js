import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { untone } from '../core/renderModes.js';

/**
 * Photo mode render pipeline (ui/photoMode.js). Built only while photo mode is open
 * and disposed when it closes, so the rest of the app (and the Pi) pays nothing.
 *
 *   scene ──► HDR target (MSAA, depth texture)
 *         ──► depth of field   (one gather pass, reads the scene's own depth: no extra scene render)
 *         ──► light glow        (UnrealBloomPass, at a fixed size so a 4K photo glows like the preview)
 *         ──► develop           (tone mapping + sRGB + exposure, then the look: contrast,
 *                                 saturation, warmth, split toning, fade, vignette, grain)
 *         ──► screen, or an 8-bit target that capture() reads back
 *
 * The same pipeline renders the live preview (canvas size) and the photo (any size),
 * so what you frame is what you get.
 */

const BOKEH = {
  uniforms: {
    tColor: { value: null },
    tDepth: { value: null },
    cameraNear: { value: 0.1 },
    cameraFar: { value: 100 },
    focus: { value: 5 }, // metres from the camera (view-space depth)
    blurScale: { value: 0.1 }, // blur in screen heights per dioptre of defocus
    maxBlur: { value: 0.02 }, // screen heights
    aspect: { value: 1 },
    samples: { value: 48 },
    resolution: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    #include <packing>
    uniform sampler2D tColor;
    uniform sampler2D tDepth;
    uniform float cameraNear, cameraFar, focus, blurScale, maxBlur, aspect;
    uniform vec2 resolution;
    uniform int samples;
    varying vec2 vUv;
    const float GOLDEN = 2.39996323;

    float depthAt(vec2 uv) {
      return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, cameraNear, cameraFar);
    }
    // circle of confusion radius in screen heights (thin lens: |1/focus - 1/z|)
    float coc(float z) { return min(maxBlur, blurScale * abs(1.0 / focus - 1.0 / max(z, 0.01))); }

    void main() {
      vec4 base = texture2D(tColor, vUv);
      float cz = depthAt(vUv);
      float cs = coc(cz);
      vec3 acc = base.rgb;
      float tot = 1.0;
      float n = float(samples);
      // spacing between neighbouring samples on the widest disc, in pixels: each sample
      // reads a mip that wide, so thin bright details smear instead of ghosting
      float spacing = maxBlur * resolution.y * 1.77 / sqrt(n);
      // a per-pixel spin of the spiral turns what banding is left into fine noise
      float spin = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
      // Gather over a golden-angle spiral out to the largest blur. A sample counts if its
      // own blur disc reaches this pixel; samples behind a sharp pixel can't bleed over it.
      for (int i = 0; i < 128; i++) {
        if (i >= samples) break;
        float fi = float(i) + 0.5;
        float r = sqrt(fi / n) * maxBlur;
        float a = fi * GOLDEN + spin;
        vec2 uv = vUv + vec2(cos(a) / aspect, sin(a)) * r;
        float z = depthAt(uv);
        float s = coc(z);
        if (z > cz) s = min(s, cs * 2.0);
        float m = smoothstep(r - maxBlur / n * 2.0, r, s);
        float lod = log2(max(1.0, min(spacing, s * resolution.y * 0.5)));
        vec3 c = textureLod(tColor, uv, lod).rgb;
        acc += mix(acc / tot, c, m);
        tot += 1.0;
      }
      gl_FragColor = vec4(acc / tot, base.a);
    }`,
};

const DEVELOP = {
  uniforms: {
    tDiffuse: { value: null },
    toneMappingExposure: { value: 1 },
    contrast: { value: 1 },
    saturation: { value: 1 },
    warmth: { value: 0 },
    fade: { value: 0 },
    mono: { value: 0 },
    vignette: { value: 0 },
    grain: { value: 0 },
    shadowTint: { value: new THREE.Vector3() },
    highlightTint: { value: new THREE.Vector3() },
    aspect: { value: 1 },
    grainScale: { value: 1 },
    seed: { value: 0 },
  },
  // raw: three adds no tone mapping / colour space prelude of its own (as OutputShader)
  vertexShader: /* glsl */ `
    precision highp float;
    uniform mat4 modelViewMatrix;
    uniform mat4 projectionMatrix;
    attribute vec3 position;
    attribute vec2 uv;
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform float contrast, saturation, warmth, fade, mono, vignette, grain, aspect, grainScale, seed;
    uniform vec3 shadowTint, highlightTint;
    varying vec2 vUv;
    #include <tonemapping_pars_fragment>
    #include <colorspace_pars_fragment>

    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + seed) * 43758.5453); }

    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      c.rgb = NeutralToneMapping(c.rgb); // applies toneMappingExposure
      c = sRGBTransferOETF(c);
      vec3 col = c.rgb;
      // white balance
      col *= vec3(1.0 + 0.12 * warmth, 1.0 + 0.02 * warmth, 1.0 - 0.14 * warmth);
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      // split toning (cinematic teal shadows / warm highlights and friends)
      col += shadowTint * (1.0 - smoothstep(0.0, 0.55, l)) + highlightTint * smoothstep(0.45, 1.0, l);
      col = (col - 0.5) * contrast + 0.5;
      l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, saturation * (1.0 - mono));
      col = mix(col, 0.07 + col * 0.86, fade); // lifted blacks, softer whites
      vec2 d = (vUv - 0.5) * vec2(aspect, 1.0);
      col *= 1.0 - vignette * smoothstep(0.25, 1.05, length(d) * 1.25);
      col += (hash(floor(gl_FragCoord.xy / grainScale)) - 0.5) * grain * 0.14;
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }`,
};

/** Look presets: values for the develop shader (see `LOOKS` in ui/photoMode.js for names). */
export function lookUniforms(look) {
  return {
    contrast: look.contrast ?? 1,
    saturation: look.saturation ?? 1,
    warmth: look.warmth ?? 0,
    fade: look.fade ?? 0,
    mono: look.mono ?? 0,
    vignette: look.vignette ?? 0,
    grain: look.grain ?? 0,
    shadowTint: look.shadowTint ?? [0, 0, 0],
    highlightTint: look.highlightTint ?? [0, 0, 0],
  };
}

export class PhotoPipeline {
  /**
   * @param {THREE.WebGLRenderer} renderer
   * @param {{ samples?: number, bloomSize?: THREE.Vector2 }} opts
   */
  constructor(renderer, { samples = 4, bloomSize = null } = {}) {
    this.renderer = renderer;
    this.samples = samples;
    this.bloomSize = bloomSize;
    this.w = 0;
    this.h = 0;
    this.scene = null; // HDR + depth
    this.blur = null; // HDR, after depth of field
    this.bokeh = new FullScreenQuad(new THREE.ShaderMaterial({ ...BOKEH, uniforms: THREE.UniformsUtils.clone(BOKEH.uniforms) }));
    this.develop = new FullScreenQuad(
      new THREE.RawShaderMaterial({
        ...DEVELOP,
        uniforms: THREE.UniformsUtils.clone(DEVELOP.uniforms),
        defines: { NEUTRAL_TONE_MAPPING: '', SRGB_TRANSFER: '' },
      }),
    );
    this.bloom = null;
  }

  setSize(w, h) {
    w = Math.max(1, Math.round(w));
    h = Math.max(1, Math.round(h));
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this.scene?.dispose();
    this.blur?.dispose();
    // mipmapped: depth of field reads wider blurs from smaller mips
    this.scene = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      samples: this.samples,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
    });
    this.scene.depthTexture = new THREE.DepthTexture(w, h);
    this.blur = null; // made on first use (depth of field off: never)
    if (this.bloom && !this.bloomSize) this.bloom.setSize(w, h);
  }

  /**
   * @param scene, camera  what to draw
   * @param o   { dof, focus, blurScale, maxBlur, dofSamples, glow, look, exposure, target }
   *            target = null draws to the canvas
   */
  render(scene, camera, o) {
    const r = this.renderer;
    const prevTarget = r.getRenderTarget();
    const prevAutoClear = r.autoClear;

    // the direct path does not tone map the clear colour; this one does (see renderModes)
    const bg = scene.background;
    if (bg?.isColor) scene.background = untone(bgTmp.copy(bg), r.toneMapping);

    r.setRenderTarget(this.scene);
    r.clear();
    r.render(scene, camera);
    scene.background = bg;

    let hdr = this.scene;
    if (o.dof) {
      if (!this.blur) this.blur = new THREE.WebGLRenderTarget(this.w, this.h, { type: THREE.HalfFloatType });
      const u = this.bokeh.material.uniforms;
      u.tColor.value = this.scene.texture;
      u.tDepth.value = this.scene.depthTexture;
      u.cameraNear.value = camera.near;
      u.cameraFar.value = camera.far;
      u.focus.value = Math.max(0.05, o.focus);
      u.blurScale.value = o.blurScale;
      u.maxBlur.value = o.maxBlur;
      u.aspect.value = this.w / this.h;
      u.resolution.value.set(this.w, this.h);
      u.samples.value = o.dofSamples ?? 48;
      r.setRenderTarget(this.blur);
      this.bokeh.render(r);
      hdr = this.blur;
    }

    if (o.glow) {
      if (!this.bloom) {
        const size = this.bloomSize ?? new THREE.Vector2(this.w, this.h);
        this.bloom = new UnrealBloomPass(size.clone(), 0.45, 0.3, 1.0);
      }
      this.bloom.renderToScreen = false;
      this.bloom.render(r, null, hdr, 0, false); // adds the glow into `hdr` in place
    }

    const u = this.develop.material.uniforms;
    const look = lookUniforms(o.look ?? {});
    for (const k of ['contrast', 'saturation', 'warmth', 'fade', 'mono', 'vignette', 'grain']) u[k].value = look[k];
    u.shadowTint.value.fromArray(look.shadowTint);
    u.highlightTint.value.fromArray(look.highlightTint);
    u.tDiffuse.value = hdr.texture;
    u.toneMappingExposure.value = o.exposure ?? r.toneMappingExposure;
    u.aspect.value = this.w / this.h;
    u.grainScale.value = Math.max(1, this.h / 1080); // same grain size at any resolution
    u.seed.value = o.seed ?? 0;
    r.setRenderTarget(o.target ?? null);
    this.develop.render(r);

    r.setRenderTarget(prevTarget);
    r.autoClear = prevAutoClear;
  }

  dispose() {
    this.scene?.depthTexture?.dispose();
    this.scene?.dispose();
    this.blur?.dispose();
    this.bloom?.dispose();
    this.bokeh.material.dispose();
    this.bokeh.dispose();
    this.develop.material.dispose();
    this.develop.dispose();
    this.scene = this.blur = this.bloom = null;
  }
}

const bgTmp = new THREE.Color();
