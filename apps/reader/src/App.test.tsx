// @vitest-environment jsdom

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import statementText from '../../../docs/accessibility.md?raw';
import { App } from './App';
import { sourcePage } from './build/localizedMetadata';
import i18n, { languageStorageKey } from './i18n/config';
import { KIDS_SKILL_LEVEL_KEY } from './ui/kidsSettings';
import { SETTINGS_KEY } from './ui/readingSettings';

vi.mock('virtual:books', async () => {
  const { compileBook } = await import('@litrpg-cyoa/engine');
  const books = [
    ['little-trail', 'Little Trail', 'kids'],
    ['long-trail', 'Long Trail', 'general'],
  ].map(([slug, title, audience]) => {
    const endings = audience === 'kids' ? '\nendings:\n  end: The End' : '';
    const result = compileBook(
      slug,
      `title: ${title}\nstart: start\naudience: ${audience}${endings}`,
      [
        {
          file: 'story.md',
          text: [
            '## start\nA bird calls.\n\n[[Follow the bird -> tree]]',
            ...(audience === 'kids' ? ['[[Visit the stream -> stream]]'] : []),
            '## tree\nYou find its nest.\n\n[[Wave goodbye -> end]]',
            '## end\nThe bird sings goodbye.',
            ...(audience === 'kids'
              ? [
                  '## stream\nCount the shells.\n\n{math: 1 + 1 -> bank | objects: shells | max: 5 | hint: Count both shells. | reveal: The bird counts one, two.}',
                  '## bank\nYou cross the stream.\n\n[[Follow the bird -> tree]]\n[[Watch the river -> tree | if: kids.skillLevel == "level-2"]]',
                ]
              : []),
          ].join('\n'),
        },
      ],
    );
    if (!result.book) throw new Error(result.errors.join('\n'));
    return result.book;
  });
  return { default: books };
});

vi.mock('virtual:campaigns', () => ({ default: [] }));
vi.mock('virtual:bestiary', () => ({ default: [] }));
// vite-plugin-pwa resolves this to `/@vite-plugin-pwa/...`, which Vitest can only load as a file
// on POSIX; on Windows it isn't an absolute path. These tests don't use the service worker.
vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: () => ({
    offlineReady: [false, () => {}],
    needRefresh: [false, () => {}],
    updateServiceWorker: async () => {},
  }),
}));
vi.mock('./ui/layout', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./ui/layout')>()),
  scrollContentToTop: vi.fn(),
}));

/** The title the build gives `index.html`, which the library keeps. */
const entryTitle = sourcePage().metadata.title;

