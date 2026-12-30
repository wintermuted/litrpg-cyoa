import type { ManifestOptions } from 'vite-plugin-pwa';
import type { PageMetadata } from '../i18n/pageMetadata';

/**
 * Returns the installed app's metadata in one language. The name and description come from the
 * catalog, the same text as the page's link-preview tags.
 *
 * @param metadata - The page's metadata in that language.
 * @param language - The language's BCP 47 tag, such as `en`.
 * @param dir - The language's text direction.
 */
export function webManifest(
  metadata: PageMetadata,
  language: string,
  dir: 'ltr' | 'rtl',
): Partial<ManifestOptions> {
  return {
    id: './',
    name: metadata.name,
    short_name: metadata.shortName,
    description: metadata.description,
    lang: language,
    dir,
    start_url: './',
    scope: './',
    display: 'standalone',
    background_color: '#15161c',
    theme_color: '#15161c',
    icons: [
      { src: 'icons/book.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
      { src: 'icons/book-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: 'icons/book-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      {
        src: 'icons/book-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
