// @vitest-environment jsdom

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { compileBook, newGame } from '@litrpg-cyoa/engine';
import i18n from '../i18n/config';
import { currentFormatters } from '../i18n/formatters';
import { CharacterSheet } from './CharacterSheet';

const compiled = compileBook(
  'flags',
  `
title: Flags
start: start
flags: { bribed: true, soaked: false, coins: 1234, motto: Sink or swim }
`,
  [{ file: 'story.md', text: '## start\nDone.' }],
);
if (!compiled.book) throw new Error(compiled.errors.join('\n'));
const book = compiled.book;

/** Renders the character sheet with the story flags shown, as a detached element. */
function renderFlags() {
  const root = document.createElement('div');
  root.innerHTML = renderToStaticMarkup(
    <CharacterSheet
      book={book}
      state={newGame(book, 1)}
      showFlags
      onToggleFlags={() => {}}
      onSpendPoints={() => {}}
      onEquipmentChange={() => {}}
      onUseItem={() => {}}
    />,
  );
  return root;
}

describe('story flags', () => {
  it.each(['en', 'en-XA', 'en-Arab'])(
    'show values in the reader language and leave story ids untranslated in %s',
    async (locale) => {
      await i18n.changeLanguage(locale);
      const root = renderFlags();
      const values = Object.fromEntries(
        [...root.querySelectorAll('.flags li')].map((item) => [
          item.querySelector('code')?.textContent,
          item.querySelector('span'),
        ]),
      );
      expect(Object.keys(values)).toEqual(['bribed', 'soaked', 'coins', 'motto']);
      for (const code of root.querySelectorAll('.flags code, .muted code')) {
        expect(code.getAttribute('translate')).toBe('no');
      }
      expect(root.querySelector('.muted code')?.textContent).toBe(
        // The pseudo-locales mark each interpolated value with tag characters, U+E007B and U+E007D.
        locale === 'en' ? 'start' : '\u{E007B}start\u{E007D}',
      );
      expect(values.bribed?.textContent).toBe(i18n.t('character.sheet.flags.true'));
      expect(values.soaked?.textContent).toBe(i18n.t('character.sheet.flags.false'));
      expect(values.coins?.textContent).toBe(currentFormatters().number(1234));
      expect(values.motto?.textContent).toBe('Sink or swim');
      expect(values.motto?.getAttribute('lang')).toBe('en');
      expect(values.motto?.getAttribute('translate')).toBe('no');
    },
  );
});
