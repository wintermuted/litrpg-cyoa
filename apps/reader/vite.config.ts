import { configDefaults, defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { booksPlugin } from './src/build/booksPlugin';
import { localizedMetadata, sourcePage } from './src/build/localizedMetadata';
import { notFoundPage } from './src/build/notFoundPage';
import { siteUrl, siteUrlTag } from './src/build/site';

export default defineConfig({
  // Relative, so the same build works at a domain's root or under any path, with no base-path
  // setting. Only absolute URLs need the site's address, from SITE_URL (see src/build/site.ts).
  base: './',
  plugins: [
    react(),
    booksPlugin('../../books'),
    localizedMetadata(),
    siteUrlTag(siteUrl(process.env.SITE_URL)),
    notFoundPage(siteUrl(process.env.SITE_URL)),
    VitePWA({
      registerType: 'prompt',
      injectRegister: null,
      manifest: sourcePage().manifest,
      workbox: {
        // Books are compiled into the JS bundle; portraits and icons are public assets.
        globPatterns: ['**/*.{html,js,css,json,webmanifest,png,svg,webp,woff,woff2}'],
        // The server sends the 404 pages itself, so the reader never needs them offline.
        globIgnores: ['**/404.html'],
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
