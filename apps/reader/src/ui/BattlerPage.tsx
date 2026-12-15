import { useEffect, useMemo, useRef, useState } from 'react';
import {
  combatAction,
  effectiveStat,
  formatEnemyDamage,
  isEnemyLevel,
  learnedSkills,
  describeAffinities,
  MAX_ENEMY_LEVEL,
  randomSeed,
  scaleEnemy,
  type BookDef,
  type CombatAction,
  type CombatReport,
  type EnemyDef,
  type GameState,
  type StockEnemy,
} from '@litrpg-cyoa/engine';
import type { AudioPlayer } from '../audio/player';
import { deriveCues, musicFor } from '../audio/cues';
import { stockFightHref, storyFightHref } from './fightLinks';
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
import { PracticeCharacterControls } from './PracticeCharacterControls';
import {
  customPracticeCharacter,
  decodePracticeLoadout,
  DEFAULT_PRACTICE_CODE,
  DEFAULT_PRACTICE_LOADOUT,
  encodePracticeLoadout,
  startPracticeFight,
} from './practiceLoadout';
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

const NO_STOCK_ENEMIES: readonly StockEnemy[] = [];
const RECORDS_WARNING = 'Battler records could not be saved to this browser.';
type GauntletRecords = BattlerRecords['gauntlet'];

function practiceSummary(record?: PracticeRecord) {
  if (!record) return 'Not yet fought';
  return `${record.fights} ${record.fights === 1 ? 'fight' : 'fights'} · ${record.wins} ${record.wins === 1 ? 'win' : 'wins'} · ${record.losses} ${record.losses === 1 ? 'loss' : 'losses'} · ${record.escapes} ${record.escapes === 1 ? 'escape' : 'escapes'}`;
}

function bestRunSummary(best: GauntletRecords['best']) {
  return best
    ? `Best run: ${best.wins}/${GAUNTLET_FIGHTS} wins · ${best.rounds} ${best.rounds === 1 ? 'round' : 'rounds'} · Seed ${best.seed}`
    : 'No Gauntlet record yet.';
}

