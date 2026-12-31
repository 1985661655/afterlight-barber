import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CLIPPER_GUARDS } from '../hair/HairPalettes.js';

/**
 * Normalizes a 19K-tri CC0 salon tool GLB to realistic metric length with clean pivot at working tip!
 */
function normalizeToolGLB(scene, targetLen, rotEuler = [0, 0, 0], offset = [0, 0, 0], matPatch = null) {
  const box = new THREE.Box3().setFromObject(scene);
  const sz = new THREE.Vector3();
  const ctr = new THREE.Vector3();
  box.getSize(sz);
  box.getCenter(ctr);
  const maxDim = Math.max(sz.x, sz.y, sz.z, 0.001);
  const s = targetLen / maxDim;

  const pivot = new THREE.Group();
  const inner = new THREE.Group();
  scene.scale.setScalar(s);
  scene.position.set(-ctr.x * s, -ctr.y * s, -ctr.z * s);
  scene.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      if (matPatch) matPatch(o);
    }
  });
  inner.add(scene);
  inner.rotation.set(rotEuler[0], rotEuler[1], rotEuler[2]);
  inner.position.set(offset[0], offset[1], offset[2]);
  pivot.add(inner);
  return pivot;
}

/**
 * Museum-Grade 3D Salon Toolkit (12 Luxury Instruments across 4 Salon Stages!):
 * - Real 19K-tri CC0 GLB Models: Pro Hairdryer, Japanese Shears, Chrome Safety Razor,
 *   Walnut Paddle Hairbrush, Salon Shampoo Bottle, Chrome Handheld Shower Sprayer, Water Mister!
 * - Bespoke CAD-Sculpted High-Detail Metallic Instruments:
 *   - BabylissPRO GoldFX Cordless Clipper (19 oscillating teeth + real tined snap-on guards!)
 *   - 32mm Rose-Gold Tourmaline Ceramic Curling Iron (glowing 185°C OLED display!)
 *   - 16mm Champagne-Gold Tight Wool-Curl Perm Wand (200°C digital display!)
 *   - Ionic Obsidian & Titanium Flat Iron (animated clamping floating plates!)
 *   - Live-Pigment Salon Balayage Dye Brush (bristles dynamically coated in active dye color!)
 */
export class BarberTools {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.loader = new GLTFLoader();
    this.activeTool = 'shampoo';
    this.guardIndex = 1;
    this.activeDyeColor = new THREE.Color('#d87a8c');
    this.tools = {};

    // Animated mechanical sub-parts
    this.clipperBladeGroup = null;
    this.clipperGuardGroup = null;
    this.clipperGuardMat = null;
    this.dyeBristleTipMat = null;
    this.straightenerArmA = null;
    this.straightenerArmB = null;
    this.curlerGlowMat = null;
    this.shearNode = null;
    this.snipAnim = 0;

    this.targetPos = new THREE.Vector3(0, 1.5, 0);
    this.targetQuat = new THREE.Quaternion();
    this.currentPos = new THREE.Vector3(0, 1.5, 0);
    this.currentQuat = new THREE.Quaternion();

    this.reticle = null;

