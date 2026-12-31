import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh';
import { SKIN_TONES } from './HairPalettes.js';

// Enable BVH accelerated raycasting globally on THREE.Mesh
THREE.Mesh.prototype.raycast = acceleratedRaycast;

/**
 * Photorealistic Laser-Scanned Human Head (LeePerrySmith.glb, CC-BY 3.0 by Lee Perry-Smith)
 * upgraded with:
 * - Custom Golden-Hour Subsurface Scattering (SSS) wrap lighting
 * - Live C++ Path-Traced 3D Ambient-Cube GI (toggles cleanly with G key!)
 * - Dynamic UV-painted Shaving Lather Foam (R), Fresh-Shave Stubble Shadow (G),
 *   Dry-Razor Skin Irritation (B), and Toggleable Barber Chalk Guide Overlay (A)!
 * - Expressive blinking glossy eyes & organic breathing / reaction micro-motion.
 */
export class ClientHead {
  constructor(parentGroup, sharedUniforms) {
    this.parent = parentGroup;
    this.sharedUniforms = sharedUniforms;

    // Root positioned cleanly above barber chair collar at Y = 1.38
    this.root = new THREE.Group();
    this.root.position.set(0, 1.355, 0.02);
    this.parent.add(this.root);

    this.animGroup = new THREE.Group();
    this.root.add(this.animGroup);

    this.headMesh = null;
    this.headGeometry = null;
    this.skinMaterial = null;
    this.skinScale = 0.054;

    // Live 512x512 RGBA Dynamic Scalp & Beard Map:
    // R = Shaving foam lather (0..1)
    // G = Shaved stubble / buzz shadow density (0..1)
    // B = Razor irritation redness (0..1)
    // A = Barber chalk target guide overlay (0..1)
    this.overlayCanvas = document.createElement('canvas');
    this.overlayCanvas.width = 512;
    this.overlayCanvas.height = 512;
    this.overlayCtx = this.overlayCanvas.getContext('2d');
    this.overlayTex = new THREE.CanvasTexture(this.overlayCanvas);
    this.overlayTex.flipY = false; // GLTF standard UV convention!
    this.overlayTex.colorSpace = THREE.NoColorSpace;
    this.overlayDirty = false;

    // Separate typed buffers for exact fast paint/decay without premultiplied-alpha Canvas glitches!
    this.mapW = 256;
    this.mapH = 256;
    this.overlayData = new Uint8Array(this.mapW * this.mapH * 4);
    this.overlayDataTex = new THREE.DataTexture(
      this.overlayData,
      this.mapW,
      this.mapH,
      THREE.RGBAFormat,
      THREE.UnsignedByteType
    );
    this.overlayDataTex.minFilter = THREE.LinearFilter;
    this.overlayDataTex.magFilter = THREE.LinearFilter;
    this.overlayDataTex.flipY = false;
    this.overlayDataTex.needsUpdate = true;

    this.skinUniforms = {
      uOverlayMap: { value: this.overlayDataTex },
      uSkinTint: { value: new THREE.Vector3(1.0, 0.96, 0.92) },
      uSssColor: { value: new THREE.Vector3(0.92, 0.30, 0.16) },
      uGuideVisible: sharedUniforms.uGuideVisible,
      uProbeCube: sharedUniforms.uProbeCube,
      uSunDir: sharedUniforms.uSunDir,
      uSunColor: sharedUniforms.uSunColor,
      uGiBounce: sharedUniforms.uGiBounce,
      uDynLampPos: sharedUniforms.uDynLampPos,
      uDynLampColor: sharedUniforms.uDynLampColor,
    };

    // Organic living reactions
    this.flinchAmt = 0;
    this.nodTimer = 0;
    this.admireTimer = 0;
    this.blinkTimer = 2.4;
    this.eyeLids = [];
    this.eyeballs = [];
  }

