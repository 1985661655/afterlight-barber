import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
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

function createWindowLetteringTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);

  ctx.save();
  ctx.translate(c.width, 0);
  ctx.scale(-1, 1);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(222, 186, 108, 0.76)';
  ctx.strokeStyle = 'rgba(62, 42, 14, 0.55)';
  ctx.lineWidth = 2.4;
  ctx.font = '600 40px Georgia, "Times New Roman", serif';
  ctx.strokeText('COIFFURE · SALON', 256, 108);
  ctx.fillText('COIFFURE · SALON', 256, 108);

  ctx.font = 'italic 22px Georgia, serif';
  ctx.fillStyle = 'rgba(232, 200, 128, 0.62)';
  ctx.fillText('华城美发屋 · ATELIER LUMIÈRE', 256, 154);

  ctx.strokeStyle = 'rgba(222, 186, 108, 0.52)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(82, 132);
  ctx.lineTo(430, 132);
  ctx.stroke();

  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBarberPoleTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f4efe2';
  ctx.fillRect(0, 0, 256, 512);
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
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createOpenSignTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#182b20';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#d4aa55';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 240, 112);
  ctx.fillStyle = '#f4e6c4';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 34px Georgia, serif';
  ctx.fillText('OUVERT', 128, 52);
  ctx.font = '18px Georgia, serif';
  ctx.fillStyle = '#d6b16a';
  ctx.fillText('欢迎光临 · 华城美发屋', 128, 90);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Helper to normalize a loaded CC0 GLB model onto a clean target height with bottom at y=0.
 */
function normalizeGLB(gltfScene, targetHeight) {
  const box = new THREE.Box3().setFromObject(gltfScene);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const s = targetHeight / Math.max(size.y, 0.001);
  const wrapper = new THREE.Group();
  gltfScene.scale.setScalar(s);
  gltfScene.position.set(-center.x * s, -box.min.y * s, -center.z * s);
  gltfScene.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  wrapper.add(gltfScene);
  return wrapper;
}

