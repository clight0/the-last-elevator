import { formatFloorWithF } from '../game/FloorGenerator';
import type { EngineSnapshot, GameEngine } from '../game/GameEngine';
import { DecisionGuard } from '../input/DecisionGuard';
import type { AnnouncementMessage } from '../services/announcements';
import type { CapacitorBridge } from '../systems/CapacitorBridge';
import type { PwaInstall } from '../systems/PwaInstall';
import type { Difficulty } from '../systems/Storage';
import { ICONS } from './icons';

export interface UIControllerCallbacks {
  onOpenBoard?: () => void;
}

export class UIController {
  private readonly engine: GameEngine;
  private readonly pwaInstall: PwaInstall;
  private readonly bridge: CapacitorBridge;
  private readonly callbacks: UIControllerCallbacks;
  private readonly guard = new DecisionGuard(320);

  private selectedDifficulty: Difficulty = 'medium';
  private lastRenderedSnap: EngineSnapshot | null = null;

  private el<T extends HTMLElement>(id: string): T {
    const node = document.getElementById(id);
    if (!node) throw new Error(`Missing DOM element #${id}`);
    return node as T;
  }

  constructor(
    engine: GameEngine,
    pwaInstall: PwaInstall,
    bridge: CapacitorBridge,
    callbacks: UIControllerCallbacks = {}
  ) {
    this.engine = engine;
    this.pwaInstall = pwaInstall;
    this.bridge = bridge;
    this.callbacks = callbacks;
    this.selectedDifficulty = this.engine.getDifficulty();

    this.bindEvents();
    this.bindBackBehavior();
    this.pwaInstall.subscribe(() => this.refreshInstallButton());
    this.refreshInstallButton();
    this.refreshDifficultyButtons();
    this.refreshMenuStats();
  }

  public updateBoardUI({
    unreadCount = 0,
    latestMessage = null,
    latestApkUrl = null,
  }: {
    unreadCount?: number;
    latestMessage?: AnnouncementMessage | null;
    latestApkUrl?: string | null;
  }): void {
    const stripText = document.getElementById('menu-board-strip-text');
    if (stripText) {
      stripText.textContent = latestMessage?.title
        ? latestMessage.title
        : 'Mesaj Panosu · Admin duyuruları';
    }
    const stripDot = document.getElementById('menu-board-new-dot');
    if (stripDot) {
      stripDot.classList.toggle('is-hidden', unreadCount <= 0);
      if (unreadCount > 0) {
        stripDot.textContent = unreadCount > 9 ? '9+' : 'Yeni';
      }
    }
    const stripIcon = document.getElementById('menu-board-strip-icon');
    if (stripIcon) {
      stripIcon.innerHTML = latestMessage?.pinned ? ICONS.pin : ICONS.megaphone;
    }

    const apkLink = document.getElementById('link-apk-download') as HTMLAnchorElement | null;
    if (apkLink && latestApkUrl) {
      apkLink.href = latestApkUrl;
    }
  }

  private refreshDifficultyButtons(): void {
    this.el('btn-diff-easy').classList.toggle('is-selected', this.selectedDifficulty === 'easy');
    this.el('btn-diff-medium').classList.toggle('is-selected', this.selectedDifficulty === 'medium');
    this.el('btn-diff-hard').classList.toggle('is-selected', this.selectedDifficulty === 'hard');
  }

