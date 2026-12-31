import * as THREE from 'three';

/**
 * Shared GLSL snippet for decoding RGBM HDR lightmaps & computing dynamic 1-bounce lamp GI
 * + Fresnel grazing reflections matching Afterlight's glazed ceramic & wet surface aesthetic.
 */
export const GI_COMMON_GLSL = /* glsl */ `
vec3 decodeRGBM(vec4 rgbm, float maxRange) {
  return rgbm.rgb * (rgbm.a * maxRange);
}

vec3 sampleAmbientCube(vec3 n, vec3 cube[6]) {
  vec3 n2 = n * n;
  vec3 col = vec3(0.0);
  col += n2.x * (n.x > 0.0 ? cube[0] : cube[1]);
  col += n2.y * (n.y > 0.0 ? cube[2] : cube[3]);
  col += n2.z * (n.z > 0.0 ? cube[4] : cube[5]);
  return col;
}

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
`;

/**
 * Afterlight-grade Parisian Glazed Subway Tile & Aged Plaster Wall Shader.
 * Uses flat-lit diffuse textures and computes beveled tile relief, recessed grout,
 * per-tile handmade glaze tilt, Fresnel grazing reflections, and C++ path-traced
 * Direct + toggleable 4-Bounce Indirect GI Lightmaps!
 */
