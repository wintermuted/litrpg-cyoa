import { configDefaults, defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { booksPlugin } from './src/build/booksPlugin';
import { localizedMetadata, sourcePage } from './src/build/localizedMetadata';
import { notFoundPage } from './src/build/notFoundPage';
import { searchFiles } from './src/build/search';
import { movedSettings, navigateFallbackAllowlist, siteUrl, siteUrlTag } from './src/build/site';

const site = siteUrl(process.env.SITE_URL);
const moved = movedSettings(process.env.MOVED_TO, process.env.MOVED_STOP_DATE);

export default defineConfig({
  // Relative, so the same build works at a domain's root or under any path, with no base-path
  // setting. Only absolute URLs need the site's address, from SITE_URL (see src/build/site.ts).
  base: './',
  // Only the release built for the old address sets MOVED_TO and MOVED_STOP_DATE, so only it shows
  // the notice that the app has moved.
  define: { __MOVED__: JSON.stringify(moved ?? null) },
  plugins: [
    react(),
    booksPlugin('../../books'),
    localizedMetadata(),
    siteUrlTag(site),
    notFoundPage(site),
    // robots.txt and sitemap.xml. The reader's page shows the library, so its content comes from
    // its HTML, its English text and the stories.
    searchFiles(site, {
      'index.html': [
        'index.html',
        'src/i18n/locales/en.ts',
        'src/i18n/locales/en',
        '../../books',
        '../../campaigns',
      ],
    }),
    VitePWA({
      registerType: 'prompt',
      injectRegister: null,
      manifest: sourcePage().manifest,
      workbox: {
        // Books are compiled into the JS bundle; portraits and icons are public assets.
        globPatterns: ['**/*.{html,js,css,json,webmanifest,png,svg,webp,woff,woff2}'],
        // The server sends the 404 pages itself, so the reader never needs them offline.
        globIgnores: ['**/404.html'],
        // Only the reader's page at the site's root, with any query, falls back to the cached
        // index.html, so it opens offline. The server answers other missing pages with its 404.
        navigateFallback: 'index.html',
        navigateFallbackAllowlist: navigateFallbackAllowlist(site),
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
