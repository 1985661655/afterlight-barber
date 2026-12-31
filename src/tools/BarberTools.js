import * as THREE from 'three';
import { CLIPPER_GUARDS } from '../hair/HairPalettes.js';

/**
 * 6 High-Craft Animated 3D Barber Tools + Diegetic Surface Contact Ring!
 * Tracks seamlessly across the 3D scalp surface with damped wrist orientation,
 * vibrating clipper blades, snapping scissor blades, squeezing mist trigger, and guard combs!
 */
export class BarberTools {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.activeTool = 'clipper';
    this.guardIndex = 1; // Default #1 (3mm)
    this.tools = {};

    // Animated mechanical sub-parts
    this.clipperBlade = null;
    this.clipperGuardMesh = null;
    this.shearBladeA = null;
    this.shearBladeB = null;
    this.sprayTrigger = null;
    this.snipAnim = 0;

    // Smooth tracking state
    this.visible = false;
    this.targetPos = new THREE.Vector3(0, 1.5, 0);
    this.targetQuat = new THREE.Quaternion();
    this.currentPos = new THREE.Vector3(0, 1.5, 0);
    this.currentQuat = new THREE.Quaternion();

    // Diegetic glowing precision radius reticle hugging the scalp surface
    this.reticle = null;

    this._buildAllTools();
    this._buildReticle();
    this.setActiveTool('clipper');
    this.setGuard(1);
  }

  _buildAllTools() {
    const chrome = new THREE.MeshStandardMaterial({ color: 0xe6eaee, roughness: 0.10, metalness: 0.96 });
    const steel = new THREE.MeshStandardMaterial({ color: 0xcbd0d6, roughness: 0.18, metalness: 0.94 });
    const enamelRed = new THREE.MeshPhysicalMaterial({
      color: 0x6e181a,
      roughness: 0.22,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    });
    const brass = new THREE.MeshStandardMaterial({ color: 0xd9ad54, roughness: 0.24, metalness: 0.92 });
    const walnut = new THREE.MeshStandardMaterial({ color: 0x452614, roughness: 0.44 });
    const tortoise = new THREE.MeshPhysicalMaterial({ color: 0x5c2e12, roughness: 0.22, clearcoat: 0.8 });

    // 1. VINTAGE CHROME & ENAMEL ELECTRIC CLIPPER (Wahl / Oster Classic style!)
    const clipper = new THREE.Group();
    const cBody = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.021, 0.135, 18), enamelRed);
    cBody.position.set(0, 0.072, 0.028);
    cBody.rotation.x = -0.32;
    const cTopCap = new THREE.Mesh(new THREE.BoxGeometry(0.040, 0.024, 0.032), chrome);
    cTopCap.position.set(0, 0.014, 0.008);
    const cLever = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.032, 0.010), chrome);
    cLever.position.set(0.022, 0.026, 0.012);
    // Vibrating steel blade teeth
    this.clipperBlade = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.005, 0.020), steel);
    this.clipperBlade.position.set(0, 0.002, -0.004);
    // Snap-on color-coded guard comb
    this.clipperGuardMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.044, 0.008, 0.024),
      new THREE.MeshStandardMaterial({ color: 0xd4952e, roughness: 0.35 })
    );
    this.clipperGuardMesh.position.set(0, -0.002, -0.005);
    const brassBand = new THREE.Mesh(new THREE.CylinderGeometry(0.0195, 0.0195, 0.010, 18), brass);
    brassBand.position.set(0, 0.052, 0.021);
    brassBand.rotation.x = -0.32;
    clipper.add(cBody, cTopCap, cLever, this.clipperBlade, this.clipperGuardMesh, brassBand);
    this.tools.clipper = clipper;
    this.root.add(clipper);

    // 2. JAPANESE DAMASCUS STEEL BARBER SHEARS
    const shears = new THREE.Group();
    const makeBlade = (mirror) => {
      const g = new THREE.Group();
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.0055, 0.0022, 0.095), chrome);
      blade.position.set(mirror * 0.002, 0, -0.045);
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.0024, 0.0024, 0.068, 8), steel);
      handle.rotation.x = Math.PI / 2;
      handle.position.set(mirror * 0.006, 0, 0.036);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.0022, 8, 18), brass);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(mirror * 0.016, 0, 0.072);
      g.add(blade, handle, ring);
      return g;
    };
    this.shearBladeA = makeBlade(1);
    this.shearBladeB = makeBlade(-1);
    const pivot = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.006, 12), brass);
    shears.add(this.shearBladeA, this.shearBladeB, pivot);
    shears.position.set(0, 0.016, 0.045);
    shears.rotation.x = -0.25;
    this.tools.shears = shears;
    this.root.add(shears);

    // 3. FOLDING DAMASCUS STRAIGHT RAZOR
    const razor = new THREE.Group();
    const rBlade = new THREE.Mesh(new THREE.BoxGeometry(0.0025, 0.018, 0.076), chrome);
    rBlade.position.set(0, 0.009, -0.02);
    const rSpine = new THREE.Mesh(new THREE.CylinderGeometry(0.0024, 0.0024, 0.078, 10), steel);
    rSpine.rotation.x = Math.PI / 2;
    rSpine.position.set(0, 0.018, -0.02);
    const rHandle = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.014, 0.095), tortoise);
    rHandle.position.set(0, 0.022, 0.062);
    rHandle.rotation.x = 0.35;
    const rPin = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.01, 10), brass);
    rPin.rotation.z = Math.PI / 2;
    rPin.position.set(0, 0.012, 0.018);
    razor.add(rBlade, rSpine, rHandle, rPin);
    this.tools.razor = razor;
    this.root.add(razor);

    // 4. WALNUT & BADGER-BRISTLE SHAVING BRUSH (refined salon proportions)
    const brush = new THREE.Group();
    const bristles = new THREE.Mesh(
      new THREE.CylinderGeometry(0.017, 0.011, 0.032, 18),
      new THREE.MeshStandardMaterial({ color: 0xe8e2d5, roughness: 0.92 })
    );
    bristles.position.y = 0.016;
    const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.010, 0.012, 16), brass);
    ferrule.position.y = 0.037;
    const bHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.015, 0.044, 16), walnut);
    bHandle.position.y = 0.064;
    brush.add(bristles, ferrule, bHandle);
    this.tools.brush = brush;
    this.root.add(brush);

    // 5. AMBER GLASS APOTHECARY WATER MISTER (refined sleek bottle)
    const spray = new THREE.Group();
    const amber = new THREE.MeshPhysicalMaterial({
      color: 0x9b4b12,
      roughness: 0.09,
      transmission: 0.55,
      thickness: 0.03,
      clearcoat: 1.0,
    });
    const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.022, 0.072, 18), amber);
    bottle.position.set(0, 0.042, 0.068);
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.009, 0.028, 12), brass);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(0, 0.082, 0.056);
    this.sprayTrigger = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.022, 0.008), brass);
    this.sprayTrigger.position.set(0, 0.070, 0.046);
    spray.add(bottle, nozzle, this.sprayTrigger);
    this.tools.spray = spray;
    this.root.add(spray);

    // 6. TORTOISESHELL COMB + VINTAGE CHROME BLOW-DRYER NOZZLE
    const comb = new THREE.Group();
    const cSpine = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.009, 0.004), tortoise);
    cSpine.position.set(0, 0.022, 0);
    comb.add(cSpine);
    for (let i = -10; i <= 10; i++) {
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.0018, 0.020, 0.0025), tortoise);
      tooth.position.set(i * 0.005, 0.009, 0);
      comb.add(tooth);
    }
    this.tools.comb = comb;
    this.root.add(comb);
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
      clipper: 1.05,
      shears: 1.0,
      razor: 0.78,
      brush: 1.25,
      spray: 1.65,
      comb: 1.45,
    };
    const r = radii[toolId] || 1.0;
    this.reticle.scale.setScalar(r);
  }

  setGuard(index) {
    this.guardIndex = THREE.MathUtils.clamp(index, 0, CLIPPER_GUARDS.length - 1);
    const g = CLIPPER_GUARDS[this.guardIndex];
    if (this.clipperGuardMesh) {
      this.clipperGuardMesh.visible = this.guardIndex > 0;
      this.clipperGuardMesh.material.color.set(g.color);
    }
    return g;
  }

  getGuard() {
    return CLIPPER_GUARDS[this.guardIndex];
  }

  triggerSnip() {
    this.snipAnim = 1.0;
  }

  /**
   * Smoothly positions & orients the active 3D barber tool flush to the scalp normal & stroke direction!
   */
  updatePose({ hit, isApplying, strokeDir, dt, time, dryWarn }) {
    if (!hit) {
      this.root.visible = false;
      this.reticle.visible = false;
      return;
    }
    this.root.visible = true;
    this.reticle.visible = true;

    const n = hit.normal.clone().normalize();
    const standOff = this.activeTool === 'spray' ? 0.048 : isApplying ? 0.004 : 0.018;
    this.targetPos.copy(hit.point).addScaledVector(n, standOff);

    // Build stable orthonormal surface frame (Y = outward scalp normal, Z = stroke direction or downward)
    const refUp = strokeDir && strokeDir.lengthSq() > 0.001 ? strokeDir.clone() : new THREE.Vector3(0, -1, 0);
    const xAxis = new THREE.Vector3().crossVectors(n, refUp);
    if (xAxis.lengthSq() < 1e-4) xAxis.set(1, 0, 0);
    xAxis.normalize();
    const zAxis = new THREE.Vector3().crossVectors(xAxis, n).normalize();
    const mat = new THREE.Matrix4().makeBasis(xAxis, n, zAxis);
    this.targetQuat.setFromRotationMatrix(mat);

    const lerpRate = Math.min(1.0, dt * 26.0);
    this.currentPos.lerp(this.targetPos, lerpRate);
    this.currentQuat.slerp(this.targetQuat, Math.min(1.0, dt * 16.0));

    this.root.position.copy(this.currentPos);
    this.root.quaternion.copy(this.currentQuat);

    // Tactile active tool micro-animations!
    if (this.activeTool === 'clipper' && this.clipperBlade) {
      const vib = isApplying ? Math.sin(time * 280.0) * 0.0022 : Math.sin(time * 120.0) * 0.0005;
      this.clipperBlade.position.x = vib;
      if (isApplying) {
        this.root.position.x += (Math.random() - 0.5) * 0.0008;
        this.root.position.y += (Math.random() - 0.5) * 0.0008;
      }
    } else if (this.activeTool === 'shears') {
      if (isApplying && this.snipAnim <= 0.05) this.snipAnim = 1.0;
      this.snipAnim = Math.max(0, this.snipAnim - dt * 5.8);
      const openAngle = 0.06 + Math.sin(this.snipAnim * Math.PI) * 0.36;
      this.shearBladeA.rotation.y = openAngle;
      this.shearBladeB.rotation.y = -openAngle;
    } else if (this.activeTool === 'spray' && this.sprayTrigger) {
      this.sprayTrigger.rotation.x = isApplying ? 0.42 : 0.0;
    } else if (this.activeTool === 'razor' && dryWarn) {
      this.root.position.x += (Math.random() - 0.5) * 0.0025;
    }

    // Orient reticle flush onto the scalp
    this.reticle.position.copy(hit.point).addScaledVector(n, 0.003);
    this.reticle.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    this.reticle.material.color.setHex(
      dryWarn ? 0xe8483c : isApplying ? 0xffe49e : 0xd8c394
    );
    this.reticle.material.opacity = isApplying ? 0.92 : 0.58;
  }
}
