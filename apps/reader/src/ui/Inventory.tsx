import { elementNames, type BookDef, type GameState, type ItemDef } from '@litrpg-cyoa/engine';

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

const GROUPS: { kind: Kind; label: string; icon: string }[] = [
  { kind: 'equipped', label: 'Equipped', icon: '🛡️' },
  { kind: 'gear', label: 'Gear', icon: '⚔️' },
  { kind: 'consumable', label: 'Consumables', icon: '🧪' },
  { kind: 'other', label: 'Items', icon: '📜' },
];

/**
 * Shows the player's currencies and owned items, grouped by kind, and lets the user equip,
 * remove and use them outside combat.
 */
export function Inventory({ book, state, onEquipmentChange, onUseItem }: Props) {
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
    <section className="inventory-panel" aria-label="Inventory">
      <h3>Inventory</h3>
      {currencies.length > 0 && (
        <ul className="purse" aria-label="Currency">
          {currencies.map((item) => (
            <li key={item.id} title={item.description}>
              <span aria-hidden="true">🪙</span>
              <strong>{state.inventory[item.id] ?? 0}</strong> {item.name}
            </li>
          ))}
        </ul>
      )}
      {state.combat && actionable && (
        <p className="inventory-note muted">
          In combat: use healing items from the combat panel and change gear after the fight.
        </p>
      )}
      {owned.length === 0 ? (
        <p className="inventory-empty muted">
          <span aria-hidden="true">🎒</span> Your pack is empty.
        </p>
      ) : (
        groups.map((group) => (
          <div className="inventory-group" key={group.kind}>
            {groups.length > 1 && <h4>{group.label}</h4>}
            <ul className="inventory">
              {group.items.map((item) => {
                const count = state.inventory[item.id];
                const equipped = state.equipment === item.id;
                const effects = [
                  ...(item.heal ? [{ text: `Heals ${item.heal}`, positive: true }] : []),
                  ...Object.entries(item.equip ?? {}).map(([id, mod]) => ({
                    text: `${mod > 0 ? '+' : ''}${mod} ${statName(id)}`,
                    positive: mod > 0,
                  })),
                  ...(item.element && item.element !== 'physical'
                    ? [{ text: `${elementNames[item.element]} attacks`, positive: true }]
                    : []),
                ];
                return (
                  <li key={item.id} className={`item-card${equipped ? ' equipped' : ''}`}>
                    <span className="item-icon" aria-hidden="true">
                      {group.icon}
                    </span>
                    <div className="item-body">
                      <div className="item-title">
                        <span className="item-name">{item.name}</span>
                        {count > 1 && <span className="item-count">×{count}</span>}
                        {equipped && groups.length === 1 && (
                          <span className="item-badge">Equipped</span>
                        )}
                      </div>
                      {item.description && <p className="item-description">{item.description}</p>}
                      {(effects.length > 0 || item.equip || item.heal) && (
                        <div className="item-footer">
                          {effects.length > 0 && (
                            <ul className="item-effects" aria-label={`${item.name} effects`}>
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
                              aria-label={`${equipped ? 'Remove' : 'Equip'} ${item.name}`}
                              onClick={() => onEquipmentChange(equipped ? undefined : item.id)}
                            >
                              {equipped ? 'Remove' : 'Equip'}
                            </button>
                          )}
                          {item.heal && (
                            <button
                              className="ghost item-action"
                              disabled={!!state.combat || fullHealth}
                              title={fullHealth ? 'Already at full health' : undefined}
                              aria-label={`Use ${item.name}`}
                              onClick={() => onUseItem(item.id)}
                            >
                              Use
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
