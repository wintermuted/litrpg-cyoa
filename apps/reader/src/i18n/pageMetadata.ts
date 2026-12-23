import type { ParseKeys } from 'i18next';

/**
 * The catalog keys of the page's metadata: the page title, the description shared by search
 * results, link previews and the installed app, and the app's full and short names.
 */
export const METADATA_KEYS = {
  title: 'app.title.library',
  description: 'app.description',
  name: 'app.name',
  shortName: 'app.shortName',
} as const satisfies Record<string, ParseKeys>;

/** The page's metadata text in one language. */
export type PageMetadata = Record<keyof typeof METADATA_KEYS, string>;

/** A catalog key of the page's metadata. */
export type MetadataKey = (typeof METADATA_KEYS)[keyof PageMetadata];

/**
 * The `<meta>` tags that show the page's metadata, as the attribute that names each tag, its
 * name, and the metadata it shows. The build writes them into `index.html` in the source
 * language, and the reader updates them when the language changes.
 */
export const META_TAGS = [
  { attribute: 'name', key: 'description', text: 'description' },
  { attribute: 'property', key: 'og:site_name', text: 'name' },
  { attribute: 'property', key: 'og:title', text: 'title' },
  { attribute: 'property', key: 'og:description', text: 'description' },
  { attribute: 'name', key: 'twitter:title', text: 'title' },
  { attribute: 'name', key: 'twitter:description', text: 'description' },
] as const satisfies readonly {
  attribute: 'name' | 'property';
  key: string;
  text: keyof PageMetadata;
}[];

/**
 * Returns the page's metadata in one language.
 *
 * @param text - Returns the text of a catalog key in that language.
 */
export function pageMetadata(text: (key: MetadataKey) => string): PageMetadata {
  return {
    title: text(METADATA_KEYS.title),
    description: text(METADATA_KEYS.description),
    name: text(METADATA_KEYS.name),
    shortName: text(METADATA_KEYS.shortName),
  };
}

/**
 * Returns the file name of a language's web manifest. The source language uses
 * vite-plugin-pwa's `manifest.webmanifest`; the build writes one more for each other language.
 *
 * @param language - The language's BCP 47 tag, such as `en-XA`.
 */
export function manifestFileName(language: string): string {
  return `manifest.${language}.webmanifest`;
}

/**
 * Shows a language's metadata in the page: the description and link-preview tags, and the web
 * manifest the browser installs the app from. Leaves the title alone, because each screen sets
 * its own, and does nothing to a tag or manifest link the page doesn't have, such as the
 * manifest link on the development server.
 *
 * @param document - The page to update.
 * @param metadata - The metadata in the language the page shows.
 * @param manifest - The manifest file for that language, or `undefined` for the source
 *   language's own manifest.
 */
export function showPageMetadata(
  document: Document,
  metadata: PageMetadata,
  manifest: string | undefined,
): void {
  for (const { attribute, key, text } of META_TAGS)
    document.head
      .querySelector(`meta[${attribute}="${key}"]`)
      ?.setAttribute('content', metadata[text]);
  const link = document.head.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  if (!link) return;
  // The build links the source language's manifest. Remember it, to switch back to it later.
  link.dataset.sourceHref ??= link.getAttribute('href') ?? '';
  const source = link.dataset.sourceHref;
  const href = manifest ? source.slice(0, source.lastIndexOf('/') + 1) + manifest : source;
  if (link.getAttribute('href') !== href) link.setAttribute('href', href);
}
