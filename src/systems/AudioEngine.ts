export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private humOsc: OscillatorNode | null = null;
  private humGain: GainNode | null = null;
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
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.03);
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
        this.masterGain.gain.value = this.muted ? 0 : 0.72;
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
      // Gracefully ignore restricted audio contexts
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
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + duration);
    }
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(volume, t + Math.min(0.015, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  private noiseBurst(duration: number, filterFreq: number, volume: number, delay = 0): void {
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
    filter.Q.value = 1.4;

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
        this.humOsc.frequency.value = 52;
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 110;
        this.humGain.gain.value = 0.0001;
        this.humOsc.connect(lp);
        lp.connect(this.humGain);
        this.humGain.connect(this.masterGain);
        this.humOsc.start();
      }
      if (this.humGain) {
        this.humGain.gain.setTargetAtTime(active ? 0.032 : 0.0001, this.ctx.currentTime, 0.25);
      }
    } catch {
      // Ignore audio errors
    }
  }

  public playDing(): void {
    this.tone(1046, 1042, 0.72, 'sine', 0.16);
    this.tone(2092, 2080, 0.45, 'triangle', 0.06);
  }

  public playDoorOpen(): void {
    this.noiseBurst(0.55, 290, 0.09);
    this.tone(92, 68, 0.48, 'sawtooth', 0.045);
  }

  public playDoorClose(): void {
    this.noiseBurst(0.32, 340, 0.16);
    this.tone(116, 46, 0.28, 'triangle', 0.12);
    this.tone(62, 36, 0.14, 'sine', 0.15, 0.22);
  }

  public playFootstep(heavy = false): void {
    this.noiseBurst(heavy ? 0.12 : 0.07, heavy ? 170 : 320, heavy ? 0.11 : 0.055);
    this.tone(heavy ? 88 : 130, 42, heavy ? 0.1 : 0.06, 'sine', heavy ? 0.085 : 0.04);
  }

  public playBoardStep(): void {
    this.playFootstep(false);
    this.tone(587.33, 587.33, 0.16, 'sine', 0.075, 0.03);
    this.tone(783.99, 783.99, 0.22, 'sine', 0.07, 0.11);
  }

  public playNeckSnap(): void {
    this.noiseBurst(0.06, 1950, 0.24);
    this.tone(360, 82, 0.11, 'square', 0.08);
    this.noiseBurst(0.05, 1450, 0.18, 0.08);
  }

  public playChainsawRev(): void {
    this.tone(72, 138, 0.52, 'sawtooth', 0.14);
    this.tone(108, 66, 0.45, 'square', 0.08, 0.45);
    this.noiseBurst(0.9, 540, 0.14);
  }

  public playDoorBreachSmash(): void {
    this.noiseBurst(0.24, 210, 0.3);
    this.tone(125, 34, 0.28, 'sawtooth', 0.18);
  }

  public playSideDoorCreak(): void {
    this.tone(240, 175, 0.32, 'triangle', 0.06);
    this.noiseBurst(0.2, 650, 0.05);
  }

  public playDoorPound(): void {
    this.noiseBurst(0.18, 120, 0.28);
    this.tone(92, 28, 0.24, 'square', 0.16);
    this.noiseBurst(0.16, 130, 0.24, 0.2);
    this.tone(84, 26, 0.22, 'sawtooth', 0.14, 0.2);
  }

  /** Deep atmospheric dread confrontation instead of a harsh loud screech */
  public playDreadConfrontation(): void {
    this.tone(62, 34, 1.35, 'sawtooth', 0.22);
    this.tone(93, 41, 1.25, 'triangle', 0.18);
    this.tone(58, 30, 0.22, 'sine', 0.26, 0.0);
    this.tone(52, 28, 0.28, 'sine', 0.24, 0.32);
    this.noiseBurst(0.85, 280, 0.12);
  }

  public playUiClick(): void {
    this.tone(720, 520, 0.04, 'triangle', 0.045);
  }
}
