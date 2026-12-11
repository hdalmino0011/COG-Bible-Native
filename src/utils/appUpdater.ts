/**
 * Unified App Update Manager
 * Supports both:
 *  - Native Android APK (Capacitor): checks live version.json, streams APK download
 *    with real byte progress via MainActivity's COGAppUpdater bridge, launches installer,
 *    and supports app restart.
 *  - iPhone Home Screen (PWA) & Web: checks live version.json + Service Worker update,
 *    downloads the updated shell & offline scriptures with real progress, activates the
 *    waiting Service Worker, and prompts the user to restart cleanly.
 */

import { Capacitor } from '@capacitor/core';
import {
  ANDROID_APK_DOWNLOAD_URL,
  APP_BUILD_ID,
  APP_BUILD_NUMBER,
  APP_VERSION,
  GITHUB_RAW_VERSION_URL,
  GITHUB_RELEASE_VERSION_URL,
  OFFICIAL_SITE_ORIGIN
} from '../data/appVersion';
import { BookChapters } from '../types';
import { syncAllScripturesOffline } from './offlineSync';

export interface RemoteVersionInfo {
  version: string;
  buildNumber: number;
  buildId: string;
  releasedAt?: string;
  apkUrl: string;
  notes?: string;
  requiresReinstall?: boolean;
}

export interface UpdateCheckResult {
  hasUpdate: boolean;
  currentVersion: string;
  currentBuildNumber: number;
  latestVersion: string;
  latestBuildNumber: number;
  remote: RemoteVersionInfo | null;
  checkedAt: number;
  error?: string;
}

export interface UpdateDownloadProgress {
  percent: number;
  statusText: string;
  downloadedBytes?: number;
  totalBytes?: number;
}

export interface UpdateDownloadOutcome {
  mode: 'native-apk' | 'pwa-reload';
  savedToDownloads?: boolean;
  fileName?: string;
  permissionMessage?: string;
}

const INSTALLED_BUILD_STORAGE_KEY = 'cog_installed_app_build_v1';
const LEGACY_USAGE_KEYS = [
  'cog_user_preferences_v2',
  'cog_last_read_position_v2',
  'cog_saved_highlights_v2',
  'cog_saved_bookmarks_v2',
  'cog_saved_notes_v2',
  'cog_notifications_prompt_decision'
];

/**
 * Checks whether an installed iOS/Android Home Screen PWA came from an older version
 * prior to the clean-reinstall build so it can prompt the user to uninstall & reinstall.
 * Brand-new installs on the latest version are recorded immediately and never nagged.
 */
export function needsLegacyStandaloneReinstallPrompt(isStandalone: boolean): boolean {
  if (typeof window === 'undefined' || !isStandalone || Capacitor.isNativePlatform()) {
    return false;
  }
  try {
    const storedRaw = localStorage.getItem(INSTALLED_BUILD_STORAGE_KEY);
    if (storedRaw !== null) {
      const storedBuild = parseInt(storedRaw, 10) || 0;
      return storedBuild < APP_BUILD_NUMBER;
    }

    const hasPriorAppUsage = LEGACY_USAGE_KEYS.some((k) => localStorage.getItem(k) !== null);
    if (hasPriorAppUsage) {
      return true;
    }

    localStorage.setItem(INSTALLED_BUILD_STORAGE_KEY, String(APP_BUILD_NUMBER));
    return false;
  } catch {
    return false;
  }
}

