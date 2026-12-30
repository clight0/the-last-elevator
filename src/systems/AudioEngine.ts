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
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
        // Silent 1-sample buffer unlocks audio playback reliably on iOS Safari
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
        this.humOsc.frequency.value = 54;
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

  public playDoorClose(urgent = false): void {
    if (urgent) {
      this.noiseBurst(0.28, 420, 0.18);
      this.tone(140, 44, 0.22, 'square', 0.11);
      this.tone(68, 36, 0.14, 'triangle', 0.18, 0.18);
    } else {
      this.noiseBurst(0.42, 240, 0.1);
      this.tone(86, 48, 0.34, 'triangle', 0.09);
      this.tone(58, 40, 0.12, 'sine', 0.14, 0.32);
    }
  }

  public playFootstep(heavy = false): void {
    this.noiseBurst(heavy ? 0.12 : 0.07, heavy ? 170 : 320, heavy ? 0.11 : 0.06);
    this.tone(heavy ? 88 : 130, 42, heavy ? 0.1 : 0.06, 'sine', heavy ? 0.09 : 0.04);
  }

  public playGhostDoubleStep(): void {
    this.playFootstep(false);
    this.tone(220, 145, 0.07, 'triangle', 0.05, 0.085);
    this.tone(260, 160, 0.08, 'triangle', 0.05, 0.18);
  }

  public playUvToggle(on: boolean): void {
    this.tone(on ? 520 : 420, on ? 960 : 280, 0.08, 'sine', 0.06);
  }

  public playAnomalyPing(): void {
    this.tone(620, 880, 0.12, 'triangle', 0.1);
    this.tone(440, 415, 0.18, 'sawtooth', 0.05, 0.09);
  }

  public playDoorPound(): void {
    this.noiseBurst(0.18, 120, 0.28);
    this.tone(92, 28, 0.24, 'square', 0.16);
    this.noiseBurst(0.16, 130, 0.24, 0.2);
    this.tone(84, 26, 0.22, 'sawtooth', 0.14, 0.2);
  }

  public playAmbushAlarm(): void {
    this.noiseBurst(0.32, 680, 0.2);
    this.tone(190, 96, 0.28, 'sawtooth', 0.15);
    this.tone(740, 520, 0.18, 'square', 0.08, 0.05);
    this.tone(690, 480, 0.18, 'square', 0.08, 0.22);
  }

  public playRescueChime(): void {
    this.tone(523.25, 523.25, 0.18, 'sine', 0.1);
    this.tone(659.25, 659.25, 0.24, 'sine', 0.1, 0.11);
  }

  public playJumpscare(): void {
    this.noiseBurst(0.75, 1100, 0.34);
    this.tone(110, 48, 0.72, 'sawtooth', 0.22);
    this.tone(640, 185, 0.65, 'square', 0.18);
    this.tone(925, 310, 0.55, 'sawtooth', 0.14, 0.04);
  }

  public playUiClick(): void {
    this.tone(720, 520, 0.04, 'triangle', 0.045);
  }
}
