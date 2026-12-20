import { useEffect, useMemo, useRef, useState } from 'react';
import {
  combatAction,
  DAMAGE_ELEMENTS,
  effectiveStat,
  elementNames,
  formatEnemyDamage,
  isDamageElement,
  isEnemyLevel,
  learnedSkills,
  describeAffinities,
  MAX_ENEMY_LEVEL,
  newGame,
  randomSeed,
  scaleEnemy,
  scaleStoryEnemy,
  type BookDef,
  type CombatAction,
  type CombatReport,
  type EnemyDef,
  type GameState,
  type StockEnemy,
} from '@litrpg-cyoa/engine';
import type { AudioPlayer } from '../audio/player';
import { deriveCues, musicFor } from '../audio/cues';
import { decodeGroupFight, stockFightHref, storyFightHref, storyLevelOverride } from './fightLinks';
import {
  CombatBackdrop,
  CombatEncounter,
  CombatLog,
  CombatFeedback,
  PlayerAvatar,
  useCombatFinale,
} from './Combat';
import {
  estimatePracticeOdds,
  practiceBook,
  PRACTICE_ODDS_ROUND_LIMIT,
  PRACTICE_ODDS_RUNS,
  STOCK_CHARACTER,
} from './practiceBattle';
import {
  clampPracticeField,
  decodePracticeCharacter,
  DEFAULT_PRACTICE_CHARACTER,
  encodePracticeCharacter,
  equipPracticeWeapon,
  PRACTICE_CHARACTER_FIELDS,
  PRACTICE_SKILLS,
  practiceCharacterBook,
  type PracticeCharacter,
} from './practiceCharacter';
import {
  applyGauntletReward,
  finishedFightRounds,
  gauntletBook,
  gauntletOpponents,
  GAUNTLET_FIGHTS,
  GAUNTLET_REWARDS,
  startGauntletFight,
  summarizeGauntletFight,
  type GauntletCarry,
  type GauntletTotals,
} from './gauntlet';
import {
  emptyBattlerRecords,
  loadBattlerRecords,
  practiceOpponentTotals,
  practiceRecordKey,
  recordGauntlet,
  recordPractice,
  saveBattlerRecords,
  type BattlerRecords,
  type PracticeOutcome,
  type PracticeRecord,
} from './battlerRecords';
import { describeEnemyAbility } from './combatEffects';
import { summarizeFight } from './fightStats';
import { decodeEditedFight } from './editedEnemy';

const NO_STOCK_ENEMIES: readonly StockEnemy[] = [];
const RECORDS_WARNING = 'Battler records could not be saved to this browser.';
/** The saved Gauntlet totals and best run. */
type GauntletRecords = BattlerRecords['gauntlet'];

/** An enemy in the Battler's bestiary, with the book whose character fights it. */
type Opponent = {
  /** The enemy's book, or {@link STOCK_CHARACTER} for stock enemies. */
  book: BookDef;
  /** The enemy as authored, or a stock enemy at level 1. */
  enemy: EnemyDef;
  /** The stock template, for a stock enemy. Left out for story enemies. */
  stock?: StockEnemy;
  /** The stock template a story enemy is based on. Left out when it doesn't have one. */
  template?: StockEnemy;
};

/**
 * Returns the opponent's enemy at a level. Story enemies without a stock template ignore the
 * level and keep their authored stats.
 */
function practiceEnemy({ enemy, stock, template }: Opponent, level: number) {
  if (stock && level !== 1) return scaleEnemy(stock, level);
  return template ? scaleStoryEnemy(enemy, template, level) : enemy;
}

/** Returns the key the practice record for an opponent at a level and origin is stored under. */
function opponentRecordKey({ book, enemy, stock }: Opponent, level: number, origin?: string) {
  return practiceRecordKey(
    book.slug,
    enemy.id,
    stock ? level : undefined,
    origin,
    storyLevelOverride(enemy, level),
  );
}

/** Returns a one-line summary of a practice record, or "Not yet fought" when there is none. */
function practiceSummary(record?: PracticeRecord) {
  if (!record) return 'Not yet fought';
  return `${record.fights} ${record.fights === 1 ? 'fight' : 'fights'} · ${record.wins} ${record.wins === 1 ? 'win' : 'wins'} · ${record.losses} ${record.losses === 1 ? 'loss' : 'losses'} · ${record.escapes} ${record.escapes === 1 ? 'escape' : 'escapes'}`;
}

/** Returns a one-line summary of the best Gauntlet run, or a placeholder when there is none. */
function bestRunSummary(best: GauntletRecords['best']) {
  return best
    ? `Best run: ${best.wins}/${GAUNTLET_FIGHTS} wins · ${best.rounds} ${best.rounds === 1 ? 'round' : 'rounds'} · Seed ${best.seed}`
    : 'No Gauntlet record yet.';
}

/**
 * Shows the Battler: the bestiary home screen, or, when there are fight parameters, a practice
 * fight, group fight, edited-enemy fight or Gauntlet run. Saves practice and Gauntlet records to
 * local storage.
 */
