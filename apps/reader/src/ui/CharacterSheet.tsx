import type { BookDef, GameState } from '@litrpg-cyoa/engine';

interface Props {
  book: BookDef;
  state: GameState;
  showFlags: boolean;
  onToggleFlags: (show: boolean) => void;
  onSpendPoints: () => void;
}

export function CharacterSheet({ book, state, showFlags, onToggleFlags, onSpendPoints }: Props) {
  const stats = book.stats.filter((s) => !s.hidden);
  const items = book.items.filter((i) => (state.inventory[i.id] ?? 0) > 0);
  const threshold = book.leveling?.thresholds[state.level - 1] ?? 0;
  const nextThreshold = book.leveling?.thresholds[state.level];
  return (
    <aside className="sheet" aria-label="Character sheet">
      <h2>{state.player.name}</h2>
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
          const ranged = s.max !== undefined;
          const min = s.min ?? 0;
          const pct = ranged ? ((value - min) / Math.max(1, s.max! - min)) * 100 : 0;
          return (
            <div className="stat" key={s.id}>
              <div className="stat-row">
                <span>{s.name}</span>
                <span className="stat-value">
                  {value}
                  {ranged && <span className="muted"> / {s.max}</span>}
                </span>
              </div>
              {ranged && (
                <div className="bar" aria-hidden="true">
                  <div style={{ transform: `scaleX(${Math.max(0, Math.min(100, pct)) / 100})` }} />
                </div>
              )}
            </div>
          );
        })}
      </section>

      <section>
        <h3>Inventory</h3>
        {items.length === 0 ? (
          <p className="muted">Empty-handed</p>
        ) : (
          <ul className="inventory">
            {items.map((i) => (
              <li key={i.id} title={i.description}>
                <span>{i.name}</span>
                {state.inventory[i.id] > 1 && (
                  <span className="muted">×{state.inventory[i.id]}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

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
