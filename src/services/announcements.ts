import seedAnnouncements from '../../announcements.json';

const REPO_SLUG = 'clight0/the-last-elevator';
const FILE_PATH = 'announcements.json';
const CACHE_KEY = 'the_last_elevator_announcements_cache_v1';
const SEEN_KEY = 'the_last_elevator_seen_msgs_v1';
const ADMIN_TOKEN_KEY = 'the_last_elevator_admin_token_v1';
const TIMEOUT_MS = 4500;

export type AnnouncementCategory = 'duyuru' | 'guncelleme' | 'etkinlik' | 'onemli';

export interface AnnouncementMessage {
  id: string;
  title: string;
  body: string;
  category: string;
  pinned: boolean;
  showPopup: boolean;
  author: string;
  createdAt: string;
}

export interface UpdatePolicy {
  enabled: boolean;
  version: string;
  mandatory: boolean;
  note: string;
}

export interface AnnouncementsBundle {
  messages: AnnouncementMessage[];
  updatePolicy: UpdatePolicy;
}

export interface ActionResult<T = Record<string, unknown>> {
  ok: boolean;
  error?: string;
  data?: T;
}

export function encodeUtf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(String(text ?? ''));
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function decodeUtf8Base64(b64: string): string {
  const clean = String(b64 || '').replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

function normalizeMessages(raw: unknown): AnnouncementMessage[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && 'id' in item && 'title' in item && item.id && item.title))
    .map((item) => ({
      id: String(item.id),
      title: String(item.title),
      body: String(item.body || ''),
      category: String(item.category || 'duyuru'),
      pinned: Boolean(item.pinned),
      showPopup: Boolean(item.showPopup),
      author: String(item.author || 'Admin'),
      createdAt: String(item.createdAt || new Date().toISOString()),
    }))
    .sort((a, b) => {
      const pinDiff = Number(b.pinned) - Number(a.pinned);
      if (pinDiff !== 0) return pinDiff;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
}

const DEFAULT_UPDATE_POLICY: Readonly<UpdatePolicy> = Object.freeze({
  enabled: false,
  version: '',
  mandatory: false,
  note: '',
});

export function normalizeUpdatePolicy(raw: unknown): UpdatePolicy {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_UPDATE_POLICY };
  const obj = raw as Record<string, unknown>;
  return {
    enabled: Boolean(obj.enabled),
    version: String(obj.version || '').trim().replace(/^v/i, ''),
    mandatory: Boolean(obj.mandatory),
    note: String(obj.note || '').trim(),
  };
}

function loadCachedBundle(): AnnouncementsBundle {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return {
        messages: normalizeMessages(parsed?.messages || parsed),
        updatePolicy: normalizeUpdatePolicy(parsed?.updatePolicy || seedAnnouncements?.updatePolicy),
      };
    }
  } catch {
    // ignore
  }
  return {
    messages: normalizeMessages(seedAnnouncements?.messages || []),
    updatePolicy: normalizeUpdatePolicy(seedAnnouncements?.updatePolicy),
  };
}

function saveCachedBundle(messages: AnnouncementMessage[], updatePolicy: UpdatePolicy): void {
  try {
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({
        updatedAt: new Date().toISOString(),
        updatePolicy: normalizeUpdatePolicy(updatePolicy),
        messages,
      })
    );
  } catch {
    // ignore
  }
}

export function getAdminToken(): string {
  try {
    return localStorage.getItem(ADMIN_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function clearAdminToken(): void {
  try {
    localStorage.removeItem(ADMIN_TOKEN_KEY);
  } catch {
    // ignore
  }
}

export function getSeenIds(): Set<string> {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    const list: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(list) ? list.map(String) : []);
  } catch {
    return new Set();
  }
}

export function markMessagesSeen(messages: AnnouncementMessage[]): void {
  const seen = getSeenIds();
  for (const msg of messages || []) {
    if (msg?.id) seen.add(String(msg.id));
  }
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(Array.from(seen).slice(-100)));
  } catch {
    // ignore
  }
}

