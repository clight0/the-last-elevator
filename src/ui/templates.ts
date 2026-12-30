export function renderAppShell(): string {
  return `
  <main class="game-frame" id="game-frame">
    <!-- TOP HUD -->
    <header class="hud-top" aria-label="Asansör Göstergeleri">
      <div class="hud-row">
        <div class="hud-stats">
          <div class="led-box" id="hud-floor-hint" role="button" tabindex="0" aria-label="Kat göstergesi">
            <span class="led-label">KAT</span>
            <span class="led-value" id="hud-floor">50F</span>
          </div>
          <div class="hud-chip">
            <span class="hud-chip__label">KURTARILAN</span>
            <span class="hud-chip__value" id="hud-rescued">00 / 15</span>
          </div>
          <div class="hud-chip">
            <span class="hud-chip__label" id="hud-shift-label">VARDİYA 1</span>
            <span class="hud-chip__value hud-chip__value--brass" id="hud-score">0</span>
          </div>
        </div>
        <button type="button" class="icon-btn" id="btn-pause" aria-label="Oyunu Duraklat">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <rect x="6" y="5" width="4" height="14" rx="1"></rect>
            <rect x="14" y="5" width="4" height="14" rx="1"></rect>
          </svg>
        </button>
      </div>
      <div class="pulse-strip" id="pulse-strip" role="button" tabindex="0" aria-label="Ses Nabzı Monitörü">
        <span class="pulse-label">SES NABZI</span>
        <canvas class="pulse-canvas" id="pulse-canvas"></canvas>
        <span class="pulse-status" id="pulse-status">NORMAL</span>
      </div>
    </header>

    <!-- MIDDLE VIEWPORT (ELEVATOR STAGE) -->
    <section class="stage-area" id="stage-area" aria-label="Asansör Koridoru">
      <canvas class="elevator-canvas" id="elevator-canvas"></canvas>

      <div class="stage-hud-top">
        <span class="stage-badge" id="stage-phase-badge">HAZIR</span>
        <span class="stage-badge stage-badge--uv is-hidden" id="stage-uv-badge">UV AKTİF (-45px)</span>
        <span class="stage-badge stage-badge--cctv is-hidden" id="stage-cctv-badge">KAMERA</span>
      </div>

      <div class="urgent-bar is-hidden" id="urgent-bar">
        <div class="urgent-bar__text">
          <span>TAKİPÇİ YAKLAŞIYOR</span>
          <span>KAPIYI KAPAT!</span>
        </div>
        <div class="urgent-bar__track">
          <div class="urgent-bar__fill" id="urgent-bar-fill"></div>
        </div>
      </div>

      <div class="stage-toast is-hidden" id="stage-toast" role="status" aria-live="polite"></div>

      <div class="whisper-banner is-hidden" id="whisper-banner">
        <div class="whisper-banner__speaker" id="whisper-speaker">KORİDOR SESİ</div>
        <div id="whisper-text"></div>
      </div>
    </section>

    <!-- BOTTOM THUMB-ZONE -->
    <footer class="thumb-zone" aria-label="İnceleme ve Karar Kontrolleri">
      <div class="swipe-bar-trigger" id="swipe-up-handle" role="region" aria-label="Kimlik veya yolcu listesini yukarı kaydırarak aç">
        <span class="swipe-pill"></span>
        <span>Yukarı kaydır: Liste & Kimlik</span>
      </div>

      <div class="tool-row" role="toolbar" aria-label="İnceleme Araçları">
        <button type="button" class="tool-btn" id="btn-tool-uv" aria-pressed="false">
          <span class="tool-btn__icon" aria-hidden="true">🔦</span>
          <span class="tool-btn__label">UV Fener</span>
        </button>
        <button type="button" class="tool-btn" id="btn-tool-id">
          <span class="tool-btn__icon" aria-hidden="true">🪪</span>
          <span class="tool-btn__label">Kimlik</span>
        </button>
        <button type="button" class="tool-btn" id="btn-tool-manifest">
          <span class="tool-btn__icon" aria-hidden="true">📋</span>
          <span class="tool-btn__label">Yolcu Listesi</span>
        </button>
        <button type="button" class="tool-btn" id="btn-tool-cctv" aria-pressed="false">
          <span class="tool-btn__icon" aria-hidden="true">📹</span>
          <span class="tool-btn__label">Kamera</span>
        </button>
      </div>

      <div class="decision-row">
        <button type="button" class="decision-btn decision-btn--seal" id="btn-seal" style="min-height: 62px; font-size: 15px;">
          <span id="btn-seal-label">Kapıyı Kapat &nbsp;&gt;|&lt;</span>
          <span class="decision-btn__sub" id="btn-seal-sub">YOLCULAR KENDİ BİNER • ANOMALİ GELİRSE KAPAT</span>
        </button>
      </div>
    </footer>

    <!-- TAP / LONG-PRESS HINT POPOVER -->
    <div class="hint-popover is-hidden" id="hint-popover" role="dialog" aria-live="polite">
      <div>
        <div class="hint-popover__title" id="hint-title">İPUCU</div>
        <div class="hint-popover__body" id="hint-body"></div>
      </div>
      <button type="button" class="icon-btn" id="btn-hint-close" aria-label="İpucunu kapat">✕</button>
    </div>

    <!-- ID CARD BOTTOM SHEET -->
    <div class="sheet-backdrop is-hidden" id="sheet-id-backdrop">
      <div class="sheet-panel" id="sheet-id-panel" role="dialog" aria-modal="true" aria-labelledby="sheet-id-title">
        <div class="sheet-drag-header" id="sheet-id-drag">
          <span class="sheet-handle"></span>
          <div class="sheet-title-row">
            <h2 class="sheet-title" id="sheet-id-title">Yolcu Kimlik Kartı</h2>
            <button type="button" class="icon-btn" id="btn-close-id" aria-label="Kimliği kapat">✕</button>
          </div>
        </div>
        <div class="sheet-body">
          <div id="id-card-container"></div>
          <div class="sheet-action-row">
            <button type="button" class="secondary-btn" id="btn-id-uv-toggle">UV Mühür Kontrolü</button>
            <button type="button" class="secondary-btn" id="btn-id-zoom-toggle">Büyüt / Küçült</button>
          </div>
        </div>
      </div>
    </div>

    <!-- MANIFEST / RULES BOTTOM SHEET -->
    <div class="sheet-backdrop is-hidden" id="sheet-manifest-backdrop">
      <div class="sheet-panel" id="sheet-manifest-panel" role="dialog" aria-modal="true" aria-labelledby="sheet-manifest-title">
        <div class="sheet-drag-header" id="sheet-manifest-drag">
          <span class="sheet-handle"></span>
          <div class="sheet-title-row">
            <h2 class="sheet-title" id="sheet-manifest-title">Yolcu Listesi & Saha Rehberi</h2>
            <button type="button" class="icon-btn" id="btn-close-manifest" aria-label="Listeyi kapat">✕</button>
          </div>
        </div>
        <div class="sheet-body">
          <div class="sheet-tabs" role="tablist">
            <button type="button" class="tab-btn is-active" id="tab-boarded" role="tab">İçeridekiler</button>
            <button type="button" class="tab-btn" id="tab-building" role="tab">Bina Kaydı</button>
            <button type="button" class="tab-btn" id="tab-codex" role="tab">Anomaliler</button>
          </div>
          <div id="manifest-content" style="display:flex;flex-direction:column;gap:8px;"></div>
        </div>
      </div>
    </div>

    <!-- MAIN MENU OVERLAY -->
    <div class="overlay-screen" id="screen-menu">
      <div class="menu-hero">
        <span class="menu-led">50F → 01F</span>
        <h1 class="menu-title">Elevator</h1>
        <p class="menu-subtitle">
          Karşıdan gelenler asansöre biner. İnsanlara izin ver, canavarları kapıyı kapatarak dışarıda tut.
        </p>
      </div>

      <div class="menu-panel">
        <div class="menu-stats-row">
          <div class="stat-card">
            <div class="stat-card__label">EN YÜKSEK</div>
            <div class="stat-card__val" id="menu-highscore">0</div>
          </div>
          <div class="stat-card">
            <div class="stat-card__label">REKOR</div>
            <div class="stat-card__val" id="menu-best-rescued">0 / 15</div>
          </div>
          <div class="stat-card">
            <div class="stat-card__label">KEŞİF</div>
            <div class="stat-card__val" id="menu-codex-count">0 / 12</div>
          </div>
        </div>

        <button type="button" class="primary-btn primary-btn--brass is-hidden" id="btn-resume-save">
          Vardiyaya Devam Et
        </button>

        <div class="difficulty-selector" role="group" aria-label="Zorluk Seviyesi">
          <button type="button" class="diff-btn" id="btn-diff-easy">
            <span>Kolay</span>
            <span class="diff-btn__sub">Yavaş</span>
          </button>
          <button type="button" class="diff-btn is-selected" id="btn-diff-medium">
            <span>Orta</span>
            <span class="diff-btn__sub">Standart</span>
          </button>
          <button type="button" class="diff-btn diff-btn--hard" id="btn-diff-hard">
            <span>Zor</span>
            <span class="diff-btn__sub">Hızlı</span>
          </button>
        </div>

        <div class="mode-selector" role="group" aria-label="Oyun Modu">
          <button type="button" class="mode-btn is-selected" id="btn-mode-classic">
            <span>Klasik (50F → 1F)</span>
            <span class="mode-btn__sub" id="menu-shift-sub">Vardiya 1</span>
          </button>
          <button type="button" class="mode-btn" id="btn-mode-endless">
            <span>Sonsuz (B1F → ∞)</span>
            <span class="mode-btn__sub">Tek Hata = Son</span>
          </button>
        </div>

        <button type="button" class="primary-btn" id="btn-start-game">Başlat</button>
      </div>

      <div class="menu-footer">
        <button type="button" class="install-btn is-hidden" id="btn-pwa-install">
          <span>📲</span>
          <span>Telefona Kur</span>
        </button>
        <div class="menu-util-row">
          <button type="button" class="secondary-btn" id="btn-menu-codex">Rehber</button>
          <button type="button" class="secondary-btn" id="btn-menu-sound">Ses: Açık</button>
          <button type="button" class="secondary-btn" id="btn-menu-haptics">Titreşim: Açık</button>
        </div>
        <a
          class="apk-download-link"
          id="link-apk-download"
          href="https://github.com/clight0/the-last-elevator/releases/latest"
          target="_blank"
          rel="noopener noreferrer"
        >
          <span aria-hidden="true">⬇️</span>
          <span>Android APK İndir</span>
        </a>
      </div>
    </div>

    <!-- RESULT / GAME OVER OVERLAY -->
    <div class="overlay-screen is-hidden" id="screen-result">
      <div class="menu-hero">
        <span class="menu-led" id="result-badge">RAPOR</span>
        <h2 class="menu-title" id="result-title" style="font-size:28px;">Oyun Bitti</h2>
        <p class="menu-subtitle" id="result-summary"></p>
      </div>

      <div class="menu-panel">
        <div class="menu-stats-row">
          <div class="stat-card">
            <div class="stat-card__label">KURTARILAN</div>
            <div class="stat-card__val" id="result-rescued">0</div>
          </div>
          <div class="stat-card">
            <div class="stat-card__label">ENGELLENEN</div>
            <div class="stat-card__val" id="result-caught">0</div>
          </div>
          <div class="stat-card">
            <div class="stat-card__label">PUAN</div>
            <div class="stat-card__val" id="result-score">0</div>
          </div>
        </div>
        <button type="button" class="primary-btn" id="btn-result-retry">Tekrar Oyna</button>
        <button type="button" class="secondary-btn" id="btn-result-menu">Ana Menüye Dön</button>
      </div>
      <div></div>
    </div>

    <!-- PAUSE MODAL -->
    <div class="modal-backdrop is-hidden" id="modal-pause" role="dialog" aria-modal="true" aria-labelledby="pause-title">
      <div class="modal-card">
        <h2 class="modal-card__title" id="pause-title">Duraklatıldı</h2>
        <p class="modal-card__text">Asansör katlar arasında bekliyor. İlerlemeniz otomatik kaydedildi.</p>
        <div class="modal-actions">
          <button type="button" class="primary-btn primary-btn--brass" id="btn-pause-resume">Devam Et</button>
          <button type="button" class="secondary-btn" id="btn-pause-sound">Ses: Açık</button>
          <button type="button" class="secondary-btn" id="btn-pause-haptics">Titreşim: Açık</button>
          <button type="button" class="secondary-btn" id="btn-pause-restart">Vardiyayı Yeniden Başlat</button>
          <button type="button" class="secondary-btn" id="btn-pause-menu">Ana Menüye Dön</button>
        </div>
      </div>
    </div>

    <!-- ANDROID EXIT CONFIRM MODAL -->
    <div class="modal-backdrop is-hidden" id="modal-exit" role="dialog" aria-modal="true" aria-labelledby="exit-title">
      <div class="modal-card">
        <h2 class="modal-card__title" id="exit-title">Çıkış Onayı</h2>
        <p class="modal-card__text">Oyundan çıkmak istiyor musunuz?</p>
        <div class="modal-actions--row">
          <button type="button" class="secondary-btn" id="btn-exit-cancel">İptal</button>
          <button type="button" class="primary-btn" id="btn-exit-confirm">Çıkış Yap</button>
        </div>
      </div>
    </div>

    <!-- IOS INSTALL GUIDE MODAL -->
    <div class="modal-backdrop is-hidden" id="modal-ios" role="dialog" aria-modal="true" aria-labelledby="ios-title">
      <div class="modal-card">
        <h2 class="modal-card__title" id="ios-title">Ana Ekrana Ekle</h2>
        <p class="modal-card__text">
          Safari'de alt menüden <strong>Paylaş</strong> simgesine dokunun ve
          <strong>"Ana Ekrana Ekle"</strong> seçeneğini seçin. Oyun çevrimdışı tam ekran açılır.
        </p>
        <button type="button" class="primary-btn primary-btn--brass" id="btn-ios-close">Anladım</button>
      </div>
    </div>
  </main>
  `;
}
