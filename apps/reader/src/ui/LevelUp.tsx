import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import type { BookDef, GameState } from '@litrpg-cyoa/engine';
import { useFormatters } from '../i18n/formatters';
import { CONTENT } from './content';

/** The symbol on the button that removes a point from a stat, which has its own label. */
const REMOVE_SYMBOL = '-';

/** The symbol on the button that adds a point to a stat, which has its own label. */
const ADD_SYMBOL = '+';

/**
 * Lets the user spend stat points after leveling up, one point at a time, without going over a
 * stat's maximum.
 *
 * `onConfirm` is called with the points added to each stat by id, and `onClose` when the user
 * chooses to spend the points later.
 */
export function LevelUp({
  book,
  state,
  onConfirm,
  onClose,
}: {
  book: BookDef;
  state: GameState;
  onConfirm: (allocations: Record<string, number>) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { number } = useFormatters();
  const [allocations, setAllocations] = useState<Record<string, number>>({});
  const remaining = state.statPoints - Object.values(allocations).reduce((a, b) => a + b, 0);
  return (
    <section className="combat" aria-label={t('character.levelUp.label')}>
      <h2>{t('character.levelUp.heading', { level: number(state.level) })}</h2>
      <p role="status" aria-live="polite" aria-atomic="true">
        {t('character.levelUp.remaining', { count: remaining })}
      </p>
      {book.stats
        .filter((stat) => !stat.hidden)
        .map((stat) => {
          const allocated = allocations[stat.id] ?? 0;
          const value = state.stats[stat.id] + allocated;
          return (
            <div className="stat-row" key={stat.id}>
              <span>
                <Trans
                  i18nKey={
                    stat.max !== undefined
                      ? 'character.levelUp.valueMax'
                      : 'character.levelUp.value'
                  }
                  values={{
                    stat: stat.name,
                    value: number(value),
                    max: stat.max !== undefined ? number(stat.max) : undefined,
                  }}
                  components={{ content: CONTENT }}
                />
              </span>
              <div className="toolbar-actions">
                <button
                  aria-label={t('character.levelUp.removePoint', { stat: stat.name })}
                  disabled={allocated === 0}
                  onClick={() => setAllocations({ ...allocations, [stat.id]: allocated - 1 })}
                >
                  {REMOVE_SYMBOL}
                </button>
                <button
                  aria-label={t('character.levelUp.addPoint', { stat: stat.name })}
                  disabled={remaining === 0 || (stat.max !== undefined && value + 1 > stat.max)}
                  onClick={() => setAllocations({ ...allocations, [stat.id]: allocated + 1 })}
                >
                  {ADD_SYMBOL}
                </button>
              </div>
            </div>
          );
        })}
      <p className="muted">{t('character.levelUp.unspent')}</p>
      <div className="toolbar-actions">
        <button onClick={() => onConfirm(allocations)}>{t('character.levelUp.confirm')}</button>
        <button className="ghost" onClick={onClose}>
          {t('character.levelUp.later')}
        </button>
      </div>
    </section>
  );
}
