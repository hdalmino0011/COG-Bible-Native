/// <reference types="vite/client" />

declare const __APP_BUILD_ID__: string;

interface COGAppUpdaterNativeBridge {
  downloadAndInstallApk: (apkUrl: string) => void;
  installDownloadedApk: () => boolean;
  restartApp: () => void;
}

interface Window {
  COGAppUpdater?: COGAppUpdaterNativeBridge;
}