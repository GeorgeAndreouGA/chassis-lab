import * as THREE from 'three';

/** Detects the GPU so we can pick a sensible default quality tier. */
export function detectGpu(renderer) {
  const gl = renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  const s = String(name);
  return {
    name: s,
    isPi: /V3D|VideoCore|broadcom/i.test(s),
    isSoftware: /llvmpipe|SwiftShader|softpipe/i.test(s),
    isMobile: /Mali|Adreno|PowerVR|Apple GPU|Immortalis|Xclipse|Maleoon|Tegra|Vivante/i.test(s),
    maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
  };
}

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    // MSAA is cheap on tile-based GPUs like the Pi's VideoCore VII,
    // much cheaper than a post-process AA pass.
    antialias: true,
    powerPreference: 'high-performance',
    stencil: false,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Neutral tone mapping keeps configurator paint colours true to the swatch.
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = false;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  return renderer;
}
