// @vitest-environment jsdom

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { HtmlTagDescriptor, ResolvedConfig } from 'vite';
import { describe, expect, it } from 'vitest';
import { METADATA_KEYS, manifestFileName } from '../i18n/pageMetadata';
import { addPseudoLocales } from '../i18n/pseudo-locale';
import { resources } from '../i18n/resources';
import {
  buildCatalogs,
  headTags,
  localizedMetadata,
  localizedPages,
  sourcePage,
} from './localizedMetadata';

const english = resources.en.translation.app;
const pseudo = addPseudoLocales(resources, 'en');

/** Returns a pseudo-locale's `app` section, which has the same keys as English. */
const pseudoApp = (language: 'en-XA' | 'en-Arab') =>
  pseudo[language].translation.app as typeof english;

/** Returns the entry page as the build writes it: `index.html` with the plugin's head tags. */
function builtEntryPage(tags: HtmlTagDescriptor[]): Document {
  const page = new DOMParser().parseFromString(
    readFileSync(
      path.join(path.dirname(fileURLToPath(import.meta.url)), '../../index.html'),
      'utf8',
    ),
    'text/html',
  );
  for (const { tag, attrs, children } of tags) {
    const element = page.createElement(tag);
    for (const [name, value] of Object.entries(attrs ?? {})) element.setAttribute(name, `${value}`);
    element.innerHTML = typeof children === 'string' ? children : '';
    page.head.append(element);
  }
  return page;
}

describe('the entry page', () => {
  const page = builtEntryPage(headTags(sourcePage().metadata));
  const meta = (key: string) =>
    page.querySelector(`meta[name="${key}"], meta[property="${key}"]`)?.getAttribute('content');

  it('takes its title and description from the English catalog', () => {
    expect(page.title).toBe(english.title.library);
    expect(meta('description')).toBe(english.description);
    expect(meta('og:site_name')).toBe(english.name);
  });

  it('repeats the page title and description in link previews', () => {
    expect([meta('og:title'), meta('twitter:title')]).toEqual([page.title, page.title]);
    expect([meta('og:description'), meta('twitter:description')]).toEqual([
      meta('description'),
      meta('description'),
    ]);
    expect(meta('twitter:card')).toBe('summary');
  });

  it('names no address, which only the SITE_URL setting gives', () => {
    expect(meta('og:url')).toBeUndefined();
  });

  it('has one of each tag, so the plugin is their only source', () => {
    expect(page.querySelectorAll('title')).toHaveLength(1);
    expect(page.querySelectorAll('meta[name="description"]')).toHaveLength(1);
  });

  it('gives the installed app the same name and description as link previews', () => {
    const { manifest } = sourcePage();
    expect(manifest).toMatchObject({
      name: meta('og:site_name'),
      short_name: english.shortName,
      description: meta('description'),
      lang: 'en',
      dir: 'ltr',
    });
  });

  it('lists icons that exist, with a separate full-bleed maskable icon', () => {
    const icons = sourcePage().manifest.icons ?? [];
    const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public');
    for (const icon of icons) expect(existsSync(path.join(publicDir, icon.src))).toBe(true);
    expect(icons.filter((icon) => icon.purpose?.includes('maskable'))).toEqual([
      expect.objectContaining({ src: 'icons/book-maskable-512.png', purpose: 'maskable' }),
    ]);
  });
});

describe('localizedPages', () => {
  it('builds only English for production', () => {
    expect(localizedPages(buildCatalogs('production')).map((page) => page.language)).toEqual([
      'en',
    ]);
  });

  it.each(['en-XA', 'en-Arab'] as const)(
    "gives %s its own metadata and manifest, from that language's catalog",
    (language) => {
      const page = localizedPages(buildCatalogs('e2e')).find(
        (candidate) => candidate.language === language,
      );
      const app = pseudoApp(language);
      expect(page?.metadata).toEqual({
        title: app.title.library,
        description: app.description,
        name: app.name,
        shortName: app.shortName,
      });
      const source = sourcePage().metadata;
      for (const field of Object.keys(METADATA_KEYS) as (keyof typeof METADATA_KEYS)[])
        expect(page?.metadata[field], field).not.toBe(source[field]);
      expect(page?.manifest).toMatchObject({
        name: app.name,
        short_name: app.shortName,
        description: app.description,
        lang: language,
        dir: language === 'en-Arab' ? 'rtl' : 'ltr',
      });
    },
  );

  it('fails when a catalog has no text for a metadata key', () => {
    const { description: _description, ...app } = english;
    expect(() => localizedPages({ fr: { translation: { app } } })).toThrow(
      "The 'fr' catalog has no text for 'app.description', which the page needs",
    );
    expect(() =>
      localizedPages({ fr: { translation: { app: { ...english, shortName: ' ' } } } }),
    ).toThrow("no text for 'app.shortName'");
  });
});

describe('headTags', () => {
  it('escapes the title, which Vite writes as raw HTML', () => {
    const [title] = headTags({ ...sourcePage().metadata, title: 'Swords & <Sorcery>' });
    expect(title).toMatchObject({ tag: 'title', children: 'Swords &amp; &lt;Sorcery&gt;' });
  });
});

describe('localizedMetadata', () => {
  /** Runs the plugin's hooks for a Vite mode and returns the head tags and emitted files. */
  function runPlugin(mode: string) {
    const plugin = localizedMetadata();
    const call = (hook: unknown, context: object, ...args: unknown[]) =>
      (hook as (...hookArgs: unknown[]) => unknown).apply(context, args);
    call(plugin.configResolved, {}, { mode } as ResolvedConfig);
    const tags = call(plugin.transformIndexHtml, {}) as HtmlTagDescriptor[];
    const files = new Map<string, unknown>();
    call(plugin.generateBundle, {
      emitFile: ({ fileName, source }: { fileName: string; source: string }) =>
        files.set(fileName, JSON.parse(source)),
    });
    return { tags, files };
  }

  it('adds English head tags and no extra manifest to production builds', () => {
    const { tags, files } = runPlugin('production');
    expect(tags).toEqual(headTags(sourcePage().metadata));
    expect([...files.keys()]).toEqual([]);
  });

  it('writes a manifest for each pseudo-locale outside production', () => {
    const { tags, files } = runPlugin('e2e');
    expect(tags).toEqual(headTags(sourcePage().metadata));
    expect([...files.keys()]).toEqual([manifestFileName('en-XA'), manifestFileName('en-Arab')]);
    expect(files.get(manifestFileName('en-Arab'))).toMatchObject({
      name: pseudoApp('en-Arab').name,
      lang: 'en-Arab',
      dir: 'rtl',
    });
  });
});
