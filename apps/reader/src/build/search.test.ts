import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin, ResolvedConfig, UserConfig } from 'vite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildCatalogs } from './localizedMetadata';
import { notFoundPages } from './notFoundPage';
import {
  assertNoMetaRefresh,
  indexablePages,
  lastChange,
  pageUrl,
  robotsTxt,
  searchFiles,
  sitemapXml,
  type BuiltPage,
} from './search';

const reader = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const site = 'https://litrpg-cyoa.jnyeholt.io/';
const folders: string[] = [];

afterEach(() => {
  vi.unstubAllEnvs();
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

/** Returns a new empty folder, which the test removes afterwards. */
function tempFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), 'litrpg-search-'));
  folders.push(folder);
  return folder;
}

/**
 * Returns every page a build writes: the reader, every page in `public/`, which the build copies
 * as it is, and the 404 pages of the mode's languages.
 */
function sitePages(mode = 'production'): BuiltPage[] {
  const publicDir = join(reader, 'public');
  return [
    { file: 'index.html', html: readFileSync(join(reader, 'index.html'), 'utf8') },
    ...readdirSync(publicDir, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.html'))
      .map((file) => ({
        file: file.split(sep).join('/'),
        html: readFileSync(join(publicDir, file), 'utf8'),
      })),
    ...notFoundPages(buildCatalogs(mode), site).map(({ fileName, html }) => ({
      file: fileName,
      html,
    })),
  ];
}

/** Writes the pages into a new folder, as the build would. */
function writePages(pages: readonly BuiltPage[]): string {
  const folder = tempFolder();
  for (const { file, html } of pages) {
    mkdirSync(dirname(join(folder, file)), { recursive: true });
    writeFileSync(join(folder, file), html);
  }
  return folder;
}

/** Runs a plugin's `configResolved` and `writeBundle` hooks as a build into `outDir` would. */
function runBuild(plugin: Plugin, root: string, outDir: string): void {
  const call = (hook: unknown, ...args: unknown[]) => {
    type Handler = (...values: unknown[]) => void;
    const handler = typeof hook === 'function' ? hook : (hook as { handler: Handler }).handler;
    (handler as Handler).call({}, ...args);
  };
  call(plugin.configResolved, { root, build: { outDir } } as ResolvedConfig);
  call(plugin.writeBundle, {}, {});
}

describe('robotsTxt', () => {
  it('lets every crawler in for search and AI answers, says nothing of training, and names the sitemap', () => {
    expect(robotsTxt('https://example.com/games/')).toBe(
      [
        'User-agent: *',
        'Content-Signal: search=yes, ai-input=yes',
        'Allow: /',
        '',
        'Sitemap: https://example.com/games/sitemap.xml',
        '',
      ].join('\n'),
    );
  });
});

describe('pageUrl', () => {
  it('gives each page the address Cloudflare serves it at', () => {
    expect(pageUrl('index.html', site)).toBe(site);
    expect(pageUrl('guide/index.html', site)).toBe(`${site}guide/`);
    expect(pageUrl('play.html', 'https://example.com/games/')).toBe(
      'https://example.com/games/play',
    );
  });
});

describe('indexablePages', () => {
  it('lists the reader and leaves out every 404 page', () => {
    const pages = sitePages('e2e');
    expect(pages.map(({ file }) => file).sort()).toEqual([
      '404.html',
      'en-Arab/404.html',
      'en-XA/404.html',
      'index.html',
    ]);
    expect(indexablePages(pages, site)).toEqual([{ file: 'index.html', url: site }]);
  });

  it('lists a page whose canonical URL is its own, and leaves out one that names another page', () => {
    const url = 'https://example.com/games/';
    const page = (file: string, head: string) => ({
      file,
      html: `<!doctype html><html><head>${head}</head><body></body></html>`,
    });
    const pages = [
      page('guide/index.html', '<link rel="canonical" href="https://example.com/games/guide/" />'),
      page('help.html', `<link href='help' data-x="a>b" rel="alternate CANONICAL">`),
      page('play.html', '<link rel="canonical" href="./" />'),
      page('share.html', '<link rel="canonical" href="https://example.com/games/?a=1&amp;b=2" />'),
      page('old.html', '<meta content="NOINDEX, follow" name="ROBOTS">'),
      page('hidden.html', '<meta name="robots" content="none">'),
      page('notes.html', '<!-- <meta name="robots" content="noindex"> --><title>Notes</title>'),
    ];
    expect(indexablePages(pages, url)).toEqual([
      { file: 'guide/index.html', url: 'https://example.com/games/guide/' },
      { file: 'help.html', url: 'https://example.com/games/help' },
      { file: 'notes.html', url: 'https://example.com/games/notes' },
    ]);
  });
});

describe('assertNoMetaRefresh', () => {
  const page = (file: string, head: string) => ({
    file,
    html: `<!doctype html><html><head>${head}</head><body></body></html>`,
  });

  it("finds no meta refresh in any page the site's build writes", () => {
    expect(() => assertNoMetaRefresh(sitePages('e2e'))).not.toThrow();
  });

  it('fails on a meta refresh with or without a delay, but not in a comment', () => {
    const pages = [
      page('index.html', '<!-- <meta http-equiv="refresh" content="0; url=./"> -->'),
      page('slow.html', `<meta content='30' HTTP-EQUIV='Refresh'>`),
      page('moved.html', '<meta http-equiv="refresh" content="0; url=./#/credits" />'),
    ];
    expect(() => assertNoMetaRefresh(pages.slice(0, 1))).not.toThrow();
    expect(() => assertNoMetaRefresh(pages)).toThrow(
      'moved.html redirects with a meta refresh. Answer its address with a 301 from public/_redirects instead.',
    );
    expect(() => assertNoMetaRefresh(pages.slice(0, 2))).toThrow(/^slow\.html /);
    expect(() => indexablePages(pages, site)).toThrow(/^moved\.html /);
  });
});

describe('sitemapXml', () => {
  it('lists each page with its lastmod when known, escaped for XML', () => {
    expect(
      sitemapXml([
        { url: 'https://example.com/', lastmod: '2026-12-29T11:01:03-08:00' },
        { url: 'https://example.com/?a=1&b=2' },
      ]),
    ).toBe(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://example.com/</loc>
    <lastmod>2026-12-29T11:01:03-08:00</lastmod>
  </url>
  <url>
    <loc>https://example.com/?a=1&amp;b=2</loc>
  </url>
</urlset>
`);
  });
});

// Each test starts about ten Git processes, which can take a while on Windows.
describe('lastChange', { timeout: 30_000 }, () => {
  /** Runs Git in a folder, committing at `date` when it's given. */
  const git = (cwd: string, args: string[], date?: string) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.com',
        '-c',
        'commit.gpgsign=false',
        ...args,
      ],
      {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
      },
    );

  /** Returns a new repository whose `page.txt` last changed in 2026 and `other.txt` in 2027. */
  function repository(): string {
    const folder = tempFolder();
    git(folder, ['init', '-q']);
    writeFileSync(join(folder, 'page.txt'), 'one');
    git(folder, ['add', '.']);
    git(folder, ['commit', '-q', '-m', 'Add the page'], '2026-01-02T03:04:05+00:00');
    writeFileSync(join(folder, 'page.txt'), 'two');
    git(folder, ['commit', '-q', '-am', 'Change the page'], '2026-06-07T08:09:10-07:00');
    writeFileSync(join(folder, 'other.txt'), 'other');
    git(folder, ['add', '.']);
    git(folder, ['commit', '-q', '-m', 'Add another file'], '2027-01-01T00:00:00+01:00');
    return folder;
  }

  it("dates the files to their newest commit, not another file's or the build's", () => {
    const folder = repository();
    expect(lastChange(['page.txt'], folder)).toBe('2026-06-07T08:09:10-07:00');
    expect(lastChange(['page.txt', 'other.txt'], folder)).toBe('2027-01-01T00:00:00+01:00');
  });

  it("can't tell without paths, without a commit to them, outside Git or in a shallow clone", () => {
    const folder = repository();
    expect(lastChange([], folder)).toBeUndefined();
    expect(lastChange(['missing.txt'], folder)).toBeUndefined();
    expect(lastChange(['page.txt'], tempFolder())).toBeUndefined();
    const shallow = join(tempFolder(), 'shallow');
    git(tempFolder(), [
      'clone',
      '-q',
      '--depth',
      '1',
      `file:///${folder.replaceAll('\\', '/').replace(/^\//, '')}`,
      shallow,
    ]);
    expect(lastChange(['page.txt'], shallow)).toBeUndefined();
  });
});