export function acknowledgeStandaloneInstallBuild(): void {
  try {
    localStorage.setItem(INSTALLED_BUILD_STORAGE_KEY, String(APP_BUILD_NUMBER));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Compares two semantic version strings (e.g. "1.3.2" vs "1.3.1").
 * Returns > 0 if a > b, < 0 if a < b, 0 if equal.
 */
export function compareSemver(a: string, b: string): number {
  const pa = (a || '0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = (b || '0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function formatBytesToMB(bytes: number): string {
  if (!bytes || bytes <= 0) return '0.0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function parseVersionManifestText(rawText: string): RemoteVersionInfo {
  const trimmed = rawText.trim();
  if (!trimmed.startsWith('{')) {
    throw new Error('Invalid version manifest response');
  }
  const data = JSON.parse(trimmed) as Partial<RemoteVersionInfo>;
  if (!data.version) {
    throw new Error('Version field missing');
  }
  return {
    version: String(data.version),
    buildNumber: Number(data.buildNumber) || 0,
    buildId: String(data.buildId || ''),
    releasedAt: data.releasedAt,
    apkUrl: data.apkUrl || ANDROID_APK_DOWNLOAD_URL,
    notes: data.notes,
    requiresReinstall: data.requiresReinstall !== false
  };
}

async function fetchManifestViaNativeBridge(url: string): Promise<RemoteVersionInfo> {
  if (typeof window === 'undefined' || !window.COGAppUpdater?.fetchVersionManifest) {
    throw new Error('Native bridge unavailable');
  }

  const requestId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  return new Promise<RemoteVersionInfo>((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      window.removeEventListener('cog-manifest-result', handleResult);
      reject(new Error('Request timed out'));
    }, 12000);

    const handleResult = (evt: Event) => {
      const detail = (evt as CustomEvent<{
        requestId?: string;
        ok?: boolean;
        status?: number;
        body?: string;
        error?: string;
      }>).detail;
      if (!detail || detail.requestId !== requestId) return;

      clearTimeout(timeoutId);
      window.removeEventListener('cog-manifest-result', handleResult);

      if (!detail.ok || !detail.body) {
        reject(new Error(detail.error || `HTTP ${detail.status || 0}`));
        return;
      }

      try {
        resolve(parseVersionManifestText(detail.body));
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Invalid manifest JSON'));
      }
    };

    window.addEventListener('cog-manifest-result', handleResult);
    window.COGAppUpdater!.fetchVersionManifest!(requestId, url);
  });
}

async function fetchManifestViaBrowserFetch(url: string): Promise<RemoteVersionInfo> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, {
      cache: 'no-store',
      signal: controller.signal
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const ct = res.headers.get('content-type') || '';
    const text = await res.text();
    if (!text.trim().startsWith('{') || ct.includes('text/html')) {
      throw new Error('Invalid version manifest response');
    }
    return parseVersionManifestText(text);
  } finally {
    clearTimeout(timeoutId);
  }
}

async function fetchRemoteVersionManifest(): Promise<RemoteVersionInfo> {
  const bust = `t=${Date.now()}`;
  const isNative = Capacitor.isNativePlatform();
  const hasNativeManifestBridge =
    isNative &&
    typeof window !== 'undefined' &&
    typeof window.COGAppUpdater?.fetchVersionManifest === 'function';

  // Ordered resilient manifest sources:
  // On Native Android, also include the GitHub Release manifest (locked 1:1 to the published APK)
  // and GitHub raw public/version.json so a missing/stale web deploy never causes HTTP 404.
  const candidates: Array<{ url: string; nativeOnly?: boolean }> = isNative
    ? [
        { url: `${GITHUB_RELEASE_VERSION_URL}?${bust}`, nativeOnly: true },
        { url: `${OFFICIAL_SITE_ORIGIN}/version.json?${bust}` },
        { url: `${GITHUB_RAW_VERSION_URL}?${bust}` },
        { url: `${OFFICIAL_SITE_ORIGIN}/public/version.json?${bust}` }
      ]
    : [
        { url: `./version.json?${bust}` },
        { url: `${OFFICIAL_SITE_ORIGIN}/version.json?${bust}` },
        { url: `${GITHUB_RAW_VERSION_URL}?${bust}` },
        { url: `${OFFICIAL_SITE_ORIGIN}/public/version.json?${bust}` }
      ];

  let lastError: Error | null = null;

  for (const candidate of candidates) {
    if (candidate.nativeOnly && !hasNativeManifestBridge) {
      continue;
    }

    if (hasNativeManifestBridge) {
      try {
        return await fetchManifestViaNativeBridge(candidate.url);
      } catch (err) {
        lastError = err instanceof Error ? err : new Error('Network error');
        if (candidate.nativeOnly) continue;
      }
    }

    try {
      return await fetchManifestViaBrowserFetch(candidate.url);
    } catch (err) {
      lastError = err instanceof Error ? err : new Error('Network error');
    }
  }

  throw lastError || new Error('Unable to reach update server');
}

/**
 * Checks whether a newer version of COG (T.J.R) Bible is available.
 */
export async function checkForAppUpdate(): Promise<UpdateCheckResult> {
  const checkedAt = Date.now();

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      hasUpdate: false,
      currentVersion: APP_VERSION,
      currentBuildNumber: APP_BUILD_NUMBER,
      latestVersion: APP_VERSION,
      latestBuildNumber: APP_BUILD_NUMBER,
      remote: null,
      checkedAt,
      error: 'No internet connection. Connect to Wi-Fi or mobile data to check for updates.'
    };
  }

  const isNative = Capacitor.isNativePlatform();

  try {
    let swHasWaiting = false;
    if (!isNative && 'serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          await reg.update().catch(() => {});
          swHasWaiting = Boolean(reg.waiting || reg.installing);
        }
      } catch {
        // Continue with version.json check
      }
    }

    const remote = await fetchRemoteVersionManifest();

    const newerVersion = compareSemver(remote.version, APP_VERSION) > 0;
    const newerBuildNumber =
      remote.buildNumber > 0 && remote.buildNumber > APP_BUILD_NUMBER;
    const newerWebBuild =
      !isNative &&
      APP_BUILD_ID !== 'dev' &&
      Boolean(remote.buildId) &&
      remote.buildId !== 'dev' &&
      remote.buildId !== APP_BUILD_ID;

    const hasUpdate = isNative
      ? newerVersion || newerBuildNumber
      : newerVersion || newerBuildNumber || newerWebBuild || swHasWaiting;

    return {
      hasUpdate,
      currentVersion: APP_VERSION,
      currentBuildNumber: APP_BUILD_NUMBER,
      latestVersion: remote.version,
      latestBuildNumber: remote.buildNumber || APP_BUILD_NUMBER,
      remote,
      checkedAt
    };
  } catch (err) {
    return {
      hasUpdate: false,
      currentVersion: APP_VERSION,
      currentBuildNumber: APP_BUILD_NUMBER,
      latestVersion: APP_VERSION,
      latestBuildNumber: APP_BUILD_NUMBER,
      remote: null,
      checkedAt,
      error:
        err instanceof Error
          ? `Could not check for updates (${err.message}). Please try again.`
          : 'Could not reach the update server. Please try again.'
    };
  }
}

