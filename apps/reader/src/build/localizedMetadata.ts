import { createInstance } from 'i18next';
import type { HtmlTagDescriptor, Plugin } from 'vite';
import type { ManifestOptions } from 'vite-plugin-pwa';
import { META_TAGS, manifestFileName, pageMetadata, type PageMetadata } from '../i18n/pageMetadata';
import { addPseudoLocales } from '../i18n/pseudo-locale';
import { resources, sourceLanguage } from '../i18n/resources';
import { webManifest } from './webManifest';

/** Catalogs keyed by language and then namespace, in the shape i18next loads them. */
export type Catalogs = Readonly<Record<string, Readonly<Record<string, unknown>>>>;

/** One language's page metadata and installed-app manifest. */
export interface LocalizedPage {
  /** The language's BCP 47 tag, such as `en-XA`. */
  language: string;
  /** The page's metadata in the language. */
  metadata: PageMetadata;
  /** The web manifest in the language. */
  manifest: Partial<ManifestOptions>;
}

/**
 * Returns the catalogs a build loads for a Vite mode. Like `config.ts`, every mode except
 * `production` adds the `en-XA` and `en-Arab` pseudo-locales.
 *
 * @param mode - The Vite mode, such as `production`, `development`, `test` or `e2e`.
 */
export function buildCatalogs(mode: string): Catalogs {
  return mode === 'production' ? resources : addPseudoLocales(resources, sourceLanguage);
}

/** Returns the value at a dotted key, such as `app.title.library`, or `undefined`. */
export function lookup(catalog: unknown, key: string): unknown {
  let value: unknown = catalog;
  for (const part of key.split('.'))
    value =
      value && typeof value === 'object' ? (value as Record<string, unknown>)[part] : undefined;
  return value;
}

/**
 * Returns each language's page metadata and web manifest, read from that language's own
 * catalog, so no language falls back to another's text.
 *
 * @param catalogs - The catalogs to read, keyed by language.
 * @throws `Error` if a catalog has no text for one of the metadata keys.
 */
export function localizedPages(catalogs: Catalogs): LocalizedPage[] {
  const directions = createInstance();
  return Object.entries(catalogs).map(([language, namespaces]) => {
    const metadata = pageMetadata((key) => {
      const text = lookup(namespaces.translation, key);
      if (typeof text !== 'string' || !text.trim())
        throw new Error(`The '${language}' catalog has no text for '${key}', which the page needs`);
      return text;
    });
    const dir = directions.dir(language);
    return { language, metadata, manifest: webManifest(metadata, language, dir) };
  });
}

/** Returns the source language's page metadata and web manifest, which every build ships. */
export function sourcePage(): LocalizedPage {
  return localizedPages({ [sourceLanguage]: resources[sourceLanguage] })[0];
}

/** Returns text with the characters that are special in HTML escaped. */
export function escapeHtml(text: string): string {
  const entities: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };
  return text.replace(/[&<>"']/g, (character) => entities[character]);
}

/**
 * Returns the `<title>` and the description and link-preview `<meta>` tags for the page's
 * metadata, for Vite to add to `index.html`.
 *
 * @param metadata - The page's metadata in the source language.
 */
export function headTags(metadata: PageMetadata): HtmlTagDescriptor[] {
  return [
    { tag: 'title', children: escapeHtml(metadata.title), injectTo: 'head' },
    ...META_TAGS.map(({ attribute, key, text }): HtmlTagDescriptor => ({
      tag: 'meta',
      attrs: { [attribute]: key, content: metadata[text] },
      injectTo: 'head',
    })),
  ];
}

/**
 * Returns a Vite plugin that writes the page's title, description and link-preview tags into
 * `index.html` from the source language's catalog, and a web manifest for every other language
 * the build loads, named by {@link manifestFileName}. vite-plugin-pwa writes the source
 * language's manifest from {@link sourcePage}. The reader switches the tags and the manifest
 * link to the language it shows.
 *
 * @throws `Error` from `configResolved` if a catalog has no text for a metadata key, which fails
 *   the build and the dev server.
 */
export function localizedMetadata(): Plugin {
  let pages: LocalizedPage[] = [];
  return {
    name: 'litrpg-localized-metadata',
    configResolved(config) {
      pages = localizedPages(buildCatalogs(config.mode));
    },
    transformIndexHtml() {
      const source = pages.find((page) => page.language === sourceLanguage);
      return source ? headTags(source.metadata) : [];
    },
    generateBundle() {
      for (const { language, manifest } of pages)
        if (language !== sourceLanguage)
          this.emitFile({
            type: 'asset',
            fileName: manifestFileName(language),
            source: JSON.stringify(manifest),
          });
    },
  };
}