  private bindEvents(): void {
    const setDiff = (d: Difficulty): void => {
      this.selectedDifficulty = d;
      this.engine.setDifficulty(d);
      this.refreshDifficultyButtons();
    };
    this.el('btn-diff-easy').addEventListener('click', () => setDiff('easy'));
    this.el('btn-diff-medium').addEventListener('click', () => setDiff('medium'));
    this.el('btn-diff-hard').addEventListener('click', () => setDiff('hard'));

    this.el('btn-start-game').addEventListener('click', () => {
      this.engine.startNewRun(this.selectedDifficulty);
    });

    this.el('btn-resume-save').addEventListener('click', () => {
      this.engine.resumeSavedRun();
    });

    this.el('btn-menu-howto').addEventListener('click', () => {
      this.el('modal-howto').classList.remove('is-hidden');
    });
    document.getElementById('menu-board-strip')?.addEventListener('click', () => {
      this.callbacks.onOpenBoard?.();
    });
    this.el('btn-howto-close').addEventListener('click', () => {
      this.el('modal-howto').classList.add('is-hidden');
    });
    this.el('modal-howto').addEventListener('click', (e) => {
      if (e.target === e.currentTarget) {
        this.el('modal-howto').classList.add('is-hidden');
      }
    });

    this.el('btn-menu-sound').addEventListener('click', () => this.toggleSound());
    this.el('btn-menu-haptics').addEventListener('click', () => this.toggleHaptics());

    this.el('btn-pwa-install').addEventListener('click', async () => {
      const res = await this.pwaInstall.promptInstall();
      if (res === 'ios-guide') {
        this.el('modal-ios').classList.remove('is-hidden');
      }
      this.refreshInstallButton();
    });

    this.el('btn-ios-close').addEventListener('click', () => {
      this.el('modal-ios').classList.add('is-hidden');
    });

    // Pause button & modal
    this.el('btn-pause').addEventListener('click', () => this.engine.pause());
    this.el('btn-pause-resume').addEventListener('click', () => this.engine.resume());
    this.el('btn-pause-sound').addEventListener('click', () => this.toggleSound());
    this.el('btn-pause-haptics').addEventListener('click', () => this.toggleHaptics());
    this.el('btn-pause-restart').addEventListener('click', () => this.engine.restartCurrentRun());
    this.el('btn-pause-menu').addEventListener('click', () => {
      this.engine.returnToMenu();
      this.refreshMenuStats();
    });

    // Exit confirm modal
    this.el('btn-exit-cancel').addEventListener('click', () => {
      this.el('modal-exit').classList.add('is-hidden');
    });
    this.el('btn-exit-confirm').addEventListener('click', () => {
      void this.bridge.exitApp();
    });

    // Result screen
    this.el('btn-result-retry').addEventListener('click', () => this.engine.restartCurrentRun());
    this.el('btn-result-menu').addEventListener('click', () => {
      this.engine.returnToMenu();
      this.refreshMenuStats();
    });

    // Single primary CLOSE button guarded against accidental double-tap / multi-finger press
    const sealBtn = this.el<HTMLButtonElement>('btn-seal');
    sealBtn.addEventListener('pointerdown', (e) => {
      if (sealBtn.disabled) return;
      if (!this.guard.tryAcquire(e.pointerId)) {
        e.preventDefault();
        return;
      }
      this.engine.closeDoor();
    });
    sealBtn.addEventListener('pointerup', (e) => this.guard.release(e.pointerId));
    sealBtn.addEventListener('pointercancel', (e) => this.guard.release(e.pointerId));

    // Desktop keyboard shortcut (Space / Enter / S closes doors)
    window.addEventListener('keydown', (e) => {
      if (this.engine.getPhase() !== 'open') return;
      if (e.key === ' ' || e.key === 'Enter' || e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (this.guard.tryAcquire(-1)) {
          this.engine.closeDoor();
          this.guard.release(-1);
        }
      }
    });
  }

  private bindBackBehavior(): void {
    this.bridge.bindBackButton(() => {
      const updateModal = document.getElementById('update-modal-backdrop');
      if (updateModal) {
        if (!updateModal.classList.contains('update-modal-forced')) {
          updateModal.remove();
        }
        return;
      }
      const adminPopup = document.getElementById('admin-popup-backdrop');
      if (adminPopup) {
        adminPopup.remove();
        return;
      }
      const boardModal = document.getElementById('message-board-backdrop');
      if (boardModal) {
        boardModal.remove();
        return;
      }
      if (!this.el('modal-ios').classList.contains('is-hidden')) {
        this.el('modal-ios').classList.add('is-hidden');
        return;
      }
      if (!this.el('modal-howto').classList.contains('is-hidden')) {
        this.el('modal-howto').classList.add('is-hidden');
        return;
      }
      if (!this.el('modal-exit').classList.contains('is-hidden')) {
        this.el('modal-exit').classList.add('is-hidden');
        return;
      }

      const phase = this.engine.getPhase();
      if (phase === 'paused') {
        this.engine.resume();
      } else if (phase === 'menu') {
        this.el('modal-exit').classList.remove('is-hidden');
      } else if (phase === 'ended') {
        this.engine.returnToMenu();
        this.refreshMenuStats();
      } else if (phase !== 'breach' && phase !== 'lobby_exit') {
        this.engine.pause();
      }
    });
  }

  private toggleSound(): void {
    const muted = this.engine.toggleMute();
    const label = `Ses: ${muted ? 'Kapalı' : 'Açık'}`;
    this.el('btn-menu-sound').textContent = label;
    this.el('btn-pause-sound').textContent = label;
  }

  private toggleHaptics(): void {
    const enabled = this.engine.toggleHaptics();
    const label = `Titreşim: ${enabled ? 'Açık' : 'Kapalı'}`;
    this.el('btn-menu-haptics').textContent = label;
    this.el('btn-pause-haptics').textContent = label;
  }

