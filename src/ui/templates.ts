export function renderAppShell(): string {
  return `
  <main class="game-frame" id="game-frame">
    <!-- FULL-BLEED ELEVATOR VIEWPORT -->
    <section class="stage-area" id="stage-area" aria-label="Asansör Koridoru">
      <canvas class="elevator-canvas" id="elevator-canvas"></canvas>

      <div class="stage-top-bar">
        <span class="stage-pill" id="stage-floor-pill">50F • ORTA</span>
        <button type="button" class="icon-btn" id="btn-pause" aria-label="Oyunu Duraklat">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <rect x="6" y="5" width="4" height="14" rx="1"></rect>
            <rect x="14" y="5" width="4" height="14" rx="1"></rect>
          </svg>
        </button>
      </div>

      <div class="stage-counter is-hidden" id="stage-counter" aria-live="polite">
        <span class="stage-counter__icon" aria-hidden="true">🧍</span>
        <span id="stage-counter-val">0 / 15</span>
      </div>
    </section>

    <!-- SINGLE-BUTTON BOTTOM THUMB-ZONE -->
    <footer class="thumb-zone" aria-label="Kapı Kontrolü">
      <button type="button" class="close-btn" id="btn-seal">
        <span id="btn-seal-label">KAPIYI KAPAT &nbsp;&gt;|&lt;</span>
        <span class="close-btn__sub" id="btn-seal-sub">SADECE İNSANLARI İÇERİ AL</span>
      </button>
    </footer>

    <!-- MAIN MENU OVERLAY -->
    <div class="overlay-screen" id="screen-menu">
      <div class="menu-hero">
        <span class="menu-led">50F → 01F</span>
        <h1 class="menu-title">Elevator</h1>
        <p class="menu-subtitle">
          50. Kattan 1. Kata • Sadece İnsanları İçeri Al
        </p>
      </div>

      <div class="menu-panel">
        <div class="menu-stats-row">
          <div class="stat-card">
            <div class="stat-card__label">EN İYİ KURTARMA</div>
            <div class="stat-card__val" id="menu-best-rescued">0 / 15</div>
          </div>
          <div class="stat-card">
            <div class="stat-card__label">AÇILAN SONLAR</div>
            <div class="stat-card__val" id="menu-endings-count">0 / 3</div>
          </div>
        </div>

        <button type="button" class="primary-btn primary-btn--brass is-hidden" id="btn-resume-save">
          Devam Et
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

        <button type="button" class="primary-btn" id="btn-start-game">Başlat</button>
      </div>

      <div class="menu-footer">
        <button type="button" class="install-btn is-hidden" id="btn-pwa-install">
          <span>📲</span>
          <span>Telefona Kur</span>
        </button>
        <div class="menu-util-row">
          <button type="button" class="secondary-btn" id="btn-menu-howto">Nasıl Oynanır?</button>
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

    <!-- RESULT / ENDING OVERLAY -->
    <div class="overlay-screen is-hidden" id="screen-result">
      <div class="menu-hero">
        <span class="menu-led" id="result-badge">SON</span>
        <h2 class="menu-title" id="result-title" style="font-size:30px;">HERKES KURTULDU</h2>
        <p class="menu-subtitle" id="result-summary"></p>
      </div>

      <div class="menu-panel">
        <div class="menu-stats-row">
          <div class="stat-card">
            <div class="stat-card__label">KURTARILAN</div>
            <div class="stat-card__val" id="result-rescued">0 / 15</div>
          </div>
          <div class="stat-card">
            <div class="stat-card__label">AÇILAN SON</div>
            <div class="stat-card__val" id="result-endings">0 / 3</div>
          </div>
        </div>
        <button type="button" class="primary-btn" id="btn-result-retry">Tekrar Oyna</button>
        <button type="button" class="secondary-btn" id="btn-result-menu">Ana Menü</button>
      </div>
      <div></div>
    </div>

    <!-- HOW TO PLAY MODAL (3 RULES) -->
    <div class="modal-backdrop is-hidden" id="modal-howto" role="dialog" aria-modal="true" aria-labelledby="howto-title">
      <div class="modal-card">
        <h2 class="modal-card__title" id="howto-title">Nasıl Oynanır?</h2>
        <div class="rule-list">
          <div class="rule-item">
            <strong>1. İnsan Gelirse (2–3 Kişi Olabilir)</strong>
            Aynı katta birden fazla insan (yavaş yaşlı yolcu dahil) gelebilir. Hepsi kabine girip sayaç artana kadar bekle, ardından <strong>Kapıyı Kapat</strong>.
          </div>
          <div class="rule-item">
            <strong>2. Sessiz Taklitçi &amp; Ani Tuzaklar</strong>
            Taklitçiler dönüşürken <strong>ses çıkmaz</strong> — yüzlerine dikkatle odaklan! Koridor boş görünse bile sol/sağ yan kapılardan fırlayan veya ön tavandan düşen canavarlara karşı tetikte ol.
          </div>
          <div class="rule-item">
            <strong>3. Camdan Gözlem &amp; Kovalama</strong>
            Telli cam kapıdan dışarıyı görebilirsin. Kovalama anlarında yolcular girer girmez kapat; hata yaparsan kurtuluş yok.
          </div>
        </div>
        <button type="button" class="primary-btn primary-btn--brass" id="btn-howto-close">Anladım</button>
      </div>
    </div>

    <!-- PAUSE MODAL -->
    <div class="modal-backdrop is-hidden" id="modal-pause" role="dialog" aria-modal="true" aria-labelledby="pause-title">
      <div class="modal-card">
        <h2 class="modal-card__title" id="pause-title">Duraklatıldı</h2>
        <p class="modal-card__text">Asansör katlar arasında bekliyor. İlerlemeniz kaydedildi.</p>
        <div class="modal-actions">
          <button type="button" class="primary-btn primary-btn--brass" id="btn-pause-resume">Devam Et</button>
          <button type="button" class="secondary-btn" id="btn-pause-sound">Ses: Açık</button>
          <button type="button" class="secondary-btn" id="btn-pause-haptics">Titreşim: Açık</button>
          <button type="button" class="secondary-btn" id="btn-pause-restart">Yeniden Başlat</button>
          <button type="button" class="secondary-btn" id="btn-pause-menu">Ana Menü</button>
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
          <strong>"Ana Ekrana Ekle"</strong> seçeneğini seçin.
        </p>
        <button type="button" class="primary-btn primary-btn--brass" id="btn-ios-close">Anladım</button>
      </div>
    </div>
  </main>
  `;
}
