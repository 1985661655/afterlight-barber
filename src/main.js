import * as THREE from 'three';
import { GILoader } from './engine/GILoader.js';
import { AfterlightComposer } from './engine/AfterlightComposer.js';
import { BarbershopScene, ROOM } from './scene/BarbershopScene.js';
import { ClientHead } from './hair/ClientHead.js';
import { HairSimulation } from './hair/HairSimulation.js';
import { HAIR_PALETTES, DYE_SWATCHES, SKIN_TONES, CLIPPER_GUARDS } from './hair/HairPalettes.js';
import { BarberTools } from './tools/BarberTools.js';
import { BarberAudio } from './audio/BarberAudio.js';
import { CAREER_CLIENTS, FREE_STUDIO_CLIENT } from './game/Clients.js';

const MOODS = {
  golden: {
    tint: new THREE.Vector3(1.00, 0.97, 0.93),
    sunColor: new THREE.Color(1.0, 0.84, 0.60),
    sunIntensity: 2.55,
    directScale: 0.96,
    shafts: 1.0,
  },
  atelier: {
    tint: new THREE.Vector3(0.94, 0.90, 0.83),
    sunColor: new THREE.Color(1.0, 0.76, 0.48),
    sunIntensity: 2.1,
    directScale: 0.78,
    shafts: 0.65,
  },
  morning: {
    tint: new THREE.Vector3(0.92, 0.98, 1.08),
    sunColor: new THREE.Color(0.96, 0.97, 1.0),
    sunIntensity: 2.8,
    directScale: 0.92,
    shafts: 0.82,
  },
};

const STAGE_TOOLS = {
  wash: ['shampoo', 'shower', 'dryer'],
  cut: ['clipper', 'shears', 'razor', 'lather', 'spray'],
  dye: ['dye_brush'],
  perm: ['curler_wave', 'curler_tight', 'straightener', 'comb'],
};

const TOOL_STAGE = {};
for (const [st, list] of Object.entries(STAGE_TOOLS)) {
  for (const t of list) TOOL_STAGE[t] = st;
}

// Camera framing presets relative to customer's head center (now with full vertical elevation & pitch!)
const CAM_PRESETS = {
  portrait: { yaw: 0.40,    pitch: 0.08,  dist: 0.62, yOff: 0.02,  chairYaw: 0.16, lookMirror: false },
  front:    { yaw: 0.0,     pitch: 0.04,  dist: 0.56, yOff: 0.02,  chairYaw: 0.0,  lookMirror: false },
  left:     { yaw: -1.48,   pitch: 0.05,  dist: 0.58, yOff: 0.01,  chairYaw: 0.0,  lookMirror: false },
  back:     { yaw: Math.PI, pitch: 0.06,  dist: 0.60, yOff: 0.00,  chairYaw: 0.0,  lookMirror: false },
  right:    { yaw: 1.48,    pitch: 0.05,  dist: 0.58, yOff: 0.01,  chairYaw: 0.0,  lookMirror: false },
  crown:    { yaw: 0.12,    pitch: 1.12,  dist: 0.54, yOff: 0.10,  chairYaw: 0.0,  lookMirror: false },
  low:      { yaw: 0.22,    pitch: -0.42, dist: 0.62, yOff: -0.08, chairYaw: 0.0,  lookMirror: false },
  mirror:   { yaw: 0.30,    pitch: 0.06,  dist: 1.46, yOff: 0.05,  chairYaw: Math.PI + 0.08, lookMirror: true },
};

class AtelierAfterlightApp {
  constructor() {
    this.container = document.getElementById('canvas-root');
    this.clock = new THREE.Clock();
    this.elapsed = 0;
    this.isMobile = window.innerWidth <= 820;

    // Shared real-time lighting & GI shader uniforms
    this.sharedUniforms = {
      uTime: { value: 0 },
      uGiBounce: { value: 1.0 },
      uDirectScale: { value: 0.96 },
      uMoodTint: { value: new THREE.Vector3(1.00, 0.97, 0.93) },
      uSunDir: { value: new THREE.Vector3(-0.76, 0.43, 0.48).normalize() },
      uSunColor: { value: new THREE.Color(1.0, 0.84, 0.60) },
      uDynLampPos: { value: new THREE.Vector3(0.82, 2.48, -0.25) },
      uDynLampColor: { value: new THREE.Vector3(1.05, 0.84, 0.56) },
      uDynBouncePos: { value: new THREE.Vector3(0.0, 1.45, -0.55) },
      uDynBounceColor: { value: new THREE.Vector3(0.36, 0.27, 0.18) },
      uShaftIntensity: { value: 1.0 },
      uGuideVisible: { value: 0.0 },
      uProbeCube: { value: Array.from({ length: 6 }, () => new THREE.Vector3(0.4, 0.34, 0.25)) },
    };

    // Graphics & Engine Settings (adaptive mobile default DPR for silky 60fps!)
    this.settings = {
      giBounce: true,
      mirror: true,
      shafts: true,
      bloom: true,
      inspectionLamp: true,
      guideVisible: false,
      bodycam: 0.28,
      exposure: 1.02,
      mood: 'golden',
      dprCap: this.isMobile ? 1.25 : 1.5,
    };

    // Game & Salon Stage State
    this.mode = 'title'; // 'title' | 'career' | 'free'
    this.clientIndex = 0;
    this.currentClient = CAREER_CLIENTS[0];
    this.activeStage = 'wash';
    this.stageLastTool = { wash: 'shampoo', cut: 'clipper', dye: 'dye_brush', perm: 'curler_wave' };
    this.activeDye = DYE_SWATCHES[0];
    this.totalEuros = 0;
    this.evalAccum = 0;
    this.isSwitchingClient = false;

    // Camera & Chair Smooth 3D Dynamics (full yaw, full vertical pitch, AND vertical elevation!)
    this.camYaw = 0.54;
    this.camPitch = 0.06;
    this.camDist = 1.62;
    this.camYOffset = 0.03;
    this.targetCamYaw = 0.54;
    this.targetCamPitch = 0.06;
    this.targetCamDist = 1.62;
    this.targetCamYOffset = 0.03;
    this.chairYaw = 0.26;
    this.targetChairYaw = 0.26;
    this.lookMirrorBlend = 0.0;
    this.targetLookMirror = 0.0;

    // Multi-Touch & Mouse Input State
    this.pointerNDC = new THREE.Vector2(99, 99);
    this.activePointers = new Map(); // pointerId -> { x, y, type }
    this.dragMode = 'none'; // 'none' | 'tool' | 'orbit' | 'pan' | 'pinch'
    this.primaryPointerId = null;
    this.lastMouse = { x: 0, y: 0 };
    this.prevPinchDist = 0;
    this.prevPinchMid = { x: 0, y: 0 };
    this.lastHitPoint = null;
    this.strokeDir = new THREE.Vector3(0, -1, 0);
    this.keys = new Set();
    this.snipCooldown = 0;
    this.sprayCooldown = 0;
    this.flashAmt = 0;
    this.shakeAmt = 0;
    this.toastTimer = 0;

    this.fpsFrames = 0;
    this.fpsAccum = 0;
    this.currentFps = 60;

    this.raycaster = new THREE.Raycaster();
    this.raycaster.firstHitOnly = true;

    this.audio = new BarberAudio();
  }

