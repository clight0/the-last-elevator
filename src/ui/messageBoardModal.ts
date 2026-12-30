import {
  clearAdminToken,
  deleteAdminMessage,
  fetchAnnouncementsWithPolicy,
  getAdminToken,
  markMessagesSeen,
  normalizeUpdatePolicy,
  publishAdminMessage,
  saveAdminUpdatePolicy,
  verifyAndSaveAdminToken,
  type AnnouncementMessage,
  type UpdatePolicy,
} from '../services/announcements';
import { escapeHtml, ICONS } from './icons';

const CATEGORY_META: Record<string, { label: string; cls: string }> = {
  duyuru: { label: 'Duyuru', cls: 'cat-duyuru' },
  guncelleme: { label: 'Güncelleme', cls: 'cat-guncelleme' },
  etkinlik: { label: 'Etkinlik', cls: 'cat-etkinlik' },
  onemli: { label: 'Önemli', cls: 'cat-onemli' },
};

function formatTrDate(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('tr-TR', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return '';
  }
}

export interface OpenMessageBoardOptions {
  initialMessages?: AnnouncementMessage[] | null;
  initialUpdatePolicy?: UpdatePolicy | null;
  latestReleaseVersion?: string;
  onMessagesChanged?: (messages: AnnouncementMessage[]) => void;
  onPolicyChanged?: (policy: UpdatePolicy) => void;
}

