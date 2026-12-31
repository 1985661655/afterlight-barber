import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh';
import { SKIN_TONES } from './HairPalettes.js';

THREE.Mesh.prototype.raycast = acceleratedRaycast;

/**
 * Profiles for our 3 distinct CC0 realistic open-eyed 3D human head models:
 * - female_paris: Young Parisian European woman (wide-open expressive eyes, clean bald scalp)
 * - female_amara: Young African supermodel woman (wide-open bright eyes, sculpted cheekbones)
 * - male_classic: Classic European/Mediterranean man (wide-open sharp eyes, clean bald scalp)
 * All 3 models face +Z with nose tip at Z≈+0.66, top crown at Y≈+0.95, chin at Y≈-0.38.
 */
export const HEAD_MODELS = {
  female_paris: {
    url: './models/heads/female_paris.glb',
    gender: 'female',
    scale: 0.172,
    yOffset: 0.042,
    collarClipY: -0.78,
    hasBeard: false,
  },
  female_amara: {
    url: './models/heads/female_amara.glb',
    gender: 'female',
    scale: 0.170,
    yOffset: 0.045,
    collarClipY: -0.78,
    hasBeard: false,
  },
  male_classic: {
    url: './models/heads/male_classic.glb',
    gender: 'male',
    scale: 0.178,
    yOffset: 0.018,
    collarClipY: -0.45, // clips white shirt shoulders cleanly below barber cape collar!
    hasBeard: true,
  },
};

/**
 * Multi-Model Open-Eyed Photorealistic Human Head Manager.
 * Loads & caches distinct female & male CC0 3D head models with:
 * - Natural open expressive eyes, sculpted brows, lips, and realistic skin
 * - Subtle facial proportion sculpting per client (so even clients sharing a base mesh look distinct!)
 * - Golden-hour Subsurface Scattering (SSS) + C++ Path-Traced 3D Ambient Cube GI (toggles with G!)
 * - Live 256×256 RGBA dynamic scalp/face overlay: Shampoo/Shaving Foam (R), Stubble (G), Irritation (B), Chalk Guide (A)
 */
export class ClientHead {
  constructor(parentGroup, sharedUniforms) {
    this.parent = parentGroup;
    this.sharedUniforms = sharedUniforms;

    this.root = new THREE.Group();
    this.root.position.set(0, 1.350, 0.008);
    this.parent.add(this.root);

    this.animGroup = new THREE.Group();
    this.root.add(this.animGroup);

    this.loader = new GLTFLoader();
    this.modelCache = new Map(); // modelId -> { mesh, geometry, profile }

    this.activeModelId = 'female_paris';
    this.headMesh = null;
    this.headGeometry = null;
    this.activeProfile = HEAD_MODELS.female_paris;
    this.skinScale = this.activeProfile.scale;
    this.sculptScale = new THREE.Vector3(1, 1, 1);

    // Live 256×256 RGBA Dynamic Scalp & Face Map:
    // R = Shaving foam / Shampoo lather suds (0..1)
    // G = Shaved scalp stubble shadow (0..1)
    // B = Razor irritation flush (0..1)
    // A = Barber chalk contour guide (0..1)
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
    this.overlayDirty = false;

    this.skinUniforms = {
      uOverlayMap: { value: this.overlayDataTex },
      uSkinTint: { value: new THREE.Vector3(1.0, 1.0, 1.0) },
      uSssColor: { value: new THREE.Vector3(0.92, 0.30, 0.16) },
      uCollarClipY: { value: -0.68 },
      uGuideVisible: sharedUniforms.uGuideVisible,
      uProbeCube: sharedUniforms.uProbeCube,
      uSunDir: sharedUniforms.uSunDir,
      uSunColor: sharedUniforms.uSunColor,
      uGiBounce: sharedUniforms.uGiBounce,
      uDynLampPos: sharedUniforms.uDynLampPos,
      uDynLampColor: sharedUniforms.uDynLampColor,
      uBlinkAmt: { value: 0.0 },
    };

    this.flinchAmt = 0;
    this.nodTimer = 0;
    this.admireTimer = 0;
    this.blinkTimer = 2.8;
    this.blinkPhase = 0;
  }

  async init(initialModelId = 'female_paris') {
    await this.setModel(initialModelId);
    // Preload other open-eyed female & male models quietly in background so switching clients is instantaneous!
    Promise.all(
      Object.keys(HEAD_MODELS)
        .filter((id) => id !== initialModelId)
        .map((id) => this._ensureLoaded(id))
    ).catch(() => {});
  }

