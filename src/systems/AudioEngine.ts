export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private humOsc: OscillatorNode | null = null;
  private humGain: GainNode | null = null;
  private buzzOsc: OscillatorNode | null = null;
  private buzzGain: GainNode | null = null;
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
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.78, this.ctx.currentTime, 0.03);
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
        this.masterGain.gain.value = this.muted ? 0 : 0.78;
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

  public playNeckSnap(): void {
    this.noiseBurst(0.06, 2100, 0.26);
    this.tone(380, 74, 0.12, 'square', 0.1);
    this.noiseBurst(0.05, 1450, 0.2, 0.07);
  }

  public playCeilingCrash(): void {
    this.noiseBurst(0.42, 165, 0.34, 0, 0.8);
    this.tone(110, 26, 0.38, 'sawtooth', 0.24);
    this.noiseBurst(0.28, 720, 0.18, 0.09);
  }

  public playChainsawRev(): void {
    this.tone(74, 148, 0.56, 'sawtooth', 0.16);
    this.tone(112, 66, 0.48, 'square', 0.09, 0.44);
    this.noiseBurst(0.95, 560, 0.16);
  }

  public playDoorBreachSmash(): void {
    this.noiseBurst(0.28, 210, 0.34, 0, 0.9);
    this.tone(130, 32, 0.3, 'sawtooth', 0.2);
  }

  public playSideDoorCreak(): void {
    this.tone(240, 168, 0.34, 'triangle', 0.07);
    this.noiseBurst(0.22, 680, 0.06);
  }

  public playDoorPound(): void {
    this.noiseBurst(0.18, 120, 0.3);
    this.tone(92, 28, 0.24, 'square', 0.18);
    this.noiseBurst(0.16, 130, 0.26, 0.2);
    this.tone(84, 26, 0.22, 'sawtooth', 0.15, 0.2);
  }

  /** Deep atmospheric frozen dread drone when a monster gets inside */
  public playDreadConfrontation(): void {
    this.tone(58, 32, 1.55, 'sawtooth', 0.24);
    this.tone(87, 38, 1.45, 'triangle', 0.2);
    this.tone(56, 28, 0.24, 'sine', 0.28, 0.0);
    this.tone(48, 26, 0.32, 'sine', 0.26, 0.34);
    this.noiseBurst(0.95, 260, 0.14);
  }

  public playUiClick(): void {
    this.tone(720, 520, 0.04, 'triangle', 0.045);
  }
}