export function openMessageBoardModal({
  initialMessages = null,
  initialUpdatePolicy = null,
  latestReleaseVersion = '',
  onMessagesChanged,
  onPolicyChanged,
}: OpenMessageBoardOptions = {}): void {
  const existing = document.getElementById('message-board-backdrop');
  if (existing) existing.remove();

  let messages: AnnouncementMessage[] = Array.isArray(initialMessages) ? [...initialMessages] : [];
  let updatePolicy: UpdatePolicy = normalizeUpdatePolicy(initialUpdatePolicy);
  let adminExpanded = false;
  let adminFeedback = { text: '', isError: false };
  let updateFeedback = { text: '', isError: false };

  const backdrop = document.createElement('div');
  backdrop.id = 'message-board-backdrop';
  backdrop.className = 'modal-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-labelledby', 'board-modal-title');

  const host = document.getElementById('game-frame') || document.body;
  host.appendChild(backdrop);

  const renderAdminSection = (): void => {
    const section = backdrop.querySelector<HTMLElement>('#board-admin-section');
    const toggleBtn = backdrop.querySelector<HTMLButtonElement>('#toggle-admin-panel-btn');
    if (!section) return;

    const isAdmin = Boolean(getAdminToken());
    toggleBtn?.classList.toggle('is-admin-active', isAdmin);
    section.classList.toggle('is-hidden', !adminExpanded);

    if (!adminExpanded) return;

    if (!isAdmin) {
      section.innerHTML = `
        <div class="admin-panel-box">
          <div class="admin-panel-head">
            <span class="admin-panel-title">${ICONS.shield}<span>Yönetici Girişi</span></span>
          </div>
          <p class="admin-helper-text">
            Oyuncuların tamamına oyun içi mesaj göndermek ve güncelleme bildirimlerini yönetmek için GitHub erişim anahtarınızı (Personal Access Token - Contents: Read &amp; Write) bir kez girin. Anahtar yalnızca bu cihazda saklanır.
          </p>
          <div class="admin-token-row">
            <input
              type="password"
              id="admin-token-input"
              class="board-input"
              placeholder="github_pat_..."
              autocomplete="off"
              spellcheck="false"
            />
            <button type="button" id="admin-login-btn" class="admin-login-btn">Giriş Yap</button>
          </div>
          ${
            adminFeedback.text
              ? `<div class="admin-feedback ${adminFeedback.isError ? 'err' : 'ok'}">${escapeHtml(adminFeedback.text)}</div>`
              : ''
          }
        </div>
      `;

      section.querySelector('#admin-login-btn')?.addEventListener('click', async () => {
        const input = section.querySelector<HTMLInputElement>('#admin-token-input');
        const btn = section.querySelector<HTMLButtonElement>('#admin-login-btn');
        if (!input || !btn) return;
        btn.disabled = true;
        btn.textContent = '...';
        const res = await verifyAndSaveAdminToken(input.value);
        if (res.ok) {
          adminFeedback = { text: 'Yönetici girişi başarılı!', isError: false };
          renderAdminSection();
          renderMessagesList();
        } else {
          adminFeedback = { text: res.error || 'Giriş başarısız.', isError: true };
          renderAdminSection();
        }
      });
      return;
    }

    section.innerHTML = `
      <div class="admin-panel-box">
        <div class="admin-panel-head">
          <span class="admin-panel-title">${ICONS.shield}<span>Admin Mesaj Gönder</span></span>
          <button type="button" id="admin-logout-btn" class="admin-logout-btn">Çıkış</button>
        </div>
        <input
          type="text"
          id="admin-msg-title"
          class="board-input"
          placeholder="Başlık (ör. Yeni Güncelleme Duyurusu)"
          maxlength="90"
        />
        <textarea
          id="admin-msg-body"
          class="board-textarea"
          placeholder="Oyunculara iletilecek mesajınızı yazın..."
          rows="3"
          maxlength="800"
        ></textarea>
        <div class="admin-options-row">
          <select id="admin-msg-category" class="board-select" aria-label="Kategori">
            <option value="duyuru">Duyuru</option>
            <option value="guncelleme">Güncelleme</option>
            <option value="etkinlik">Etkinlik</option>
            <option value="onemli">Önemli</option>
          </select>
          <label class="admin-check">
            <input type="checkbox" id="admin-msg-pinned" />
            <span>Üstte sabitle</span>
          </label>
          <label class="admin-check">
            <input type="checkbox" id="admin-msg-popup" checked />
            <span>Girişte pop-up olarak göster</span>
          </label>
        </div>
        <button type="button" id="admin-publish-btn" class="primary-btn admin-publish-btn">
          <span class="btn-svg-icon">${ICONS.megaphone}</span>
          <span>Tüm Oyunculara Gönder</span>
        </button>
        ${
          adminFeedback.text
            ? `<div class="admin-feedback ${adminFeedback.isError ? 'err' : 'ok'}">${escapeHtml(adminFeedback.text)}</div>`
            : ''
        }

        <div class="admin-update-section">
          <div class="admin-panel-head">
            <span class="admin-panel-title">${ICONS.download}<span>Güncelleme Bildirimi</span></span>
            <span class="admin-update-status ${updatePolicy.enabled ? 'is-on' : 'is-off'}">
              ${updatePolicy.enabled ? `Açık · v${escapeHtml(updatePolicy.version)}${updatePolicy.mandatory ? ' (Zorunlu)' : ''}` : 'Kapalı'}
            </span>
          </div>
          <p class="admin-helper-text">
            Otomatik güncelleme bildirimi kapalıdır. Sadece buradan açtığınız sürüm için oyunculara güncelleme penceresi gösterilir.
          </p>
          <input
            type="text"
            id="admin-upd-version"
            class="board-input"
            placeholder="Sürüm (ör. ${escapeHtml(latestReleaseVersion || '1.0.1')})"
            value="${escapeHtml(updatePolicy.version || latestReleaseVersion || '')}"
            maxlength="24"
          />
          <input
            type="text"
            id="admin-upd-note"
            class="board-input"
            placeholder="Kısa güncelleme notu (isteğe bağlı)"
            value="${escapeHtml(updatePolicy.note || '')}"
            maxlength="140"
          />
          <label class="admin-check">
            <input type="checkbox" id="admin-upd-mandatory" ${updatePolicy.mandatory ? 'checked' : ''} />
            <span>Zorunlu güncelleme olsun (kapatılamaz)</span>
          </label>
          <div class="modal-actions--row">
            <button type="button" id="admin-upd-enable-btn" class="primary-btn admin-upd-btn">
              <span>Bildirimi Aç</span>
            </button>
            <button type="button" id="admin-upd-disable-btn" class="secondary-btn admin-upd-btn">
              <span>Bildirimi Kapat</span>
            </button>
          </div>
          ${
            updateFeedback.text
              ? `<div class="admin-feedback ${updateFeedback.isError ? 'err' : 'ok'}">${escapeHtml(updateFeedback.text)}</div>`
              : ''
          }
        </div>
      </div>
    `;

    section.querySelector('#admin-logout-btn')?.addEventListener('click', () => {
      clearAdminToken();
      adminFeedback = { text: '', isError: false };
      updateFeedback = { text: '', isError: false };
      renderAdminSection();
      renderMessagesList();
    });

    section.querySelector('#admin-upd-enable-btn')?.addEventListener('click', async () => {
      const verEl = section.querySelector<HTMLInputElement>('#admin-upd-version');
      const noteEl = section.querySelector<HTMLInputElement>('#admin-upd-note');
      const mandEl = section.querySelector<HTMLInputElement>('#admin-upd-mandatory');
      const btn = section.querySelector<HTMLButtonElement>('#admin-upd-enable-btn');
      if (!btn) return;
      btn.disabled = true;
      btn.textContent = 'Kaydediliyor...';
      const res = await saveAdminUpdatePolicy({
        enabled: true,
        version: verEl?.value || latestReleaseVersion || '',
        mandatory: Boolean(mandEl?.checked),
        note: noteEl?.value || '',
      });
      if (res.ok && res.updatePolicy) {
        updatePolicy = res.updatePolicy;
        onPolicyChanged?.(updatePolicy);
        updateFeedback = {
          text: `v${updatePolicy.version} güncelleme bildirimi açıldı!`,
          isError: false,
        };
      } else {
        updateFeedback = { text: res.error || 'Kaydedilemedi.', isError: true };
      }
      renderAdminSection();
    });

    section.querySelector('#admin-upd-disable-btn')?.addEventListener('click', async () => {
      const btn = section.querySelector<HTMLButtonElement>('#admin-upd-disable-btn');
      if (!btn) return;
      btn.disabled = true;
      btn.textContent = 'Kapatılıyor...';
      const res = await saveAdminUpdatePolicy({
        enabled: false,
        version: updatePolicy.version || latestReleaseVersion || '',
        mandatory: false,
        note: '',
      });
      if (res.ok && res.updatePolicy) {
        updatePolicy = res.updatePolicy;
        onPolicyChanged?.(updatePolicy);
        updateFeedback = { text: 'Güncelleme bildirimi kapatıldı.', isError: false };
      } else {
        updateFeedback = { text: res.error || 'Kapatılamadı.', isError: true };
      }
      renderAdminSection();
    });

    section.querySelector('#admin-publish-btn')?.addEventListener('click', async () => {
      const titleEl = section.querySelector<HTMLInputElement>('#admin-msg-title');
      const bodyEl = section.querySelector<HTMLTextAreaElement>('#admin-msg-body');
      const catEl = section.querySelector<HTMLSelectElement>('#admin-msg-category');
      const pinEl = section.querySelector<HTMLInputElement>('#admin-msg-pinned');
      const popEl = section.querySelector<HTMLInputElement>('#admin-msg-popup');
      const btn = section.querySelector<HTMLButtonElement>('#admin-publish-btn');
      if (!btn || !titleEl || !bodyEl) return;

      btn.disabled = true;
      btn.innerHTML = `<span class="btn-svg-icon">${ICONS.megaphone}</span><span>Gönderiliyor...</span>`;

      const res = await publishAdminMessage({
        title: titleEl.value,
        body: bodyEl.value,
        category: catEl?.value || 'duyuru',
        pinned: Boolean(pinEl?.checked),
        showPopup: Boolean(popEl?.checked),
      });

      if (res.ok && res.messages) {
        messages = res.messages;
        markMessagesSeen(messages);
        onMessagesChanged?.(messages);
        adminFeedback = { text: 'Mesaj tüm oyunculara yayınlandı!', isError: false };
        renderAdminSection();
        renderMessagesList();
      } else {
        adminFeedback = { text: res.error || 'Mesaj gönderilemedi.', isError: true };
        btn.disabled = false;
        btn.innerHTML = `<span class="btn-svg-icon">${ICONS.megaphone}</span><span>Tüm Oyunculara Gönder</span>`;
        const oldFb = section.querySelector('.admin-feedback');
        if (oldFb) oldFb.remove();
        const fb = document.createElement('div');
        fb.className = 'admin-feedback err';
        fb.textContent = adminFeedback.text;
        section.querySelector('.admin-panel-box')?.appendChild(fb);
      }
    });
  };

  const renderMessagesList = (): void => {
    const listEl = backdrop.querySelector<HTMLElement>('#board-messages-list');
    if (!listEl) return;

    const isAdmin = Boolean(getAdminToken());
    if (!messages.length) {
      listEl.innerHTML = `
        <div class="board-empty">Henüz yayınlanmış bir duyuru bulunmuyor.</div>
      `;
      return;
    }

    listEl.innerHTML = messages
      .map((msg) => {
        const meta = CATEGORY_META[msg.category] || CATEGORY_META.duyuru;
        const dateStr = formatTrDate(msg.createdAt);
        return `
          <article class="board-msg-card ${msg.pinned ? 'is-pinned' : ''}" data-msg-id="${escapeHtml(msg.id)}">
            <div class="board-msg-head">
              <div class="board-msg-badges">
                <span class="board-cat-pill ${meta.cls}">${escapeHtml(meta.label)}</span>
                ${msg.pinned ? `<span class="board-pin-pill">${ICONS.pin}<span>Sabit</span></span>` : ''}
              </div>
              <div class="board-msg-right">
                <span class="board-msg-date">${escapeHtml(dateStr)}</span>
                ${
                  isAdmin
                    ? `<button type="button" class="board-delete-btn" data-delete-msg="${escapeHtml(msg.id)}" aria-label="Mesajı sil" title="Sil">${ICONS.trash}</button>`
                    : ''
                }
              </div>
            </div>
            <h3 class="board-msg-title">${escapeHtml(msg.title)}</h3>
            <p class="board-msg-body">${escapeHtml(msg.body)}</p>
          </article>
        `;
      })
      .join('');

    listEl.querySelectorAll<HTMLButtonElement>('[data-delete-msg]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.deleteMsg;
        if (!id) return;
        btn.disabled = true;
        const res = await deleteAdminMessage(id);
        if (res.ok && res.messages) {
          messages = res.messages;
          markMessagesSeen(messages);
          onMessagesChanged?.(messages);
          adminFeedback = { text: 'Mesaj silindi.', isError: false };
          renderAdminSection();
          renderMessagesList();
        } else {
          adminFeedback = { text: res.error || 'Silinemedi.', isError: true };
          btn.disabled = false;
          renderAdminSection();
        }
      });
    });
  };

  backdrop.innerHTML = `
    <div class="modal-card board-modal-card">
      <header class="board-modal-header">
        <div class="board-title-group">
          <div class="board-header-icon">${ICONS.megaphone}</div>
          <div>
            <h2 id="board-modal-title" class="board-title-sm">Mesaj Panosu</h2>
            <p class="board-sub">Admin Duyuruları</p>
          </div>
        </div>
        <div class="board-header-actions">
          <button type="button" id="refresh-board-btn" class="board-icon-btn" aria-label="Yenile" title="Yenile">
            ${ICONS.refresh}
          </button>
          <button type="button" id="toggle-admin-panel-btn" class="board-admin-toggle" aria-label="Yönetici paneli">
            ${ICONS.shield}
            <span>Yönetici</span>
          </button>
          <button type="button" id="close-board-btn" class="board-icon-btn" aria-label="Kapat" title="Kapat">
            ${ICONS.close}
          </button>
        </div>
      </header>

      <section id="board-admin-section" class="board-admin-section is-hidden"></section>

      <div class="board-messages-list" id="board-messages-list"></div>
    </div>
  `;

  if (messages.length > 0) {
    markMessagesSeen(messages);
    onMessagesChanged?.(messages);
  }
  renderAdminSection();
  renderMessagesList();

  const reloadMessages = async (): Promise<void> => {
    const refreshBtn = backdrop.querySelector('#refresh-board-btn');
    refreshBtn?.classList.add('is-spinning');
    try {
      const bundle = await fetchAnnouncementsWithPolicy();
      if (!document.body.contains(backdrop)) return;
      messages = bundle.messages;
      updatePolicy = bundle.updatePolicy;
      markMessagesSeen(messages);
      onMessagesChanged?.(messages);
      onPolicyChanged?.(updatePolicy);
      renderMessagesList();
      if (adminExpanded) renderAdminSection();
    } finally {
      refreshBtn?.classList.remove('is-spinning');
    }
  };

  backdrop.querySelector('#refresh-board-btn')?.addEventListener('click', () => {
    void reloadMessages();
  });
  backdrop.querySelector('#toggle-admin-panel-btn')?.addEventListener('click', () => {
    adminExpanded = !adminExpanded;
    adminFeedback = { text: '', isError: false };
    updateFeedback = { text: '', isError: false };
    renderAdminSection();
  });
  backdrop.querySelector('#close-board-btn')?.addEventListener('click', () => backdrop.remove());
  backdrop.addEventListener('click', (ev) => {
    if (ev.target === backdrop) backdrop.remove();
  });

  if (!initialMessages) {
    void reloadMessages();
  }
}

