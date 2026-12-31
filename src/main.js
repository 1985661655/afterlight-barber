import * as THREE from 'three';
import { GILoader } from './engine/GILoader.js';
import { AfterlightComposer } from './engine/AfterlightComposer.js';
import { BarbershopScene, ROOM } from './scene/BarbershopScene.js';
import { ClientHead } from './hair/ClientHead.js';
import { HairSimulation } from './hair/HairSimulation.js';
import { HAIR_PALETTES, SKIN_TONES, CLIPPER_GUARDS } from './hair/HairPalettes.js';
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

// Camera framing presets relative to customer's head center (0, 1.45, -0.55)
const CAM_PRESETS = {
  portrait: { yaw: 0.42,  pitch: 0.08, dist: 0.56, chairYaw: 0.16, lookMirror: false },
  front:    { yaw: 0.0,   pitch: 0.04, dist: 0.50, chairYaw: 0.0,  lookMirror: false },
  left:     { yaw: -1.48, pitch: 0.05, dist: 0.50, chairYaw: 0.0,  lookMirror: false },
  back:     { yaw: Math.PI, pitch: 0.07, dist: 0.52, chairYaw: 0.0, lookMirror: false },
  right:    { yaw: 1.48,  pitch: 0.05, dist: 0.50, chairYaw: 0.0,  lookMirror: false },
  crown:    { yaw: 0.12,  pitch: 0.96, dist: 0.48, chairYaw: 0.0,  lookMirror: false },
  mirror:   { yaw: 0.28,  pitch: 0.05, dist: 1.38, chairYaw: Math.PI + 0.08, lookMirror: true },
};

class AtelierAfterlightApp {
  constructor() {
    this.container = document.getElementById('canvas-root');
    this.clock = new THREE.Clock();
    this.elapsed = 0;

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

    // Graphics & Engine Settings (Afterlight Inspector!)
    this.settings = {
      giBounce: true,
      mirror: true,
      shafts: true,
      bloom: true,
      inspectionLamp: true,
      guideVisible: false,
      bodycam: 0.30,
      exposure: 1.00,
      mood: 'golden',
      dprCap: 1.5,
    };

    // Game State
    this.mode = 'title'; // 'title' | 'career' | 'free'
    this.clientIndex = 0;
    this.currentClient = CAREER_CLIENTS[0];
    this.totalEuros = 0;
    this.evalAccum = 0;
    this.latestEval = { overall: 0, symmetry: 100, fadeBlend: 100, cleanliness: 100 };

    // Camera & Chair Smooth Dynamics
    this.camYaw = 0.56;
    this.camPitch = 0.08;
    this.camDist = 1.65; // Dramatic wide Parisian opening shot!
    this.targetCamYaw = 0.56;
    this.targetCamPitch = 0.08;
    this.targetCamDist = 1.65;
    this.chairYaw = 0.32;
    this.targetChairYaw = 0.32;
    this.lookMirrorBlend = 0.0;
    this.targetLookMirror = 0.0;

    // Input State
    this.pointerNDC = new THREE.Vector2(99, 99);
    this.isLeftDown = false;
    this.isRightDown = false;
    this.lastMouse = { x: 0, y: 0 };
    this.lastHitPoint = null;
    this.strokeDir = new THREE.Vector3(0, -1, 0);
    this.keys = new Set();
    this.snipCooldown = 0;
    this.sprayCooldown = 0;
    this.flashAmt = 0;
    this.shakeAmt = 0;
    this.toastTimer = 0;

    // FPS telemetry
    this.fpsFrames = 0;
    this.fpsAccum = 0;
    this.currentFps = 60;

    this.raycaster = new THREE.Raycaster();
    this.raycaster.firstHitOnly = true;

    this.audio = new BarberAudio();
  }

