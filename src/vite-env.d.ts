/// <reference types="vite/client" />

declare const __APP_BUILD_ID__: string;

interface COGAppUpdaterNativeBridge {
  fetchVersionManifest?: (requestId: string, manifestUrl: string) => void;
  downloadAndInstallApk: (apkUrl: string) => void;
  installDownloadedApk: () => boolean;
  openUninstallDialog?: () => boolean;
  restartApp: () => void;
}

interface Window {
  COGAppUpdater?: COGAppUpdaterNativeBridge;
}