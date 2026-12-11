/**
 * Unified App Update Manager
 * Supports automatic direct in-app updates AND fallback download modals when online:
 *  - Native Android (Capacitor):
 *      1. If the installed APK meets `minNativeBuildNumber` and `requiresReinstall` is false,
 *         automatically downloads & verifies `web-bundle.zip` directly inside the app via
 *         MainActivity's atomic OTA bridge (`CapWebViewSettings` / `setServerBasePath`).
 *      2. If native Android code changed (`installedNativeVersionCode < minNativeBuildNumber`)
 *         or `requiresReinstall` is true, surfaces the Update Modal when connected to the
 *         internet so the user can download the latest APK (saved to Downloads) and install.
 *  - iPhone Home Screen (PWA) & Web:
 *      1. Automatically fetches & activates the latest Service Worker when connected to
 *         the internet for standard releases (`requiresReinstall !== true`).
 *      2. Shows the Update Modal only if a clean reinstall is flagged or required.
 */

import { Capacitor } from '@capacitor/core';
import {
  ANDROID_APK_DOWNLOAD_URL,
  APP_BUILD_ID,
  APP_BUILD_NUMBER,
  APP_VERSION,
  GITHUB_RAW_VERSION_URL,
  GITHUB_RELEASE_VERSION_URL,
  OFFICIAL_SITE_ORIGIN,
  WEB_BUNDLE_DOWNLOAD_URL
} from '../data/appVersion';
import { BookChapters } from '../types';
import { syncAllScripturesOffline } from './offlineSync';

export interface RemoteVersionInfo {
  version: string;
  buildNumber: number;
  minNativeBuildNumber?: number;
  buildId: string;
  releasedAt?: string;
  apkUrl: string;
  webBundleUrl?: string;
  notes?: string;
  requiresReinstall?: boolean;
}

export type UpdateDeliveryKind = 'none' | 'live-auto' | 'manual-download';

export interface UpdateCheckResult {
  hasUpdate: boolean;
  updateKind: UpdateDeliveryKind;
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
  mode: 'native-apk' | 'native-ota' | 'pwa-reload';
  savedToDownloads?: boolean;
  fileName?: string;
  permissionMessage?: string;
}

const INSTALLED_BUILD_STORAGE_KEY = 'cog_installed_app_build_v1';
const AUTO_APPLIED_BUILD_SESSION_KEY = 'cog_auto_applied_build_session';
const LEGACY_USAGE_KEYS = [
  'cog_user_preferences_v2',
  'cog_last_read_position_v2',
  'cog_saved_highlights_v2',
  'cog_saved_bookmarks_v2',
  'cog_saved_notes_v2',
  'cog_notifications_prompt_decision'
];

// Build number where iPhone standalone bottom-space layout fix landed.
// Only installs older than build 6 need a one-time Home Screen reinstall prompt.
const LEGACY_IOS_REINSTALL_THRESHOLD = 6;