/**
 * Downloads the available update and reports real-time progress (0–100%).
 * On Android native, saves a copy to the public Downloads folder so the user can
 * safely uninstall the old app and install the new APK cleanly.
 */
export async function downloadAppUpdate(
  remote: RemoteVersionInfo | null,
  loadSingleBook: (bookName: string) => Promise<BookChapters | null>,
  onProgress: (progress: UpdateDownloadProgress) => void
): Promise<UpdateDownloadOutcome> {
  const isNative = Capacitor.isNativePlatform();

  // 1. Native Android APK direct download via MainActivity's COGAppUpdater bridge
  if (isNative && typeof window !== 'undefined' && window.COGAppUpdater) {
    const apkUrl = remote?.apkUrl || ANDROID_APK_DOWNLOAD_URL;
    onProgress({
      percent: 2,
      statusText: 'Connecting to update server...'
    });

    return new Promise((resolve, reject) => {
      const handleProgress = (evt: Event) => {
        const detail = (evt as CustomEvent<{
          percent: number;
          downloadedBytes: number;
          totalBytes: number;
        }>).detail;
        if (!detail) return;
        const pct = Math.max(0, Math.min(100, detail.percent || 0));
        const sizeInfo =
          detail.totalBytes > 0
            ? `${formatBytesToMB(detail.downloadedBytes)} / ${formatBytesToMB(detail.totalBytes)}`
            : formatBytesToMB(detail.downloadedBytes);
        onProgress({
          percent: pct,
          statusText: `Downloading Android update (${sizeInfo})...`,
          downloadedBytes: detail.downloadedBytes,
          totalBytes: detail.totalBytes
        });
      };

      const handleReady = (evt: Event) => {
        cleanup();
        const detail = (evt as CustomEvent<{
          ready?: boolean;
          savedToDownloads?: boolean;
          fileName?: string;
        }>).detail;
        onProgress({
          percent: 100,
          statusText: detail?.savedToDownloads
            ? `Saved ${detail.fileName || 'COG-TJR-Bible-Latest.apk'} to Downloads.`
            : 'Update downloaded and ready to install.'
        });
        resolve({
          mode: 'native-apk',
          savedToDownloads: Boolean(detail?.savedToDownloads),
          fileName: detail?.fileName || 'COG-TJR-Bible-Latest.apk'
        });
      };

      const handleError = (evt: Event) => {
        cleanup();
        const msg =
          (evt as CustomEvent<{ message?: string }>).detail?.message ||
          'Download failed. Please check your connection and try again.';
        reject(new Error(msg));
      };

      const cleanup = () => {
        window.removeEventListener('cog-update-progress', handleProgress);
        window.removeEventListener('cog-update-ready', handleReady);
        window.removeEventListener('cog-update-error', handleError);
      };

      window.addEventListener('cog-update-progress', handleProgress);
      window.addEventListener('cog-update-ready', handleReady);
      window.addEventListener('cog-update-error', handleError);

      window.COGAppUpdater!.downloadAndInstallApk(apkUrl);
    });
  }

  // Fallback for older native builds without COGAppUpdater bridge
  if (isNative) {
    const apkUrl = remote?.apkUrl || ANDROID_APK_DOWNLOAD_URL;
    onProgress({ percent: 100, statusText: 'Opening Android update download...' });
    window.location.href = apkUrl;
    return { mode: 'native-apk', savedToDownloads: true, fileName: 'cog-tjr-bible-offline.apk' };
  }

  // 2. Web / iPhone Home Screen (PWA) update download with real progress
  onProgress({ percent: 12, statusText: 'Downloading latest app package...' });

  let waitingWorker: ServiceWorker | null = null;

  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.update().catch(() => {});

        const installing = reg.installing;
        if (installing) {
          onProgress({
            percent: 32,
            statusText: 'Installing new app shell...'
          });
          await new Promise<void>((resolve) => {
            const timeout = setTimeout(resolve, 10000);
            installing.addEventListener('statechange', () => {
              if (
                installing.state === 'installed' ||
                installing.state === 'activated' ||
                installing.state === 'redundant'
              ) {
                clearTimeout(timeout);
                resolve();
              }
            });
          });
        }
        waitingWorker = reg.waiting;
      }
    } catch {
      // Continue cleanly
    }
  }

  onProgress({ percent: 55, statusText: 'Refreshing latest application files...' });

  // Fetch fresh root HTML so cache is warm before restart
  try {
    await fetch(`./index.html?t=${Date.now()}`, { cache: 'reload' });
  } catch {
    // Ignore if offline
  }

  onProgress({ percent: 70, statusText: 'Verifying offline Bible data...' });

  // Ensure offline books remain complete & up to date
  await syncAllScripturesOffline(loadSingleBook, (syncProg) => {
    const subPct = Math.round(
      70 + (syncProg.savedCount / Math.max(syncProg.totalCount, 1)) * 25
    );
    onProgress({
      percent: Math.min(95, subPct),
      statusText: `Verifying offline scriptures (${syncProg.savedCount}/${syncProg.totalCount})...`
    });
  }).catch(() => {});

  if (waitingWorker) {
    waitingWorker.postMessage({ type: 'SKIP_WAITING' });
  }

  onProgress({
    percent: 100,
    statusText: 'Latest version downloaded. Ready to reinstall or restart.'
  });

  return { mode: 'pwa-reload' };
}