  async _ensureLoaded(modelId) {
    if (this.modelCache.has(modelId)) return this.modelCache.get(modelId);
    const profile = HEAD_MODELS[modelId] || HEAD_MODELS.female_paris;

    const gltf = await new Promise((resolve, reject) => {
      this.loader.load(profile.url, resolve, undefined, reject);
    });

    let srcMesh = null;
    gltf.scene.traverse((child) => {
      if (child.isMesh && !srcMesh) srcMesh = child;
    });

    const geom = srcMesh.geometry.clone();
    geom.computeVertexNormals();
    geom.boundsTree = new MeshBVH(geom);

    // Clone the CC0 textured PBR material (preserves gorgeous photorealistic open eyes, brows & lips!)
    // and upgrade it with Afterlight Golden-Hour SSS + C++ 3D Probe GI + Live Foam/Stubble/Chalk!
    const origMat = Array.isArray(srcMesh.material) ? srcMesh.material[0] : srcMesh.material;
    const mat = new THREE.MeshPhysicalMaterial({
      map: origMat.map || null,
      normalMap: origMat.normalMap || null,
      roughnessMap: origMat.roughnessMap || null,
      roughness: 0.66,
      metalness: 0.0,
      clearcoat: 0.04,
      clearcoatRoughness: 0.52,
      sheen: 0.14,
      sheenRoughness: 0.85,
      sheenColor: new THREE.Color(0xffe0c8),
    });

    mat.customProgramCacheKey = () => `afterlight-open-eye-head-${modelId}-v1`;
    mat.onBeforeCompile = (shader) => {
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
          uniform float uCollarClipY;
          uniform float uGuideVisible;
          uniform vec3 uProbeCube[6];
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          uniform float uGiBounce;
          uniform vec3 uDynLampPos;
          uniform vec3 uDynLampColor;
          uniform float uBlinkAmt;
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
          // Cleanly tuck lower neck/shirt bust beneath the fitted Parisian barber cape collar!
          if (vSkinLocalPos.y < uCollarClipY) discard;

          #include <map_fragment>
          diffuseColor.rgb *= uSkinTint;

          // Subtle organic eyelid blink over eye sockets (around |x| in [0.10..0.34], y in [0.16..0.31], z > 0.38)
          if (uBlinkAmt > 0.01 && vSkinLocalPos.z > 0.36) {
            float eyeX = abs(abs(vSkinLocalPos.x) - 0.21);
            float eyeY = abs(vSkinLocalPos.y - 0.23);
            if (eyeX < 0.115 && eyeY < 0.055 * uBlinkAmt) {
              float softLid = smoothstep(0.115, 0.06, eyeX) * smoothstep(0.055 * uBlinkAmt, 0.01, eyeY);
              vec3 lidTone = vec3(0.55, 0.40, 0.33) * uSkinTint;
              diffuseColor.rgb = mix(diffuseColor.rgb, lidTone, softLid * 0.82);
            }
          }

          vec4 ov = texture2D(uOverlayMap, vSkinUv);
          float foamAmt = ov.r;
          float stubbleAmt = ov.g;
          float irritation = ov.b;
          float chalkGuide = ov.a * uGuideVisible;

          // Subtle micro-follicle buzz stubble shadow on closely shaved areas
          float poreGrain = fract(sin(dot(floor(vSkinUv * 620.0), vec2(12.9898, 78.233))) * 43758.5453);
          float stubbleMask = stubbleAmt * (0.55 + 0.45 * poreGrain);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.46, 0.45, 0.48), stubbleMask * 0.58);