/**
 * Builds the flagship Parisian Luxury Hair Salon (华城美发屋 · Atelier Lumière) with:
 * - C++ 4-bounce Path-Traced GI baked walls, oak floor, ceiling & Carrara marble vanity
 * - Real 3D Parisian Boulevard Exterior outside the tall arched windows (true horizon & parallax!)
 * - Real carved French Salon Entrance Doors, Waiting Lounge Sofa, Tool Trolley, Glass Vitrine & Wash Lounge
 * - Sculpted Leather Hydraulic Belmont Barber Chair & Live Planar Baroque Mirror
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
    this.exteriorTrees = [];
    this.pendantLights = [];
    this.sunLight = null;
    this.fillLight = null;
    this.dynLampLight = null;

    this.textures = {};
    this.gltfLoader = new GLTFLoader();
  }

  _loadGLB(url) {
    return new Promise((resolve) => {
      this.gltfLoader.load(
        url,
        (gltf) => resolve(gltf.scene),
        undefined,
        (err) => {
          console.warn('Optional GLB skipped:', url, err);
          resolve(null);
        }
      );
    });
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

    const [tileAlb, oakAlb, marbleAlb, plasterAlb, leatherAlb] = await Promise.all([
      loadTex('./textures/tile_glaze_albedo.jpg', true),
      loadTex('./textures/oak_herringbone_albedo.jpg', true),
      loadTex('./textures/marble_carrara_albedo.jpg', true),
      loadTex('./textures/plaster_paris_albedo.jpg', true),
      loadTex('./textures/leather_oxblood_albedo.jpg', true),
    ]);

    leatherAlb.colorSpace = THREE.SRGBColorSpace;
    this.textures = { tileAlb, oakAlb, marbleAlb, plasterAlb, leatherAlb };

    this._buildLighting();
    this._buildRoomShell();
    this._buildArchedWindows();
    this._buildCounterAndMirror();
    this._buildPendantLamps();
    this._buildBarberChairBase();
    this._buildVolumetricShaftsAndDust();
    this._buildSalonEnvMap();

    // Load all museum-grade CC0 salon furniture, doors, chair seat & true 3D Parisian exterior in parallel!
    await Promise.all([
      this._loadLuxurySalonFixtures(),
      this._buildReal3DParisExterior(),
    ]);
  }

  _buildLighting() {
    const sunDir = new THREE.Vector3(-0.76, 0.43, 0.48).normalize();
    this.sunLight = new THREE.DirectionalLight(0xffd7a0, 2.55);
    this.sunLight.position.copy(sunDir).multiplyScalar(8.5);
    this.sunLight.target.position.set(0.0, 1.1, -0.55);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 2.0;
    this.sunLight.shadow.camera.far = 16.0;
    this.sunLight.shadow.camera.left = -2.4;
    this.sunLight.shadow.camera.right = 2.4;
    this.sunLight.shadow.camera.top = 2.4;
    this.sunLight.shadow.camera.bottom = -1.6;
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.015;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.fillLight = new THREE.HemisphereLight(0xd9e6ff, 0x6f4d30, 0.62);
    this.scene.add(this.fillLight);

    const p1 = new THREE.PointLight(0xffc882, 2.1, 6.5, 1.8);
    p1.position.set(-1.18, 2.60, -1.62);
    const p2 = new THREE.PointLight(0xffc882, 2.1, 6.5, 1.8);
    p2.position.set(1.18, 2.60, -1.62);
    this.scene.add(p1, p2);
    this.pendantLights.push(p1, p2);

    this.dynLampLight = new THREE.PointLight(0xffe8c7, 1.35, 4.5, 1.7);
    this.dynLampLight.position.set(0.82, 2.48, -0.25);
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

    const floorShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(ROOM.width, ROOM.depth),
      new THREE.ShadowMaterial({ opacity: 0.30 })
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
      tint: new THREE.Color(0.95, 0.91, 0.85),
    });
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.width, ROOM.depth), ceilMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, ROOM.height, (ROOM.minZ + ROOM.maxZ) * 0.5);
    this.root.add(ceiling);

    // Ornate crown molding + walnut floor baseboards
    const corniceMat = new THREE.MeshStandardMaterial({ color: 0xd9cfb8, roughness: 0.84 });
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x26170e, roughness: 0.52 });
    const addTrim = (w, h, d, x, y, z, mat) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      this.root.add(m);
    };
    addTrim(ROOM.width, 0.14, 0.12, 0, ROOM.height - 0.07, ROOM.minZ + 0.06, corniceMat);
    addTrim(ROOM.width, 0.14, 0.12, 0, ROOM.height - 0.07, ROOM.maxZ - 0.06, corniceMat);
    addTrim(0.12, 0.14, ROOM.depth, ROOM.maxX - 0.06, ROOM.height - 0.07, 0.3, corniceMat);
    addTrim(0.12, 0.14, ROOM.depth, ROOM.minX + 0.06, ROOM.height - 0.07, 0.3, corniceMat);

    addTrim(ROOM.width, 0.12, 0.04, 0, 0.06, ROOM.minZ + 0.02, baseMat);
    addTrim(0.04, 0.12, ROOM.depth, ROOM.maxX - 0.02, 0.06, 0.3, baseMat);
    addTrim(0.04, 0.12, ROOM.depth, ROOM.minX + 0.02, 0.06, 0.3, baseMat);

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

    // 4. Back Wall (Z = +3.2) WITH REAL RECESSED SALON ENTRANCE DOORWAY CUTOUT!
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

    // 6. Left Window Wall (X = -3.0) with TWO tall arched French window openings
    const leftLM = this.gi.getLightmap('wall_left');
    const wallShape = new THREE.Shape();
    wallShape.moveTo(0, 0);
    wallShape.lineTo(ROOM.depth, 0);
    wallShape.lineTo(ROOM.depth, ROOM.height);
    wallShape.lineTo(0, ROOM.height);
    wallShape.closePath();

    const addArchHole = (zCenter) => {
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
    const posAttr = leftGeom.attributes.position;
    const uvAttr = leftGeom.attributes.uv;
    for (let i = 0; i < posAttr.count; i++) {
      const sx = posAttr.getX(i);
      const sy = posAttr.getY(i);
      uvAttr.setXY(i, sx / ROOM.depth, sy / ROOM.height);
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
    const creamWood = new THREE.MeshStandardMaterial({ color: 0xe6decb, roughness: 0.56, metalness: 0.04 });
    const wroughtIron = new THREE.MeshStandardMaterial({ color: 0x1d1c1a, roughness: 0.42, metalness: 0.82 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4aa55, roughness: 0.25, metalness: 0.92 });
    const letteringTex = createWindowLetteringTexture();
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xfff8eb,
      transparent: true,
      opacity: 0.11,
      roughness: 0.06,
      depthWrite: false,
    });
    const letterMat = new THREE.MeshBasicMaterial({
      map: letteringTex,
      transparent: true,
      opacity: 0.80,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const buildWindow = (zCenter) => {
      const g = new THREE.Group();
      g.position.set(ROOM.minX, 0, zCenter);

      const revealDepth = 0.36;
      const sill = new THREE.Mesh(new THREE.BoxGeometry(revealDepth + 0.08, 0.08, 1.56), creamWood);
      sill.position.set(-revealDepth * 0.5 + 0.02, 0.23, 0);
      g.add(sill);

      const leftJamb = new THREE.Mesh(new THREE.BoxGeometry(revealDepth, 2.32, 0.08), creamWood);
      leftJamb.position.set(-revealDepth * 0.5, 1.40, -0.74);
      const rightJamb = leftJamb.clone();
      rightJamb.position.z = 0.74;
      g.add(leftJamb, rightJamb);

      const casingL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.35, 0.09), creamWood);
      casingL.position.set(0.02, 1.41, -0.76);
      const casingR = casingL.clone();
      casingR.position.z = 0.76;
      g.add(casingL, casingR);

      const archRing = new THREE.Mesh(new THREE.TorusGeometry(0.73, 0.055, 12, 32, Math.PI), creamWood);
      archRing.rotation.y = Math.PI / 2;
      archRing.position.set(-0.04, 2.52, 0);
      g.add(archRing);

      const centerBar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.98, 0.065), creamWood);
      centerBar.position.set(-0.16, 1.74, 0);
      g.add(centerBar);

      for (const ty of [0.92, 1.72, 2.48]) {
        const tBar = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.05, 1.44), creamWood);
        tBar.position.set(-0.16, ty, 0);
        g.add(tBar);
      }

      for (let i = -5; i <= 5; i++) {
        if (i === 0) continue;
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.64, 8), wroughtIron);
        bar.position.set(-0.24, 0.59, i * 0.13);
        g.add(bar);
      }
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 10), brassMat);
      handle.position.set(-0.11, 1.18, 0.04);
      g.add(handle);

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
  }

  /**
   * TRUE 3D PARISIAN BOULEVARD EXTERIOR OUTSIDE THE ARCHED WINDOWS!
   * Zero distorted flat perspective photo — real 3D cobblestone avenue, level granite sidewalk,
   * 3D Haussmann Parisian limestone buildings across the street, cast-iron streetlamp,
   * sunlit sidewalk bistro table/chairs, golden-autumn boulevard trees & atmospheric sky dome!
   */
  async _buildReal3DParisExterior() {
    const ext = new THREE.Group();
    this.root.add(ext);

    // 1. Physical Golden-Hour Parisian Sky Dome
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uMoodTint: this.sharedUniforms.uMoodTint,
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform vec3 uMoodTint;
        varying vec3 vDir;
        void main() {
          float h = clamp(vDir.y, -0.2, 1.0);
          vec3 zenith = vec3(0.42, 0.62, 0.92);
          vec3 horizon = vec3(1.55, 1.15, 0.74);
          vec3 lower = vec3(0.65, 0.56, 0.45);
          vec3 col = h >= 0.0
            ? mix(horizon, zenith, pow(max(0.0001, h), 0.58))
            : mix(horizon, lower, clamp(-h * 5.0, 0.0, 1.0));
          // Golden sun glow low in the west (-X, +Y, +Z)
          vec3 sunD = normalize(vec3(-0.76, 0.36, 0.42));
          float sd = max(0.0, dot(normalize(vDir), sunD));
          col += vec3(2.4, 1.45, 0.65) * pow(max(0.0001, sd), 14.0);
          gl_FragColor = vec4(clamp(col * uMoodTint, vec3(0.0), vec3(6.0)), 1.0);
        }
      `,
    });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(28, 24, 16), skyMat);
    ext.add(skyDome);

    // 2. Level Granite Parisian Sidewalk + Cobblestone Street (true eye-level ground at Y = -0.08!)
    const cobbleTex = this._createCobblestoneTexture();
    const roadMat = new THREE.MeshStandardMaterial({ map: cobbleTex, roughness: 0.78, color: 0xbdb7ac });
    const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0xc9c0ae, roughness: 0.85 });

    // Sidewalk right outside the shop storefront (X from -3.1 to -5.7)
    const nearWalk = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, 22), sidewalkMat);
    nearWalk.position.set(-4.4, -0.08, 0.2);
    nearWalk.receiveShadow = true;
    ext.add(nearWalk);

    // Cobblestone Parisian street roadway (X from -5.7 to -11.5)
    const road = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 24), roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(-8.6, -0.14, 0.2);
    road.receiveShadow = true;
    ext.add(road);

    // Far sidewalk on opposite side of the avenue (X from -11.5 to -15.5)
    const farWalk = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.16, 24), sidewalkMat);
    farWalk.position.set(-13.5, -0.08, 0.2);
    ext.add(farWalk);

    // Warm outdoor sunlight dedicated to exterior buildings so they glow authentically in golden hour!
    const extSun = new THREE.DirectionalLight(0xffdfb0, 2.0);
    extSun.position.set(-2, 12, 10);
    ext.add(extSun);

    // 3. Load Real 3D CC0 Haussmann Parisian Buildings, Streetlamp, Bistro Set & Golden Oak Trees!
    const [bldgRaw, lampRaw, tableRaw, chairRaw, treeRaw] = await Promise.all([
      this._loadGLB('./models/exterior/paris_building.glb'),
      this._loadGLB('./models/exterior/street_lamp.glb'),
      this._loadGLB('./models/exterior/bistro_table.glb'),
      this._loadGLB('./models/exterior/bistro_chair.glb'),
      this._loadGLB('./models/exterior/paris_tree.glb'),
    ]);

    if (bldgRaw) {
      // Place 3 full-scale 3D Haussmann Parisian limestone buildings cleanly parallel across the boulevard!
      for (const bz of [-6.4, 0.2, 6.8]) {
        const bldg = normalizeGLB(bldgRaw.clone(), 10.6);
        bldg.rotation.y = Math.PI / 2; // Front facade faces +X directly toward our shop windows!
        bldg.position.set(-14.4, -0.06, bz);
        ext.add(bldg);
      }
    }

    if (lampRaw) {
      // Iconic Parisian cast-iron streetlamps gracefully framing the far edges of the sidewalk curb!
      for (const lz of [-3.4, 3.6]) {
        const lamp = normalizeGLB(lampRaw.clone(), 3.45);
        lamp.scale.multiply(new THREE.Vector3(0.68, 1.0, 0.68));
        lamp.position.set(-6.4, 0.0, lz);
        ext.add(lamp);
      }
    }

    if (tableRaw) {
      const tbl = normalizeGLB(tableRaw, 0.78);
      tbl.position.set(-4.65, 0.0, 1.15);
      ext.add(tbl);
    }

    if (chairRaw) {
      const c1 = normalizeGLB(chairRaw.clone(), 0.84);
      c1.position.set(-4.65, 0.0, 0.56);
      c1.rotation.y = 0.25;
      const c2 = normalizeGLB(chairRaw.clone(), 0.84);
      c2.position.set(-4.65, 0.0, 1.72);
      c2.rotation.y = Math.PI - 0.35;
      ext.add(c1, c2);
    }

    if (treeRaw) {
      // Sunlit golden-autumn Parisian boulevard trees framing both windows without blocking the view!
      for (const [tx, tz, th, rot] of [
        [-8.2, -3.9, 5.6, 0.4],
        [-8.2,  4.4, 6.0, 2.1],
      ]) {
        const tr = normalizeGLB(treeRaw.clone(), th);
        tr.position.set(tx, -0.10, tz);
        tr.rotation.y = rot;
        ext.add(tr);
        this.exteriorTrees.push(tr);
      }
    }
  }

  _createCobblestoneTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#5c5850';
    ctx.fillRect(0, 0, 512, 512);
    for (let row = 0; row < 16; row++) {
      const off = (row % 2) * 16;
      for (let col = -1; col < 17; col++) {
        const shade = 112 + ((row * 37 + col * 73) % 34);
        ctx.fillStyle = `rgb(${shade},${shade - 4},${shade - 10})`;
        ctx.fillRect(col * 32 + off + 2, row * 32 + 2, 28, 28);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 14);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _buildCounterAndMirror() {
    const { marbleAlb } = this.textures;
    const counterLM = this.gi.getLightmap('counter_top');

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

    const marbleSideMat = new THREE.MeshStandardMaterial({
      map: marbleAlb,
      roughness: 0.22,
      color: 0xf4efe8,
    });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(4.9, 0.12, 0.68), marbleSideMat);
    slab.position.set(0, 0.82, -2.26);
    slab.castShadow = true;
    slab.receiveShadow = true;
    this.root.add(slab);

    const splash = new THREE.Mesh(new THREE.BoxGeometry(4.9, 0.14, 0.04), marbleSideMat);
    splash.position.set(0, 0.95, -2.58);
    this.root.add(splash);

    const walnutMat = new THREE.MeshStandardMaterial({ color: 0x3b2214, roughness: 0.45 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd8ad56, roughness: 0.22, metalness: 0.94 });

    for (const sx of [-1.90, 1.90]) {
      const cab = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.76, 0.56), walnutMat);
      cab.position.set(sx, 0.38, -2.30);
      cab.castShadow = true;
      cab.receiveShadow = true;
      this.root.add(cab);
      for (const dy of [0.22, 0.54]) {
        const knob = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 12), brassMat);
        knob.position.set(sx, dy, -2.01);
        this.root.add(knob);
      }
    }

    // Porcelain Wash Basin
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
      new THREE.CylinderGeometry(0.24, 0.16, 0.15, 28),
      new THREE.MeshStandardMaterial({ color: 0xe6e2d8, roughness: 0.12 })
    );
    basinInner.scale.set(1.22, 1, 0.88);
    basinInner.position.set(0, 0.815, -2.25);
    this.root.add(basinInner);

    // REAL-TIME PLANAR BAROQUE WALL MIRROR (adaptive resolution for silky mobile + desktop FPS!)
    const mirrorW = 1.54;
    const mirrorH = 1.48;
    const mirrorCenterY = 1.87;
    const mirrorZ = -2.535;
    const isMobile = window.innerWidth < 820;
    const mirrorRes = isMobile ? 512 : 768;

    this.mirrorReflector = new Reflector(new THREE.PlaneGeometry(mirrorW, mirrorH), {
      clipBias: 0.003,
      textureWidth: mirrorRes,
      textureHeight: mirrorRes,
      color: 0xd6d1c4,
    });
    this.mirrorReflector.position.set(0, mirrorCenterY, mirrorZ);
    this.root.add(this.mirrorReflector);

    const goldFrameMat = new THREE.MeshStandardMaterial({ color: 0xa67c32, roughness: 0.34, metalness: 0.88 });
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

    const crest = new THREE.Mesh(new THREE.SphereGeometry(0.16, 18, 12), goldFrameMat);
    crest.scale.set(2.4, 0.72, 0.35);
    crest.position.set(0, mirrorCenterY + mirrorH * 0.5 + fThick + 0.04, mirrorZ + 0.02);
    this.root.add(crest);

    // Amber Glass Bottles, Towels & Brass Service Bell
    const amberGlass = new THREE.MeshPhysicalMaterial({ color: 0x9b4b12, roughness: 0.08, clearcoat: 1.0 });
    const darkGlass = new THREE.MeshPhysicalMaterial({ color: 0x16422c, roughness: 0.09, clearcoat: 1.0 });
    const addBottle = (x, z, h, r, mat) => {
      const g = new THREE.Group();
      g.position.set(x, 0.882, z);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 16), mat);
      body.position.y = h * 0.5;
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

    const towelMat = new THREE.MeshStandardMaterial({ color: 0xede7dc, roughness: 0.92 });
    for (let i = 0; i < 3; i++) {
      const tw = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.038, 0.18), towelMat);
      tw.position.set(-1.18, 0.901 + i * 0.04, -2.28);
      tw.rotation.y = (i - 1) * 0.07;
      this.root.add(tw);
    }

    const bellGroup = new THREE.Group();
    bellGroup.position.set(1.16, 0.882, -2.18);
    const bellBase = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.062, 0.015, 20), walnutMat);
    bellBase.position.y = 0.008;
    const bellDome = new THREE.Mesh(new THREE.SphereGeometry(0.052, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), brassMat);
    bellDome.position.y = 0.015;
    const bellBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.018, 12), brassMat);
    bellBtn.position.y = 0.072;
    bellGroup.add(bellBase, bellDome, bellBtn);
    this.serviceBellMesh = bellGroup;
    this.root.add(bellGroup);

    // Classic Spinning Barber Pole near front arched window
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe6e8eb, roughness: 0.12, metalness: 0.95 });
    const poleGroup = new THREE.Group();
    poleGroup.position.set(-2.78, 1.72, -1.85);
    const poleTex = createBarberPoleTexture();
    const poleMat = new THREE.MeshPhysicalMaterial({ map: poleTex, roughness: 0.08, clearcoat: 1.0 });
    this.barberPoleCylinder = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.58, 24), poleMat);
    const capT = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 12), chromeMat);
    capT.position.y = 0.31;
    const capB = capT.clone();
    capB.position.y = -0.31;
    poleGroup.add(this.barberPoleCylinder, capT, capB);
    this.root.add(poleGroup);
  }

  _buildPendantLamps() {
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xcba04a, roughness: 0.25, metalness: 0.92 });
    const cordMat = new THREE.MeshStandardMaterial({ color: 0x1a1815, roughness: 0.8 });
    const glassShadeMat = new THREE.MeshPhysicalMaterial({
      color: 0xfff0d4,
      emissive: 0xffb866,
      emissiveIntensity: 0.52,
      roughness: 0.22,
      transmission: 0.65,
      thickness: 0.02,
      side: THREE.DoubleSide,
    });
    const bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 2.0, 1.1) });

    for (const lx of [-1.18, 1.18]) {
      const g = new THREE.Group();
      g.position.set(lx, ROOM.height, -1.62);
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.82, 8), cordMat);
      cord.position.y = -0.41;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.052, 0.075, 16), brassMat);
      cap.position.y = -0.82;
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.13, 24, 1, true), glassShadeMat);
      shade.position.y = -0.92;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.030, 12, 12), bulbMat);
      bulb.position.y = -0.94;
      g.add(cord, cap, shade, bulb);
      this.root.add(g);
    }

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

  /**
   * Builds the gleaming chrome hydraulic Belmont pedestal & tailored Parisian salon cape.
   * The sculpted upper leather salon chair GLB is mounted onto chairSwivelGroup in _loadLuxurySalonFixtures()!
   */
  _buildBarberChairBase() {
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe6e8eb, roughness: 0.10, metalness: 0.96 });
    const castChrome = new THREE.MeshStandardMaterial({ color: 0xbac0c8, roughness: 0.24, metalness: 0.90 });

    const baseGroup = new THREE.Group();
    baseGroup.position.copy(ROOM.chairPos);
    this.root.add(baseGroup);

    const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.055, 36), chromeMat);
    basePlate.position.y = 0.028;
    const baseDome = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.28, 0.13, 28), chromeMat);
    baseDome.position.y = 0.11;
    const hydraulicCol = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.075, 0.36, 24), chromeMat);
    hydraulicCol.position.y = 0.32;
    // Hydraulic foot pump lever bar
    const pumpCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.22, -0.05),
      new THREE.Vector3(0.22, 0.19, -0.22),
      new THREE.Vector3(0.34, 0.18, -0.18),
    ]);
    const pumpBar = new THREE.Mesh(new THREE.TubeGeometry(pumpCurve, 16, 0.012, 10, false), chromeMat);
    baseGroup.add(basePlate, baseDome, hydraulicCol, pumpBar);

    this.chairSwivelGroup.position.copy(ROOM.chairPos);
    this.root.add(this.chairSwivelGroup);

    // Chrome U-bar footrest & sculpted calf support
    for (const sx of [-0.22, 0.22]) {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.44, 10), chromeMat);
      arm.rotation.x = 0.56;
      arm.position.set(sx, 0.36, 0.34);
      this.chairSwivelGroup.add(arm);
    }
    const footPlate = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.026, 0.20), castChrome);
    footPlate.position.set(0, 0.20, 0.48);
    this.chairSwivelGroup.add(footPlate);

    // Tailored Luxury Striped Parisian Salon Cape cleanly draped over the customer's shoulders!
    const capeTex = this._createBarberCapeTexture();
    const capeMat = new THREE.MeshStandardMaterial({
      map: capeTex,
      roughness: 0.80,
      side: THREE.DoubleSide,
    });
    const capePts = [
      new THREE.Vector2(0.068, 0.65),
      new THREE.Vector2(0.118, 0.61),
      new THREE.Vector2(0.245, 0.54),
      new THREE.Vector2(0.295, 0.44),
      new THREE.Vector2(0.345, 0.24),
      new THREE.Vector2(0.405, 0.00),
    ];
    const capeGeom = new THREE.LatheGeometry(capePts, 40);
    const cPos = capeGeom.attributes.position;
    for (let i = 0; i < cPos.count; i++) {
      const x = cPos.getX(i), y = cPos.getY(i), z = cPos.getZ(i);
      const t = Math.max(0, 1.0 - y / 0.65);
      const ang = Math.atan2(x, z);
      const fold = Math.sin(ang * 10.0) * 0.012 * t;
      cPos.setX(i, x * (1.10 - 0.08 * t) + Math.cos(ang) * fold);
      cPos.setZ(i, z * 0.88 + t * t * 0.15 + Math.sin(ang) * fold);
    }
    capeGeom.computeVertexNormals();
    const capeMesh = new THREE.Mesh(capeGeom, capeMat);
    capeMesh.position.set(0, 0.650, -0.01);
    capeMesh.castShadow = true;
    capeMesh.receiveShadow = true;

    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(0.072, 0.016, 14, 32),
      new THREE.MeshStandardMaterial({ color: 0xf6f3eb, roughness: 0.92 })
    );
    collar.rotation.x = Math.PI / 2 + 0.08;
    collar.position.set(0, 1.295, 0.005);

    this.chairSwivelGroup.add(capeMesh, collar);
  }

  _createBarberCapeTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#18241d';
    ctx.fillRect(0, 0, 512, 512);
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

  /**
   * Loads museum-grade CC0 salon architecture & furniture:
   * - Real Sculpted Leather Salon Chair Seat (`leather_chair.glb`)
   * - Real Carved French Glass Entrance Doors (`french_doors.glb`) + "OUVERT" sign + Coat Rack
   * - Real Rolling Stainless Salon Tool Trolley (`tool_trolley.glb`) right beside the chair
   * - Real Tufted Leather Waiting Lounge Sofa (`tufted_sofa.glb`)
   * - Real Glass-Front Haircare Display Vitrine (`glass_vitrine.glb`)
   * - Real Polished Chrome Wash-Basin Faucet (`chrome_faucet.glb`)
   */
  async _loadLuxurySalonFixtures() {
    const [chairRaw, doorsRaw, sofaRaw, trolleyRaw, coatRaw, vitrineRaw, faucetRaw] = await Promise.all([
      this._loadGLB('./models/salon/leather_chair.glb'),
      this._loadGLB('./models/salon/french_doors.glb'),
      this._loadGLB('./models/salon/tufted_sofa.glb'),
      this._loadGLB('./models/salon/tool_trolley.glb'),
      this._loadGLB('./models/salon/coat_rack.glb'),
      this._loadGLB('./models/salon/glass_vitrine.glb'),
      this._loadGLB('./models/salon/chrome_faucet.glb'),
    ]);

    // 1. Real Sculpted Tufted Leather Salon Chair mounted seamlessly atop the hydraulic chrome column!
    if (chairRaw) {
      const chairSeat = normalizeGLB(chairRaw, 0.72);
      chairSeat.position.set(0, 0.42, -0.04);
      chairSeat.scale.set(0.86, 1.0, 0.86);
      this.chairSwivelGroup.add(chairSeat);
    }

    // 2. REAL PARISIAN FRENCH GLASS SALON ENTRANCE DOORS on the Back Wall (Z = +3.12)!
    if (doorsRaw) {
      const doors = normalizeGLB(doorsRaw, 2.48);
      doors.position.set(-1.15, 0.0, ROOM.maxZ - 0.14);
      doors.rotation.y = Math.PI;
      this.root.add(doors);

      // Hanging vintage "OUVERT · 华城美发屋" brass-trimmed entrance plaque!
      const signTex = createOpenSignTexture();
      const sign = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.21, 0.018),
        new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.42 })
      );
      sign.position.set(-1.15, 1.62, ROOM.maxZ - 0.26);
      this.root.add(sign);

      // Woven entry doormat
      const mat = new THREE.Mesh(
        new THREE.BoxGeometry(1.42, 0.018, 0.68),
        new THREE.MeshStandardMaterial({ color: 0x4b3b2a, roughness: 0.96 })
      );
      mat.position.set(-1.15, 0.009, ROOM.maxZ - 0.56);
      this.root.add(mat);
    }

    // 3. Bentwood Parisian Coat Rack right beside the Entrance Door!
    if (coatRaw) {
      const rack = normalizeGLB(coatRaw, 1.82);
      rack.position.set(-2.35, 0.0, ROOM.maxZ - 0.58);
      this.root.add(rack);
    }

    // 4. Professional Rolling Stainless Salon Tool Trolley right beside the styling chair!
    if (trolleyRaw) {
      const trolley = normalizeGLB(trolleyRaw, 0.88);
      trolley.position.set(1.05, 0.0, -0.42);
      trolley.rotation.y = -0.35;
      this.root.add(trolley);
    }

    // 5. Real Tufted Chesterfield Leather Waiting Lounge Sofa along Right Wall!
    if (sofaRaw) {
      const sofa = normalizeGLB(sofaRaw, 0.84);
      sofa.position.set(2.42, 0.0, 1.25);
      sofa.rotation.y = -Math.PI / 2;
      this.root.add(sofa);
    }

    // 6. Real Glass-Front Walnut Haircare Retail Display Vitrine along Right Wall!
    if (vitrineRaw) {
      const vit = normalizeGLB(vitrineRaw, 2.08);
      vit.position.set(2.65, 0.0, -0.92);
      vit.rotation.y = -Math.PI / 2;
      this.root.add(vit);
    }

    // 7. Real Polished Chrome Wash-Basin Faucet on the Carrara Marble Console!
    if (faucetRaw) {
      const faucet = normalizeGLB(faucetRaw, 0.28);
      faucet.position.set(0.0, 0.882, -2.47);
      this.root.add(faucet);
    }

    // 8. Reception Desk & Secondary Hair-Wash Lounge Station on Back-Right corner (complete professional salon!)
    const walnut = new THREE.MeshStandardMaterial({ color: 0x301b10, roughness: 0.44 });
    const marble = new THREE.MeshStandardMaterial({ map: this.textures.marbleAlb, roughness: 0.18 });
    const deskBody = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.98, 0.56), walnut);
    deskBody.position.set(1.42, 0.49, ROOM.maxZ - 0.55);
    const deskTop = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.06, 0.62), marble);
    deskTop.position.set(1.42, 1.01, ROOM.maxZ - 0.55);
    this.root.add(deskBody, deskTop);
  }

  _buildVolumetricShaftsAndDust() {
    const rayMat = createGodRayMaterial(this.sharedUniforms);
    const sunDir = new THREE.Vector3(0.76, -0.43, -0.48).normalize();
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

    const count = 1600;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3 + 0] = -2.8 + Math.random() * 5.2;
      positions[i * 3 + 1] = 0.2 + Math.random() * 2.9;
      positions[i * 3 + 2] = -2.3 + Math.random() * 4.8;
      seeds[i * 3 + 0] = Math.random() * 6.283;
      seeds[i * 3 + 1] = 0.4 + Math.random() * 1.4;
      seeds[i * 3 + 2] = Math.random();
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
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x1e221b);

    const winMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.2, 3.1, 1.9) });
    for (const wz of [-1.2, 1.2]) {
      const wCard = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 3.0), winMat);
      wCard.position.set(-4, 0.4, wz);
      wCard.rotation.y = Math.PI / 2;
      envScene.add(wCard);
    }
    const floorCard = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 10),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.36, 0.20) })
    );
    floorCard.position.set(0, -3.5, 0);
    floorCard.rotation.x = -Math.PI / 2;
    envScene.add(floorCard);

    const emCard = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 6),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.10, 0.30, 0.20) })
    );
    emCard.position.set(4.5, 0, 0);
    emCard.rotation.y = -Math.PI / 2;
    envScene.add(emCard);

    const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.2, 1.1) });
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
      const lx = THREE.MathUtils.clamp(focusWorldPos.x * 1.4 + 0.72, 0.45, 1.35);
      const ly = 2.48;
      const lz = THREE.MathUtils.clamp(focusWorldPos.z + 0.42, -0.85, 0.45);
      this.dynLampLight.position.lerp(new THREE.Vector3(lx, ly, lz), 0.10);
      if (this.inspectionLampHead) this.inspectionLampHead.position.copy(this.dynLampLight.position);
      this.sharedUniforms.uDynLampPos.value.copy(this.dynLampLight.position);
      this.sharedUniforms.uDynLampColor.value.set(1.02, 0.84, 0.58);
      this.sharedUniforms.uDynBouncePos.value.copy(focusWorldPos);
      this.sharedUniforms.uDynBounceColor.value.set(0.34, 0.26, 0.18);
    } else {
      this.sharedUniforms.uDynLampColor.value.set(0, 0, 0);
      this.sharedUniforms.uDynBounceColor.value.set(0, 0, 0);
    }
  }

  update(dt, time) {
    if (this.barberPoleCylinder) {
      this.barberPoleCylinder.rotation.y += dt * 1.15;
    }
    // Gentle breeze swaying the 3D Parisian boulevard trees outside the windows!
    for (let i = 0; i < this.exteriorTrees.length; i++) {
      this.exteriorTrees[i].rotation.z = Math.sin(time * 0.85 + i * 2.1) * 0.014;
    }
    const fl = 1.0 + Math.sin(time * 9.3) * 0.010 + Math.sin(time * 23.1) * 0.005;
    for (const p of this.pendantLights) p.intensity = 2.1 * fl;
  }
}
