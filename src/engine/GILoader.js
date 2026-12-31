import * as THREE from 'three';

/**
 * Loads the C++ path-traced HDR RGBM lightmaps and 3D Ambient-Cube Irradiance Probe Grid
 * produced by tools/bake_gi.cpp. Supports toggling Multi-Bounce Indirect GI (G key) live.
 */
export class GILoader {
  constructor() {
    this.manifest = null;
    this.lightmaps = new Map();
    this.probeDims = [8, 5, 8];
    this.probeMin = new THREE.Vector3(-2.75, 0.25, -2.35);
    this.probeMax = new THREE.Vector3(2.75, 3.35, 2.95);
    this.probeFloats = null;
    this.rgbmMaxRange = 8.0;
    this.loaded = false;
  }

  async load(basePath = './lightmaps') {
    const [manRes, binRes] = await Promise.all([
      fetch(`${basePath}/gi_manifest.json`),
      fetch(`${basePath}/gi_bundle.bin`),
    ]);
    if (!manRes.ok || !binRes.ok) {
      throw new Error(`Failed to load baked GI assets (${manRes.status}, ${binRes.status})`);
    }
    this.manifest = await manRes.json();
    const buffer = await binRes.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    this.rgbmMaxRange = this.manifest.rgbmMaxRange || 8.0;

    for (const [name, info] of Object.entries(this.manifest.lightmaps)) {
      const size = info.width * info.height * 4;
      const directData = new Uint8Array(buffer, info.directOffset, size);
      const indirectData = new Uint8Array(buffer, info.indirectOffset, size);

      const makeTex = (arr) => {
        const tex = new THREE.DataTexture(
          new Uint8Array(arr), // copy for safe ownership
          info.width,
          info.height,
          THREE.RGBAFormat,
          THREE.UnsignedByteType
        );
        tex.colorSpace = THREE.NoColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.generateMipmaps = false;
        tex.flipY = false;
        tex.needsUpdate = true;
        return tex;
      };

      this.lightmaps.set(name, {
        direct: makeTex(directData),
        indirect: makeTex(indirectData),
        width: info.width,
        height: info.height,
      });
    }

    const pInfo = this.manifest.probes;
    this.probeDims = pInfo.dims;
    this.probeMin.set(...pInfo.min);
    this.probeMax.set(...pInfo.max);
    this.probeFloats = new Float32Array(buffer, pInfo.floatOffset, pInfo.floatCount);
    this.loaded = true;
    return this;
  }

  getLightmap(name) {
    return this.lightmaps.get(name) || null;
  }

  /**
   * Trilinearly interpolates the 6-direction Ambient Cube irradiance at worldPos.
   * Returns an array of 6 THREE.Vector3 colors (+X, -X, +Y, -Y, +Z, -Z).
   */
  sampleAmbientCube(worldPos, bounceWeight = 1.0, moodTint = null, outArr = null) {
    const out = outArr || Array.from({ length: 6 }, () => new THREE.Vector3());
    for (let k = 0; k < 6; k++) out[k].set(0, 0, 0);
    if (!this.probeFloats) {
      for (let k = 0; k < 6; k++) out[k].set(0.35, 0.30, 0.25);
      return out;
    }

    const [PX, PY, PZ] = this.probeDims;
    const fx = THREE.MathUtils.clamp(
      (worldPos.x - this.probeMin.x) / (this.probeMax.x - this.probeMin.x),
      0,
      1
    ) * (PX - 1);
    const fy = THREE.MathUtils.clamp(
      (worldPos.y - this.probeMin.y) / (this.probeMax.y - this.probeMin.y),
      0,
      1
    ) * (PY - 1);
    const fz = THREE.MathUtils.clamp(
      (worldPos.z - this.probeMin.z) / (this.probeMax.z - this.probeMin.z),
      0,
      1
    ) * (PZ - 1);

    const x0 = Math.floor(fx), x1 = Math.min(PX - 1, x0 + 1), tx = fx - x0;
    const y0 = Math.floor(fy), y1 = Math.min(PY - 1, y0 + 1), ty = fy - y0;
    const z0 = Math.floor(fz), z1 = Math.min(PZ - 1, z0 + 1), tz = fz - z0;

    const pf = this.probeFloats;
    const tr = moodTint ? moodTint.x : 1.0;
    const tg = moodTint ? moodTint.y : 1.0;
    const tb = moodTint ? moodTint.z : 1.0;

    for (let dz = 0; dz <= 1; dz++) {
      const wz = dz === 0 ? 1 - tz : tz;
      const iz = dz === 0 ? z0 : z1;
      for (let dy = 0; dy <= 1; dy++) {
        const wy = dy === 0 ? 1 - ty : ty;
        const iy = dy === 0 ? y0 : y1;
        for (let dx = 0; dx <= 1; dx++) {
          const wx = dx === 0 ? 1 - tx : tx;
          const ix = dx === 0 ? x0 : x1;
          const w = wx * wy * wz;
          const base = (iz * PX * PY + iy * PX + ix) * 36;
          for (let k = 0; k < 6; k++) {
            const dOff = base + k * 3;
            const iOff = base + 18 + k * 3;
            out[k].x += (pf[dOff] + pf[iOff] * bounceWeight) * w * tr;
            out[k].y += (pf[dOff + 1] + pf[iOff + 1] * bounceWeight) * w * tg;
            out[k].z += (pf[dOff + 2] + pf[iOff + 2] * bounceWeight) * w * tb;
          }
        }
      }
    }
    return out;
  }
}