export function BattlerPage({
  books,
  stockEnemies = NO_STOCK_ENEMIES,
  audio,
  battleParams,
  battleRevision = 0,
  showBalanceLab = false,
}: {
  /** The books whose enemies appear in the bestiary. */
  books: BookDef[];
  /** The stock bestiary, also used for the Gauntlet. Defaults to none. */
  stockEnemies?: readonly StockEnemy[];
  /** The player for fight music and sound effects. Leave it out for silent fights. */
  audio?: AudioPlayer;
  /** The query parameters of a fight link. Leave it out to show the home screen. */
  battleParams?: URLSearchParams;
  /** A number that restarts the current fight when it changes. Defaults to `0`. */
  battleRevision?: number;
  /** Whether to link to the Balance lab and live enemy editor. Defaults to `false`. */
  showBalanceLab?: boolean;
}) {
  const entries = useMemo<Opponent[]>(() => {
    const templates = new Map(stockEnemies.map((stock) => [stock.id, stock]));
    return [
      ...books.flatMap((book) =>
        book.enemies.map((enemy) => ({
          book,
          enemy,
          template: enemy.stockId ? templates.get(enemy.stockId) : undefined,
        })),
      ),
      ...stockEnemies.map((stock) => ({
        book: STOCK_CHARACTER,
        enemy: scaleEnemy(stock, 1),
        stock,
      })),
    ];
  }, [books, stockEnemies]);
  const stockId = battleParams?.get('stock');
  const battleIndex = entries.findIndex(({ book, enemy, stock }) =>
    stockId
      ? stock?.id === stockId
      : !stock &&
        book.slug === battleParams?.get('book') &&
        enemy.id === battleParams?.get('enemy'),
  );
  const battleEntry = entries[battleIndex];
  const battleOrigin = battleParams?.get('origin') || undefined;
  const validOrigin =
    !battleOrigin || battleEntry?.book.origins?.some((option) => option.id === battleOrigin);
  const rawLevels = battleParams?.getAll('level') ?? [];
  const [rawLevel] = rawLevels;
  const defaultBattleLevel = battleEntry?.enemy.level ?? 1;
  const battleLevel =
    rawLevel === undefined ? defaultBattleLevel : /^\d+$/.test(rawLevel) ? Number(rawLevel) : NaN;
  const validLevel =
    rawLevels.length === 0 ||
    (rawLevels.length === 1 &&
      !!(battleEntry?.stock || battleEntry?.template) &&
      isEnemyLevel(battleLevel));
  const battleCharacter = useMemo(
    () => (stockId && battleParams ? decodePracticeCharacter(battleParams) : undefined),
    [stockId, battleParams],
  );
  const battleSource = useMemo(
    () => (battleCharacter ? practiceCharacterBook(battleCharacter) : battleEntry?.book),
    [battleCharacter, battleEntry],
  );
  const [character, setCharacter] = useState(battleCharacter ?? DEFAULT_PRACTICE_CHARACTER);
  const customCharacter = encodePracticeCharacter(character) ? character : undefined;
  const [selection, setSelection] = useState(() => ({
    index: Math.max(0, battleIndex),
    origin: validOrigin ? (battleOrigin ?? '') : '',
    level: battleEntry && validLevel ? battleLevel : undefined,
  }));
  const [sourceFilter, setSourceFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sort, setSort] = useState('default');
  const [records, setRecords] = useState(loadBattlerRecords);
  const [recordsError, setRecordsError] = useState(false);
  const opponents = useMemo(
    () =>
      entries.map((entry, index) => ({
        ...entry,
        index,
        ...practiceOpponentTotals(records.practice, entry.book.slug, entry.enemy.id, !!entry.stock),
      })),
    [entries, records.practice],
  );
  const visibleOpponents = opponents.filter(({ book, stock, fights, losses }) => {
    const source = stock ? 'stock' : `book:${book.slug}`;
    const matchesSource =
      sourceFilter === 'all' || sourceFilter === source || (sourceFilter === 'books' && !stock);
    if (!matchesSource) return false;
    if (statusFilter === 'fought') return fights > 0;
    if (statusFilter === 'unfought') return fights === 0;
    if (statusFilter === 'undefeated') return fights > 0 && losses === 0;
    return true;
  });
  const selected =
    visibleOpponents.find(({ index }) => index === selection.index)?.index ??
    visibleOpponents[0]?.index;
  if (sort === 'name') visibleOpponents.sort((a, b) => a.enemy.name.localeCompare(b.enemy.name));
  if (sort === 'difficulty') visibleOpponents.sort((a, b) => b.enemy.hp - a.enemy.hp);
  if (sort === 'fights') visibleOpponents.sort((a, b) => b.fights - a.fights);

  const entry = selected === undefined ? undefined : entries[selected];
  const origin = selected === selection.index ? selection.origin : '';
  const level =
    (selected === selection.index ? selection.level : undefined) ?? entry?.enemy.level ?? 1;
  const setupEnemy = useMemo(
    () => (entry ? practiceEnemy(entry, level) : undefined),
    [entry, level],
  );
  const inBattle = battleParams !== undefined;
  const rawGauntletSeed = battleParams?.get('gauntlet');
  const gauntletSeed =
    rawGauntletSeed && /^\d+$/.test(rawGauntletSeed) ? Number(rawGauntletSeed) : NaN;
  const rawPracticeSeed = battleParams?.get('seed');
  const practiceSeed =
    rawPracticeSeed == null
      ? undefined
      : /^\d+$/.test(rawPracticeSeed)
        ? Number(rawPracticeSeed)
        : NaN;
  const validPracticeSeed =
    practiceSeed === undefined ||
    (practiceSeed === practiceSeed >>> 0 && battleParams?.getAll('seed').length === 1);
  const inGauntlet = rawGauntletSeed != null;
  const inGroup = battleParams?.has('group') ?? false;
  const editedFight = useMemo(
    () => battleParams && decodeEditedFight(battleParams, books),
    [battleParams, books],
  );
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.title = `${inGauntlet ? 'Gauntlet' : inBattle ? 'Practice battle' : 'Battler'} · Lit RPG Adventures`;
    heading.current?.focus({ preventScroll: true });
  }, [inBattle, inGauntlet]);

  function updateRecords(next: BattlerRecords) {
    setRecords(next);
    setRecordsError(!saveBattlerRecords(next));
  }

  if (inGroup && battleParams && editedFight === undefined && validPracticeSeed) {
    const groupFight = decodeGroupFight(battleParams, books);
    if (groupFight) {
      return (
        <BattleScreen
          key={`${battleRevision}:${battleParams}`}
          {...groupFight}
          audio={audio}
          recordsError={false}
          practice={{ seed: practiceSeed, query: battleParams.toString() }}
        />
      );
    }
  }

  if (!inGroup && editedFight && validPracticeSeed && battleParams) {
    return (
      <BattleScreen
        key={`${battleRevision}:${battleParams}`}
        source={editedFight.source}
        enemy={editedFight.enemy}
        origin={editedFight.origin}
        prepare={editedFight.character ? equipPracticeWeapon : undefined}
        audio={audio}
        recordsError={false}
        practice={{ seed: practiceSeed, query: battleParams.toString() }}
      />
    );
  }

  if (
    editedFight === undefined &&
    !inGroup &&
    inGauntlet &&
    stockEnemies.length &&
    gauntletSeed === gauntletSeed >>> 0
  ) {
    return (
      <GauntletRun
        key={gauntletSeed}
        seed={gauntletSeed}
        stockEnemies={stockEnemies}
        audio={audio}
        best={records.gauntlet.best}
        recordsError={recordsError}
        onFinish={(totals) => {
          const result = recordGauntlet(records, {
            seed: gauntletSeed,
            wins: totals.wins,
            rounds: totals.rounds,
          });
          updateRecords(result.records);
          return result.newBest;
        }}
      />
    );
  }

  if (inBattle) {
    const query = new URLSearchParams(battleParams);
    if (battleEntry?.template && battleLevel === defaultBattleLevel) query.delete('level');
    return editedFight === undefined &&
      !inGroup &&
      !inGauntlet &&
      battleEntry &&
      battleSource &&
      battleCharacter !== null &&
      validOrigin &&
      validLevel &&
      validPracticeSeed ? (
      <BattleScreen
        key={`${battleRevision}:${battleParams}`}
        source={battleSource}
        prepare={battleCharacter ? equipPracticeWeapon : undefined}
        enemy={practiceEnemy(battleEntry, battleLevel)}
        origin={battleOrigin}
        audio={audio}
        recordsError={recordsError}
        practice={{ seed: practiceSeed, query: query.toString() }}
        onPracticeFinish={(outcome, rounds, health) => {
          if (battleCharacter) return;
          const key = opponentRecordKey(battleEntry, battleLevel, battleOrigin);
          updateRecords(recordPractice(records, key, outcome, rounds, health, Date.now()));
        }}
      />
    ) : (
      <main className="empty">
        <h1 ref={heading} tabIndex={-1}>
          Battle not available
        </h1>
        <p>
          {inGroup
            ? 'This group fight link is invalid or its enemies or origin are unavailable.'
            : editedFight === undefined
              ? 'Choose an opponent, level, and character from the Battler home screen.'
              : 'This edited enemy link is invalid or its character is unavailable.'}
        </p>
        <a href="#/battler">Back to Battler</a>
      </main>
    );
  }

  return (
    <main className="battler">
      <header className="hero">
        <h1 ref={heading} tabIndex={-1}>
          Battler
        </h1>
        <p>
          Meet the bestiary. Pick a monster, choose your origin, and practice a fight. Each practice
          fight starts fresh. Your adventures and saves stay untouched.
        </p>
        {showBalanceLab && (
          <div className="toolbar-actions">
            <a href="#/battler/lab">Balance lab</a>
            <a href="#/battler/editor">Live enemy editor</a>
          </div>
        )}
      </header>
      {recordsError && (
        <p className="notice" role="status">
          {RECORDS_WARNING}
        </p>
      )}
      {stockEnemies.length > 0 && <GauntletEntry records={records.gauntlet} />}
      {stockEnemies.length > 0 && (
        <section className="gauntlet-entry battle-ready" aria-labelledby="delve-entry-title">
          <h2 id="delve-entry-title">Delve</h2>
          <p>Explore a seeded dungeon, choose your rooms, and defeat the guardian.</p>
          <div className="toolbar-actions">
            <a className="button" href="#/delve">
              Open Delve
            </a>
            <a className="button" href="#/delve/daily">
              Daily Delve
            </a>
          </div>
        </section>
      )}
      {entries.length === 0 ? (
        <section className="empty">
          <h2>The bestiary is empty</h2>
          <p>Monsters will appear here when a book includes enemies.</p>
          <a href="#/">Back to the library</a>
        </section>
      ) : (
        <div className="battler-layout">
          <section className="bestiary" aria-labelledby="bestiary-heading">
            <h2 id="bestiary-heading">Bestiary</h2>
            <p className="muted">
              Choose a story opponent or a stock enemy. Opponents from the stock bestiary have
              adjustable levels.
            </p>
            <fieldset className="bestiary-filters">
              <legend className="visually-hidden">Filter and sort the bestiary</legend>
              <label>
                Source
                <select
                  value={sourceFilter}
                  onChange={(event) => setSourceFilter(event.target.value)}
                >
                  <option value="all">All sources</option>
                  {stockEnemies.length > 0 && books.some((book) => book.enemies.length > 0) && (
                    <option value="books">All books</option>
                  )}
                  {books
                    .filter((book) => book.enemies.length > 0)
                    .map((book) => (
                      <option key={book.slug} value={`book:${book.slug}`}>
                        {book.title}
                      </option>
                    ))}
                  {stockEnemies.length > 0 && <option value="stock">Stock bestiary</option>}
                </select>
              </label>
              <label>
                Fight status
                <select
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                >
                  <option value="all">All statuses</option>
                  <option value="fought">Fought</option>
                  <option value="unfought">Unfought</option>
                  <option value="undefeated">Undefeated</option>
                </select>
              </label>
              <label>
                Sort by
                <select value={sort} onChange={(event) => setSort(event.target.value)}>
                  <option value="default">Default order</option>
                  <option value="name">Name (A–Z)</option>
                  <option value="difficulty">Starting HP (highest first)</option>
                  <option value="fights">Most fought</option>
                </select>
              </label>
            </fieldset>
            <p className="muted" role="status">
              {visibleOpponents.length} of {entries.length} opponents
              {visibleOpponents.length === 0 && ' — No opponents match these filters.'}
            </p>
            {visibleOpponents.length > 0 && (
              <fieldset>
                <legend className="visually-hidden">Choose a monster</legend>
                <ul className="bestiary-list">
                  {visibleOpponents.map((opponent) => {
                    const { book, enemy, stock, template, index, fights } = opponent;
                    const recordLevel = selected === index ? level : (enemy.level ?? 1);
                    const recordOrigin = book === entry?.book ? origin : '';
                    const record =
                      records.practice[opponentRecordKey(opponent, recordLevel, recordOrigin)];
                    const originName =
                      book.origins?.find((option) => option.id === recordOrigin)?.name ??
                      (book.origins?.length ? 'Default character' : undefined);
                    const setup = [
                      stock || template ? `Level ${recordLevel}` : undefined,
                      originName,
                    ]
                      .filter(Boolean)
                      .join(' · ');
                    return (
                      <li key={stock ? `stock:${stock.id}` : `book:${book.slug}:${enemy.id}`}>
                        <button
                          className="ghost bestiary-monster"
                          aria-pressed={selected === index}
                          onClick={() =>
                            setSelection({
                              index,
                              origin: recordOrigin,
                              level: recordLevel,
                            })
                          }
                        >
                          {fights === 0 ? (
                            <span className="bestiary-unknown-portrait" aria-hidden="true">
                              {enemy.portrait && (
                                <img
                                  className="bestiary-silhouette"
                                  src={`${import.meta.env.BASE_URL}${enemy.portrait}`}
                                  alt=""
                                  width={64}
                                  height={64}
                                />
                              )}
                            </span>
                          ) : (
                            enemy.portrait && (
                              <img
                                src={`${import.meta.env.BASE_URL}${enemy.portrait}`}
                                alt=""
                                width={64}
                                height={64}
                              />
                            )
                          )}
                          <span className="bestiary-monster-details">
                            <strong>{enemy.name}</strong>
                            <span className="muted">{book.title}</span>
                            {fights === 0 ? (
                              <span className="muted">Unknown · Not yet fought</span>
                            ) : (
                              <>
                                <span>
                                  {stock
                                    ? `Levels 1–${MAX_ENEMY_LEVEL}`
                                    : `${enemy.level ? `Level ${enemy.level} · ` : ''}${enemy.hp} HP · ${enemy.attack} attack · ${enemy.defense} defense · ${formatEnemyDamage(enemy.damage)} damage`}
                                </span>
                                {enemy.abilities?.some(({ kind }) => kind === 'inflict') && (
                                  <span>
                                    {enemy.abilities.map(describeEnemyAbility).join(', ')}
                                  </span>
                                )}
                                {describeAffinities(enemy) && (
                                  <span>{describeAffinities(enemy)}</span>
                                )}
                                <span className="muted">
                                  {record
                                    ? `${setup ? `${setup}: ` : ''}${practiceSummary(record)}`
                                    : `${fights} ${fights === 1 ? 'fight' : 'fights'} across setups`}
                                </span>
                              </>
                            )}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </fieldset>
            )}
          </section>
          {entry && setupEnemy && selected !== undefined && (
            <section aria-labelledby="setup-heading">
              <h2 id="setup-heading">Battle setup</h2>
              {!!entry.book.origins?.length && (
                <label className="battler-origin">
                  Character origin
                  <select
                    value={origin}
                    onChange={(event) =>
                      setSelection({ index: selected, origin: event.target.value, level })
                    }
                  >
                    <option value="">Default character</option>
                    {entry.book.origins.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {entry.stock || entry.template ? (
                <label className="battler-origin">
                  Opponent level
                  <select
                    value={level}
                    onChange={(event) =>
                      setSelection({ index: selected, origin, level: Number(event.target.value) })
                    }
                  >
                    {Array.from({ length: MAX_ENEMY_LEVEL }, (_, index) => index + 1).map(
                      (value) => (
                        <option key={value} value={value}>
                          {value}
                          {entry.template && value === entry.enemy.level ? ' (authored)' : ''}
                        </option>
                      ),
                    )}
                  </select>
                </label>
              ) : (
                <p className="muted">
                  This story opponent has fixed stats and no adjustable level.
                </p>
              )}
              {entry.stock && (
                <PracticeCharacterEditor character={character} onChange={setCharacter} />
              )}
              <BattleSetup
                source={entry.book}
                enemy={setupEnemy}
                authoredEnemy={entry.enemy}
                origin={origin}
                stock={!!entry.stock}
                character={entry.stock ? customCharacter : undefined}
                fought={opponents[selected].fights > 0}
                record={
                  entry.stock && customCharacter
                    ? undefined
                    : records.practice[opponentRecordKey(entry, level, origin)]
                }
              />
            </section>
          )}
        </div>
      )}
      <p>
        <button
          className="ghost"
          onClick={() => {
            if (
              window.confirm(
                'Reset all Bestiary and Gauntlet records? Story saves will not change.',
              )
            ) {
              updateRecords(emptyBattlerRecords());
            }
          }}
        >
          Reset Battler records
        </button>
      </p>
    </main>
  );
}

/**
 * Lets the user customize the stats, items, skills and weapon element of the practice character
 * used against stock enemies.
 */
export function PracticeCharacterEditor({
  character,
  onChange,
}: {
  /** The character being edited. */
  character: PracticeCharacter;
  /** Called with the updated character whenever the user changes a setting or resets it. */
  onChange: (character: PracticeCharacter) => void;
}) {
  return (
    <details className="practice-editor">
      <summary>Customize practice character</summary>
      <fieldset>
        <legend>Starting stats</legend>
        {PRACTICE_CHARACTER_FIELDS.slice(0, 3).map(renderField)}
      </fieldset>
      <fieldset>
        <legend>Starting item quantities</legend>
        {PRACTICE_CHARACTER_FIELDS.slice(3).map(renderField)}
      </fieldset>
      <fieldset>
        <legend>Starting skills</legend>
        {PRACTICE_SKILLS.map(({ id, name, description }) => (
          <label key={id}>
            <input
              type="checkbox"
              checked={character.skills.includes(id)}
              aria-describedby={`practice-skill-${id}`}
              onChange={(event) =>
                onChange({
                  ...character,
                  skills: event.currentTarget.checked
                    ? [...character.skills, id]
                    : character.skills.filter((skill) => skill !== id),
                })
              }
            />{' '}
            {name}
            <small className="muted" id={`practice-skill-${id}`}>
              {description}
            </small>
          </label>
        ))}
      </fieldset>
      <label className="battler-origin">
        Weapon element
        <select
          value={character.element}
          onChange={(event) => {
            const element = event.currentTarget.value;
            if (isDamageElement(element)) onChange({ ...character, element });
          }}
        >
          {DAMAGE_ELEMENTS.map((element) => (
            <option key={element} value={element}>
              {elementNames[element]}
            </option>
          ))}
        </select>
      </label>
      <button className="ghost" onClick={() => onChange(DEFAULT_PRACTICE_CHARACTER)}>
        Reset to default
      </button>
    </details>
  );

  function renderField(field: (typeof PRACTICE_CHARACTER_FIELDS)[number]) {
    return (
      <label key={field.key}>
        {field.label}
        <input
          type="number"
          min={field.min}
          max={field.max}
          value={character[field.key]}
          onChange={(event) => {
            const value = event.currentTarget.valueAsNumber;
            if (Number.isFinite(value)) {
              onChange({ ...character, [field.key]: clampPracticeField(value, field) });
            }
          }}
        />
      </label>
    );
  }
}

/** Shows the Gauntlet's rules and records, with a link that starts a run with a random seed. */
function GauntletEntry({ records }: { records: GauntletRecords }) {
  const [seed] = useState(randomSeed);
  return (
    <section className="gauntlet-entry battle-ready" aria-labelledby="gauntlet-entry-title">
      <h2 id="gauntlet-entry-title">Gauntlet</h2>
      <p>
        Face {GAUNTLET_FIGHTS} increasingly difficult opponents. Carry your health and items forward
        and pick a reward after each win except the last. You can’t flee.
      </p>
      <p>
        <strong>{bestRunSummary(records.best)}</strong>
        <br />
        <span className="muted">
          Runs finished: {records.runs} · Cleared all fights: {records.completed}
        </span>
      </p>
      <a className="button" href={`#/battler/fight?gauntlet=${seed}`}>
        Start Gauntlet
      </a>
    </section>
  );
}

/** How far a Gauntlet run has got. */
type GauntletProgress = {
  /** The run's totals so far. */
  totals: GauntletTotals;
  /** The player's state from the last fight. Left out before the first fight. */
  carry?: GauntletCarry;
};
/** The current Gauntlet fight, as passed to {@link BattleScreen}. */
type GauntletStage = GauntletProgress & {
  /** The run's seed. */
  seed: number;
  /** The best run before this one, or `null` if there is none. */
  best: GauntletRecords['best'];
  /**
   * Called when the run ends, by defeat or by winning every fight, with its final totals.
   * Returns whether the run is a new best.
   */
  onFinish: (totals: GauntletTotals) => boolean;
  /** Called when the player picks a reward, with the totals and the state for the next fight. */
  onReward: (totals: GauntletTotals, carry: GauntletCarry) => void;
};

/** Shows a Gauntlet run, one fight at a time. */
function GauntletRun({
  seed,
  stockEnemies,
  audio,
  best,
  recordsError,
  onFinish,
}: {
  /** The run's seed, which picks the opponents and the dice. */
  seed: number;
  /** The stock enemies the opponents are drawn from. Must not be empty. */
  stockEnemies: readonly StockEnemy[];
  /** The player for fight music and sound effects. Leave it out for silent fights. */
  audio?: AudioPlayer;
  /** The best run before this one, or `null` if there is none. */
  best: GauntletRecords['best'];
  /** Whether to warn that records couldn't be saved. */
  recordsError: boolean;
  /** Called when the run ends. See {@link GauntletStage}. */
  onFinish: GauntletStage['onFinish'];
}) {
  const opponents = useMemo(() => gauntletOpponents(stockEnemies, seed), [stockEnemies, seed]);
  const [progress, setProgress] = useState<GauntletProgress>({
    totals: { wins: 0, rounds: 0, damageDealt: 0, damageTaken: 0 },
  });
  return (
    <BattleScreen
      key={progress.totals.wins}
      source={STOCK_CHARACTER}
      enemy={opponents[progress.totals.wins]}
      audio={audio}
      recordsError={recordsError}
      gauntlet={{
        ...progress,
        seed,
        best,
        onFinish,
        onReward: (totals, carry) => setProgress({ totals, carry }),
      }}
    />
  );
}

/**
 * Shows the practice character, the chosen opponent's stats, the player's practice record
 * against it, estimated odds and a button that starts the fight.
 */
export function BattleSetup({
  source,
  enemy,
  authoredEnemy = enemy,
  origin,
  stock,
  character,
  fought = false,
  record,
}: {
  /** The book that provides the player character, or the stock character for stock enemies. */
  source: BookDef;
  /** The opponent, scaled to the chosen level. */
  enemy: EnemyDef;
  /** The story enemy as authored, used for the fight link. Defaults to `enemy`. */
  authoredEnemy?: EnemyDef;
  /** The id of the player's origin, or `''` for the default character. */
  origin: string;
  /** Whether the opponent is a stock enemy rather than a story enemy. */
  stock: boolean;
  /** A custom practice character. Leave it out to fight as `source`'s character. */
  character?: PracticeCharacter;
  /** Elemental weaknesses stay hidden until the opponent has been fought. */
  fought?: boolean;
  /** The practice record against this opponent. Leave it out when it hasn't been fought. */
  record?: PracticeRecord;
}) {
  const book = useMemo(
    () => practiceBook(character ? practiceCharacterBook(character) : source, enemy.id, enemy),
    [source, enemy, character],
  );
  const preview = useMemo(
    () => newGame(book, 1, origin || undefined, character ? equipPracticeWeapon : undefined),
    [book, origin, character],
  );
  const skills = learnedSkills(book, preview);
  const odds = useMemo(
    () => estimatePracticeOdds(book, origin || undefined, character ? preview : undefined),
    [book, origin, character, preview],
  );
  const fightHref = stock
    ? stockFightHref(enemy.id, enemy.level ?? 1, character)
    : storyFightHref(source, authoredEnemy, origin, enemy.level);

  return (
    <>
      <section className="practice-character" aria-label="Practice character">
        <h3 className="practice-character-heading">
          <PlayerAvatar portrait={source.player.portrait} name={preview.player.name} />
          <span>
            {preview.player.name}
            {origin && ` · ${source.origins?.find((entry) => entry.id === origin)?.name}`}
          </span>
        </h3>
        <dl className="battle-stats">
          {book.stats
            .filter((stat) => !stat.hidden)
            .map((stat) => (
              <div key={stat.id}>
                <dt>{stat.name}</dt>
                <dd>{effectiveStat(book, preview, stat.id)}</dd>
              </div>
            ))}
        </dl>
        <p className="muted">
          Starting inventory:{' '}
          {book.items
            .filter((item) => item.id !== preview.equipment && preview.inventory[item.id] > 0)
            .map((item) => `${item.name} (${preview.inventory[item.id]})`)
            .join(', ') || 'None'}
        </p>
        {!!skills.length && (
          <p className="muted">Starting skills: {skills.map(({ name }) => name).join(', ')}</p>
        )}
        {character && <p className="muted">Weapon element: {elementNames[character.element]}</p>}
      </section>
      <section className="battle-ready">
        <h3>Ready to face {enemy.name}?</h3>
        <p className="muted">
          {enemy.level !== undefined && `Level ${enemy.level} · `}
          {enemy.hp} HP · Attack +{enemy.attack} · Defense {enemy.defense} · Damage{' '}
          {formatEnemyDamage(enemy.damage)} · Escape difficulty {enemy.fleeDc}
          {!!enemy.abilities?.length &&
            ` · Abilities: ${enemy.abilities.map(describeEnemyAbility).join(', ')}`}
        </p>
        {fought && describeAffinities(enemy) && (
          <p className="muted">Elements: {describeAffinities(enemy)}</p>
        )}
        <a className="button" href={fightHref}>
          Battle {enemy.name}
        </a>
        {character ? (
          <p className="muted">Custom character fights do not count toward bestiary records.</p>
        ) : (
          <>
            <h4>Practice record</h4>
            <p>{practiceSummary(record)}</p>
            {record?.fastestWin != null && (
              <p>
                Fastest win: {record.fastestWin} {record.fastestWin === 1 ? 'round' : 'rounds'} ·
                Most HP left on a win: {record.bestHealth}
              </p>
            )}
          </>
        )}
        {record && (
          <p className="muted">Last fought: {new Date(record.lastFought).toLocaleDateString()}</p>
        )}
        <BattleOdds odds={odds} />
      </section>
    </>
  );
}

/** Shows estimated win, loss and unfinished rates and the average fight length. */
export function BattleOdds({
  odds,
  heading = true,
}: {
  /** The estimate to show, from `estimatePracticeOdds`. */
  odds: ReturnType<typeof estimatePracticeOdds>;
  /** Whether to show the "Estimated battle odds" heading. Defaults to `true`. */
  heading?: boolean;
}) {
  return (
    <>
      <div className="battle-odds" aria-live="polite" aria-atomic="true">
        {heading && <h4>Estimated battle odds</h4>}
        <dl className="battle-stats">
          <div>
            <dt>Win</dt>
            <dd>{odds.winPercent}%</dd>
          </div>
          <div>
            <dt>Loss</dt>
            <dd>{odds.lossPercent}%</dd>
          </div>
          {odds.unfinishedPercent > 0 && (
            <div>
              <dt>Unfinished</dt>
              <dd>{odds.unfinishedPercent}%</dd>
            </div>
          )}
          <div>
            <dt>Average rounds</dt>
            <dd>{odds.averageRounds.toFixed(1)}</dd>
          </div>
        </dl>
      </div>
      <p className="battle-odds-note muted">
        Based on {PRACTICE_ODDS_RUNS} simulated fights, attacking every round without skills, items
        or fleeing. Fights still going at round {PRACTICE_ODDS_ROUND_LIMIT} count as unfinished.
      </p>
    </>
  );
}

/**
 * Shows the result of a finished Gauntlet fight: the reward choice after a win, or the run's
 * final totals once it is over.
 */
function GauntletResult({
  stage,
  fight,
  enemy,
  newBest,
}: {
  /** The Gauntlet stage the fight belongs to. */
  stage: GauntletStage;
  /** The game state after the fight ended. */
  fight: GameState;
  /** The opponent. */
  enemy: EnemyDef;
  /** Whether the finished run is a new best. */
  newBest: boolean;
}) {
  const won = fight.scene.passageId === 'victory';
  const totals = summarizeGauntletFight(stage.totals, fight);
  const canContinue = won && totals.wins < GAUNTLET_FIGHTS;
  return (
    <>
      <h2 id="battle-result-title">
        {won ? `You defeated ${enemy.name}` : `${enemy.name} defeated you`}
      </h2>
      <p>Your remaining health: {fight.stats.hp}.</p>
      {canContinue ? (
        <div>
          <h3>Choose one reward</h3>
          <div className="toolbar-actions">
            {GAUNTLET_REWARDS.map(({ id, label }) => (
              <button
                key={id}
                onClick={() => stage.onReward(totals, applyGauntletReward(fight, id))}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <>
          <dl className="battle-stats">
            <div>
              <dt>Fights won</dt>
              <dd>
                {totals.wins} / {GAUNTLET_FIGHTS}
              </dd>
            </div>
            <div>
              <dt>Rounds</dt>
              <dd>{totals.rounds}</dd>
            </div>
            <div>
              <dt>Damage dealt</dt>
              <dd>{totals.damageDealt}</dd>
            </div>
            <div>
              <dt>Damage taken</dt>
              <dd>{totals.damageTaken}</dd>
            </div>
          </dl>
          {newBest && (
            <p>
              <strong>New Gauntlet best!</strong>
            </p>
          )}
          <p>{bestRunSummary(stage.best)}</p>
        </>
      )}
      <CombatLog state={fight} />
    </>
  );
}

/**
 * Shows a practice fight's seed with a button that copies a link to the same fight. Replaces the
 * current history entry so the address bar holds that link.
 */
function PracticeSeed({ seed, query }: { seed: number; query: string }) {
  const [message, setMessage] = useState('');
  const params = new URLSearchParams(query);
  params.set('seed', String(seed));
  const hash = `#/battler/fight?${params}`;

  useEffect(() => {
    if (window.location.hash !== hash) {
      window.history.replaceState(window.history.state, '', hash);
    }
  }, [hash]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(new URL(hash, window.location.href).href);
      setMessage('Fight link copied.');
    } catch {
      setMessage('Could not copy the fight link. Copy it from the address bar.');
    }
  }

  return (
    <div className="toolbar-actions">
      <span className="muted">Seed {seed}</span>
      <button type="button" className="ghost" onClick={copyLink}>
        Copy link
      </button>
      {message && <span role="status">{message}</span>}
    </div>
  );
}

/** Shows statistics about a finished practice fight, such as hit rate and damage dealt. */
function FightStats({ report }: { report: CombatReport }) {
  const stats = summarizeFight(report);
  const hitRate = stats.attacks
    ? `${Math.round((stats.hits / stats.attacks) * 100)}% (${stats.hits}/${stats.attacks})`
    : 'No attacks';
  const rows = [
    ['Rounds', stats.rounds],
    ['Your hit rate', hitRate],
    ['Damage dealt', stats.damageDealt],
    ['Damage taken', stats.damageTaken],
    ['Your critical hits', stats.playerCrits],
    ['Enemy critical hits', stats.enemyCrits],
    ['Your fumbles', stats.playerFumbles],
    ['Enemy fumbles', stats.enemyFumbles],
    ['Best attack roll (d20)', stats.bestRoll ?? 'No attacks'],
    ['Worst attack roll (d20)', stats.worstRoll ?? 'No attacks'],
    ['Healing items used', stats.healingItemsUsed],
  ];
  return (
    <section className="fight-stats" aria-labelledby="fight-stats-title">
      <h3 id="fight-stats-title">Fight stats</h3>
      <dl>
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/**
 * Shows a practice or Gauntlet fight and its result, and plays its music and sound effects.
 * Practice fights can be replayed with the same or new dice.
 */
function BattleScreen({
  source,
  enemy,
  companions,
  origin,
  prepare,
  audio,
  gauntlet,
  practice,
  recordsError,
  onPracticeFinish,
}: {
  /** The book that provides the player character. Ignored in the Gauntlet. */
  source: BookDef;
  /** The opponent, or the main opponent of a group. */
  enemy: EnemyDef;
  /** The enemies fought alongside `enemy`. Leave it out for a solo fight. */
  companions?: readonly EnemyDef[];
  /** The id of the player's origin. Leave it out for the default character. */
  origin?: string;
  /** Called to change the new game state before the fight starts, such as to equip a weapon. */
  prepare?: (state: GameState) => void;
  /** The player for fight music and sound effects. Leave it out for silent fights. */
  audio?: AudioPlayer;
  /** The Gauntlet fight this is. Leave it out for a practice fight. */
  gauntlet?: GauntletStage;
  /**
   * The practice fight's seed and fight link query, for the seed display and rematches. The seed
   * is random when left out. Leave `practice` out in the Gauntlet.
   */
  practice?: { seed?: number; query: string };
  /** Whether to warn that records couldn't be saved. */
  recordsError: boolean;
  /**
   * Called when a practice fight ends, with its outcome, the rounds it took and the player's
   * remaining health.
   */
  onPracticeFinish?: (outcome: PracticeOutcome, rounds: number, health: number) => void;
}) {
  const isGauntlet = !!gauntlet;
  const book = useMemo(
    () =>
      isGauntlet ? gauntletBook(enemy) : practiceBook(source, enemy.id, enemy, { companions }),
    [source, enemy, companions, isGauntlet],
  );
  const opponentName = companions?.length
    ? [enemy, ...companions].map(({ name }) => name).join(', ')
    : enemy.name;
  const [seed, setSeed] = useState(() => (practice ? (practice.seed ?? randomSeed()) : undefined));
  const [initial] = useState(() =>
    gauntlet
      ? startGauntletFight(book, gauntlet.seed, gauntlet.carry)
      : newGame(book, seed, origin, prepare),
  );
  const [fight, setFight] = useState(initial);
  const finished = useRef(false);
  const [newBest, setNewBest] = useState(false);
  const odds = useMemo(
    () => (isGauntlet ? estimatePracticeOdds(book, undefined, initial) : undefined),
    [isGauntlet, book, initial],
  );
  const [error, setError] = useState<string>();
  const heading = useRef<HTMLHeadingElement>(null);
  const originName = source.origins?.find((option) => option.id === origin)?.name;
  const finale = useCombatFinale(book, fight);
  const outcome = fight.combat || finale ? undefined : fight.scene.passageId;
  const title =
    outcome === 'victory'
      ? gauntlet
        ? gauntlet.totals.wins + 1 === GAUNTLET_FIGHTS
          ? 'Gauntlet victory'
          : 'Fight won'
        : 'Victory'
      : outcome === 'fled'
        ? 'Escaped'
        : outcome === 'defeat'
          ? gauntlet
            ? 'Gauntlet defeat'
            : 'Defeat'
          : gauntlet
            ? `Gauntlet: Fight ${gauntlet.totals.wins + 1} of ${GAUNTLET_FIGHTS}`
            : 'Practice battle';
  const track = fight.combat ? musicFor(book, fight) : null;

  useEffect(() => {
    audio?.setMusic(track);
    return () => audio?.setMusic(null);
  }, [audio, track]);
  useEffect(() => {
    heading.current?.focus();
  }, [title]);

  function rematch(nextSeed: number) {
    setSeed(nextSeed);
    setFight(newGame(book, nextSeed, origin, prepare));
    finished.current = false;
    setError(undefined);
  }

  function act(action: CombatAction) {
    if (finished.current || !fight.combat) return;
    try {
      const next = combatAction(book, fight, action);
      audio?.play(deriveCues(fight, next, { kind: 'combat', action: action.kind }));
      setFight(next);
      setError(undefined);
      if (!next.combat) {
        finished.current = true;
        const result = next.scene.passageId;
        if (gauntlet) {
          const totals = summarizeGauntletFight(gauntlet.totals, next);
          if (result === 'defeat' || totals.wins === GAUNTLET_FIGHTS) {
            setNewBest(gauntlet.onFinish(totals));
          }
        } else if (result === 'victory' || result === 'defeat' || result === 'fled') {
          onPracticeFinish?.(result, finishedFightRounds(next), next.stats.hp);
        }
      }
    } catch (cause) {
      setError(
        `Could not take that action: ${cause instanceof Error ? cause.message : String(cause)}`,
      );
    }
  }

  return (
    <main className="battle-screen">
      <header className="battle-screen-header">
        <a href="#/battler" className="button ghost">
          Back to Battler
        </a>
        <h1 ref={heading} tabIndex={-1}>
          {title}
        </h1>
        <p className="muted">
          {fight.player.name}
          {originName && ` · ${originName}`} vs. {opponentName}
        </p>
        {practice && seed !== undefined && (
          <PracticeSeed key={seed} seed={seed} query={practice.query} />
        )}
        {!!companions?.length && (
          <p className="muted">Win odds are only available for solo fights.</p>
        )}
        {gauntlet && fight.combat && odds && (
          <details>
            <summary>Estimated battle odds at fight start</summary>
            <BattleOdds odds={odds} heading={false} />
          </details>
        )}
      </header>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      {recordsError && (
        <p className="notice" role="status">
          {RECORDS_WARNING}
        </p>
      )}
      <CombatFeedback state={fight} announceInitial />
      {fight.combat || finale ? (
        <CombatEncounter
          book={book}
          state={finale?.state ?? fight}
          previous={finale?.previous}
          ended={!!finale}
          onAction={act}
        />
      ) : (
        <div className="battle-results">
          <CombatBackdrop />
          <section className="battle-result" aria-labelledby="battle-result-title">
            {gauntlet ? (
              <GauntletResult stage={gauntlet} fight={fight} enemy={enemy} newBest={newBest} />
            ) : (
              <>
                <h2 id="battle-result-title">
                  {outcome === 'victory'
                    ? `You defeated ${opponentName}`
                    : outcome === 'fled'
                      ? `You escaped from ${opponentName}`
                      : `${opponentName} defeated you`}
                </h2>
                <p>Your remaining health: {fight.stats.hp}.</p>
                {fight.scene.combatReport && <FightStats report={fight.scene.combatReport} />}
                <div className="toolbar-actions">
                  {seed !== undefined && (
                    <>
                      <button onClick={() => rematch(seed)}>Rematch (same dice)</button>
                      <button
                        onClick={() => {
                          const nextSeed = randomSeed();
                          rematch(nextSeed === seed ? (seed + 1) >>> 0 : nextSeed);
                        }}
                      >
                        New dice
                      </button>
                    </>
                  )}
                  <a href="#/battler" className="button ghost">
                    Change setup
                  </a>
                </div>
                <p className="muted">Rematches restore your starting health and inventory.</p>
                <CombatLog state={fight} />
              </>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
