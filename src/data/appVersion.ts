/**
 * Canonical App Version Metadata
 * Keep APP_VERSION and APP_BUILD_NUMBER aligned with android/app/build.gradle
 * whenever publishing a new release.
 */

export const APP_VERSION = '1.3.2';
export const APP_BUILD_NUMBER = 6;

export const APP_BUILD_ID: string =
  typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : 'dev';

export const APP_RELEASE_NOTES =
  'Fixed full-screen mobile display spacing on iPhone & Android, added automatic update prompts with clean uninstall & reinstall, and improved Software Updates and Daily Bible Verse notifications.';

export const OFFICIAL_SITE_ORIGIN = 'https://cog-tjr-bible-app.online';

export const GITHUB_RAW_VERSION_URL =
  'https://raw.githubusercontent.com/hdalmino0011/COG-Bible-Native/main/public/version.json';

export const GITHUB_RELEASE_VERSION_URL =
  'https://github.com/hdalmino0011/COG-Bible-Native/releases/latest/download/version.json';

export const ANDROID_APK_DOWNLOAD_URL =
  'https://github.com/hdalmino0011/COG-Bible-Native/releases/latest/download/cog-tjr-bible-offline.apk';
