import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/**
 * Defensive HDR Sanitizer Pass run BEFORE UnrealBloomPass.
 * Eliminates any possible NaN / Infinity / negative radiance from entering the
 * 5-level Gaussian bloom pyramid (prevents stepped black/grey bloom blocks on Apple Silicon Metal GPUs!).
 */
const SanitizeHDRShader = {
  uniforms: {
    tDiffuse: { value: null },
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
    varying vec2 vUv;

    bool badFloat(float x) {
      return !(x >= 0.0 && x <= 65000.0);
    }

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 c = tex.rgb;
      if (badFloat(c.r)) c.r = 0.0;
      if (badFloat(c.g)) c.g = 0.0;
      if (badFloat(c.b)) c.b = 0.0;
      c = clamp(c, vec3(0.0), vec3(12.0));
      gl_FragColor = vec4(c, 1.0);
    }
  `,
};

/**
 * Afterlight Cinematic HDR Post-Processing Pipeline:
 * - Half-Float HDR RenderTarget (no flaky WebGL2 MSAA-HalfFloat resolve bugs on Metal!)
 * - SanitizeHDRPass firewall before Bloom
 * - Subtle Golden-Hour Physical Bloom
 * - Custom Bodycam / Cinema Lens Shader: ACES Filmic Tone Mapping, zoom-compensated
 *   barrel optics, micro chromatic aberration, 35mm film grain, and warm shadow balance.
 */
const AfterlightLensShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uExposure: { value: 1.02 },
    uBodycam: { value: 0.30 },
    uVignette: { value: 0.34 },
    uGrain: { value: 0.018 },
    uChromatic: { value: 0.0012 },
    uFlash: { value: 0.0 },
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

    vec3 safeSample(vec2 uv) {
      vec3 c = texture2D(tDiffuse, clamp(uv, vec2(0.001), vec2(0.999))).rgb;
      if (!(c.r >= 0.0 && c.r <= 65000.0)) c.r = 0.0;
      if (!(c.g >= 0.0 && c.g <= 65000.0)) c.g = 0.0;
      if (!(c.b >= 0.0 && c.b <= 65000.0)) c.b = 0.0;
      return max(c, vec3(0.0));
    }

    void main() {
      vec2 centered = vUv * 2.0 - 1.0;
      float r2 = dot(centered, centered);

      // Zoom-compensated subtle barrel optics (zero black corner margins!)
      float k = 0.022 * uBodycam;
      vec2 warped = centered * (1.0 - k + k * r2);
      vec2 uv = clamp(warped * 0.5 + 0.5, 0.001, 0.999);

      // Micro radial chromatic aberration near frame corners
      vec2 caOffset = centered * (uChromatic * (0.3 + 1.1 * uBodycam)) * r2;
      float r = safeSample(uv + caOffset).r;
      float g = safeSample(uv).g;
      float b = safeSample(uv - caOffset).b;
      vec3 hdr = vec3(r, g, b);

      // Exposure + ACES Filmic HDR Tone Mapping
      hdr *= uExposure;
      vec3 col = acesFilm(hdr);

      // Subtle Afterlight Parisian cinema color balance (cool emerald shadows, creamy warm highlights)
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(col, col * vec3(0.94, 1.01, 1.04), (1.0 - smoothstep(0.0, 0.36, lum)) * 0.28);
      col = mix(col, col * vec3(1.02, 1.00, 0.97), smoothstep(0.58, 1.0, lum) * 0.16);

      // Soft optical lens vignette
      float vig = 1.0 - r2 * (uVignette * (0.52 + 0.48 * uBodycam));
      col *= clamp(vig, 0.32, 1.0);

      // Organic fine 35mm film grain
      float grain = (randGrain(vUv * uResolution * 0.35, uTime) - 0.5) * uGrain * (0.5 + 0.8 * uBodycam);
      col += grain;

      // Polaroid shutter flash overlay
      col = mix(col, vec3(1.0, 0.98, 0.93), clamp(uFlash, 0.0, 1.0));

      // Gamma encode to sRGB safely
      col = pow(max(col, vec3(0.00001)), vec3(1.0 / 2.2));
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

    // Use clean HalfFloatType without FBO multisample (eliminates Apple Silicon Metal HalfFloat MSAA glitches!)
    const rt = new THREE.WebGLRenderTarget(Math.max(1, size.x), Math.max(1, size.y), {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      samples: 0,
    });

    this.composer = new EffectComposer(renderer, rt);
    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    this.sanitizePass = new ShaderPass(SanitizeHDRShader);
    this.composer.addPass(this.sanitizePass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, size.x), Math.max(1, size.y)),
      0.15,
      0.45,
      1.32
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
