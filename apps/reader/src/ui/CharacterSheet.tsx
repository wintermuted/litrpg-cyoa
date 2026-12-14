import { effectiveStat, knownNpcs, type BookDef, type GameState } from '@litrpg-cyoa/engine';
import { Inventory } from './Inventory';

interface Props {
  book: BookDef;
  state: GameState;
  showFlags: boolean;
  onToggleFlags: (show: boolean) => void;
  onSpendPoints: () => void;
  onEquipmentChange: (itemId?: string) => void;
  onUseItem: (itemId: string) => void;
}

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
  return (
    <aside className="sheet" aria-label="Character sheet">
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
          <h2>{state.player.name}</h2>
          {origin && <p className="origin-name muted">{origin.name}</p>}
        </div>
      </header>
      {book.leveling && (
        <section aria-label="Experience">
          <h3>Level {state.level}</h3>
          <p>
            {state.xp} XP
            {nextThreshold !== undefined ? ` / ${nextThreshold} XP` : ' (maximum level)'}
          </p>
          {nextThreshold !== undefined && (
            <progress
              aria-label="Experience to next level"
              value={state.xp - threshold}
              max={nextThreshold - threshold}
            />
          )}
          {state.statPoints > 0 && (
            <button onClick={onSpendPoints}>Spend stat points ({state.statPoints})</button>
          )}
        </section>
      )}

      <section>
        <h3>Stats</h3>
        {stats.length === 0 && <p className="muted">None</p>}
        {stats.map((s) => {
          const value = state.stats[s.id] ?? 0;
          const effective = effectiveStat(book, state, s.id);
          const ranged = s.max !== undefined;
          const min = s.min ?? 0;
          const pct = ranged ? ((value - min) / Math.max(1, s.max! - min)) * 100 : 0;
          return (
            <div className="stat" key={s.id}>
              <div className="stat-row">
                <span>{s.name}</span>
                <span className="stat-value">
                  {effective}
                  {effective !== value ? (
                    <span className="muted"> ({value} base)</span>
                  ) : (
                    ranged && <span className="muted"> / {s.max}</span>
                  )}
                </span>
              </div>
              {ranged && (
                <div className="bar" aria-hidden="true">
                  <div
                    style={{
                      transform: `scaleX(${Math.max(0, Math.min(100, pct)) / 100})`,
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
        <section aria-label="NPC standing">
          <h3>People</h3>
          <ul className="flags">
            {npcs.map((npc) => (
              <li key={npc.id}>
                <span>{npc.name}</span>
                <span>
                  {npc.label} ({npc.standing})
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
        Show story flags
      </label>
      {showFlags && (
        <section>
          <h3>Flags</h3>
          <ul className="flags">
            {Object.entries(state.flags).map(([k, v]) => (
              <li key={k}>
                <code>{k}</code>
                <span>{String(v)}</span>
              </li>
            ))}
          </ul>
          <p className="muted">
            Turn {state.turn} · passage <code>{state.scene.passageId}</code>
          </p>
        </section>
      )}
    </aside>
  );
}
