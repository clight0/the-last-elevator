import { ICONS } from './icons';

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
      <div class="menu-backdrop-fx" aria-hidden="true"></div>

      <div class="menu-hero">
        <div class="elevator-dial-wrap" aria-hidden="true">
          <svg class="elevator-dial" viewBox="0 0 220 118" fill="none" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <linearGradient id="dialBrass" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#e3b95d" />
                <stop offset="50%" stop-color="#a87c29" />
                <stop offset="100%" stop-color="#4e3811" />
              </linearGradient>
              <radialGradient id="dialPlate" cx="50%" cy="100%" r="90%">
                <stop offset="0%" stop-color="#221e17" stop-opacity="0.92" />
                <stop offset="68%" stop-color="#101216" stop-opacity="0.96" />
                <stop offset="100%" stop-color="#07080b" stop-opacity="0.98" />
              </radialGradient>
              <radialGradient id="dialGlow" cx="50%" cy="96%" r="55%">
                <stop offset="0%" stop-color="#dc2626" stop-opacity="0.34" />
                <stop offset="55%" stop-color="#c89b3c" stop-opacity="0.12" />
                <stop offset="100%" stop-color="#000000" stop-opacity="0" />
              </radialGradient>
            </defs>
            <path d="M 14 108 A 96 96 0 0 1 206 108 Z" fill="url(#dialPlate)" stroke="url(#dialBrass)" stroke-width="2.5" />
            <path d="M 22 108 A 88 88 0 0 1 198 108 Z" fill="url(#dialGlow)" stroke="rgba(227,185,93,0.22)" stroke-width="1" />
            <path d="M 30 108 A 80 80 0 0 1 190 108" stroke="rgba(227,185,93,0.16)" stroke-width="1" stroke-dasharray="2 6" />
            <!-- Graduated floor ticks -->
            <g stroke="#c89b3c" stroke-linecap="round">
              <line x1="25" y1="108" x2="36" y2="108" stroke-width="2" />
              <line x1="30" y1="81" x2="38" y2="84" stroke-width="1.2" opacity="0.6" />
              <line x1="42" y1="58" x2="50" y2="64" stroke-width="2" />
              <line x1="60" y1="40" x2="66" y2="47" stroke-width="1.2" opacity="0.6" />
              <line x1="84" y1="27" x2="88" y2="36" stroke-width="2" />
              <line x1="110" y1="22" x2="110" y2="31" stroke-width="1.4" opacity="0.65" />
              <line x1="136" y1="27" x2="132" y2="36" stroke-width="2" />
              <line x1="160" y1="40" x2="154" y2="47" stroke-width="1.2" opacity="0.6" />
              <line x1="178" y1="58" x2="170" y2="64" stroke-width="2" />
              <line x1="190" y1="81" x2="182" y2="84" stroke-width="1.2" opacity="0.6" />
              <line x1="195" y1="108" x2="184" y2="108" stroke="#ef4444" stroke-width="2.2" />
            </g>
            <!-- Floor labels -->
            <g fill="#d9b974" font-family="'JetBrains Mono', monospace" font-size="9" font-weight="700" text-anchor="middle">
              <text x="45" y="102">50</text>
              <text x="58" y="72">40</text>
              <text x="90" y="48">30</text>
              <text x="130" y="48">20</text>
              <text x="162" y="72">10</text>
              <text x="174" y="102" fill="#f87171">01</text>
            </g>
            <!-- Trembling antique brass needle -->
            <g class="dial-needle">
              <polygon points="110,108 106.5,103 110,33 113.5,103" fill="#e3b95d" />
              <polygon points="110,108 108.5,103 110,33 110,108" fill="#fef3c7" opacity="0.55" />
            </g>
            <circle cx="110" cy="108" r="9" fill="#1b1812" stroke="url(#dialBrass)" stroke-width="2.2" />
            <circle cx="110" cy="108" r="3.2" fill="#ef4444" />
            <line x1="10" y1="108" x2="210" y2="108" stroke="url(#dialBrass)" stroke-width="2.5" />
          </svg>
        </div>

        <span class="menu-led">
          <span class="menu-led__dot" aria-hidden="true"></span>
          <span>50F ▼ 01F · KABİN #04</span>
        </span>

        <div class="menu-title-plaque">
          <span class="menu-eyebrow">SON ASANSÖR</span>
          <h1 class="menu-title">ELEVATOR</h1>
        </div>
        <p class="menu-subtitle">
          50. Kattan 1. Kata • Sadece İnsanları İçeri Al
        </p>
      </div>

      <div class="menu-panel menu-panel--cop">
        <span class="cop-rivet cop-rivet--tl" aria-hidden="true"></span>
        <span class="cop-rivet cop-rivet--tr" aria-hidden="true"></span>
        <span class="cop-rivet cop-rivet--bl" aria-hidden="true"></span>
        <span class="cop-rivet cop-rivet--br" aria-hidden="true"></span>

        <button type="button" class="board-preview-strip" id="menu-board-strip" aria-label="Mesaj Panosu ve Yönetici Panelini Aç">
          <span class="board-strip-icon" id="menu-board-strip-icon">${ICONS.megaphone}</span>
          <span class="board-strip-text" id="menu-board-strip-text">Mesaj Panosu · Admin duyuruları</span>
          <span class="board-strip-new is-hidden" id="menu-board-new-dot">Yeni</span>
          <span class="board-strip-arrow" aria-hidden="true">›</span>
        </button>

        <div class="menu-stats-row">
          <div class="stat-card">
            <div class="stat-card__label">EN İYİ KURTARMA</div>
            <div class="stat-card__val" id="menu-best-rescued">0 / 15</div>
            <div class="stat-bar" aria-hidden="true">
              <div class="stat-bar__fill" id="menu-best-bar" style="width: 0%"></div>
            </div>
          </div>
          <div class="stat-card">
            <div class="stat-card__label">AÇILAN SONLAR</div>
            <div class="stat-card__val" id="menu-endings-count">0 / 3</div>
            <div class="stat-bar" aria-hidden="true">
              <div class="stat-bar__fill stat-bar__fill--crimson" id="menu-endings-bar" style="width: 0%"></div>
            </div>
          </div>
        </div>

        <button type="button" class="primary-btn primary-btn--brass is-hidden" id="btn-resume-save">
          Devam Et
        </button>

        <div class="cop-section-label">
          <span>HAT HIZI / TEHLİKE SEVİYESİ</span>
        </div>
        <div class="difficulty-selector" role="group" aria-label="Zorluk Seviyesi">
          <button type="button" class="diff-btn diff-btn--easy" id="btn-diff-easy">
            <span class="diff-lamp" aria-hidden="true"></span>
            <span class="diff-btn__name">Kolay</span>
            <span class="diff-btn__sub">Yavaş</span>
          </button>
          <button type="button" class="diff-btn is-selected" id="btn-diff-medium">
            <span class="diff-lamp" aria-hidden="true"></span>
            <span class="diff-btn__name">Orta</span>
            <span class="diff-btn__sub">Standart</span>
          </button>
          <button type="button" class="diff-btn diff-btn--hard" id="btn-diff-hard">
            <span class="diff-lamp" aria-hidden="true"></span>
            <span class="diff-btn__name">Zor</span>
            <span class="diff-btn__sub">Hızlı</span>
          </button>
        </div>

        <button type="button" class="primary-btn primary-btn--launch" id="btn-start-game">
          <span class="launch-chevron" aria-hidden="true">▼</span>
          <span>İNİŞİ BAŞLAT</span>
        </button>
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
    <div class="overlay-screen overlay-screen--result is-hidden" id="screen-result">
      <div class="menu-backdrop-fx" aria-hidden="true"></div>
      <div class="menu-hero">
        <span class="menu-led" id="result-badge">SON</span>
        <h2 class="menu-title result-title" id="result-title">HERKES KURTULDU</h2>
        <p class="menu-subtitle" id="result-summary"></p>
      </div>

      <div class="menu-panel menu-panel--cop">
        <span class="cop-rivet cop-rivet--tl" aria-hidden="true"></span>
        <span class="cop-rivet cop-rivet--tr" aria-hidden="true"></span>
        <span class="cop-rivet cop-rivet--bl" aria-hidden="true"></span>
        <span class="cop-rivet cop-rivet--br" aria-hidden="true"></span>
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
        <button type="button" class="primary-btn primary-btn--launch" id="btn-result-retry">Tekrar Oyna</button>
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
