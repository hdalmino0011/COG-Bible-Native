/**
 * Canonical App Version Metadata
 * Keep APP_VERSION and APP_BUILD_NUMBER aligned with android/app/build.gradle
 * whenever publishing a new release.
 */

export const APP_VERSION = '1.3.0';
export const APP_BUILD_NUMBER = 4;

export const APP_BUILD_ID: string =
  typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : 'dev';

export const APP_RELEASE_NOTES =
  'Fixed Android top and bottom safe-area spacing and added in-app Software Update checker.';

export const OFFICIAL_SITE_ORIGIN = 'https://cog-tjr-bible-app.online';

export const ANDROID_APK_DOWNLOAD_URL =
  'https://github.com/hdalmino0011/COG-Bible-Native/releases/latest/download/cog-tjr-bible-offline.apk';
