import { configDefaults, defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { booksPlugin } from './src/build/booksPlugin';
import { localizedMetadata, sourcePage } from './src/build/localizedMetadata';

export default defineConfig({
  // Relative base so the site works from any GitHub Pages sub-path.
  base: './',
  plugins: [
    react(),
    booksPlugin('../../books'),
    localizedMetadata(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: null,
      manifest: sourcePage().manifest,
      workbox: {
        // Books are compiled into the JS bundle; portraits and icons are public assets.
        globPatterns: ['**/*.{html,js,css,json,webmanifest,png,svg,webp,woff,woff2}'],
        navigateFallback: 'index.html',
        // Audio is optional and large, so it is cached the first time it plays.
        runtimeCaching: [
          {
            urlPattern: ({ url }) => /\/audio\/(?:music|sfx)\/[\w-]+\.mp3$/.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'litrpg-audio',
              expiration: { maxEntries: 60 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
        cleanupOutdatedCaches: true,
        skipWaiting: false,
        clientsClaim: false,
      },
      devOptions: { enabled: false },
    }),
  ],
  build: {
    outDir: '../../dist/apps/reader',
    emptyOutDir: true,
  },
  test: {
    environment: 'node',
    setupFiles: ['./src/i18n/testSetup.ts'],
    // Playwright runs the page checks in e2e/.
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
});
