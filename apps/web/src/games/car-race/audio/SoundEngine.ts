export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private tireGain: GainNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private sirenActive = false;

  private muted = false;
  private initialized = false;
  private disposed = false;

  unlock(): void {
    if (this.disposed || this.initialized || typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.35;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Engine synth (sawtooth + sub triangle through lowpass)
      const engFilter = ctx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 260;
      engFilter.Q.value = 2.2;

      const engGain = ctx.createGain();
      engGain.gain.value = 0.04;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 55;

      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 110;

      osc1.connect(engFilter);
      osc2.connect(engFilter);
      engFilter.connect(engGain);
      engGain.connect(master);

      osc1.start();
      osc2.start();

      this.engineOsc = osc1;
      this.engineSubOsc = osc2;
      this.engineFilter = engFilter;
      this.engineGain = engGain;

      // Shared white-noise buffer for tire screech & crash impacts
      const bufferSize = ctx.sampleRate * 1.5;
      const noiseBuf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = noiseBuf;

      // Continuous tire screech loop
      const tireSrc = ctx.createBufferSource();
      tireSrc.buffer = noiseBuf;
      tireSrc.loop = true;

      const tFilter = ctx.createBiquadFilter();
      tFilter.type = 'bandpass';
      tFilter.frequency.value = 1350;
      tFilter.Q.value = 6.5;

      const tGain = ctx.createGain();
      tGain.gain.value = 0;

      tireSrc.connect(tFilter);
      tFilter.connect(tGain);
      tGain.connect(master);
      tireSrc.start();

      this.tireFilter = tFilter;
      this.tireGain = tGain;

      // Police siren oscillator
      const sOsc = ctx.createOscillator();
      sOsc.type = 'triangle';
      sOsc.frequency.value = 660;
      const sGain = ctx.createGain();
      sGain.gain.value = 0;
      sOsc.connect(sGain);
      sGain.connect(master);
      sOsc.start();
      this.sirenOsc = sOsc;
      this.sirenGain = sGain;

      this.initialized = true;
    } catch {
      // Ignore Web Audio errors on restricted devices
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        muted ? 0 : 0.35,
        this.ctx.currentTime,
        0.04
      );
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  update(
    speedRatio: number,
    gear: number,
    throttle: boolean,
    boosting: boolean,
    slipIntensity: number,
    wrecked = false
  ): void {
    if (!this.initialized || !this.ctx) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    const now = this.ctx.currentTime;
    const gearFactor = ((speedRatio * 6) % 1) * 0.55 + (gear - 1) * 0.14;
    const rpmNorm = wrecked ? 0 : Math.min(1.25, 0.22 + speedRatio * 0.72 + gearFactor * 0.25);

    const baseFreq = wrecked
      ? 28
      : 48 + rpmNorm * 145 + (boosting ? 34 : 0);

    if (this.engineOsc && this.engineSubOsc && this.engineFilter && this.engineGain) {
      this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.05);
      this.engineSubOsc.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.05);
      this.engineFilter.frequency.setTargetAtTime(
        wrecked ? 120 : 220 + rpmNorm * 950 + (throttle ? 260 : 0),
        now,
        0.06
      );
      this.engineGain.gain.setTargetAtTime(
        wrecked ? 0.01 : throttle ? 0.16 : 0.06,
        now,
        0.06
      );
    }

    if (this.tireGain && this.tireFilter) {
      const screech = wrecked ? 0 : Math.max(0, Math.min(1, slipIntensity));
      this.tireGain.gain.setTargetAtTime(screech * 0.14, now, 0.04);
      this.tireFilter.frequency.setTargetAtTime(1100 + screech * 700, now, 0.05);
    }

    if (this.sirenOsc && this.sirenGain) {
      if (this.sirenActive && !wrecked) {
        const wail = 660 + Math.sin(now * 5.2) * 190;
        this.sirenOsc.frequency.setTargetAtTime(wail, now, 0.03);
        this.sirenGain.gain.setTargetAtTime(0.055, now, 0.06);
      } else {
        this.sirenGain.gain.setTargetAtTime(0, now, 0.08);
      }
    }
  }

  setSiren(active: boolean): void {
    this.sirenActive = active;
  }

  playImpact(forceNorm: number): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const intensity = Math.max(0.1, Math.min(1, forceNorm));
    const now = this.ctx.currentTime;

    // Low-end thud
    const thudOsc = this.ctx.createOscillator();
    const thudGain = this.ctx.createGain();
    thudOsc.type = 'sine';
    thudOsc.frequency.setValueAtTime(115 * (0.8 + intensity * 0.4), now);
    thudOsc.frequency.exponentialRampToValueAtTime(32, now + 0.18);
    thudGain.gain.setValueAtTime(0.45 * intensity, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    thudOsc.connect(thudGain);
    thudGain.connect(this.masterGain);
    thudOsc.start(now);
    thudOsc.stop(now + 0.23);

    // Metallic crunch burst
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 900 + intensity * 900;
      filter.Q.value = 1.2;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.32 * intensity, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      src.start(now);
      src.stop(now + 0.25);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    try {
      this.engineOsc?.stop();
      this.engineSubOsc?.stop();
      this.sirenOsc?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore audio teardown errors
    }
  }
}