    this._buildBespokeLuxuryTools();
    this._buildReticle();
    this.setActiveTool('shampoo');
    this.setGuard(1);
  }

  async init() {
    const load = (url) =>
      new Promise((resolve) => {
        this.loader.load(url, (g) => resolve(g.scene), undefined, () => resolve(null));
      });

    const [dryerG, razorG, brushG, shearsG, sprayG, shampooG, showerG] = await Promise.all([
      load('./models/tools/hair_dryer.glb'),
      load('./models/tools/safety_razor.glb'),
      load('./models/tools/paddle_brush.glb'),
      load('./models/tools/shears.glb'),
      load('./models/tools/spray_bottle.glb'),
      load('./models/tools/shampoo.glb'),
      load('./models/tools/shower_wand.glb'),
    ]);

    const mountGLB = (id, node) => {
      if (!node) return;
      if (this.tools[id]) this.root.remove(this.tools[id]);
      node.visible = this.activeTool === id;
      this.tools[id] = node;
      this.root.add(node);
    };

    // 1. Real 19K-tri Matte-Black Pro Ionic Hairdryer!
    if (dryerG) {
      const node = normalizeToolGLB(dryerG, 0.21, [Math.PI * 0.5, 0, 0], [0, 0.11, 0.04], (m) => {
        if (m.material) {
          m.material.roughness = 0.28;
          m.material.metalness = 0.45;
        }
      });
      mountGLB('dryer', node);
    }

    // 2. Real 19K-tri Knurled Polished Chrome Precision Safety Razor!
    if (razorG) {
      const node = normalizeToolGLB(razorG, 0.115, [-0.25, Math.PI * 0.5, 0], [0, 0.048, 0.02], (m) => {
        if (m.material) {
          m.material.metalness = 0.94;
          m.material.roughness = 0.12;
        }
      });
      mountGLB('razor', node);
    }

    // 3. Real 19K-tri Luxury Walnut Pneumatic Paddle Hairbrush!
    if (brushG) {
      const node = normalizeToolGLB(brushG, 0.21, [Math.PI * 0.5, 0, 0], [0, 0.028, 0.055]);
      mountGLB('comb', node);
    }

    // 4. Real 19K-tri Japanese Stainless Steel Barber Shears!
    if (shearsG) {
      const node = normalizeToolGLB(shearsG, 0.17, [0.18, 0, Math.PI * 0.5], [0, 0.022, 0.04], (m) => {
        if (m.material) {
          m.material.color = new THREE.Color(0xeef2f6);
          m.material.metalness = 0.96;
          m.material.roughness = 0.10;
        }
      });
      this.shearNode = node;
      mountGLB('shears', node);
    }

    // 5. Real 19K-tri Apothecary Amber Trigger Water Mister!
    if (sprayG) {
      const node = normalizeToolGLB(sprayG, 0.16, [0.22, 0, 0], [0, 0.075, 0.06], (m) => {
        if (m.material) {
          m.material.color = new THREE.Color(0x8c4212);
          m.material.roughness = 0.14;
          m.material.metalness = 0.15;
        }
      });
      mountGLB('spray', node);
    }

    // 6. Real 19K-tri Luxury Aesop-style Salon Shampoo Bottle!
    if (shampooG) {
      const node = normalizeToolGLB(shampooG, 0.135, [Math.PI * 0.72, 0, 0], [0, 0.075, 0.02], (m) => {
        if (m.material) {
          m.material.color = new THREE.Color(0x284d3b);
          m.material.roughness = 0.22;
          m.material.metalness = 0.12;
        }
      });
      mountGLB('shampoo', node);
    }

    // 7. Real 19K-tri Chrome Handheld Salon Rinse Shower Sprayer!
    if (showerG) {
      const node = normalizeToolGLB(showerG, 0.15, [Math.PI * 0.88, 0, 0], [0, 0.12, 0.03], (m) => {
        if (m.material) {
          m.material.color = new THREE.Color(0xe6ebf0);
          m.material.metalness = 0.96;
          m.material.roughness = 0.11;
        }
      });
      mountGLB('shower', node);
    }
  }

  _makeOLEDTexture(text, color = '#ffb84d') {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#080b0a';
    ctx.fillRect(0, 0, 128, 64);
    ctx.fillStyle = color;
    ctx.font = 'bold 34px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 64, 34);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  _buildBespokeLuxuryTools() {
    const brushedGold = new THREE.MeshStandardMaterial({ color: 0xd9af5b, roughness: 0.22, metalness: 0.94 });
    const roseGold = new THREE.MeshStandardMaterial({ color: 0xd99684, roughness: 0.18, metalness: 0.94 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xeaf0f5, roughness: 0.09, metalness: 0.97 });
    const obsidian = new THREE.MeshPhysicalMaterial({ color: 0x16181a, roughness: 0.26, metalness: 0.15, clearcoat: 0.8 });
    const walnut = new THREE.MeshStandardMaterial({ color: 0x452614, roughness: 0.44 });

    // 1. BABYLISSPRO GOLDFX CORDLESS METAL CLIPPER (single unified rigid bodyGroup + 19 oscillating teeth + guard tines!)
    const clipper = new THREE.Group();
    const bodyGroup = new THREE.Group();
    bodyGroup.position.set(0, 0.010, 0.006);
    bodyGroup.rotation.x = -0.32;

    const bodyPts = [
      new THREE.Vector2(0.015, 0.00),
      new THREE.Vector2(0.020, 0.015),
      new THREE.Vector2(0.021, 0.065),
      new THREE.Vector2(0.019, 0.115),
      new THREE.Vector2(0.016, 0.150),
      new THREE.Vector2(0.008, 0.158),
    ];
    const chassis = new THREE.Mesh(new THREE.LatheGeometry(bodyPts, 28), brushedGold);
    chassis.scale.set(1.12, 1.0, 0.82);

    // Knurled obsidian diamond-grip band wrapped concentrically around the golden barrel!
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.0218, 0.0210, 0.050, 28), obsidian);
    grip.scale.set(1.12, 1.0, 0.82);
    grip.position.set(0, 0.068, 0);

    // Articulated chrome thumb taper lever + flush power ring LED on top face of body!
    const lever = new THREE.Mesh(new THREE.CapsuleGeometry(0.0038, 0.026, 6, 10), chrome);
    lever.position.set(0.024, 0.032, 0.002);
    const ledRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.0045, 0.0012, 8, 16),
      new THREE.MeshBasicMaterial({ color: 0x52ffa8 })
    );
    ledRing.position.set(0, 0.068, 0.0185);
    bodyGroup.add(chassis, grip, lever, ledRing);

    // Stationary wide blade deck + 19 individual precision-milled oscillating carbon-steel comb teeth!
    const bladeDeck = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.004, 0.022), chrome);
    bladeDeck.position.set(0, 0.007, -0.003);
    this.clipperBladeGroup = new THREE.Group();
    this.clipperBladeGroup.position.set(0, 0.004, -0.010);
    for (let i = -9; i <= 9; i++) {
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.0013, 0.0028, 0.012), chrome);
      tooth.position.set(i * 0.0022, 0, -0.004);
      this.clipperBladeGroup.add(tooth);
    }

    // Color-coded snap-on guard comb with 13 real protective comb tines!
    this.clipperGuardMat = new THREE.MeshPhysicalMaterial({
      color: 0xd4952e,
      roughness: 0.28,
      clearcoat: 0.6,
    });
    this.clipperGuardGroup = new THREE.Group();
    const guardSpine = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.005, 0.016), this.clipperGuardMat);
    guardSpine.position.set(0, 0.000, 0.001);
    this.clipperGuardGroup.add(guardSpine);
    for (let i = -6; i <= 6; i++) {
      const tine = new THREE.Mesh(new THREE.BoxGeometry(0.0018, 0.007, 0.018), this.clipperGuardMat);
      tine.position.set(i * 0.0034, -0.002, -0.008);
      this.clipperGuardGroup.add(tine);
    }

    clipper.add(bodyGroup, bladeDeck, this.clipperBladeGroup, this.clipperGuardGroup);
    this.tools.clipper = clipper;
    this.root.add(clipper);

    // 2. 32MM ROSE-GOLD TOURMALINE CERAMIC CURLING IRON (法式大波浪卷发棒 — 185°C OLED!)
    const curlerWave = new THREE.Group();
    const cHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.11, 20), obsidian);
    cHandle.rotation.x = Math.PI * 0.5;
    cHandle.position.set(0, 0.018, 0.095);
    const oledWave = new THREE.Mesh(
      new THREE.PlaneGeometry(0.018, 0.010),
      new THREE.MeshBasicMaterial({ map: this._makeOLEDTexture('185°C', '#ffb84d') })
    );
    oledWave.rotation.x = -Math.PI * 0.5;
    oledWave.position.set(0, 0.032, 0.072);
    const collarRing = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.010, 20), roseGold);
    collarRing.rotation.x = Math.PI * 0.5;
    collarRing.position.set(0, 0.018, 0.036);
    this.curlerGlowMat = new THREE.MeshPhysicalMaterial({
      color: 0xe69f8c,
      emissive: 0x521808,
      emissiveIntensity: 0.45,
      roughness: 0.14,
      metalness: 0.88,
      clearcoat: 1.0,
    });
    const barrel32 = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.125, 24), this.curlerGlowMat);
    barrel32.rotation.x = Math.PI * 0.5;
    barrel32.position.set(0, 0.018, -0.028);
    const coolTip = new THREE.Mesh(new THREE.SphereGeometry(0.016, 16, 12), obsidian);
    coolTip.position.set(0, 0.018, -0.092);
    // Spring-loaded curved clip tongue hugging the ceramic barrel
    const clipTongue = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.0035, 0.11), roseGold);
    clipTongue.position.set(0, 0.036, -0.024);
    const thumbTab = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.014, 0.028), obsidian);
    thumbTab.position.set(0, 0.038, 0.042);
    thumbTab.rotation.x = 0.28;
    curlerWave.add(cHandle, oledWave, collarRing, barrel32, coolTip, clipTongue, thumbTab);
    this.tools.curler_wave = curlerWave;
    this.root.add(curlerWave);

    // 3. 16MM CHAMPAGNE-GOLD TIGHT WOOL-CURL PERM WAND (复古羊毛卷热棒 — 200°C!)
    const curlerTight = new THREE.Group();
    const tHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.105, 20), obsidian);
    tHandle.rotation.x = Math.PI * 0.5;
    tHandle.position.set(0, 0.015, 0.092);
    const oledTight = new THREE.Mesh(
      new THREE.PlaneGeometry(0.017, 0.009),
      new THREE.MeshBasicMaterial({ map: this._makeOLEDTexture('200°C', '#ff6e52') })
    );
    oledTight.rotation.x = -Math.PI * 0.5;
    oledTight.position.set(0, 0.028, 0.070);
    const wandRod = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.011, 0.135, 20), brushedGold);
    wandRod.rotation.x = Math.PI * 0.5;
    wandRod.position.set(0, 0.015, -0.026);
    // Helical ceramic coil guide wrapped around the tight perm wand!
    const helixPts = [];
    for (let i = 0; i <= 40; i++) {
      const f = i / 40;
      const a = f * Math.PI * 10;
      const r = 0.0108 - f * 0.002;
      helixPts.push(new THREE.Vector3(Math.cos(a) * r, 0.015 + Math.sin(a) * r, 0.032 - f * 0.118));
    }
    const helix = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(helixPts), 48, 0.0014, 6, false),
      obsidian
    );
    const wandTip = new THREE.Mesh(new THREE.SphereGeometry(0.0095, 12, 12), obsidian);
    wandTip.position.set(0, 0.015, -0.095);
    curlerTight.add(tHandle, oledTight, wandRod, helix, wandTip);
    this.tools.curler_tight = curlerTight;
    this.root.add(curlerTight);

    // 4. IONIC TITANIUM FLAT IRON STRAIGHTENER (离子直发夹 — animated clamping dual plates!)
    const flatIron = new THREE.Group();
    const makeArm = (sign) => {
      const g = new THREE.Group();
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.011, 0.18), obsidian);
      arm.position.set(0, sign * 0.008, -0.07);
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.003, 0.088), roseGold);
      plate.position.set(0, sign * 0.002, -0.105);
      g.add(arm, plate);
      g.position.set(0, 0.022, 0.10);
      return g;
    };
    this.straightenerArmA = makeArm(1);
    this.straightenerArmB = makeArm(-1);
    const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.028, 12), brushedGold);
    hinge.rotation.z = Math.PI * 0.5;
    hinge.position.set(0, 0.022, 0.105);
    flatIron.add(this.straightenerArmA, this.straightenerArmB, hinge);
    this.tools.straightener = flatIron;
    this.root.add(flatIron);

    // 5. ARTISAN SALON HAIR-DYE BRUSH (专业手刷染发刷 — bristles dynamically coated in active dye color!)
    const dyeBrush = new THREE.Group();
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.006, 0.125, 14), obsidian);
    tail.rotation.x = Math.PI * 0.5;
    tail.position.set(0, 0.048, 0.095);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.012, 0.032), obsidian);
    head.position.set(0, 0.036, 0.018);
    head.rotation.x = -0.35;
    const ferrule = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.006, 0.014), brushedGold);
    ferrule.position.set(0, 0.026, 0.008);
    ferrule.rotation.x = -0.35;
    const bristleBase = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.018, 0.008), obsidian);
    bristleBase.position.set(0, 0.016, 0.002);
    this.dyeBristleTipMat = new THREE.MeshPhysicalMaterial({
      color: this.activeDyeColor.clone(),
      roughness: 0.25,
      clearcoat: 0.9,
      emissive: this.activeDyeColor.clone().multiplyScalar(0.18),
    });
    // Creamy glossy dye pigment coating the tapered brush tips!
    const bristleTip = new THREE.Mesh(new THREE.BoxGeometry(0.053, 0.012, 0.010), this.dyeBristleTipMat);
    bristleTip.position.set(0, 0.004, -0.002);
    dyeBrush.add(tail, head, ferrule, bristleBase, bristleTip);
    this.tools.dye_brush = dyeBrush;
    this.root.add(dyeBrush);

    // 6. WALNUT & SILVER-TIP BADGER SHAVING BRUSH (lather)
    const lather = new THREE.Group();
    const lPts = [
      new THREE.Vector2(0.014, 0.032),
      new THREE.Vector2(0.010, 0.048),
      new THREE.Vector2(0.015, 0.072),
      new THREE.Vector2(0.013, 0.082),
    ];
    const lHandle = new THREE.Mesh(new THREE.LatheGeometry(lPts, 24), walnut);
    const lRing = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.011, 0.008, 20), brushedGold);
    lRing.position.y = 0.033;
    const lDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.019, 18, 14),
      new THREE.MeshStandardMaterial({ color: 0xeee8dc, roughness: 0.92 })
    );
    lDome.scale.set(1.0, 1.2, 1.0);
    lDome.position.y = 0.018;
    lather.add(lHandle, lRing, lDome);
    this.tools.lather = lather;
    this.root.add(lather);

    // Lightweight fallback groups until async CC0 GLBs swap in (<300ms)
    for (const id of ['shampoo', 'shower', 'dryer', 'shears', 'razor', 'spray', 'comb']) {
      if (!this.tools[id]) {
        const g = new THREE.Group();
        this.tools[id] = g;
        this.root.add(g);
      }
    }
  }

  _buildReticle() {
    const ringGeo = new THREE.RingGeometry(0.020, 0.0245, 36);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf4cf7b,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthTest: false,
    });
    this.reticle = new THREE.Mesh(ringGeo, ringMat);
    this.reticle.renderOrder = 10;
    this.scene.add(this.reticle);
  }

  setActiveTool(toolId) {
    this.activeTool = toolId;
    for (const [id, mesh] of Object.entries(this.tools)) {
      mesh.visible = id === toolId;
    }
    const radii = {
      shampoo: 1.45,
      shower: 1.75,
      dryer: 1.65,
      clipper: 1.05,
      shears: 1.00,
      razor: 0.78,
      lather: 1.25,
      spray: 1.55,
      dye_brush: 1.20,
      curler_wave: 1.25,
      curler_tight: 1.15,
      straightener: 1.20,
      comb: 1.15,
    };
    this.reticle.scale.setScalar(radii[toolId] || 1.0);
  }

  setGuard(index) {
    this.guardIndex = THREE.MathUtils.clamp(index, 0, CLIPPER_GUARDS.length - 1);
    const g = CLIPPER_GUARDS[this.guardIndex];
    if (this.clipperGuardGroup) {
      this.clipperGuardGroup.visible = this.guardIndex > 0;
      this.clipperGuardMat.color.set(g.color);
    }
    return g;
  }

  setDyeColor(hex) {
    if (!hex) {
      this.activeDyeColor.set('#f2ece1');
    } else {
      this.activeDyeColor.set(hex);
    }
    if (this.dyeBristleTipMat) {
      this.dyeBristleTipMat.color.copy(this.activeDyeColor);
      this.dyeBristleTipMat.emissive.copy(this.activeDyeColor).multiplyScalar(0.22);
    }
  }

  getGuard() {
    return CLIPPER_GUARDS[this.guardIndex];
  }

  triggerSnip() {
    this.snipAnim = 1.0;
  }

  updatePose({ hit, isApplying, strokeDir, dt, time, dryWarn }) {
    if (!hit) {
      this.root.visible = false;
      this.reticle.visible = false;
      return;
    }
    this.root.visible = true;
    this.reticle.visible = true;

    const n = hit.normal.clone().normalize();
    const isRemoteSpray = this.activeTool === 'spray' || this.activeTool === 'shower' || this.activeTool === 'dryer';
    const standOff = isRemoteSpray ? 0.055 : isApplying ? 0.005 : 0.018;
    this.targetPos.copy(hit.point).addScaledVector(n, standOff);

    const refUp = strokeDir && strokeDir.lengthSq() > 0.001 ? strokeDir.clone() : new THREE.Vector3(0, -1, 0);
    const xAxis = new THREE.Vector3().crossVectors(n, refUp);
    if (xAxis.lengthSq() < 1e-4) xAxis.set(1, 0, 0);
    xAxis.normalize();
    const zAxis = new THREE.Vector3().crossVectors(xAxis, n).normalize();
    const mat = new THREE.Matrix4().makeBasis(xAxis, n, zAxis);
    this.targetQuat.setFromRotationMatrix(mat);

    this.currentPos.lerp(this.targetPos, Math.min(1.0, dt * 26.0));
    this.currentQuat.slerp(this.targetQuat, Math.min(1.0, dt * 16.0));

    this.root.position.copy(this.currentPos);
    this.root.quaternion.copy(this.currentQuat);

    // Tactile per-tool animations!
    if (this.activeTool === 'clipper' && this.clipperBladeGroup) {
      this.clipperBladeGroup.position.x = isApplying ? Math.sin(time * 280.0) * 0.0020 : Math.sin(time * 120.0) * 0.0004;
      if (isApplying) {
        this.root.position.x += (Math.random() - 0.5) * 0.0007;
        this.root.position.y += (Math.random() - 0.5) * 0.0007;
      }
    } else if (this.activeTool === 'shears' && this.shearNode) {
      if (isApplying && this.snipAnim <= 0.05) this.snipAnim = 1.0;
      this.snipAnim = Math.max(0, this.snipAnim - dt * 6.0);
      this.shearNode.rotation.z = Math.sin(this.snipAnim * Math.PI) * 0.16;
    } else if (this.activeTool === 'straightener' && this.straightenerArmA) {
      const targetAng = isApplying ? 0.02 : 0.22;
      this.straightenerArmA.rotation.x = THREE.MathUtils.lerp(this.straightenerArmA.rotation.x, targetAng, dt * 18);
      this.straightenerArmB.rotation.x = THREE.MathUtils.lerp(this.straightenerArmB.rotation.x, -targetAng, dt * 18);
    } else if ((this.activeTool === 'curler_wave' || this.activeTool === 'curler_tight') && this.curlerGlowMat) {
      this.curlerGlowMat.emissiveIntensity = isApplying ? 0.85 + Math.sin(time * 14) * 0.15 : 0.35;
    }

    // Precision reticle color matches active stage/dye!
    this.reticle.position.copy(hit.point).addScaledVector(n, 0.003);
    this.reticle.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    if (dryWarn) {
      this.reticle.material.color.setHex(0xe8483c);
    } else if (this.activeTool === 'dye_brush') {
      this.reticle.material.color.copy(this.activeDyeColor);
    } else if (this.activeTool === 'shower' || this.activeTool === 'shampoo') {
      this.reticle.material.color.setHex(0x88d4ff);
    } else if (this.activeTool === 'curler_wave' || this.activeTool === 'curler_tight' || this.activeTool === 'straightener') {
      this.reticle.material.color.setHex(0xff9c6b);
    } else {
      this.reticle.material.color.setHex(isApplying ? 0xffe49e : 0xd8c394);
    }
    this.reticle.material.opacity = isApplying ? 0.92 : 0.58;
  }
}
