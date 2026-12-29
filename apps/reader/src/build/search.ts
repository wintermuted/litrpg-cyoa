import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import type { Plugin } from 'vite';

// What crawlers read: robots.txt and sitemap.xml, following corpo's search standard,
// https://github.com/wintermuted/corpo/blob/main/search/STANDARD.md

/** A page the build writes, as the server sends it. */
export interface BuiltPage {
  /** The file's path in the build, with `/` between folders, such as `index.html`. */
  file: string;
  /** The file's HTML. */
  html: string;
}

/** A page the sitemap lists. */
export interface SitemapEntry {
  /** The page's canonical URL. */
  url: string;
  /**
   * When the page's content last changed, as an ISO 8601 date and time such as
   * `2026-12-29T11:01:03-08:00`, or `undefined` when the build can't tell.
   */
  lastmod?: string;
}

/**
 * Returns `robots.txt`: every crawler may read every page, for search results and for AI answers.
 * It says nothing about AI training, which neither grants nor refuses permission, and blocks no
 * crawler (corpo ADR 0010).
 *
 * @param url - The site's address from `siteUrl()` in `site.ts`, which the `Sitemap` line names.
 */
export function robotsTxt(url: string): string {
  return `User-agent: *
Content-Signal: search=yes, ai-input=yes
Allow: /

Sitemap: ${new URL('sitemap.xml', url).href}
`;
}

/**
 * Returns the address Cloudflare serves a built page at, with `wrangler.jsonc`'s
 * `"html_handling": "auto-trailing-slash"`: `index.html` is its folder, and any other page drops
 * its `.html`, so `play.html` is `/play`.
 *
 * @param file - The page's path in the build, with `/` between folders.
 * @param url - The site's address from `siteUrl()` in `site.ts`.
 */
export function pageUrl(file: string, url: string): string {
  return new URL(file.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, ''), url).href;
}

/** Returns an HTML attribute's value with the entities `escapeHtml()` writes decoded. */
function decodeHtml(text: string): string {
  const characters: Record<string, string> = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    '#39': "'",
  };
  return text.replace(/&(amp|lt|gt|quot|#39);/g, (_entity, name: string) => characters[name]);
}

/**
 * Returns the attributes of every `<meta>` or `<link>` tag in a page, outside comments, with
 * lowercase names and decoded values.
 */
function tagsOf(html: string, name: 'meta' | 'link'): Record<string, string>[] {
  const markup = html.replace(/<!--[\s\S]*?-->/g, '');
  const tag = new RegExp(`<${name}\\b((?:[^>"']|"[^"]*"|'[^']*')*)>`, 'gi');
  return [...markup.matchAll(tag)].map(([, attributes]) =>
    Object.fromEntries(
      [...attributes.matchAll(/([^\s"'=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)].map(
        ([, attribute, double, single, bare]) => [
          attribute.toLowerCase(),
          decodeHtml(double ?? single ?? bare),
        ],
      ),
    ),
  );
}

/** Returns whether an attribute's value lists a word, as `rel` and `content` list theirs. */
function lists(value: string | undefined, word: string): boolean {
  return (value ?? '')
    .toLowerCase()
    .split(/[\s,]+/)
    .includes(word);
}

/**
 * Checks that no page redirects with a meta refresh. corpo's search standard asks for a 301 from
 * `_redirects` instead, and its ADR 0008 counts instant redirects as a phishing signal.
 *
 * @param pages - Every HTML page the build writes.
 * @throws `Error` naming the first page, in file order, that has a meta refresh.
 */
export function assertNoMetaRefresh(pages: readonly BuiltPage[]): void {
  const refresh = [...pages]
    .sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0))
    .find(({ html }) =>
      tagsOf(html, 'meta').some((tag) => tag['http-equiv']?.toLowerCase() === 'refresh'),
    );
  if (refresh)
    throw new Error(
      `${refresh.file} redirects with a meta refresh. Answer its address with a 301 from public/_redirects instead.`,
    );
}

/**
 * Returns the pages search engines may index, with their URLs, in file order: every page except
 * those marked `noindex` and those whose canonical URL is another page. A page with no canonical
 * URL is its own, so a new page is listed unless it says otherwise.
 *
 * @param pages - Every HTML page the build writes.
 * @param url - The site's address from `siteUrl()` in `site.ts`.
 * @throws `Error` from {@link assertNoMetaRefresh} if a page redirects with a meta refresh.
 */
export function indexablePages(
  pages: readonly BuiltPage[],
  url: string,
): { file: string; url: string }[] {
  assertNoMetaRefresh(pages);
  return [...pages]
    .sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0))
    .flatMap(({ file, html }) => {
      const noindex = tagsOf(html, 'meta').some(
        (tag) =>
          tag.name?.toLowerCase() === 'robots' &&
          (lists(tag.content, 'noindex') || lists(tag.content, 'none')),
      );
      if (noindex) return [];
      const own = pageUrl(file, url);
      const canonical = tagsOf(html, 'link').find((tag) => lists(tag.rel, 'canonical'))?.href;
      if (canonical !== undefined && new URL(canonical, own).href !== own) return [];
      return [{ file, url: own }];
    });
}