describe("Kids' Adventures", () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    window.history.replaceState(null, '', '/?debug#/');
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<App />));
  });

  afterEach(async () => {
    act(() => root.unmount());
    container.remove();
    localStorage.clear();
    window.history.replaceState(null, '', '/');
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    await i18n.changeLanguage('en');
  });

  function navigate(link: HTMLAnchorElement | null) {
    const href = link?.getAttribute('href');
    if (!href) throw new Error('Missing story or navigation link');
    act(() => {
      window.history.replaceState(null, '', href);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
  }

  function click(label: string) {
    const button = Array.from(container.querySelectorAll('button')).find((entry) =>
      entry.textContent?.includes(label),
    );
    if (!button) throw new Error(`Missing button: ${label}`);
    act(() => button.click());
  }

  const shelfLink = () => container.querySelector<HTMLAnchorElement>('nav a[href="#/kids"]');
  const bookLink = () => container.querySelector<HTMLAnchorElement>('main a[href^="#/book/"]');
  const passage = () => container.querySelector('.passage')?.textContent;

  it('keeps the shelves separate and identifies the active kids section', () => {
    expect(container.querySelector('main a[href="#/kids"]')).not.toBeNull();
    expect(bookLink()?.textContent).toContain('Long Trail');
    expect(container.textContent).not.toContain('Little Trail');
    navigate(shelfLink());
    expect(shelfLink()?.getAttribute('aria-current')).toBe('page');
    expect(bookLink()?.textContent).toContain('Little Trail');
    expect(container.textContent).not.toContain('Long Trail');
    navigate(container.querySelector('nav a[href="#/"]'));
    expect(shelfLink()?.hasAttribute('aria-current')).toBe(false);
  });

  it("links the English accessibility statement from the footer, in Kids' Adventures too", () => {
    const statement = () =>
      Array.from(container.querySelectorAll<HTMLAnchorElement>('footer a')).find(
        (link) => link.textContent === 'Accessibility',
      );
    for (const shelf of [null, shelfLink()]) {
      if (shelf) navigate(shelf);
      expect(statement()?.getAttribute('href')).toBe(
        'https://github.com/wintermuted/litrpg-cyoa/blob/main/docs/accessibility.md',
      );
      expect(statement()?.getAttribute('hreflang')).toBe('en');
    }
    expect(statementText).toMatch(/^# Accessibility statement for Lit RPG Adventures$/m);
  });

  it("shows a localized app switcher outside Kids' Adventures", async () => {
    const switcher = () => container.querySelector('footer wm-app-switcher');
    expect(container.querySelector('footer')?.firstElementChild).toBe(switcher());
    expect(switcher()?.getAttribute('label')).toBe('Apps');
    expect(switcher()?.hasAttribute('built-in-only')).toBe(false);
    await act(async () => {
      await i18n.changeLanguage('en-XA');
    });
    expect(switcher()?.getAttribute('label')).toBe(i18n.t('app.footer.apps'));
    navigate(shelfLink());
    expect(switcher()).toBeNull();
    navigate(bookLink());
    expect(switcher()).toBeNull();
    navigate(container.querySelector('nav a[href="#/"]'));
    expect(switcher()?.getAttribute('label')).toBe(i18n.t('app.footer.apps'));
  });

  const languagePicker = () =>
    Array.from(container.querySelectorAll('select')).find(
      (select) => select.closest('#reading-settings') && select.querySelector('option[lang]'),
    );

  function pickLanguage(language: string) {
    const picker = languagePicker();
    if (!picker) throw new Error('Missing language picker');
    return act(async () => {
      picker.value = language;
      picker.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }

  it('lets a reader pick a language in Reading settings, named in its own language', async () => {
    const picker = languagePicker();
    expect(picker?.labels[0]?.firstChild?.textContent).toBe('Language');
    const options = Array.from(picker?.options ?? []).map((option) => ({
      value: option.value,
      lang: option.lang,
      dir: option.dir,
      translate: option.getAttribute('translate'),
    }));
    expect(options).toEqual(
      ['en', 'en-XA', 'en-Arab'].map((value) => ({
        value,
        lang: value,
        dir: value === 'en-Arab' ? 'rtl' : 'ltr',
        translate: 'no',
      })),
    );
    expect(picker?.options[0].textContent).toBe('English');
    expect(picker?.options[1].textContent).toMatch(/^Ḗƞɠŀīşħ/);

    await pickLanguage('en-XA');
    expect(localStorage.getItem(languageStorageKey)).toBe('en-XA');
    expect(document.documentElement.lang).toBe('en-XA');
    expect(languagePicker()?.value).toBe('en-XA');
    expect(languagePicker()?.labels[0]?.firstChild?.textContent).toMatch(/^\[Ŀȧƞɠŭȧɠḗ/);
  });

  it("switches language in Kids' Adventures without saving it", async () => {
    navigate(shelfLink());
    await pickLanguage('en-Arab');
    expect(document.documentElement.dir).toBe('rtl');
    expect(localStorage.getItem(languageStorageKey)).toBeNull();
  });

  it('restores a backup from Reading settings and loads it at once, outside Kids’ Adventures', async () => {
    const backup = JSON.stringify({
      app: 'litrpg-cyoa',
      schemaVersion: 1,
      exportedAt: '2026-12-28T10:00:00.000Z',
      data: {
        [SETTINGS_KEY]: JSON.stringify({
          textSize: 'large',
          lineSpacing: 'standard',
          theme: 'dark',
          motion: 'system',
        }),
        [languageStorageKey]: 'en-XA',
      },
    });
    navigate(bookLink());
    const input = container.querySelector<HTMLInputElement>(
      '#reading-settings .data-backup input[type="file"]',
    )!;
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [Object.assign(new File([backup], 'backup.json'), { text: async () => backup })],
    });
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const restore = Array.from(container.querySelectorAll('#reading-settings button')).find(
      (button) => button.textContent === 'Restore',
    ) as HTMLButtonElement;
    await act(async () => restore.click());

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.dataset.textSize).toBe('large');
    expect(document.documentElement.lang).toBe('en-XA');
    // The reader returns to the library, which shows the restored progress.
    expect(window.location.hash).toBe('#/');
    expect(bookLink()?.textContent).toContain('Long Trail');

    navigate(shelfLink());
    expect(container.querySelector('#reading-settings .data-backup')).toBeNull();
  });

  it('keeps the entry page title on the library, including after reading a book', () => {
    expect(document.title).toBe(entryTitle);
    navigate(bookLink());
    expect(document.title).toBe('\u2068Long Trail\u2069 · Lit RPG Adventures');
    navigate(container.querySelector('nav a[href="#/"]'));
    expect(document.title).toBe(entryTitle);
  });

  it('opens the simple reader, keeps reading settings, and restores autosave and Undo', () => {
    navigate(shelfLink());
    navigate(bookLink());
    expect(shelfLink()?.getAttribute('aria-current')).toBe('page');
    expect(passage()).toContain('A bird calls.');
    expect(container.querySelector('nav a[href="#/battler"]')).toBeNull();
    expect(container.querySelector('.playtest, .reader aside, .run-identity')).toBeNull();
    expect(container.textContent).not.toContain('Saves');

    for (const [label, value] of [
      ['Text size', 'extra-large'],
      ['Line spacing', 'wide'],
    ]) {
      const field = Array.from(container.querySelectorAll('select')).find((select) =>
        select.labels?.[0]?.textContent?.startsWith(label),
      );
      if (!field) throw new Error(`Missing setting: ${label}`);
      act(() => {
        field.value = value;
        field.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }
    expect(document.documentElement.dataset.textSize).toBe('extra-large');
    expect(document.documentElement.dataset.lineSpacing).toBe('wide');
    expect(localStorage.getItem(SETTINGS_KEY)).toBeNull();

    click('Follow the bird');
    expect(passage()).toContain('You find its nest.');
    navigate(container.querySelector('.kids-reader .toolbar a[href="#/kids"]'));
    navigate(bookLink());
    expect(passage()).toContain('You find its nest.');
    click('Undo');
    expect(passage()).toContain('A bird calls.');
    click('Follow the bird');
    click('Wave goodbye');
    navigate(container.querySelector('.ending a[href="#/kids"]'));
    expect(container.querySelector('main h1')?.textContent).toBe("Kids' Adventures");
  });

  it('keeps the adult-selected level separate from kids progress and exposes it to the reader', () => {
    navigate(shelfLink());
    const level = container.querySelector<HTMLSelectElement>('#kids-skill-level');
    expect(level?.labels[0]?.textContent).toBe('Choose a level');
    expect(container.textContent).toContain("We never ask for a child's age.");
    if (!level) throw new Error('Missing kids skill level picker');

    act(() => {
      level.value = 'level-2';
      level.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(localStorage.getItem(KIDS_SKILL_LEVEL_KEY)).toBe('level-2');

    navigate(bookLink());
    expect(container.querySelector('.kids-reader')?.getAttribute('data-skill-level')).toBe(
      'level-2',
    );
    click('Follow the bird');
    const progressKey = 'litrpg-cyoa:little-trail:auto';
    const progress = JSON.parse(localStorage.getItem(progressKey)!);
    navigate(container.querySelector('.kids-reader .toolbar a[href="#/kids"]'));

    const picker = container.querySelector<HTMLSelectElement>('#kids-skill-level');
    if (!picker) throw new Error('Missing kids skill level picker');
    act(() => {
      picker.value = 'level-1';
      picker.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(JSON.parse(localStorage.getItem(progressKey)!)).toEqual(progress);

    navigate(bookLink());
    expect(container.querySelector('.kids-reader')?.getAttribute('data-skill-level')).toBe(
      'level-1',
    );
    expect(passage()).toContain('You find its nest.');
    click('Wave goodbye');
    navigate(container.querySelector('.ending a[href="#/kids"]'));
    expect(
      [...Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))].sort(),
    ).toEqual([KIDS_SKILL_LEVEL_KEY, progressKey].sort());
  });

  it('names the level in use, from the catalog, when the saved level is damaged', () => {
    const key = 'library.skillLevel.options.level-1';
    const label = i18n.t(key);
    i18n.addResource('en', 'translation', key, 'First steps');
    try {
      localStorage.setItem(KIDS_SKILL_LEVEL_KEY, 'level-9');
      act(() => root.unmount());
      root = createRoot(container);
      act(() => root.render(<App />));
      navigate(shelfLink());
      expect(container.querySelector('main .notice[role="status"]')?.textContent).toBe(
        'The saved skill level is damaged. Using First steps.',
      );
    } finally {
      i18n.addResource('en', 'translation', key, label);
    }
  });

  it('lets kids try again in place and keep exploring after a demonstration', () => {
    navigate(shelfLink());
    navigate(bookLink());
    click('Visit the stream');
    expect(container.querySelector('.learning h2')?.textContent).toBe('Count and answer');
    for (let attempt = 0; attempt < 3; attempt++) {
      const one = Array.from(
        container.querySelectorAll<HTMLButtonElement>('.number-pad button'),
      ).find((button) => button.textContent === '1');
      if (!one) throw new Error('Missing number 1');
      act(() => one.click());
      click('Check my answer');
      expect(passage()).toContain('Count the shells.');
      if (attempt < 2) {
        expect(container.querySelector('.learning-feedback')?.textContent).toContain(
          'Count both shells.',
        );
      }
    }
    expect(container.querySelector('.learning-feedback')?.textContent).toContain(
      'The bird counts one, two.',
    );
    click('Continue the story');
    expect(passage()).toContain('You cross the stream.');
    click('Follow the bird');
    expect(passage()).toContain('You find its nest.');
  });

  it('updates skill-level choices when resuming at a story junction', () => {
    navigate(shelfLink());
    navigate(bookLink());
    click('Visit the stream');
    act(() => {
      const two = Array.from(
        container.querySelectorAll<HTMLButtonElement>('.number-pad button'),
      ).find((button) => button.textContent === '2');
      if (!two) throw new Error('Missing number 2');
      two.click();
    });
    click('Check my answer');
    expect(passage()).toContain('You cross the stream.');
    expect(container.textContent).not.toContain('Watch the river');

    navigate(container.querySelector('.kids-reader .toolbar a[href="#/kids"]'));
    const picker = container.querySelector<HTMLSelectElement>('#kids-skill-level');
    if (!picker) throw new Error('Missing kids skill level picker');
    act(() => {
      picker.value = 'level-2';
      picker.dispatchEvent(new Event('change', { bubbles: true }));
    });
    navigate(bookLink());
    expect(passage()).toContain('You cross the stream.');
    click('Watch the river');
    expect(passage()).toContain('You find its nest.');
  });

  it('reads the story and choices aloud with an on-device voice and stores nothing new', () => {
    const speak = vi.fn();
    vi.stubGlobal('speechSynthesis', {
      getVoices: () => [{ lang: 'en-US', localService: true, default: true }],
      speak,
      cancel: vi.fn(),
      addEventListener: vi.fn(),
    });
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        constructor(readonly text: string) {}
      },
    );
    act(() => root.unmount());
    root = createRoot(container);
    act(() => root.render(<App />));
    navigate(shelfLink());
    expect(container.querySelector('.kids-read-aloud')?.textContent).toContain(
      'nothing is sent online',
    );
    navigate(bookLink());
    click('Read to me');
    expect(speak.mock.calls[0][0].text).toBe(
      'A bird calls. You can choose: Follow the bird. Or, Visit the stream.',
    );
    expect(Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))).toEqual([
      'litrpg-cyoa:little-trail:auto',
    ]);
  });
});
