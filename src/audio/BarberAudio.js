/**
 * Procedural Spatial Web Audio ASMR Engine for Atelier Afterlight.
 * Synthesizes physically reactive barber sounds with ceramic-tiled room convolution reverb:
 * - Load-reactive electric clipper electromagnetic hum + crisp fibrous hair-cutting crackle!
 * - Metallic Japanese steel shears snip
 * - Creamy lathered straight-razor glide vs. dry stubble warning scrape
 * - Badger brush froth swirl, pressurized water mist spray, warm blow-dryer airflow
 * - Hydraulic chair spin hiss, vintage brass service bell, Polaroid shutter click, salon clock tick
 */
export class BarberAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.dryBus = null;
    this.reverbSend = null;
    this.muted = false;
    this.initialized = false;

    // Continuous tool nodes
    this.clipperOsc1 = null;
    this.clipperOsc2 = null;
    this.clipperGain = null;
    this.clipperFilter = null;

    this.crackleGain = null;
    this.crackleFilter = null;

    this.airGain = null;
    this.airFilter = null;

    this.ambGain = null;
    this.noiseBuffer = null;
    this.clockAccum = 0;
  }

  unlock() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;

    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.72;
    this.master.connect(this.ctx.destination);

    this.dryBus = this.ctx.createGain();
    this.dryBus.gain.value = 0.85;
    this.dryBus.connect(this.master);

    // Synthesize a realistic short tiled Parisian barbershop impulse response (0.65s warm slapback!)
    const convolver = this.ctx.createConvolver();
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * 0.65);
    const ir = this.ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / rate;
        const decay = Math.exp(-t * 6.8);
        // Subtle early reflections off tiled walls
        const early = (i === Math.floor(rate * 0.018) || i === Math.floor(rate * 0.037)) ? 0.55 : 0;
        data[i] = ((Math.random() * 2 - 1) * decay * 0.35 + early) * (ch === 0 ? 1 : 0.96);
      }
    }
    convolver.buffer = ir;
    this.reverbSend = this.ctx.createGain();
    this.reverbSend.gain.value = 0.28;
    this.reverbSend.connect(convolver);
    convolver.connect(this.master);

    // Pre-generate 3s white/pink noise buffer
    const nLen = rate * 3;
    this.noiseBuffer = this.ctx.createBuffer(1, nLen, rate);
    const nData = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < nLen; i++) nData[i] = Math.random() * 2 - 1;

    this._setupContinuousNodes();
    this.initialized = true;
  }

  _setupContinuousNodes() {
    const ctx = this.ctx;

    // 1. Electric Clipper Dual-Harmonic Motor (100Hz + 200Hz electromagnetic buzz!)
    this.clipperOsc1 = ctx.createOscillator();
    this.clipperOsc2 = ctx.createOscillator();
    this.clipperOsc1.type = 'sawtooth';
    this.clipperOsc2.type = 'triangle';
    this.clipperOsc1.frequency.value = 104;
    this.clipperOsc2.frequency.value = 208;

    this.clipperFilter = ctx.createBiquadFilter();
    this.clipperFilter.type = 'bandpass';
    this.clipperFilter.frequency.value = 340;
    this.clipperFilter.Q.value = 1.8;

    this.clipperGain = ctx.createGain();
    this.clipperGain.gain.value = 0.0001;

    this.clipperOsc1.connect(this.clipperFilter);
    this.clipperOsc2.connect(this.clipperFilter);
    this.clipperFilter.connect(this.clipperGain);
    this.clipperGain.connect(this.dryBus);
    this.clipperGain.connect(this.reverbSend);
    this.clipperOsc1.start();
    this.clipperOsc2.start();

    // 2. Fibrous Hair-Shearing Crackle / Foam Glide / Brush Rustle Bus
    const crackleSrc = ctx.createBufferSource();
    crackleSrc.buffer = this.noiseBuffer;
    crackleSrc.loop = true;

    this.crackleFilter = ctx.createBiquadFilter();
    this.crackleFilter.type = 'bandpass';
    this.crackleFilter.frequency.value = 3400;
    this.crackleFilter.Q.value = 1.4;

    this.crackleGain = ctx.createGain();
    this.crackleGain.gain.value = 0.0001;

    crackleSrc.connect(this.crackleFilter);
    this.crackleFilter.connect(this.crackleGain);
    this.crackleGain.connect(this.dryBus);
    this.crackleGain.connect(this.reverbSend);
    crackleSrc.start();

    // 3. Warm Blow-Dryer / Salon Airflow Noise Bus
    const airSrc = ctx.createBufferSource();
    airSrc.buffer = this.noiseBuffer;
    airSrc.loop = true;

    this.airFilter = ctx.createBiquadFilter();
    this.airFilter.type = 'bandpass';
    this.airFilter.frequency.value = 620;
    this.airFilter.Q.value = 0.9;

    this.airGain = ctx.createGain();
    this.airGain.gain.value = 0.0001;

    airSrc.connect(this.airFilter);
    this.airFilter.connect(this.airGain);
    this.airGain.connect(this.dryBus);
    this.airGain.connect(this.reverbSend);
    airSrc.start();

    // 4. Subtle Parisian Afternoon Courtyard Room Tone
    const ambSrc = ctx.createBufferSource();
    ambSrc.buffer = this.noiseBuffer;
    ambSrc.loop = true;
    const ambFilter = ctx.createBiquadFilter();
    ambFilter.type = 'lowpass';
    ambFilter.frequency.value = 280;
    this.ambGain = ctx.createGain();
    this.ambGain.gain.value = 0.022;
    ambSrc.connect(ambFilter);
    ambFilter.connect(this.ambGain);
    this.ambGain.connect(this.master);
    ambSrc.start();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.04);
    }
  }

  /**
   * Drives continuous tool sound modulation every frame based on real cutting physics!
   */
  updateContinuous({ toolId, isApplying, hairsCut, clearedFoam, dryWarn, dt }) {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;

    // Gentle vintage Parisian wall clock tick every 1.0s
    this.clockAccum += dt;
    if (this.clockAccum >= 1.0) {
      this.clockAccum -= 1.0;
      this._playClockTick();
    }

    // Electric Clipper motor hum + load-reactive pitch dip & fibrous hair crackle!
    if (toolId === 'clipper') {
      const targetMotor = isApplying ? 0.145 : 0.022;
      const load = Math.min(1.0, hairsCut / 24.0);
      // Real physics: motor RPM drops slightly under heavy hair load!
      this.clipperOsc1.frequency.setTargetAtTime(106 - load * 15, now, 0.025);
      this.clipperOsc2.frequency.setTargetAtTime(212 - load * 28, now, 0.025);
      this.clipperFilter.frequency.setTargetAtTime(320 + load * 480, now, 0.03);
      this.clipperGain.gain.setTargetAtTime(targetMotor, now, 0.03);

      // Satisfying ASMR cutting crackle proportional to hairs sheared!
      const crackleAmt = isApplying && hairsCut > 0 ? Math.min(0.28, 0.055 + load * 0.22) : 0.0001;
      this.crackleFilter.frequency.setTargetAtTime(3100 + load * 1600, now, 0.02);
      this.crackleFilter.Q.setTargetAtTime(1.5, now, 0.02);
      this.crackleGain.gain.setTargetAtTime(crackleAmt, now, 0.015);
      this.airGain.gain.setTargetAtTime(0.0001, now, 0.06);
      return;
    }

    this.clipperGain.gain.setTargetAtTime(0.0001, now, 0.04);

    if (toolId === 'razor' && isApplying) {
      // Creamy smooth whisper over foam vs. crisp gritty scrape on stubble!
      const isFoamy = clearedFoam > 0.05;
      const freq = dryWarn ? 4800 : isFoamy ? 1350 : 2850;
      const gain = dryWarn ? 0.22 : isFoamy ? 0.11 : hairsCut > 0 ? 0.14 : 0.045;
      this.crackleFilter.frequency.setTargetAtTime(freq, now, 0.025);
      this.crackleFilter.Q.setTargetAtTime(isFoamy ? 0.8 : 2.1, now, 0.025);
      this.crackleGain.gain.setTargetAtTime(gain, now, 0.02);
      this.airGain.gain.setTargetAtTime(0.0001, now, 0.06);
    } else if (toolId === 'brush' && isApplying) {
      // Plush creamy shaving-lather bristle swirl!
      this.crackleFilter.frequency.setTargetAtTime(920, now, 0.04);
      this.crackleFilter.Q.setTargetAtTime(0.7, now, 0.04);
      this.crackleGain.gain.setTargetAtTime(0.11, now, 0.03);
      this.airGain.gain.setTargetAtTime(0.0001, now, 0.06);
    } else if (toolId === 'comb' && isApplying) {
      // Vintage chrome blow-dryer warm smooth airflow + comb teeth glide!
      this.airFilter.frequency.setTargetAtTime(760, now, 0.05);
      this.airGain.gain.setTargetAtTime(0.14, now, 0.05);
      this.crackleFilter.frequency.setTargetAtTime(2100, now, 0.04);
      this.crackleGain.gain.setTargetAtTime(0.03, now, 0.04);
    } else {
      this.crackleGain.gain.setTargetAtTime(0.0001, now, 0.04);
      this.airGain.gain.setTargetAtTime(0.0001, now, 0.06);
    }
  }

  playShearSnip(hairsCut = 10) {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    // Metallic blade slide ring + crisp snip burst
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(2800 + Math.random() * 450, now);
    osc.frequency.exponentialRampToValueAtTime(1150, now + 0.075);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
    osc.connect(g);
    g.connect(this.dryBus);
    g.connect(this.reverbSend);
    osc.start(now);
    osc.stop(now + 0.09);

    // Fibrous hair crunch transient
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 4200;
    filt.Q.value = 1.8;
    const ng = this.ctx.createGain();
    const amp = Math.min(0.24, 0.08 + hairsCut * 0.008);
    ng.gain.setValueAtTime(amp, now);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
    src.connect(filt);
    filt.connect(ng);
    ng.connect(this.dryBus);
    src.start(now, Math.random() * 1.5, 0.08);
  }

  playSprayMist() {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'highpass';
    filt.frequency.setValueAtTime(3200, now);
    filt.frequency.exponentialRampToValueAtTime(1800, now + 0.18);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.21);
    src.connect(filt);
    filt.connect(g);
    g.connect(this.dryBus);
    g.connect(this.reverbSend);
    src.start(now, Math.random(), 0.24);
  }

  playToolClick(pitch = 680) {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.55, now + 0.045);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    osc.connect(g);
    g.connect(this.dryBus);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  playServiceBell() {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    // Rich warm vintage brass bell partials
    const partials = [1180, 2375, 3510, 4820];
    partials.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      g.gain.setValueAtTime(0.16 / (idx + 1), now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 1.65 / (idx * 0.5 + 1));
      osc.connect(g);
      g.connect(this.dryBus);
      g.connect(this.reverbSend);
      osc.start(now);
      osc.stop(now + 1.7);
    });
  }

  playShutterClick() {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    for (const delay of [0, 0.055]) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = delay === 0 ? 2200 : 1450;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.16, now + delay);
      g.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.035);
      src.connect(filt);
      filt.connect(g);
      g.connect(this.dryBus);
      src.start(now + delay, Math.random(), 0.045);
    }
  }

  _playClockTick() {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1450, now);
    osc.frequency.exponentialRampToValueAtTime(380, now + 0.015);
    g.gain.setValueAtTime(0.012, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.02);
    osc.connect(g);
    g.connect(this.reverbSend);
    osc.start(now);
    osc.stop(now + 0.025);
  }
}
