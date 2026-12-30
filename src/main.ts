import './styles/tokens.css';
import './styles/layout.css';
import './styles/components.css';

import { Capacitor } from '@capacitor/core';
import { ElevatorRenderer } from './game/ElevatorRenderer';
import { GameEngine } from './game/GameEngine';
import { bindCanvasPointerAim } from './input/PointerController';
import { AudioEngine } from './systems/AudioEngine';
import { CapacitorBridge } from './systems/CapacitorBridge';
import { Haptics } from './systems/Haptics';
import { PwaInstall } from './systems/PwaInstall';
import { Storage } from './systems/Storage';
import { renderAppShell } from './ui/templates';
import { UIController } from './ui/UIController';

function preventMobileBrowserDefaults(): void {
  document.addEventListener('contextmenu', (e) => {
    e.preventDefault();
  });

  // Prevent iOS Safari pinch-to-zoom gestures inside the game viewport
  document.addEventListener('gesturestart', (e) => {
    e.preventDefault();
  });

  // Prevent accidental double-tap zoom while allowing fast taps on buttons
  let lastTouchEnd = 0;
  document.addEventListener(
    'touchend',
    (e) => {
      const now = Date.now();
      if (now - lastTouchEnd <= 280) {
        e.preventDefault();
      }
      lastTouchEnd = now;
    },
    { passive: false }
  );
}

function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return;
  try {
    if (Capacitor.isNativePlatform()) return;
  } catch {
    // ignore
  }
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Non-fatal in dev or unsupported contexts
    });
  });
}

function boot(): void {
  const root = document.getElementById('app');
  if (!root) throw new Error('Root element #app not found');
  root.innerHTML = renderAppShell();

  preventMobileBrowserDefaults();

  const storage = new Storage();
  const profile = storage.loadProfile();
  const audio = new AudioEngine(profile.settings.muted);
  audio.bindUnlockHandlers();

  const haptics = new Haptics(profile.settings.haptics);
  const pwaInstall = new PwaInstall();
  const bridge = new CapacitorBridge();
  const engine = new GameEngine(storage, audio, haptics);

  const canvas = document.getElementById('elevator-canvas') as HTMLCanvasElement;
  const pulseCanvas = document.getElementById('pulse-canvas') as HTMLCanvasElement;
  const renderer = new ElevatorRenderer(canvas, pulseCanvas);
  const ui = new UIController(engine, pwaInstall, bridge);

  engine.setListener((snap) => ui.update(snap));

  // Allow tapping the in-world right-side elevator panel >|< button directly
  canvas.addEventListener('pointerdown', (e) => {
    if (renderer.isPanelCloseHit(e.clientX, e.clientY) && engine.getSnapshot().canCloseDoor) {
      engine.closeDoor();
    }
  });

  // Pointer Events UV flashlight aiming (-45px Y offset on touch)
  bindCanvasPointerAim(canvas, (point) => {
    renderer.setAim(point);
    if (point.active) {
      const ratios = renderer.getAimRatios();
      engine.notifyUvAimSweep(ratios.x, ratios.y);
    }
  });

  // Resize observer keeps DPR-capped canvases sharp across orientation / window changes
  const onResize = (): void => renderer.resize();
  window.addEventListener('resize', onResize);
  window.visualViewport?.addEventListener('resize', onResize);
  requestAnimationFrame(onResize);

  // Main 60 FPS loop paused when tab/app is backgrounded
  let rafId = 0;
  let lastTs = performance.now();

  const loop = (ts: number): void => {
    if (document.visibilityState === 'visible') {
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      engine.tick(dt);
      const snap = engine.getSnapshot();
      renderer.render(snap, dt);
      engine.emitIfNeeded(ts);
    }
    lastTs = ts;
    rafId = window.requestAnimationFrame(loop);
  };

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      lastTs = performance.now();
    } else if (engine.getPhase() !== 'menu' && engine.getPhase() !== 'paused') {
      engine.pause();
    }
  });

  registerServiceWorker();
  rafId = window.requestAnimationFrame(loop);

  window.addEventListener('beforeunload', () => {
    window.cancelAnimationFrame(rafId);
  });
}

boot();
