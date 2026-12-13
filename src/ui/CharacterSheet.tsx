import type { BookDef, GameState } from '../engine';

interface Props {
  book: BookDef;
  state: GameState;
  showFlags: boolean;
  onToggleFlags: (show: boolean) => void;
}

export function CharacterSheet({ book, state, showFlags, onToggleFlags }: Props) {
  const stats = book.stats.filter((s) => !s.hidden);
  const items = book.items.filter((i) => (state.inventory[i.id] ?? 0) > 0);
  return (
    <aside className="sheet" aria-label="Character sheet">
      <h2>{state.player.name}</h2>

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
                {state.inventory[i.id] > 1 && <span className="muted">×{state.inventory[i.id]}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <label className="toggle">
        <input type="checkbox" checked={showFlags} onChange={(e) => onToggleFlags(e.target.checked)} /> Show story flags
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
