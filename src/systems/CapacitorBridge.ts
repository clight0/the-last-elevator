import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';

export class CapacitorBridge {
  private backHandler: (() => void) | null = null;
  private bound = false;

  public bindBackButton(handler: () => void): void {
    this.backHandler = handler;
    if (this.bound) return;
    this.bound = true;

    try {
      if (Capacitor.isNativePlatform()) {
        void App.addListener('backButton', () => {
          this.backHandler?.();
        });
      }
    } catch {
      // Safe no-op in plain browser environments
    }

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.backHandler?.();
      }
    });
  }

  public async exitApp(): Promise<void> {
    try {
      if (Capacitor.isNativePlatform()) {
        await App.exitApp();
        return;
      }
    } catch {
      // Safe no-op
    }
    window.close();
  }
}
