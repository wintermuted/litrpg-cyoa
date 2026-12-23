// @vitest-environment jsdom

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { compileBestiary } from '@litrpg-cyoa/engine';
import i18n from '../i18n/config';
import { currentFormatters } from '../i18n/formatters';
import { BattlerPage } from './BattlerPage';

const { stockEnemies } = compileBestiary(
  'enemies:\n  brute: { name: Brute, hp: 1200, attack: 3, defense: 1100, damage: 2d6+1, fleeDc: 1050 }',
);

/** Returns the text of server-rendered markup, without client-only combat portals. */
function renderText(params?: URLSearchParams) {
  vi.stubGlobal('document', undefined);
  try {
    const html = renderToStaticMarkup(
      <BattlerPage books={[]} stockEnemies={stockEnemies} battleParams={params} />,
    );
    return html.replace(/<!-- -->/g, '').replace(/<[^>]*>/g, '');
  } finally {
    vi.unstubAllGlobals();
  }
}

describe('enemy stats', () => {
  it.each(['en', 'en-XA', 'en-Arab'])(
    'are formatted for the locale, with dice from the catalog, in %s',
    async (locale) => {
      await i18n.changeLanguage(locale);
      const { number, signed } = currentFormatters();
      const damage = i18n.t('terms.diceModifier', {
        number: number(2),
        sides: number(6),
        modifier: signed(1),
      });
      expect(damage).not.toBe('terms.diceModifier');
      if (locale !== 'en') expect(damage).not.toBe('2d6+1');

      expect(renderText()).toContain(
        i18n.t('battler.setup.enemyStats', {
          hp: number(1200),
          attack: signed(3),
          defense: number(1100),
          damage,
          fleeDc: number(1050),
        }),
      );
      expect(renderText(new URLSearchParams({ stock: 'brute', level: '1' }))).toContain(
        i18n.t('combat.enemy.damage', { damage }),
      );
    },
  );
});