          // Warm razor irritation flush if dry-shaved aggressively
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.22, 0.18), irritation * 0.50);

          // Rich creamy frothy shampoo/shaving lather!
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
          // Glossy wet sparkle on open eyes (around |x| ~ 0.21, y ~ 0.23, z > 0.42)!
          bool inEye = vSkinLocalPos.z > 0.40 && abs(abs(vSkinLocalPos.x) - 0.21) < 0.095 && abs(vSkinLocalPos.y - 0.23) < 0.055;
          if (inEye && uBlinkAmt < 0.3) {
            roughnessFactor = 0.08;
          } else {
            roughnessFactor = mix(roughnessFactor, 0.36, smoothstep(0.1, 0.5, ovR.r));
          }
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

          float ndlSun = dot(skN, uSunDir);
          float wrap = max(0.0, (ndlSun + 0.45) / 1.45);
          float ndv = clamp(dot(skN, skV), 0.0, 1.0);
          float rimSSS = pow(max(0.0001, 1.0 - ndv), 3.0) * max(0.0, dot(-skV, uSunDir) * 0.5 + 0.5);
          vec3 sss = uSssColor * uSunColor * (wrap * 0.08 + rimSSS * 0.20) * (1.0 - ovG.r * 0.85);

          gl_FragColor.rgb = clamp(gl_FragColor.rgb + diffuseColor.rgb * giIrr * 0.22 + sss, vec3(0.0), vec3(8.0));
          #include <dithering_fragment>
          `
        );
    };

    const mesh = new THREE.Mesh(geom, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = `ClientHead_${modelId}`;

    const entry = { mesh, geometry: geom, profile };
    this.modelCache.set(modelId, entry);
    return entry;
  }

  /**
   * Switches to a distinct female or male open-eyed 3D human head model!
   */
  async setModel(modelId, sculpt = [1, 1, 1]) {
    const entry = await this._ensureLoaded(modelId);

    if (this.headMesh && this.headMesh.parent) {
      this.animGroup.remove(this.headMesh);
    }

    this.activeModelId = modelId;
    this.activeProfile = entry.profile;
    this.headMesh = entry.mesh;
    this.headGeometry = entry.geometry;
    this.skinScale = entry.profile.scale;
    this.sculptScale.set(sculpt[0], sculpt[1], sculpt[2]);

    this.headMesh.scale.set(
      this.skinScale * sculpt[0],
      this.skinScale * sculpt[1],
      this.skinScale * sculpt[2]
    );
    this.headMesh.position.set(0, entry.profile.yOffset, 0);
    this.skinUniforms.uCollarClipY.value = entry.profile.collarClipY;

    this.animGroup.add(this.headMesh);
    this.clearOverlay();
    return entry;
  }

  setSkinTone(toneKey) {
    const t = SKIN_TONES[toneKey] || SKIN_TONES.natural;
    this.skinUniforms.uSkinTint.value.set(...t.tint);
    this.skinUniforms.uSssColor.value.set(...t.sss);
  }

  clearOverlay() {
    this.overlayData.fill(0);
    this.overlayDataTex.needsUpdate = true;
  }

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
        const falloff = Math.pow(Math.max(0, 1.0 - Math.sqrt(d2) / rPx), 1.4) * strength;
        const idx = (y * W + x) * 4 + channel;
        const cur = this.overlayData[idx] / 255;
        const next = cur + (targetVal - cur) * Math.min(1.0, falloff);
        this.overlayData[idx] = Math.max(0, Math.min(255, Math.round(next * 255)));
      }
    }
    this.overlayDirty = true;
  }

  sampleFoamUV(uv) {
    if (!uv) return 0;
    const x = Math.max(0, Math.min(this.mapW - 1, Math.floor(uv.x * this.mapW)));
    const y = Math.max(0, Math.min(this.mapH - 1, Math.floor(uv.y * this.mapH)));
    return this.overlayData[(y * this.mapW + x) * 4] / 255;
  }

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
    for (let i = 0; i < total; i++) sum += this.overlayData[i * 4 + 2];
    return sum / (total * 255);
  }

  paintChalkGuideFromStrands(strands) {
    const W = this.mapW, H = this.mapH;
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

  getWorldCenter(out = new THREE.Vector3()) {
    out.set(0, this.activeProfile.yOffset + 0.04, 0);
    return this.animGroup.localToWorld(out);
  }

  update(dt, time) {
    let rotX = Math.sin(time * 1.1) * 0.012;
    let rotY = Math.sin(time * 0.52) * 0.015;
    let rotZ = Math.cos(time * 0.78) * 0.008;
    let posY = Math.sin(time * 1.45) * 0.0022;

    // Natural organic eye blinking every ~3.4s!
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blinkPhase += dt * 11.0;
      const bVal = Math.sin(Math.min(Math.PI, this.blinkPhase));
      this.skinUniforms.uBlinkAmt.value = bVal;
      if (this.blinkPhase >= Math.PI) {
        this.blinkPhase = 0;
        this.skinUniforms.uBlinkAmt.value = 0;
        this.blinkTimer = 2.6 + Math.random() * 2.8;
      }
    }

    if (this.flinchAmt > 0.001) {
      rotX -= this.flinchAmt * 0.085;
      rotZ += Math.sin(time * 36.0) * this.flinchAmt * 0.03;
      this.flinchAmt = Math.max(0, this.flinchAmt - dt * 3.8);
    }

    if (this.nodTimer > 0) {
      this.nodTimer = Math.max(0, this.nodTimer - dt);
      rotX += Math.sin(this.nodTimer * Math.PI * 3.0) * 0.07 * Math.min(1, this.nodTimer);
    }

    if (this.admireTimer > 0) {
      this.admireTimer = Math.max(0, this.admireTimer - dt);
      rotY += Math.sin((4.2 - this.admireTimer) * 2.2) * 0.34 * Math.min(1, this.admireTimer * 0.6);
      rotX += Math.sin((4.2 - this.admireTimer) * 3.8) * 0.045;
    }

    this.animGroup.rotation.set(rotX, rotY, rotZ);
    this.animGroup.position.y = posY;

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