  async boot() {
    this._setLoadProgress(15, '初始化 HDR WebGL2 渲染管线...');

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true, // Enables crisp Polaroid snapshot capture!
    });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // Handled in AfterlightLensPass!
    this.renderer.toneMapping = THREE.NoToneMapping; // ACES Filmic runs in AfterlightComposer!
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x141916);
    this.scene.fog = new THREE.FogExp2(0x282118, 0.032);

    this.camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.04, 30);

    this._setLoadProgress(35, '加载 C++ 4-Bounce 路径追踪光照与三维探针...');
    this.giLoader = new GILoader();
    await this.giLoader.load('./lightmaps');

    this._setLoadProgress(55, '构建巴黎左岸理发沙龙、实时壁镜与体积光束...');
    this.salon = new BarbershopScene(this.scene, this.renderer, this.giLoader, this.sharedUniforms);
    await this.salon.init();

    this._setLoadProgress(76, '加载三维激光扫描人头模型与次表面皮肤材质...');
    this.clientHead = new ClientHead(this.salon.chairSwivelGroup, this.sharedUniforms);
    await this.clientHead.init();

    this._setLoadProgress(90, '生成 16,500 根动态各向异性发丝与理发器具...');
    this.hair = new HairSimulation(this.clientHead, this.salon.root, this.sharedUniforms);
    this.hair.init();

    this.tools = new BarberTools(this.scene);

    // Load opening client hair immediately so the title background looks breathtaking!
    this.hair.applyClientStyle(CAREER_CLIENTS[0]);

    // Initialize Afterlight HDR Post-Processing
    this.composer = new AfterlightComposer(this.renderer, this.scene, this.camera);
    this._applyPixelRatio();
    this._updateGIProbeAtHead();
    this._bindEvents();
    this._buildUIControls();

    this._setLoadProgress(100, 'Atelier Lumière 就绪');
    setTimeout(() => {
      const veil = document.getElementById('loading-veil');
      veil.classList.add('fade-out');
      setTimeout(() => veil.classList.add('hidden'), 650);
      document.getElementById('title-overlay').classList.remove('hidden');
    }, 280);

    // Expose debug hook for testing/inspection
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
    const pr = Math.min(window.devicePixelRatio || 1, this.settings.dprCap);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.camera.aspect = window.innerWidth / window.innerHeight;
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

  startGame(mode) {
    this.audio.unlock();
    this.audio.playToolClick(780);
    this.mode = mode;

    document.getElementById('title-overlay').classList.add('hidden');
    document.getElementById('hud').classList.remove('hidden');
    document.getElementById('settings-modal').classList.add('hidden');

    if (mode === 'career') {
      this.clientIndex = 0;
      this.loadClient(CAREER_CLIENTS[0]);
      document.getElementById('score-strip').classList.remove('hidden');
      document.getElementById('sandbox-controls').classList.add('hidden');
    } else {
      this.loadClient(FREE_STUDIO_CLIENT);
      document.getElementById('score-strip').classList.add('hidden');
      document.getElementById('sandbox-controls').classList.remove('hidden');
    }

    this.setCameraPreset('portrait');
  }

  loadClient(client) {
    this.currentClient = client;
    this.hair.applyClientStyle(client);
    document.getElementById('client-name').textContent = `${client.name} · ${client.title}`;
    document.getElementById('client-style').textContent = client.styleName;
    document.getElementById('client-quote').textContent = client.quote;
    document.getElementById('client-tips').textContent = client.tips;
    this.refreshEvaluation();
    this.clientHead.triggerNod();
  }

  setCameraPreset(name) {
    const p = CAM_PRESETS[name];
    if (!p) return;
    this.targetCamYaw = p.yaw;
    this.targetCamPitch = p.pitch;
    this.targetCamDist = p.dist;
    this.targetLookMirror = p.lookMirror ? 1.0 : 0.0;
    if (p.lookMirror) {
      // Spin chair cleanly so client faces the Baroque wall mirror!
      this.targetChairYaw = p.chairYaw;
    }
    document.querySelectorAll('.cam-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.cam === name);
    });
  }

  setActiveTool(toolId) {
    this.audio.unlock();
    this.audio.playToolClick(620);
    this.tools.setActiveTool(toolId);
    document.querySelectorAll('.tool-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tool === toolId);
    });
    const guardTray = document.getElementById('guard-tray');
    if (guardTray) guardTray.classList.toggle('hidden', toolId !== 'clipper');
  }

  setGuard(idx) {
    this.audio.unlock();
    const g = this.tools.setGuard(idx);
    this.audio.playToolClick(520 + idx * 75);
    document.querySelectorAll('.guard-btn').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.guard) === idx);
    });
    this.showToast(`已装上 ${g.code} 卡尺（${g.mm}）`, false, 1.4);
  }

  toggleGI() {
    this.settings.giBounce = !this.settings.giBounce;
    this.sharedUniforms.uGiBounce.value = this.settings.giBounce ? 1.0 : 0.0;
    this._updateGIProbeAtHead();
    document.getElementById('opt-gi').checked = this.settings.giBounce;
    document.getElementById('btn-gi-toggle').classList.toggle('active', this.settings.giBounce);
    document.getElementById('gi-label').textContent = this.settings.giBounce ? '反弹光 GI: 开' : '反弹光 GI: 关';
    this.showToast(
      this.settings.giBounce
        ? '已开启 4 次路径追踪反弹全局光照 (Bounced GI ON)'
        : '已关闭反弹光：仅保留直射光与天光 (Direct Light Only)',
      false,
      2.6
    );
  }

  toggleGuide() {
    this.settings.guideVisible = !this.settings.guideVisible;
    this.sharedUniforms.uGuideVisible.value = this.settings.guideVisible ? 1.0 : 0.0;
    document.getElementById('btn-guide-toggle').classList.toggle('active', this.settings.guideVisible);
    this.showToast(
      this.settings.guideVisible ? '已显示金色粉笔参考线（金色发梢表示超出目标长度）' : '已隐藏粉笔参考线',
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
    this.latestEval = ev;
    document.getElementById('bar-overall').style.width = `${ev.overall}%`;
    document.getElementById('val-overall').textContent = `${ev.overall}%`;
    document.getElementById('val-sym').textContent = ev.symmetry;
    document.getElementById('val-fade').textContent = ev.fadeBlend;
    document.getElementById('val-clean').textContent = ev.cleanliness;
  }

  finishHaircut() {
    if (this.mode === 'title') return;
    this.audio.unlock();
    this.audio.playServiceBell();

    // Glide camera to a flattering 3/4 portrait showing client & mirror, client admires cut!
    this.setCameraPreset('portrait');
    this.clientHead.triggerAdmire();
    this.tools.root.visible = false;
    this.tools.reticle.visible = false;

    const ev = this.hair.evaluateHaircut();
    this.latestEval = ev;

    // Trigger vintage camera shutter flash & capture Polaroid snapshot after brief settle!
    setTimeout(() => {
      this.audio.playShutterClick();
      this.flashAmt = 0.85;

      // Render one crisp frame right before flash washes image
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
        document.getElementById('rev-verdict').textContent = '沙龙艺术定妆照';
        document.getElementById('rev-reaction').textContent = '“自由创作模式的专属拍立得已为您洗印完成，您可以下载珍藏或继续雕琢！”';
        document.getElementById('rev-payout').textContent = '自由模式';
      } else {
        const verdicts = {
          'S+': ['左岸传奇大师', '“太惊艳了！镜子里的渐变与轮廓简直像艺术品，下次一定还找您！”'],
          'S':  ['巴黎首席水准', '“手艺真稳！两侧过渡非常顺滑，照镜子越看越满意！”'],
          'A':  ['优雅利落剪裁', '“整体造型很精神，阳光下显得层次很棒，谢谢师傅！”'],
          'B':  ['尚可但略显随性', '“嗯…还算不错，就是某些过渡稍微有点突然，下次再精细一点吧。”'],
          'C':  ['先锋抽象实验风', '“呃……这发型相当前卫！也许巴黎时装周会欣赏这种大胆风格？”'],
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

      document.getElementById('m-acc').textContent = `${ev.accuracy}%`;
      document.getElementById('m-fade').textContent = `${ev.fadeBlend}%`;
      document.getElementById('m-sym').textContent = `${ev.symmetry}%`;
      document.getElementById('m-clean').textContent = `${ev.cleanliness}%`;

      document.getElementById('btn-next-client').textContent =
        this.mode === 'free' ? '换一套造型继续' : '接待下一位客人 →';
      document.getElementById('reveal-modal').classList.remove('hidden');
    }, 420);
  }

  _buildUIControls() {
    // Clipper guard comb buttons
    const guardBox = document.getElementById('guard-buttons');
    CLIPPER_GUARDS.forEach((g, idx) => {
      const btn = document.createElement('button');
      btn.className = `guard-btn ${idx === 1 ? 'active' : ''}`;
      btn.dataset.guard = String(idx);
      btn.innerHTML = `<span class="g-dot" style="background:${g.accent}"></span>${g.code} ${g.mm.split(' ')[0]}`;
      btn.addEventListener('click', () => this.setGuard(idx));
      guardBox.appendChild(btn);
    });

    // Free Studio Hair Palette Swatches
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
        this.showToast(`已染发：${p.labelZh}`, false, 1.4);
      });
      palBox.appendChild(dot);
    });

    // Free Studio Skin Tone Swatches
    const skinBox = document.getElementById('skin-swatches');
    const skinPreview = {
      fair: '#ecc8b0',
      mediterranean: '#d5a887',
      warmOlive: '#b58460',
      richBronze: '#7a5239',
    };
    Object.entries(SKIN_TONES).forEach(([key, s]) => {
      const dot = document.createElement('button');
      dot.className = 'swatch-dot';
      dot.title = s.name;
      dot.style.background = skinPreview[key];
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

    // Canvas Pointer Interaction (Left-drag = Barber Tool, Right-drag = Hydraulic Chair & Camera Orbit!)
    const dom = this.renderer.domElement;
    dom.addEventListener('contextmenu', (e) => e.preventDefault());

    dom.addEventListener('pointerdown', (e) => {
      if (this.mode === 'title') return;
      this.audio.unlock();
      this._updatePointerNDC(e);
      this.lastMouse.x = e.clientX;
      this.lastMouse.y = e.clientY;

      if (e.button === 2 || e.shiftKey) {
        this.isRightDown = true;
      } else if (e.button === 0) {
        this.isLeftDown = true;
        this.lastHitPoint = null;
        this.hair.pushUndoSnapshot();

        // Immediate tactile click pulse for Shears & Water Mister!
        if (this.tools.activeTool === 'shears') {
          this.tools.triggerSnip();
          this._runToolHit(0.016, true);
        } else if (this.tools.activeTool === 'spray') {
          this.audio.playSprayMist();
          this._runToolHit(0.016, true);
        }
      }
    });

    window.addEventListener('pointermove', (e) => {
      this._updatePointerNDC(e);
      const dx = e.clientX - this.lastMouse.x;
      const dy = e.clientY - this.lastMouse.y;
      this.lastMouse.x = e.clientX;
      this.lastMouse.y = e.clientY;

      if (this.isRightDown && this.mode !== 'title') {
        // Silky chair rotation + orbit pitch!
        this.targetLookMirror = 0.0;
        this.targetCamYaw -= dx * 0.0085;
        this.targetCamPitch = THREE.MathUtils.clamp(this.targetCamPitch + dy * 0.0065, -0.35, 1.15);
      }
    });

    window.addEventListener('pointerup', () => {
      this.isLeftDown = false;
      this.isRightDown = false;
      this.lastHitPoint = null;
      this.refreshEvaluation();
    });

    dom.addEventListener(
      'wheel',
      (e) => {
        if (this.mode === 'title') return;
        e.preventDefault();
        this.targetCamDist = THREE.MathUtils.clamp(this.targetCamDist + e.deltaY * 0.00055, 0.34, 1.55);
      },
      { passive: false }
    );

    // Keyboard shortcuts (Afterlight + Pro Barber flow!)
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      this.keys.add(k);

      if (k === 'escape') {
        const modal = document.getElementById('settings-modal');
        modal.classList.toggle('hidden');
        return;
      }
      if (this.mode === 'title') return;

      if (k === '1') this.setActiveTool('clipper');
      else if (k === '2') this.setActiveTool('shears');
      else if (k === '3') this.setActiveTool('razor');
      else if (k === '4') this.setActiveTool('brush');
      else if (k === '5') this.setActiveTool('spray');
      else if (k === '6') this.setActiveTool('comb');
      else if (k === '[') this.setGuard(this.tools.guardIndex - 1);
      else if (k === ']') this.setGuard(this.tools.guardIndex + 1);
      else if (k === 'g') this.toggleGI();
      else if (k === 'h') this.toggleGuide();
      else if (k === 'l') this.toggleLamp();
      else if (k === 'm') this.setCameraPreset('mirror');
      else if (k === 'z') {
        if (this.hair.undo()) {
          this.audio.playToolClick(480);
          this.refreshEvaluation();
          this.showToast('已撤销上一笔修剪', false, 1.2);
        }
      } else if (k === 'r' && this.mode === 'free') {
        this.hair.regrowAll();
        this.showToast('神奇生发精华已生效，全头长发已恢复！', false, 1.6);
      } else if (k === ' ') {
        e.preventDefault();
        if (document.getElementById('reveal-modal').classList.contains('hidden')) {
          this.finishHaircut();
        }
      }
    });

    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));

    // Button Wire-ups
    document.getElementById('btn-start-career').addEventListener('click', () => this.startGame('career'));
    document.getElementById('btn-start-free').addEventListener('click', () => this.startGame('free'));
    document.getElementById('btn-gi-toggle').addEventListener('click', () => this.toggleGI());
    document.getElementById('btn-guide-toggle').addEventListener('click', () => this.toggleGuide());
    document.getElementById('btn-lamp-toggle').addEventListener('click', () => this.toggleLamp());
    document.getElementById('btn-undo').addEventListener('click', () => {
      if (this.hair.undo()) {
        this.audio.playToolClick(480);
        this.refreshEvaluation();
      }
    });
    document.getElementById('btn-audio').addEventListener('click', () => {
      this.audio.unlock();
      this.audio.setMuted(!this.audio.muted);
      document.getElementById('btn-audio').classList.toggle('active', !this.audio.muted);
      document.getElementById('audio-label').textContent = this.audio.muted ? '声场: 关' : '声场: 开';
    });
    document.getElementById('btn-regrow').addEventListener('click', () => {
      this.hair.regrowAll();
      this.showToast('已一键恢复浓密长发', false, 1.4);
    });
    document.getElementById('btn-finish').addEventListener('click', () => this.finishHaircut());

    document.querySelectorAll('.tool-btn').forEach((btn) => {
      btn.addEventListener('click', () => this.setActiveTool(btn.dataset.tool));
    });
    document.querySelectorAll('.cam-btn').forEach((btn) => {
      btn.addEventListener('click', () => this.setCameraPreset(btn.dataset.cam));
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

    // Reveal Modal Actions
    const revealModal = document.getElementById('reveal-modal');
    document.getElementById('btn-keep-polishing').addEventListener('click', () => {
      revealModal.classList.add('hidden');
    });
    document.getElementById('btn-download-photo').addEventListener('click', () => {
      const a = document.createElement('a');
      a.href = document.getElementById('polaroid-img').src;
      a.download = `atelier-afterlight-${this.currentClient.id}.jpg`;
      a.click();
    });
    document.getElementById('btn-next-client').addEventListener('click', () => {
      revealModal.classList.add('hidden');
      if (this.mode === 'free') {
        this.hair.regrowAll();
      } else {
        this.clientIndex = (this.clientIndex + 1) % CAREER_CLIENTS.length;
        this.loadClient(CAREER_CLIENTS[this.clientIndex]);
      }
      this.setCameraPreset('portrait');
    });
  }

  _updatePointerNDC(e) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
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
    const hit = this._raycastHead();
    let result = { hairsCut: 0, totalCutLen: 0, clearedFoam: 0, dryRazorWarning: false };

    if (hit) {
      if (this.lastHitPoint) {
        const delta = hit.point.clone().sub(this.lastHitPoint);
        if (delta.lengthSq() > 1e-6) {
          this.strokeDir.lerp(delta.normalize(), 0.45).normalize();
        }
      }
      this.lastHitPoint = hit.point.clone();

      if (this.isLeftDown || isClickPulse) {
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
          // Subtle physical tactile micro-rumble proportional to cutting resistance!
          this.shakeAmt = Math.min(0.0022, 0.0005 + result.hairsCut * 0.00008);
        }
        if (result.dryRazorWarning) {
          this.showToast('皮肤干涩！建议先用 [4] 热剃须泡软化再使用直刃剃刀', true, 1.8);
        }
      }
    }

    this.tools.updatePose({
      hit: this.mode !== 'title' ? hit : null,
      isApplying: this.isLeftDown,
      strokeDir: this.strokeDir,
      dt,
      time: this.elapsed,
      dryWarn: result.dryRazorWarning,
    });

    this.audio.updateContinuous({
      toolId: this.tools.activeTool,
      isApplying: this.isLeftDown && Boolean(hit),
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

    // Keyboard silky chair & camera orbit controls (A/D/Q/E/W/S)
    if (this.mode !== 'title') {
      if (this.keys.has('a') || this.keys.has('arrowleft'))  this.targetCamYaw -= dt * 1.65;
      if (this.keys.has('d') || this.keys.has('arrowright')) this.targetCamYaw += dt * 1.65;
      if (this.keys.has('q')) this.targetChairYaw -= dt * 1.6;
      if (this.keys.has('e')) this.targetChairYaw += dt * 1.6;
      if (this.keys.has('w') || this.keys.has('arrowup'))    this.targetCamDist = Math.max(0.34, this.targetCamDist - dt * 0.65);
      if (this.keys.has('s') || this.keys.has('arrowdown'))  this.targetCamDist = Math.min(1.55, this.targetCamDist + dt * 0.65);
    } else {
      // Slow cinematic breathing drift around the sunlit Parisian salon on the Title Screen!
      this.targetCamYaw = 0.72 + Math.sin(this.elapsed * 0.16) * 0.34;
      this.targetCamPitch = 0.06 + Math.cos(this.elapsed * 0.13) * 0.04;
      this.targetCamDist = 1.62;
      this.targetChairYaw = 0.25 + Math.sin(this.elapsed * 0.11) * 0.18;
    }

    // Smooth hydraulic chair rotation & camera damping
    const damp = 1.0 - Math.exp(-dt * 8.5);
    this.camYaw += (this.targetCamYaw - this.camYaw) * damp;
    this.camPitch += (this.targetCamPitch - this.camPitch) * damp;
    this.camDist += (this.targetCamDist - this.camDist) * damp;
    this.chairYaw += (this.targetChairYaw - this.chairYaw) * damp;
    this.lookMirrorBlend += (this.targetLookMirror - this.lookMirrorBlend) * damp;

    this.salon.chairSwivelGroup.rotation.y = this.chairYaw;

    // Focus point at customer's head center (or blended smoothly toward the live wall mirror!)
    const headCenter = this.clientHead.getWorldCenter();
    const mirrorCenter = new THREE.Vector3(0, 1.72, -2.52);
    const lookTarget = headCenter.clone().lerp(mirrorCenter, this.lookMirrorBlend * 0.72);

    const cosP = Math.cos(this.camPitch);
    const camOffset = new THREE.Vector3(
      Math.sin(this.camYaw) * cosP * this.camDist,
      Math.sin(this.camPitch) * this.camDist + 0.03,
      Math.cos(this.camYaw) * cosP * this.camDist
    );

    // Subtle Afterlight handheld bodycam breathing micro-sway + tool haptic rumble!
    const swayAmt = this.settings.bodycam * 0.0045;
    const shakeX = (Math.random() - 0.5) * this.shakeAmt;
    const shakeY = (Math.random() - 0.5) * this.shakeAmt;
    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 0.015);

    this.camera.position.copy(headCenter).add(camOffset);
    this.camera.position.x += Math.sin(this.elapsed * 0.9) * swayAmt + shakeX;
    this.camera.position.y += Math.cos(this.elapsed * 1.3) * swayAmt * 0.7 + shakeY;
    // Clamp cleanly inside Parisian salon walls
    this.camera.position.x = THREE.MathUtils.clamp(this.camera.position.x, ROOM.minX + 0.35, ROOM.maxX - 0.35);
    this.camera.position.y = THREE.MathUtils.clamp(this.camera.position.y, 0.55, ROOM.maxY - 0.35);
    this.camera.position.z = THREE.MathUtils.clamp(this.camera.position.z, ROOM.minZ + 0.45, ROOM.maxZ - 0.35);
    this.camera.lookAt(lookTarget);

    // Update systems
    const activeHit = this._runToolHit(dt, false);
    this.salon.setInspectionLamp(this.settings.inspectionLamp, activeHit ? activeHit.point : headCenter);
    this.salon.update(dt, this.elapsed);
    this.clientHead.update(dt, this.elapsed);
    this.hair.update(dt);

    // Live periodic score gauge update while cutting
    if (this.isLeftDown && this.mode === 'career') {
      this.evalAccum += dt;
      if (this.evalAccum > 0.25) {
        this.evalAccum = 0;
        this.refreshEvaluation();
      }
    }

    // Toast fade timer
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        document.getElementById('toast-banner').classList.add('hidden');
      }
    }

    // Shutter flash decay
    if (this.flashAmt > 0) this.flashAmt = Math.max(0, this.flashAmt - dt * 2.4);

    // FPS telemetry
    this.fpsFrames++;
    this.fpsAccum += dt;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsFrames = 0;
      this.fpsAccum = 0;
      const fpsEl = document.getElementById('tel-fps');
      if (fpsEl) fpsEl.textContent = `${this.currentFps} FPS`;
    }

    // Render full Afterlight HDR + Bloom + ACES Filmic + Bodycam Lens pipeline!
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
