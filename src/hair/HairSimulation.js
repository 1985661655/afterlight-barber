import * as THREE from 'three';
import { HAIR_PALETTES } from './HairPalettes.js';

/**
 * Anatomical hair zones calibrated across our 3 unified CC0 open-eyed head models
 * (female_paris.glb, female_amara.glb, male_classic.glb).
 * All 3 normalized GLBs face +Z with:
 *   Top Crown: Y ≈ +0.94..+0.95
 *   Forehead hairline: Y ≈ +0.52, Z > +0.20
 *   Open Eyes: |X| ≈ 0.11..0.33, Y ≈ +0.16..+0.31, Z > +0.34  (STRICTLY EXCLUDED)
 *   Nose tip:  X ≈ 0, Y ≈ -0.02..+0.10, Z ≈ +0.66             (STRICTLY EXCLUDED)
 *   Ears:      |X| > 0.41, Y ≈ -0.06..+0.36, Z ∈ [-0.24,+0.16](STRICTLY EXCLUDED)
 *   Mouth:     |X| < 0.22, Y ∈ [-0.25,-0.05], Z > +0.40       (STRICTLY EXCLUDED)
 *   Chin:      Y ≈ -0.38, Z ≈ +0.50
 */
export const ZONES = {
  CROWN: 0,
  FRINGE: 1,
  LEFT_SIDE: 2,
  RIGHT_SIDE: 3,
  BACK_NAPE: 4,
  SIDEBURNS: 5,
  BEARD: 6,
};

/**
 * Classifies a point (x, y, z) on the normalized CC0 head geometry into hair zone, density & max length.
 */
function classifyHeadPoint(x, y, z, nx, ny, nz, gender = 'female', hasBeard = false) {
  const ax = Math.abs(x);

  // Exclude neck & shoulders cleanly
  if (y < -0.44) return null;

  // Strictly exclude open eyes, brows, nose bridge, and cheeks so eyes stay crystal-clear & expressive!
  if (z > 0.28 && y > -0.06 && y < 0.49) return null;
  if (z > 0.36 && ax < 0.36 && y > 0.10 && y < 0.50) return null;

  // Strictly exclude protruding ears (pinnae) so hair tucks cleanly over & behind the ears!
  if (ax > 0.41 && y > -0.07 && y < 0.37 && z > -0.24 && z < 0.16) return null;

  const isFemale = gender === 'female';

  // 1. SCALP HAIRLINE CURVE
  const foreheadLine = (isFemale ? 0.575 : 0.575) + Math.min(ax, 0.26) * 0.05 - Math.pow(Math.max(0, ax - 0.25), 2.0) * 0.36;
  const isCrown = y >= 0.64 && z > -0.62 && z < 0.52;
  const isFringe = y >= foreheadLine && y < 0.66 && z >= 0.14 && ny > -0.15;

  const earArchY = 0.28 + Math.exp(-Math.pow((z + 0.04) / 0.17, 2.0)) * 0.14;
  const isSide = ax >= 0.24 && z >= -0.26 && z < 0.28 && y >= earArchY && y < 0.66;

  const napeFloor = (isFemale ? -0.28 : -0.31) + Math.max(0, ax - 0.26) * 0.48;
  const isBack = z < -0.12 && y >= napeFloor && ny > -0.62;

  const isSideburn =
    !isFemale &&
    ax >= 0.33 &&
    ax <= 0.46 &&
    z >= 0.07 &&
    z <= 0.26 &&
    y >= -0.02 &&
    y < earArchY + 0.04;

  if (isCrown) {
    return {
      zone: ZONES.CROWN,
      density: 1.0,
      maxPhysicalLen: isFemale ? 0.230 : 0.070,
    };
  }
  if (isFringe) {
    const templeWeight = THREE.MathUtils.smoothstep(ax, 0.05, 0.34);
    return {
      zone: ZONES.FRINGE,
      density: isFemale ? 0.96 : 0.96,
      maxPhysicalLen: isFemale ? 0.175 + templeWeight * 0.055 : 0.056,
    };
  }
  if (isSide) {
    return {
      zone: x < 0 ? ZONES.LEFT_SIDE : ZONES.RIGHT_SIDE,
      density: 0.96,
      maxPhysicalLen: isFemale ? 0.220 : 0.050,
    };
  }
  if (isSideburn) {
    return {
      zone: ZONES.SIDEBURNS,
      density: 0.84,
      maxPhysicalLen: 0.022,
    };
  }
  if (isBack) {
    const napeFade = THREE.MathUtils.clamp((y - napeFloor) / 0.16, 0.42, 1.0);
    return {
      zone: ZONES.BACK_NAPE,
      density: 0.98 * napeFade,
      maxPhysicalLen: isFemale ? 0.230 : 0.055,
    };
  }

  // 2. MALE BEARD & MUSTACHE (sleek close-hugging jaw/chin trim, only on male models!)
  if (hasBeard) {
    const inMouth = y > -0.23 && y < -0.055 && ax < 0.22 && z > 0.38;
    const isMustache = y >= -0.055 && y <= 0.020 && ax < 0.20 && z > 0.44 && !inMouth;
    const cheekLine = -0.11 + Math.max(0, ax - 0.21) * 0.42;
    const isJawBeard =
      !inMouth &&
      z > 0.08 &&
      y >= -0.40 &&
      y <= cheekLine &&
      (y > -0.34 || z > 0.20) &&
      ny > -0.80;

    if (isMustache) {
      return { zone: ZONES.BEARD, density: 0.82, maxPhysicalLen: 0.013 };
    }
    if (isJawBeard) {
      return { zone: ZONES.BEARD, density: 0.88, maxPhysicalLen: 0.019 };
    }
  }

  return null;
}

/**
 * Computes a smooth C1 continuous hair growth tangent field across the head.
 * Uses a natural Parisian 7:3 side sweep for females with ZERO bald triangle gap and clear open eyes,
 * and an authentic swept-up pompadour/crop flow for males!
 */
function computeAnatomicalFlow(pos, normal, zone, gender = 'female') {
  const flow = new THREE.Vector3();
  const isFemale = gender === 'female';

  if (zone === ZONES.BEARD || zone === ZONES.SIDEBURNS) {
    // Sleek close jaw-hugging downward beard flow
    flow.set(pos.x * 0.08, -0.98, 0.06);
  } else if (isFemale) {
    // Perfectly aligned Parisian parting axis (x = 0.0) matching vertex shader fSideSgn!
    const sideDir = pos.x >= 0.0 ? 1.0 : -1.0;

    // Sleek downward drape curving gently behind cheeks & ears
    const sideSweepX = pos.z > 0.0 ? sideDir * 0.72 : pos.x * 0.16;
    const backSweepZ = pos.z > 0.04 ? -0.78 : pos.z < -0.12 ? -0.18 : -0.38;
    const downFlow = new THREE.Vector3(sideSweepX, -0.88, backSweepZ).normalize();

    // Crown flows softly back & sideways with smooth root coverage
    const crownFlow = new THREE.Vector3(sideDir * 0.75, -0.26, -0.68).normalize();
    const crownT = THREE.MathUtils.smoothstep(pos.y, 0.58, 0.88);
    flow.copy(downFlow).lerp(crownFlow, crownT);

    // Forehead hairline sweeps gracefully back toward the temples (ZERO strands dropping across eyes!)
    const fringeT = THREE.MathUtils.smoothstep(pos.z, 0.12, 0.40) * THREE.MathUtils.smoothstep(pos.y, 0.54, 0.74);
    if (fringeT > 0.001) {
      const templeSweep = new THREE.Vector3(sideDir * 0.92, -0.05, -0.62).normalize();
      flow.lerp(templeSweep, fringeT * 0.92);
    }
  } else {
    // Male natural crown whorl + lifted side-swept forehead crop (eyes stay 100% clear!)
    const downFlow = new THREE.Vector3(pos.x * 0.16, -0.95, pos.z < 0 ? -0.20 : -0.16).normalize();
    const dx = pos.x - 0.05;
    const dz = pos.z + 0.14;
    const radial = new THREE.Vector3(dx, -0.18, dz);
    if (radial.lengthSq() < 1e-4) radial.set(0.2, -0.2, 0.8);
    radial.normalize();
    const crownFlow = radial.clone().add(new THREE.Vector3(0.45, 0.18, 0.12)).normalize();

    const crownT = THREE.MathUtils.smoothstep(pos.y, 0.52, 0.82);
    flow.copy(downFlow).lerp(crownFlow, crownT);

    const fringeT = THREE.MathUtils.smoothstep(pos.z, 0.18, 0.46) * THREE.MathUtils.smoothstep(pos.y, 0.52, 0.70);
    if (fringeT > 0.001) {
      // Gently swept up and to the right above the browline!
      const fringeFlow = new THREE.Vector3(0.82, 0.42, -0.18).normalize();
      flow.lerp(fringeFlow, fringeT * 0.88);
    }
  }

  flow.addScaledVector(normal, -flow.dot(normal));
  if (flow.lengthSq() < 1e-5) flow.set(0, -1, 0);
  flow.normalize();
  return flow;
}

/**
 * Builds a silky 7-segment curved tapered ribbon strand blade geometry so 3D helical waves & wool-curls
 * bend smoothly without faceted kinks!
 */
