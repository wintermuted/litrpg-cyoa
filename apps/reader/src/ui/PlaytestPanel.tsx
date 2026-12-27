import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { CoveragePanel } from './CoveragePanel';
import { TestFightLink } from './TestFightLink';
import {
  editPlaytestState,
  jumpToPassage,
  type BookDef,
  type DiceOverride,
  type GameState,
  type PlaytestEdits,
} from '@litrpg-cyoa/engine';
import { CONTENT_ATTRIBUTES } from './content';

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
   * game. The function throws if the edits are invalid, for example when a stat id is unknown.
   * A JSON field that's empty, isn't valid JSON or isn't an object is reported beside the field
   * instead, and doesn't call this.
   */
  onMove: (move: () => GameState) => void;
}) {
  const { t } = useTranslation();
  const [passage, setPassage] = useState(state.scene.passageId);
  const [stats, setStats] = useState(JSON.stringify(state.stats, null, 2));
  const [inventory, setInventory] = useState(JSON.stringify(state.inventory, null, 2));
  const [flags, setFlags] = useState(JSON.stringify(state.flags, null, 2));
  const [problems, setProblems] = useState<Partial<Record<JsonField, JsonProblem>>>({});
  const textareas = useRef<Partial<Record<JsonField, HTMLTextAreaElement | null>>>({});
  const editJson = (field: JsonField, value: string) => {
    ({ stats: setStats, inventory: setInventory, flags: setFlags })[field](value);
    setProblems((current) => ({ ...current, [field]: undefined }));
  };
  // A field that can't be applied is marked invalid and described by the message beside it.
  const jsonFieldProps = (field: JsonField) => ({
    ref: (node: HTMLTextAreaElement | null) => {
      textareas.current[field] = node;
    },
    'aria-invalid': problems[field] ? true : undefined,
    'aria-describedby': problems[field] ? `playtest-${field}-error` : undefined,
  });
  const jsonFieldError = (field: JsonField) => {
    const problem = problems[field];
    return (
      problem && (
        <p id={`playtest-${field}-error`} className="notice playtest-error">
          {t(`battler.playtest.errors.${problem}`, { field: t(`battler.playtest.${field}`) })}
        </p>
      )
    );
  };
  const [xp, setXp] = useState(state.xp);
  const [level, setLevel] = useState(state.level);
  const [points, setPoints] = useState(state.statPoints);
  const combat = state.combat;
  const enemy = book.enemies.find((entry) => entry.id === combat?.enemy);
  const changeXp = (value: number) => {
    setXp(value);
    // An empty or partly typed field isn't an XP total yet, so it leaves the level and points.
    if (!Number.isSafeInteger(value) || value < 0) return;
    const nextLevel =
      book.leveling?.thresholds.filter((threshold) => value >= threshold).length ?? 1;
    setLevel(nextLevel);
    setPoints(Math.max(0, points + (nextLevel - level) * (book.leveling?.pointsPerLevel ?? 0)));
  };
  return (
    <details className="playtest" open>
      <summary>{t('battler.playtest.title')}</summary>
      <p className="muted">{t('battler.playtest.intro')}</p>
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
        <label htmlFor="playtest-passage">{t('battler.playtest.passage')}</label>
        <select
          id="playtest-passage"
          value={passage}
          onChange={(event) => setPassage(event.target.value)}
          {...CONTENT_ATTRIBUTES}
        >
          {Object.keys(book.passages).map((id) => (
            <option key={id}>{id}</option>
          ))}
        </select>
        <button>{t('battler.playtest.jump')}</button>
      </form>
      <label htmlFor="playtest-dice">{t('battler.playtest.dice')}</label>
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
        <option value="normal">{t('battler.playtest.diceNormal')}</option>
        <option value="min">{t('battler.playtest.diceMin')}</option>
        <option value="max">{t('battler.playtest.diceMax')}</option>
        <option value="exact">{t('battler.playtest.diceExact')}</option>
      </select>
      {typeof override === 'number' && (
        <div>
          <label htmlFor="playtest-exact">{t('battler.playtest.exact')}</label>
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
      <p className="muted">{t('battler.playtest.diceHelp')}</p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const read = {
            stats: readJsonObject(stats),
            inventory: readJsonObject(inventory),
            flags: readJsonObject(flags),
          };
          const found: Partial<Record<JsonField, JsonProblem>> = {};
          for (const field of JSON_FIELDS) {
            const value = read[field];
            if (typeof value === 'string') found[field] = value;
          }
          // Render the errors before moving focus, so the field is announced with its message.
          flushSync(() => setProblems(found));
          const first = JSON_FIELDS.find((field) => found[field]);
          if (first) {
            textareas.current[first]?.focus();
            return;
          }
          // Every field is now a JSON object, and editPlaytestState checks each value in it.
          onMove(() =>
            editPlaytestState(book, state, {
              stats: read.stats as PlaytestEdits['stats'],
              inventory: read.inventory as PlaytestEdits['inventory'],
              flags: read.flags as PlaytestEdits['flags'],
              xp,
              level,
              statPoints: points,
            }),
          );
        }}
      >
        <label htmlFor="playtest-stats">{t('battler.playtest.stats')}</label>
        <textarea
          id="playtest-stats"
          {...CONTENT_ATTRIBUTES}
          rows={5}
          value={stats}
          onChange={(event) => editJson('stats', event.target.value)}
          {...jsonFieldProps('stats')}
        />
        {jsonFieldError('stats')}
        <label htmlFor="playtest-inventory">{t('battler.playtest.inventory')}</label>
        <textarea
          id="playtest-inventory"
          {...CONTENT_ATTRIBUTES}
          rows={4}
          value={inventory}
          onChange={(event) => editJson('inventory', event.target.value)}
          {...jsonFieldProps('inventory')}
        />
        {jsonFieldError('inventory')}
        <label htmlFor="playtest-flags">{t('battler.playtest.flags')}</label>
        <textarea
          id="playtest-flags"
          {...CONTENT_ATTRIBUTES}
          rows={4}
          value={flags}
          onChange={(event) => editJson('flags', event.target.value)}
          {...jsonFieldProps('flags')}
        />
        {jsonFieldError('flags')}
        <div className="playtest-progression">
          <div>
            <label htmlFor="playtest-xp">{t('battler.playtest.xp')}</label>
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
            <label htmlFor="playtest-level">{t('battler.playtest.level')}</label>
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
            <label htmlFor="playtest-points">{t('battler.playtest.points')}</label>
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
        <p className="muted">{t('battler.playtest.editHelp')}</p>
        <button>{t('battler.playtest.apply')}</button>
      </form>
    </details>
  );
}

/** The playtest fields that hold JSON, in the order they appear. */
const JSON_FIELDS = ['stats', 'inventory', 'flags'] as const;

/** A playtest field that holds JSON. */
type JsonField = (typeof JSON_FIELDS)[number];

/** Why a JSON field can't be applied: it's empty, isn't valid JSON, or isn't a JSON object. */
type JsonProblem = 'empty' | 'invalid' | 'notObject';

/**
 * Reads a playtest JSON field, which must hold a JSON object.
 *
 * @returns The object, or the problem that stops the field from being read as one.
 */
function readJsonObject(text: string): Record<string, unknown> | JsonProblem {
  if (!text.trim()) return 'empty';
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return 'invalid';
  }
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : 'notObject';
}
