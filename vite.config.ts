import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'path';
import {defineConfig} from 'vite';

const projectRoot = process.cwd();
const BUILD_ID = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);

function readAppVersionMeta() {
  const fallback = {
    version: '1.3.3',
    buildNumber: 7,
    minNativeBuildNumber: 7,
    notes: 'Latest COG (T.J.R) Bible update.'
  };
  try {
    const versionFile = fs.readFileSync(
      path.resolve(projectRoot, 'src/data/appVersion.ts'),
      'utf8'
    );
    const vMatch = versionFile.match(/APP_VERSION\s*=\s*['"]([^'"]+)['"]/);
    const bMatch = versionFile.match(/APP_BUILD_NUMBER\s*=\s*(\d+)/);
    const minMatch = versionFile.match(/MIN_NATIVE_BUILD_NUMBER\s*=\s*(\d+)/);
    const nMatch = versionFile.match(/APP_RELEASE_NOTES\s*=\s*\n?\s*['"]([^'"]+)['"]/);
    const buildNumber = bMatch ? parseInt(bMatch[1], 10) : fallback.buildNumber;
    return {
      version: vMatch?.[1] || fallback.version,
      buildNumber,
      minNativeBuildNumber: minMatch ? parseInt(minMatch[1], 10) : buildNumber,
      notes: nMatch?.[1] || fallback.notes
    };
  } catch {
    return fallback;
  }
}

function generateOfflineServiceWorker() {
  return {
    name: 'generate-offline-service-worker',
    closeBundle() {
      const distDir = path.resolve(projectRoot, 'dist');
      if (!fs.existsSync(distDir)) return;

      // Preserve custom domain CNAME in dist for GitHub Pages Actions deployments
      const rootCname = path.resolve(projectRoot, 'CNAME');
      if (fs.existsSync(rootCname)) {
        fs.copyFileSync(rootCname, path.join(distDir, 'CNAME'));
      }

      // Emit fresh dist/version.json with exact version, buildNumber, and buildId
      const meta = readAppVersionMeta();
      const versionManifest = {
        version: meta.version,
        buildNumber: meta.buildNumber,
        minNativeBuildNumber: meta.minNativeBuildNumber,
        buildId: BUILD_ID,
        releasedAt: new Date().toISOString(),
        requiresReinstall: false,
        apkUrl:
          'https://github.com/hdalmino0011/COG-Bible-Native/releases/latest/download/cog-tjr-bible-offline.apk',
        webBundleUrl:
          'https://github.com/hdalmino0011/COG-Bible-Native/releases/latest/download/web-bundle.zip',
        notes: meta.notes
      };
      fs.writeFileSync(
        path.join(distDir, 'version.json'),
        JSON.stringify(versionManifest, null, 2) + '\n'
      );

      // Only precache core application shell bundles (CSS, main index JS, pdf worker) —
      // NEVER precache 45MB+ of decorative JPGs or duplicate book chunks during SW install,
      // which exceeds iOS Safari's strict Cache Storage quota.
      // All 66 Bible books are stored once in IndexedDB (~16MB total) for 100% iOS offline reliability.
      const assetsDir = path.join(distDir, 'assets');
      const coreShellAssets = fs.existsSync(assetsDir)
        ? fs
            .readdirSync(assetsDir)
            .filter(
              (file) =>
                file.endsWith('.css') ||
                /^index-.*\.(js|mjs)$/.test(file) ||
                /^pdf\.worker.*\.(js|mjs)$/.test(file)
            )
            .map((file) => `./assets/${file}`)
        : [];

      const precache = Array.from(
        new Set([
          './',
          './index.html',
          './manifest.json',
          './app-icon-192.png',
          './app-icon.png',
          './app-icon-maskable.png',
          './logo.jpg',
          './404.html',
          ...coreShellAssets,
        ])
      );

      const swSrc = path.resolve(projectRoot, 'public/sw.js');
      if (fs.existsSync(swSrc)) {
        const serviceWorker = fs.readFileSync(swSrc, 'utf8').replace(
          'const PRECACHE_ASSETS = [];',
          `const PRECACHE_ASSETS = ${JSON.stringify(precache, null, 2)};`
        );
        fs.writeFileSync(path.join(distDir, 'sw.js'), serviceWorker);
      }
    },
  };
}

export default defineConfig(() => {
  return {
    base: './',
    define: {
      __APP_BUILD_ID__: JSON.stringify(BUILD_ID),
    },
    plugins: [react(), tailwindcss(), generateOfflineServiceWorker()],
    resolve: {alias: {'@': path.resolve(projectRoot, '.') }},
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