function createStrandBladeGeometry() {
  const segs = 7;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const halfW = (1.0 - Math.pow(t, 1.55)) * 0.5 + 0.045 * (1.0 - t);
    positions.push(-halfW, t, 0);
    positions.push(halfW, t, 0);
    uvs.push(0, t);
    uvs.push(1, t);

    if (i < segs) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Full-Service 4-Stage GPU Hair Physics Engine (洗 · 剪 · 染 · 烫):
 * - 18,000 (13,000 on mobile) 7-segment GPU-instanced Kajiya-Kay anisotropic hair ribbons
 * - Multi-model open-eyed Female & Male dynamic head resampling + GPU head-collision drape pushout
 * - Stage 1 (Wash): Shampoo iridescent foam + 3D soap bubbles + Chrome shower water streams + Localized ionic hairdryer
 * - Stage 2 (Cut): GoldFX Clipper (#0-#5), Japanese Shears, Chrome Safety Razor, Shaving Lather + Dyed 3D falling clippings!
 * - Stage 3 (Dye): Real-time per-strand 3D pigment painting (`aDye`) + 1-tap Full-Head / Parisian Ombré modes!
 * - Stage 4 (Perm): Real-time per-strand 3D helical wave & wool-curl physics (`aCurl`) + Ionic Straightener + Rising steam!
 * - Strictly localized combing (NO global head sway!) & spatially attenuated hairdryer airstream!
 * - 100% Apple Silicon Metal WebGL2 NaN-safe!
 */
export class HairSimulation {
  constructor(clientHead, worldRoot, sharedUniforms) {
    this.head = clientHead;
    this.worldRoot = worldRoot;
    this.sharedUniforms = sharedUniforms;

    const isMobile = typeof window !== 'undefined' && window.innerWidth < 820;
    this.strandCount = isMobile ? 13000 : 18000;
    this.strands = [];
    this.instancedMesh = null;
    this.material = null;
    this.builtModelId = null;

    // GPU Dynamic Instance Attributes
    this.aRootPos = null;
    this.aRootNorm = null;
    this.aFlowDir = null;
    this.aParams = null; // (physLen, width, seed, wetness)
    this.aState = null;  // (combX, combZ, foamAmt, guideExcess)
    this.aDye = null;    // (dyeR, dyeG, dyeB, dyeStrength) — Linear RGB!
    this.aCurl = null;   // (curlAmp, curlFreq, cleanRatio, greaseAmt)

    // 3D Spatial Hash Grid in normalized raw CC0 head space
    this.gridDim = 16;
    this.gridMin = new THREE.Vector3(-0.95, -0.55, -0.85);
    this.gridMax = new THREE.Vector3(0.95, 1.05, 0.85);
    this.gridBuckets = [];

    // Undo history (stores full cut + dye + curl snapshots!)
    this.undoStack = [];

    this.paletteKey = 'Parisian Chestnut';
    this.activeClient = null;
    this.activeDyeHex = '#d87a8c';
    this.activeDyeLinear = new THREE.Color('#d87a8c').convertSRGBToLinear();

    this.hairUniforms = {
      uTipColor: { value: new THREE.Color('#563824').convertSRGBToLinear() },
      uRootColor: { value: new THREE.Color('#25150b').convertSRGBToLinear() },
      uSpecTint: { value: new THREE.Color('#dfb086').convertSRGBToLinear() },
      uSeedVar: { value: 0.34 },
      uRoughness: { value: 0.46 },
      uHeadScaleVec: { value: new THREE.Vector3(0.172, 0.172, 0.172) },
      uHeadYOffset: { value: 0.045 },
      uIsFemale: { value: 1.0 },
      uTime: sharedUniforms.uTime,
      // Spatially localized hairdryer wind (ONLY blows strands inside uWindRadius of uWindOrigin!)
      uWindVec: { value: new THREE.Vector3(0, 0, 0) },
      uWindOrigin: { value: new THREE.Vector3(0, 0, 0) },
      uWindRadius: { value: 0.14 },
      uSunDir: sharedUniforms.uSunDir,
      uSunColor: sharedUniforms.uSunColor,
      uProbeCube: sharedUniforms.uProbeCube,
      uDynLampPos: sharedUniforms.uDynLampPos,
      uDynLampColor: sharedUniforms.uDynLampColor,
      uGuideVisible: sharedUniforms.uGuideVisible,
    };

    // Physical 3D Cut Hair Clippings (per-instance dyed color!)
    this.maxClippings = isMobile ? 1400 : 2400;
    this.clipCursor = 0;
    this.clipMesh = null;
    this.clipData = [];
    this.dummyObj = new THREE.Object3D();
    this.tmpColor = new THREE.Color();

    // Multi-FX Particle Pool: Soap Bubbles, Shower Water Streams, Thermal Steam Wisps, Dye Sparkles!
    this.maxParticles = isMobile ? 280 : 480;
    this.fxCursor = 0;
    this.fxPoints = null;
    this.fxPos = new Float32Array(this.maxParticles * 3);
    this.fxVel = new Float32Array(this.maxParticles * 3);
    this.fxLife = new Float32Array(this.maxParticles);
    this.fxGrav = new Float32Array(this.maxParticles); // positive=water drops, negative=rising bubbles/steam!
    this.fxColor = new Float32Array(this.maxParticles * 3);
  }

  init() {
    this._buildInstancedHairMesh();
    this._buildCutHairClippings();
    this._buildFxParticles();
    this.rebuildForCurrentHead();
    this.setPalette(this.paletteKey);
  }

  /**
   * Re-samples all 18,000 strands cleanly onto whichever female or male CC0 head model is currently active!
   */
  rebuildForCurrentHead() {
    this._syncHeadTransformUniforms();
    this._sampleStrandsFromHeadMesh();
    this._buildSpatialGrid();
    this._uploadStaticRootAttributes();
    this.builtModelId = this.head.activeModelId;
  }

  _syncHeadTransformUniforms() {
    if (!this.head || !this.head.headMesh) return;
    this.hairUniforms.uHeadScaleVec.value.copy(this.head.headMesh.scale);
    this.hairUniforms.uHeadYOffset.value = this.head.headMesh.position.y;
    this.hairUniforms.uIsFemale.value = this.head.activeProfile.gender === 'female' ? 1.0 : 0.0;
  }

  _sampleStrandsFromHeadMesh() {
    const geo = this.head.headGeometry;
    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    const uv = geo.attributes.uv;
    const idx = geo.index;
    const gender = this.head.activeProfile.gender;
    const hasBeard = this.head.activeProfile.hasBeard;

    const triCount = idx ? idx.count / 3 : pos.count / 3;
    const validTris = [];
    let totalWeight = 0;

    const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3();
    const nA = new THREE.Vector3(), nB = new THREE.Vector3(), nC = new THREE.Vector3();
    const uvA = new THREE.Vector2(), uvB = new THREE.Vector2(), uvC = new THREE.Vector2();
    const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), crossV = new THREE.Vector3();
    const mid = new THREE.Vector3(), midN = new THREE.Vector3();

    for (let t = 0; t < triCount; t++) {
      const i0 = idx ? idx.getX(t * 3) : t * 3;
      const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;

      vA.fromBufferAttribute(pos, i0);
      vB.fromBufferAttribute(pos, i1);
      vC.fromBufferAttribute(pos, i2);
      nA.fromBufferAttribute(norm, i0);
      nB.fromBufferAttribute(norm, i1);
      nC.fromBufferAttribute(norm, i2);

      mid.copy(vA).add(vB).add(vC).multiplyScalar(1 / 3);
      midN.copy(nA).add(nB).add(nC).normalize();

      const info = classifyHeadPoint(mid.x, mid.y, mid.z, midN.x, midN.y, midN.z, gender, hasBeard);
      if (!info) continue;

      e1.subVectors(vB, vA);
      e2.subVectors(vC, vA);
      const area = crossV.crossVectors(e1, e2).length() * 0.5;
      const w = area * info.density;
      if (w <= 1e-8) continue;

      totalWeight += w;
      validTris.push({ i0, i1, i2, cumWeight: totalWeight, info });
    }

    let seed = 5192026;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const pickTri = (r) => {
      const target = r * totalWeight;
      let lo = 0, hi = validTris.length - 1;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (validTris[m].cumWeight < target) lo = m + 1;
        else hi = m;
      }
      return validTris[lo];
    };

    const isFemale = gender === 'female';
    this.strands = [];
    for (let i = 0; i < this.strandCount; i++) {
      const tri = pickTri(rand());
      let r1 = rand(), r2 = rand();
      if (r1 + r2 > 1) { r1 = 1 - r1; r2 = 1 - r2; }
      const r0 = 1 - r1 - r2;

      vA.fromBufferAttribute(pos, tri.i0);
      vB.fromBufferAttribute(pos, tri.i1);
      vC.fromBufferAttribute(pos, tri.i2);
      const p = new THREE.Vector3()
        .addScaledVector(vA, r0)
        .addScaledVector(vB, r1)
        .addScaledVector(vC, r2);

      nA.fromBufferAttribute(norm, tri.i0);
      nB.fromBufferAttribute(norm, tri.i1);
      nC.fromBufferAttribute(norm, tri.i2);
      const n = new THREE.Vector3()
        .addScaledVector(nA, r0)
        .addScaledVector(nB, r1)
        .addScaledVector(nC, r2)
        .normalize();

      uvA.fromBufferAttribute(uv, tri.i0);
      uvB.fromBufferAttribute(uv, tri.i1);
      uvC.fromBufferAttribute(uv, tri.i2);
      const sUv = new THREE.Vector2()
        .addScaledVector(uvA, r0)
        .addScaledVector(uvB, r1)
        .addScaledVector(uvC, r2);

      const exactInfo = classifyHeadPoint(p.x, p.y, p.z, n.x, n.y, n.z, gender, hasBeard) || tri.info;
      const flow = computeAnatomicalFlow(p, n, exactInfo.zone, gender);

      const isBeard = exactInfo.zone === ZONES.BEARD;
      const baseWidth = isBeard ? 0.0022 : isFemale ? 0.0044 : 0.0033;
      const thickness = baseWidth * (0.76 + rand() * 0.56);

      this.strands.push({
        idx: i,
        pos: p,
        norm: n,
        flow,
        uv: sUv,
        zone: exactInfo.zone,
        maxPhysLen: exactInfo.maxPhysicalLen * (0.86 + rand() * 0.28),
        length: 0.85,
        targetLength: 0.85,
        thickness,
        seed: rand(),
        wetness: 0.0,
        foam: 0.0,
        combX: 0.0,
        combZ: 0.0,
        velX: 0.0,
        velZ: 0.0,
        dispX: 0.0,
        dispZ: 0.0,
        // Stage 3: Live per-strand Dye pigment (linear RGB + strength 0..1)
        dyeR: 0.0,
        dyeG: 0.0,
        dyeB: 0.0,
        dyeStrength: 0.0,
        // Stage 4 & Stage 1: Live per-strand Perm Curl & Wash Cleanliness
        curlAmp: isFemale ? 0.14 : 0.06,
        curlFreq: 2.2,
        cleanRatio: 1.0,
        greaseAmt: 0.0,
        wasShampooed: false,
        isGuideContour: false,
      });
    }
  }

  _hashCell(x, y, z) {
    const D = this.gridDim;
    const gx = Math.max(0, Math.min(D - 1, Math.floor(((x - this.gridMin.x) / (this.gridMax.x - this.gridMin.x)) * D)));
    const gy = Math.max(0, Math.min(D - 1, Math.floor(((y - this.gridMin.y) / (this.gridMax.y - this.gridMin.y)) * D)));
    const gz = Math.max(0, Math.min(D - 1, Math.floor(((z - this.gridMin.z) / (this.gridMax.z - this.gridMin.z)) * D)));
    return gz * D * D + gy * D + gx;
  }

  _buildSpatialGrid() {
    const D = this.gridDim;
    this.gridBuckets = Array.from({ length: D * D * D }, () => []);
    for (let i = 0; i < this.strands.length; i++) {
      const p = this.strands[i].pos;
      this.gridBuckets[this._hashCell(p.x, p.y, p.z)].push(i);
    }
  }

  _forStrandsNear(rawPos, rawRadius, fn) {
    const D = this.gridDim;
    const rx = (rawRadius / (this.gridMax.x - this.gridMin.x)) * D;
    const ry = (rawRadius / (this.gridMax.y - this.gridMin.y)) * D;
    const rz = (rawRadius / (this.gridMax.z - this.gridMin.z)) * D;

    const cx = ((rawPos.x - this.gridMin.x) / (this.gridMax.x - this.gridMin.x)) * D;
    const cy = ((rawPos.y - this.gridMin.y) / (this.gridMax.y - this.gridMin.y)) * D;
    const cz = ((rawPos.z - this.gridMin.z) / (this.gridMax.z - this.gridMin.z)) * D;

    const x0 = Math.max(0, Math.floor(cx - rx - 1)), x1 = Math.min(D - 1, Math.ceil(cx + rx + 1));
    const y0 = Math.max(0, Math.floor(cy - ry - 1)), y1 = Math.min(D - 1, Math.ceil(cy + ry + 1));
    const z0 = Math.max(0, Math.floor(cz - rz - 1)), z1 = Math.min(D - 1, Math.ceil(cz + rz + 1));
    const r2 = rawRadius * rawRadius;

    for (let gz = z0; gz <= z1; gz++) {
      for (let gy = y0; gy <= y1; gy++) {
        for (let gx = x0; gx <= x1; gx++) {
          const bucket = this.gridBuckets[gz * D * D + gy * D + gx];
          for (let k = 0; k < bucket.length; k++) {
            const s = this.strands[bucket[k]];
            const dx = s.pos.x - rawPos.x;
            const dy = s.pos.y - rawPos.y;
            const dz = s.pos.z - rawPos.z;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 <= r2) {
              fn(s, Math.sqrt(d2));
            }
          }
        }
      }
    }
  }

  _uploadStaticRootAttributes() {
    const rp = this.aRootPos.array;
    const rn = this.aRootNorm.array;
    const fd = this.aFlowDir.array;
    const pa = this.aParams.array;

    for (let i = 0; i < this.strands.length; i++) {
      const s = this.strands[i];
      rp[i * 3 + 0] = s.pos.x;
      rp[i * 3 + 1] = s.pos.y;
      rp[i * 3 + 2] = s.pos.z;

      rn[i * 3 + 0] = s.norm.x;
      rn[i * 3 + 1] = s.norm.y;
      rn[i * 3 + 2] = s.norm.z;

      fd[i * 3 + 0] = s.flow.x;
      fd[i * 3 + 1] = s.flow.y;
      fd[i * 3 + 2] = s.flow.z;

      pa[i * 4 + 1] = s.thickness;
      pa[i * 4 + 2] = s.seed;
    }

    this.aRootPos.needsUpdate = true;
    this.aRootNorm.needsUpdate = true;
    this.aFlowDir.needsUpdate = true;
    this.aParams.needsUpdate = true;
    this._syncAllStrandBuffers();
  }

  _buildInstancedHairMesh() {
    const baseGeo = createStrandBladeGeometry();
    const instGeo = new THREE.InstancedBufferGeometry();
    instGeo.index = baseGeo.index;
    instGeo.attributes.position = baseGeo.attributes.position;
    instGeo.attributes.uv = baseGeo.attributes.uv;
    instGeo.instanceCount = this.strandCount;

    this.aRootPos = new THREE.InstancedBufferAttribute(new Float32Array(this.strandCount * 3), 3);
    this.aRootNorm = new THREE.InstancedBufferAttribute(new Float32Array(this.strandCount * 3), 3);
    this.aFlowDir = new THREE.InstancedBufferAttribute(new Float32Array(this.strandCount * 3), 3);

    this.aParams = new THREE.InstancedBufferAttribute(new Float32Array(this.strandCount * 4), 4);
    this.aParams.setUsage(THREE.DynamicDrawUsage);

    this.aState = new THREE.InstancedBufferAttribute(new Float32Array(this.strandCount * 4), 4);
    this.aState.setUsage(THREE.DynamicDrawUsage);

    this.aDye = new THREE.InstancedBufferAttribute(new Float32Array(this.strandCount * 4), 4);
    this.aDye.setUsage(THREE.DynamicDrawUsage);

    this.aCurl = new THREE.InstancedBufferAttribute(new Float32Array(this.strandCount * 4), 4);
    this.aCurl.setUsage(THREE.DynamicDrawUsage);

    instGeo.setAttribute('aRootPos', this.aRootPos);
    instGeo.setAttribute('aRootNorm', this.aRootNorm);
    instGeo.setAttribute('aFlowDir', this.aFlowDir);
    instGeo.setAttribute('aParams', this.aParams);
    instGeo.setAttribute('aState', this.aState);
    instGeo.setAttribute('aDye', this.aDye);
    instGeo.setAttribute('aCurl', this.aCurl);

    this.material = new THREE.ShaderMaterial({
      uniforms: this.hairUniforms,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec3 aRootPos;
        attribute vec3 aRootNorm;
        attribute vec3 aFlowDir;
        attribute vec4 aParams; // x=physLen, y=width, z=seed, w=wetness
        attribute vec4 aState;  // x=combX, y=combZ, z=foam, w=guideExcess
        attribute vec4 aDye;    // rgb=linear dye pigment, w=dyeStrength (0..1)
        attribute vec4 aCurl;   // x=curlAmp (0..1.1), y=curlFreq (1.5..6.0), z=cleanRatio, w=greaseAmt

        uniform vec3 uHeadScaleVec;
        uniform float uHeadYOffset;
        uniform float uIsFemale;
        uniform float uTime;
        uniform vec3 uWindVec;
        uniform vec3 uWindOrigin;
        uniform float uWindRadius;

        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldTangent;
        varying vec3 vWorldNormal;
        varying float vSeed;
        varying float vWet;
        varying float vFoam;
        varying float vGuideExcess;
        varying vec4 vDye;
        varying float vGrease;
        varying float vCurlAmp;

        vec3 safeNorm(vec3 v, vec3 fb) {
          float l = length(v);
          return l > 1e-4 ? (v / l) : fb;
        }

        void main() {
          float physLen = aParams.x;
          float width = aParams.y;
          vSeed = aParams.z;
          vWet = aParams.w;
          vFoam = aState.z;
          vGuideExcess = aState.w;
          vDye = aDye;
          vGrease = aCurl.w;
          vCurlAmp = aCurl.x;
          vUv = uv;

          if (physLen < 0.0018) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            return;
          }

          float t = position.y; // 0 at root -> 1 at tip
          float side = position.x;

          // Exact root in animGroup local space (matches headMesh scale + yOffset!)
          vec3 rootLocal = aRootPos * uHeadScaleVec + vec3(0.0, uHeadYOffset, 0.0);
          vec3 N = safeNorm(aRootNorm, vec3(0.0, 1.0, 0.0));
          vec3 F = safeNorm(aFlowDir, vec3(0.0, -1.0, 0.0));

          vec3 right = safeNorm(cross(N, F), vec3(1.0, 0.0, 0.0));
          vec3 trueF = safeNorm(cross(right, N), vec3(0.0, -1.0, 0.0));

          // Strictly localized comb direction + spring displacement
          vec3 combDir = safeNorm(trueF + right * aState.x * 1.45 + N * aState.y * 0.65, trueF);

          // Sleek root lift hugging the skull naturally (compact for female silk & male beard!)
          float maleLift = physLen < 0.025 ? 0.14 : 0.42;
          float lift = mix(uIsFemale > 0.5 ? 0.08 : maleLift, 0.04, vWet);
          float droop = (uIsFemale > 0.5 ? 0.84 : 0.44) + 0.30 * vWet;

          // Curled hair naturally shortens slightly along the axis as it coils into 3D ringlets!
          float coilShrink = 1.0 - aCurl.x * 0.20 * (1.0 - vWet * 0.5);
          float effLen = physLen * coilShrink;

          // Compute organic sleek cascading spine
          float curveT = t * t;
          vec3 startDir = safeNorm(N * lift + combDir * (1.0 - lift), combDir);
          vec3 endDir = safeNorm(combDir * 0.34 + vec3(0.0, -droop, 0.0), vec3(0.0, -1.0, 0.0));
          vec3 spineDir = safeNorm(mix(startDir, endDir, smoothstep(0.0, 0.72, t)), endDir);

          // Stage 4: True 3D Helical Perm Wave & Wool-Curl Physics!
          float phase = t * (aCurl.y * 6.28318) + vSeed * 6.28318;
          float curlEnv = smoothstep(0.18, 0.58, t) * (1.0 - vWet * 0.52);
          float baseWobble = (0.0012 + 0.0016 * vSeed) * min(physLen * 6.0, 1.0);
          float permRadius = aCurl.x * mix(0.012, 0.020, clamp(physLen * 4.5, 0.0, 1.0)) * (1.0 + (vSeed - 0.5) * 0.24);
          float spiralR = (baseWobble + permRadius) * curlEnv;

          vec3 curlVec = right * (sin(phase) * spiralR) + N * (cos(phase) * spiralR * 0.62);

          // Spatially localized hairdryer airstream (ONLY moves hair physically inside nozzle radius!)
          float dWind = length(rootLocal - uWindOrigin);
          float windFalloff = smoothstep(uWindRadius, 0.0, dWind);
          vec3 windOffset = uWindVec * (windFalloff * curveT * effLen * 2.1);

          float sway = sin(uTime * 1.9 + vSeed * 25.0 + rootLocal.x * 16.0) * 0.0012 * curveT * min(1.4, physLen * 8.0);

          // Analytic C-infinity Parisian salon blowout drape for female long hair:
          // Identical x=0.0 parting axis as computeAnatomicalFlow -> 100% symmetric, ZERO cheek strands, ZERO forehead gap!
          float fSideSgn = aRootPos.x >= 0.0 ? 1.0 : -1.0;
          float frontMask = uIsFemale * smoothstep(-0.015, 0.055, rootLocal.z) * smoothstep(0.04, 0.11, effLen);
          float scaleX = uHeadScaleVec.x / 0.172;
          float targetTempleX = fSideSgn * max(abs(rootLocal.x) + 0.010 * scaleX, (0.090 + vSeed * 0.014) * scaleX);
          float pullBackZ = -max(0.0, rootLocal.z - 0.008) * 1.12;

          float arcX1 = sin(min(1.0, t * 1.40) * 1.57079);
          float arcZ1 = smoothstep(0.06, 0.65, t);
          float rootArch1 = sin(min(1.0, t * 2.4) * 3.14159) * 0.010 * frontMask;
          vec3 drapeShift1 = vec3(
            (targetTempleX - rootLocal.x) * arcX1 * frontMask * 0.94,
            rootArch1 * 0.55,
            pullBackZ * arcZ1 * frontMask + rootArch1
          );

          vec3 localSpine = rootLocal + spineDir * (effLen * t) + drapeShift1 + curlVec + right * sway + windOffset;

          // Smooth C1 skull-surface riding ONLY on long female hair (starts at t>0.005 so hairline NEVER clips into forehead!)
          if (uIsFemale > 0.5 && physLen > 0.075 && t > 0.005) {
            vec3 headCtr = vec3(0.0, uHeadYOffset + 0.016, 0.006);
            vec3 ellipR = vec3(0.085, 0.112, 0.092) * (uHeadScaleVec / 0.172);
            vec3 rel = localSpine - headCtr;
            vec3 nRel = rel / max(ellipR, vec3(0.01));
            float eDist = length(nRel);
            if (eDist < 1.028) {
              vec3 pushDir = safeNorm(nRel, N);
              float smoothEnv = smoothstep(0.0, 0.06, t);
              localSpine += pushDir * ((1.028 - eDist) * ellipR * smoothEnv);
            }
          }

          // Accurate finite-difference tangent along blowout drape + helix for silky Kajiya-Kay highlights!
          float dtTan = 0.06;
          float t2 = min(1.0, t + dtTan);
          float phase2 = t2 * (aCurl.y * 6.28318) + vSeed * 6.28318;
          vec3 spineDir2 = safeNorm(mix(startDir, endDir, smoothstep(0.0, 0.72, t2)), endDir);
          vec3 curlVec2 = right * (sin(phase2) * spiralR) + N * (cos(phase2) * spiralR * 0.62);
          float arcX2 = sin(min(1.0, t2 * 1.40) * 1.57079);
          float arcZ2 = smoothstep(0.06, 0.65, t2);
          float rootArch2 = sin(min(1.0, t2 * 2.4) * 3.14159) * 0.010 * frontMask;
          vec3 drapeShift2 = vec3(
            (targetTempleX - rootLocal.x) * arcX2 * frontMask * 0.94,
            rootArch2 * 0.55,
            pullBackZ * arcZ2 * frontMask + rootArch2
          );
          vec3 localSpine2 = rootLocal + spineDir2 * (effLen * t2) + drapeShift2 + curlVec2;
          vec3 localTan = safeNorm(localSpine2 - localSpine, spineDir);

          vec4 worldSpine = modelMatrix * vec4(localSpine, 1.0);
          vec3 wTan = safeNorm(mat3(modelMatrix) * localTan, vec3(0.0, -1.0, 0.0));
          vec3 wNorm = safeNorm(mat3(modelMatrix) * N, vec3(0.0, 1.0, 0.0));
          vec3 viewDir = safeNorm(cameraPosition - worldSpine.xyz, vec3(0.0, 0.0, 1.0));
          vec3 altSide = safeNorm(mat3(modelMatrix) * right, vec3(1.0, 0.0, 0.0));
          vec3 ribbonSide = safeNorm(cross(wTan, viewDir), altSide);
          ribbonSide = safeNorm(mix(ribbonSide, altSide, 0.22), altSide);

          float actualWidth = width * mix(1.0, 0.78, vWet) * (1.0 + vFoam * 0.55 + aCurl.x * 0.14);
          vec3 worldPos = worldSpine.xyz + ribbonSide * (side * actualWidth);

          vWorldPos = worldPos;
          vWorldTangent = wTan;
          vec3 faceN = safeNorm(cross(ribbonSide, wTan), wNorm);
          vWorldNormal = safeNorm(mix(wNorm, faceN, 0.45), wNorm);

          gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;

        uniform vec3 uTipColor;
        uniform vec3 uRootColor;
        uniform vec3 uSpecTint;
        uniform float uSeedVar;
        uniform float uRoughness;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uProbeCube[6];
        uniform vec3 uDynLampPos;
        uniform vec3 uDynLampColor;
        uniform float uGuideVisible;

        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldTangent;
        varying vec3 vWorldNormal;
        varying float vSeed;
        varying float vWet;
        varying float vFoam;
        varying float vGuideExcess;
        varying vec4 vDye;
        varying float vGrease;
        varying float vCurlAmp;

        vec3 safeNormF(vec3 v, vec3 fb) {
          float l = length(v);
          return l > 1e-4 ? (v / l) : fb;
        }

        vec3 evalHairProbeCube(vec3 n) {
          vec3 n2 = n * n;
          return n2.x * (n.x > 0.0 ? uProbeCube[0] : uProbeCube[1])
               + n2.y * (n.y > 0.0 ? uProbeCube[2] : uProbeCube[3])
               + n2.z * (n.z > 0.0 ? uProbeCube[4] : uProbeCube[5]);
        }

        // Scheuermann / Kajiya-Kay shifted anisotropic highlight (100% Metal NaN-safe!)
        float kajiyaSpec(vec3 T, vec3 V, vec3 L, float shift, float expPow) {
          vec3 N = safeNormF(vWorldNormal, vec3(0.0, 1.0, 0.0));
          vec3 Ts = safeNormF(T + N * shift, T);
          vec3 H = safeNormF(L + V, vec3(0.0, 1.0, 0.0));
          float dotTH = clamp(dot(Ts, H), -1.0, 1.0);
          float sinTH = sqrt(max(0.0001, 1.0 - dotTH * dotTH));
          float dirAtten = smoothstep(-1.0, 0.0, dotTH);
          return dirAtten * pow(sinTH, expPow);
        }

        void main() {
          float across = abs(vUv.x - 0.5) * 2.0;
          float cylShade = sqrt(max(0.24, 1.0 - across * across * 0.65));

          // Rich sunlit salon root-to-tip melanin gradient + individual fiber variation
          float tipT = smoothstep(0.06, 0.84, vUv.y);
          vec3 natCol = mix(uRootColor * 1.15, uTipColor * 1.25, tipT);
          float seedMul = 1.0 + (vSeed - 0.5) * uSeedVar * 1.5;
          natCol *= max(0.28, seedMul);

          // Stage 3: Live Per-Strand Luxury Hair Dye Blending!
          float dyeAmt = clamp(vDye.w, 0.0, 1.0);
          vec3 dyeRoot = vDye.rgb * 0.46;
          vec3 dyeTip = vDye.rgb * (1.12 + (vSeed - 0.5) * 0.28);
          vec3 dyedCol = mix(dyeRoot, dyeTip, smoothstep(0.05, 0.80, vUv.y));
          vec3 baseCol = mix(natCol, dyedCol, dyeAmt);

          // Subtle unwashed sheen dulling (never muddy dark!) & wet glistening richness
          baseCol *= mix(1.0, 0.90, vGrease * 0.6);
          baseCol *= mix(1.0, 0.68, vWet);

          // Iridescent salon shampoo lather / shaving foam coating!
          float foamMask = smoothstep(0.08, 0.52, vFoam);
          vec3 bubbleTint = vec3(0.95, 0.96, 0.99) + 0.04 * sin(vec3(0.0, 2.1, 4.2) + vUv.y * 18.0 + vSeed * 12.0);
          baseCol = mix(baseCol, bubbleTint, foamMask);

          float rootAO = mix(0.46, 1.0, smoothstep(0.0, 0.42, vUv.y)) * cylShade;

          vec3 T = safeNormF(vWorldTangent, vec3(0.0, -1.0, 0.0));
          vec3 N = safeNormF(vWorldNormal, vec3(0.0, 1.0, 0.0));
          vec3 V = safeNormF(cameraPosition - vWorldPos, vec3(0.0, 0.0, 1.0));
          vec3 L = safeNormF(uSunDir, vec3(-0.7, 0.5, 0.5));

          // Wrapped Kajiya-Kay diffuse (strictly dTL * dTL, ZERO pow(neg, 2.0)!)
          float dTL = clamp(dot(T, L), -1.0, 1.0);
          float sinTL = sqrt(max(0.0, 1.0 - dTL * dTL));
          float diffSun = mix(max(0.0, dot(N, L)), sinTL * 0.84, 0.58);

          float shiftNoise = (vSeed - 0.5) * 0.16;
          float specPow1 = mix(54.0, 118.0, vWet) * mix(1.0, 0.78, vGrease);
          float specPow2 = mix(18.0, 42.0, vWet);
          float spec1 = kajiyaSpec(T, V, L, -0.07 + shiftNoise, specPow1);
          float spec2 = kajiyaSpec(T, V, L,  0.12 + shiftNoise, specPow2);

          vec3 toLamp = uDynLampPos - vWorldPos;
          float dL = length(toLamp);
          vec3 lDir = toLamp / max(dL, 0.001);
          float attenL = 1.0 / (dL * dL + 0.88);
          float diffLamp = (dot(N, lDir) * 0.5 + 0.5) * attenL * 0.68;
          float specLamp = kajiyaSpec(T, V, lDir, -0.06 + shiftNoise, specPow1 * 0.7) * attenL;

          vec3 giIrr = max(evalHairProbeCube(N), vec3(0.0));

          float backScatter = pow(max(0.0001, dot(V, -L)), 3.6) * pow(max(0.0001, vUv.y), 1.5) * (1.0 - foamMask);
          float ndv = clamp(dot(N, V), 0.0, 1.0);
          float fresnelRim = pow(max(0.0001, 1.0 - ndv), 3.2) * (0.24 + 0.76 * vUv.y);

          // Luminous salon silk sheen & vibrant dyed highlight tint!
          vec3 activeSpecTint = mix(uSpecTint, min(vec3(1.0), vDye.rgb * 1.45 + vec3(0.24)), dyeAmt * 0.85);
          float hairAlbedLum = dot(baseCol, vec3(0.3, 0.59, 0.11));
          float gloss = mix(0.52, 0.94, vWet) * mix(1.0, 0.62, vGrease) * (1.0 - foamMask * 0.85);
          vec3 coloredSpec = mix(activeSpecTint, vec3(1.0, 0.96, 0.90), 0.36);

          vec3 col = baseCol * (giIrr * 0.82 + uSunColor * diffSun * 0.72 + uDynLampColor * diffLamp) * rootAO;
          col += uSunColor * (coloredSpec * spec1 * 0.34 + activeSpecTint * spec2 * 0.44) * gloss * (0.35 + 0.65 * vUv.y) * rootAO;
          col += uDynLampColor * coloredSpec * specLamp * gloss * 0.22 * rootAO;
          col += uSunColor * (activeSpecTint * 0.42 + baseCol * 0.58) * (backScatter * 0.30 + fresnelRim * 0.15 * (0.38 + hairAlbedLum));

          // Diegetic Barber Chalk Guide highlight on tips exceeding cut blueprint
          if (uGuideVisible > 0.5 && vGuideExcess > 0.08 && vUv.y > 0.54) {
            float pulse = smoothstep(0.08, 0.36, vGuideExcess) * smoothstep(0.54, 0.98, vUv.y);
            col = mix(col, vec3(1.05, 0.80, 0.34), pulse * 0.48);
          }

          gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(8.0)), 1.0);
        }
      `,
    });

    this.instancedMesh = new THREE.Mesh(instGeo, this.material);
    this.instancedMesh.frustumCulled = false;
    this.instancedMesh.renderOrder = 2;
    this.head.animGroup.add(this.instancedMesh);
  }

  _buildCutHairClippings() {
    const geo = new THREE.PlaneGeometry(0.005, 0.028, 1, 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      pos.setZ(i, Math.abs(y) * 0.22);
    }
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.62,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    this.clipMat = mat;
    this.clipMesh = new THREE.InstancedMesh(geo, mat, this.maxClippings);
    this.clipMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.clipMesh.frustumCulled = false;

    const initColor = new THREE.Color('#563824');
    for (let i = 0; i < this.maxClippings; i++) {
      this.clipData.push({
        active: false,
        settled: false,
        pos: new THREE.Vector3(0, -10, 0),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        angVel: new THREE.Vector3(),
        scale: 1,
      });
      this.dummyObj.position.set(0, -10, 0);
      this.dummyObj.scale.setScalar(0.0001);
      this.dummyObj.updateMatrix();
      this.clipMesh.setMatrixAt(i, this.dummyObj.matrix);
      this.clipMesh.setColorAt(i, initColor);
    }
    this.clipMesh.instanceMatrix.needsUpdate = true;
    if (this.clipMesh.instanceColor) this.clipMesh.instanceColor.needsUpdate = true;
    this.worldRoot.add(this.clipMesh);
  }

  _buildFxParticles() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.fxPos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.fxColor, 3));
    for (let i = 0; i < this.maxParticles; i++) {
      this.fxPos[i * 3 + 1] = -10;
      this.fxLife[i] = 0;
    }

    // Soft glowing circular bubble / droplet / steam wisp sprite
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0.0, 'rgba(255,255,255,0.92)');
    grad.addColorStop(0.55, 'rgba(245,250,255,0.65)');
    grad.addColorStop(0.82, 'rgba(255,255,255,0.28)');
    grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    const spriteTex = new THREE.CanvasTexture(c);

    const mat = new THREE.PointsMaterial({
      size: 0.028,
      map: spriteTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.fxPoints = new THREE.Points(geo, mat);
    this.fxPoints.frustumCulled = false;
    this.worldRoot.add(this.fxPoints);
  }

  setPalette(paletteKey) {
    const p = HAIR_PALETTES[paletteKey] || HAIR_PALETTES['Parisian Chestnut'];
    this.paletteKey = paletteKey;
    this.hairUniforms.uTipColor.value.set(p.tipColor).convertSRGBToLinear();
    this.hairUniforms.uRootColor.value.set(p.rootColor).convertSRGBToLinear();
    this.hairUniforms.uSpecTint.value.set(p.specTint).convertSRGBToLinear();
    this.hairUniforms.uSeedVar.value = p.seedVar;
    this.hairUniforms.uRoughness.value = p.roughness;
  }

  setActiveDyeHex(hex) {
    this.activeDyeHex = hex;
    if (hex) {
      this.activeDyeLinear.set(hex).convertSRGBToLinear();
    }
  }

  clearFxParticles() {
    for (let i = 0; i < this.maxParticles; i++) {
      this.fxLife[i] = 0;
      this.fxPos[i * 3 + 1] = -10;
    }
    if (this.fxPoints) {
      this.fxPoints.geometry.attributes.position.needsUpdate = true;
    }
  }

  /**
   * Resets all strands for the newly loaded Female or Male client (re-sampling mesh if model changed!).
   */
  applyClientStyle(clientConfig) {
    this.activeClient = clientConfig;
    if (this.builtModelId !== this.head.activeModelId) {
      this.rebuildForCurrentHead();
    } else {
      this._syncHeadTransformUniforms();
    }

    this.undoStack = [];
    this.clearClippings();
    this.clearFxParticles();
    this.head.clearOverlay();
    this.setPalette(clientConfig.hairPalette);
    this.head.setSkinTone(clientConfig.skinTone);

    const startFn = clientConfig.startLengthFn;
    const targetFn = clientConfig.targetLengthFn;
    const needsWash = Boolean(clientConfig.goals && clientConfig.goals.wash);
    const startCurlAmp = clientConfig.startCurlAmp ?? (this.head.activeProfile.gender === 'female' ? 0.14 : 0.05);
    const startCurlFreq = clientConfig.startCurlFreq ?? 2.2;

    for (let i = 0; i < this.strands.length; i++) {
      const s = this.strands[i];
      s.length = THREE.MathUtils.clamp(startFn(s), 0, 1);
      s.targetLength = THREE.MathUtils.clamp(targetFn(s), 0, 1);
      s.wetness = 0;
      s.foam = 0;
      s.combX = clientConfig.defaultCombX || 0;
      s.combZ = clientConfig.defaultCombZ || 0;
      s.dispX = 0;
      s.dispZ = 0;
      s.velX = 0;
      s.velZ = 0;
      s.dyeR = 0;
      s.dyeG = 0;
      s.dyeB = 0;
      s.dyeStrength = 0;
      s.curlAmp = startCurlAmp;
      s.curlFreq = startCurlFreq;
      s.greaseAmt = needsWash ? 0.62 : 0.0;
      s.cleanRatio = needsWash ? 0.0 : 1.0;
      s.wasShampooed = !needsWash;
      s.isGuideContour = Boolean(clientConfig.contourFn && clientConfig.contourFn(s));
    }

    this.head.paintChalkGuideFromStrands(this.strands);
    this._syncAllStrandBuffers();
  }

  /**
   * 1-tap salon preset for quick Full-Head Dye or Parisian Ombré / Balayage!
   */
  applyDyePreset(hex, mode = 'full') {
    this.pushUndoSnapshot();
    const isClear = !hex;
    const col = isClear ? null : new THREE.Color(hex).convertSRGBToLinear();

    for (let i = 0; i < this.strands.length; i++) {
      const s = this.strands[i];
      if (s.zone === ZONES.BEARD) continue;
      if (isClear) {
        s.dyeStrength = 0;
      } else if (mode === 'full') {
        s.dyeR = col.r;
        s.dyeG = col.g;
        s.dyeB = col.b;
        s.dyeStrength = 0.96;
      } else if (mode === 'ombre') {
        // Parisian Balayage: ribbon highlights on lower sides, back & sunlit crown strands!
        const ribbon = Math.sin(s.pos.x * 28.0 + s.pos.z * 22.0) * 0.5 + 0.5;
        const lowerBias = THREE.MathUtils.clamp((0.72 - s.pos.y) * 1.4, 0.25, 1.0);
        const amt = THREE.MathUtils.clamp(ribbon * 0.65 + lowerBias * 0.55, 0, 0.96);
        if (amt > 0.35) {
          s.dyeR = col.r;
          s.dyeG = col.g;
          s.dyeB = col.b;
          s.dyeStrength = amt;
        }
      }
    }
    this._syncAllStrandBuffers();
  }

  /**
   * Quick length preset for Free Studio (long / medium / short)
   */
  setStudioLengthPreset(preset = 'long') {
    this.pushUndoSnapshot();
    const map = { long: 0.96, medium: 0.62, short: 0.26 };
    const val = map[preset] ?? 0.96;
    for (let i = 0; i < this.strands.length; i++) {
      const s = this.strands[i];
      s.length = s.zone === ZONES.BEARD ? (preset === 'long' ? 0.65 : 0.0) : val;
      s.foam = 0;
      s.wetness = 0;
    }
    this.head.clearOverlay();
    this._syncAllStrandBuffers();
  }

  regrowAll() {
    this.pushUndoSnapshot();
    for (let i = 0; i < this.strands.length; i++) {
      const s = this.strands[i];
      s.length = Math.min(1.0, Math.max(s.length, 0.92));
      s.wetness = 0;
      s.foam = 0;
      s.curlAmp = this.head.activeProfile.gender === 'female' ? 0.14 : 0.05;
      s.curlFreq = 2.2;
      s.dyeStrength = 0;
    }
    this.head.clearOverlay();
    this.head.paintChalkGuideFromStrands(this.strands);
    this._syncAllStrandBuffers();
  }

  clearClippings() {
    for (let i = 0; i < this.maxClippings; i++) {
      this.clipData[i].active = false;
      this.clipData[i].settled = false;
      this.dummyObj.position.set(0, -10, 0);
      this.dummyObj.scale.setScalar(0.0001);
      this.dummyObj.updateMatrix();
      this.clipMesh.setMatrixAt(i, this.dummyObj.matrix);
    }
    this.clipMesh.instanceMatrix.needsUpdate = true;
  }

  pushUndoSnapshot() {
    const N = this.strands.length;
    const snap = {
      len: new Float32Array(N),
      dyeR: new Float32Array(N),
      dyeG: new Float32Array(N),
      dyeB: new Float32Array(N),
      dyeS: new Float32Array(N),
      cAmp: new Float32Array(N),
      cFreq: new Float32Array(N),
    };
    for (let i = 0; i < N; i++) {
      const s = this.strands[i];
      snap.len[i] = s.length;
      snap.dyeR[i] = s.dyeR;
      snap.dyeG[i] = s.dyeG;
      snap.dyeB[i] = s.dyeB;
      snap.dyeS[i] = s.dyeStrength;
      snap.cAmp[i] = s.curlAmp;
      snap.cFreq[i] = s.curlFreq;
    }
    this.undoStack.push(snap);
    if (this.undoStack.length > 16) this.undoStack.shift();
  }

  undo() {
    if (!this.undoStack.length) return false;
    const snap = this.undoStack.pop();
    if (snap.len.length !== this.strands.length) return false;
    for (let i = 0; i < this.strands.length; i++) {
      const s = this.strands[i];
      s.length = snap.len[i];
      s.dyeR = snap.dyeR[i];
      s.dyeG = snap.dyeG[i];
      s.dyeB = snap.dyeB[i];
      s.dyeStrength = snap.dyeS[i];
      s.curlAmp = snap.cAmp[i];
      s.curlFreq = snap.cFreq[i];
    }
    this._syncAllStrandBuffers();
    return true;
  }

  _syncAllStrandBuffers() {
    const pArr = this.aParams.array;
    const sArr = this.aState.array;
    const dArr = this.aDye.array;
    const cArr = this.aCurl.array;

    for (let i = 0; i < this.strands.length; i++) {
      const s = this.strands[i];
      pArr[i * 4 + 0] = s.length * s.maxPhysLen;
      pArr[i * 4 + 3] = s.wetness;

      sArr[i * 4 + 0] = s.combX + s.dispX;
      sArr[i * 4 + 1] = s.combZ + s.dispZ;
      sArr[i * 4 + 2] = s.foam;
      sArr[i * 4 + 3] = Math.max(0, s.length - s.targetLength);

      dArr[i * 4 + 0] = s.dyeR;
      dArr[i * 4 + 1] = s.dyeG;
      dArr[i * 4 + 2] = s.dyeB;
      dArr[i * 4 + 3] = s.dyeStrength;

      cArr[i * 4 + 0] = s.curlAmp;
      cArr[i * 4 + 1] = s.curlFreq;
      cArr[i * 4 + 2] = s.cleanRatio;
      cArr[i * 4 + 3] = s.greaseAmt;
    }

    this.aParams.needsUpdate = true;
    this.aState.needsUpdate = true;
    this.aDye.needsUpdate = true;
    this.aCurl.needsUpdate = true;
  }

  _spawnClipping(worldPos, worldNormal, cutAmount, strand) {
    const idx = this.clipCursor;
    const c = this.clipData[idx];
    this.clipCursor = (this.clipCursor + 1) % this.maxClippings;
    c.active = true;
    c.settled = false;
    c.pos.copy(worldPos).addScaledVector(worldNormal, 0.008);
    c.vel.copy(worldNormal).multiplyScalar(0.28 + Math.random() * 0.42);
    c.vel.x += (Math.random() - 0.5) * 0.34;
    c.vel.y += 0.14 + Math.random() * 0.24;
    c.vel.z += (Math.random() - 0.5) * 0.34;
    c.rot.set(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28);
    c.angVel.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
    c.scale = THREE.MathUtils.clamp(0.45 + cutAmount * 2.2, 0.4, 1.85);

    // Falling clippings inherit each cut strand's live dyed color!
    const baseLinear = this.hairUniforms.uTipColor.value;
    if (strand && strand.dyeStrength > 0.05) {
      const k = strand.dyeStrength;
      this.tmpColor.setRGB(
        baseLinear.r * (1 - k) + strand.dyeR * k,
        baseLinear.g * (1 - k) + strand.dyeG * k,
        baseLinear.b * (1 - k) + strand.dyeB * k
      );
    } else {
      this.tmpColor.copy(baseLinear);
    }
    this.clipMesh.setColorAt(idx, this.tmpColor);
    if (this.clipMesh.instanceColor) this.clipMesh.instanceColor.needsUpdate = true;
  }

  /**
   * Spawns rich 3D visual effects: 'bubble' (shampoo suds), 'shower' (water streams),
   * 'steam' (hot curling/flat iron wisps), 'mist' (water mister), 'dye' (tinted pigment shimmer)!
   */
  spawnFx(type, worldPos, worldNormal, count = 8, tintColor = null) {
    for (let k = 0; k < count; k++) {
      const i = this.fxCursor;
      this.fxCursor = (this.fxCursor + 1) % this.maxParticles;

      this.fxPos[i * 3 + 0] = worldPos.x + (Math.random() - 0.5) * 0.04;
      this.fxPos[i * 3 + 1] = worldPos.y + (Math.random() - 0.5) * 0.04;
      this.fxPos[i * 3 + 2] = worldPos.z + (Math.random() - 0.5) * 0.04;

      if (type === 'bubble') {
        // Rising iridescent soap bubbles!
        this.fxVel[i * 3 + 0] = worldNormal.x * 0.08 + (Math.random() - 0.5) * 0.16;
        this.fxVel[i * 3 + 1] = 0.14 + Math.random() * 0.18;
        this.fxVel[i * 3 + 2] = worldNormal.z * 0.08 + (Math.random() - 0.5) * 0.16;
        this.fxGrav[i] = -0.18; // Floats upward!
        this.fxLife[i] = 0.55 + Math.random() * 0.55;
        const irid = Math.random();
        this.fxColor[i * 3 + 0] = irid < 0.33 ? 1.0 : 0.86;
        this.fxColor[i * 3 + 1] = irid < 0.66 ? 0.96 : 0.90;
        this.fxColor[i * 3 + 2] = 1.0;
      } else if (type === 'shower') {
        // Sparkling cascading shower rinse stream!
        this.fxPos[i * 3 + 0] += worldNormal.x * 0.055;
        this.fxPos[i * 3 + 1] += worldNormal.y * 0.055;
        this.fxPos[i * 3 + 2] += worldNormal.z * 0.055;
        this.fxVel[i * 3 + 0] = -worldNormal.x * 0.42 + (Math.random() - 0.5) * 0.22;
        this.fxVel[i * 3 + 1] = -worldNormal.y * 0.38 - 0.18 + (Math.random() - 0.5) * 0.15;
        this.fxVel[i * 3 + 2] = -worldNormal.z * 0.42 + (Math.random() - 0.5) * 0.22;
        this.fxGrav[i] = 2.6; // Real water droplet gravity!
        this.fxLife[i] = 0.26 + Math.random() * 0.26;
        this.fxColor[i * 3 + 0] = 0.78;
        this.fxColor[i * 3 + 1] = 0.92;
        this.fxColor[i * 3 + 2] = 1.0;
      } else if (type === 'steam') {
        // Soft thermal ceramic curling / flat-iron steam wisps!
        this.fxVel[i * 3 + 0] = worldNormal.x * 0.06 + (Math.random() - 0.5) * 0.10;
        this.fxVel[i * 3 + 1] = 0.22 + Math.random() * 0.20;
        this.fxVel[i * 3 + 2] = worldNormal.z * 0.06 + (Math.random() - 0.5) * 0.10;
        this.fxGrav[i] = -0.26;
        this.fxLife[i] = 0.48 + Math.random() * 0.42;
        this.fxColor[i * 3 + 0] = 0.96;
        this.fxColor[i * 3 + 1] = 0.94;
        this.fxColor[i * 3 + 2] = 0.90;
      } else if (type === 'dye' && tintColor) {
        this.fxVel[i * 3 + 0] = worldNormal.x * 0.12 + (Math.random() - 0.5) * 0.18;
        this.fxVel[i * 3 + 1] = 0.06 + Math.random() * 0.12;
        this.fxVel[i * 3 + 2] = worldNormal.z * 0.12 + (Math.random() - 0.5) * 0.18;
        this.fxGrav[i] = 0.35;
        this.fxLife[i] = 0.32 + Math.random() * 0.25;
        this.fxColor[i * 3 + 0] = Math.min(1, tintColor.r * 1.4 + 0.25);
        this.fxColor[i * 3 + 1] = Math.min(1, tintColor.g * 1.4 + 0.25);
        this.fxColor[i * 3 + 2] = Math.min(1, tintColor.b * 1.4 + 0.25);
      } else {
        // Golden sunlit water mist / lather flecks
        const spd = 0.42;
        this.fxVel[i * 3 + 0] = worldNormal.x * spd + (Math.random() - 0.5) * 0.26;
        this.fxVel[i * 3 + 1] = worldNormal.y * spd + (Math.random() - 0.5) * 0.20 + 0.06;
        this.fxVel[i * 3 + 2] = worldNormal.z * spd + (Math.random() - 0.5) * 0.26;
        this.fxGrav[i] = 0.85;
        this.fxLife[i] = 0.38 + Math.random() * 0.35;
        this.fxColor[i * 3 + 0] = 1.0;
        this.fxColor[i * 3 + 1] = 0.93;
        this.fxColor[i * 3 + 2] = 0.80;
      }
    }
  }

  /**
   * Core 4-Stage Tactile Salon Stroke Engine!
   * Handles Wash (shampoo/shower/dryer), Cut (clipper/shears/razor/lather/spray),
   * Dye (dye_brush), and Perm (curler_wave/curler_tight/straightener/comb)!
   */
  applyToolStroke({
    toolId,
    guardMaxLen,
    worldPoint,
    worldNormal,
    uv,
    strokeWorldDir,
    dt,
    isClickPulse,
  }) {
    // Convert hit point into exact raw CC0 mesh coordinates (automatically handles yOffset + sculptScale!)
    const rawPos = this.head.headMesh.worldToLocal(worldPoint.clone());

    const pArr = this.aParams.array;
    const sArr = this.aState.array;
    const dArr = this.aDye.array;
    const cArr = this.aCurl.array;

    let hairsCut = 0;
    let totalCutLen = 0;
    let clearedFoam = 0;
    let strandsAffected = 0;
    let dryRazorWarning = false;
    let anyParamsDirty = false;
    let anyStateDirty = false;
    let anyDyeDirty = false;
    let anyCurlDirty = false;

    const headMatWorld = this.head.headMesh.matrixWorld;
    const tmpWorld = new THREE.Vector3();

    // =========================================================================
    // STAGE 1: WASH & CARE (洗护) — Shampoo, Chrome Shower Rinse, Ionic Dryer
    // =========================================================================
    if (toolId === 'shampoo') {
      const radiusRaw = 0.30;
      if (uv) {
        this.head.paintUV(uv, 0.055, 0, 1.0, Math.min(1.0, dt * 8.5));
      }
      this._forStrandsNear(rawPos, radiusRaw, (s, dist) => {
        const edge = 1.0 - dist / radiusRaw;
        s.foam = Math.min(1.0, s.foam + dt * 5.2 * edge);
        s.greaseAmt = Math.max(0.0, s.greaseAmt - dt * 2.8 * edge);
        if (s.foam > 0.35) s.wasShampooed = true;
        sArr[s.idx * 4 + 2] = s.foam;
        cArr[s.idx * 4 + 3] = s.greaseAmt;
        strandsAffected++;
        anyStateDirty = true;
        anyCurlDirty = true;
      });
      if (Math.random() < dt * 28) this.spawnFx('bubble', worldPoint, worldNormal, 6);
    } else if (toolId === 'shower') {
      const radiusRaw = 0.36;
      if (uv) {
        this.head.paintUV(uv, 0.075, 0, 0.0, Math.min(1.0, dt * 11.0));
        this.head.paintUV(uv, 0.075, 2, 0.0, Math.min(1.0, dt * 8.0));
      }
      this._forStrandsNear(rawPos, radiusRaw, (s, dist) => {
        const edge = 1.0 - dist / radiusRaw;
        if (s.foam > 0.01) {
          clearedFoam += s.foam * dt * 4.0;
          s.foam = Math.max(0.0, s.foam - dt * 6.5 * edge);
          s.wasShampooed = true;
        }
        s.wetness = Math.min(1.0, s.wetness + dt * 4.2 * edge);
        s.greaseAmt = Math.max(0.0, s.greaseAmt - dt * 3.5 * edge);
        if (s.foam < 0.12 && (s.wasShampooed || s.greaseAmt < 0.15)) {
          s.cleanRatio = Math.min(1.0, s.cleanRatio + dt * 4.8 * edge);
        }
        pArr[s.idx * 4 + 3] = s.wetness;
        sArr[s.idx * 4 + 2] = s.foam;
        cArr[s.idx * 4 + 2] = s.cleanRatio;
        cArr[s.idx * 4 + 3] = s.greaseAmt;
        strandsAffected++;
        anyParamsDirty = true;
        anyStateDirty = true;
        anyCurlDirty = true;
      });
      if (Math.random() < dt * 44) this.spawnFx('shower', worldPoint, worldNormal, 10);
    } else if (toolId === 'dryer') {
      // Spatially localized warm ionic hairdryer: ONLY blows & dries hair in nozzle airstream!
      const radiusRaw = 0.34;
      const localInAnim = this.head.animGroup.worldToLocal(worldPoint.clone());
      this.hairUniforms.uWindOrigin.value.copy(localInAnim);
      this.hairUniforms.uWindRadius.value = 0.14;
      const invMat = new THREE.Matrix3().getNormalMatrix(this.head.animGroup.matrixWorld).invert();
      const localBlow = strokeWorldDir.clone().applyMatrix3(invMat).normalize();
      this.hairUniforms.uWindVec.value.lerp(localBlow.multiplyScalar(0.55), 0.32);

      this._forStrandsNear(rawPos, radiusRaw, (s, dist) => {
        const edge = 1.0 - dist / radiusRaw;
        s.wetness = Math.max(0.0, s.wetness - dt * 3.2 * edge);
        s.combZ = THREE.MathUtils.clamp(s.combZ + dt * 0.45 * edge, -0.5, 0.75);
        pArr[s.idx * 4 + 3] = s.wetness;
        sArr[s.idx * 4 + 1] = s.combZ + s.dispZ;
        strandsAffected++;
        anyParamsDirty = true;
        anyStateDirty = true;
      });
      if (uv) this.head.paintUV(uv, 0.045, 0, 0.0, Math.min(1.0, dt * 3.0));
    }

    // =========================================================================
    // STAGE 2: PRECISION CUT & SHAVE (精剪) — Clipper, Shears, Razor, Lather, Spray
    // =========================================================================
    else if (toolId === 'clipper') {
      const radiusRaw = 0.20;
      this._forStrandsNear(rawPos, radiusRaw, (s, dist) => {
        const edge = 1.0 - dist / radiusRaw;
        const target = Math.min(s.length, guardMaxLen + (1.0 - edge) * 0.07);
        if (s.length > target + 0.004) {
          const cutRate = Math.min(1.0, dt * 16.0 * (0.45 + 0.55 * edge));
          const prev = s.length;
          s.length = prev + (target - prev) * cutRate;
          const delta = prev - s.length;
          if (delta > 0.001) {
            hairsCut++;
            totalCutLen += delta;
            anyParamsDirty = true;
            anyStateDirty = true;
            s.velX += (Math.random() - 0.5) * 1.4;
            if (Math.random() < Math.min(0.28, delta * 3.8)) {
              tmpWorld.copy(s.pos).applyMatrix4(headMatWorld);
              this._spawnClipping(tmpWorld, worldNormal, delta, s);
            }
          }
        }
        pArr[s.idx * 4 + 0] = s.length * s.maxPhysLen;
        sArr[s.idx * 4 + 3] = Math.max(0, s.length - s.targetLength);
      });

      if (guardMaxLen <= 0.16 && uv) {
        const stubbleTarget = guardMaxLen === 0 ? 0.55 : 0.85;
        this.head.paintUV(uv, 0.036, 1, stubbleTarget, Math.min(1.0, dt * 10.0));
      }
    } else if (toolId === 'shears') {
      const radiusRaw = 0.21;
      const snipFactor = isClickPulse ? 0.20 : dt * 2.4;
      this._forStrandsNear(rawPos, radiusRaw, (s, dist) => {
        const edge = 1.0 - dist / radiusRaw;
        const minScissor = 0.10;
        if (s.length > minScissor + 0.01) {
          const cutAmt = Math.min(s.length - minScissor, snipFactor * (0.4 + 0.6 * edge) * (0.85 + s.seed * 0.3));
          if (cutAmt > 0.002) {
            s.length -= cutAmt;
            hairsCut++;
            totalCutLen += cutAmt;
            anyParamsDirty = true;
            anyStateDirty = true;
            if (Math.random() < Math.min(0.35, cutAmt * 4.2)) {
              tmpWorld.copy(s.pos).applyMatrix4(headMatWorld);
              this._spawnClipping(tmpWorld, worldNormal, cutAmt, s);
            }
          }
        }
        pArr[s.idx * 4 + 0] = s.length * s.maxPhysLen;
        sArr[s.idx * 4 + 3] = Math.max(0, s.length - s.targetLength);
      });
    } else if (toolId === 'razor') {
      const radiusRaw = 0.16;
      const foamHere = this.head.sampleFoamUV(uv);

      this._forStrandsNear(rawPos, radiusRaw, (s, dist) => {
        const edge = 1.0 - dist / radiusRaw;
        if (edge > 0.12) {
          if (s.length > 0.001) {
            const delta = s.length;
            s.length = 0.0;
            hairsCut++;
            totalCutLen += delta;
            anyParamsDirty = true;
            anyStateDirty = true;
            if (Math.random() < 0.22) {
              tmpWorld.copy(s.pos).applyMatrix4(headMatWorld);
              this._spawnClipping(tmpWorld, worldNormal, delta, s);
            }
          }
          if (s.foam > 0.02) {
            clearedFoam += s.foam;
            s.foam = 0.0;
            anyStateDirty = true;
          }
          pArr[s.idx * 4 + 0] = 0;
          sArr[s.idx * 4 + 2] = 0;
          sArr[s.idx * 4 + 3] = 0;
        }
      });

      if (uv) {
        if (foamHere > 0.08) clearedFoam += foamHere * 2.5;
        this.head.paintUV(uv, 0.032, 0, 0.0, 0.92);
        this.head.paintUV(uv, 0.028, 1, 0.08, 0.65);

        if (foamHere < 0.18 && hairsCut > 4) {
          dryRazorWarning = true;
          this.head.paintUV(uv, 0.024, 2, 0.85, Math.min(1.0, dt * 5.2));
          if (Math.random() < dt * 3.5) this.head.triggerFlinch(0.65);
        }
      }
    } else if (toolId === 'lather' || toolId === 'brush') {
      const radiusRaw = 0.24;
      if (uv) {
        this.head.paintUV(uv, 0.048, 0, 1.0, Math.min(1.0, dt * 9.5));
        this.head.paintUV(uv, 0.048, 2, 0.0, Math.min(1.0, dt * 6.0));
      }
      this._forStrandsNear(rawPos, radiusRaw, (s, dist) => {
        const edge = 1.0 - dist / radiusRaw;
        s.foam = Math.min(1.0, s.foam + dt * 5.5 * edge);
        sArr[s.idx * 4 + 2] = s.foam;
        strandsAffected++;
        anyStateDirty = true;
      });
      if (Math.random() < dt * 18) this.spawnFx('bubble', worldPoint, worldNormal, 3);
    } else if (toolId === 'spray') {
      const radiusRaw = 0.32;
      this._forStrandsNear(rawPos, radiusRaw, (s, dist) => {
        const edge = 1.0 - dist / radiusRaw;
        s.wetness = Math.min(1.0, s.wetness + dt * 3.0 * edge);
        pArr[s.idx * 4 + 3] = s.wetness;
        strandsAffected++;
        anyParamsDirty = true;
      });
      if (Math.random() < dt * 26) this.spawnFx('mist', worldPoint, worldNormal, 9);
    }

    // =========================================================================
    // STAGE 3: ARTISAN HAIR DYE (染发) — Per-Strand Live Pigment Painting!
    // =========================================================================
    else if (toolId === 'dye_brush') {
      const radiusRaw = 0.24;
      const isClear = !this.activeDyeHex;
      const targetCol = this.activeDyeLinear;

      this._forStrandsNear(rawPos, radiusRaw, (s, dist) => {
        if (s.zone === ZONES.BEARD) return;
        const edge = 1.0 - dist / radiusRaw;
        const rate = Math.min(1.0, dt * 6.5 * (0.45 + 0.55 * edge));

        if (isClear) {
          s.dyeStrength = Math.max(0.0, s.dyeStrength - rate);
        } else {
          if (s.dyeStrength < 0.08) {
            s.dyeR = targetCol.r;
            s.dyeG = targetCol.g;
            s.dyeB = targetCol.b;
          } else {
            s.dyeR += (targetCol.r - s.dyeR) * rate * 0.8;
            s.dyeG += (targetCol.g - s.dyeG) * rate * 0.8;
            s.dyeB += (targetCol.b - s.dyeB) * rate * 0.8;
          }
          s.dyeStrength = Math.min(1.0, s.dyeStrength + rate * 1.15);
        }

        dArr[s.idx * 4 + 0] = s.dyeR;
        dArr[s.idx * 4 + 1] = s.dyeG;
        dArr[s.idx * 4 + 2] = s.dyeB;
        dArr[s.idx * 4 + 3] = s.dyeStrength;
        strandsAffected++;
        anyDyeDirty = true;
      });
      if (Math.random() < dt * 16) this.spawnFx('dye', worldPoint, worldNormal, 4, isClear ? null : targetCol);
    }

    // =========================================================================
    // STAGE 4: THERMAL PERM & STYLING (热烫造型) — Big Wave, Wool Curl, Flat Iron, Localized Comb!
    // =========================================================================
    else if (toolId === 'curler_wave') {
      // 32mm Rose-Gold Parisian Big Wave Curling Iron
      const radiusRaw = 0.25;
      this._forStrandsNear(rawPos, radiusRaw, (s, dist) => {
        if (s.zone === ZONES.BEARD) return;
        const edge = 1.0 - dist / radiusRaw;
        const rate = Math.min(1.0, dt * 4.8 * (0.4 + 0.6 * edge));
        s.curlAmp += (0.82 - s.curlAmp) * rate;
        s.curlFreq += (2.35 - s.curlFreq) * rate;
        s.wetness = Math.max(0.0, s.wetness - dt * 2.5 * edge);
        cArr[s.idx * 4 + 0] = s.curlAmp;
        cArr[s.idx * 4 + 1] = s.curlFreq;
        pArr[s.idx * 4 + 3] = s.wetness;
        strandsAffected++;
        anyCurlDirty = true;
        anyParamsDirty = true;
      });
      if (Math.random() < dt * 22) this.spawnFx('steam', worldPoint, worldNormal, 4);
    } else if (toolId === 'curler_tight') {
      // 16mm Champagne-Gold Tight Retro Wool-Curl Perm Wand
      const radiusRaw = 0.23;
      this._forStrandsNear(rawPos, radiusRaw, (s, dist) => {
        if (s.zone === ZONES.BEARD) return;
        const edge = 1.0 - dist / radiusRaw;
        const rate = Math.min(1.0, dt * 5.0 * (0.4 + 0.6 * edge));
        s.curlAmp += (1.02 - s.curlAmp) * rate;
        s.curlFreq += (5.4 - s.curlFreq) * rate;
        s.wetness = Math.max(0.0, s.wetness - dt * 2.5 * edge);
        cArr[s.idx * 4 + 0] = s.curlAmp;
        cArr[s.idx * 4 + 1] = s.curlFreq;
        pArr[s.idx * 4 + 3] = s.wetness;
        strandsAffected++;
        anyCurlDirty = true;
        anyParamsDirty = true;
      });
      if (Math.random() < dt * 24) this.spawnFx('steam', worldPoint, worldNormal, 5);
    } else if (toolId === 'straightener') {
      // Ionic Titanium Flat Iron Straightener: sleek glass-hair silk finish!
      const radiusRaw = 0.24;
      this._forStrandsNear(rawPos, radiusRaw, (s, dist) => {
        if (s.zone === ZONES.BEARD) return;
        const edge = 1.0 - dist / radiusRaw;
        const rate = Math.min(1.0, dt * 6.0 * (0.45 + 0.55 * edge));
        s.curlAmp += (0.02 - s.curlAmp) * rate;
        s.curlFreq += (1.6 - s.curlFreq) * rate;
        s.combX *= 1.0 - rate * 0.45;
        s.wetness = Math.max(0.0, s.wetness - dt * 3.0 * edge);
        cArr[s.idx * 4 + 0] = s.curlAmp;
        cArr[s.idx * 4 + 1] = s.curlFreq;
        pArr[s.idx * 4 + 3] = s.wetness;
        sArr[s.idx * 4 + 0] = s.combX + s.dispX;
        strandsAffected++;
        anyCurlDirty = true;
        anyParamsDirty = true;
        anyStateDirty = true;
      });
      if (Math.random() < dt * 16) this.spawnFx('steam', worldPoint, worldNormal, 3);
    } else if (toolId === 'comb') {
      // STRICTLY LOCALIZED COMBING FIX:
      // Only modifies strands physically within brush radius (0.21 raw units)!
      // NEVER touches global uWindVec so untouched sides of the head stay 100% still!
      const radiusRaw = 0.21;
      const invMat = new THREE.Matrix3().getNormalMatrix(this.head.animGroup.matrixWorld).invert();
      const localStroke = strokeWorldDir.clone().applyMatrix3(invMat).normalize();

      this._forStrandsNear(rawPos, radiusRaw, (s, dist) => {
        const edge = Math.pow(Math.max(0, 1.0 - dist / radiusRaw), 1.35);
        const right = new THREE.Vector3().crossVectors(s.norm, s.flow).normalize();
        const projX = localStroke.dot(right);
        const projLift = localStroke.dot(s.norm);
        s.combX = THREE.MathUtils.clamp(s.combX + projX * dt * 4.8 * edge, -1.25, 1.25);
        s.combZ = THREE.MathUtils.clamp(s.combZ + projLift * dt * 3.2 * edge, -0.75, 1.05);
        s.velX += projX * 1.35 * edge;
        sArr[s.idx * 4 + 0] = s.combX + s.dispX;
        sArr[s.idx * 4 + 1] = s.combZ + s.dispZ;
        strandsAffected++;
        anyStateDirty = true;
      });
    }

    if (anyParamsDirty) this.aParams.needsUpdate = true;
    if (anyStateDirty) this.aState.needsUpdate = true;
    if (anyDyeDirty) this.aDye.needsUpdate = true;
    if (anyCurlDirty) this.aCurl.needsUpdate = true;

    return { hairsCut, totalCutLen, clearedFoam, strandsAffected, dryRazorWarning };
  }

  /**
   * Authentic 4-Stage Salon Evaluation: Wash · Cut · Dye · Perm!
   */
  evaluateHaircut() {
    const goals = (this.activeClient && this.activeClient.goals) || { wash: false, cut: true };
    let totalErr = 0;
    let overCutPenalty = 0;
    let leftSum = 0, leftN = 0, rightSum = 0, rightN = 0;

    // Wash metrics
    let cleanSum = 0;
    let foamSum = 0;

    // Dye metrics
    let scalpCount = 0;
    let dyedGoodCount = 0;
    let targetDyeLin = null;
    if (goals.dye && goals.dye.hex) {
      targetDyeLin = new THREE.Color(goals.dye.hex).convertSRGBToLinear();
    }

    // Perm metrics
    let permMatchSum = 0;
    let permCheckCount = 0;

    for (let i = 0; i < this.strands.length; i++) {
      const s = this.strands[i];
      const diff = s.length - s.targetLength;
      const absErr = Math.abs(diff);
      const weightedErr = diff < -0.06 ? absErr * 1.4 : absErr;
      totalErr += weightedErr;
      if (diff < -0.18) overCutPenalty++;

      if (s.zone === ZONES.LEFT_SIDE) { leftSum += s.length; leftN++; }
      if (s.zone === ZONES.RIGHT_SIDE) { rightSum += s.length; rightN++; }

      cleanSum += s.cleanRatio;
      foamSum += s.foam;

      if (s.zone !== ZONES.BEARD && s.length > 0.08) {
        scalpCount++;

        if (targetDyeLin) {
          if (s.dyeStrength > 0.45) {
            const dr = s.dyeR - targetDyeLin.r;
            const dg = s.dyeG - targetDyeLin.g;
            const db = s.dyeB - targetDyeLin.b;
            const colorDist = Math.sqrt(dr * dr + dg * dg + db * db);
            if (colorDist < 0.42) dyedGoodCount++;
          }
        }

        if (goals.perm) {
          const ampErr = Math.abs(s.curlAmp - goals.perm.targetAmp);
          const freqErr = goals.perm.targetAmp > 0.25 ? Math.abs(s.curlFreq - goals.perm.targetFreq) * 0.14 : 0;
          permMatchSum += Math.max(0, 1.0 - ampErr * 1.35 - freqErr);
          permCheckCount++;
        }
      }
    }

    const N = Math.max(1, this.strands.length);
    const avgErr = totalErr / N;
    const accuracy = Math.round(THREE.MathUtils.clamp(100 - avgErr * 195 - (overCutPenalty / N) * 40, 20, 100));

    const leftAvg = leftN ? leftSum / leftN : 0;
    const rightAvg = rightN ? rightSum / rightN : 0;
    const symmetry = Math.round(THREE.MathUtils.clamp(100 - Math.abs(leftAvg - rightAvg) * 220, 40, 100));

    const remSkinFoam = this.head.getRemainingFoamScore();
    const irr = this.head.getIrritationScore();
    const avgClean = cleanSum / N;
    const avgFoam = foamSum / N;
    const washScore = goals.wash
      ? Math.round(THREE.MathUtils.clamp(avgClean * 100 - avgFoam * 55 - remSkinFoam * 90, 0, 100))
      : Math.round(THREE.MathUtils.clamp(100 - remSkinFoam * 220 - avgFoam * 80 - irr * 500, 30, 100));

    const dyeTargetCov = (goals.dye && goals.dye.minCoverage) || 0.45;
    const dyeCov = scalpCount ? dyedGoodCount / scalpCount : 0;
    const dyeScore = targetDyeLin
      ? Math.round(THREE.MathUtils.clamp((dyeCov / dyeTargetCov) * 100, 0, 100))
      : 100;

    const permScore = goals.perm && permCheckCount
      ? Math.round(THREE.MathUtils.clamp((permMatchSum / permCheckCount) * 112, 0, 100))
      : 100;

    const cutScore = Math.round(accuracy * 0.72 + symmetry * 0.28);

    // Weighted overall score strictly aligned with what THIS client requested!
    let wSum = 0;
    let scoreAcc = 0;
    const addPart = (val, w) => { scoreAcc += val * w; wSum += w; };

    if (goals.wash) addPart(washScore, 0.22);
    if (goals.cut !== false) addPart(cutScore, goals.dye || goals.perm ? 0.26 : 0.78);
    if (goals.dye) addPart(dyeScore, 0.26);
    if (goals.perm) addPart(permScore, 0.26);
    if (!goals.wash) addPart(washScore, 0.14); // Always reward clean rinse & zero razor rash

    const overall = Math.round(wSum > 0 ? scoreAcc / wSum : 100);
    const grade =
      overall >= 92 ? 'S+' :
      overall >= 85 ? 'S' :
      overall >= 76 ? 'A' :
      overall >= 65 ? 'B' : 'C';

    return {
      overall,
      grade,
      washScore,
      cutScore,
      dyeScore,
      permScore,
      accuracy,
      symmetry,
      cleanliness: washScore,
      goals,
    };
  }

  update(dt) {
    // Relax localized hairdryer wind smoothly when dryer stops
    this.hairUniforms.uWindVec.value.multiplyScalar(Math.max(0, 1 - dt * 6.5));

    // Localized spring-damper physics on displaced strands
    const sArr = this.aState.array;
    let springDirty = false;
    for (let i = 0; i < this.strands.length; i++) {
      const s = this.strands[i];
      if (Math.abs(s.velX) > 0.002 || Math.abs(s.dispX) > 0.002) {
        s.velX += (-s.dispX * 38.0 - s.velX * 7.8) * dt;
        s.dispX += s.velX * dt;
        sArr[i * 4 + 0] = s.combX + s.dispX;
        springDirty = true;
      }
    }
    if (springDirty) this.aState.needsUpdate = true;

    // Falling physical 3D dyed hair clippings
    let clipUpdated = false;
    for (let i = 0; i < this.maxClippings; i++) {
      const c = this.clipData[i];
      if (!c.active || c.settled) continue;

      c.vel.y -= 3.5 * dt;
      c.vel.multiplyScalar(Math.max(0, 1 - dt * 1.45));
      c.pos.addScaledVector(c.vel, dt);
      c.rot.x += c.angVel.x * dt;
      c.rot.y += c.angVel.y * dt;
      c.rot.z += c.angVel.z * dt;

      const dxC = c.pos.x;
      const dzC = c.pos.z + 0.55;
      const rCape = Math.hypot(dxC, dzC);
      if (c.pos.y > 0.65 && c.pos.y < 1.24 && rCape < 0.36) {
        const push = 0.42 * dt;
        const inv = 1 / Math.max(0.05, rCape);
        c.vel.x += dxC * inv * push;
        c.vel.z += dzC * inv * push;
      }

      if (c.pos.y <= 0.006) {
        c.pos.y = 0.006 + Math.random() * 0.004;
        c.rot.x = Math.PI / 2;
        c.rot.z = Math.random() * 6.283;
        c.settled = true;
      }

      this.dummyObj.position.copy(c.pos);
      this.dummyObj.rotation.copy(c.rot);
      this.dummyObj.scale.setScalar(c.scale);
      this.dummyObj.updateMatrix();
      this.clipMesh.setMatrixAt(i, this.dummyObj.matrix);
      clipUpdated = true;
    }
    if (clipUpdated) this.clipMesh.instanceMatrix.needsUpdate = true;

    // Multi-FX particles (soap bubbles rising, shower droplets falling, thermal steam curling up!)
    let fxDirty = false;
    for (let i = 0; i < this.maxParticles; i++) {
      if (this.fxLife[i] <= 0) continue;
      this.fxLife[i] -= dt;
      if (this.fxLife[i] <= 0) {
        this.fxPos[i * 3 + 1] = -10;
      } else {
        this.fxVel[i * 3 + 1] -= this.fxGrav[i] * dt;
        this.fxVel[i * 3 + 0] *= 0.96;
        this.fxVel[i * 3 + 2] *= 0.96;
        this.fxPos[i * 3 + 0] += this.fxVel[i * 3 + 0] * dt;
        this.fxPos[i * 3 + 1] += this.fxVel[i * 3 + 1] * dt;
        this.fxPos[i * 3 + 2] += this.fxVel[i * 3 + 2] * dt;
      }
      fxDirty = true;
    }
    if (fxDirty) {
      this.fxPoints.geometry.attributes.position.needsUpdate = true;
      this.fxPoints.geometry.attributes.color.needsUpdate = true;
    }
  }
}
