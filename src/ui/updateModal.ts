import { triggerDirectApkDownload } from '../services/updater';
import { escapeHtml, ICONS } from './icons';

export interface UpdateModalData {
  currentVersion?: string;
  latestVersion?: string;
  apkUrl?: string;
  note?: string;
}

export interface ShowUpdateModalOptions {
  mandatory?: boolean;
  onClose?: () => void;
}

export function showUpdateModal(
  updateInfo: UpdateModalData,
  { mandatory = false, onClose }: ShowUpdateModalOptions = {}
): void {
  const existing = document.getElementById('update-modal-backdrop');
  if (existing) existing.remove();

  const currentVer = escapeHtml(updateInfo?.currentVersion || '1.0.0');
  const latestVer = escapeHtml(updateInfo?.latestVersion || currentVer);
  const apkUrl = updateInfo?.apkUrl || '';
  const customNote = String(updateInfo?.note || '').trim();

  const backdrop = document.createElement('div');
  backdrop.id = 'update-modal-backdrop';
  backdrop.className = `modal-backdrop${mandatory ? ' update-modal-forced' : ''}`;
  backdrop.setAttribute('role', mandatory ? 'alertdialog' : 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-labelledby', 'update-modal-title');
  if (mandatory) {
    backdrop.style.cssText = 'position:fixed;inset:0;z-index:9999;';
  }

  backdrop.innerHTML = `
    <div class="modal-card update-modal-card">
      <div class="update-version-badge">v${currentVer} → v${latestVer}</div>
      <h2 id="update-modal-title" class="modal-card__title">
        ${mandatory ? 'Zorunlu Güncelleme!' : 'Yeni Güncelleme Mevcut!'}
      </h2>
      <p class="modal-card__text">
        ${
          customNote
            ? escapeHtml(customNote)
            : mandatory
              ? 'Devam edebilmek için uygulamanın yeni sürümünü indirip kurmanız gerekiyor.'
              : 'Oyuna yeni güncelleme geldi. Şimdi güncellemek ister misiniz?'
        }
      </p>
      <p class="update-subnote">
        ${
          mandatory
            ? 'Aşağıdaki düğmeye bastığınızda yeni sürüm APK dosyası doğrudan indirilmeye başlar.'
            : "Evet'e bastığınızda yeni sürüm APK dosyası doğrudan indirilmeye başlar."
        }
      </p>
      <div class="modal-actions">
        <button type="button" id="confirm-update-btn" class="primary-btn">
          <span class="btn-svg-icon">${ICONS.download}</span>
          <span id="confirm-update-label">${mandatory ? `Şimdi Güncelle (v${latestVer})` : 'Evet, Güncelle'}</span>
        </button>
        ${
          mandatory
            ? ''
            : `
        <button type="button" id="dismiss-update-btn" class="secondary-btn">
          <span>Hayır, Daha Sonra</span>
        </button>
        `
        }
      </div>
    </div>
  `;

  const close = (): void => {
    backdrop.remove();
    onClose?.();
  };

  const confirmBtn = backdrop.querySelector<HTMLButtonElement>('#confirm-update-btn');
  const confirmLabel = backdrop.querySelector<HTMLElement>('#confirm-update-label');
  confirmBtn?.addEventListener('click', () => {
    void triggerDirectApkDownload(apkUrl);
    if (mandatory) {
      if (confirmLabel) {
        confirmLabel.textContent = `İndirme Başlatıldı · Tekrar İndir (v${latestVer})`;
      }
    } else {
      close();
    }
  });

  if (!mandatory) {
    backdrop.querySelector('#dismiss-update-btn')?.addEventListener('click', close);
    backdrop.addEventListener('click', (ev) => {
      if (ev.target === backdrop) close();
    });
  } else {
    backdrop.addEventListener('click', (ev) => {
      ev.stopPropagation();
    });
  }

  const host = mandatory ? document.body : document.getElementById('game-frame') || document.body;
  host.appendChild(backdrop);
}