  private refreshInstallButton(): void {
    const btn = this.el('btn-pwa-install');
    btn.classList.toggle('is-hidden', !this.pwaInstall.canShowInstallButton());

    const apkLink = document.getElementById('link-apk-download');
    if (apkLink) {
      apkLink.classList.toggle('is-hidden', this.pwaInstall.isNativeApp());
    }
  }

  private refreshMenuStats(): void {
    const profile = this.engine.getProfile();
    this.el('menu-best-rescued').textContent = `${profile.bestRescued} / 15`;
    this.el('menu-endings-count').textContent = `${profile.endingsUnlocked.length} / 3`;

    const bestBar = document.getElementById('menu-best-bar');
    if (bestBar) {
      bestBar.style.width = `${Math.min(100, Math.round((profile.bestRescued / 15) * 100))}%`;
    }
    const endingsBar = document.getElementById('menu-endings-bar');
    if (endingsBar) {
      endingsBar.style.width = `${Math.min(100, Math.round((profile.endingsUnlocked.length / 3) * 100))}%`;
    }

    const soundLabel = `Ses: ${profile.settings.muted ? 'Kapalı' : 'Açık'}`;
    const hapticsLabel = `Titreşim: ${profile.settings.haptics ? 'Açık' : 'Kapalı'}`;
    this.el('btn-menu-sound').textContent = soundLabel;
    this.el('btn-pause-sound').textContent = soundLabel;
    this.el('btn-menu-haptics').textContent = hapticsLabel;
    this.el('btn-pause-haptics').textContent = hapticsLabel;

    const saved = this.engine.getActiveRunSave();
    const resumeBtn = this.el('btn-resume-save');
    if (saved) {
      const floor = saved.stops[saved.currentStopIndex]?.floor ?? 48;
      resumeBtn.classList.remove('is-hidden');
      resumeBtn.textContent = `Devam Et (${formatFloorWithF(floor)} • ${saved.rescuedCount}/15)`;
    } else {
      resumeBtn.classList.add('is-hidden');
    }
  }

  public update(snap: EngineSnapshot): void {
    const prev = this.lastRenderedSnap;

    this.el('stage-floor-pill').textContent = `${snap.floorWithF} • ${snap.difficultyLabel.toUpperCase()}`;

    const showMenu = snap.phase === 'menu';
    const showPause = snap.phase === 'paused';
    const showResult = snap.phase === 'ended';

    const counter = this.el('stage-counter');
    counter.classList.toggle('is-hidden', showMenu || showResult);
    this.el('stage-counter-val').textContent = `${snap.rescuedCount} / 15`;
    counter.classList.toggle('is-flash', snap.counterFlash > 0.15);

    this.el('screen-menu').classList.toggle('is-hidden', !showMenu);
    this.el('modal-pause').classList.toggle('is-hidden', !showPause);
    this.el('screen-result').classList.toggle('is-hidden', !showResult);

    if (showMenu && prev?.phase !== 'menu') {
      this.refreshMenuStats();
    }

    if (showResult && prev?.phase !== 'ended') {
      const badge = this.el('result-badge');
      badge.classList.remove('menu-led--good', 'menu-led--normal');
      if (snap.ending === 'good') {
        badge.textContent = 'İYİ SON';
        badge.classList.add('menu-led--good');
      } else if (snap.ending === 'normal') {
        badge.textContent = 'NORMAL SON';
        badge.classList.add('menu-led--normal');
      } else {
        badge.textContent = 'KÖTÜ SON';
      }

      this.el('result-title').textContent = snap.endingTitle;
      this.el('result-summary').textContent = snap.endingSubtitle;
      this.el('result-rescued').textContent = `${snap.rescuedCount} / 15`;
      this.el('result-endings').textContent = `${this.engine.getProfile().endingsUnlocked.length} / 3`;
    }

    // Single CLOSE button lock state (locked during opening/descending/closing)
    const btnSeal = this.el<HTMLButtonElement>('btn-seal');
    const btnSub = this.el('btn-seal-sub');
    btnSeal.disabled = !snap.canCloseDoor;

    if (snap.phase === 'descending') {
      btnSub.textContent = 'İNİLİYOR...';
    } else if (snap.phase === 'opening') {
      btnSub.textContent = 'KAPI AÇILIYOR...';
    } else if (snap.phase === 'closing') {
      btnSub.textContent = 'KAPANIYOR...';
    } else {
      btnSub.textContent = 'SADECE İNSANLARI İÇERİ AL';
    }

    this.lastRenderedSnap = snap;
  }
}