/**
 * Opens Android's official system uninstall prompt for the current app so the user
 * can cleanly uninstall the old version before installing the downloaded latest APK.
 */
export function triggerUninstallOldApp(): boolean {
  if (
    Capacitor.isNativePlatform() &&
    typeof window !== 'undefined' &&
    typeof window.COGAppUpdater?.openUninstallDialog === 'function'
  ) {
    return window.COGAppUpdater.openUninstallDialog();
  }
  return false;
}

/**
 * Installs a downloaded native APK (or restarts the web/iOS PWA cleanly).
 */
export function applyUpdateAndRestart(
  mode: 'native-apk' | 'pwa-reload',
  onPermissionNeeded?: (msg: string) => void
): void {
  if (mode === 'native-apk' && typeof window !== 'undefined' && window.COGAppUpdater) {
    const handlePerm = (evt: Event) => {
      window.removeEventListener('cog-update-permission-needed', handlePerm);
      const msg =
        (evt as CustomEvent<{ message?: string }>).detail?.message ||
        'Please allow installing updates for COG Bible in Android Settings, then tap Install & Restart again.';
      onPermissionNeeded?.(msg);
    };
    window.addEventListener('cog-update-permission-needed', handlePerm);
    window.COGAppUpdater.installDownloadedApk();
    return;
  }

  window.location.reload();
}
