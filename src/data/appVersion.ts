/**
 * Canonical App Version Metadata
 * Keep APP_VERSION and APP_BUILD_NUMBER aligned with android/app/build.gradle
 * whenever publishing a new release.
 *
 * Bump MIN_NATIVE_BUILD_NUMBER ONLY when native Android Java/Manifest/Gradle
 * changes require users to download a new APK. When left unchanged, Android
 * phones automatically apply web/UI/scripture updates directly in-app via OTA.
 */

export const APP_VERSION = '1.3.3';
export const APP_BUILD_NUMBER = 7;
export const MIN_NATIVE_BUILD_NUMBER = 7;

export const APP_BUILD_ID: string =
  typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : 'dev';

export const APP_RELEASE_NOTES =
  'Eliminated the Android launch white-screen flash, added automatic in-app live updates when online with fallback update prompts when a download is needed, and fixed website mobile scrolling.';

export const OFFICIAL_SITE_ORIGIN = 'https://cog-tjr-bible-app.online';

export const GITHUB_RAW_VERSION_URL =
  'https://raw.githubusercontent.com/hdalmino0011/COG-Bible-Native/main/public/version.json';

export const GITHUB_RELEASE_VERSION_URL =
  'https://github.com/hdalmino0011/COG-Bible-Native/releases/latest/download/version.json';

export const ANDROID_APK_DOWNLOAD_URL =
  'https://github.com/hdalmino0011/COG-Bible-Native/releases/latest/download/cog-tjr-bible-offline.apk';

export const WEB_BUNDLE_DOWNLOAD_URL =
  'https://github.com/hdalmino0011/COG-Bible-Native/releases/latest/download/web-bundle.zip';
