import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/**
 * Afterlight Cinematic HDR Post-Processing Pipeline:
 * - Half-Float HDR MSAA RenderTarget
 * - Subtle Golden-Hour Physical Bloom (window highlights & chrome speculars)
 * - Custom Bodycam / Cinema Lens Shader: ACES Filmic Tone Mapping, subtle barrel optics,
 *   edge chromatic aberration, organic 35mm grain, lens vignette, and warm shadow lift.
 */
const AfterlightLensShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uExposure: { value: 1.08 },
    uBodycam: { value: 0.35 },      // 0 = pure clean optics, 1 = full Afterlight bodycam lens
    uVignette: { value: 0.38 },
    uGrain: { value: 0.022 },
    uChromatic: { value: 0.0014 },
    uFlash: { value: 0.0 },         // Polaroid camera shutter flash!
    uResolution: { value: new THREE.Vector2(1920, 1080) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uExposure;
    uniform float uBodycam;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uChromatic;
    uniform float uFlash;
    uniform vec2 uResolution;
    varying vec2 vUv;

    // Narkowicz ACES Filmic Tone Mapping curve
    vec3 acesFilm(vec3 x) {
      const float a = 2.51;
      const float b = 0.03;
      const float c = 2.43;
      const float d = 0.59;
      const float e = 0.14;
      return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
    }

    float randGrain(vec2 uv, float t) {
      return fract(sin(dot(uv + fract(t * 0.37), vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 centered = vUv * 2.0 - 1.0;
      float r2 = dot(centered, centered);

      // Subtle optical barrel lens distortion (zoom-compensated so edges never show black borders!)
      float k = 0.028 * uBodycam;
      vec2 warped = centered * (1.0 - k + k * r2);
      vec2 uv = clamp(warped * 0.5 + 0.5, 0.001, 0.999);

      // Micro radial chromatic aberration near frame corners
      vec2 caOffset = centered * (uChromatic * (0.35 + 1.2 * uBodycam)) * r2;
      float r = texture2D(tDiffuse, uv + caOffset).r;
      float g = texture2D(tDiffuse, uv).g;
      float b = texture2D(tDiffuse, uv - caOffset).b;
      vec3 hdr = vec3(r, g, b);

      // Exposure + ACES Filmic HDR Tone Mapping
      hdr *= uExposure;
      vec3 col = acesFilm(hdr);

      // Subtle warm golden-hour split-tone (creamy highlights, subtle cool-emerald shadows)
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(col, col * vec3(0.95, 1.01, 1.03), (1.0 - smoothstep(0.0, 0.36, lum)) * 0.28);
      col = mix(col, col * vec3(1.03, 1.005, 0.96), smoothstep(0.55, 1.0, lum) * 0.20);

      // Optical lens vignette
      float vig = 1.0 - r2 * (uVignette * (0.55 + 0.55 * uBodycam));
      col *= clamp(vig, 0.28, 1.0);

      // Organic subtle film grain
      float grain = (randGrain(vUv * uResolution * 0.35, uTime) - 0.5) * uGrain * (0.55 + 0.85 * uBodycam);
      col += grain;

      // Polaroid shutter flash overlay
      col = mix(col, vec3(1.0, 0.98, 0.93), clamp(uFlash, 0.0, 1.0));

      // Gamma encode to sRGB
      col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export class AfterlightComposer {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;

    const size = new THREE.Vector2();
    renderer.getDrawingBufferSize(size);
    const gl = renderer.getContext();
    const rendererStr = String(gl.getParameter(gl.RENDERER) || '');
    const isSoftware = /swiftshader|llvmpipe|software/i.test(rendererStr);

    const rt = new THREE.WebGLRenderTarget(Math.max(1, size.x), Math.max(1, size.y), {
      type: THREE.HalfFloatType,
      samples: isSoftware ? 0 : 4,
    });

    this.composer = new EffectComposer(renderer, rt);
    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, size.x), Math.max(1, size.y)),
      0.16,  // restrained filmic bloom strength
      0.48,  // soft warm bloom radius
      1.35   // crisp threshold so only sun shafts & incandescent bulbs bloom
    );
    this.composer.addPass(this.bloomPass);

    this.lensPass = new ShaderPass(AfterlightLensShader);
    this.lensPass.uniforms.uResolution.value.set(size.x, size.y);
    this.composer.addPass(this.lensPass);

    this.enabled = true;
  }

  setSize(width, height, pixelRatio) {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.bloomPass.resolution.set(width * pixelRatio, height * pixelRatio);
    this.lensPass.uniforms.uResolution.value.set(width * pixelRatio, height * pixelRatio);
  }

  update(time, { exposure, bodycam, bloom, flash }) {
    this.lensPass.uniforms.uTime.value = time;
    if (exposure !== undefined) this.lensPass.uniforms.uExposure.value = exposure;
    if (bodycam !== undefined) this.lensPass.uniforms.uBodycam.value = bodycam;
    if (bloom !== undefined) this.bloomPass.enabled = bloom;
    if (flash !== undefined) this.lensPass.uniforms.uFlash.value = flash;
  }

  render() {
    if (this.enabled) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }
}
