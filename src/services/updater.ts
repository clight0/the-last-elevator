import { Capacitor, registerPlugin } from '@capacitor/core';
import pkg from '../../package.json';

interface AppSystemPlugin {
  openExternalUrl(options: { url: string }): Promise<void>;
}

const CURRENT_VERSION = pkg.version;
const NativeAppSystem = registerPlugin<AppSystemPlugin>('AppSystem');
const REPO_SLUG = 'clight0/the-last-elevator';
const TIMEOUT_MS = 3800;

export interface AppUpdateInfo {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  apkUrl: string;
  notes?: string;
  note?: string;
}

function parseSemver(value: string): [number, number, number] {
  const clean = String(value || '')
    .trim()
    .replace(/^v/i, '')
    .split('-')[0];
  const parts = clean.split('.').map((p) => {
    const n = parseInt(p, 10);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  });
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] > pb[i]) return 1;
    if (pa[i] < pb[i]) return -1;
  }
  return 0;
}

export function buildDirectApkUrl(ver?: string): string {
  const clean = String(ver || CURRENT_VERSION)
    .trim()
    .replace(/^v/i, '');
  return `https://github.com/${REPO_SLUG}/releases/download/v${clean}/the-last-elevator-v${clean}.apk`;
}

async function fetchJsonWithTimeout(url: string): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, {
      cache: 'no-store',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function checkForAppUpdate(): Promise<AppUpdateInfo> {
  const fallbackInfo: AppUpdateInfo = {
    hasUpdate: false,
    currentVersion: CURRENT_VERSION,
    latestVersion: CURRENT_VERSION,
    apkUrl: buildDirectApkUrl(CURRENT_VERSION),
    notes: '',
  };

  // 1) Öncelik: GitHub Releases API
  try {
    const res = await fetchJsonWithTimeout(
      `https://api.github.com/repos/${REPO_SLUG}/releases/latest`
    );
    if (res.ok) {
      const json = (await res.json()) as {
        tag_name?: string;
        body?: string;
        assets?: Array<{ name?: string; browser_download_url?: string }>;
      };
      const latestVersion = String(json?.tag_name || '')
        .trim()
        .replace(/^v/i, '');
      if (latestVersion) {
        const assets = Array.isArray(json?.assets) ? json.assets : [];
        const expectedName = `the-last-elevator-v${latestVersion}.apk`;
        const apkAsset =
          assets.find((a) => a?.name === expectedName) ||
          assets.find((a) => String(a?.name || '').endsWith('.apk'));
        const apkUrl = apkAsset?.browser_download_url || buildDirectApkUrl(latestVersion);
        return {
          hasUpdate: compareSemver(latestVersion, CURRENT_VERSION) > 0,
          currentVersion: CURRENT_VERSION,
          latestVersion,
          apkUrl,
          notes: String(json?.body || '').trim(),
        };
      }
    }
  } catch {
    // 403 / ağ hatasında raw fallback'e geç
  }

  // 2) Yedek: raw.githubusercontent.com
  try {
    const res = await fetchJsonWithTimeout(
      `https://raw.githubusercontent.com/${REPO_SLUG}/main/package.json?t=${Date.now()}`
    );
    if (res.ok) {
      const json = (await res.json()) as { version?: string };
      const latestVersion = String(json?.version || '').trim().replace(/^v/i, '');
      if (latestVersion) {
        return {
          hasUpdate: compareSemver(latestVersion, CURRENT_VERSION) > 0,
          currentVersion: CURRENT_VERSION,
          latestVersion,
          apkUrl: buildDirectApkUrl(latestVersion),
          notes: '',
        };
      }
    }
  } catch {
    // çevrimdışıysa sessizce yoksay
  }

  return fallbackInfo;
}

export async function triggerDirectApkDownload(apkUrl?: string): Promise<void> {
  const targetUrl = apkUrl || buildDirectApkUrl(CURRENT_VERSION);

  if (Capacitor.isNativePlatform()) {
    try {
      await NativeAppSystem.openExternalUrl({ url: targetUrl });
      return;
    } catch {
      try {
        const a = document.createElement('a');
        a.href = targetUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        a.remove();
        return;
      } catch {
        window.location.href = targetUrl;
        return;
      }
    }
  }

  window.location.assign(targetUrl);
}