export interface OpenAdminPopupOptions {
  onOpenBoard?: () => void;
  onClose?: () => void;
}

export function openAdminMessagePopup(
  msg: AnnouncementMessage,
  { onOpenBoard, onClose }: OpenAdminPopupOptions = {}
): void {
  if (!msg || !msg.id) return;
  document.getElementById('admin-popup-backdrop')?.remove();

  const meta = CATEGORY_META[msg.category] || CATEGORY_META.duyuru;
  const dateLabel = formatTrDate(msg.createdAt);

  const backdrop = document.createElement('div');
  backdrop.id = 'admin-popup-backdrop';
  backdrop.className = 'modal-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-labelledby', 'admin-popup-title');

  backdrop.innerHTML = `
    <div class="modal-card admin-popup-card">
      <div class="admin-popup-badge-row">
        <span class="admin-popup-icon">${ICONS.megaphone}</span>
        <span class="board-cat-pill ${meta.cls}">${escapeHtml(meta.label)}</span>
        <span class="admin-popup-author">${escapeHtml(msg.author || 'Admin')}${dateLabel ? ` · ${escapeHtml(dateLabel)}` : ''}</span>
      </div>
      <h2 id="admin-popup-title" class="admin-popup-title">${escapeHtml(msg.title)}</h2>
      ${msg.body ? `<p class="admin-popup-body">${escapeHtml(msg.body)}</p>` : ''}
      <div class="modal-actions--row">
        <button type="button" id="admin-popup-board-btn" class="secondary-btn">
          Tüm Duyurular
        </button>
        <button type="button" id="admin-popup-ok-btn" class="primary-btn primary-btn--brass">
          Tamam
        </button>
      </div>
    </div>
  `;

  const host = document.getElementById('game-frame') || document.body;
  host.appendChild(backdrop);

  const dismiss = (openFullBoard = false): void => {
    markMessagesSeen([msg]);
    backdrop.remove();
    onClose?.();
    if (openFullBoard) {
      onOpenBoard?.();
    }
  };

  backdrop.querySelector('#admin-popup-ok-btn')?.addEventListener('click', () => dismiss(false));
  backdrop.querySelector('#admin-popup-board-btn')?.addEventListener('click', () => dismiss(true));
  backdrop.addEventListener('click', (ev) => {
    if (ev.target === backdrop) dismiss(false);
  });
}
