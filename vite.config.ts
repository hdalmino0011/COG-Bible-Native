import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'path';
import {defineConfig} from 'vite';

const projectRoot = process.cwd();

function generateOfflineServiceWorker() {
  return {
    name: 'generate-offline-service-worker',
    closeBundle() {
      const distDir = path.resolve(projectRoot, 'dist');
      if (!fs.existsSync(distDir)) return;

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
