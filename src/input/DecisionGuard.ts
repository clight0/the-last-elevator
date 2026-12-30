/**
 * Prevents simultaneous two-finger decision presses and rapid accidental double-taps.
 */
export class DecisionGuard {
  private activePointerId: number | null = null;
  private cooldownUntil = 0;
  private readonly cooldownMs: number;

  constructor(cooldownMs = 420) {
    this.cooldownMs = cooldownMs;
  }

  public tryAcquire(pointerId: number): boolean {
    const now = performance.now();
    if (now < this.cooldownUntil) return false;
    if (this.activePointerId !== null && this.activePointerId !== pointerId) return false;
    this.activePointerId = pointerId;
    this.cooldownUntil = now + this.cooldownMs;
    return true;
  }

  public release(pointerId: number): void {
    if (this.activePointerId === pointerId) {
      this.activePointerId = null;
    }
  }

  public lock(ms?: number): void {
    this.cooldownUntil = performance.now() + (ms ?? this.cooldownMs);
  }
}
