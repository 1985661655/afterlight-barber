import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import {
  createBarbershopWallMaterial,
  createOakFloorMaterial,
  createBakedSurfaceMaterial,
  createGodRayMaterial,
} from '../engine/AfterlightShaders.js';

export const ROOM = {
  minX: -3.0,
  maxX: 3.0,
  minY: 0.0,
  maxY: 3.6,
  minZ: -2.6,
  maxZ: 3.2,
  width: 6.0,
  height: 3.6,
  depth: 5.8,
  chairPos: new THREE.Vector3(0.0, 0.0, -0.55),
  headAnchorY: 1.38,
};

/**
 * Creates a transparent canvas texture with reverse gold-leaf Parisian window lettering
 * ("BARBIER · COIFFEUR") just like classic Left Bank Paris salons.
 */
function createWindowLetteringTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);

  // Draw slightly mirrored (viewed from inside the shop!) ornate gilded lettering
  ctx.save();
  ctx.translate(c.width, 0);
  ctx.scale(-1, 1);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(222, 186, 108, 0.72)';
  ctx.strokeStyle = 'rgba(72, 48, 16, 0.55)';
  ctx.lineWidth = 2.5;
  ctx.font = '600 44px Georgia, "Times New Roman", serif';
  ctx.strokeText('BARBIER · COIFFEUR', 256, 110);
  ctx.fillText('BARBIER · COIFFEUR', 256, 110);

  ctx.font = 'italic 22px Georgia, serif';
  ctx.fillStyle = 'rgba(225, 194, 122, 0.58)';
  ctx.fillText('ATELIER LUMIÈRE — PARIS', 256, 156);

  // Subtle decorative gold filigree rule
  ctx.strokeStyle = 'rgba(222, 186, 108, 0.52)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(86, 134);
  ctx.lineTo(426, 134);
  ctx.stroke();

  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates striped red-white-blue helical barber pole glass texture.
 */
function createBarberPoleTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f4efe2';
  ctx.fillRect(0, 0, 256, 512);
  ctx.save();
  for (let i = -8; i < 16; i++) {
    const y = i * 64;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y + 128);
    ctx.lineTo(256, y + 150);
    ctx.lineTo(0, y + 22);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? '#a81c22' : '#18366b';
    ctx.fill();
  }
  ctx.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds the entire Parisian Luxury Barbershop scene synced with tools/bake_gi.cpp.
 */
export class BarbershopScene {
  constructor(scene, renderer, giLoader, sharedUniforms) {
    this.scene = scene;
    this.renderer = renderer;
    this.gi = giLoader;
    this.sharedUniforms = sharedUniforms;

    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.chairSwivelGroup = new THREE.Group();
    this.mirrorReflector = null;
    this.godRaysGroup = new THREE.Group();
    this.dustPoints = null;
    this.barberPoleCylinder = null;
    this.serviceBellMesh = null;
    this.inspectionLampHead = null;
    this.pendantLights = [];
    this.sunLight = null;
    this.fillLight = null;
    this.dynLampLight = null;

    this.textures = {};
  }

  async init() {
    const loader = new THREE.TextureLoader();
    const loadTex = (url, repeat = true) =>
      new Promise((resolve) => {
        loader.load(url, (t) => {
          if (repeat) {
            t.wrapS = THREE.RepeatWrapping;
            t.wrapT = THREE.RepeatWrapping;
          }
          t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
          resolve(t);
        });
      });

    const [tileAlb, oakAlb, marbleAlb, plasterAlb, leatherAlb, parisFacade] = await Promise.all([
      loadTex('./textures/tile_glaze_albedo.jpg', true),
      loadTex('./textures/oak_herringbone_albedo.jpg', true),
      loadTex('./textures/marble_carrara_albedo.jpg', true),
      loadTex('./textures/plaster_paris_albedo.jpg', true),
      loadTex('./textures/leather_oxblood_albedo.jpg', true),
      loadTex('./textures/paris_street_facade.jpg', false),
    ]);

    leatherAlb.colorSpace = THREE.SRGBColorSpace;
    parisFacade.colorSpace = THREE.SRGBColorSpace;
    this.textures = { tileAlb, oakAlb, marbleAlb, plasterAlb, leatherAlb, parisFacade };

    this._buildLighting();
    this._buildRoomShell();
    this._buildArchedWindows();
    this._buildCounterAndMirror();
    this._buildPendantLamps();
    this._buildBarberChair();
    this._buildSalonProps();
    this._buildVolumetricShaftsAndDust();

    // Generate clean procedural PMREM environment for chrome, brass, glass & eyes
    this._buildSalonEnvMap();
  }

  _buildLighting() {
    // Main Golden-Hour Sun Light pouring through the arched windows on the left (-X -> +X)
    const sunDir = new THREE.Vector3(-0.76, 0.43, 0.48).normalize();
    this.sunLight = new THREE.DirectionalLight(0xffcf8b, 2.55);
    this.sunLight.position.copy(sunDir).multiplyScalar(8.5);
    this.sunLight.target.position.set(0.0, 1.1, -0.55);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 2.0;
    this.sunLight.shadow.camera.far = 16.0;
    this.sunLight.shadow.camera.left = -2.2;
    this.sunLight.shadow.camera.right = 2.2;
    this.sunLight.shadow.camera.top = 2.4;
    this.sunLight.shadow.camera.bottom = -1.6;
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.015;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Subtle cool sky fill from window direction (balances warm bounced oak GI)
    this.fillLight = new THREE.HemisphereLight(0xcfe0ff, 0x704a2b, 0.55);
    this.scene.add(this.fillLight);

    // Warm Edison pendant point lights for PBR props/chair/head speculars
    const p1 = new THREE.PointLight(0xffbe73, 2.2, 6.5, 1.8);
    p1.position.set(-1.05, 2.58, -1.55);
    const p2 = new THREE.PointLight(0xffbe73, 2.2, 6.5, 1.8);
    p2.position.set(1.05, 2.58, -1.55);
    this.scene.add(p1, p2);
    this.pendantLights.push(p1, p2);

    // Articulated Dynamic Barber Inspection Lamp (tracks working side of the head!)
    this.dynLampLight = new THREE.PointLight(0xffe7c2, 1.5, 4.2, 1.7);
    this.dynLampLight.position.set(0.55, 1.85, -0.15);
    this.scene.add(this.dynLampLight);
  }

