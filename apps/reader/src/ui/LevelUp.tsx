import { useState } from 'react';
import type { BookDef, GameState } from '@litrpg-cyoa/engine';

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
  const [allocations, setAllocations] = useState<Record<string, number>>({});
  const remaining = state.statPoints - Object.values(allocations).reduce((a, b) => a + b, 0);
  return (
    <section className="combat" aria-label="Level up">
      <h2>Level {state.level}!</h2>
      <p role="status" aria-live="polite" aria-atomic="true">
        You have {remaining} stat {remaining === 1 ? 'point' : 'points'} to spend. Each point adds 1
        to a stat.
      </p>
      {book.stats
        .filter((stat) => !stat.hidden)
        .map((stat) => {
          const allocated = allocations[stat.id] ?? 0;
          const value = state.stats[stat.id] + allocated;
          return (
            <div className="stat-row" key={stat.id}>
              <span>
                {stat.name}: {value}
                {stat.max !== undefined ? ` / ${stat.max}` : ''}
              </span>
              <div className="toolbar-actions">
                <button
                  aria-label={`Remove point from ${stat.name}`}
                  disabled={allocated === 0}
                  onClick={() => setAllocations({ ...allocations, [stat.id]: allocated - 1 })}
                >
                  -
                </button>
                <button
                  aria-label={`Add point to ${stat.name}`}
                  disabled={remaining === 0 || (stat.max !== undefined && value + 1 > stat.max)}
                  onClick={() => setAllocations({ ...allocations, [stat.id]: allocated + 1 })}
                >
                  +
                </button>
              </div>
            </div>
          );
        })}
      <p className="muted">Unspent points are kept, including when every stat is at its maximum.</p>
      <div className="toolbar-actions">
        <button onClick={() => onConfirm(allocations)}>Confirm and continue</button>
        <button className="ghost" onClick={onClose}>
          Spend later
        </button>
      </div>
    </section>
  );
}
