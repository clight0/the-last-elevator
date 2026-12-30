import { ANOMALY_LIST } from '../data/anomalies';
import { formatFloorLabelWithF } from '../game/FloorGenerator';
import type { EngineSnapshot, GameEngine } from '../game/GameEngine';
import { DecisionGuard } from '../input/DecisionGuard';
import { bindLongPressHint, bindVerticalSwipe } from '../input/PointerController';
import type { CapacitorBridge } from '../systems/CapacitorBridge';
import type { PwaInstall } from '../systems/PwaInstall';
import type { Difficulty, GameMode } from '../systems/Storage';

type ManifestTab = 'boarded' | 'building' | 'codex';

export class UIController {
  private readonly engine: GameEngine;
  private readonly pwaInstall: PwaInstall;
  private readonly bridge: CapacitorBridge;
  private readonly guard = new DecisionGuard(360);

  private selectedMode: GameMode = 'classic';
  private selectedDifficulty: Difficulty = 'medium';
  private manifestTab: ManifestTab = 'boarded';
  private idUvActive = false;
  private idZoomed = false;
  private expandedCodexId: string | null = null;
  private lastRenderedSnap: EngineSnapshot | null = null;
  private latestSnap: EngineSnapshot | null = null;

  private el<T extends HTMLElement>(id: string): T {
    const node = document.getElementById(id);
    if (!node) throw new Error(`Missing DOM element #${id}`);
    return node as T;
  }

  constructor(engine: GameEngine, pwaInstall: PwaInstall, bridge: CapacitorBridge) {
    this.engine = engine;
    this.pwaInstall = pwaInstall;
    this.bridge = bridge;
    this.selectedDifficulty = this.engine.getDifficulty();

    this.bindEvents();
    this.bindBackBehavior();
    this.pwaInstall.subscribe(() => this.refreshInstallButton());
    this.refreshInstallButton();
    this.refreshDifficultyButtons();
    this.refreshMenuStats();
  }

  private refreshDifficultyButtons(): void {
    this.el('btn-diff-easy').classList.toggle('is-selected', this.selectedDifficulty === 'easy');
    this.el('btn-diff-medium').classList.toggle('is-selected', this.selectedDifficulty === 'medium');
    this.el('btn-diff-hard').classList.toggle('is-selected', this.selectedDifficulty === 'hard');
  }

