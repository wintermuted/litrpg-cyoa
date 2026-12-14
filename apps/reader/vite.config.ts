import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { booksPlugin } from './src/build/booksPlugin';

export default defineConfig({
  // Relative base so the site works from any GitHub Pages sub-path.
  base: './',
  plugins: [
    react(),
    booksPlugin('../../books'),
    VitePWA({
      registerType: 'prompt',
      injectRegister: null,
      manifest: {
        id: './',
        name: 'Lit RPG Adventures',
        short_name: 'Lit RPG',
        description: 'Offline-ready choose-your-own-adventure books.',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#15161c',
        theme_color: '#15161c',
        icons: [
          { src: 'icons/book-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          {
            src: 'icons/book-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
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
  },
});