  _buildRoomShell() {
    const { tileAlb, oakAlb, plasterAlb } = this.textures;

    // 1. Herringbone Oak Floor
    const floorLM = this.gi.getLightmap('floor');
    const floorMat = createOakFloorMaterial({
      oakAlbedo: oakAlb,
      directLightmap: floorLM.direct,
      indirectLightmap: floorLM.indirect,
      sharedUniforms: this.sharedUniforms,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.width, ROOM.depth), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, (ROOM.minZ + ROOM.maxZ) * 0.5);
    this.root.add(floor);

    // Shadow-receiving transparent overlay plane so dynamic chair/customer cast real sun shadows on floor!
    const floorShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(ROOM.width, ROOM.depth),
      new THREE.ShadowMaterial({ opacity: 0.34 })
    );
    floorShadow.rotation.x = -Math.PI / 2;
    floorShadow.position.set(0, 0.002, (ROOM.minZ + ROOM.maxZ) * 0.5);
    floorShadow.receiveShadow = true;
    this.root.add(floorShadow);

    // 2. Aged Parisian Lime Plaster Ceiling
    const ceilLM = this.gi.getLightmap('ceiling');
    const ceilMat = createBakedSurfaceMaterial({
      albedoMap: plasterAlb,
      directLightmap: ceilLM.direct,
      indirectLightmap: ceilLM.indirect,
      sharedUniforms: this.sharedUniforms,
      tileRepeat: 2.5,
      roughness: 0.90,
      tint: new THREE.Color(0.95, 0.91, 0.83),
    });
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.width, ROOM.depth), ceilMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, ROOM.height, (ROOM.minZ + ROOM.maxZ) * 0.5);
    this.root.add(ceiling);

    // Ornate Parisian plaster crown molding border around ceiling
    const corniceMat = new THREE.MeshStandardMaterial({
      color: 0xd9cfb8,
      roughness: 0.84,
      metalness: 0.0,
    });
    const addCornice = (w, h, d, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), corniceMat);
      m.position.set(x, y, z);
      this.root.add(m);
    };
    addCornice(ROOM.width, 0.14, 0.12, 0, ROOM.height - 0.07, ROOM.minZ + 0.06);
    addCornice(ROOM.width, 0.14, 0.12, 0, ROOM.height - 0.07, ROOM.maxZ - 0.06);
    addCornice(0.12, 0.14, ROOM.depth, ROOM.maxX - 0.06, ROOM.height - 0.07, 0.3);
    addCornice(0.12, 0.14, ROOM.depth, ROOM.minX + 0.06, ROOM.height - 0.07, 0.3);

    // 3. Front Mirror Wall (Z = -2.6)
    const frontLM = this.gi.getLightmap('wall_front');
    const frontWall = new THREE.Mesh(
      new THREE.PlaneGeometry(ROOM.width, ROOM.height),
      createBarbershopWallMaterial({
        tileAlbedo: tileAlb,
        plasterAlbedo: plasterAlb,
        directLightmap: frontLM.direct,
        indirectLightmap: frontLM.indirect,
        sharedUniforms: this.sharedUniforms,
        wallLength: ROOM.width,
        wallHeight: ROOM.height,
      })
    );
    frontWall.position.set(0, ROOM.height * 0.5, ROOM.minZ);
    this.root.add(frontWall);

    // 4. Back Wall (Z = +3.2)
    const backLM = this.gi.getLightmap('wall_back');
    const backWall = new THREE.Mesh(
      new THREE.PlaneGeometry(ROOM.width, ROOM.height),
      createBarbershopWallMaterial({
        tileAlbedo: tileAlb,
        plasterAlbedo: plasterAlb,
        directLightmap: backLM.direct,
        indirectLightmap: backLM.indirect,
        sharedUniforms: this.sharedUniforms,
        wallLength: ROOM.width,
        wallHeight: ROOM.height,
      })
    );
    backWall.rotation.y = Math.PI;
    backWall.position.set(0, ROOM.height * 0.5, ROOM.maxZ);
    this.root.add(backWall);

    // 5. Right Wall (X = +3.0)
    const rightLM = this.gi.getLightmap('wall_right');
    const rightWall = new THREE.Mesh(
      new THREE.PlaneGeometry(ROOM.depth, ROOM.height),
      createBarbershopWallMaterial({
        tileAlbedo: tileAlb,
        plasterAlbedo: plasterAlb,
        directLightmap: rightLM.direct,
        indirectLightmap: rightLM.indirect,
        sharedUniforms: this.sharedUniforms,
        wallLength: ROOM.depth,
        wallHeight: ROOM.height,
      })
    );
    rightWall.rotation.y = -Math.PI / 2;
    rightWall.position.set(ROOM.maxX, ROOM.height * 0.5, (ROOM.minZ + ROOM.maxZ) * 0.5);
    this.root.add(rightWall);

    // 6. Left Window Wall (X = -3.0) with REAL arched cutouts matching tools/bake_gi.cpp!
    const leftLM = this.gi.getLightmap('wall_left');
    // Shape in wall-local coords: sx in [0..5.8] corresponds to z from +3.2 -> -2.6 (u = sx / 5.8)
    // sy in [0..3.6] corresponds to y from 0 -> 3.6 (v = sy / 3.6)
    const wallShape = new THREE.Shape();
    wallShape.moveTo(0, 0);
    wallShape.lineTo(ROOM.depth, 0);
    wallShape.lineTo(ROOM.depth, ROOM.height);
    wallShape.lineTo(0, ROOM.height);
    wallShape.closePath();

    const addArchHole = (zCenter) => {
      // sx = ROOM.maxZ - z
      const cx = ROOM.maxZ - zCenter;
      const hw = 0.72;
      const yBot = 0.25;
      const ySpring = 2.52;
      const hole = new THREE.Path();
      hole.moveTo(cx - hw, yBot);
      hole.lineTo(cx + hw, yBot);
      hole.lineTo(cx + hw, ySpring);
      hole.absarc(cx, ySpring, hw, 0, Math.PI, false);
      hole.lineTo(cx - hw, yBot);
      wallShape.holes.push(hole);
    };
    addArchHole(-0.85);
    addArchHole(1.25);

    const leftGeom = new THREE.ShapeGeometry(wallShape, 24);
    // Normalize UVs exactly to [0, 1] matching bake_gi.cpp wall_left mapping!
    const posAttr = leftGeom.attributes.position;
    const uvAttr = leftGeom.attributes.uv;
    for (let i = 0; i < posAttr.count; i++) {
      const sx = posAttr.getX(i);
      const sy = posAttr.getY(i);
      uvAttr.setXY(i, sx / ROOM.depth, sy / ROOM.height);
      // Center geometry so sx=0 -> local x = -depth/2, sy=0 -> local y = -height/2
      posAttr.setXY(i, sx - ROOM.depth * 0.5, sy - ROOM.height * 0.5);
    }
    leftGeom.computeVertexNormals();

    const leftWall = new THREE.Mesh(
      leftGeom,
      createBarbershopWallMaterial({
        tileAlbedo: tileAlb,
        plasterAlbedo: plasterAlb,
        directLightmap: leftLM.direct,
        indirectLightmap: leftLM.indirect,
        sharedUniforms: this.sharedUniforms,
        wallLength: ROOM.depth,
        wallHeight: ROOM.height,
      })
    );
    leftWall.rotation.y = Math.PI / 2;
    leftWall.position.set(ROOM.minX, ROOM.height * 0.5, (ROOM.minZ + ROOM.maxZ) * 0.5);
    this.root.add(leftWall);
  }

  _buildArchedWindows() {
    const creamWood = new THREE.MeshStandardMaterial({
      color: 0xe6decb,
      roughness: 0.58,
      metalness: 0.04,
    });
    const wroughtIron = new THREE.MeshStandardMaterial({
      color: 0x1d1c1a,
      roughness: 0.42,
      metalness: 0.82,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd4aa55,
      roughness: 0.25,
      metalness: 0.92,
    });
    const letteringTex = createWindowLetteringTexture();
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xfff8eb,
      transparent: true,
      opacity: 0.14,
      roughness: 0.06,
      metalness: 0.0,
      reflectivity: 0.9,
      depthWrite: false,
    });
    const letterMat = new THREE.MeshBasicMaterial({
      map: letteringTex,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const buildWindow = (zCenter) => {
      const g = new THREE.Group();
      g.position.set(ROOM.minX, 0, zCenter);

      // Deep Parisian stone reveal jambs + sill
      const revealDepth = 0.36;
      const sill = new THREE.Mesh(new THREE.BoxGeometry(revealDepth + 0.08, 0.08, 1.56), creamWood);
      sill.position.set(-revealDepth * 0.5 + 0.02, 0.23, 0);
      g.add(sill);

      const leftJamb = new THREE.Mesh(new THREE.BoxGeometry(revealDepth, 2.32, 0.08), creamWood);
      leftJamb.position.set(-revealDepth * 0.5, 1.40, -0.74);
      const rightJamb = leftJamb.clone();
      rightJamb.position.z = 0.74;
      g.add(leftJamb, rightJamb);

      // Outer wooden surround casing inside room
      const casingL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.35, 0.09), creamWood);
      casingL.position.set(0.02, 1.41, -0.76);
      const casingR = casingL.clone();
      casingR.position.z = 0.76;
      g.add(casingL, casingR);

      // Arch molding ring
      const archRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.73, 0.055, 12, 32, Math.PI),
        creamWood
      );
      archRing.rotation.y = Math.PI / 2;
      archRing.position.set(-0.04, 2.52, 0);
      g.add(archRing);

      // Central vertical French door mullion + horizontal transom bars
      const centerBar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.98, 0.065), creamWood);
      centerBar.position.set(-0.16, 1.74, 0);
      g.add(centerBar);

      for (const ty of [0.92, 1.72, 2.48]) {
        const tBar = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.05, 1.44), creamWood);
        tBar.position.set(-0.16, ty, 0);
        g.add(tBar);
      }

      // Wrought iron Parisian Juliet railing bars at bottom
      for (let i = -5; i <= 5; i++) {
        if (i === 0) continue;
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.64, 8), wroughtIron);
        bar.position.set(-0.24, 0.59, i * 0.13);
        g.add(bar);
      }
      // Brass espagnolette door handle
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 10), brassMat);
      handle.position.set(-0.11, 1.18, 0.04);
      g.add(handle);

      // Glass pane + gilded reverse lettering ("BARBIER · COIFFEUR")
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 2.85), glassMat);
      pane.rotation.y = Math.PI / 2;
      pane.position.set(-0.18, 1.72, 0);
      g.add(pane);

      const letters = new THREE.Mesh(new THREE.PlaneGeometry(1.36, 0.68), letterMat);
      letters.rotation.y = Math.PI / 2;
      letters.position.set(-0.15, 2.08, 0);
      g.add(letters);

      this.root.add(g);
    };

    buildWindow(-0.85);
    buildWindow(1.25);

    // Sunlit Parisian Haussmann street facade outside the windows (HDR emissive glow!)
    const streetBackdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(14.5, 8.2),
      new THREE.MeshBasicMaterial({
        map: this.textures.parisFacade,
        color: new THREE.Color(1.65, 1.48, 1.24), // Bright HDR sunlit exterior!
      })
    );
    streetBackdrop.rotation.y = Math.PI / 2;
    streetBackdrop.position.set(-7.6, 2.45, 0.2);
    this.root.add(streetBackdrop);
  }

  _buildCounterAndMirror() {
    const { marbleAlb } = this.textures;
    const counterLM = this.gi.getLightmap('counter_top');

    // 1. Carrara Marble Counter Top (exact match with bake_gi.cpp!)
    const marbleMat = createBakedSurfaceMaterial({
      albedoMap: marbleAlb,
      directLightmap: counterLM.direct,
      indirectLightmap: counterLM.indirect,
      sharedUniforms: this.sharedUniforms,
      tileRepeat: 2.2,
      roughness: 0.14,
      tint: new THREE.Color(0.98, 0.96, 0.93),
      wetSinkCenter: new THREE.Vector3(0.0, 0.88, -2.26),
    });

    const counterTop = new THREE.Mesh(new THREE.PlaneGeometry(4.9, 0.68), marbleMat);
    counterTop.rotation.x = -Math.PI / 2;
    counterTop.position.set(0, 0.882, -2.26);
    this.root.add(counterTop);

    // Counter thick marble bullnose edge slab & apron
    const marbleSideMat = new THREE.MeshStandardMaterial({
      map: marbleAlb,
      roughness: 0.22,
      metalness: 0.02,
      color: 0xf4efe8,
    });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(4.9, 0.12, 0.68), marbleSideMat);
    slab.position.set(0, 0.82, -2.26);
    slab.castShadow = true;
    slab.receiveShadow = true;
    this.root.add(slab);

    // Marble backsplash lip
    const splash = new THREE.Mesh(new THREE.BoxGeometry(4.9, 0.14, 0.04), marbleSideMat);
    splash.position.set(0, 0.95, -2.58);
    this.root.add(splash);

    // Dark walnut under-counter side cabinets
    const walnutMat = new THREE.MeshStandardMaterial({
      color: 0x3b2214,
      roughness: 0.45,
      metalness: 0.05,
    });
    for (const sx of [-1.90, 1.90]) {
      const cab = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.76, 0.56), walnutMat);
      cab.position.set(sx, 0.38, -2.30);
      cab.castShadow = true;
      cab.receiveShadow = true;
      this.root.add(cab);

      // Brass cabinet drawer knobs
      const knobMat = new THREE.MeshStandardMaterial({ color: 0xdab25d, roughness: 0.24, metalness: 0.92 });
      for (const dy of [0.22, 0.54]) {
        const knob = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 12), knobMat);
        knob.position.set(sx, dy, -2.01);
        this.root.add(knob);
      }
    }

    // Porcelain Wash Basin + Antique Brass Faucet
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd8ad56,
      roughness: 0.22,
      metalness: 0.94,
    });
    const porcelainMat = new THREE.MeshPhysicalMaterial({
      color: 0xf7f5ef,
      roughness: 0.08,
      clearcoat: 0.9,
      clearcoatRoughness: 0.06,
    });
    const basinRim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.025, 14, 36), porcelainMat);
    basinRim.rotation.x = Math.PI / 2;
    basinRim.scale.set(1.25, 0.9, 1);
    basinRim.position.set(0, 0.885, -2.25);
    this.root.add(basinRim);

    const basinInner = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.16, 0.15, 28, 1, false),
      new THREE.MeshStandardMaterial({ color: 0xe6e2d8, roughness: 0.12 })
    );
    basinInner.scale.set(1.22, 1, 0.88);
    basinInner.position.set(0, 0.815, -2.25);
    this.root.add(basinInner);

    // Swan-neck vintage brass faucet
    const faucetCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.88, -2.47),
      new THREE.Vector3(0, 1.07, -2.46),
      new THREE.Vector3(0, 1.11, -2.36),
      new THREE.Vector3(0, 1.03, -2.31),
    ]);
    const faucetTube = new THREE.Mesh(new THREE.TubeGeometry(faucetCurve, 20, 0.013, 12, false), brassMat);
    this.root.add(faucetTube);

    for (const hx of [-0.09, 0.09]) {
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.06, 12), brassMat);
      stem.position.set(hx, 0.91, -2.46);
      const cross1 = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.065, 8), brassMat);
      cross1.rotation.z = Math.PI / 2;
      cross1.position.set(hx, 0.94, -2.46);
      this.root.add(stem, cross1);
    }

    // 2. GRAND ORNATE BAROQUE WALL MIRROR — TRUE REAL-TIME PLANAR REFLECTOR!
    const mirrorW = 1.48;
    const mirrorH = 1.46;
    const mirrorCenterY = 1.86;
    const mirrorZ = -2.535;

    const mirrorGeom = new THREE.PlaneGeometry(mirrorW, mirrorH);
    this.mirrorReflector = new Reflector(mirrorGeom, {
      clipBias: 0.003,
      textureWidth: 768,
      textureHeight: 768,
      color: 0xd4cfc0, // Subtle antique Parisian silvered-glass patina!
    });
    this.mirrorReflector.position.set(0, mirrorCenterY, mirrorZ);
    this.root.add(this.mirrorReflector);

    // Ornate carved antique gold-brass Baroque frame surrounding the mirror
    const goldFrameMat = new THREE.MeshStandardMaterial({
      color: 0xa67c32,
      roughness: 0.34,
      metalness: 0.88,
    });
    const fThick = 0.095;
    const fDepth = 0.085;
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(mirrorW + fThick * 2, fThick, fDepth), goldFrameMat);
    topBar.position.set(0, mirrorCenterY + mirrorH * 0.5 + fThick * 0.5, mirrorZ + 0.015);
    const botBar = topBar.clone();
    botBar.position.y = mirrorCenterY - mirrorH * 0.5 - fThick * 0.5;
    const leftBar = new THREE.Mesh(new THREE.BoxGeometry(fThick, mirrorH, fDepth), goldFrameMat);
    leftBar.position.set(-mirrorW * 0.5 - fThick * 0.5, mirrorCenterY, mirrorZ + 0.015);
    const rightBar = leftBar.clone();
    rightBar.position.x = mirrorW * 0.5 + fThick * 0.5;
    this.root.add(topBar, botBar, leftBar, rightBar);

    // Sculpted Baroque crown crest ornament atop the mirror
    const crest = new THREE.Mesh(new THREE.SphereGeometry(0.16, 18, 12), goldFrameMat);
    crest.scale.set(2.4, 0.72, 0.35);
    crest.position.set(0, mirrorCenterY + mirrorH * 0.5 + fThick + 0.04, mirrorZ + 0.02);
    this.root.add(crest);

    for (const cx of [-0.28, 0.28]) {
      const scroll = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.022, 10, 18), goldFrameMat);
      scroll.position.set(cx, mirrorCenterY + mirrorH * 0.5 + fThick + 0.01, mirrorZ + 0.03);
      this.root.add(scroll);
    }

    // 3. Counter Props: Amber Glass Apothecary Bottles, Hot Towels, Leather Strops, Service Bell!
    const amberGlass = new THREE.MeshPhysicalMaterial({
      color: 0x9b4b12,
      roughness: 0.08,
      metalness: 0.0,
      transmission: 0.55,
      thickness: 0.05,
      clearcoat: 1.0,
    });
    const darkGlass = new THREE.MeshPhysicalMaterial({
      color: 0x16422c,
      roughness: 0.09,
      transmission: 0.45,
      thickness: 0.05,
      clearcoat: 1.0,
    });

    const addBottle = (x, z, h, r, mat) => {
      const g = new THREE.Group();
      g.position.set(x, 0.882, z);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 16), mat);
      body.position.y = h * 0.5;
      body.castShadow = true;
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.38, r * 0.6, h * 0.28, 12), mat);
      neck.position.y = h + h * 0.14;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.44, r * 0.44, 0.026, 12), brassMat);
      cap.position.y = h + h * 0.28 + 0.012;
      g.add(body, neck, cap);
      this.root.add(g);
    };

    addBottle(-0.76, -2.35, 0.19, 0.036, amberGlass);
    addBottle(-0.64, -2.39, 0.15, 0.030, amberGlass);
    addBottle(-0.54, -2.32, 0.13, 0.028, darkGlass);
    addBottle(0.68, -2.36, 0.20, 0.038, amberGlass);
    addBottle(0.80, -2.33, 0.14, 0.030, darkGlass);

    // Folded warm white cotton hot towels stack
    const towelMat = new THREE.MeshStandardMaterial({ color: 0xede7dc, roughness: 0.92 });
    for (let i = 0; i < 3; i++) {
      const tw = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.038, 0.18), towelMat);
      tw.position.set(-1.18, 0.901 + i * 0.04, -2.28);
      tw.rotation.y = (i - 1) * 0.07;
      tw.castShadow = true;
      this.root.add(tw);
    }

    // Hanging vintage leather razor strops on counter edge
    const stropMat = new THREE.MeshStandardMaterial({ color: 0x5c3119, roughness: 0.58 });
    for (const sx of [0.58, 0.88]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.005, 8, 16), brassMat);
      ring.position.set(sx, 0.77, -1.91);
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.48, 0.009), stropMat);
      strap.position.set(sx, 0.52, -1.91);
      this.root.add(ring, strap);
    }

    // Brass Barber Service Bell (visual cue on right side of counter)
    const bellGroup = new THREE.Group();
    bellGroup.position.set(1.16, 0.882, -2.18);
    const bellBase = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.062, 0.015, 20), walnutMat);
    bellBase.position.y = 0.008;
    const bellDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.052, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55),
      brassMat
    );
    bellDome.position.y = 0.015;
    const bellBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.018, 12), brassMat);
    bellBtn.position.y = 0.072;
    bellGroup.add(bellBase, bellDome, bellBtn);
    this.serviceBellMesh = bellGroup;
    this.root.add(bellGroup);
  }

  _buildPendantLamps() {
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xcba04a,
      roughness: 0.25,
      metalness: 0.92,
    });
    const cordMat = new THREE.MeshStandardMaterial({ color: 0x1a1815, roughness: 0.8 });
    const glassShadeMat = new THREE.MeshPhysicalMaterial({
      color: 0xfff0d4,
      emissive: 0xffb866,
      emissiveIntensity: 0.55,
      roughness: 0.22,
      transmission: 0.65,
      thickness: 0.02,
      side: THREE.DoubleSide,
    });
    const bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.0, 2.1, 1.1) });

    for (const lx of [-1.18, 1.18]) {
      const g = new THREE.Group();
      g.position.set(lx, ROOM.height, -1.62);

      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.82, 8), cordMat);
      cord.position.y = -0.41;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.052, 0.075, 16), brassMat);
      cap.position.y = -0.82;
      const shade = new THREE.Mesh(
        new THREE.ConeGeometry(0.18, 0.13, 24, 1, true),
        glassShadeMat
      );
      shade.position.y = -0.92;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.030, 12, 12), bulbMat);
      bulb.position.y = -0.94;

      g.add(cord, cap, shade, bulb);
      this.root.add(g);
    }

    // Ceiling-mounted articulated vintage brass task lamp stem (stays cleanly out of mirror view!)
    const inspGroup = new THREE.Group();
    inspGroup.position.set(0.82, 2.52, -0.25);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.08, 10), brassMat);
    stem.position.y = 0.54;
    const dome = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.085, 20, 1, true), brassMat);
    dome.rotation.z = 0.35;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 10), bulbMat);
    bulb.position.set(-0.015, -0.025, 0);
    inspGroup.add(stem, dome, bulb);
    this.inspectionLampHead = inspGroup;
    this.root.add(inspGroup);
  }

  _buildBarberChair() {
    const { leatherAlb } = this.textures;
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xe6e8eb,
      roughness: 0.11,
      metalness: 0.96,
    });
    const castChrome = new THREE.MeshStandardMaterial({
      color: 0xbac0c8,
      roughness: 0.24,
      metalness: 0.90,
    });
    const leatherMat = new THREE.MeshPhysicalMaterial({
      map: leatherAlb,
      color: 0x6b1e1a,
      roughness: 0.48,
      metalness: 0.02,
      clearcoat: 0.14,
      clearcoatRoughness: 0.58,
    });

    const baseGroup = new THREE.Group();
    baseGroup.position.copy(ROOM.chairPos);
    this.root.add(baseGroup);

    // Classic Belmont Heavy Circular Chrome Pedestal Base
    const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.055, 36), chromeMat);
    basePlate.position.y = 0.028;
    basePlate.castShadow = true;
    basePlate.receiveShadow = true;
    const baseDome = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.28, 0.13, 28), chromeMat);
    baseDome.position.y = 0.11;
    const hydraulicCol = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.075, 0.38, 24), chromeMat);
    hydraulicCol.position.y = 0.34;
    const pumpBar = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.022, 0.032), castChrome);
    pumpBar.position.set(0.24, 0.18, 0.16);
    baseGroup.add(basePlate, baseDome, hydraulicCol, pumpBar);

    // Swivel Upper Chair Group (rotates smoothly with the customer!)
    this.chairSwivelGroup.position.copy(ROOM.chairPos);
    this.root.add(this.chairSwivelGroup);

    // Seat frame + plush tufted oxblood cushion
    const seatFrame = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.07, 0.56), castChrome);
    seatFrame.position.set(0, 0.53, 0);
    seatFrame.castShadow = true;

    const seatCushion = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.13, 0.52), leatherMat);
    seatCushion.position.set(0, 0.62, 0.01);
    seatCushion.castShadow = true;
    seatCushion.receiveShadow = true;

    const backCushion = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.54, 0.12), leatherMat);
    backCushion.position.set(0, 0.92, -0.24);
    backCushion.rotation.x = -0.10;
    backCushion.castShadow = true;

    // Sculpted chrome armrests with padded oxblood leather tops
    for (const sx of [-0.30, 0.30]) {
      const armPostF = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.28, 12), chromeMat);
      armPostF.position.set(sx, 0.69, 0.18);
      const armPostB = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.26, 12), chromeMat);
      armPostB.position.set(sx, 0.68, -0.18);
      const armTop = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.042, 0.44), leatherMat);
      armTop.position.set(sx, 0.84, 0.0);
      armTop.castShadow = true;
      this.chairSwivelGroup.add(armPostF, armPostB, armTop);
    }

    // Chrome footrest assembly extending toward local +Z (front of chair)
    const footArmL = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.42, 10), chromeMat);
    footArmL.rotation.x = 0.55;
    footArmL.position.set(-0.22, 0.38, 0.34);
    const footArmR = footArmL.clone();
    footArmR.position.x = 0.22;
    const footPlate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.024, 0.20), castChrome);
    footPlate.position.set(0, 0.22, 0.48);

    // Classic headrest stem behind neck
    const headStem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.16, 12), chromeMat);
    headStem.position.set(0, 1.21, -0.27);
    const headrest = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.24, 16), leatherMat);
    headrest.rotation.z = Math.PI / 2;
    headrest.position.set(0, 1.28, -0.27);

    // Tailored Vintage Parisian Striped Barber Cape cleanly enveloping neck & full draped shoulders!
    const capeTex = this._createBarberCapeTexture();
    const capeMat = new THREE.MeshStandardMaterial({
      map: capeTex,
      roughness: 0.82,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    // Lathe profile for authentic fitted collar -> broad curved draped shoulders -> flowing skirt!
    const capePts = [
      new THREE.Vector2(0.072, 0.64), // snug around neck right inside white paper collar
      new THREE.Vector2(0.115, 0.61), // base of neck
      new THREE.Vector2(0.245, 0.54), // rounded draped shoulders (completely encloses bust!)
      new THREE.Vector2(0.295, 0.44), // upper arms draped under linen
      new THREE.Vector2(0.345, 0.24), // mid chest drape
      new THREE.Vector2(0.405, 0.00), // lap hem
    ];
    const capeGeom = new THREE.LatheGeometry(capePts, 40);
    // Add organic fabric folds & slight forward lap sweep
    const cPos = capeGeom.attributes.position;
    for (let i = 0; i < cPos.count; i++) {
      const x = cPos.getX(i);
      const y = cPos.getY(i);
      const z = cPos.getZ(i);
      const t = Math.max(0, 1.0 - y / 0.64); // 0 at collar, 1 at hem
      const ang = Math.atan2(x, z);
      const fold = Math.sin(ang * 10.0) * 0.012 * t;
      // Slightly oval horizontally for natural human shoulder breadth
      cPos.setX(i, x * (1.12 - 0.10 * t) + Math.cos(ang) * fold);
      cPos.setZ(i, z * 0.88 + t * t * 0.15 + Math.sin(ang) * fold);
    }
    capeGeom.computeVertexNormals();
    const capeMesh = new THREE.Mesh(capeGeom, capeMat);
    capeMesh.position.set(0, 0.645, -0.01);
    capeMesh.castShadow = true;
    capeMesh.receiveShadow = true;

    // Crisp fitted white barber paper neck-strip collar hugging right around the neck!
    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(0.075, 0.017, 14, 32),
      new THREE.MeshStandardMaterial({ color: 0xf6f3eb, roughness: 0.92 })
    );
    collar.rotation.x = Math.PI / 2 + 0.08;
    collar.position.set(0, 1.282, 0.005);

    this.chairSwivelGroup.add(
      seatFrame,
      seatCushion,
      backCushion,
      footArmL,
      footArmR,
      footPlate,
      headStem,
      headrest,
      capeMesh,
      collar
    );
  }

  _createBarberCapeTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#18241d'; // deep heritage bottle-green / charcoal woven linen
    ctx.fillRect(0, 0, 512, 512);
    // Crisp vintage Parisian ivory pinstripes
    ctx.fillStyle = '#d9cfba';
    for (let x = 0; x < 512; x += 32) {
      ctx.fillRect(x, 0, 3, 512);
      ctx.fillStyle = 'rgba(205, 165, 92, 0.42)';
      ctx.fillRect(x + 7, 0, 1, 512);
      ctx.fillStyle = '#d9cfba';
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 1.5);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _buildSalonProps() {
    const walnutMat = new THREE.MeshStandardMaterial({ color: 0x331d11, roughness: 0.45 });
    const darkWalnut = new THREE.MeshStandardMaterial({ color: 0x22120a, roughness: 0.52 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe6e8eb, roughness: 0.12, metalness: 0.95 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xc99c47, roughness: 0.28, metalness: 0.90 });
    const leatherBenchMat = new THREE.MeshPhysicalMaterial({
      map: this.textures.leatherAlb,
      color: 0x6b1e1a,
      roughness: 0.50,
    });

    // 1. Iconic Spinning Parisian Barber Pole mounted beside the front arched window!
    const poleGroup = new THREE.Group();
    poleGroup.position.set(-2.78, 1.72, -1.85);
    const poleTex = createBarberPoleTexture();
    const poleMat = new THREE.MeshPhysicalMaterial({
      map: poleTex,
      roughness: 0.08,
      clearcoat: 1.0,
      emissive: 0x2b2218,
      emissiveIntensity: 0.28,
    });
    this.barberPoleCylinder = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.58, 24), poleMat);
    const capT = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 12), chromeMat);
    capT.position.y = 0.31;
    const capB = capT.clone();
    capB.position.y = -0.31;
    const glassCase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.082, 0.082, 0.60, 20),
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.20,
        roughness: 0.05,
        metalness: 0.0,
        depthWrite: false,
      })
    );
    poleGroup.add(this.barberPoleCylinder, capT, capB, glassCase);
    this.root.add(poleGroup);

    // 2. Right Wall Detailed Vintage Waiting Bench (walnut frame + oxblood leather cushion + brass feet!)
    const benchSeat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 1.85), leatherBenchMat);
    benchSeat.position.set(2.74, 0.46, 1.22);
    const benchBase = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.06, 1.82), walnutMat);
    benchBase.position.set(2.74, 0.39, 1.22);
    const benchBack = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.40, 1.85), leatherBenchMat);
    benchBack.position.set(2.93, 0.72, 1.22);
    this.root.add(benchSeat, benchBase, benchBack);
    for (const lz of [0.42, 2.02]) {
      for (const lx of [2.58, 2.90]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.015, 0.38, 10), walnutMat);
        leg.position.set(lx, 0.19, lz);
        this.root.add(leg);
      }
    }

    // 3. Detailed Parisian Walnut Apothecary Vitrine Cabinet with Shelves & Tonic Bottles on Right Wall!
    const vitrine = new THREE.Group();
    vitrine.position.set(2.85, 1.82, -0.90);
    const backPanel = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.32, 1.52), darkWalnut);
    backPanel.position.x = 0.12;
    const crownTop = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.07, 1.62), walnutMat);
    crownTop.position.y = 0.66;
    const botTrim = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.06, 1.58), walnutMat);
    botTrim.position.y = -0.66;
    const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.32, 0.06), walnutMat);
    sideL.position.z = -0.74;
    const sideR = sideL.clone();
    sideR.position.z = 0.74;
    vitrine.add(backPanel, crownTop, botTrim, sideL, sideR);

    const bottleColors = [0x8c3f10, 0x16422c, 0x5c2214, 0xc29038];
    for (const sy of [-0.30, 0.04, 0.36]) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.028, 1.46), walnutMat);
      shelf.position.y = sy;
      vitrine.add(shelf);
      // Display vintage apothecary bottles & folded towels along each shelf!
      for (let b = 0; b < 6; b++) {
        const bz = -0.56 + b * 0.22;
        const bh = 0.12 + ((b * 37) % 7) * 0.014;
        const bMat = new THREE.MeshPhysicalMaterial({
          color: bottleColors[(b + Math.round(sy * 10 + 5)) % bottleColors.length],
          roughness: 0.12,
          clearcoat: 1.0,
        });
        const bot = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, bh, 10), bMat);
        bot.position.set(-0.01, sy + 0.014 + bh * 0.5, bz);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.02, 8), brassMat);
        cap.position.set(-0.01, sy + 0.014 + bh + 0.01, bz);
        vitrine.add(bot, cap);
      }
    }
    this.root.add(vitrine);
  }

  _buildVolumetricShaftsAndDust() {
    // 1. Diagonal Volumetric Golden-Hour Light Shafts streaming through the two tall arched windows!
    const rayMat = createGodRayMaterial(this.sharedUniforms);
    const sunDir = new THREE.Vector3(0.76, -0.43, -0.48).normalize(); // direction light travels INTO room
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), sunDir);

    for (const zWin of [-0.85, 1.25]) {
      for (const tilt of [-0.24, 0.24]) {
        const shaft = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 5.2), rayMat);
        shaft.position.set(-1.35, 1.55, zWin - 0.85);
        shaft.quaternion.copy(q);
        shaft.rotateY(tilt);
        this.godRaysGroup.add(shaft);
      }
    }
    this.root.add(this.godRaysGroup);

    // 2. 1,800 Floating Golden Dust & Micro-Hair Motes illuminated by the sunbeams!
    const count = 1800;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      // Concentrate gently inside the sunlit diagonal corridor + around chair
      positions[i * 3 + 0] = -2.8 + Math.random() * 5.2;
      positions[i * 3 + 1] = 0.2 + Math.random() * 2.9;
      positions[i * 3 + 2] = -2.3 + Math.random() * 4.8;
      seeds[i * 3 + 0] = Math.random() * 6.283;
      seeds[i * 3 + 1] = 0.4 + Math.random() * 1.4; // size
      seeds[i * 3 + 2] = Math.random();           // brightness
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));

    const dustMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: this.sharedUniforms.uTime,
        uMoodTint: this.sharedUniforms.uMoodTint,
        uShaftIntensity: this.sharedUniforms.uShaftIntensity,
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aSeed;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          float ph = aSeed.x;
          p.x += sin(uTime * 0.21 + ph) * 0.14;
          p.y += cos(uTime * 0.17 + ph * 1.7) * 0.09 - mod(uTime * 0.015 * aSeed.y, 0.35);
          p.z += sin(uTime * 0.19 + ph * 2.3) * 0.12;

          // Brighter inside the diagonal golden sunbeams entering from X = -3 (NaN-safe square!)
          float b1 = p.z + 0.85 + (p.x + 3.0) * 0.62;
          float b2 = p.z - 1.25 + (p.x + 3.0) * 0.62;
          float inBeam1 = exp(-(b1 * b1) * 1.35);
          float inBeam2 = exp(-(b2 * b2) * 1.35);
          float beam = clamp(inBeam1 + inBeam2, 0.08, 1.0);
          float twinkle = 0.65 + 0.35 * sin(uTime * 1.9 + ph * 5.0);
          vAlpha = beam * twinkle * (0.18 + 0.45 * aSeed.z);

          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp((10.5 * aSeed.y * uPixelRatio) / max(-mv.z, 0.4), 1.5, 8.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform vec3 uMoodTint;
        uniform float uShaftIntensity;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float soft = pow(max(0.0001, 1.0 - d * 2.0), 2.2);
          vec3 col = vec3(1.0, 0.84, 0.54) * uMoodTint;
          gl_FragColor = vec4(col, clamp(soft * vAlpha * uShaftIntensity * 0.85, 0.0, 1.0));
        }
      `,
    });

    this.dustPoints = new THREE.Points(geo, dustMat);
    this.root.add(this.dustPoints);
  }

  _buildSalonEnvMap() {
    // Build a custom virtual room scene matching our sunlit arched windows + emerald walls
    // and bake into PMREM for ultra-realistic reflections on chrome, eyes, blades, and glass!
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x1e221b);

    // Warm sunlit arched window luminous cards on -X
    const winMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 3.2, 1.8) });
    for (const wz of [-1.2, 1.2]) {
      const wCard = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 3.0), winMat);
      wCard.position.set(-4, 0.4, wz);
      wCard.rotation.y = Math.PI / 2;
      envScene.add(wCard);
    }
    // Warm honey oak floor bounce below
    const floorCard = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 10),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.36, 0.20) })
    );
    floorCard.position.set(0, -3.5, 0);
    floorCard.rotation.x = -Math.PI / 2;
    envScene.add(floorCard);

    // Emerald tile wall bounce on +X and -Z
    const emCard = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 6),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.12, 0.34, 0.22) })
    );
    emCard.position.set(4.5, 0, 0);
    emCard.rotation.y = -Math.PI / 2;
    envScene.add(emCard);

    // Warm pendant orbs overhead
    const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.5, 2.3, 1.1) });
    for (const lx of [-1.5, 1.5]) {
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 12), lampMat);
      orb.position.set(lx, 2.8, -2.0);
      envScene.add(orb);
    }

    const envRT = pmrem.fromScene(envScene, 0.035);
    this.scene.environment = envRT.texture;
    pmrem.dispose();
  }

  setMirrorEnabled(enabled) {
    if (this.mirrorReflector) this.mirrorReflector.visible = enabled;
  }

  setShaftsEnabled(enabled) {
    this.godRaysGroup.visible = enabled;
    if (this.dustPoints) this.dustPoints.visible = enabled;
  }

  setInspectionLamp(enabled, focusWorldPos) {
    this.dynLampLight.visible = enabled;
    if (this.inspectionLampHead) this.inspectionLampHead.visible = enabled;
    if (enabled && focusWorldPos) {
      // Position lamp overhead & off to side so it illuminates cleanly without photobombing mirror!
      const lx = THREE.MathUtils.clamp(focusWorldPos.x * 1.4 + 0.72, 0.45, 1.35);
      const ly = 2.48;
      const lz = THREE.MathUtils.clamp(focusWorldPos.z + 0.42, -0.85, 0.45);
      this.dynLampLight.position.lerp(new THREE.Vector3(lx, ly, lz), 0.10);
      if (this.inspectionLampHead) {
        this.inspectionLampHead.position.copy(this.dynLampLight.position);
      }
      this.sharedUniforms.uDynLampPos.value.copy(this.dynLampLight.position);
      this.sharedUniforms.uDynLampColor.value.set(1.05, 0.84, 0.56);
      // Estimated 1-bounce dynamic warm skin/tile reflection from working point
      this.sharedUniforms.uDynBouncePos.value.copy(focusWorldPos);
      this.sharedUniforms.uDynBounceColor.value.set(0.36, 0.27, 0.18);
    } else {
      this.sharedUniforms.uDynLampColor.value.set(0, 0, 0);
      this.sharedUniforms.uDynBounceColor.value.set(0, 0, 0);
    }
  }

  update(dt, time) {
    if (this.barberPoleCylinder) {
      this.barberPoleCylinder.rotation.y += dt * 1.15;
    }
    // Subtle organic Edison filament warm flicker
    const fl = 1.0 + Math.sin(time * 9.3) * 0.012 + Math.sin(time * 23.1) * 0.006;
    for (const p of this.pendantLights) {
      p.intensity = 2.15 * fl;
    }
  }
}
