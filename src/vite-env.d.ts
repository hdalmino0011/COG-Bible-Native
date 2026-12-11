/// <reference types="vite/client" />

declare const __APP_BUILD_ID__: string;

interface COGAppUpdaterNativeBridge {
  getNativeVersionCode?: () => number;
  fetchVersionManifest?: (requestId: string, manifestUrl: string) => void;
  downloadAndApplyWebBundle?: (
    bundleUrl: string,
    targetBuildId: string,
    applyImmediately: boolean
  ) => void;
  applyPendingOtaNow?: () => boolean;
  downloadAndInstallApk: (apkUrl: string) => void;
  installDownloadedApk: () => boolean;
  openUninstallDialog?: () => boolean;
  restartApp: () => void;
}

interface Window {
  COGAppUpdater?: COGAppUpdaterNativeBridge;
}