export function createBarbershopWallMaterial({
  tileAlbedo,
  plasterAlbedo,
  directLightmap,
  indirectLightmap,
  envMap,
  sharedUniforms,
  wallLength = 6.0,
  wallHeight = 3.6,
}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTileAlbedo: { value: tileAlbedo },
      uPlasterAlbedo: { value: plasterAlbedo },
      uDirectLM: { value: directLightmap },
      uIndirectLM: { value: indirectLightmap },
      uEnvMap: { value: envMap || null },
      uHasEnvMap: { value: envMap ? 1.0 : 0.0 },
      uWallSize: { value: new THREE.Vector2(wallLength, wallHeight) },
      uGiBounce: sharedUniforms.uGiBounce,
      uDirectScale: sharedUniforms.uDirectScale,
      uMoodTint: sharedUniforms.uMoodTint,
      uSunDir: sharedUniforms.uSunDir,
      uSunColor: sharedUniforms.uSunColor,
      uDynLampPos: sharedUniforms.uDynLampPos,
      uDynLampColor: sharedUniforms.uDynLampColor,
      uDynBouncePos: sharedUniforms.uDynBouncePos,
      uDynBounceColor: sharedUniforms.uDynBounceColor,
      uTime: sharedUniforms.uTime,
      uRgbMaxRange: { value: 8.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldTangent;
      varying vec3 vWorldBitangent;

      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        mat3 nMat = mat3(modelMatrix);
        vWorldNormal = normalize(nMat * normal);
        // Plane tangent along local +X, bitangent along local +Y
        vWorldTangent = normalize(nMat * vec3(1.0, 0.0, 0.0));
        vWorldBitangent = normalize(nMat * vec3(0.0, 1.0, 0.0));
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;

      uniform sampler2D uTileAlbedo;
      uniform sampler2D uPlasterAlbedo;
      uniform sampler2D uDirectLM;
      uniform sampler2D uIndirectLM;
      uniform samplerCube uEnvMap;
      uniform float uHasEnvMap;
      uniform vec2 uWallSize;
      uniform float uGiBounce;
      uniform float uDirectScale;
      uniform vec3 uMoodTint;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uDynLampPos;
      uniform vec3 uDynLampColor;
      uniform vec3 uDynBouncePos;
      uniform vec3 uDynBounceColor;
      uniform float uTime;
      uniform float uRgbMaxRange;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldTangent;
      varying vec3 vWorldBitangent;

      ${GI_COMMON_GLSL}

      void main() {
        float wx = vUv.x * uWallSize.x;
        float wy = vUv.y * uWallSize.y;

        // Material zones matching Afterlight Concept & C++ GI Baker:
        // [0.00..1.15] Deep Emerald Glazed Subway Tiles
        // [1.15..2.20] Warm Ivory Glazed Subway Tiles
        // [2.20..2.56] Deep Emerald Glazed Frieze Band
        // [2.56..3.60] Aged Parisian Warm Lime Plaster
        bool isTile = wy < 2.56;
        bool isEmerald = (wy < 1.15) || (wy >= 2.20 && wy < 2.56);
        bool isBorderStrip = abs(wy - 1.15) < 0.024 || abs(wy - 2.20) < 0.024 || abs(wy - 2.56) < 0.032;

        vec3 baseAlbedo;
        float roughness = 0.85;
        vec3 N = normalize(vWorldNormal);
        vec3 T = normalize(vWorldTangent);
        vec3 B = normalize(vWorldBitangent);
        float microAO = 1.0;

        if (isTile) {
          // Authentic Parisian subway tile grid: 18cm x 8cm running-bond brickwork
          vec2 tileDim = vec2(0.185, 0.082);
          float row = floor(wy / tileDim.y);
          float rowOffset = mod(row, 2.0) * 0.5;
          vec2 gridPos = vec2(wx / tileDim.x + rowOffset, wy / tileDim.y);
          vec2 cellId = floor(gridPos);
          vec2 f = fract(gridPos);

          // Grout joints & soft ceramic pillow bevel
          float groutW = 0.028;
          float groutH = 0.055;
          float maskX = smoothstep(0.0, groutW, f.x) * smoothstep(0.0, groutW, 1.0 - f.x);
          float maskY = smoothstep(0.0, groutH, f.y) * smoothstep(0.0, groutH, 1.0 - f.y);
          float tileMask = maskX * maskY;

          // Ceramic bevel slope around tile edges (gives realistic Specular Edge Glints!)
          float bevelX = (smoothstep(0.14, 0.02, f.x) - smoothstep(0.86, 0.98, f.x)) * tileMask;
          float bevelY = (smoothstep(0.22, 0.04, f.y) - smoothstep(0.78, 0.96, f.y)) * tileMask;

          // Handmade kiln-fired ceramic per-tile micro-tilt & color variation!
          vec2 rnd = hash22(cellId + vec2(17.3, 9.1));
          float colorVar = (rnd.x - 0.5) * 0.14;
          vec2 tileTilt = (rnd - 0.5) * 0.075;

          // Sample flat-diffuse ceramic crazing patina (no baked highlights!)
          vec3 flatGlaze = texture2D(uTileAlbedo, vec2(wx, wy) * 0.65 + rnd * 0.35).rgb;
          flatGlaze = pow(max(flatGlaze, vec3(0.0001)), vec3(2.2));

          vec3 emeraldTint = vec3(0.015, 0.078, 0.048) * (1.0 + colorVar * 1.4);
          vec3 ivoryTint   = vec3(0.68, 0.64, 0.56) * (1.0 + colorVar * 0.55);
          vec3 glazeColor  = (isEmerald ? emeraldTint : ivoryTint) * (0.64 + flatGlaze * 0.58);

          // Recessed matte lime-mortar grout
          vec3 groutColor = isEmerald ? vec3(0.035, 0.042, 0.035) : vec3(0.20, 0.18, 0.16);
          baseAlbedo = mix(groutColor, glazeColor, tileMask);

          if (isBorderStrip) {
            baseAlbedo = vec3(0.014, 0.056, 0.034) * (0.78 + flatGlaze * 0.35);
            bevelY += sin((wy - 1.15) * 120.0) * 0.28;
            roughness = 0.14;
          } else {
            float craze = fract(sin(dot(vec2(wx, wy) * 32.0, vec2(12.9898, 78.233))) * 43758.5453);
            float glazeRough = mix(0.08, 0.20, rnd.y * 0.65 + craze * 0.12);
            float sinkProx = exp(-length(vWorldPos - vec3(0.0, 1.05, -2.58)) * 1.6);
            glazeRough = mix(glazeRough, 0.04, sinkProx * 0.65);
            roughness = mix(0.94, glazeRough, tileMask);
          }

          microAO = mix(0.45, 1.0, tileMask);
          vec3 bumpN = normalize(N + T * (bevelX * 0.42 + tileTilt.x) + B * (bevelY * 0.42 + tileTilt.y));
          N = bumpN;
        } else {
          // Aged Parisian Haussmann plaster upper wall with subtle vertical patina & cornice shadow
          vec3 plasterTex = pow(max(texture2D(uPlasterAlbedo, vec2(wx, wy) * 0.45).rgb, vec3(0.0001)), vec3(2.2));
          float ageGrad = smoothstep(2.56, 3.55, wy);
          float moisture = 0.88 + 0.12 * sin(wx * 2.3 + wy * 1.7);
          baseAlbedo = plasterTex * vec3(0.74, 0.70, 0.63) * moisture * mix(1.0, 0.80, ageGrad);
          roughness = 0.90;
          // Subtle trowel normal bump
          float g1 = texture2D(uPlasterAlbedo, vec2(wx, wy) * 0.45 + vec2(0.004, 0.0)).r;
          float g2 = texture2D(uPlasterAlbedo, vec2(wx, wy) * 0.45 + vec2(0.0, 0.004)).r;
          float gc = texture2D(uPlasterAlbedo, vec2(wx, wy) * 0.45).r;
          N = normalize(N + T * (gc - g1) * 1.8 + B * (gc - g2) * 1.8);
          // Crown molding AO near ceiling
          microAO = mix(1.0, 0.58, smoothstep(3.35, 3.60, wy));
        }

        // Subtle floor baseboard AO
        microAO *= mix(0.54, 1.0, smoothstep(0.0, 0.18, wy));

        // Sample C++ Path-Traced HDR Direct + 4-Bounce Indirect GI Lightmaps!
        vec3 directIrr = decodeRGBM(texture2D(uDirectLM, vUv), uRgbMaxRange) * uDirectScale * 0.78;
        vec3 indirectIrr = decodeRGBM(texture2D(uIndirectLM, vUv), uRgbMaxRange) * uGiBounce * 0.92;

        // Real-time Dynamic Inspection Lamp + 1-Bounce dynamic light!
        vec3 toLamp = uDynLampPos - vWorldPos;
        float distLamp = length(toLamp);
        vec3 lDir = toLamp / max(distLamp, 0.001);
        float ndlLamp = max(0.0, dot(N, lDir));
        float attenLamp = 1.0 / (distLamp * distLamp + 0.45);
        vec3 dynDirect = uDynLampColor * (ndlLamp * attenLamp);

        vec3 toBounce = uDynBouncePos - vWorldPos;
        float distB = length(toBounce);
        vec3 bDir = toBounce / max(distB, 0.001);
        float ndlB = max(0.0, dot(N, bDir)) * 0.65 + 0.35;
        vec3 dynBounce = uDynBounceColor * (ndlB / (distB * distB + 0.85)) * uGiBounce;

        vec3 totalIrr = (directIrr + indirectIrr) * uMoodTint + dynDirect + dynBounce;

        // Diffuse PBR contribution (energy conserved with NaN-safe Fresnel)
        vec3 V = normalize(cameraPosition - vWorldPos + vec3(1e-6));
        float NoV = clamp(dot(N, V), 0.001, 1.0);
        vec3 F0 = vec3(0.045); // ceramic glaze dielectric F0
        float fTerm = clamp(1.0 - NoV, 0.0, 1.0);
        float f2 = fTerm * fTerm;
        vec3 F = F0 + (1.0 - F0) * (f2 * f2 * fTerm);
        // Attenuate Fresnel on rough grout/plaster
        F *= clamp(1.0 - roughness * 0.82, 0.0, 1.0);

        vec3 diffuse = (1.0 - F) * baseAlbedo * totalIrr * microAO;

        // Grazing-angle Specular & Window Glaze Reflection (Afterlight signature!)
        vec3 R = reflect(-V, N);
        vec3 envRefl = vec3(0.0);
        if (uHasEnvMap > 0.5) {
          envRefl = textureCube(uEnvMap, R).rgb;
        } else {
          // Analytic architectural reflection of the two sunlit Parisian arched windows on X = -3.0!
          if (R.x < -0.05) {
            float tWin = (-3.0 - vWorldPos.x) / R.x;
            if (tWin > 0.0) {
              vec3 hitW = vWorldPos + R * tWin;
              bool inW1 = abs(hitW.z + 0.85) < 0.72 && hitW.y > 0.25 && hitW.y < 3.05;
              bool inW2 = abs(hitW.z - 1.25) < 0.72 && hitW.y > 0.25 && hitW.y < 3.05;
              if (inW1 || inW2) {
                float mull = smoothstep(0.02, 0.05, abs(hitW.z + 0.85)) * smoothstep(0.02, 0.05, abs(hitW.z - 1.25));
                envRefl = vec3(2.4, 1.8, 1.2) * uMoodTint * mix(0.25, 1.0, mull);
              } else {
                envRefl = vec3(0.16, 0.15, 0.13) * (0.4 + 0.6 * uGiBounce);
              }
            }
          } else {
            envRefl = mix(vec3(0.09, 0.11, 0.09), vec3(0.28, 0.24, 0.19), clamp(R.y * 0.5 + 0.5, 0.0, 1.0)) * (0.35 + 0.65 * uGiBounce);
          }
        }

        // Direct specular highlight from sun & warm pendant bulbs on glazed tile bevels!
        vec3 Hsun = normalize(uSunDir + V + vec3(1e-6));
        float specPow = mix(180.0, 14.0, roughness * roughness);
        float specSun = pow(max(0.0001, dot(N, Hsun)), specPow) * max(0.0, 1.0 - roughness) * 0.65;
        float sunVis = smoothstep(0.35, 1.25, length(directIrr));

        vec3 Hlamp = normalize(lDir + V + vec3(1e-6));
        float specLamp = pow(max(0.0001, dot(N, Hlamp)), specPow * 0.6) * max(0.0, 1.0 - roughness) * attenLamp * 0.45;

        float gloss = pow(max(0.0001, 1.0 - roughness), 2.2);
        vec3 specular = F * envRefl * gloss * 1.15 * microAO
                      + uSunColor * specSun * sunVis * 0.35
                      + uDynLampColor * specLamp;

        vec3 color = clamp(diffuse + specular, vec3(0.0), vec3(10.0));
        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
}

/**
 * Afterlight-grade Herringbone Oak Floor Shader with C++ Path-Traced Direct/Indirect GI,
 * plank-seam micro-normals, wax patina wear path around the barber chair, and grazing window reflections!
 */
export function createOakFloorMaterial({
  oakAlbedo,
  directLightmap,
  indirectLightmap,
  sharedUniforms,
}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uAlbedo: { value: oakAlbedo },
      uDirectLM: { value: directLightmap },
      uIndirectLM: { value: indirectLightmap },
      uGiBounce: sharedUniforms.uGiBounce,
      uDirectScale: sharedUniforms.uDirectScale,
      uMoodTint: sharedUniforms.uMoodTint,
      uSunDir: sharedUniforms.uSunDir,
      uSunColor: sharedUniforms.uSunColor,
      uDynLampPos: sharedUniforms.uDynLampPos,
      uDynLampColor: sharedUniforms.uDynLampColor,
      uRgbMaxRange: { value: 8.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D uAlbedo;
      uniform sampler2D uDirectLM;
      uniform sampler2D uIndirectLM;
      uniform float uGiBounce;
      uniform float uDirectScale;
      uniform vec3 uMoodTint;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uDynLampPos;
      uniform vec3 uDynLampColor;
      uniform float uRgbMaxRange;

      varying vec2 vUv;
      varying vec3 vWorldPos;

      ${GI_COMMON_GLSL}

      void main() {
        vec2 tUv = vWorldPos.xz * 0.58;
        vec3 tex = pow(max(texture2D(uAlbedo, tUv).rgb, vec3(0.0001)), vec3(2.2));
        float lum = dot(tex, vec3(0.3, 0.59, 0.11));

        // Derive realistic parquet plank normal & micro-grain from flat albedo derivatives
        float lx = dot(pow(max(texture2D(uAlbedo, tUv + vec2(0.0025, 0.0)).rgb, vec3(0.0001)), vec3(2.2)), vec3(0.3, 0.59, 0.11));
        float lz = dot(pow(max(texture2D(uAlbedo, tUv + vec2(0.0, 0.0025)).rgb, vec3(0.0001)), vec3(2.2)), vec3(0.3, 0.59, 0.11));
        vec3 N = normalize(vec3((lum - lx) * 3.8, 1.0, (lum - lz) * 3.8));

        // Footstep scuff wear ring around the barber chair (0, -0.55) — NaN-safe square (NEVER pow(neg, 2.0)!)
        float chairDist = length(vWorldPos.xz - vec2(0.0, -0.55));
        float wearDelta = chairDist - 0.85;
        float wearRing = exp(-(wearDelta * wearDelta) * 2.2);
        // Dark plank seams are matte, varnished oak planks have warm satin sheen
        float seamMask = smoothstep(0.04, 0.14, lum);
        float roughness = mix(0.88, mix(0.24, 0.48, wearRing), seamMask);

        // Contact AO under the barber chair base
        float chairAO = mix(0.22, 1.0, smoothstep(0.26, 0.62, chairDist));

        // Baked C++ 4-bounce HDR Direct + Indirect lightmaps
        vec3 directIrr = decodeRGBM(texture2D(uDirectLM, vUv), uRgbMaxRange) * uDirectScale * 0.84;
        vec3 indirectIrr = decodeRGBM(texture2D(uIndirectLM, vUv), uRgbMaxRange) * uGiBounce * 0.92;

        // Dynamic inspection lamp contribution
        vec3 toLamp = uDynLampPos - vWorldPos;
        float distL = length(toLamp);
        vec3 lDir = toLamp / max(distL, 0.001);
        vec3 dynDirect = uDynLampColor * (max(0.0, dot(N, lDir)) / (distL * distL + 0.65));

        vec3 totalIrr = (directIrr + indirectIrr) * uMoodTint + dynDirect;

        vec3 V = normalize(cameraPosition - vWorldPos + vec3(1e-6));
        float NoV = clamp(dot(N, V), 0.001, 1.0);
        float fT = clamp(1.0 - NoV, 0.0, 1.0);
        float f2 = fT * fT;
        vec3 F = vec3(0.04) + 0.96 * (f2 * f2 * fT);
        F *= clamp(1.0 - roughness * 0.72, 0.0, 1.0);

        // Analytic grazing reflection of the tall arched French windows across the waxed oak floor!
        vec3 R = reflect(-V, N);
        vec3 reflCol = vec3(0.14, 0.11, 0.08) * (0.3 + 0.7 * uGiBounce);
        if (R.x < -0.05) {
          float tWin = (-3.0 - vWorldPos.x) / R.x;
          if (tWin > 0.0) {
            vec3 hitW = vWorldPos + R * tWin;
            bool inW1 = abs(hitW.z + 0.85) < 0.72 && hitW.y > 0.25 && hitW.y < 3.05;
            bool inW2 = abs(hitW.z - 1.25) < 0.72 && hitW.y > 0.25 && hitW.y < 3.05;
            if (inW1 || inW2) {
              reflCol = vec3(2.2, 1.65, 1.0) * uMoodTint;
            }
          }
        }

        // Direct golden sun specular sheen along the sunlit floorboards
        vec3 H = normalize(uSunDir + V + vec3(1e-6));
        float sunVis = smoothstep(0.45, 1.4, length(directIrr));
        float spec = pow(max(0.0001, dot(N, H)), mix(96.0, 16.0, roughness)) * max(0.0, 1.0 - roughness) * sunVis;

        vec3 color = (1.0 - F) * tex * totalIrr * chairAO
                   + F * reflCol * pow(max(0.0001, 1.0 - roughness), 1.8) * chairAO * 1.1
                   + uSunColor * spec * 0.30;

        gl_FragColor = vec4(clamp(color, vec3(0.0), vec3(10.0)), 1.0);
      }
    `,
  });
}

/**
 * Baked-GI Plaster Ceiling & Polished Carrara Marble Counter Shaders.
 */
export function createBakedSurfaceMaterial({
  albedoMap,
  directLightmap,
  indirectLightmap,
  sharedUniforms,
  tileRepeat = 2.0,
  roughness = 0.82,
  tint = new THREE.Color(1, 1, 1),
  wetSinkCenter = null,
}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uAlbedo: { value: albedoMap },
      uDirectLM: { value: directLightmap },
      uIndirectLM: { value: indirectLightmap },
      uTileRepeat: { value: tileRepeat },
      uBaseRough: { value: roughness },
      uTint: { value: tint },
      uWetCenter: { value: wetSinkCenter || new THREE.Vector3(999, 999, 999) },
      uGiBounce: sharedUniforms.uGiBounce,
      uDirectScale: sharedUniforms.uDirectScale,
      uMoodTint: sharedUniforms.uMoodTint,
      uSunDir: sharedUniforms.uSunDir,
      uSunColor: sharedUniforms.uSunColor,
      uDynLampPos: sharedUniforms.uDynLampPos,
      uDynLampColor: sharedUniforms.uDynLampColor,
      uRgbMaxRange: { value: 8.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D uAlbedo;
      uniform sampler2D uDirectLM;
      uniform sampler2D uIndirectLM;
      uniform float uTileRepeat;
      uniform float uBaseRough;
      uniform vec3 uTint;
      uniform vec3 uWetCenter;
      uniform float uGiBounce;
      uniform float uDirectScale;
      uniform vec3 uMoodTint;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uDynLampPos;
      uniform vec3 uDynLampColor;
      uniform float uRgbMaxRange;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      ${GI_COMMON_GLSL}

      void main() {
        vec3 tex = pow(max(texture2D(uAlbedo, vUv * uTileRepeat).rgb, vec3(0.0001)), vec3(2.2)) * uTint;
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos + vec3(1e-6));

        float wetMask = exp(-length(vWorldPos - uWetCenter) * 2.8);
        float rough = mix(uBaseRough, 0.04, wetMask * 0.75);

        vec3 directIrr = decodeRGBM(texture2D(uDirectLM, vUv), uRgbMaxRange) * uDirectScale * 0.78;
        vec3 indirectIrr = decodeRGBM(texture2D(uIndirectLM, vUv), uRgbMaxRange) * uGiBounce * 0.88;

        vec3 toLamp = uDynLampPos - vWorldPos;
        float dL = length(toLamp);
        vec3 lDir = toLamp / max(dL, 0.001);
        vec3 dynDirect = uDynLampColor * (max(0.0, dot(N, lDir)) / (dL * dL + 0.65));

        vec3 totalIrr = (directIrr + indirectIrr) * uMoodTint + dynDirect;

        float NoV = clamp(dot(N, V), 0.001, 1.0);
        float fT = clamp(1.0 - NoV, 0.0, 1.0);
        float f2 = fT * fT;
        vec3 F = vec3(0.045) + 0.955 * (f2 * f2 * fT);
        F *= clamp(1.0 - rough * 0.8, 0.0, 1.0);

        vec3 R = reflect(-V, N);
        vec3 refl = mix(vec3(0.12, 0.11, 0.09), vec3(0.48, 0.39, 0.28), max(0.0, R.y)) * (0.35 + 0.65 * uGiBounce);
        if (R.x < -0.1) refl += vec3(0.85, 0.62, 0.36) * max(0.0, -R.x) * uMoodTint;

        vec3 H = normalize(lDir + V + vec3(1e-6));
        float spec = pow(max(0.0001, dot(N, H)), mix(140.0, 12.0, rough)) * max(0.0, 1.0 - rough) / (dL * dL + 0.65);

        vec3 color = (1.0 - F) * tex * totalIrr
                   + F * refl * pow(max(0.0001, 1.0 - rough), 2.0) * 0.9
                   + uDynLampColor * spec * 0.38;
        gl_FragColor = vec4(clamp(color, vec3(0.0), vec3(10.0)), 1.0);
      }
    `,
  });
}

/**
 * Soft Volumetric Golden-Hour God Ray Shader (streaming through the arched windows).
 */
export function createGodRayMaterial(sharedUniforms) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: sharedUniforms.uTime,
      uMoodTint: sharedUniforms.uMoodTint,
      uShaftIntensity: sharedUniforms.uShaftIntensity,
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uTime;
      uniform vec3 uMoodTint;
      uniform float uShaftIntensity;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vWorldPos;

      void main() {
        vec3 V = normalize(cameraPosition - vWorldPos + vec3(1e-6));
        // Soft grazing angle fade (NaN-safe!)
        float edgeFade = pow(max(0.0001, abs(dot(normalize(vNormal), V))), 1.35);
        float lenFade = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
        float sideFade = smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.75, vUv.x);
        float wisp = 0.72 + 0.28 * sin(vUv.x * 11.0 + uTime * 0.22 + vWorldPos.z * 2.1)
                           * cos(vUv.y * 7.0 - uTime * 0.14);
        float alpha = clamp(edgeFade * lenFade * sideFade * wisp * 0.085 * uShaftIntensity, 0.0, 0.5);
        vec3 col = vec3(1.0, 0.78, 0.46) * uMoodTint;
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
  });
}
