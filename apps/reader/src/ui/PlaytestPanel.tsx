import { useState } from 'react';
import { CoveragePanel } from './CoveragePanel';
import { TestFightLink } from './TestFightLink';
import {
  editPlaytestState,
  jumpToPassage,
  type BookDef,
  type DiceOverride,
  type GameState,
} from '@litrpg-cyoa/engine';

/**
 * Lets an author playtest a book: jump to any passage, force dice rolls, edit stats, inventory,
 * flags and progression, start a test fight with the current enemy, and run the coverage checker.
 * Its fields start from the game state when it mounts, so key it by the state to keep them current.
 */
export function PlaytestPanel({
  book,
  state,
  override,
  onOverride,
  onMove,
}: {
  /** The book being playtested. */
  book: BookDef;
  /** The current game. */
  state: GameState;
  /**
   * The value every check and combat die is forced to, or `undefined` for normal seeded rolls.
   */
  override: DiceOverride | undefined;
  /** Called when the user changes the dice override, with `undefined` for normal rolls. */
  onOverride: (value: DiceOverride | undefined) => void;
  /**
   * Called when the user jumps or applies state edits, with a function that returns the new
   * game. The function throws if the edits are invalid, for example when a field isn't valid
   * JSON.
   */
  onMove: (move: () => GameState) => void;
}) {
  const [passage, setPassage] = useState(state.scene.passageId);
  const [stats, setStats] = useState(JSON.stringify(state.stats, null, 2));
  const [inventory, setInventory] = useState(JSON.stringify(state.inventory, null, 2));
  const [flags, setFlags] = useState(JSON.stringify(state.flags, null, 2));
  const [xp, setXp] = useState(state.xp);
  const [level, setLevel] = useState(state.level);
  const [points, setPoints] = useState(state.statPoints);
  const combat = state.combat;
  const enemy = book.enemies.find((entry) => entry.id === combat?.enemy);
  const changeXp = (value: number) => {
    const nextLevel =
      book.leveling?.thresholds.filter((threshold) => value >= threshold).length ?? 1;
    setXp(value);
    setLevel(nextLevel);
    setPoints(Math.max(0, points + (nextLevel - level) * (book.leveling?.pointsPerLevel ?? 0)));
  };
  return (
    <details className="playtest" open>
      <summary>Author playtest mode</summary>
      <p className="muted">
        Edits and jumps can be undone for this visit; your normal autosave is untouched. Manual save
        slots are shared with normal play.
      </p>
      {enemy && (
        <p>
          <TestFightLink
            book={book}
            enemy={enemy}
            enemyGroup={combat?.enemyGroup}
            origin={state.player.origin}
          />
        </p>
      )}
      <CoveragePanel book={book} />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onMove(() => jumpToPassage(book, state, passage));
        }}
      >
        <label htmlFor="playtest-passage">Passage</label>
        <select
          id="playtest-passage"
          value={passage}
          onChange={(event) => setPassage(event.target.value)}
        >
          {Object.keys(book.passages).map((id) => (
            <option key={id}>{id}</option>
          ))}
        </select>
        <button>Jump to passage</button>
      </form>
      <label htmlFor="playtest-dice">Force every check/combat die</label>
      <select
        id="playtest-dice"
        value={
          override === undefined ? 'normal' : typeof override === 'number' ? 'exact' : override
        }
        onChange={(event) => {
          const value = event.target.value;
          onOverride(
            value === 'normal'
              ? undefined
              : value === 'exact'
                ? 1
                : value === 'min'
                  ? 'min'
                  : 'max',
          );
        }}
      >
        <option value="normal">Normal seeded rolls</option>
        <option value="min">Minimum (1)</option>
        <option value="max">Maximum (die sides)</option>
        <option value="exact">Exact value</option>
      </select>
      {typeof override === 'number' && (
        <div>
          <label htmlFor="playtest-exact">Exact die value</label>
          <input
            id="playtest-exact"
            type="number"
            min="1"
            step="1"
            value={Number.isNaN(override) ? '' : override}
            onChange={(event) => onOverride(event.target.valueAsNumber)}
          />
        </div>
      )}
      <p className="muted">
        Applies to each die, including enemy attacks, until set back to normal. Out-of-range values
        reject the move. Not saved; passage-effect dice stay seeded.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onMove(() =>
            editPlaytestState(book, state, {
              stats: JSON.parse(stats),
              inventory: JSON.parse(inventory),
              flags: JSON.parse(flags),
              xp,
              level,
              statPoints: points,
            }),
          );
        }}
      >
        <label htmlFor="playtest-stats">Stats (JSON)</label>
        <textarea
          id="playtest-stats"
          rows={5}
          value={stats}
          onChange={(event) => setStats(event.target.value)}
        />
        <label htmlFor="playtest-inventory">Inventory (JSON)</label>
        <textarea
          id="playtest-inventory"
          rows={4}
          value={inventory}
          onChange={(event) => setInventory(event.target.value)}
        />
        <label htmlFor="playtest-flags">Flags (JSON)</label>
        <textarea
          id="playtest-flags"
          rows={4}
          value={flags}
          onChange={(event) => setFlags(event.target.value)}
        />
        <div className="playtest-progression">
          <div>
            <label htmlFor="playtest-xp">XP</label>
            <input
              id="playtest-xp"
              type="number"
              min="0"
              step="1"
              disabled={!book.leveling}
              value={Number.isNaN(xp) ? '' : xp}
              onChange={(event) => changeXp(event.target.valueAsNumber)}
            />
          </div>
          <div>
            <label htmlFor="playtest-level">Level</label>
            <input
              id="playtest-level"
              type="number"
              min="1"
              max={book.leveling?.thresholds.length ?? 1}
              step="1"
              disabled={!book.leveling}
              value={level}
              onChange={(event) => {
                const threshold = book.leveling?.thresholds[event.target.valueAsNumber - 1];
                if (threshold !== undefined) changeXp(threshold);
              }}
            />
          </div>
          <div>
            <label htmlFor="playtest-points">Unspent points</label>
            <input
              id="playtest-points"
              type="number"
              min="0"
              step="1"
              disabled={!book.leveling}
              value={Number.isNaN(points) ? '' : points}
              onChange={(event) => setPoints(event.target.valueAsNumber)}
            />
          </div>
        </div>
        <p className="muted">
          XP and level stay aligned. Stats are clamped; flags accept text, numbers or booleans.
          Choices refresh without replaying text or effects.
        </p>
        <button>Apply state edits</button>
      </form>
    </details>
  );
}