/** Returns text with the characters that are special in XML escaped. */
function escapeXml(text: string): string {
  const entities: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&apos;',
  };
  return text.replace(/[&<>"']/g, (character) => entities[character]);
}

/**
 * Returns `sitemap.xml` listing the pages. A page whose `lastmod` isn't known has none, since
 * search engines stop trusting dates that are wrong. It has no `priority` or `changefreq`, which
 * Google ignores.
 */
export function sitemapXml(entries: readonly SitemapEntry[]): string {
  const urls = entries.map(({ url, lastmod }) => {
    const date = lastmod === undefined ? '' : `\n    <lastmod>${escapeXml(lastmod)}</lastmod>`;
    return `  <url>\n    <loc>${escapeXml(url)}</loc>${date}\n  </url>\n`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('')}</urlset>
`;
}

/**
 * Returns when any of the files or folders last changed: the date of the newest Git commit to
 * them, which is never the build's own date.
 *
 * @param paths - The files and folders, relative to `cwd`.
 * @param cwd - The folder to run Git in, inside the repository.
 * @returns The commit's date as an ISO 8601 date and time, or `undefined` when Git can't say: no
 *   paths, no commit to them, no Git, or a shallow clone, such as `actions/checkout`'s default,
 *   which would date every file to the newest commit.
 */
export function lastChange(paths: readonly string[], cwd: string): string | undefined {
  if (paths.length === 0) return undefined;
  const git = (...args: string[]) =>
    execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  try {
    if (git('rev-parse', '--is-shallow-repository') !== 'false') return undefined;
    return git('log', '-1', '--format=%cI', '--', ...paths) || undefined;
  } catch {
    return undefined;
  }
}

/** Returns every HTML page in a folder and the folders inside it. */
function builtPages(dir: string): BuiltPage[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.html'))
    .map((file) => ({
      file: file.split(sep).join('/'),
      html: readFileSync(join(dir, file), 'utf8'),
    }));
}

/**
 * Returns a Vite plugin that writes `robots.txt` and `sitemap.xml` into the build once every other
 * file is written. The sitemap lists the pages {@link indexablePages} finds in the build, as the
 * server sends them, so a new page can't be left out. Every build, with or without the site's
 * address, fails if a page redirects with a meta refresh.
 *
 * @param url - The site's address from `siteUrl()` in `site.ts`. Both files need it for absolute
 *   URLs, so the build leaves them out when it's `undefined`, as in development and the test
 *   builds.
 * @param sources - The files and folders each page's content comes from, keyed by the page's path
 *   in the build and relative to Vite's root, for the page's `lastmod`. A page without them has no
 *   `lastmod`.
 * @throws `Error` from `writeBundle` if a page redirects with a meta refresh, or the build has no
 *   page search engines may index, which fails the build.
 */
export function searchFiles(
  url: string | undefined,
  sources: Readonly<Record<string, readonly string[]>>,
): Plugin {
  let root = '';
  let outDir = '';
  return {
    name: 'litrpg-search-files',
    apply: 'build',
    configResolved(config) {
      root = config.root;
      outDir = resolve(config.root, config.build.outDir);
    },
    writeBundle() {
      const built = builtPages(outDir);
      if (url === undefined) {
        assertNoMetaRefresh(built);
        return;
      }
      const pages = indexablePages(built, url);
      if (pages.length === 0)
        throw new Error('The build has no page search engines may index, for its sitemap.');
      const entries = pages.map(({ file, url: loc }) => ({
        url: loc,
        lastmod: sources[file] === undefined ? undefined : lastChange(sources[file], root),
      }));
      writeFileSync(join(outDir, 'sitemap.xml'), sitemapXml(entries));
      writeFileSync(join(outDir, 'robots.txt'), robotsTxt(url));
    },
  };
}
