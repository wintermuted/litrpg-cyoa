import type { BookDef, GameState, ItemDef } from '@litrpg-cyoa/engine';
import { useTranslation } from 'react-i18next';
import { useFormatters } from '../i18n/formatters';
import { elementName } from '../i18n/gameTerms';
import { CONTENT_ATTRIBUTES } from './content';

/** Props for {@link Inventory}. */
interface Props {
  /** The book being played, which defines the items and stats. */
  book: BookDef;
  /** The current game state, with what the player owns and has equipped. */
  state: GameState;
  /** Called when the user equips an item, with its id, or removes it, with `undefined`. */
  onEquipmentChange: (itemId?: string) => void;
  /** Called when the user uses a healing item, with its id. */
  onUseItem: (itemId: string) => void;
}

/**
 * The inventory group an item is listed under.
 *
 * - `equipped`: the gear the player has equipped.
 * - `gear`: other items that can be equipped.
 * - `consumable`: items that heal.
 * - `other`: everything else, apart from currencies.
 */
type Kind = 'equipped' | 'gear' | 'consumable' | 'other';

/** The inventory groups in the order they are listed, with the decorative icon for each. */
const GROUPS: { kind: Kind; icon: string }[] = [
  { kind: 'equipped', icon: '🛡️' },
  { kind: 'gear', icon: '⚔️' },
  { kind: 'consumable', icon: '🧪' },
  { kind: 'other', icon: '📜' },
];

/** The decorative coin shown before each currency. */
const COIN_ICON = '🪙';

/** The decorative backpack shown when the player owns nothing. */
const PACK_ICON = '🎒';

/**
 * Shows the player's currencies and owned items, grouped by kind, and lets the user equip,
 * remove and use them outside combat.
 */
export function Inventory({ book, state, onEquipmentChange, onUseItem }: Props) {
  const { t } = useTranslation();
  const { number, signed } = useFormatters();
  const currencyIds = new Set(book.merchants?.map((merchant) => merchant.currency));
  const currencies = book.items.filter((item) => currencyIds.has(item.id));
  const owned = book.items.filter(
    (item) => !currencyIds.has(item.id) && (state.inventory[item.id] ?? 0) > 0,
  );
  const kindOf = (item: ItemDef): Kind =>
    item.equip
      ? state.equipment === item.id
        ? 'equipped'
        : 'gear'
      : item.heal
        ? 'consumable'
        : 'other';
  const groups = GROUPS.map((group) => ({
    ...group,
    items: owned.filter((item) => kindOf(item) === group.kind),
  })).filter((group) => group.items.length > 0);
  const maxHp = book.stats.find((stat) => stat.id === 'hp')?.max;
  const fullHealth = maxHp !== undefined && (state.stats.hp ?? 0) >= maxHp;
  const statName = (id: string) => book.stats.find((stat) => stat.id === id)?.name ?? id;
  const actionable = owned.some((item) => item.equip || item.heal);

  return (
    <section className="inventory-panel" aria-label={t('character.inventory.label')}>
      <h3>{t('character.inventory.label')}</h3>
      {currencies.length > 0 && (
        <ul className="purse" aria-label={t('character.inventory.currency')}>
          {currencies.map((item) => (
            <li key={item.id} title={item.description} {...CONTENT_ATTRIBUTES}>
              <span aria-hidden="true">{COIN_ICON}</span>
              <strong>{number(state.inventory[item.id] ?? 0)}</strong> {item.name}
            </li>
          ))}
        </ul>
      )}
      {state.combat && actionable && (
        <p className="inventory-note muted">{t('character.inventory.inCombat')}</p>
      )}
      {owned.length === 0 ? (
        <p className="inventory-empty muted">
          <span aria-hidden="true">{PACK_ICON}</span> {t('character.inventory.empty')}
        </p>
      ) : (
        groups.map((group) => (
          <div className="inventory-group" key={group.kind}>
            {groups.length > 1 && <h4>{t(`character.inventory.groups.${group.kind}`)}</h4>}
            <ul className="inventory">
              {group.items.map((item) => {
                const count = state.inventory[item.id];
                const equipped = state.equipment === item.id;
                const effects = [
                  ...(item.heal
                    ? [
                        {
                          text: t('character.inventory.heals', { amount: number(item.heal) }),
                          positive: true,
                        },
                      ]
                    : []),
                  ...Object.entries(item.equip ?? {}).map(([id, mod]) => ({
                    text: t('character.inventory.statChange', {
                      amount: signed(mod),
                      stat: statName(id),
                    }),
                    positive: mod > 0,
                  })),
                  ...(item.element && item.element !== 'physical'
                    ? [
                        {
                          text: t('character.inventory.elementAttacks', {
                            element: elementName(t, item.element),
                          }),
                          positive: true,
                        },
                      ]
                    : []),
                ];
                return (
                  <li key={item.id} className={`item-card${equipped ? ' equipped' : ''}`}>
                    <span className="item-icon" aria-hidden="true">
                      {group.icon}
                    </span>
                    <div className="item-body">
                      <div className="item-title">
                        <span className="item-name" {...CONTENT_ATTRIBUTES}>
                          {item.name}
                        </span>
                        {count > 1 && (
                          <span className="item-count">
                            {t('character.inventory.count', { amount: number(count) })}
                          </span>
                        )}
                        {equipped && groups.length === 1 && (
                          <span className="item-badge">
                            {t('character.inventory.equippedBadge')}
                          </span>
                        )}
                      </div>
                      {item.description && (
                        <p className="item-description" {...CONTENT_ATTRIBUTES}>
                          {item.description}
                        </p>
                      )}
                      {(effects.length > 0 || item.equip || item.heal) && (
                        <div className="item-footer">
                          {effects.length > 0 && (
                            <ul
                              className="item-effects"
                              aria-label={t('character.inventory.effectsLabel', {
                                item: item.name,
                              })}
                            >
                              {effects.map((effect) => (
                                <li
                                  key={effect.text}
                                  className={effect.positive ? 'positive' : 'negative'}
                                >
                                  {effect.text}
                                </li>
                              ))}
                            </ul>
                          )}
                          {item.equip && (
                            <button
                              className="ghost item-action"
                              disabled={!!state.combat}
                              aria-label={
                                equipped
                                  ? t('character.inventory.removeItem', { item: item.name })
                                  : t('character.inventory.equipItem', { item: item.name })
                              }
                              onClick={() => onEquipmentChange(equipped ? undefined : item.id)}
                            >
                              {equipped
                                ? t('character.inventory.remove')
                                : t('character.inventory.equip')}
                            </button>
                          )}
                          {item.heal && (
                            <button
                              className="ghost item-action"
                              disabled={!!state.combat || fullHealth}
                              title={fullHealth ? t('character.inventory.fullHealth') : undefined}
                              aria-label={t('character.inventory.useItem', { item: item.name })}
                              onClick={() => onUseItem(item.id)}
                            >
                              {t('character.inventory.use')}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}
