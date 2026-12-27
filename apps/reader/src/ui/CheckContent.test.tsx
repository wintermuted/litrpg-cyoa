// @vitest-environment jsdom

import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { compileBook, newGame, rollCheck, type RollResult } from '@litrpg-cyoa/engine';
import i18n from '../i18n/config';
import { engineMessageText } from '../i18n/engineMessages';
import { DiceRoll } from './DiceRoll';
import { Journal } from './Journal';
import { SaveMenu } from './SaveMenu';

const LABEL = 'Talk your way past';

const compiled = compileBook(
  'checks',
  `
title: Checks
start: start
stats:
  wits: { name: Wits, default: 1 }
`,
  [
    {
      file: 'story.md',
      text: `## start\n{check: wits + 1d6 >= 6 -> done | done | ${LABEL}}\n## done\nDone.`,
    },
  ],
);
if (!compiled.book) throw new Error(compiled.errors.join('\n'));
const book = compiled.book;
const rolled = rollCheck(book, newGame(book, 1), 0);

// jsdom has no modal dialogs, so these stand in for the browser's.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.open = false;
  };
});

/** Renders static markup into a detached element. */
function render(element: ReactElement) {
  const root = document.createElement('div');
  root.innerHTML = renderToStaticMarkup(element);
  return root;
}

/** Returns the text in an element that isn't marked as book text, which translation can change. */
function translatable(element: Element) {
  const copy = element.cloneNode(true) as Element;
  copy.querySelectorAll('[translate="no"]').forEach((marked) => marked.remove());
  return copy.textContent ?? '';
}

/** Returns the book text marked as English in an element. */
function bookText(element: Element | null | undefined) {
  return [...(element?.querySelectorAll('[lang="en"][translate="no"]') ?? [])].map(
    (marked) => marked.textContent,
  );
}

/**
 * Returns a value as a catalog entry fills it in: the pseudo-locales mark each value with tag
 * characters, U+E007B before it and U+E007D after it.
 */
function filledIn(locale: string, value: string) {
  return locale === 'en' ? value : `\u{E007B}${value}\u{E007D}`;
}

describe('check content', () => {
  it.each(['en', 'en-XA', 'en-Arab'])(
    "marks a check's label and expression as book text in %s",
    async (locale) => {
      await i18n.changeLanguage(locale);
      const dice = render(<DiceRoll roll={rolled.scene.lastRoll!} />);
      expect(bookText(dice)).toEqual([LABEL]);
      expect(dice.querySelector('.roll-math code')?.getAttribute('translate')).toBe('no');
      expect(translatable(dice)).not.toMatch(/Talk|wits/);

      const journal = render(<Journal book={book} state={rolled} defaultOpen />);
      const entry = journal.querySelector('.journal-path .path-check');
      expect(bookText(entry)).toEqual([filledIn(locale, LABEL)]);
      expect(translatable(entry!)).not.toContain('Talk');
      expect(translatable(entry!)).toMatch(/\S/);
    },
  );

  it.each(['en', 'en-XA', 'en-Arab'])(
    'marks the expression of a check without a label in %s',
    async (locale) => {
      await i18n.changeLanguage(locale);
      const roll: RollResult = {
        source: 'wits<5',
        rolls: [],
        left: 1,
        op: '<',
        right: 5,
        success: true,
      };
      const label = render(<DiceRoll roll={roll} />).querySelector('.roll-label')!;
      expect(bookText(label)).toEqual([filledIn(locale, 'wits<5')]);
      expect(translatable(label)).not.toContain('wits');
      expect(translatable(label)).toMatch(/\p{L}/u);
    },
  );

  it.each(['en', 'en-XA', 'en-Arab'])(
    'marks only the expression of an unlabeled check in the journal in %s',
    async (locale) => {
      await i18n.changeLanguage(locale);
      const unlabeled = compileBook(
        'unlabeled',
        'title: Unlabeled\nstart: start\nstats:\n  wits: { name: Wits, default: 1 }\n',
        [
          {
            file: 'story.md',
            text: '## start\n{check: wits + 1d6 >= 6 -> done | done}\n## done\nDone.',
          },
        ],
      ).book!;
      const state = rollCheck(unlabeled, newGame(unlabeled, 1), 0);
      const journal = render(<Journal book={unlabeled} state={state} defaultOpen />);
      const entry = journal.querySelector('.journal-path .path-check')!;
      expect(bookText(entry)).toEqual([filledIn(locale, state.scene.lastRoll!.source)]);
      expect(translatable(entry)).not.toContain('wits');
      expect(translatable(entry)).toContain(
        engineMessageText(i18n.t, {
          key: 'check.roll',
          params: { source: '' },
        })
          .replace(filledIn(locale, ''), '')
          .trim(),
      );
    },
  );

  it.each(['en', 'en-XA', 'en-Arab'])(
    "marks a check's label in a save's last move in %s",
    async (locale) => {
      await i18n.changeLanguage(locale);
      localStorage.setItem('litrpg-cyoa:checks:1', JSON.stringify({ state: rolled }));
      const node = document.createElement('div');
      document.body.append(node);
      const root = createRoot(node);
      try {
        act(() =>
          root.render(<SaveMenu book={book} state={null} onLoad={() => {}} onClose={() => {}} />),
        );
        const move = node.querySelectorAll('.slots li .muted')[1];
        expect(bookText(move)).toEqual([filledIn(locale, LABEL)]);
        expect(translatable(move!)).not.toContain('Talk');
        expect(move?.textContent).not.toContain('<content>');
      } finally {
        act(() => root.unmount());
        node.remove();
        localStorage.clear();
      }
    },
  );
});