describe('searchFiles', () => {
  it("writes the build's robots.txt and sitemap.xml, from the pages in it", () => {
    const outDir = writePages(sitePages());
    runBuild(searchFiles(site, {}), reader, outDir);
    expect(readFileSync(join(outDir, 'robots.txt'), 'utf8')).toBe(robotsTxt(site));
    expect(readFileSync(join(outDir, 'sitemap.xml'), 'utf8')).toBe(sitemapXml([{ url: site }]));
  });

  it('writes neither without the address, and fails a build with no page to index', () => {
    const outDir = writePages(sitePages());
    runBuild(searchFiles(undefined, {}), reader, outDir);
    expect(() => readFileSync(join(outDir, 'robots.txt'))).toThrow();
    expect(() => readFileSync(join(outDir, 'sitemap.xml'))).toThrow();
    const hidden = writePages(sitePages().filter(({ file }) => file !== 'index.html'));
    expect(() => runBuild(searchFiles(site, {}), reader, hidden)).toThrow(/no page/);
  });

  it('fails a build with a page that redirects with a meta refresh, with or without the address', () => {
    const moved = {
      file: 'credits.html',
      html: '<!doctype html><meta http-equiv="refresh" content="0; url=./#/credits">',
    };
    for (const url of [site, undefined]) {
      const outDir = writePages([...sitePages(), moved]);
      expect(() => runBuild(searchFiles(url, {}), reader, outDir)).toThrow(/^credits\.html /);
    }
  });

  // It loads vite.config.ts and runs Git over the books, which can take a while on Windows.
  it("is in the site's build, dating the reader's page from Git", { timeout: 30_000 }, async () => {
    vi.stubEnv('SITE_URL', site);
    vi.resetModules();
    const config = (await import('../../vite.config')).default as UserConfig;
    const flatten = (option: unknown): Plugin[] =>
      Array.isArray(option) ? option.flatMap(flatten) : option ? [option as Plugin] : [];
    const plugin = flatten(config.plugins).find(({ name }) => name === 'litrpg-search-files');
    expect(plugin).toBeDefined();
    const outDir = writePages(sitePages());
    runBuild(plugin as Plugin, reader, outDir);
    expect(readFileSync(join(outDir, 'robots.txt'), 'utf8')).toBe(robotsTxt(site));
    const sitemap = readFileSync(join(outDir, 'sitemap.xml'), 'utf8');
    expect([...sitemap.matchAll(/<loc>([^<]*)<\/loc>/g)].map(([, loc]) => loc)).toEqual([site]);
    const shallow = execFileSync('git', ['rev-parse', '--is-shallow-repository'], {
      cwd: reader,
      encoding: 'utf8',
    }).trim();
    const lastmod = /<lastmod>([^<]*)<\/lastmod>/.exec(sitemap)?.[1];
    if (shallow === 'false')
      expect(lastmod).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);
    else expect(lastmod).toBeUndefined();
  });
});

