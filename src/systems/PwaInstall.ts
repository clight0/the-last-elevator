import { Capacitor } from '@capacitor/core';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export class PwaInstall {
  private deferredPrompt: BeforeInstallPromptEvent | null = null;
  private installed = false;
  private listeners = new Set<() => void>();

  constructor() {
    this.installed = this.checkAlreadyInstalled();

    if (typeof window !== 'undefined') {
      window.addEventListener('beforeinstallprompt', (event) => {
        event.preventDefault();
        this.deferredPrompt = event as BeforeInstallPromptEvent;
        this.emit();
      });

      window.addEventListener('appinstalled', () => {
        this.installed = true;
        this.deferredPrompt = null;
        this.emit();
      });
    }
  }

  private checkAlreadyInstalled(): boolean {
    if (typeof window === 'undefined') return true;
    try {
      if (Capacitor.isNativePlatform()) return true;
    } catch {
      // ignore
    }
    const standaloneQuery = window.matchMedia?.('(display-mode: standalone)').matches ?? false;
    const iosStandalone = (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    return standaloneQuery || iosStandalone;
  }

  public isNativeApp(): boolean {
    try {
      return Capacitor.isNativePlatform();
    } catch {
      return false;
    }
  }

  public isIosManualInstall(): boolean {
    if (this.installed || this.deferredPrompt) return false;
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent.toLowerCase();
    const isIos = /iphone|ipad|ipod/.test(ua);
    const isSafari = /safari/.test(ua) && !/crios|fxios|edgios/.test(ua);
    return isIos && isSafari;
  }

  public canShowInstallButton(): boolean {
    if (this.installed) return false;
    return this.deferredPrompt !== null || this.isIosManualInstall();
  }

  public async promptInstall(): Promise<'accepted' | 'dismissed' | 'ios-guide' | 'unavailable'> {
    if (this.deferredPrompt) {
      const promptEvent = this.deferredPrompt;
      this.deferredPrompt = null;
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === 'accepted') {
        this.installed = true;
      }
      this.emit();
      return choice.outcome;
    }

    if (this.isIosManualInstall()) {
      return 'ios-guide';
    }

    return 'unavailable';
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}
