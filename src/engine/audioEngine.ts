export class ProceduralAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  // Engine synth nodes
  private oscPrimary: OscillatorNode | null = null;
  private oscHarmonic: OscillatorNode | null = null;
  private oscSub: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  // Tire screech nodes
  private screechFilter: BiquadFilterNode | null = null;
  private screechGain: GainNode | null = null;
  private screechChirp: OscillatorNode | null = null;

  // Nitro jet nodes
  private nitroFilter: BiquadFilterNode | null = null;
  private nitroGain: GainNode | null = null;
  private nitroTurbine: OscillatorNode | null = null;

  private muted = false;
  private initialized = false;
  private lastGear = 1;
  private wasNitroActive = false;
  private lastImpactMs = 0;
  private shiftDipTimer = 0;

  public init(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.42;
    master.connect(ctx.destination);
    this.masterGain = master;

    // Soft wave shaper for warm supercar exhaust growl
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i * 2) / 256 - 1;
      curve[i] = ((3 + 12) * x * 20 * (Math.PI / 180)) / (Math.PI + 12 * Math.abs(x));
    }
    shaper.curve = curve;

    // 1. Multi-layered Engine
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 340;
    engineFilter.Q.value = 2.4;

    const engineGain = ctx.createGain();
    engineGain.gain.value = 0.0;

    const oscPrimary = ctx.createOscillator();
    oscPrimary.type = 'sawtooth';
    oscPrimary.frequency.value = 58;

    const oscHarmonic = ctx.createOscillator();
    oscHarmonic.type = 'sawtooth';
    oscHarmonic.frequency.value = 116;

    const oscSub = ctx.createOscillator();
    oscSub.type = 'triangle';
    oscSub.frequency.value = 29;

    const gHarm = ctx.createGain();
    gHarm.gain.value = 0.45;
    const gSub = ctx.createGain();
    gSub.gain.value = 0.65;

    oscPrimary.connect(shaper);
    oscHarmonic.connect(gHarm);
    gHarm.connect(shaper);
    oscSub.connect(gSub);
    gSub.connect(shaper);

    shaper.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(master);

    oscPrimary.start();
    oscHarmonic.start();
    oscSub.start();

    this.oscPrimary = oscPrimary;
    this.oscHarmonic = oscHarmonic;
    this.oscSub = oscSub;
    this.engineFilter = engineFilter;
    this.engineGain = engineGain;

    // Shared white-noise buffer (2 seconds)
    const noiseLen = ctx.sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // 2. Tire Screech
    const screechSrc = ctx.createBufferSource();
    screechSrc.buffer = noiseBuf;
    screechSrc.loop = true;

    const screechFilter = ctx.createBiquadFilter();
    screechFilter.type = 'bandpass';
    screechFilter.frequency.value = 1480;
    screechFilter.Q.value = 6.2;

    const screechChirp = ctx.createOscillator();
    screechChirp.type = 'sine';
    screechChirp.frequency.value = 1360;
    const chirpGain = ctx.createGain();
    chirpGain.gain.value = 0.16;

    const screechGain = ctx.createGain();
    screechGain.gain.value = 0;

    screechSrc.connect(screechFilter);
    screechFilter.connect(screechGain);
    screechChirp.connect(chirpGain);
    chirpGain.connect(screechGain);
    screechGain.connect(master);

    screechSrc.start();
    screechChirp.start();
    this.screechFilter = screechFilter;
    this.screechGain = screechGain;
    this.screechChirp = screechChirp;

    // 3. Nitro Jet Whoosh & Turbine
    const nitroSrc = ctx.createBufferSource();
    nitroSrc.buffer = noiseBuf;
    nitroSrc.loop = true;

    const nitroFilter = ctx.createBiquadFilter();
    nitroFilter.type = 'bandpass';
    nitroFilter.frequency.value = 620;
    nitroFilter.Q.value = 1.4;

    const nitroTurbine = ctx.createOscillator();
    nitroTurbine.type = 'sawtooth';
    nitroTurbine.frequency.value = 220;
    const turbGain = ctx.createGain();
    turbGain.gain.value = 0.18;

    const nitroGain = ctx.createGain();
    nitroGain.gain.value = 0;

    nitroSrc.connect(nitroFilter);
    nitroFilter.connect(nitroGain);
    nitroTurbine.connect(turbGain);
    turbGain.connect(nitroGain);
    nitroGain.connect(master);

    nitroSrc.start();
    nitroTurbine.start();
    this.nitroFilter = nitroFilter;
    this.nitroGain = nitroGain;
    this.nitroTurbine = nitroTurbine;

    this.initialized = true;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setPaused(paused: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    if (paused) {
      this.masterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
    } else if (!this.muted) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      this.masterGain.gain.setTargetAtTime(0.42, this.ctx.currentTime, 0.06);
    }
  }

  public update(params: {
    active: boolean;
    rpmNormalized: number;
    gear: number;
    throttle: number;
    slipAngleRad: number;
    isDrifting: boolean;
    speedKmh: number;
    isNitroActive: boolean;
    dt: number;
  }): void {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;

    if (!params.active) {
      this.engineGain?.gain.setTargetAtTime(0, now, 0.08);
      this.screechGain?.gain.setTargetAtTime(0, now, 0.06);
      this.nitroGain?.gain.setTargetAtTime(0, now, 0.06);
      return;
    }

    // Gear-shift transient dip for authentic dual-clutch shift pop
    if (params.gear !== this.lastGear) {
      if (params.gear > this.lastGear) {
        this.shiftDipTimer = 0.09;
      }
      this.lastGear = params.gear;
    }
    this.shiftDipTimer = Math.max(0, this.shiftDipTimer - params.dt);

    const rpm = params.rpmNormalized;
    const shiftMult = this.shiftDipTimer > 0 ? 0.86 : 1.0;
    const baseFreq = (48 + rpm * 138 + (params.isNitroActive ? 24 : 0)) * shiftMult;

    this.oscPrimary?.frequency.setTargetAtTime(baseFreq, now, 0.03);
    this.oscHarmonic?.frequency.setTargetAtTime(baseFreq * 1.5, now, 0.03);
    this.oscSub?.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.03);

    const filterCutoff = 320 + rpm * 1950 + params.throttle * 650 + (params.isNitroActive ? 500 : 0);
    this.engineFilter?.frequency.setTargetAtTime(filterCutoff, now, 0.04);

    const engVol = 0.14 + params.throttle * 0.14 + rpm * 0.08;
    this.engineGain?.gain.setTargetAtTime(engVol, now, 0.05);

    // Tire Screech modulated by slip angle & speed
    const slipFactor = params.speedKmh > 25 ? Math.min(1, Math.max(0, (params.slipAngleRad - 0.12) * 2.4)) : 0;
    const driftVol = params.isDrifting ? Math.max(0.18, slipFactor * 0.36) : slipFactor * 0.25;
    this.screechGain?.gain.setTargetAtTime(driftVol, now, 0.04);
    this.screechFilter?.frequency.setTargetAtTime(1280 + slipFactor * 620, now, 0.05);
    this.screechChirp?.frequency.setTargetAtTime(1240 + slipFactor * 420, now, 0.05);

    // Nitro Ignition & Sustained Roar
    if (params.isNitroActive && !this.wasNitroActive) {
      this.playNitroIgnition();
    }
    this.wasNitroActive = params.isNitroActive;

    if (params.isNitroActive) {
      this.nitroGain?.gain.setTargetAtTime(0.32, now, 0.05);
      this.nitroFilter?.frequency.setTargetAtTime(980 + (params.speedKmh / 320) * 700, now, 0.08);
      this.nitroTurbine?.frequency.setTargetAtTime(280 + (params.speedKmh / 320) * 240, now, 0.08);
    } else {
      this.nitroGain?.gain.setTargetAtTime(0, now, 0.09);
    }
  }

  private playNitroIgnition(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.24);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  public playImpact(intensity01: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const nowMs = performance.now();
    if (nowMs - this.lastImpactMs < 110) return;
    this.lastImpactMs = nowMs;

    const now = this.ctx.currentTime;
    const amp = Math.min(0.55, 0.14 + intensity01 * 0.4);

    // Low chassis thud
    const thud = this.ctx.createOscillator();
    const thudGain = this.ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(145, now);
    thud.frequency.exponentialRampToValueAtTime(38, now + 0.16);
    thudGain.gain.setValueAtTime(amp, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    thud.connect(thudGain);
    thudGain.connect(this.masterGain);
    thud.start(now);
    thud.stop(now + 0.2);

    // Metallic scrape harmonic
    const clang = this.ctx.createOscillator();
    const clangGain = this.ctx.createGain();
    clang.type = 'square';
    clang.frequency.setValueAtTime(420 + Math.random() * 180, now);
    clang.frequency.exponentialRampToValueAtTime(160, now + 0.12);
    clangGain.gain.setValueAtTime(amp * 0.32, now);
    clangGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    clang.connect(clangGain);
    clangGain.connect(this.masterGain);
    clang.start(now);
    clang.stop(now + 0.15);
  }

  public playCountdownTone(isGo: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const freqs = isGo ? [523.25, 783.99] : [440];
    const dur = isGo ? 0.38 : 0.18;

    for (const f of freqs) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = isGo ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, now);
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
  }
}