describe('_headers', () => {
  it('keeps every workers.dev address, such as a preview, out of search results', () => {
    const headers = readFileSync(join(reader, 'public', '_headers'), 'utf8').replaceAll('\r', '');
    expect(headers).toContain(
      '\nhttps://:version.:subdomain.workers.dev/*\n  X-Robots-Tag: noindex\n',
    );
  });
});

describe('_redirects', () => {
  /** The rules in `public/_redirects`, each split into its source, destination and status. */
  const rules = () =>
    readFileSync(join(reader, 'public', '_redirects'), 'utf8')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line !== '' && !line.startsWith('#'))
      .map((line) => line.split(/\s+/));

  it("answers the old credits page, at both its addresses, with a 301 to the reader's credits", () => {
    expect(rules()).toEqual([
      ['/art-credits.html', '/#/credits', '301'],
      ['/art-credits', '/#/credits', '301'],
    ]);
  });

  // Cloudflare ignores a line it can't read, so a typo would silently drop the redirect.
  it('has only rules Cloudflare reads: a path, a path or https URL, and a permanent redirect', () => {
    for (const rule of rules()) {
      expect(rule).toHaveLength(3);
      const [source, destination, status] = rule;
      expect(source).toMatch(/^\/\S*$/);
      expect(destination).toMatch(/^(?:\/|https:\/\/)\S*$/);
      expect(status).toBe('301');
    }
  });
});