  async boot() {
    this._setLoadProgress(12, '初始化 HDR WebGL2 渲染管线...');

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isMobile,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x141916);
    this.scene.fog = new THREE.FogExp2(0x282118, 0.018);

    this.camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.04, 55);

    this._setLoadProgress(28, '加载 C++ 4-Bounce 路径追踪全局光照与 3D 探针...');
    this.giLoader = new GILoader();
    await this.giLoader.load('./lightmaps');

    this._setLoadProgress(48, '构建巴黎沙龙大门、美发椅、真实立体街景与高精度器具...');
    this.salon = new BarbershopScene(this.scene, this.renderer, this.giLoader, this.sharedUniforms);
    this.clientHead = new ClientHead(this.salon.chairSwivelGroup, this.sharedUniforms);
    this.tools = new BarberTools(this.scene);

    // Load salon architecture, opening open-eyed female head, and all 7 CC0 tool GLBs in parallel!
    await Promise.all([
      this.salon.init(),
      this.clientHead.init(CAREER_CLIENTS[0].modelId),
      this.tools.init(),
    ]);

    this._setLoadProgress(84, '生成动态各向异性长发与洗·剪·染·烫物理系统...');
    this.hair = new HairSimulation(this.clientHead, this.salon.root, this.sharedUniforms);
    this.hair.init();

    const telStrands = document.getElementById('tel-strands');
    if (telStrands) telStrands.textContent = this.hair.strandCount.toLocaleString();

    // Load opening female client Chloé immediately so the live title backdrop showcases her!
    this.hair.applyClientStyle(CAREER_CLIENTS[0]);

    this.composer = new AfterlightComposer(this.renderer, this.scene, this.camera);
    this._applyPixelRatio();
    this._updateGIProbeAtHead();
    this._buildUIControls();
    this._bindEvents();

    this.setDyeSwatch(DYE_SWATCHES[0]);
    this.setStage('wash', 'shampoo');

    this._setLoadProgress(100, '华城美发屋 · Atelier Lumière 就绪');
    setTimeout(() => {
      const veil = document.getElementById('loading-veil');
      veil.classList.add('fade-out');
      setTimeout(() => veil.classList.add('hidden'), 600);
      document.getElementById('title-overlay').classList.remove('hidden');
    }, 240);

    window.__afterlight = this;
    this.animate();
  }

  _setLoadProgress(pct, msg) {
    const fill = document.getElementById('loading-fill');
    const txt = document.getElementById('loading-status');
    if (fill) fill.style.width = `${pct}%`;
    if (txt) txt.textContent = msg;
  }

  _applyPixelRatio() {
    this.isMobile = window.innerWidth <= 820;
    const pr = Math.min(window.devicePixelRatio || 1, this.settings.dprCap);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.camera.aspect = window.innerWidth / window.innerHeight;
    // Slightly wider vertical FOV on portrait mobile screens so the full head + shoulders frame nicely!
    this.camera.fov = this.camera.aspect < 0.85 ? 50 : 42;
    this.camera.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setSize(window.innerWidth, window.innerHeight, pr);
    }
    const sz = new THREE.Vector2();
    this.renderer.getDrawingBufferSize(sz);
    const el = document.getElementById('tel-res');
    if (el) el.textContent = `${Math.round(sz.x)} × ${Math.round(sz.y)}`;
  }

  _updateGIProbeAtHead() {
    if (!this.giLoader || !this.giLoader.loaded) return;
    const headPos = this.clientHead ? this.clientHead.getWorldCenter() : new THREE.Vector3(0, 1.45, -0.55);
    const bounceWeight = this.settings.giBounce ? 1.0 : 0.0;
    this.giLoader.sampleAmbientCube(
      headPos,
      bounceWeight,
      this.sharedUniforms.uMoodTint.value,
      this.sharedUniforms.uProbeCube.value
    );
  }

  showToast(message, isWarn = false, duration = 2.4) {
    const el = document.getElementById('toast-banner');
    if (!el) return;
    el.textContent = message;
    el.classList.toggle('warn', isWarn);
    el.classList.remove('hidden');
    this.toastTimer = duration;
  }

  async startGame(mode) {
    this.audio.unlock();
    this.audio.playToolClick(780);
    this.mode = mode;

    document.getElementById('title-overlay').classList.add('hidden');
    document.getElementById('hud').classList.remove('hidden');
    document.getElementById('settings-modal').classList.add('hidden');

    // On mobile phones, start with client card cleanly collapsed so 75%+ of viewport is pure 3D!
    const card = document.getElementById('client-card');
    if (card) card.classList.toggle('collapsed', this.isMobile && mode === 'career');

    if (mode === 'career') {
      this.clientIndex = 0;
      document.getElementById('score-strip').classList.remove('hidden');
      document.getElementById('sandbox-controls').classList.add('hidden');
      document.getElementById('client-idx-badge').classList.remove('hidden');
      await this.loadClient(CAREER_CLIENTS[0]);
    } else {
      document.getElementById('score-strip').classList.add('hidden');
      document.getElementById('sandbox-controls').classList.remove('hidden');
      document.getElementById('client-idx-badge').classList.add('hidden');
      await this.loadClient(FREE_STUDIO_CLIENT);
    }

    this.setCameraPreset('portrait');
  }

  async loadClient(client) {
    if (this.isSwitchingClient) return;
    this.isSwitchingClient = true;
    try {
      this.currentClient = client;
      await this.clientHead.setModel(client.modelId || 'female_paris', client.sculpt || [1, 1, 1]);
      this.hair.applyClientStyle(client);

      document.getElementById('client-name').textContent = `${client.name} · ${client.title}`;
      document.getElementById('client-style').textContent = client.styleName;
      document.getElementById('client-quote').textContent = client.quote;
      document.getElementById('client-tips').textContent = client.tips;
      const badge = document.getElementById('client-idx-badge');
      if (badge && this.mode === 'career') {
        badge.textContent = `${this.clientIndex + 1}/${CAREER_CLIENTS.length}`;
      }

      // Sync Free Studio active model button if in free mode
      document.querySelectorAll('.model-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.model === this.clientHead.activeModelId);
      });

      // Auto-select recommended starting stage, tool & dye swatch for smooth flow!
      if (client.defaultDyeId) {
        const sw = DYE_SWATCHES.find((d) => d.id === client.defaultDyeId);
        if (sw) this.setDyeSwatch(sw, true);
      }
      if (client.defaultStage) {
        this.setStage(client.defaultStage, client.defaultTool);
      }

      this.refreshEvaluation();
      this.clientHead.triggerNod();
    } finally {
      this.isSwitchingClient = false;
    }
  }

  async switchStudioModel(modelId) {
    if (this.isSwitchingClient) return;
    this.isSwitchingClient = true;
    try {
      this.audio.unlock();
      this.audio.playToolClick(700);
      FREE_STUDIO_CLIENT.modelId = modelId;
      await this.clientHead.setModel(modelId, [1, 1, 1]);
      this.hair.applyClientStyle(FREE_STUDIO_CLIENT);
      document.querySelectorAll('.model-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.model === modelId);
      });
      const names = { female_paris: '巴黎女模 Chloé', female_amara: '秀场超模 Amara', male_classic: '经典男模 Léo' };
      this.showToast(`已切换真人模特：${names[modelId] || modelId}`, false, 1.6);
      this.clientHead.triggerNod();
    } finally {
      this.isSwitchingClient = false;
    }
  }

  setCameraPreset(name) {
    const p = CAM_PRESETS[name];
    if (!p) return;
    this.targetCamYaw = p.yaw;
    this.targetCamPitch = p.pitch;
    this.targetCamDist = this.camera.aspect < 0.85 ? p.dist * 1.18 : p.dist;
    this.targetCamYOffset = p.yOff ?? 0.02;
    this._syncHeightSlider();
    this.targetLookMirror = p.lookMirror ? 1.0 : 0.0;
    if (p.lookMirror) {
      this.targetChairYaw = p.chairYaw;
    }
    document.querySelectorAll('.cam-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.cam === name);
    });
  }

  _syncHeightSlider() {
    const sl = document.getElementById('slider-cam-height');
    if (sl) sl.value = String(Math.round(this.targetCamYOffset * 100));
  }

  setStage(stageId, specificTool = null) {
    if (!STAGE_TOOLS[stageId]) return;
    this.activeStage = stageId;
    document.querySelectorAll('.stage-tab').forEach((t) => {
      t.classList.toggle('active', t.dataset.stage === stageId);
    });
    document.querySelectorAll('.tool-btn').forEach((btn) => {
      btn.classList.toggle('hidden', btn.dataset.stage !== stageId);
    });
    const pick = specificTool || this.stageLastTool[stageId] || STAGE_TOOLS[stageId][0];
    this.setActiveTool(pick);
  }

  setActiveTool(toolId) {
    const stage = TOOL_STAGE[toolId];
    if (stage && stage !== this.activeStage) {
      this.activeStage = stage;
      document.querySelectorAll('.stage-tab').forEach((t) => {
        t.classList.toggle('active', t.dataset.stage === stage);
      });
      document.querySelectorAll('.tool-btn').forEach((btn) => {
        btn.classList.toggle('hidden', btn.dataset.stage !== stage);
      });
    }
    if (stage) this.stageLastTool[stage] = toolId;

    this.audio.unlock();
    this.audio.playToolClick(620);
    this.tools.setActiveTool(toolId);

    document.querySelectorAll('.tool-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tool === toolId);
    });

    const guardTray = document.getElementById('guard-tray');
    if (guardTray) guardTray.classList.toggle('hidden', toolId !== 'clipper');

    const dyeTray = document.getElementById('dye-tray');
    if (dyeTray) dyeTray.classList.toggle('hidden', toolId !== 'dye_brush');
  }

  setDyeSwatch(sw, silent = false) {
    this.activeDye = sw;
    this.hair.setActiveDyeHex(sw.hex);
    this.tools.setDyeColor(sw.hex);
    const lbl = document.getElementById('active-dye-name');
    if (lbl) lbl.textContent = sw.name;
    document.querySelectorAll('.dye-dot').forEach((d) => {
      d.classList.toggle('active', d.dataset.dyeId === sw.id);
    });
    if (!silent) {
      this.audio.unlock();
      this.audio.playToolClick(720);
      this.showToast(`染膏已切换：${sw.name}`, false, 1.3);
    }
  }

  setGuard(idx) {
    this.audio.unlock();
    const g = this.tools.setGuard(idx);
    this.audio.playToolClick(520 + idx * 75);
    document.querySelectorAll('.guard-btn').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.guard) === idx);
    });
    this.showToast(`已装上 ${g.code} 卡尺（${g.mm}）`, false, 1.3);
  }

  toggleGI() {
    this.settings.giBounce = !this.settings.giBounce;
    this.sharedUniforms.uGiBounce.value = this.settings.giBounce ? 1.0 : 0.0;
    this._updateGIProbeAtHead();
    document.getElementById('opt-gi').checked = this.settings.giBounce;
    document.getElementById('btn-gi-toggle').classList.toggle('active', this.settings.giBounce);
    document.getElementById('gi-label').textContent = this.settings.giBounce ? 'GI: 开' : 'GI: 关';
    this.showToast(
      this.settings.giBounce
        ? '已开启 4 次路径追踪反弹全局光照 (Bounced GI ON)'
        : '已关闭反弹光：仅保留直射光与天光 (Direct Light Only)',
      false,
      2.4
    );
  }

  toggleGuide() {
    this.settings.guideVisible = !this.settings.guideVisible;
    this.sharedUniforms.uGuideVisible.value = this.settings.guideVisible ? 1.0 : 0.0;
    document.getElementById('btn-guide-toggle').classList.toggle('active', this.settings.guideVisible);
    this.showToast(
      this.settings.guideVisible ? '已显示金色修剪参考线（金色发梢表示超出目标长度）' : '已隐藏修剪参考线',
      false,
      2.0
    );
  }

  toggleLamp() {
    this.settings.inspectionLamp = !this.settings.inspectionLamp;
    document.getElementById('btn-lamp-toggle').classList.toggle('active', this.settings.inspectionLamp);
    this.showToast(this.settings.inspectionLamp ? '实时动态补光灯已开启' : '实时动态补光灯已关闭', false, 1.5);
  }

  setMood(moodKey) {
    const m = MOODS[moodKey] || MOODS.golden;
    this.settings.mood = moodKey;
    this.sharedUniforms.uMoodTint.value.copy(m.tint);
    this.sharedUniforms.uSunColor.value.copy(m.sunColor);
    this.sharedUniforms.uDirectScale.value = m.directScale;
    this.sharedUniforms.uShaftIntensity.value = m.shafts;
    this.salon.sunLight.color.copy(m.sunColor);
    this.salon.sunLight.intensity = m.sunIntensity;
    this._updateGIProbeAtHead();
    document.querySelectorAll('.mood-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.mood === moodKey);
    });
  }

  refreshEvaluation() {
    if (this.mode !== 'career') return;
    const ev = this.hair.evaluateHaircut();
    const g = ev.goals || {};
    document.getElementById('bar-overall').style.width = `${ev.overall}%`;
    document.getElementById('val-overall').textContent = `${ev.overall}%`;

    const setChip = (chipId, valId, active, val) => {
      const c = document.getElementById(chipId);
      const v = document.getElementById(valId);
      if (c) c.classList.toggle('dim', !active);
      if (v) v.textContent = active ? `${val}` : '—';
    };
    setChip('chip-wash', 'val-wash', Boolean(g.wash), ev.washScore);
    setChip('chip-cut', 'val-cut', g.cut !== false, ev.cutScore);
    setChip('chip-dye', 'val-dye', Boolean(g.dye), ev.dyeScore);
    setChip('chip-perm', 'val-perm', Boolean(g.perm), ev.permScore);
  }

  finishHaircut() {
    if (this.mode === 'title') return;
    this.audio.unlock();
    this.audio.playServiceBell();

    this.setCameraPreset('portrait');
    this.clientHead.triggerAdmire();
    this.tools.root.visible = false;
    this.tools.reticle.visible = false;

    const ev = this.hair.evaluateHaircut();
    const g = ev.goals || {};

    setTimeout(() => {
      this.audio.playShutterClick();
      this.flashAmt = 0.85;

      this.composer.update(this.elapsed, {
        exposure: this.settings.exposure,
        bodycam: this.settings.bodycam,
        bloom: this.settings.bloom,
        flash: 0.0,
      });
      this.composer.render();
      const dataUrl = this.renderer.domElement.toDataURL('image/jpeg', 0.92);

      document.getElementById('polaroid-img').src = dataUrl;
      document.getElementById('pol-name').textContent = this.currentClient.name;
      document.getElementById('pol-style').textContent = this.currentClient.styleName;

      if (this.mode === 'free') {
        document.getElementById('rev-grade').textContent = '★';
        document.getElementById('rev-verdict').textContent = '华城美发屋 · 沙龙定妆照';
        document.getElementById('rev-reaction').textContent = '“自由创作模式的专属拍立得已为您洗印完成，可以保存珍藏或切换模特继续创作！”';
        document.getElementById('rev-payout').textContent = '自由模式';
      } else {
        const verdicts = {
          'S+': ['巴黎左岸高定大师', '“太惊艳了！洗护后的光泽、手刷发色与热烫弧度简直像时尚杂志大片！”'],
          'S':  ['华城首席造型师', '“手艺真稳！无论是洗剪还是染烫过渡都非常自然高级，太喜欢了！”'],
          'A':  ['优雅精致造型', '“整体效果很出彩，在阳光和壁镜里看非常显气质，谢谢造型师！”'],
          'B':  ['尚可但可更精细', '“还不错，如果洗护、上色或卷度再均匀饱满一点就更完美啦。”'],
          'C':  ['前卫实验风', '“呃……这个造型相当前卫！下次记得对照顾客的洗·剪·染·烫需求哦！”'],
        };
        const [vTitle, vQuote] = verdicts[ev.grade] || verdicts.A;
        const tipMult = ev.grade === 'S+' ? 0.55 : ev.grade === 'S' ? 0.35 : ev.grade === 'A' ? 0.18 : 0.0;
        const payout = Math.round(this.currentClient.baseFee * (1 + tipMult));
        this.totalEuros += payout;
        document.getElementById('wallet-euros').textContent = `€${this.totalEuros}`;

        document.getElementById('rev-grade').textContent = ev.grade;
        document.getElementById('rev-verdict').textContent = vTitle;
        document.getElementById('rev-reaction').textContent = vQuote;
        document.getElementById('rev-payout').textContent = `+€${payout}`;
      }

      document.getElementById('m-wash').textContent = g.wash ? `${ev.washScore}%` : `${ev.cleanliness}%`;
      document.getElementById('m-cut').textContent = g.cut !== false ? `${ev.cutScore}%` : '无需';
      document.getElementById('m-dye').textContent = g.dye ? `${ev.dyeScore}%` : '无需';
      document.getElementById('m-perm').textContent = g.perm ? `${ev.permScore}%` : '无需';

      document.getElementById('btn-next-client').textContent =
        this.mode === 'free' ? '复原长发继续创作' : '接待下一位客人 →';
      document.getElementById('reveal-modal').classList.remove('hidden');
    }, 380);
  }

  _buildUIControls() {
    // 1. Clipper Guard Comb Buttons
    const guardBox = document.getElementById('guard-buttons');
    CLIPPER_GUARDS.forEach((g, idx) => {
      const btn = document.createElement('button');
      btn.className = `guard-btn ${idx === 1 ? 'active' : ''}`;
      btn.dataset.guard = String(idx);
      btn.innerHTML = `<span class="g-dot" style="background:${g.accent}"></span>${g.code} ${g.mm.split(' ')[0]}`;
      btn.addEventListener('click', () => this.setGuard(idx));
      guardBox.appendChild(btn);
    });

    // 2. Stage 3 — 12 Vivid Salon Hair Dye Swatches
    const dyeBox = document.getElementById('dye-swatches');
    DYE_SWATCHES.forEach((sw, idx) => {
      const dot = document.createElement('button');
      dot.className = `dye-dot ${sw.hex ? '' : 'clear-dot'} ${idx === 0 ? 'active' : ''}`;
      dot.dataset.dyeId = sw.id;
      dot.title = sw.name;
      if (sw.hex) {
        dot.style.background = `radial-gradient(circle at 35% 30%, ${sw.spec}, ${sw.hex})`;
      }
      dot.addEventListener('click', () => this.setDyeSwatch(sw));
      dyeBox.appendChild(dot);
    });

    // 3. Free Studio Base Hair Palettes
    const palBox = document.getElementById('palette-swatches');
    Object.entries(HAIR_PALETTES).forEach(([key, p]) => {
      const dot = document.createElement('button');
      dot.className = 'swatch-dot';
      dot.title = p.labelZh;
      dot.style.background = `linear-gradient(135deg, ${p.tipColor}, ${p.rootColor})`;
      dot.addEventListener('click', () => {
        this.hair.setPalette(key);
        palBox.querySelectorAll('.swatch-dot').forEach((d) => d.classList.remove('active'));
        dot.classList.add('active');
        this.showToast(`天然底色已切换：${p.labelZh}`, false, 1.3);
      });
      palBox.appendChild(dot);
    });

    // 4. Free Studio Skin Tones
    const skinBox = document.getElementById('skin-swatches');
    const skinPreview = {
      natural: '#e2c2ac',
      porcelain: '#f5ded0',
      warmPeach: '#e9c3a5',
      mediterranean: '#c99774',
      richBronze: '#7a5239',
    };
    Object.entries(SKIN_TONES).forEach(([key, s]) => {
      const dot = document.createElement('button');
      dot.className = 'swatch-dot';
      dot.title = s.name;
      dot.style.background = skinPreview[key] || '#d5a887';
      dot.addEventListener('click', () => {
        this.clientHead.setSkinTone(key);
        skinBox.querySelectorAll('.swatch-dot').forEach((d) => d.classList.remove('active'));
        dot.classList.add('active');
      });
      skinBox.appendChild(dot);
    });
  }

  _bindEvents() {
    window.addEventListener('resize', () => this._applyPixelRatio());

    const dom = this.renderer.domElement;
    dom.addEventListener('contextmenu', (e) => e.preventDefault());

    // Unified Multi-Touch + Mouse Pointer System:
    // - 1 finger / Left-Click on HEAD -> applies active salon tool!
    // - 1 finger / Left-Click on EMPTY BACKGROUND -> smooth 360° + Vertical Pitch 3D Orbit!
    // - Right-Click anywhere -> 360° + Vertical Pitch Orbit (Shift + Right = Vertical Elevation Pan!)
    // - 2 fingers anywhere (Mobile) -> Pinch Zoom + 2-Finger Vertical Elevation + Horizontal Orbit!
    dom.addEventListener('pointerdown', (e) => {
      if (this.mode === 'title') return;
      this.audio.unlock();
      try { dom.setPointerCapture(e.pointerId); } catch (_) {}

      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });

      if (this.activePointers.size === 2) {
        // Enter 2-finger mobile pinch + vertical pan gesture cleanly!
        this.dragMode = 'pinch';
        this.lastHitPoint = null;
        const pts = Array.from(this.activePointers.values());
        this.prevPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        this.prevPinchMid = { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 };
        return;
      }

      this.primaryPointerId = e.pointerId;
      this.lastMouse.x = e.clientX;
      this.lastMouse.y = e.clientY;
      this._updatePointerNDC(e.clientX, e.clientY, e.pointerType === 'touch');

      if (e.button === 2 || (e.shiftKey && e.button === 0)) {
        this.dragMode = e.shiftKey ? 'pan' : 'orbit';
      } else {
        // Smart Context Detection: hit head -> use tool; miss head -> silky full 3D orbit!
        const hit = this._raycastHead();
        if (hit) {
          this.dragMode = 'tool';
          this.lastHitPoint = null;
          this.hair.pushUndoSnapshot();

          if (this.tools.activeTool === 'shears') {
            this.tools.triggerSnip();
            this._runToolHit(0.016, true);
          } else if (this.tools.activeTool === 'spray') {
            this.audio.playSprayMist();
            this._runToolHit(0.016, true);
          }
        } else {
          this.dragMode = 'orbit';
        }
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (this.activePointers.has(e.pointerId)) {
        this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
      }

      if (this.dragMode === 'pinch' && this.activePointers.size >= 2 && this.mode !== 'title') {
        const pts = Array.from(this.activePointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const mid = { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 };

        const dDist = dist - this.prevPinchDist;
        const dMidX = mid.x - this.prevPinchMid.x;
        const dMidY = mid.y - this.prevPinchMid.y;

        this.targetLookMirror = 0.0;
        this.targetCamDist = THREE.MathUtils.clamp(this.targetCamDist - dDist * 0.0028, 0.34, 1.80);
        // 2-finger vertical drag moves camera height up/down!
        this.targetCamYOffset = THREE.MathUtils.clamp(this.targetCamYOffset + dMidY * 0.0009, -0.16, 0.22);
        this.targetCamYaw -= dMidX * 0.006;
        this._syncHeightSlider();

        this.prevPinchDist = dist;
        this.prevPinchMid = mid;
        return;
      }

      if (e.pointerId === this.primaryPointerId || this.activePointers.size === 0) {
        this._updatePointerNDC(e.clientX, e.clientY, e.pointerType === 'touch');
        const dx = e.clientX - this.lastMouse.x;
        const dy = e.clientY - this.lastMouse.y;
        this.lastMouse.x = e.clientX;
        this.lastMouse.y = e.clientY;

        if (this.dragMode === 'orbit' && this.mode !== 'title') {
          this.targetLookMirror = 0.0;
          this.targetCamYaw -= dx * 0.0085;
          // Full vertical pitch range (-0.65 under-chin up to +1.35 top-down crown!)
          this.targetCamPitch = THREE.MathUtils.clamp(this.targetCamPitch + dy * 0.0075, -0.65, 1.35);
        } else if (this.dragMode === 'pan' && this.mode !== 'title') {
          this.targetLookMirror = 0.0;
          this.targetCamYOffset = THREE.MathUtils.clamp(this.targetCamYOffset + dy * 0.0012, -0.16, 0.22);
          this._syncHeightSlider();
        }
      }
    });

    const endPointer = (e) => {
      this.activePointers.delete(e.pointerId);
      if (this.activePointers.size === 0) {
        const wasTool = this.dragMode === 'tool';
        this.dragMode = 'none';
        this.primaryPointerId = null;
        this.lastHitPoint = null;
        if (wasTool) this.refreshEvaluation();
      } else if (this.activePointers.size === 1) {
        this.dragMode = 'none';
      }
    };
    window.addEventListener('pointerup', endPointer);
    window.addEventListener('pointercancel', endPointer);

    dom.addEventListener(
      'wheel',
      (e) => {
        if (this.mode === 'title') return;
        e.preventDefault();
        this.targetCamDist = THREE.MathUtils.clamp(this.targetCamDist + e.deltaY * 0.00055, 0.34, 1.75);
      },
      { passive: false }
    );

    // Keyboard Shortcuts
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      this.keys.add(k);

      if (k === 'escape') {
        document.getElementById('settings-modal').classList.toggle('hidden');
        return;
      }
      if (this.mode === 'title') return;

      // Number keys 1..5 select tools in the current active salon stage!
      const stageList = STAGE_TOOLS[this.activeStage] || [];
      if (k >= '1' && k <= '5') {
        const idx = Number(k) - 1;
        if (stageList[idx]) this.setActiveTool(stageList[idx]);
      } else if (k === '[') this.setGuard(this.tools.guardIndex - 1);
      else if (k === ']') this.setGuard(this.tools.guardIndex + 1);
      else if (k === 'g') this.toggleGI();
      else if (k === 'h') this.toggleGuide();
      else if (k === 'l') this.toggleLamp();
      else if (k === 'm') this.setCameraPreset('mirror');
      else if (k === 'z') {
        if (this.hair.undo()) {
          this.audio.playToolClick(480);
          this.refreshEvaluation();
          this.showToast('已撤销上一步操作', false, 1.2);
        }
      } else if (k === 'r' && this.mode === 'free') {
        this.hair.regrowAll();
        this.showToast('神奇生发精华已生效，全头长发已复原！', false, 1.5);
      } else if (k === ' ') {
        e.preventDefault();
        if (document.getElementById('reveal-modal').classList.contains('hidden')) {
          this.finishHaircut();
        }
      }
    });

    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));

    // UI Button Bindings
    document.getElementById('btn-start-career').addEventListener('click', () => this.startGame('career'));
    document.getElementById('btn-start-free').addEventListener('click', () => this.startGame('free'));
    document.getElementById('btn-gi-toggle').addEventListener('click', () => this.toggleGI());
    document.getElementById('btn-guide-toggle').addEventListener('click', () => this.toggleGuide());
    document.getElementById('btn-lamp-toggle').addEventListener('click', () => this.toggleLamp());
    document.getElementById('btn-undo').addEventListener('click', () => {
      if (this.hair.undo()) {
        this.audio.playToolClick(480);
        this.refreshEvaluation();
        this.showToast('已撤销上一步', false, 1.1);
      }
    });
    document.getElementById('btn-audio').addEventListener('click', () => {
      this.audio.unlock();
      this.audio.setMuted(!this.audio.muted);
      document.getElementById('btn-audio').classList.toggle('active', !this.audio.muted);
      document.getElementById('audio-label').textContent = this.audio.muted ? '静音' : '音效';
    });
    document.getElementById('btn-regrow').addEventListener('click', () => {
      this.hair.regrowAll();
      this.showToast('全头长发已复原', false, 1.3);
    });
    document.getElementById('btn-finish').addEventListener('click', () => this.finishHaircut());

    // Mobile Collapsible Client Card
    document.getElementById('btn-toggle-card').addEventListener('click', (e) => {
      e.stopPropagation();
      document.getElementById('client-card').classList.toggle('collapsed');
    });
    document.getElementById('client-card-head').addEventListener('click', () => {
      if (this.isMobile) document.getElementById('client-card').classList.toggle('collapsed');
    });

    // Inline Career Client Switcher (so users can jump between all 6 Female & Male clients anytime!)
    document.getElementById('btn-prev-client-inline').addEventListener('click', () => {
      this.clientIndex = (this.clientIndex - 1 + CAREER_CLIENTS.length) % CAREER_CLIENTS.length;
      this.loadClient(CAREER_CLIENTS[this.clientIndex]);
    });
    document.getElementById('btn-next-client-inline').addEventListener('click', () => {
      this.clientIndex = (this.clientIndex + 1) % CAREER_CLIENTS.length;
      this.loadClient(CAREER_CLIENTS[this.clientIndex]);
    });

    // Free Studio Multi-Model & Hair Length Presets
    document.querySelectorAll('.model-btn').forEach((btn) => {
      btn.addEventListener('click', () => this.switchStudioModel(btn.dataset.model));
    });
    document.querySelectorAll('.len-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.len-btn').forEach((b) => b.classList.toggle('active', b === btn));
        this.hair.setStudioLengthPreset(btn.dataset.len);
        this.audio.playToolClick(640);
      });
    });

    // 4-Stage Tabs & Tools
    document.querySelectorAll('.stage-tab').forEach((tab) => {
      tab.addEventListener('click', () => this.setStage(tab.dataset.stage));
    });
    document.querySelectorAll('.tool-btn').forEach((btn) => {
      btn.addEventListener('click', () => this.setActiveTool(btn.dataset.tool));
    });

    // 1-Tap Full-Head / Parisian Ombré Dye Buttons
    document.getElementById('btn-dye-full').addEventListener('click', () => {
      this.hair.applyDyePreset(this.activeDye.hex, 'full');
      this.audio.playToolClick(760);
      this.refreshEvaluation();
      this.showToast(`已完成全头染发：${this.activeDye.name}`, false, 1.5);
    });
    document.getElementById('btn-dye-ombre').addEventListener('click', () => {
      this.hair.applyDyePreset(this.activeDye.hex, 'ombre');
      this.audio.playToolClick(740);
      this.refreshEvaluation();
      this.showToast(`已完成巴黎手刷渐层挑染：${this.activeDye.name}`, false, 1.5);
    });

    // Camera Presets + Vertical Elevation Slider & Up/Down Buttons!
    document.querySelectorAll('.cam-btn').forEach((btn) => {
      btn.addEventListener('click', () => this.setCameraPreset(btn.dataset.cam));
    });
    const heightSlider = document.getElementById('slider-cam-height');
    heightSlider.addEventListener('input', (e) => {
      this.targetLookMirror = 0.0;
      this.targetCamYOffset = Number(e.target.value) / 100;
    });
    document.getElementById('btn-cam-up').addEventListener('click', () => {
      this.targetLookMirror = 0.0;
      this.targetCamYOffset = THREE.MathUtils.clamp(this.targetCamYOffset + 0.05, -0.16, 0.22);
      this.targetCamPitch = THREE.MathUtils.clamp(this.targetCamPitch + 0.14, -0.65, 1.35);
      this._syncHeightSlider();
    });
    document.getElementById('btn-cam-down').addEventListener('click', () => {
      this.targetLookMirror = 0.0;
      this.targetCamYOffset = THREE.MathUtils.clamp(this.targetCamYOffset - 0.05, -0.16, 0.22);
      this.targetCamPitch = THREE.MathUtils.clamp(this.targetCamPitch - 0.14, -0.65, 1.35);
      this._syncHeightSlider();
    });

    // Settings Modal
    const settingsModal = document.getElementById('settings-modal');
    document.getElementById('btn-settings').addEventListener('click', () => settingsModal.classList.remove('hidden'));
    document.getElementById('btn-close-settings').addEventListener('click', () => settingsModal.classList.add('hidden'));
    document.getElementById('btn-resume').addEventListener('click', () => settingsModal.classList.add('hidden'));
    document.getElementById('btn-switch-mode').addEventListener('click', () => {
      this.startGame(this.mode === 'career' ? 'free' : 'career');
    });

    document.getElementById('opt-gi').addEventListener('change', (e) => {
      if (e.target.checked !== this.settings.giBounce) this.toggleGI();
    });
    document.getElementById('opt-mirror').addEventListener('change', (e) => {
      this.settings.mirror = e.target.checked;
      this.salon.setMirrorEnabled(this.settings.mirror);
    });
    document.getElementById('opt-shafts').addEventListener('change', (e) => {
      this.settings.shafts = e.target.checked;
      this.salon.setShaftsEnabled(this.settings.shafts);
    });
    document.getElementById('opt-bloom').addEventListener('change', (e) => {
      this.settings.bloom = e.target.checked;
    });
    document.getElementById('opt-bodycam').addEventListener('input', (e) => {
      this.settings.bodycam = Number(e.target.value) / 100;
    });
    document.getElementById('opt-exposure').addEventListener('input', (e) => {
      this.settings.exposure = Number(e.target.value) / 100;
    });
    document.querySelectorAll('.mood-btn').forEach((b) => {
      b.addEventListener('click', () => this.setMood(b.dataset.mood));
    });
    document.querySelectorAll('.res-btn').forEach((b) => {
      b.addEventListener('click', () => {
        this.settings.dprCap = Number(b.dataset.dpr);
        document.querySelectorAll('.res-btn').forEach((x) => x.classList.toggle('active', x === b));
        this._applyPixelRatio();
      });
    });

    // Reveal Modal
    const revealModal = document.getElementById('reveal-modal');
    document.getElementById('btn-keep-polishing').addEventListener('click', () => {
      revealModal.classList.add('hidden');
    });
    document.getElementById('btn-download-photo').addEventListener('click', () => {
      const a = document.createElement('a');
      a.href = document.getElementById('polaroid-img').src;
      a.download = `huacheng-salon-${this.currentClient.id}.jpg`;
      a.click();
    });
    document.getElementById('btn-next-client').addEventListener('click', async () => {
      revealModal.classList.add('hidden');
      if (this.mode === 'free') {
        this.hair.regrowAll();
      } else {
        this.clientIndex = (this.clientIndex + 1) % CAREER_CLIENTS.length;
        await this.loadClient(CAREER_CLIENTS[this.clientIndex]);
      }
      this.setCameraPreset('portrait');
    });
  }

  _updatePointerNDC(clientX, clientY, isTouch = false) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    // Slight -24px vertical lift on mobile touch so the user's fingertip never covers the active tool tip!
    const effY = isTouch && this.dragMode === 'tool' ? clientY - 24 : clientY;
    this.pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((effY - rect.top) / rect.height) * 2 + 1;
  }

  _raycastHead() {
    if (!this.clientHead || !this.clientHead.headMesh) return null;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hits = this.raycaster.intersectObject(this.clientHead.headMesh, false);
    if (!hits.length) return null;
    const h = hits[0];
    const worldNormal = h.face
      ? h.face.normal.clone().transformDirection(this.clientHead.headMesh.matrixWorld).normalize()
      : new THREE.Vector3(0, 1, 0);
    return { point: h.point, normal: worldNormal, uv: h.uv };
  }

  _runToolHit(dt, isClickPulse = false) {
    const isApplying = this.dragMode === 'tool';
    const hit = this.dragMode === 'orbit' || this.dragMode === 'pinch' ? null : this._raycastHead();
    let result = { hairsCut: 0, totalCutLen: 0, clearedFoam: 0, strandsAffected: 0, dryRazorWarning: false };

    if (hit) {
      if (this.lastHitPoint) {
        const delta = hit.point.clone().sub(this.lastHitPoint);
        if (delta.lengthSq() > 1e-6) {
          this.strokeDir.lerp(delta.normalize(), 0.45).normalize();
        }
      }
      this.lastHitPoint = hit.point.clone();

      if (isApplying || isClickPulse) {
        const toolId = this.tools.activeTool;
        if (toolId === 'shears' && !isClickPulse) {
          this.snipCooldown -= dt;
          if (this.snipCooldown <= 0) {
            this.snipCooldown = 0.22;
            this.tools.triggerSnip();
            isClickPulse = true;
          }
        }
        if (toolId === 'spray' && !isClickPulse) {
          this.sprayCooldown -= dt;
          if (this.sprayCooldown <= 0) {
            this.sprayCooldown = 0.28;
            this.audio.playSprayMist();
          }
        }

        result = this.hair.applyToolStroke({
          toolId,
          guardMaxLen: this.tools.getGuard().maxLen,
          worldPoint: hit.point,
          worldNormal: hit.normal,
          uv: hit.uv,
          strokeWorldDir: this.strokeDir,
          dt,
          isClickPulse,
        });

        if (toolId === 'shears' && isClickPulse && result.hairsCut > 0) {
          this.audio.playShearSnip(result.hairsCut);
        }
        if (result.hairsCut > 0) {
          this.shakeAmt = Math.min(0.0022, 0.0005 + result.hairsCut * 0.00008);
        }
        if (result.dryRazorWarning) {
          this.showToast('皮肤干涩！建议先涂满【热剃须泡】再使用安全剃刀', true, 1.8);
        }
      }
    }

    this.tools.updatePose({
      hit: this.mode !== 'title' ? hit : null,
      isApplying,
      strokeDir: this.strokeDir,
      dt,
      time: this.elapsed,
      dryWarn: result.dryRazorWarning,
    });

    this.audio.updateContinuous({
      toolId: this.tools.activeTool,
      isApplying: isApplying && Boolean(hit),
      hairsCut: result.hairsCut,
      clearedFoam: result.clearedFoam,
      dryWarn: result.dryRazorWarning,
      dt,
    });

    return hit;
  }

  animate() {
    requestAnimationFrame(() => this.animate());

    const dt = Math.min(0.05, this.clock.getDelta());
    this.elapsed += dt;
    this.sharedUniforms.uTime.value = this.elapsed;

    // Keyboard full 3D camera controls: A/D = yaw, W/S/Up/Down = vertical pitch + height, Q/E = spin chair!
    if (this.mode !== 'title') {
      if (this.keys.has('a') || this.keys.has('arrowleft'))  this.targetCamYaw -= dt * 1.65;
      if (this.keys.has('d') || this.keys.has('arrowright')) this.targetCamYaw += dt * 1.65;
      if (this.keys.has('q')) this.targetChairYaw -= dt * 1.6;
      if (this.keys.has('e')) this.targetChairYaw += dt * 1.6;
      if (this.keys.has('w') || this.keys.has('arrowup')) {
        this.targetCamPitch = THREE.MathUtils.clamp(this.targetCamPitch + dt * 1.05, -0.65, 1.35);
        this.targetCamYOffset = THREE.MathUtils.clamp(this.targetCamYOffset + dt * 0.14, -0.16, 0.22);
        this._syncHeightSlider();
      }
      if (this.keys.has('s') || this.keys.has('arrowdown')) {
        this.targetCamPitch = THREE.MathUtils.clamp(this.targetCamPitch - dt * 1.05, -0.65, 1.35);
        this.targetCamYOffset = THREE.MathUtils.clamp(this.targetCamYOffset - dt * 0.14, -0.16, 0.22);
        this._syncHeightSlider();
      }
    } else {
      // Sunlit Parisian cinematic drift showcasing open-eyed Chloé, sculpted chair, arched windows & 3D street!
      this.targetCamYaw = 0.62 + Math.sin(this.elapsed * 0.16) * 0.30;
      this.targetCamPitch = 0.06 + Math.cos(this.elapsed * 0.13) * 0.04;
      this.targetCamDist = this.camera.aspect < 0.85 ? 1.85 : 1.56;
      this.targetCamYOffset = 0.03;
      this.targetChairYaw = 0.22 + Math.sin(this.elapsed * 0.11) * 0.14;
    }

    const damp = 1.0 - Math.exp(-dt * 8.5);
    this.camYaw += (this.targetCamYaw - this.camYaw) * damp;
    this.camPitch += (this.targetCamPitch - this.camPitch) * damp;
    this.camDist += (this.targetCamDist - this.camDist) * damp;
    this.camYOffset += (this.targetCamYOffset - this.camYOffset) * damp;
    this.chairYaw += (this.targetChairYaw - this.chairYaw) * damp;
    this.lookMirrorBlend += (this.targetLookMirror - this.lookMirrorBlend) * damp;

    this.salon.chairSwivelGroup.rotation.y = this.chairYaw;

    // Focus point includes vertical elevation offset!
    const headCenter = this.clientHead.getWorldCenter();
    headCenter.y += this.camYOffset;
    const mirrorCenter = new THREE.Vector3(0, 1.72, -2.52);
    const lookTarget = headCenter.clone().lerp(mirrorCenter, this.lookMirrorBlend * 0.72);

    const cosP = Math.cos(this.camPitch);
    const camOffset = new THREE.Vector3(
      Math.sin(this.camYaw) * cosP * this.camDist,
      Math.sin(this.camPitch) * this.camDist + 0.02,
      Math.cos(this.camYaw) * cosP * this.camDist
    );

    const swayAmt = this.settings.bodycam * 0.0040;
    const shakeX = (Math.random() - 0.5) * this.shakeAmt;
    const shakeY = (Math.random() - 0.5) * this.shakeAmt;
    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 0.015);

    this.camera.position.copy(headCenter).add(camOffset);
    this.camera.position.x += Math.sin(this.elapsed * 0.9) * swayAmt + shakeX;
    this.camera.position.y += Math.cos(this.elapsed * 1.3) * swayAmt * 0.7 + shakeY;

    this.camera.position.x = THREE.MathUtils.clamp(this.camera.position.x, ROOM.minX + 0.35, ROOM.maxX - 0.35);
    this.camera.position.y = THREE.MathUtils.clamp(this.camera.position.y, 0.55, ROOM.maxY - 0.35);
    this.camera.position.z = THREE.MathUtils.clamp(this.camera.position.z, ROOM.minZ + 0.45, ROOM.maxZ - 0.35);
    this.camera.lookAt(lookTarget);

    const activeHit = this._runToolHit(dt, false);
    this.salon.setInspectionLamp(this.settings.inspectionLamp, activeHit ? activeHit.point : headCenter);
    this.salon.update(dt, this.elapsed);
    this.clientHead.update(dt, this.elapsed);
    this.hair.update(dt);

    if (this.dragMode === 'tool' && this.mode === 'career') {
      this.evalAccum += dt;
      if (this.evalAccum > 0.25) {
        this.evalAccum = 0;
        this.refreshEvaluation();
      }
    }

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        document.getElementById('toast-banner').classList.add('hidden');
      }
    }

    if (this.flashAmt > 0) this.flashAmt = Math.max(0, this.flashAmt - dt * 2.4);

    this.fpsFrames++;
    this.fpsAccum += dt;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsFrames = 0;
      this.fpsAccum = 0;
      const fpsEl = document.getElementById('tel-fps');
      if (fpsEl) fpsEl.textContent = `${this.currentFps} FPS`;
    }

    this.composer.update(this.elapsed, {
      exposure: this.settings.exposure,
      bodycam: this.settings.bodycam,
      bloom: this.settings.bloom,
      flash: this.flashAmt,
    });
    this.composer.render();
  }
}

const app = new AtelierAfterlightApp();
app.boot().catch((err) => {
  console.error('Boot error:', err);
  const el = document.getElementById('loading-status');
  if (el) el.textContent = `加载出错：${err.message}`;
});
