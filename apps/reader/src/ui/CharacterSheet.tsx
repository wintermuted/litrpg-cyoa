import { effectiveStat, knownNpcs, type BookDef, type GameState } from '@litrpg-cyoa/engine';
import { Trans, useTranslation } from 'react-i18next';
import { useFormatters } from '../i18n/formatters';
import { Inventory } from './Inventory';

/** Props for {@link CharacterSheet}. */
interface Props {
  /** The book being played, which defines the stats, items, origins and leveling. */
  book: BookDef;
  /** The current game state to show. */
  state: GameState;
  /** Whether to show the raw story flags and the current turn and passage, for debugging. */
  showFlags: boolean;
  /** Called when the user ticks or clears the "Show story flags" box, with its new value. */
  onToggleFlags: (show: boolean) => void;
  /** Called when the user chooses to spend unspent stat points. */
  onSpendPoints: () => void;
  /** Called when the user equips an item, with its id, or removes it, with `undefined`. */
  onEquipmentChange: (itemId?: string) => void;
  /** Called when the user uses a healing item, with its id. */
  onUseItem: (itemId: string) => void;
}

/**
 * Shows the player's portrait, name, origin, level and XP, stats, inventory, standing with
 * known people and, if asked, the story flags.
 */
export function CharacterSheet({
  book,
  state,
  showFlags,
  onToggleFlags,
  onSpendPoints,
  onEquipmentChange,
  onUseItem,
}: Props) {
  const stats = book.stats.filter((s) => !s.hidden);
  const threshold = book.leveling?.thresholds[state.level - 1] ?? 0;
  const nextThreshold = book.leveling?.thresholds[state.level];
  const origin = book.origins?.find((entry) => entry.id === state.player.origin);
  const npcs = knownNpcs(book, state);
  const { t } = useTranslation();
  const { number } = useFormatters();
  return (
    <aside className="sheet" aria-label={t('character.sheet.label')}>
      <header className={book.player.portrait ? 'portrait-heading' : undefined}>
        {book.player.portrait && (
          <img
            className="portrait"
            src={`${import.meta.env.BASE_URL}${book.player.portrait}`}
            alt=""
            width={88}
            height={88}
          />
        )}
        <div>
          <h2 lang="en" translate="no">
            {state.player.name}
          </h2>
          {origin && (
            <p className="origin-name muted" lang="en" translate="no">
              {origin.name}
            </p>
          )}
        </div>
      </header>
      {book.leveling && (
        <section aria-label={t('character.sheet.experience.label')}>
          <h3>{t('character.sheet.experience.level', { level: number(state.level) })}</h3>
          <p>
            {nextThreshold !== undefined
              ? t('character.sheet.experience.progress', {
                  xp: number(state.xp),
                  next: number(nextThreshold),
                })
              : t('character.sheet.experience.maximum', { xp: number(state.xp) })}
          </p>
          {nextThreshold !== undefined && (
            <progress
              aria-label={t('character.sheet.experience.toNextLevel')}
              value={state.xp - threshold}
              max={nextThreshold - threshold}
            />
          )}
          {state.statPoints > 0 && (
            <button onClick={onSpendPoints}>
              {t('character.sheet.experience.spendPoints', { points: number(state.statPoints) })}
            </button>
          )}
        </section>
      )}

      <section>
        <h3>{t('character.sheet.stats.heading')}</h3>
        {stats.length === 0 && <p className="muted">{t('character.sheet.stats.none')}</p>}
        {stats.map((s) => {
          const value = state.stats[s.id] ?? 0;
          const effective = effectiveStat(book, state, s.id);
          const ranged = s.max !== undefined;
          const min = s.min ?? 0;
          const pct = ranged ? ((value - min) / Math.max(1, s.max! - min)) * 100 : 0;
          return (
            <div className="stat" key={s.id}>
              <div className="stat-row">
                <span lang="en" translate="no">
                  {s.name}
                </span>
                <span className="stat-value">
                  {number(effective)}
                  {effective !== value ? (
                    <span className="muted">
                      {' '}
                      {t('character.sheet.stats.base', { value: number(value) })}
                    </span>
                  ) : (
                    ranged && <span className="muted"> / {number(s.max!)}</span>
                  )}
                </span>
              </div>
              {ranged && (
                <div className="bar" aria-hidden="true">
                  <div
                    style={{
                      inlineSize: `${Math.max(0, Math.min(100, pct))}%`,
                    }}
                  />
                </div>
              )}
            </div>
          );
        })}
      </section>

      <Inventory
        book={book}
        state={state}
        onEquipmentChange={onEquipmentChange}
        onUseItem={onUseItem}
      />

      {npcs.length > 0 && (
        <section aria-label={t('character.sheet.people.label')}>
          <h3>{t('character.sheet.people.heading')}</h3>
          <ul className="flags">
            {npcs.map((npc) => (
              <li key={npc.id}>
                <span lang="en" translate="no">
                  {npc.name}
                </span>
                <span>
                  {t('character.sheet.people.standing', {
                    label: npc.label,
                    standing: number(npc.standing),
                  })}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <label className="toggle">
        <input
          type="checkbox"
          checked={showFlags}
          onChange={(e) => onToggleFlags(e.target.checked)}
        />{' '}
        {t('character.sheet.flags.toggle')}
      </label>
      {showFlags && (
        <section>
          <h3>{t('character.sheet.flags.heading')}</h3>
          <ul className="flags">
            {Object.entries(state.flags).map(([k, v]) => (
              <li key={k}>
                <code translate="no">{k}</code>
                {typeof v === 'string' ? (
                  <span lang="en" translate="no">
                    {v}
                  </span>
                ) : (
                  <span>
                    {typeof v === 'number'
                      ? number(v)
                      : t(v ? 'character.sheet.flags.true' : 'character.sheet.flags.false')}
                  </span>
                )}
              </li>
            ))}
          </ul>
          <p className="muted">
            <Trans
              i18nKey="character.sheet.flags.position"
              values={{ turn: number(state.turn), passage: state.scene.passageId }}
              components={{ code: <code translate="no" /> }}
            />
          </p>
        </section>
      )}
    </aside>
  );
}