export function needsLegacyStandaloneReinstallPrompt(isStandalone: boolean): boolean {
  if (typeof window === 'undefined' || !isStandalone || Capacitor.isNativePlatform()) {
    return false;
  }
  try {
    const storedRaw = localStorage.getItem(INSTALLED_BUILD_STORAGE_KEY);
    if (storedRaw !== null) {
      const storedBuild = parseInt(storedRaw, 10) || 0;
      if (storedBuild >= LEGACY_IOS_REINSTALL_THRESHOLD) {
        if (storedBuild < APP_BUILD_NUMBER) {
          localStorage.setItem(INSTALLED_BUILD_STORAGE_KEY, String(APP_BUILD_NUMBER));
        }
        return false;
      }
      return true;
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

export function getInstalledNativeVersionCode(): number {
  if (
    Capacitor.isNativePlatform() &&
    typeof window !== 'undefined' &&
    typeof window.COGAppUpdater?.getNativeVersionCode === 'function'
  ) {
    try {
      const code = Number(window.COGAppUpdater.getNativeVersionCode());
      if (Number.isFinite(code) && code > 0) return code;
    } catch {
      // Fallback below
    }
  }
  return APP_BUILD_NUMBER;
}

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
    minNativeBuildNumber:
      data.minNativeBuildNumber !== undefined ? Number(data.minNativeBuildNumber) || 0 : undefined,
    buildId: String(data.buildId || ''),
    releasedAt: data.releasedAt,
    apkUrl: data.apkUrl || ANDROID_APK_DOWNLOAD_URL,
    webBundleUrl: data.webBundleUrl || WEB_BUNDLE_DOWNLOAD_URL,
    notes: data.notes,
    requiresReinstall: data.requiresReinstall === true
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

function resolveUpdateKind(
  hasUpdate: boolean,
  remote: RemoteVersionInfo | null,
  isNative: boolean
): UpdateDeliveryKind {
  if (!hasUpdate || !remote) return 'none';

  if (remote.requiresReinstall === true) {
    return 'manual-download';
  }

  if (isNative) {
    const supportsNativeOta =
      typeof window !== 'undefined' &&
      typeof window.COGAppUpdater?.downloadAndApplyWebBundle === 'function';
    const nativeVersionCode = getInstalledNativeVersionCode();
    const minNativeNeeded =
      remote.minNativeBuildNumber !== undefined
        ? remote.minNativeBuildNumber
        : remote.buildNumber;

    if (supportsNativeOta && Boolean(remote.webBundleUrl) && nativeVersionCode >= minNativeNeeded) {
      return 'live-auto';
    }
    return 'manual-download';
  }

  return 'live-auto';
}

/**
 * Checks whether a newer version of COG (T.J.R) Bible is available and classifies
 * whether it can be applied automatically in-app or needs a manual download modal.
 */
export async function checkForAppUpdate(): Promise<UpdateCheckResult> {
  const checkedAt = Date.now();

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      hasUpdate: false,
      updateKind: 'none',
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
      APP_BUILD_ID !== 'dev' &&
      Boolean(remote.buildId) &&
      remote.buildId !== 'dev' &&
      remote.buildId !== APP_BUILD_ID;

    const hasUpdate = isNative
      ? newerVersion || newerBuildNumber || (newerWebBuild && Boolean(window.COGAppUpdater?.downloadAndApplyWebBundle))
      : newerVersion || newerBuildNumber || newerWebBuild || swHasWaiting;

    const updateKind = resolveUpdateKind(hasUpdate, remote, isNative);

    return {
      hasUpdate,
      updateKind,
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
      updateKind: 'none',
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
 * Silently downloads and applies a live in-app update automatically (no user modal needed).
 * Returns true if the automatic update succeeded, or false if the caller should fall back
 * to showing the Update Modal.
 */
export async function applySilentLiveUpdate(
  remote: RemoteVersionInfo,
  options?: { applyImmediately?: boolean }
): Promise<{ applied: boolean; reloaded?: boolean }> {
  const buildKey = `${remote.version}_${remote.buildNumber}_${remote.buildId || 'latest'}`;

  try {
    if (sessionStorage.getItem(AUTO_APPLIED_BUILD_SESSION_KEY) === buildKey) {
      return { applied: true, reloaded: false };
    }
  } catch {
    // Continue if sessionStorage is unavailable
  }

  const isNative = Capacitor.isNativePlatform();

  // 1. Native Android automatic OTA web bundle update
  if (
    isNative &&
    typeof window !== 'undefined' &&
    typeof window.COGAppUpdater?.downloadAndApplyWebBundle === 'function'
  ) {
    const bundleUrl = remote.webBundleUrl || WEB_BUNDLE_DOWNLOAD_URL;
    const applyImmediately = options?.applyImmediately === true;

    return new Promise((resolve) => {
      const timeoutId = setTimeout(() => {
        cleanup();
        resolve({ applied: false });
      }, 60000);

      const handleReady = () => {
        cleanup();
        try {
          sessionStorage.setItem(AUTO_APPLIED_BUILD_SESSION_KEY, buildKey);
        } catch {
          // Ignore
        }
        resolve({ applied: true, reloaded: applyImmediately });
      };

      const handleError = () => {
        cleanup();
        resolve({ applied: false });
      };

      const cleanup = () => {
        clearTimeout(timeoutId);
        window.removeEventListener('cog-ota-ready', handleReady);
        window.removeEventListener('cog-ota-error', handleError);
      };

      window.addEventListener('cog-ota-ready', handleReady);
      window.addEventListener('cog-ota-error', handleError);
      window.COGAppUpdater!.downloadAndApplyWebBundle!(bundleUrl, buildKey, applyImmediately);
    });
  }

  // 2. iPhone Home Screen PWA & Web automatic Service Worker update
  if (!isNative && typeof window !== 'undefined') {
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          await reg.update().catch(() => {});
          const installing = reg.installing;
          if (installing) {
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
          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
        }
      }

      await fetch(`./index.html?t=${Date.now()}`, { cache: 'reload' }).catch(() => {});

      try {
        sessionStorage.setItem(AUTO_APPLIED_BUILD_SESSION_KEY, buildKey);
      } catch {
        // Ignore
      }

      if (options?.applyImmediately) {
        window.location.reload();
        return { applied: true, reloaded: true };
      }

      return { applied: true, reloaded: false };
    } catch {
      return { applied: false };
    }
  }

  return { applied: false };
}

/**
 * Downloads the available update and reports real-time progress (0–100%).
 * Uses Android OTA live bundle when compatible, Android APK when native update is required,
 * or PWA refresh on iPhone/Web.
 */
export async function downloadAppUpdate(
  remote: RemoteVersionInfo | null,
  loadSingleBook: (bookName: string) => Promise<BookChapters | null>,
  onProgress: (progress: UpdateDownloadProgress) => void
): Promise<UpdateDownloadOutcome> {
  const isNative = Capacitor.isNativePlatform();
  const canUseNativeOta =
    isNative &&
    remote !== null &&
    remote.requiresReinstall !== true &&
    typeof window !== 'undefined' &&
    typeof window.COGAppUpdater?.downloadAndApplyWebBundle === 'function' &&
    Boolean(remote.webBundleUrl) &&
    getInstalledNativeVersionCode() >=
      (remote.minNativeBuildNumber !== undefined ? remote.minNativeBuildNumber : remote.buildNumber);

  // 1a. Native Android Live OTA Bundle download with real progress
  if (canUseNativeOta && remote) {
    const bundleUrl = remote.webBundleUrl || WEB_BUNDLE_DOWNLOAD_URL;
    const buildKey = `${remote.version}_${remote.buildNumber}_${remote.buildId || 'latest'}`;
    onProgress({
      percent: 5,
      statusText: 'Downloading direct in-app update...'
    });

    try {
      await new Promise<void>((resolve, reject) => {
        const handleProgress = (evt: Event) => {
          const detail = (evt as CustomEvent<{
            percent: number;
            downloadedBytes: number;
            totalBytes: number;
          }>).detail;
          if (!detail) return;
          const pct = Math.max(0, Math.min(100, detail.percent || 0));
          onProgress({
            percent: pct,
            statusText:
              pct >= 85
                ? 'Installing update directly into app...'
                : `Downloading live update (${formatBytesToMB(detail.downloadedBytes)})...`,
            downloadedBytes: detail.downloadedBytes,
            totalBytes: detail.totalBytes
          });
        };

        const handleReady = () => {
          cleanup();
          onProgress({
            percent: 100,
            statusText: 'Update installed directly in app. Tap Restart to apply.'
          });
          resolve();
        };

        const handleError = (evt: Event) => {
          cleanup();
          const msg =
            (evt as CustomEvent<{ message?: string }>).detail?.message ||
            'Live update failed';
          reject(new Error(msg));
        };

        const cleanup = () => {
          window.removeEventListener('cog-ota-progress', handleProgress);
          window.removeEventListener('cog-ota-ready', handleReady);
          window.removeEventListener('cog-ota-error', handleError);
        };

        window.addEventListener('cog-ota-progress', handleProgress);
        window.addEventListener('cog-ota-ready', handleReady);
        window.addEventListener('cog-ota-error', handleError);

        window.COGAppUpdater!.downloadAndApplyWebBundle!(bundleUrl, buildKey, false);
      });

      return { mode: 'native-ota' };
    } catch {
      // Seamless fallback to full APK download if web-bundle.zip isn't available yet
      onProgress({
        percent: 5,
        statusText: 'Switching to full Android APK download...'
      });
    }
  }

  // 1b. Native Android APK direct download via MainActivity's COGAppUpdater bridge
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

  try {
    await fetch(`./index.html?t=${Date.now()}`, { cache: 'reload' });
  } catch {
    // Ignore if offline
  }

  onProgress({ percent: 70, statusText: 'Verifying offline Bible data...' });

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
    statusText: 'Latest version downloaded. Ready to apply.'
  });

  return { mode: 'pwa-reload' };
}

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

export function applyUpdateAndRestart(
  mode: 'native-apk' | 'native-ota' | 'pwa-reload',
  onPermissionNeeded?: (msg: string) => void
): void {
  if (mode === 'native-ota' && typeof window !== 'undefined' && window.COGAppUpdater?.applyPendingOtaNow) {
    const switched = window.COGAppUpdater.applyPendingOtaNow();
    if (switched) return;
    window.COGAppUpdater.restartApp();
    return;
  }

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
