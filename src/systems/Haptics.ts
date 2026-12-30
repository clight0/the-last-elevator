export class Haptics {
  private enabled: boolean;

  constructor(initialEnabled = true) {
    this.enabled = initialEnabled;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  public toggle(): boolean {
    this.enabled = !this.enabled;
    return this.enabled;
  }

  private vibrate(pattern: number | number[]): void {
    if (!this.enabled) return;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch {
      // Safe fallback when vibration API is blocked or unsupported
    }
  }

  /** Short solid thud when elevator doors shut */
  public doorClose(): void {
    this.vibrate([38, 22, 48]);
  }

  /** Pulse-like double vibration on anomaly/monster detection */
  public anomalyDetected(): void {
    this.vibrate([45, 70, 55]);
  }

  /** Strong vibration on error or jumpscare */
  public errorOrJumpscare(): void {
    this.vibrate([110, 35, 160, 35, 260]);
  }

  /** Monster pounding on shut wired glass */
  public doorPound(): void {
    this.vibrate([75, 45, 95]);
  }

  public rescue(): void {
    this.vibrate(25);
  }

  public tap(): void {
    this.vibrate(12);
  }
}
