import './styles/tokens.css';
import './styles/layout.css';
import './styles/components.css';

import { Capacitor } from '@capacitor/core';
import { ElevatorRenderer } from './game/ElevatorRenderer';
import { GameEngine } from './game/GameEngine';
import {
  fetchAnnouncementsWithPolicy,
  getLatestUnseenPopupMessage,
  getUnreadCount,
  type AnnouncementMessage,
  type UpdatePolicy,
} from './services/announcements';
import { buildDirectApkUrl, checkForAppUpdate, compareSemver } from './services/updater';
import { AudioEngine } from './systems/AudioEngine';
import { CapacitorBridge } from './systems/CapacitorBridge';
import { Haptics } from './systems/Haptics';
import { PwaInstall } from './systems/PwaInstall';
import { Storage } from './systems/Storage';
import { openAdminMessagePopup, openMessageBoardModal } from './ui/messageBoardModal';
import { renderAppShell } from './ui/templates';
import { UIController } from './ui/UIController';
import { showUpdateModal, type UpdateModalData } from './ui/updateModal';

function preventMobileBrowserDefaults(): void {
  document.addEventListener('contextmenu', (e) => {
    e.preventDefault();
  });

  document.addEventListener('gesturestart', (e) => {
    e.preventDefault();
  });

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
  const renderer = new ElevatorRenderer(canvas);

  let announcementsList: AnnouncementMessage[] = [];
  let currentUpdatePolicy: UpdatePolicy = { enabled: false, version: '', mandatory: false, note: '' };
  let latestReleaseVersion = '';
  let latestKnownApkUrl: string | null = null;
  let lastCheckAt = 0;
  let pendingPopupCheck = false;
  let mandatoryUpdateInfo: UpdateModalData | null = null;

  const refreshBoardUI = (): void => {
    ui.updateBoardUI({
      unreadCount: getUnreadCount(announcementsList),
      latestMessage: announcementsList[0] || null,
      latestApkUrl: latestKnownApkUrl,
    });
  };

  const enforceMandatoryUpdate = (): boolean => {
    if (!mandatoryUpdateInfo) return false;
    document.getElementById('message-board-backdrop')?.remove();
    document.getElementById('admin-popup-backdrop')?.remove();
    engine.pause();
    showUpdateModal(mandatoryUpdateInfo, { mandatory: true });
    return true;
  };

  const openBoard = (): void => {
    if (enforceMandatoryUpdate()) return;
    openMessageBoardModal({
      initialMessages: announcementsList.length > 0 ? announcementsList : null,
      initialUpdatePolicy: currentUpdatePolicy,
      latestReleaseVersion,
      onMessagesChanged(nextMessages) {
        announcementsList = nextMessages;
        refreshBoardUI();
      },
      onPolicyChanged(nextPolicy) {
        currentUpdatePolicy = nextPolicy;
      },
    });
  };

  const maybeShowAutoAnnouncement = (): void => {
    if (mandatoryUpdateInfo || engine.getPhase() !== 'menu') return;
    if (document.getElementById('update-modal-backdrop')) {
      pendingPopupCheck = true;
      return;
    }
    const popupMsg = getLatestUnseenPopupMessage(announcementsList);
    if (
      popupMsg &&
      !document.getElementById('message-board-backdrop') &&
      !document.getElementById('admin-popup-backdrop')
    ) {
      pendingPopupCheck = false;
      openAdminMessagePopup(popupMsg, {
        onClose: refreshBoardUI,
        onOpenBoard: openBoard,
      });
    }
  };

  const runStartupChecks = async (): Promise<void> => {
    lastCheckAt = Date.now();

    const [updateRes, bundleRes] = await Promise.allSettled([
      checkForAppUpdate(),
      fetchAnnouncementsWithPolicy(),
    ]);

    const info = updateRes.status === 'fulfilled' ? updateRes.value : null;
    if (info) {
      latestKnownApkUrl = info.apkUrl;
      latestReleaseVersion = info.latestVersion || info.currentVersion || '';
    }

    if (bundleRes.status === 'fulfilled' && bundleRes.value) {
      announcementsList = bundleRes.value.messages || [];
      currentUpdatePolicy = bundleRes.value.updatePolicy || currentUpdatePolicy;
    }

    refreshBoardUI();

    const currentVer = info?.currentVersion || '1.0.0';
    const targetVer = currentUpdatePolicy.enabled ? currentUpdatePolicy.version : '';
    const shouldNotifyUpdate =
      Boolean(currentUpdatePolicy.enabled && targetVer) &&
      compareSemver(targetVer, currentVer) > 0;

    if (shouldNotifyUpdate) {
      const modalInfo: UpdateModalData = {
        currentVersion: currentVer,
        latestVersion: targetVer,
        apkUrl:
          info && compareSemver(info.latestVersion, targetVer) === 0
            ? info.apkUrl
            : buildDirectApkUrl(targetVer),
        note: currentUpdatePolicy.note || '',
      };

      if (currentUpdatePolicy.mandatory) {
        mandatoryUpdateInfo = modalInfo;
        enforceMandatoryUpdate();
      } else {
        mandatoryUpdateInfo = null;
        if (engine.getPhase() === 'menu') {
          showUpdateModal(modalInfo, {
            mandatory: false,
            onClose() {
              if (pendingPopupCheck) {
                maybeShowAutoAnnouncement();
              }
            },
          });
        }
      }
    } else {
      mandatoryUpdateInfo = null;
      maybeShowAutoAnnouncement();
    }
  };

  const ui = new UIController(engine, pwaInstall, bridge, { onOpenBoard: openBoard });

  engine.setListener((snap) => ui.update(snap));

  // Allow tapping the in-world right-side elevator panel >|< button directly
  canvas.addEventListener('pointerdown', (e) => {
    if (
      renderer.isPanelCloseHit(e.clientX, e.clientY) &&
      (engine.getPhase() === 'open' || engine.getPhase() === 'opening')
    ) {
      engine.closeDoor();
    }
  });

  const onResize = (): void => renderer.resize();
  window.addEventListener('resize', onResize);
  window.visualViewport?.addEventListener('resize', onResize);
  requestAnimationFrame(onResize);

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
      if (mandatoryUpdateInfo) {
        enforceMandatoryUpdate();
        return;
      }
      if (Date.now() - lastCheckAt >= 60_000) {
        void runStartupChecks();
      }
    } else if (engine.getPhase() !== 'menu' && engine.getPhase() !== 'paused') {
      engine.pause();
    }
  });

  registerServiceWorker();
  void runStartupChecks();
  rafId = window.requestAnimationFrame(loop);

  window.addEventListener('beforeunload', () => {
    window.cancelAnimationFrame(rafId);
  });
}

boot();
