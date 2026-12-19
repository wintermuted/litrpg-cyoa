import type { ManifestOptions } from 'vite-plugin-pwa';

/** Installed-app metadata; keep name and description in step with index.html's preview tags. */
export const webManifest: Partial<ManifestOptions> = {
  id: './',
  name: 'Lit RPG Adventures',
  short_name: 'Lit RPG',
  description:
    'Choose a character, face dice checks and explore different endings. Share a fresh start with a friend.',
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
};