export function BattlerPage({
  books,
  stockEnemies = NO_STOCK_ENEMIES,
  audio,
  battleParams,
  battleRevision = 0,
  showBalanceLab = false,
}: {
  books: BookDef[];
  stockEnemies?: readonly StockEnemy[];
  audio?: AudioPlayer;
  battleParams?: URLSearchParams;
  battleRevision?: number;
  showBalanceLab?: boolean;
}) {
  const entries = useMemo<{ book: BookDef; enemy: EnemyDef; stock?: StockEnemy }[]>(
    () => [
      ...books.flatMap((book) => book.enemies.map((enemy) => ({ book, enemy }))),
      ...stockEnemies.map((stock) => ({
        book: STOCK_CHARACTER,
        enemy: scaleEnemy(stock, 1),
        stock,
      })),
    ],
    [books, stockEnemies],
  );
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
  const rawLevel = battleParams?.get('level');
  const battleLevel =
    rawLevel === undefined || rawLevel === null
      ? 1
      : /^\d+$/.test(rawLevel)
        ? Number(rawLevel)
        : NaN;
  const validLevel = battleEntry?.stock ? isEnemyLevel(battleLevel) : rawLevel == null;
  const loadoutCodes = battleParams?.getAll('loadout') ?? [];
  const battleLoadout =
    battleEntry?.stock && loadoutCodes.length === 1
      ? decodePracticeLoadout(loadoutCodes[0])
      : undefined;
  const validLoadout = loadoutCodes.length === 0 || !!battleLoadout;
  const customBattle = !!battleLoadout && loadoutCodes[0] !== DEFAULT_PRACTICE_CODE;
  const [loadout, setLoadout] = useState(() => battleLoadout ?? DEFAULT_PRACTICE_LOADOUT);
  const loadoutCode = encodePracticeLoadout(loadout);
  const customSetup = loadoutCode !== DEFAULT_PRACTICE_CODE;
  const setupCharacter = useMemo(
    () => (customSetup ? customPracticeCharacter(loadout) : STOCK_CHARACTER),
    [customSetup, loadout],
  );
  const [selection, setSelection] = useState(() => ({
    index: Math.max(0, battleIndex),
    origin: validOrigin ? (battleOrigin ?? '') : '',
    level: battleEntry?.stock && validLevel ? battleLevel : 1,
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
  const level = selected === selection.index ? selection.level : 1;
  const setupEnemy = useMemo(
    () => (entry?.stock && level !== 1 ? scaleEnemy(entry.stock, level) : entry?.enemy),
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
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.title = `${inGauntlet ? 'Gauntlet' : inBattle ? 'Practice battle' : 'Battler'} · Lit RPG Adventures`;
    heading.current?.focus({ preventScroll: true });
  }, [inBattle, inGauntlet]);

  function updateRecords(next: BattlerRecords) {
    setRecords(next);
    setRecordsError(!saveBattlerRecords(next));
  }

  if (
    inGauntlet &&
    loadoutCodes.length === 0 &&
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
    return !inGauntlet &&
      battleEntry &&
      validOrigin &&
      validLevel &&
      validPracticeSeed &&
      validLoadout ? (
      <BattleScreen
        key={`${battleRevision}:${battleParams}`}
        source={customBattle ? customPracticeCharacter(battleLoadout) : battleEntry.book}
        enemy={battleEntry.stock ? scaleEnemy(battleEntry.stock, battleLevel) : battleEntry.enemy}
        origin={battleOrigin}
        audio={audio}
        recordsError={recordsError}
        practice={{ seed: practiceSeed, query: battleParams.toString(), custom: customBattle }}
        onPracticeFinish={(outcome, rounds, health) => {
          if (customBattle) return;
          const key = practiceRecordKey(
            battleEntry.book.slug,
            battleEntry.enemy.id,
            battleEntry.stock ? battleLevel : undefined,
            battleOrigin,
          );
          updateRecords(recordPractice(records, key, outcome, rounds, health, Date.now()));
        }}
      />
    ) : (
      <main className="empty">
        <h1 ref={heading} tabIndex={-1}>
          Battle not available
        </h1>
        <p>Choose an opponent, level, and character from the Battler home screen.</p>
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
        {showBalanceLab && <a href="#/battler/lab">Balance lab</a>}
      </header>
      {recordsError && (
        <p className="notice" role="status">
          {RECORDS_WARNING}
        </p>
      )}
      {stockEnemies.length > 0 && <GauntletEntry records={records.gauntlet} />}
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
              Choose a story opponent or a stock enemy with an adjustable level.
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
                  {visibleOpponents.map(({ book, enemy, stock, index, fights }) => {
                    const recordLevel = stock ? (selected === index ? level : 1) : undefined;
                    const recordOrigin = book === entry?.book ? origin : '';
                    const record =
                      records.practice[
                        practiceRecordKey(book.slug, enemy.id, recordLevel, recordOrigin)
                      ];
                    const setup = stock
                      ? `Level ${recordLevel}`
                      : (book.origins?.find((option) => option.id === recordOrigin)?.name ??
                        (book.origins?.length ? 'Default character' : undefined));
                    return (
                      <li key={stock ? `stock:${stock.id}` : `book:${book.slug}:${enemy.id}`}>
                        <button
                          className="ghost bestiary-monster"
                          aria-pressed={selected === index}
                          onClick={() =>
                            setSelection({
                              index,
                              origin: recordOrigin,
                              level: recordLevel ?? 1,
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
              {entry.stock && (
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
                        </option>
                      ),
                    )}
                  </select>
                </label>
              )}
              {entry.stock && (
                <PracticeCharacterControls
                  loadout={loadout}
                  custom={customSetup}
                  onChange={setLoadout}
                />
              )}
              <BattleSetup
                source={entry.stock ? setupCharacter : entry.book}
                enemy={setupEnemy}
                origin={origin}
                stock={!!entry.stock}
                loadoutCode={entry.stock && customSetup ? loadoutCode : undefined}
                fought={opponents[selected].fights > 0}
                record={
                  records.practice[
                    practiceRecordKey(
                      entry.book.slug,
                      setupEnemy.id,
                      entry.stock ? level : undefined,
                      origin,
                    )
                  ]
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

type GauntletProgress = { totals: GauntletTotals; carry?: GauntletCarry };
type GauntletStage = GauntletProgress & {
  seed: number;
  best: GauntletRecords['best'];
  onFinish: (totals: GauntletTotals) => boolean;
  onReward: (totals: GauntletTotals, carry: GauntletCarry) => void;
};

function GauntletRun({
  seed,
  stockEnemies,
  audio,
  best,
  recordsError,
  onFinish,
}: {
  seed: number;
  stockEnemies: readonly StockEnemy[];
  audio?: AudioPlayer;
  best: GauntletRecords['best'];
  recordsError: boolean;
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

export function BattleSetup({
  source,
  enemy,
  origin,
  stock,
  fought = false,
  record,
  loadoutCode,
}: {
  source: BookDef;
  enemy: EnemyDef;
  origin: string;
  stock: boolean;
  /** Elemental weaknesses stay hidden until the opponent has been fought. */
  fought?: boolean;
  record?: PracticeRecord;
  loadoutCode?: string;
}) {
  const book = useMemo(() => practiceBook(source, enemy.id, enemy), [source, enemy]);
  const custom = !!loadoutCode;
  const preview = useMemo(
    () => startPracticeFight(book, 1, origin || undefined, custom),
    [book, origin, custom],
  );
  const skills = learnedSkills(book, preview);
  const odds = useMemo(
    () => estimatePracticeOdds(book, origin || undefined, custom ? preview : undefined),
    [book, origin, custom, preview],
  );
  const fightHref = stock
    ? stockFightHref(enemy.id, enemy.level ?? 1, loadoutCode)
    : storyFightHref(source, enemy, origin);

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
          {source.stats
            .filter((stat) => !stat.hidden)
            .map((stat) => (
              <div key={stat.id}>
                <dt>{stat.name}</dt>
                <dd>{effectiveStat(source, preview, stat.id)}</dd>
              </div>
            ))}
        </dl>
        <p className="muted">
          Starting inventory:{' '}
          {source.items
            .filter((item) => preview.inventory[item.id] > 0 && !(custom && item.equip))
            .map((item) => `${item.name} (${preview.inventory[item.id]})`)
            .join(', ') || 'None'}
        </p>
        {!!skills.length && (
          <p className="muted">Starting skills: {skills.map(({ name }) => name).join(', ')}</p>
        )}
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
        <h4>Practice record</h4>
        <p>
          {custom ? 'Custom practice fights do not count toward records.' : practiceSummary(record)}
        </p>
        {!custom && record?.fastestWin != null && (
          <p>
            Fastest win: {record.fastestWin} {record.fastestWin === 1 ? 'round' : 'rounds'} · Most
            HP left on a win: {record.bestHealth}
          </p>
        )}
        {!custom && record && (
          <p className="muted">Last fought: {new Date(record.lastFought).toLocaleDateString()}</p>
        )}
        <BattleOdds odds={odds} />
      </section>
    </>
  );
}

function BattleOdds({
  odds,
  heading = true,
}: {
  odds: ReturnType<typeof estimatePracticeOdds>;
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

function GauntletResult({
  stage,
  fight,
  enemy,
  newBest,
}: {
  stage: GauntletStage;
  fight: GameState;
  enemy: EnemyDef;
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

function BattleScreen({
  source,
  enemy,
  origin,
  audio,
  gauntlet,
  practice,
  recordsError,
  onPracticeFinish,
}: {
  source: BookDef;
  enemy: EnemyDef;
  origin?: string;
  audio?: AudioPlayer;
  gauntlet?: GauntletStage;
  practice?: { seed?: number; query: string; custom: boolean };
  recordsError: boolean;
  onPracticeFinish?: (outcome: PracticeOutcome, rounds: number, health: number) => void;
}) {
  const isGauntlet = !!gauntlet;
  const book = useMemo(
    () => (isGauntlet ? gauntletBook(enemy) : practiceBook(source, enemy.id, enemy)),
    [source, enemy, isGauntlet],
  );
  const [seed, setSeed] = useState(() => (practice ? (practice.seed ?? randomSeed()) : undefined));
  const [initial] = useState(() =>
    gauntlet
      ? startGauntletFight(book, gauntlet.seed, gauntlet.carry)
      : startPracticeFight(book, seed, origin, practice?.custom),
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
    setFight(startPracticeFight(book, nextSeed, origin, practice?.custom));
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
          {originName && ` · ${originName}`} vs. {enemy.name}
        </p>
        {practice && seed !== undefined && (
          <PracticeSeed key={seed} seed={seed} query={practice.query} />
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
                    ? `You defeated ${enemy.name}`
                    : outcome === 'fled'
                      ? `You escaped from ${enemy.name}`
                      : `${enemy.name} defeated you`}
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