  async init() {
    const texLoader = new THREE.TextureLoader();
    const loadTex = (url, srgb) =>
      new Promise((resolve) => {
        texLoader.load(url, (t) => {
          t.flipY = false; // CRITICAL for GLTF UVs!
          t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          resolve(t);
        });
      });

    const [colMap, normMap, specMap, gltf] = await Promise.all([
      loadTex('./models/head/Map-COL.jpg', true),
      loadTex('./models/head/Infinite-Level_02_Tangent_SmoothUV.jpg', false),
      loadTex('./models/head/Map-SPEC.jpg', false),
      new Promise((resolve, reject) => {
        new GLTFLoader().load('./models/head/LeePerrySmith.glb', resolve, undefined, reject);
      }),
    ]);

    let sourceMesh = null;
    gltf.scene.traverse((child) => {
      if (child.isMesh && !sourceMesh) sourceMesh = child;
    });

    this.headGeometry = sourceMesh.geometry.clone();
    this.headGeometry.computeVertexNormals();
    this.headGeometry.boundsTree = new MeshBVH(this.headGeometry);

    // Build custom MeshPhysicalMaterial patched with realistic matte skin SSS + 3D GI Probes + Foam & Stubble!
    // Note: Map-SPEC.jpg is a specular intensity map (NOT roughness!), so we derive smooth natural human skin
    // roughness directly in shader instead of plugging Map-SPEC into roughnessMap!
    this.skinMaterial = new THREE.MeshPhysicalMaterial({
      map: colMap,
      normalMap: normMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.72,
      metalness: 0.0,
      clearcoat: 0.0,
      sheen: 0.14,
      sheenRoughness: 0.85,
      sheenColor: new THREE.Color(0xffe0c6),
    });

    this.skinMaterial.customProgramCacheKey = () => 'afterlight-sss-skin-v3';
    this.skinMaterial.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.skinUniforms);

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          varying vec3 vSkinWorldPos;
          varying vec3 vSkinWorldNorm;
          varying vec2 vSkinUv;
          varying vec3 vSkinLocalPos;
          `
        )
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `
          #include <begin_vertex>
          vSkinUv = uv;
          vSkinLocalPos = position;
          vec4 skWp = modelMatrix * vec4(transformed, 1.0);
          vSkinWorldPos = skWp.xyz;
          vSkinWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
          `
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          uniform sampler2D uOverlayMap;
          uniform vec3 uSkinTint;
          uniform vec3 uSssColor;
          uniform float uGuideVisible;
          uniform vec3 uProbeCube[6];
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          uniform float uGiBounce;
          uniform vec3 uDynLampPos;
          uniform vec3 uDynLampColor;
          varying vec3 vSkinWorldPos;
          varying vec3 vSkinWorldNorm;
          varying vec2 vSkinUv;
          varying vec3 vSkinLocalPos;

          vec3 evalSkinProbeCube(vec3 n) {
            vec3 n2 = n * n;
            return n2.x * (n.x > 0.0 ? uProbeCube[0] : uProbeCube[1])
                 + n2.y * (n.y > 0.0 ? uProbeCube[2] : uProbeCube[3])
                 + n2.z * (n.z > 0.0 ? uProbeCube[4] : uProbeCube[5]);
          }
          `
        )
        .replace(
          '#include <map_fragment>',
          /* glsl */ `
          // Cleanly tuck lower shoulder bust beneath the tailored striped Parisian barber cape!
          if (vSkinLocalPos.y < -1.55) discard;

          #include <map_fragment>
          diffuseColor.rgb *= uSkinTint;

          vec4 ov = texture2D(uOverlayMap, vSkinUv);
          float foamAmt = ov.r;
          float stubbleAmt = ov.g;
          float irritation = ov.b;
          float chalkGuide = ov.a * uGuideVisible;

          // Subtle micro-follicle 5-o'clock / buzz stubble texture on shaved scalp & jaw
          float poreGrain = fract(sin(dot(floor(vSkinUv * 620.0), vec2(12.9898, 78.233))) * 43758.5453);
          float stubbleMask = stubbleAmt * (0.55 + 0.45 * poreGrain);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.46, 0.45, 0.48), stubbleMask * 0.62);

          // Warm razor irritation flush if dry-shaved aggressively
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.22, 0.18), irritation * 0.52);

          // Rich creamy frothy barber shaving lather!
          float bubble = 0.88 + 0.12 * sin(vSkinUv.x * 480.0) * cos(vSkinUv.y * 480.0);
          vec3 foamCol = vec3(0.95, 0.94, 0.91) * bubble;
          diffuseColor.rgb = mix(diffuseColor.rgb, foamCol, smoothstep(0.06, 0.45, foamAmt));

          // Diegetic Barber Chalk Guide Line overlay (H key)
          if (chalkGuide > 0.04) {
            vec3 chalkCol = vec3(0.98, 0.86, 0.48);
            diffuseColor.rgb = mix(diffuseColor.rgb, chalkCol, chalkGuide * 0.58);
          }
          `
        )
        .replace(
          '#include <roughnessmap_fragment>',
          /* glsl */ `
          #include <roughnessmap_fragment>
          vec4 ovR = texture2D(uOverlayMap, vSkinUv);
          // Natural velvety human skin (~0.70), plush glossy foam (~0.38)
          roughnessFactor = mix(roughnessFactor, 0.38, smoothstep(0.1, 0.5, ovR.r));
          `
        )
        .replace(
          '#include <dithering_fragment>',
          /* glsl */ `
          // Inject C++ Path-Traced 3D Ambient Cube GI + Golden-Hour Subsurface Wrap Scattering (100% NaN-safe!)
          vec3 skN = normalize(vSkinWorldNorm + vec3(1e-6));
          vec3 skV = normalize(cameraPosition - vSkinWorldPos + vec3(1e-6));
          vec3 giIrr = max(evalSkinProbeCube(skN), vec3(0.0));
          vec4 ovG = texture2D(uOverlayMap, vSkinUv);

          // Subsurface wrap lighting: warm crimson-gold glow across terminator & thin ears!
          float ndlSun = dot(skN, uSunDir);
          float wrap = max(0.0, (ndlSun + 0.45) / 1.45);
          float ndv = clamp(dot(skN, skV), 0.0, 1.0);
          float rimSSS = pow(max(0.0001, 1.0 - ndv), 3.0) * max(0.0, dot(-skV, uSunDir) * 0.5 + 0.5);
          vec3 sss = uSssColor * uSunColor * (wrap * 0.09 + rimSSS * 0.22) * (1.0 - ovG.r * 0.85);

          // Add baked room GI color bleeding (modulated cleanly by G toggle inside uProbeCube!)
          gl_FragColor.rgb = clamp(gl_FragColor.rgb + diffuseColor.rgb * giIrr * 0.24 + sss, vec3(0.0), vec3(8.0));
          #include <dithering_fragment>
          `
        );
    };

    this.headMesh = new THREE.Mesh(this.headGeometry, this.skinMaterial);
    this.headMesh.scale.setScalar(this.skinScale);
    this.headMesh.castShadow = true;
    this.headMesh.receiveShadow = true;
    this.headMesh.name = 'ClientHeadMesh';
    this.animGroup.add(this.headMesh);
  }

  setSkinTone(toneKey) {
    const t = SKIN_TONES[toneKey] || SKIN_TONES.mediterranean;
    this.skinUniforms.uSkinTint.value.set(...t.tint);
    this.skinUniforms.uSssColor.value.set(...t.sss);
  }

  clearOverlay() {
    this.overlayData.fill(0);
    this.overlayDataTex.needsUpdate = true;
  }

  /**
   * Paints a UV brush splat directly onto the RGBA skin overlay buffer:
   * channel: 0=foam, 1=stubble, 2=irritation, 3=chalkGuide
   */
  paintUV(uv, radiusUV, channel, targetVal, strength = 1.0) {
    if (!uv) return;
    const W = this.mapW, H = this.mapH;
    const cx = uv.x * W;
    const cy = uv.y * H;
    const rPx = Math.max(1.5, radiusUV * W);
    const x0 = Math.max(0, Math.floor(cx - rPx));
    const x1 = Math.min(W - 1, Math.ceil(cx + rPx));
    const y0 = Math.max(0, Math.floor(cy - rPx));
    const y1 = Math.min(H - 1, Math.ceil(cy + rPx));
    const r2 = rPx * rPx;

    for (let y = y0; y <= y1; y++) {
      const dy = y - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const d2 = dx * dx + dy * dy;
        if (d2 > r2) continue;
        const falloff = Math.pow(1.0 - Math.sqrt(d2) / rPx, 1.4) * strength;
        const idx = (y * W + x) * 4 + channel;
        const cur = this.overlayData[idx] / 255;
        const next = cur + (targetVal - cur) * Math.min(1.0, falloff);
        this.overlayData[idx] = Math.max(0, Math.min(255, Math.round(next * 255)));
      }
    }
    this.overlayDirty = true;
  }

  /**
   * Samples how much shaving foam (0..1) is currently at this UV coordinate.
   */
  sampleFoamUV(uv) {
    if (!uv) return 0;
    const x = Math.max(0, Math.min(this.mapW - 1, Math.floor(uv.x * this.mapW)));
    const y = Math.max(0, Math.min(this.mapH - 1, Math.floor(uv.y * this.mapH)));
    return this.overlayData[(y * this.mapW + x) * 4] / 255;
  }

  /**
   * Returns fraction of skin pixels still covered in foam (used for cleanliness score!).
   */
  getRemainingFoamScore() {
    let foamSum = 0;
    const total = this.mapW * this.mapH;
    for (let i = 0; i < total; i++) {
      if (this.overlayData[i * 4] > 45) foamSum++;
    }
    return foamSum / total;
  }

  getIrritationScore() {
    let sum = 0;
    const total = this.mapW * this.mapH;
    for (let i = 0; i < total; i++) {
      sum += this.overlayData[i * 4 + 2];
    }
    return sum / (total * 255);
  }

  /**
   * Projects barber-chalk contour guide lines directly onto the scalp UV map
   * wherever the target hairstyle transitions sharply between zones (fade lines, mohawk edge, beard border).
   */
  paintChalkGuideFromStrands(strands) {
    const W = this.mapW, H = this.mapH;
    // Clear alpha channel
    for (let i = 0; i < W * H; i++) this.overlayData[i * 4 + 3] = 0;

    for (let i = 0; i < strands.length; i += 2) {
      const s = strands[i];
      if (!s.isGuideContour) continue;
      const x = Math.max(0, Math.min(W - 1, Math.floor(s.uv.x * W)));
      const y = Math.max(0, Math.min(H - 1, Math.floor(s.uv.y * H)));
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
          const idx = (ny * W + nx) * 4 + 3;
          this.overlayData[idx] = Math.min(255, this.overlayData[idx] + 120);
        }
      }
    }
    this.overlayDirty = true;
  }

  triggerFlinch(intensity = 1.0) {
    this.flinchAmt = Math.min(1.0, this.flinchAmt + intensity * 0.65);
  }

  triggerNod() {
    this.nodTimer = 1.3;
  }

  triggerAdmire() {
    this.admireTimer = 4.2;
  }

  /**
   * Returns exact world position of center of the customer's skull (for camera focus & GI probe sampling).
   */
  getWorldCenter(out = new THREE.Vector3()) {
    out.set(0, 1.8 * this.skinScale, 0);
    return this.animGroup.localToWorld(out);
  }

  update(dt, time) {
    // Organic subtle breathing + living head micro-sway
    let rotX = Math.sin(time * 1.15) * 0.012;
    let rotY = Math.sin(time * 0.55) * 0.014;
    let rotZ = Math.cos(time * 0.8) * 0.008;
    let posY = Math.sin(time * 1.45) * 0.0022;

    if (this.flinchAmt > 0.001) {
      rotX -= this.flinchAmt * 0.095;
      rotZ += Math.sin(time * 38.0) * this.flinchAmt * 0.035;
      this.flinchAmt = Math.max(0, this.flinchAmt - dt * 3.8);
    }

    if (this.nodTimer > 0) {
      this.nodTimer = Math.max(0, this.nodTimer - dt);
      rotX += Math.sin(this.nodTimer * Math.PI * 3.0) * 0.075 * Math.min(1, this.nodTimer);
    }

    if (this.admireTimer > 0) {
      this.admireTimer = Math.max(0, this.admireTimer - dt);
      // Customer turns head proudly left and right admiring their haircut in the mirror!
      rotY += Math.sin((4.2 - this.admireTimer) * 2.2) * 0.34 * Math.min(1, this.admireTimer * 0.6);
      rotX += Math.sin((4.2 - this.admireTimer) * 3.8) * 0.05;
    }

    this.animGroup.rotation.set(rotX, rotY, rotZ);
    this.animGroup.position.y = posY;

    // Gentle natural decay of razor redness over time
    if (Math.random() < dt * 3.5) {
      let changed = false;
      const total = this.mapW * this.mapH;
      for (let i = 0; i < total; i++) {
        const b = this.overlayData[i * 4 + 2];
        if (b > 0) {
          this.overlayData[i * 4 + 2] = Math.max(0, b - 2);
          changed = true;
        }
      }
      if (changed) this.overlayDirty = true;
    }

    if (this.overlayDirty) {
      this.overlayDataTex.needsUpdate = true;
      this.overlayDirty = false;
    }
  }
}