  private bindEvents(): void {
    // Difficulty selector (Kolay / Orta / Zor)
    const setDiff = (d: Difficulty): void => {
      this.selectedDifficulty = d;
      this.engine.setDifficulty(d);
      this.refreshDifficultyButtons();
    };
    this.el('btn-diff-easy').addEventListener('click', () => setDiff('easy'));
    this.el('btn-diff-medium').addEventListener('click', () => setDiff('medium'));
    this.el('btn-diff-hard').addEventListener('click', () => setDiff('hard'));

    // Game mode selector
    this.el('btn-mode-classic').addEventListener('click', () => {
      this.selectedMode = 'classic';
      this.el('btn-mode-classic').classList.add('is-selected');
      this.el('btn-mode-endless').classList.remove('is-selected');
    });

    this.el('btn-mode-endless').addEventListener('click', () => {
      this.selectedMode = 'endless';
      this.el('btn-mode-endless').classList.add('is-selected');
      this.el('btn-mode-classic').classList.remove('is-selected');
    });

    this.el('btn-start-game').addEventListener('click', () => {
      const shift = Math.min(3, this.engine.getProfile().highestShift);
      this.engine.startNewRun(this.selectedMode, shift, this.selectedDifficulty);
    });

    this.el('btn-resume-save').addEventListener('click', () => {
      this.engine.resumeSavedRun();
    });

    this.el('btn-menu-codex').addEventListener('click', () => {
      this.manifestTab = 'codex';
      this.openManifestSheet();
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

    // Inspection toolbar buttons
    this.el('btn-tool-uv').addEventListener('click', () => {
      this.engine.toggleUv();
    });
    this.el('btn-tool-cctv').addEventListener('click', () => {
      this.engine.toggleCctv();
    });
    this.el('btn-tool-id').addEventListener('click', () => {
      this.openIdSheet();
    });
    this.el('btn-tool-manifest').addEventListener('click', () => {
      this.manifestTab = 'boarded';
      this.openManifestSheet();
    });

    // Long-press / tap hints (replaces desktop hover tooltips)
    const hintDefs: Array<[string, string, string]> = [
      ['btn-tool-uv', 'UV Fener', 'Açtıktan sonra parmağınızı koridorda sürükleyin. Parmak görüntüyü kapatmasın diye ışık 45px yukarıda odaklanır.'],
      ['btn-tool-id', 'Kimlik Kartı', 'Yolcunun adını, dairesini ve UV mührünü kontrol edin. Karta dokunarak büyütebilirsiniz.'],
      ['btn-tool-manifest', 'Yolcu Listesi', 'İçerideki yolcularla kart numarasını karşılaştırıp kopya yolcuyu yakalayın.'],
      ['btn-tool-cctv', 'Kabin Kamerası', 'Aynadaki gülüş veya yansımasız anomalileri gerçek yüzüyle gösterir.'],
      ['hud-floor-hint', 'Kat Göstergesi', 'Bu numarayı koridor duvarındaki boyalı kat tabelasıyla karşılaştırın. Uyuşmazsa Sahte Kat!'],
      ['pulse-strip', 'Ses Nabzı Monitörü', 'Sessiz oynarken bile adımları gösterir. Çift kırmızı pik = Hayalet Adım; sıfır sinyal = Uzun Kadın!']
    ];

    for (const [id, title, body] of hintDefs) {
      const node = this.el(id);
      if (id === 'hud-floor-hint' || id === 'pulse-strip') {
        node.addEventListener('click', () => this.showHint(title, body));
      } else {
        bindLongPressHint(node, () => this.showHint(title, body));
      }
    }

    this.el('btn-hint-close').addEventListener('click', () => this.hideHint());

    // Swipe-up handle opens manifest/ID quick inspection
    bindVerticalSwipe(this.el('swipe-up-handle'), 'up', () => this.openManifestSheet());
    this.el('swipe-up-handle').addEventListener('click', () => this.openManifestSheet());

    // Single primary decision button guarded against multi-touch/double-tap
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

    // ID Card Sheet controls + swipe-down to close
    this.el('btn-close-id').addEventListener('click', () => this.closeIdSheet());
    this.el('sheet-id-backdrop').addEventListener('click', (e) => {
      if (e.target === e.currentTarget) this.closeIdSheet();
    });
    bindVerticalSwipe(this.el('sheet-id-drag'), 'down', () => this.closeIdSheet());

    this.el('btn-id-uv-toggle').addEventListener('click', () => {
      this.idUvActive = !this.idUvActive;
      this.el('btn-id-uv-toggle').classList.toggle('is-active', this.idUvActive);
      this.renderIdCard();
    });

    this.el('btn-id-zoom-toggle').addEventListener('click', () => {
      this.idZoomed = !this.idZoomed;
      this.el('sheet-id-panel').classList.toggle('is-zoomed', this.idZoomed);
      this.renderIdCard();
    });

    // Manifest Sheet controls + swipe-down to close
    this.el('btn-close-manifest').addEventListener('click', () => this.closeManifestSheet());
    this.el('sheet-manifest-backdrop').addEventListener('click', (e) => {
      if (e.target === e.currentTarget) this.closeManifestSheet();
    });
    bindVerticalSwipe(this.el('sheet-manifest-drag'), 'down', () => this.closeManifestSheet());

    const tabs: Array<[string, ManifestTab]> = [
      ['tab-boarded', 'boarded'],
      ['tab-building', 'building'],
      ['tab-codex', 'codex']
    ];
    for (const [id, tab] of tabs) {
      this.el(id).addEventListener('click', () => {
        this.manifestTab = tab;
        this.renderManifestContent();
      });
    }

    // Desktop keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      if (
        this.engine.getPhase() !== 'inspecting' &&
        this.engine.getPhase() !== 'boarded_wait' &&
        this.engine.getPhase() !== 'pursuit_window'
      ) {
        return;
      }
      if (e.key === ' ' || e.key.toLowerCase() === 's' || e.key === 'Enter') {
        e.preventDefault();
        if (this.guard.tryAcquire(-1)) {
          this.engine.closeDoor();
          this.guard.release(-1);
        }
      } else if (e.key.toLowerCase() === 'u') {
        this.engine.toggleUv();
      } else if (e.key.toLowerCase() === 'c') {
        this.engine.toggleCctv();
      }
    });
  }

  private bindBackBehavior(): void {
    this.bridge.bindBackButton(() => {
      if (!this.el('modal-ios').classList.contains('is-hidden')) {
        this.el('modal-ios').classList.add('is-hidden');
        return;
      }
      if (!this.el('hint-popover').classList.contains('is-hidden')) {
        this.hideHint();
        return;
      }
      if (!this.el('sheet-id-backdrop').classList.contains('is-hidden')) {
        this.closeIdSheet();
        return;
      }
      if (!this.el('sheet-manifest-backdrop').classList.contains('is-hidden')) {
        this.closeManifestSheet();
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
      } else if (phase === 'gameover' || phase === 'shift_complete') {
        this.engine.returnToMenu();
        this.refreshMenuStats();
      } else if (phase !== 'jumpscare') {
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

  private showHint(title: string, body: string): void {
    this.el('hint-title').textContent = title;
    this.el('hint-body').textContent = body;
    this.el('hint-popover').classList.remove('is-hidden');
  }

  private hideHint(): void {
    this.el('hint-popover').classList.add('is-hidden');
  }

  private openIdSheet(): void {
    this.el('sheet-manifest-backdrop').classList.add('is-hidden');
    this.el('sheet-id-backdrop').classList.remove('is-hidden');
    this.renderIdCard();
  }

  private closeIdSheet(): void {
    this.idZoomed = false;
    this.el('sheet-id-panel').classList.remove('is-zoomed');
    this.el('sheet-id-backdrop').classList.add('is-hidden');
  }

  private openManifestSheet(): void {
    this.el('sheet-id-backdrop').classList.add('is-hidden');
    this.el('sheet-manifest-backdrop').classList.remove('is-hidden');
    this.engine.notifyManifestChecked();
    this.renderManifestContent();
  }

  private closeManifestSheet(): void {
    this.el('sheet-manifest-backdrop').classList.add('is-hidden');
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
    this.el('menu-highscore').textContent = String(profile.highScore);
    this.el('menu-best-rescued').textContent = `${profile.bestRescued} / 15`;
    this.el('menu-codex-count').textContent = `${profile.discoveredAnomalies.length} / 12`;
    this.el('menu-shift-sub').textContent = `Vardiya ${Math.min(3, profile.highestShift)}`;

    const soundLabel = `Ses: ${profile.settings.muted ? 'Kapalı' : 'Açık'}`;
    const hapticsLabel = `Titreşim: ${profile.settings.haptics ? 'Açık' : 'Kapalı'}`;
    this.el('btn-menu-sound').textContent = soundLabel;
    this.el('btn-pause-sound').textContent = soundLabel;
    this.el('btn-menu-haptics').textContent = hapticsLabel;
    this.el('btn-pause-haptics').textContent = hapticsLabel;

    const saved = this.engine.getActiveRunSave();
    const resumeBtn = this.el('btn-resume-save');
    if (saved) {
      resumeBtn.classList.remove('is-hidden');
      resumeBtn.textContent = `Devam Et (${formatFloorLabelWithF(saved.currentFloor)} • ${saved.rescuedCount} kişi)`;
    } else {
      resumeBtn.classList.add('is-hidden');
    }
  }

  private renderIdCard(): void {
    const container = this.el('id-card-container');
    const p = this.latestSnap?.encounter?.passenger;
    if (!p) {
      container.innerHTML = `
        <div class="list-item">
          <div class="list-item__name">Kimlik Kartı Yok</div>
          <div class="list-item__desc">Bu katta kimlik uzatan görünür bir yolcu bulunmuyor. Koridoru ve Ses Nabzı ekranını izleyin.</div>
        </div>
      `;
      return;
    }

    const watermarkClass = p.uvWatermarkValid ? 'id-card__watermark--valid' : 'id-card__watermark--forged';
    const cardClasses = ['id-card'];
    if (this.idUvActive) cardClasses.push('is-uv');
    if (this.idZoomed) cardClasses.push('is-zoomed');

    container.innerHTML = `
      <div class="${cardClasses.join(' ')}" id="id-card-tap-area" role="button" tabindex="0">
        <div class="id-card__header">
          <span>BİNA SAKİN KARTI</span>
          <span>${this.idZoomed ? 'KÜÇÜLT' : 'BÜYÜT'}</span>
        </div>
        <div class="id-card__content">
          <div class="id-card__photo" aria-hidden="true">${p.avatarEmoji}</div>
          <div class="id-card__fields">
            <div>
              <div class="id-field__label">AD SOYAD</div>
              <div class="id-field__value">${p.name}</div>
            </div>
            <div>
              <div class="id-field__label">KART NO</div>
              <div class="id-field__value" style="font-family:var(--font-mono)">${p.badgeId}</div>
            </div>
            <div>
              <div class="id-field__label">KAT / DAİRE</div>
              <div class="id-field__value">${formatFloorLabelWithF(p.idFloor)} • ${p.room}</div>
            </div>
          </div>
        </div>
        <div class="id-card__watermark ${this.idUvActive ? watermarkClass : ''}">
          ${this.idUvActive ? p.uvWatermarkText : 'Büyütmek için karta dokunun • UV ile mührü doğrulayın'}
        </div>
      </div>
    `;

    const tapArea = document.getElementById('id-card-tap-area');
    tapArea?.addEventListener('click', () => {
      this.idZoomed = !this.idZoomed;
      this.el('sheet-id-panel').classList.toggle('is-zoomed', this.idZoomed);
      this.renderIdCard();
    });
  }

  private renderManifestContent(): void {
    const content = this.el('manifest-content');
    this.el('tab-boarded').classList.toggle('is-active', this.manifestTab === 'boarded');
    this.el('tab-building').classList.toggle('is-active', this.manifestTab === 'building');
    this.el('tab-codex').classList.toggle('is-active', this.manifestTab === 'codex');

    const snap = this.latestSnap;

    if (this.manifestTab === 'boarded') {
      const list = snap?.rescuedList ?? [];
      const currentBadge = snap?.encounter?.passenger?.badgeId ?? '';
      if (list.length === 0) {
        content.innerHTML = `<div class="list-item"><div class="list-item__desc">Henüz asansöre binen yolcu yok.</div></div>`;
        return;
      }
      content.innerHTML = list
        .map((r) => {
          const isDup = currentBadge && r.badgeId === currentBadge;
          return `
          <div class="list-item ${isDup ? 'is-duplicate' : ''}">
            <div class="list-item__top">
              <span class="list-item__name">${r.name}</span>
              <span class="list-item__meta">${r.badgeId}</span>
            </div>
            <div class="list-item__desc">
              ${formatFloorLabelWithF(r.floor)} • ${r.room}
              ${isDup ? ' — <strong>UYARI: AYNI KİMLİK KAPI DIŞINDA!</strong>' : ''}
            </div>
          </div>`;
        })
        .join('');
      return;
    }

    if (this.manifestTab === 'building') {
      const currentFloor = snap?.currentFloor ?? 50;
      const p = snap?.encounter?.passenger;
      content.innerHTML = `
        <div class="list-item">
          <div class="list-item__top">
            <span class="list-item__name">Aktif Kat Kontrolü</span>
            <span class="list-item__meta">${formatFloorLabelWithF(currentFloor)}</span>
          </div>
          <div class="list-item__desc">
            • Koridor duvarındaki kat tabelası <strong>${formatFloorLabelWithF(currentFloor)}</strong> olmalıdır.<br/>
            • Kabindeki tüm yolcular benzersiz <code>KRT-XXXX</code> kartı taşır.<br/>
            ${p ? `• Kapıdaki kayıt: <strong>${p.name}</strong> (${p.badgeId} — ${formatFloorLabelWithF(p.idFloor)})` : '• Bu katta kayıtlı yolcu kartı algılanmadı.'}
          </div>
        </div>
        <div class="list-item">
          <div class="list-item__name">Oynanış Kuralları</div>
          <div class="list-item__desc">
            1. Karşıdan gelenler asansöre <strong>otomatik biner</strong>.<br/>
            2. Gerçek insansa kapıyı açık bırak; binince <strong>Kapıyı Kapat</strong>'a bas.<br/>
            3. Canavar / anomali görürsen asansöre binmeden <strong>Kapıyı Kapat</strong>!<br/>
            4. Sağdaki asansör panelindeki <strong>&gt;|&lt;</strong> tuşuna da dokunabilirsin.
          </div>
        </div>
      `;
      return;
    }

    const discovered = this.engine.getProfile().discoveredAnomalies;
    content.innerHTML = ANOMALY_LIST.map((a) => {
      const isDiscovered = discovered.includes(a.id);
      const isExpanded = this.expandedCodexId === a.id;
      return `
        <div class="list-item ${isExpanded ? 'is-expanded' : ''}" data-codex-id="${a.id}" role="button" tabindex="0">
          <div class="list-item__top">
            <span class="list-item__name">${a.name}</span>
            <span class="list-item__meta">${a.tag} • ${a.detectionTool}${isDiscovered ? ' ✓' : ''}</span>
          </div>
          <div class="list-item__desc">${isExpanded ? `${a.fullGuide}<br/><br/><strong>Eylem:</strong> ${a.actionHint}` : a.shortTell}</div>
        </div>
      `;
    }).join('');

    content.querySelectorAll<HTMLElement>('[data-codex-id]').forEach((card) => {
      card.addEventListener('click', () => {
        const id = card.dataset.codexId ?? null;
        this.expandedCodexId = this.expandedCodexId === id ? null : id;
        this.renderManifestContent();
      });
    });
  }

  public update(snap: EngineSnapshot): void {
    this.latestSnap = snap;
    const prev = this.lastRenderedSnap;

    this.el('hud-floor').textContent = snap.floorLabel;
    this.el('hud-rescued').textContent =
      snap.mode === 'classic'
        ? `${String(snap.rescuedCount).padStart(2, '0')} / 15`
        : `${String(snap.rescuedCount).padStart(2, '0')}`;
    this.el('hud-shift-label').textContent =
      snap.mode === 'classic'
        ? `${snap.difficultyLabel.toUpperCase()} • V${snap.shift}`
        : `${snap.difficultyLabel.toUpperCase()} • ∞`;
    this.el('hud-score').textContent = String(snap.score);

    const pulseStatus = this.el('pulse-status');
    if (snap.ghostPulseActive) {
      pulseStatus.textContent = 'ÇİFT PİK!';
      pulseStatus.classList.add('is-anomaly');
    } else if (snap.stepPulseLevel > 0.2) {
      pulseStatus.textContent = 'ADIM';
      pulseStatus.classList.remove('is-anomaly');
    } else {
      const isSilentMonster = snap.encounter?.anomalyId === 'hasshaku' && snap.doorOpen > 0.5;
      pulseStatus.textContent = isSilentMonster ? 'SESSİZ!' : 'NORMAL';
      pulseStatus.classList.toggle('is-anomaly', isSilentMonster);
    }

    const showMenu = snap.phase === 'menu';
    const showPause = snap.phase === 'paused';
    const showResult = snap.phase === 'gameover' || snap.phase === 'shift_complete';

    this.el('screen-menu').classList.toggle('is-hidden', !showMenu);
    this.el('modal-pause').classList.toggle('is-hidden', !showPause);
    this.el('screen-result').classList.toggle('is-hidden', !showResult);

    if (showMenu && prev?.phase !== 'menu') {
      this.refreshMenuStats();
    }

    if (showResult && prev?.phase !== snap.phase) {
      this.el('result-badge').textContent =
        snap.phase === 'shift_complete' ? `TAHLİYE • ${snap.difficultyLabel.toUpperCase()}` : 'BAĞLANTI KOPTU';
      this.el('result-title').textContent =
        snap.phase === 'shift_complete' ? snap.endingTitle : 'Asansör Ele Geçirildi';
      this.el('result-summary').textContent =
        snap.phase === 'shift_complete' ? snap.endingSummary : snap.deathReason;
      this.el('result-rescued').textContent = String(snap.rescuedCount);
      this.el('result-caught').textContent = String(snap.anomaliesCaught);
      this.el('result-score').textContent = String(snap.score);
    }

    const phaseTextMap: Record<EngineSnapshot['phase'], string> = {
      menu: 'HAZIR',
      descending: 'İNİLİYOR...',
      opening: 'KAPI AÇILIYOR',
      inspecting: 'YAKLAŞIYOR',
      boarded_wait: 'BİNDİ ✓',
      pursuit_window: 'KİLİTLE!',
      closing: 'KAPANIYOR',
      jumpscare: 'TEHLİKE!',
      paused: 'DURAKLATILDI',
      shift_complete: 'ZEMİN KAT',
      gameover: 'SON'
    };
    const phaseBadge = this.el('stage-phase-badge');
    phaseBadge.textContent = phaseTextMap[snap.phase];
    phaseBadge.classList.toggle(
      'stage-badge--alert',
      snap.phase === 'pursuit_window' || snap.phase === 'jumpscare'
    );

    this.el('stage-uv-badge').classList.toggle('is-hidden', !snap.uvOn);
    this.el('stage-cctv-badge').classList.toggle('is-hidden', !snap.cctvOn);
    this.el('btn-tool-uv').classList.toggle('is-active', snap.uvOn);
    this.el('btn-tool-uv').setAttribute('aria-pressed', String(snap.uvOn));
    this.el('btn-tool-cctv').classList.toggle('is-active-cctv', snap.cctvOn);
    this.el('btn-tool-cctv').setAttribute('aria-pressed', String(snap.cctvOn));
    this.el('btn-tool-id').classList.toggle('has-badge', Boolean(snap.encounter?.passenger && snap.phase === 'inspecting'));

    const urgentBar = this.el('urgent-bar');
    const isPursuitWindow = snap.phase === 'pursuit_window';
    urgentBar.classList.toggle('is-hidden', !isPursuitWindow);
    if (isPursuitWindow) {
      this.el('urgent-bar-fill').style.transform = `scaleX(${snap.pursuitTimerRatio})`;
    }

    const toastEl = this.el('stage-toast');
    if (snap.toast) {
      toastEl.textContent = snap.toast.text;
      toastEl.classList.toggle('is-danger', snap.toast.danger);
      toastEl.classList.remove('is-hidden');
    } else {
      toastEl.classList.add('is-hidden');
    }

    const whisperBanner = this.el('whisper-banner');
    const showWhisper =
      snap.doorOpen > 0.65 &&
      !snap.humanBoardedThisFloor &&
      Boolean(snap.encounter?.passenger?.whisper) &&
      snap.phase === 'inspecting';
    whisperBanner.classList.toggle('is-hidden', !showWhisper);
    if (showWhisper && snap.encounter?.passenger) {
      this.el('whisper-speaker').textContent = `${snap.encounter.passenger.name} • ${snap.encounter.passenger.room}`;
      this.el('whisper-text').textContent = `“${snap.encounter.passenger.whisper}”`;
    }

    // Single primary Close Door button
    const btnSeal = this.el<HTMLButtonElement>('btn-seal');
    const btnSealLabel = this.el('btn-seal-label');
    const btnSealSub = this.el('btn-seal-sub');

    btnSeal.disabled = !snap.canCloseDoor;
    const isUrgent =
      snap.phase === 'pursuit_window' ||
      Boolean(snap.encounter?.isAmbush && snap.phase === 'inspecting');
    btnSeal.classList.toggle('is-urgent', isUrgent);

    if (snap.phase === 'pursuit_window') {
      btnSealLabel.textContent = 'HEMEN KAPIYI KAPAT! >|<';
      btnSealSub.textContent = 'TAKİPÇİ GELİYOR';
    } else if (snap.phase === 'boarded_wait') {
      btnSealLabel.textContent = 'Kapıyı Kapat & İlerle >|<';
      btnSealSub.textContent = 'YOLCU GÜVENLE BİNDİ';
    } else {
      btnSealLabel.textContent = 'Kapıyı Kapat >|<';
      btnSealSub.textContent = 'YOLCULAR BİNER • ANOMALİDE HEMEN KAPAT';
    }

    if (
      prev?.encounter !== snap.encounter &&
      !this.el('sheet-id-backdrop').classList.contains('is-hidden')
    ) {
      this.renderIdCard();
    }

    this.lastRenderedSnap = snap;
  }
}
