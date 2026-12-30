export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private humOsc: OscillatorNode | null = null;
  private humGain: GainNode | null = null;
  private buzzOsc: OscillatorNode | null = null;
  private buzzGain: GainNode | null = null;

  // Continuous procedural horror soundtrack nodes
  private musicActive = false;
  private musicDroneA: OscillatorNode | null = null;
  private musicDroneB: OscillatorNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private musicGain: GainNode | null = null;
  private musicLfo: OscillatorNode | null = null;
  private nextChimeAt = 0;
  private nextPulseAt = 0;

  private unlocked = false;
  private muted = false;
  private unlockListenersBound = false;

  constructor(initialMuted = false) {
    this.muted = initialMuted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.80, this.ctx.currentTime, 0.03);
    }
  }

  public toggleMuted(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public bindUnlockHandlers(): void {
    if (this.unlockListenersBound || typeof window === 'undefined') return;
    this.unlockListenersBound = true;

    const unlock = (): void => {
      this.unlock();
      if (this.unlocked) {
        window.removeEventListener('pointerdown', unlock, true);
        window.removeEventListener('click', unlock, true);
        window.removeEventListener('keydown', unlock, true);
      }
    };

    window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
    window.addEventListener('click', unlock, { capture: true, passive: true });
    window.addEventListener('keydown', unlock, { capture: true, passive: true });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
    });
  }

  public unlock(): void {
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 0.80;
        this.masterGain.connect(this.ctx.destination);
      }

      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }

      if (!this.unlocked) {
        const buffer = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
        const src = this.ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(this.ctx.destination);
        src.start(0);
        this.unlocked = true;
      }
    } catch {
      // Ignore restricted audio contexts
    }
  }

  private ready(): AudioContext | null {
    if (this.muted || !this.ctx || !this.masterGain) return null;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0
  ): void {
    const ctx = this.ready();
    if (!ctx || !this.masterGain) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, t);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(18, freqEnd), t + duration);
    }
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(volume, t + Math.min(0.015, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  private noiseBurst(duration: number, filterFreq: number, volume: number, delay = 0, q = 1.4): void {
    const ctx = this.ready();
    if (!ctx || !this.masterGain) return;
    const sampleCount = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = q;

    const gain = ctx.createGain();
    const t = ctx.currentTime + delay;
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(t);
    src.stop(t + duration + 0.02);
  }

  private createDistortionCurve(amount = 65): Float32Array<ArrayBuffer> {
    const samples = 256;
    const curve = new Float32Array(new ArrayBuffer(samples * 4));
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  /**
   * Continuous generative procedural horror soundtrack:
   * - Beating minor-second bowed sub-bass drone (D1 36.71Hz + Eb1 38.89Hz) through LFO-swept lowpass
   * - Periodic dissonant waterphone / tritone / minor-9th bowed-metal swells scheduled via ctx.currentTime
   */
  public setHorrorMusicState(active: boolean, tension = 0.3): void {
    this.musicActive = active;
    if (!this.ctx || !this.masterGain) return;
    try {
      const now = this.ctx.currentTime;
      if (active && !this.musicDroneA) {
        this.musicDroneA = this.ctx.createOscillator();
        this.musicDroneB = this.ctx.createOscillator();
        this.musicFilter = this.ctx.createBiquadFilter();
        this.musicGain = this.ctx.createGain();
        this.musicLfo = this.ctx.createOscillator();
        const lfoDepth = this.ctx.createGain();

        this.musicDroneA.type = 'sawtooth';
        this.musicDroneA.frequency.value = 36.71; // D1
        this.musicDroneB.type = 'triangle';
        this.musicDroneB.frequency.value = 38.89; // Eb1 (unsettling beating minor 2nd!)

        this.musicFilter.type = 'lowpass';
        this.musicFilter.frequency.value = 120;
        this.musicFilter.Q.value = 4.2;

        this.musicLfo.type = 'sine';
        this.musicLfo.frequency.value = 0.14;
        lfoDepth.gain.value = 65;
        this.musicLfo.connect(lfoDepth);
        lfoDepth.connect(this.musicFilter.frequency);

        this.musicGain.gain.value = 0.0001;

        this.musicDroneA.connect(this.musicFilter);
        this.musicDroneB.connect(this.musicFilter);
        this.musicFilter.connect(this.musicGain);
        this.musicGain.connect(this.masterGain);

        this.musicDroneA.start();
        this.musicDroneB.start();
        this.musicLfo.start();
        this.nextChimeAt = now + 1.4;
        this.nextPulseAt = now + 0.9;
      }

      if (this.musicGain && this.musicFilter) {
        const clampedT = Math.max(0, Math.min(1, tension));
        const targetGain = active ? 0.045 + clampedT * 0.04 : 0.0001;
        this.musicGain.gain.setTargetAtTime(targetGain, now, active ? 0.45 : 0.18);
        this.musicFilter.frequency.setTargetAtTime(95 + clampedT * 125, now, 0.35);
      }

      if (!active || this.muted) return;

      // Schedule generative dissonant bowed-metal / waterphone harmonic clusters
      if (now >= this.nextChimeAt) {
        const interval = 4.6 - Math.min(1, tension) * 2.2 + Math.random() * 0.8;
        this.nextChimeAt = now + interval;
        this.playEerieBowedCluster(tension);
      }

      // Low muffled industrial distant thump
      if (now >= this.nextPulseAt) {
        this.nextPulseAt = now + (3.2 - Math.min(1, tension) * 1.1) + Math.random() * 0.7;
        this.tone(44, 24, 0.55, 'sine', 0.042 + tension * 0.032, 0);
      }
    } catch {
      // Ignore
    }
  }

  private playEerieBowedCluster(tension: number): void {
    const ctx = this.ready();
    if (!ctx || !this.masterGain || !this.musicActive) return;
    const basePool = [146.83, 155.56, 207.65, 293.66, 311.13, 415.30]; // D / Eb / Ab (tritone & minor 9th)
    const root = basePool[Math.floor(Math.random() * basePool.length)];
    const freqs = [root, root * 1.414]; // eerie tritone bow
    const now = ctx.currentTime;
    const dur = 2.4 + Math.random() * 1.4;

    for (const f of freqs) {
      const osc = ctx.createOscillator();
      const filt = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = Math.random() > 0.5 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * (Math.random() > 0.5 ? 0.96 : 1.04), now + dur);

      filt.type = 'bandpass';
      filt.frequency.value = f * 1.2;
      filt.Q.value = 6.0;

      const peak = 0.02 + tension * 0.024;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peak, now + dur * 0.35);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(filt);
      filt.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + dur + 0.05);
    }
  }

  public setHumActive(active: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    try {
      if (active && !this.humOsc) {
        this.humOsc = this.ctx.createOscillator();
        this.humGain = this.ctx.createGain();
        this.humOsc.type = 'sawtooth';
        this.humOsc.frequency.value = 50;
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 115;
        this.humGain.gain.value = 0.0001;
        this.humOsc.connect(lp);
        lp.connect(this.humGain);
        this.humGain.connect(this.masterGain);
        this.humOsc.start();
      }
      if (this.humGain) {
        this.humGain.gain.setTargetAtTime(active ? 0.036 : 0.0001, this.ctx.currentTime, 0.22);
      }
    } catch {
      // Ignore
    }
  }

  /** Subtle 120Hz electrical ballast hum while corridor doors are open */
  public setFluorescentBuzz(intensity: number): void {
    if (!this.ctx || !this.masterGain) return;
    try {
      if (intensity > 0.01 && !this.buzzOsc) {
        this.buzzOsc = this.ctx.createOscillator();
        this.buzzGain = this.ctx.createGain();
        this.buzzOsc.type = 'sawtooth';
        this.buzzOsc.frequency.value = 120;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 240;
        bp.Q.value = 3.0;
        this.buzzGain.gain.value = 0.0001;
        this.buzzOsc.connect(bp);
        bp.connect(this.buzzGain);
        this.buzzGain.connect(this.masterGain);
        this.buzzOsc.start();
      }
      if (this.buzzGain) {
        const vol = Math.max(0.0001, Math.min(0.022, intensity * 0.016));
        this.buzzGain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.06);
      }
    } catch {
      // Ignore
    }
  }

  public playLampFlicker(blackout: boolean): void {
    if (blackout) {
      this.noiseBurst(0.11, 1400, 0.14, 0, 2.2);
      this.tone(180, 62, 0.09, 'square', 0.05);
    } else {
      this.noiseBurst(0.08, 2200, 0.09, 0, 2.6);
      this.tone(120, 140, 0.07, 'sawtooth', 0.03);
    }
  }

  public playDing(): void {
    this.tone(1046, 1042, 0.72, 'sine', 0.15);
    this.tone(2092, 2080, 0.45, 'triangle', 0.05);
  }

  public playDoorOpen(fast = false): void {
    this.noiseBurst(fast ? 0.36 : 0.56, fast ? 360 : 280, fast ? 0.12 : 0.09);
    this.tone(fast ? 112 : 90, 64, fast ? 0.32 : 0.48, 'sawtooth', 0.045);
  }

  public playButtonPress(): void {
    this.noiseBurst(0.03, 1800, 0.14);
    this.tone(420, 180, 0.045, 'square', 0.06);
  }

  public playFutileButtonClick(): void {
    this.noiseBurst(0.025, 2400, 0.1);
    this.tone(280, 190, 0.035, 'triangle', 0.05);
  }

  public playDoorClose(): void {
    this.noiseBurst(0.32, 340, 0.16);
    this.tone(116, 46, 0.28, 'triangle', 0.12);
    this.tone(62, 36, 0.16, 'sine', 0.16, 0.22);
  }

  public playSpatialFootstep(distanceProgress: number, heavy = false, wet = true): void {
    const prox = Math.max(0.18, Math.min(1, 0.2 + distanceProgress * 0.85));
    const cutoff = wet ? 420 + prox * 680 : 180 + prox * 320;
    this.noiseBurst(heavy ? 0.13 : 0.075, heavy ? 190 : cutoff, (heavy ? 0.14 : 0.075) * prox);
    this.tone(heavy ? 92 : 138, 42, heavy ? 0.11 : 0.06, 'sine', (heavy ? 0.11 : 0.055) * prox);
  }

  public playHeartbeatPulse(urgent: boolean): void {
    const vol = urgent ? 0.2 : 0.11;
    this.tone(58, 34, 0.16, 'sine', vol, 0);
    this.tone(50, 30, 0.2, 'sine', vol * 0.82, 0.18);
  }

  public playBoardStep(): void {
    this.playSpatialFootstep(0.95, false, true);
    this.tone(587.33, 587.33, 0.16, 'sine', 0.075, 0.03);
    this.tone(783.99, 783.99, 0.22, 'sine', 0.07, 0.11);
  }

  public playCeilingCrash(): void {
    this.noiseBurst(0.42, 165, 0.36, 0, 0.8);
    this.tone(110, 26, 0.38, 'sawtooth', 0.24);
    this.noiseBurst(0.28, 720, 0.18, 0.09);
  }

  public playChainsawRev(): void {
    this.tone(74, 148, 0.56, 'sawtooth', 0.16);
    this.tone(112, 66, 0.48, 'square', 0.09, 0.44);
    this.noiseBurst(0.95, 560, 0.16);
  }

  public playDoorBreachSmash(): void {
    this.noiseBurst(0.28, 210, 0.36, 0, 0.9);
    this.tone(130, 32, 0.3, 'sawtooth', 0.22);
  }

  public playSideDoorCreak(): void {
    this.tone(240, 168, 0.34, 'triangle', 0.07);
    this.noiseBurst(0.22, 680, 0.06);
  }

  public playDoorPound(): void {
    this.noiseBurst(0.18, 120, 0.32);
    this.tone(92, 28, 0.24, 'square', 0.18);
    this.noiseBurst(0.16, 130, 0.28, 0.2);
    this.tone(84, 26, 0.22, 'sawtooth', 0.15, 0.2);
  }

  /** Multi-layered violent horror jumpscare shriek + chest-slamming sub drop */
  public playJumpscareScream(): void {
    const ctx = this.ready();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    // 1. Sub-bass chest slam
    this.tone(125, 22, 0.48, 'sine', 0.46, 0);

    // 2. Tearing noise impact layers
    this.noiseBurst(0.42, 1700, 0.38, 0, 0.7);
    this.noiseBurst(0.95, 380, 0.28, 0.04, 0.9);

    // 3. Three FM-growl modulated dissonant shrieks through WaveShaper overdrive
    const shaper = ctx.createWaveShaper();
    shaper.curve = this.createDistortionCurve(70);
    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.value = 1150;
    formant.Q.value = 1.6;
    const outGain = ctx.createGain();
    outGain.gain.setValueAtTime(0.0001, now);
    outGain.gain.linearRampToValueAtTime(0.32, now + 0.015);
    outGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);

    shaper.connect(formant);
    formant.connect(outGain);
    outGain.connect(this.masterGain);

    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    mod.frequency.value = 38;
    modGain.gain.value = 140;
    mod.connect(modGain);

    const tracks: Array<[number, number, number, OscillatorType]> = [
      [640, 1480, 360, 'sawtooth'],
      [930, 1820, 490, 'square'],
      [1310, 960, 580, 'sawtooth']
    ];
    for (const [f0, f1, f2, type] of tracks) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(f0, now);
      osc.frequency.exponentialRampToValueAtTime(f1, now + 0.18);
      osc.frequency.exponentialRampToValueAtTime(f2, now + 1.12);
      modGain.connect(osc.frequency);
      osc.connect(shaper);
      osc.start(now);
      osc.stop(now + 1.18);
    }
    mod.start(now);
    mod.stop(now + 1.18);
  }

  public playUiClick(): void {
    this.tone(720, 520, 0.04, 'triangle', 0.045);
  }
}
