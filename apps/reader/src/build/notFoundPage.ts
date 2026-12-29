import { createInstance, type ParseKeys } from 'i18next';
import type { Plugin } from 'vite';
import { sourceLanguage } from '../i18n/resources';
import { buildCatalogs, escapeHtml, lookup, type Catalogs } from './localizedMetadata';

/** The catalog keys of the 404 page's text. */
const NOT_FOUND_KEYS = {
  title: 'app.title.pageNotFound',
  name: 'app.name',
  heading: 'app.notFound.page',
  body: 'app.notFound.pageBody',
  link: 'app.notFound.backToLibrary',
} as const satisfies Record<string, ParseKeys>;

/** The 404 page in one language, as the build writes it. */
export interface NotFoundPage {
  /** The page's BCP 47 language tag, such as `en-XA`. */
  language: string;
  /**
   * Where the build writes the page: `404.html` for the source language, and `<language>/404.html`
   * for each other one, so a missing page in that language's folder would get its own.
   */
  fileName: string;
  /** The page's HTML. */
  html: string;
}

/**
 * Returns the 404 page's HTML. The server shows it at the missing page's own address, at any
 * depth, so its links and icon start at the site's root instead of being relative.
 *
 * @param language - The page's BCP 47 language tag.
 * @param dir - The language's direction, `ltr` or `rtl`.
 * @param text - The page's text in the language, not yet escaped.
 * @param root - The site's path, such as `/` or `/litrpg-cyoa/`.
 */
function notFoundHtml(
  language: string,
  dir: string,
  text: Record<keyof typeof NOT_FOUND_KEYS, string>,
  root: string,
): string {
  const html = Object.fromEntries(
    Object.entries(text).map(([key, value]) => [key, escapeHtml(value)]),
  ) as typeof text;
  const href = escapeHtml(root);
  return `<!doctype html>
<html lang="${escapeHtml(language)}" dir="${dir}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="robots" content="noindex" />
    <meta name="color-scheme" content="dark light" />
    <title>${html.title}</title>
    <link
      rel="icon"
      href="data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><text y=%22.9em%22 font-size=%2290%22>📖</text></svg>"
    />
    <style>
      :root {
        --bg: #15161c;
        --text: #e8e4d8;
        --muted: #9a9888;
        --accent: #d9a650;
        --on-accent: #1b1406;
        font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
        line-height: 1.5;
        color: var(--text);
        background: var(--bg);
      }
      @media (prefers-color-scheme: light) {
        :root {
          --bg: #faf9f5;
          --text: #252820;
          --muted: #585b50;
          --accent: #79500b;
          --on-accent: #ffffff;
        }
      }
      body {
        margin: 0;
      }
      main {
        display: grid;
        gap: 1rem;
        justify-items: start;
        box-sizing: border-box;
        max-inline-size: 40rem;
        margin-inline: auto;
        padding: clamp(2.5rem, 8vw, 5rem) 1.5rem 3rem;
      }
      img {
        inline-size: 4rem;
        block-size: 4rem;
        border-radius: 0.75rem;
      }
      p {
        margin: 0;
      }
      .name {
        color: var(--muted);
        font-weight: 600;
      }
      h1 {
        margin: 0;
        font-family: 'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif;
        font-size: clamp(2rem, 6vw, 3rem);
        line-height: 1.15;
      }
      a {
        display: inline-block;
        margin-block-start: 0.5rem;
        border-radius: 10px;
        padding: 0.6rem 1.2rem;
        color: var(--on-accent);
        background: var(--accent);
        font-weight: 600;
        text-decoration: none;
      }
      a:hover {
        text-decoration: underline;
      }
      a:focus-visible {
        outline: 2px solid var(--text);
        outline-offset: 3px;
      }
    </style>
  </head>
  <body>
    <main>
      <img src="${href}icons/book-192.png" alt="" width="192" height="192" />
      <p class="name">${html.name}</p>
      <h1>${html.heading}</h1>
      <p>${html.body}</p>
      <a href="${href}">${html.link}</a>
    </main>
  </body>
</html>
`;
}

/**
 * Returns the 404 page in each language of the catalogs, read from that language's own catalog.
 *
 * @param catalogs - The catalogs to read, keyed by language, as {@link buildCatalogs} returns them.
 * @param url - The site's address from `siteUrl()` in `site.ts`. The page's links start with its
 *   path, or with `/` when it's `undefined`.
 * @throws `Error` if a catalog has no text for one of the page's keys.
 */
export function notFoundPages(catalogs: Catalogs, url: string | undefined): NotFoundPage[] {
  const root = url === undefined ? '/' : new URL(url).pathname;
  const directions = createInstance();
  return Object.entries(catalogs).map(([language, namespaces]) => {
    const text = Object.fromEntries(
      Object.entries(NOT_FOUND_KEYS).map(([field, key]) => {
        const value = lookup(namespaces.translation, key);
        if (typeof value !== 'string' || !value.trim())
          throw new Error(
            `The '${language}' catalog has no text for '${key}', which the 404 page needs`,
          );
        return [field, value];
      }),
    ) as Record<keyof typeof NOT_FOUND_KEYS, string>;
    return {
      language,
      fileName: language === sourceLanguage ? '404.html' : `${language}/404.html`,
      html: notFoundHtml(language, directions.dir(language), text, root),
    };
  });
}

/**
 * Returns a Vite plugin that writes the 404 page into the build, in every language the build
 * loads: only the source language in production, and the pseudo-locales too in other modes, for
 * the pseudo-locale checks. Cloudflare's `404-page` handling serves `404.html` for a missing page.
 *
 * @param url - The site's address from `siteUrl()` in `site.ts`, or `undefined` when it isn't
 *   known, which starts the page's links at `/`.
 * @throws `Error` from `configResolved` if a catalog has no text for one of the page's keys, which
 *   fails the build.
 */
export function notFoundPage(url: string | undefined): Plugin {
  let pages: NotFoundPage[] = [];
  return {
    name: 'litrpg-not-found-page',
    apply: 'build',
    configResolved(config) {
      pages = notFoundPages(buildCatalogs(config.mode), url);
    },
    generateBundle() {
      for (const { fileName, html } of pages)
        this.emitFile({ type: 'asset', fileName, source: html });
    },
  };
}