export function getUnreadCount(messages: AnnouncementMessage[]): number {
  const seen = getSeenIds();
  return (messages || []).reduce(
    (count, msg) => count + (msg?.id && !seen.has(String(msg.id)) ? 1 : 0),
    0
  );
}

export function getLatestUnseenPopupMessage(messages: AnnouncementMessage[]): AnnouncementMessage | null {
  const seen = getSeenIds();
  const candidates = (messages || [])
    .filter((msg) => msg?.showPopup === true && msg?.id && !seen.has(String(msg.id)))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return candidates[0] || null;
}

async function fetchWithTimeout(url: string, options: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, {
      cache: 'no-store',
      ...options,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchAnnouncementsWithPolicy(): Promise<AnnouncementsBundle> {
  const token = getAdminToken();
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  // 1) GitHub Contents API (gecikmesiz / güncel)
  try {
    const res = await fetchWithTimeout(
      `https://api.github.com/repos/${REPO_SLUG}/contents/${FILE_PATH}?ref=main`,
      { headers }
    );
    if (res.ok) {
      const json = (await res.json()) as { content?: string };
      if (json?.content) {
        const decoded = decodeUtf8Base64(json.content);
        const parsed = JSON.parse(decoded) as Record<string, unknown>;
        const messages = normalizeMessages(parsed?.messages || []);
        const updatePolicy = normalizeUpdatePolicy(parsed?.updatePolicy);
        saveCachedBundle(messages, updatePolicy);
        return { messages, updatePolicy };
      }
    }
  } catch {
    // raw fallback'e geç
  }

  // 2) raw.githubusercontent.com yedeği (CGNAT / hız limiti dostu)
  try {
    const res = await fetchWithTimeout(
      `https://raw.githubusercontent.com/${REPO_SLUG}/main/${FILE_PATH}?t=${Date.now()}`
    );
    if (res.ok) {
      const parsed = (await res.json()) as Record<string, unknown>;
      const messages = normalizeMessages(parsed?.messages || []);
      const updatePolicy = normalizeUpdatePolicy(parsed?.updatePolicy);
      saveCachedBundle(messages, updatePolicy);
      return { messages, updatePolicy };
    }
  } catch {
    // çevrimdışı önbellek
  }

  return loadCachedBundle();
}

export async function fetchAnnouncements(): Promise<AnnouncementMessage[]> {
  const bundle = await fetchAnnouncementsWithPolicy();
  return bundle.messages;
}

export async function verifyAndSaveAdminToken(rawToken: string): Promise<{ ok: boolean; error?: string }> {
  const token = String(rawToken || '').trim();
  if (!token) {
    return { ok: false, error: 'Lütfen bir erişim anahtarı girin.' };
  }

  try {
    const res = await fetchWithTimeout(`https://api.github.com/repos/${REPO_SLUG}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
      },
    });
    if (!res.ok) {
      return {
        ok: false,
        error: 'Bu anahtar repo yazma yetkisine sahip değil veya geçersiz.',
      };
    }
    const repo = (await res.json()) as { permissions?: { push?: boolean; admin?: boolean } };
    const canWrite = Boolean(repo?.permissions?.push === true || repo?.permissions?.admin === true);
    if (!canWrite) {
      return {
        ok: false,
        error: 'Bu anahtar repo yazma yetkisine sahip değil veya geçersiz.',
      };
    }
    try {
      localStorage.setItem(ADMIN_TOKEN_KEY, token);
    } catch {
      return { ok: false, error: 'Anahtar cihaza kaydedilemedi.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Bağlantı hatası. İnternetinizi kontrol edip tekrar deneyin.' };
  }
}

interface RepoAnnouncementsRead {
  ok: true;
  sha?: string;
  messages: unknown[];
  updatePolicy: UpdatePolicy;
}

async function fetchRepoAnnouncementsForWrite(
  token: string
): Promise<RepoAnnouncementsRead | { ok: false; error: string }> {
  const res = await fetchWithTimeout(
    `https://api.github.com/repos/${REPO_SLUG}/contents/${FILE_PATH}?ref=main`,
    {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
      },
    }
  );
  if (res.status === 404) {
    return { ok: true, sha: undefined, messages: [], updatePolicy: { ...DEFAULT_UPDATE_POLICY } };
  }
  if (!res.ok) {
    return { ok: false, error: `Dosya okunamadı (HTTP ${res.status}).` };
  }
  const json = (await res.json()) as { sha?: string; content?: string };
  let messages: unknown[] = [];
  let updatePolicy: UpdatePolicy = { ...DEFAULT_UPDATE_POLICY };
  if (json?.content) {
    try {
      const parsed = JSON.parse(decodeUtf8Base64(json.content)) as Record<string, unknown>;
      messages = Array.isArray(parsed?.messages) ? parsed.messages : [];
      updatePolicy = normalizeUpdatePolicy(parsed?.updatePolicy);
    } catch {
      messages = [];
    }
  }
  return { ok: true, sha: json.sha, messages, updatePolicy };
}

export async function publishAdminMessage({
  title,
  body,
  category = 'duyuru',
  pinned = false,
  showPopup = false,
}: {
  title: string;
  body: string;
  category?: string;
  pinned?: boolean;
  showPopup?: boolean;
}): Promise<{ ok: boolean; error?: string; messages?: AnnouncementMessage[]; updatePolicy?: UpdatePolicy }> {
  const token = getAdminToken();
  if (!token) {
    return { ok: false, error: 'Önce yönetici girişi yapın.' };
  }

  const cleanTitle = String(title || '').trim();
  const cleanBody = String(body || '').trim();
  if (!cleanTitle || !cleanBody) {
    return { ok: false, error: 'Başlık ve mesaj metni boş olamaz.' };
  }

  try {
    const current = await fetchRepoAnnouncementsForWrite(token);
    if (!current.ok) return current;

    const newMsg: AnnouncementMessage = {
      id: `msg-${Date.now()}`,
      title: cleanTitle,
      body: cleanBody,
      category: String(category || 'duyuru'),
      pinned: Boolean(pinned),
      showPopup: Boolean(showPopup),
      author: 'Admin',
      createdAt: new Date().toISOString(),
    };

    const nextMessages = [newMsg, ...current.messages];
    const payload = {
      updatedAt: new Date().toISOString(),
      updatePolicy: current.updatePolicy,
      messages: nextMessages,
    };
    const jsonText = `${JSON.stringify(payload, null, 2)}\n`;

    const putBody: Record<string, string> = {
      message: `chore(duyuru): ${cleanTitle.slice(0, 50)}`,
      content: encodeUtf8Base64(jsonText),
      branch: 'main',
    };
    if (current.sha) putBody.sha = current.sha;

    const putRes = await fetchWithTimeout(
      `https://api.github.com/repos/${REPO_SLUG}/contents/${FILE_PATH}`,
      {
        method: 'PUT',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(putBody),
      }
    );

    if (!putRes.ok) {
      return {
        ok: false,
        error: `Mesaj gönderilemedi (HTTP ${putRes.status}). Token yetkilerini kontrol edin.`,
      };
    }

    const normalized = normalizeMessages(nextMessages);
    saveCachedBundle(normalized, current.updatePolicy);
    markMessagesSeen(normalized);
    return { ok: true, messages: normalized, updatePolicy: current.updatePolicy };
  } catch {
    return { ok: false, error: 'Bağlantı hatası nedeniyle mesaj gönderilemedi.' };
  }
}

export async function deleteAdminMessage(
  messageId: string
): Promise<{ ok: boolean; error?: string; messages?: AnnouncementMessage[]; updatePolicy?: UpdatePolicy }> {
  const token = getAdminToken();
  if (!token) {
    return { ok: false, error: 'Önce yönetici girişi yapın.' };
  }

  try {
    const current = await fetchRepoAnnouncementsForWrite(token);
    if (!current.ok) return current;

    const nextMessages = current.messages.filter((m) => {
      const id = m && typeof m === 'object' && 'id' in m ? (m as { id?: unknown }).id : '';
      return String(id) !== String(messageId);
    });
    const payload = {
      updatedAt: new Date().toISOString(),
      updatePolicy: current.updatePolicy,
      messages: nextMessages,
    };
    const jsonText = `${JSON.stringify(payload, null, 2)}\n`;

    const putBody: Record<string, string> = {
      message: `chore(duyuru): mesaj silindi (${String(messageId).slice(0, 24)})`,
      content: encodeUtf8Base64(jsonText),
      branch: 'main',
    };
    if (current.sha) putBody.sha = current.sha;

    const putRes = await fetchWithTimeout(
      `https://api.github.com/repos/${REPO_SLUG}/contents/${FILE_PATH}`,
      {
        method: 'PUT',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(putBody),
      }
    );

    if (!putRes.ok) {
      return { ok: false, error: `Mesaj silinemedi (HTTP ${putRes.status}).` };
    }

    const normalized = normalizeMessages(nextMessages);
    saveCachedBundle(normalized, current.updatePolicy);
    return { ok: true, messages: normalized, updatePolicy: current.updatePolicy };
  } catch {
    return { ok: false, error: 'Bağlantı hatası nedeniyle mesaj silinemedi.' };
  }
}

export async function saveAdminUpdatePolicy({
  enabled = false,
  version = '',
  mandatory = false,
  note = '',
}: Partial<UpdatePolicy>): Promise<{
  ok: boolean;
  error?: string;
  messages?: AnnouncementMessage[];
  updatePolicy?: UpdatePolicy;
}> {
  const token = getAdminToken();
  if (!token) {
    return { ok: false, error: 'Önce yönetici girişi yapın.' };
  }

  const nextPolicy = normalizeUpdatePolicy({ enabled, version, mandatory, note });
  if (nextPolicy.enabled && !nextPolicy.version) {
    return { ok: false, error: 'Lütfen bildirim gönderilecek sürüm numarasını girin (ör. 1.0.1).' };
  }

  try {
    const current = await fetchRepoAnnouncementsForWrite(token);
    if (!current.ok) return current;

    const payload = {
      updatedAt: new Date().toISOString(),
      updatePolicy: nextPolicy,
      messages: current.messages,
    };
    const jsonText = `${JSON.stringify(payload, null, 2)}\n`;

    const commitMsg = nextPolicy.enabled
      ? `chore(duyuru): güncelleme bildirimi açıldı (v${nextPolicy.version})`
      : 'chore(duyuru): güncelleme bildirimi kapatıldı';

    const putBody: Record<string, string> = {
      message: commitMsg,
      content: encodeUtf8Base64(jsonText),
      branch: 'main',
    };
    if (current.sha) putBody.sha = current.sha;

    const putRes = await fetchWithTimeout(
      `https://api.github.com/repos/${REPO_SLUG}/contents/${FILE_PATH}`,
      {
        method: 'PUT',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(putBody),
      }
    );

    if (!putRes.ok) {
      return { ok: false, error: `Güncelleme ayarı kaydedilemedi (HTTP ${putRes.status}).` };
    }

    const normalized = normalizeMessages(current.messages);
    saveCachedBundle(normalized, nextPolicy);
    return { ok: true, updatePolicy: nextPolicy, messages: normalized };
  } catch {
    return { ok: false, error: 'Bağlantı hatası nedeniyle güncelleme ayarı kaydedilemedi.' };
  }
}
