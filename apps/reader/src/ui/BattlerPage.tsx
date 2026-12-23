import { useEffect, useMemo, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import {
  combatAction,
  DAMAGE_ELEMENTS,
  effectiveStat,
  isDamageElement,
  isEnemyLevel,
  learnedSkills,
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
import { useFormatters, type Formatters } from '../i18n/formatters';
import { describeAffinities, elementName, enemyDamageText } from '../i18n/gameTerms';
import { errorText } from '../i18n/engineMessages';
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
  gauntletRewardLabel,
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
/** The `<Trans>` component that keeps a name from a book or the bestiary in English. */
const CONTENT = <span lang="en" translate="no" />;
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

/**
 * Returns a one-line summary of a practice record, or "Not yet fought" when there is none.
 *
 * @param t - The translation function.
 * @param record - The record to summarize.
 */
function practiceSummary(t: TFunction, record?: PracticeRecord) {
  if (!record) return t('battler.record.notFought');
  return t('battler.record.summary', {
    fights: t('battler.record.fights', { count: record.fights }),
    wins: t('battler.record.wins', { count: record.wins }),
    losses: t('battler.record.losses', { count: record.losses }),
    escapes: t('battler.record.escapes', { count: record.escapes }),
  });
}

/** Returns the stats shown for a story enemy in the bestiary list, formatted for the locale. */
function enemyStats(t: TFunction, format: Formatters, enemy: EnemyDef) {
  return {
    hp: format.number(enemy.hp),
    attack: format.number(enemy.attack),
    defense: format.number(enemy.defense),
    damage: enemyDamageText(t, format, enemy.damage),
  };
}

/**
 * Returns a one-line summary of the best Gauntlet run, or a placeholder when there is none.
 *
 * @param t - The translation function.
 * @param best - The best run.
 */
function bestRunSummary(t: TFunction, best: GauntletRecords['best']) {
  return best
    ? t('battler.gauntlet.bestRun', {
        wins: best.wins,
        total: GAUNTLET_FIGHTS,
        rounds: t('terms.rounds', { count: best.rounds }),
        seed: best.seed,
      })
    : t('battler.gauntlet.noBest');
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
  const { t } = useTranslation();
  const format = useFormatters();
  const { locale, list } = format;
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
    heading.current?.focus({ preventScroll: true });
  }, [inBattle, inGauntlet]);

  useEffect(() => {
    document.title = t(
      inGauntlet
        ? 'battler.title.gauntlet'
        : inBattle
          ? 'battler.title.practice'
          : 'battler.title.home',
    );
  }, [inBattle, inGauntlet, t]);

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
          {t('battler.unavailable.title')}
        </h1>
        <p>
          {inGroup
            ? t('battler.unavailable.group')
            : editedFight === undefined
              ? t('battler.unavailable.practice')
              : t('battler.unavailable.edited')}
        </p>
        <a href="#/battler">{t('battler.nav.back')}</a>
      </main>
    );
  }

  return (
    <main className="battler">
      <header className="hero">
        <h1 ref={heading} tabIndex={-1}>
          {t('battler.home.title')}
        </h1>
        <p>{t('battler.home.intro')}</p>
        {showBalanceLab && (
          <div className="toolbar-actions">
            <a href="#/battler/lab">{t('battler.nav.lab')}</a>
            <a href="#/battler/editor">{t('battler.nav.editor')}</a>
          </div>
        )}
      </header>
      {recordsError && (
        <p className="notice" role="status">
          {t('battler.record.saveError')}
        </p>
      )}
      {stockEnemies.length > 0 && <GauntletEntry records={records.gauntlet} />}
      {stockEnemies.length > 0 && (
        <section className="gauntlet-entry battle-ready" aria-labelledby="delve-entry-title">
          <h2 id="delve-entry-title">{t('battler.home.delve.title')}</h2>
          <p>{t('battler.home.delve.intro')}</p>
          <div className="toolbar-actions">
            <a className="button" href="#/delve">
              {t('battler.home.delve.open')}
            </a>
            <a className="button" href="#/delve/daily">
              {t('battler.home.delve.daily')}
            </a>
          </div>
        </section>
      )}
      {entries.length === 0 ? (
        <section className="empty">
          <h2>{t('battler.home.empty.title')}</h2>
          <p>{t('battler.home.empty.body')}</p>
          <a href="#/">{t('battler.home.empty.back')}</a>
        </section>
      ) : (
        <div className="battler-layout">
          <section className="bestiary" aria-labelledby="bestiary-heading">
            <h2 id="bestiary-heading">{t('battler.bestiary.title')}</h2>
            <p className="muted">{t('battler.bestiary.intro')}</p>
            <fieldset className="bestiary-filters">
              <legend className="visually-hidden">{t('battler.bestiary.filters')}</legend>
              <label>
                {t('battler.bestiary.source')}
                <select
                  value={sourceFilter}
                  onChange={(event) => setSourceFilter(event.target.value)}
                >
                  <option value="all">{t('battler.bestiary.allSources')}</option>
                  {stockEnemies.length > 0 && books.some((book) => book.enemies.length > 0) && (
                    <option value="books">{t('battler.bestiary.allBooks')}</option>
                  )}
                  {books
                    .filter((book) => book.enemies.length > 0)
                    .map((book) => (
                      <option key={book.slug} value={`book:${book.slug}`} lang="en" translate="no">
                        {book.title}
                      </option>
                    ))}
                  {stockEnemies.length > 0 && (
                    <option value="stock">{t('battler.bestiary.stock')}</option>
                  )}
                </select>
              </label>
              <label>
                {t('battler.bestiary.status')}
                <select
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                >
                  <option value="all">{t('battler.bestiary.allStatuses')}</option>
                  <option value="fought">{t('battler.bestiary.fought')}</option>
                  <option value="unfought">{t('battler.bestiary.unfought')}</option>
                  <option value="undefeated">{t('battler.bestiary.undefeated')}</option>
                </select>
              </label>
              <label>
                {t('battler.bestiary.sort')}
                <select value={sort} onChange={(event) => setSort(event.target.value)}>
                  <option value="default">{t('battler.bestiary.sortDefault')}</option>
                  <option value="name">{t('battler.bestiary.sortName')}</option>
                  <option value="difficulty">{t('battler.bestiary.sortDifficulty')}</option>
                  <option value="fights">{t('battler.bestiary.sortFights')}</option>
                </select>
              </label>
            </fieldset>
            <p className="muted" role="status">
              {t(
                visibleOpponents.length === 0
                  ? 'battler.bestiary.countNone'
                  : 'battler.bestiary.count',
                { visible: visibleOpponents.length, total: entries.length },
              )}
            </p>
            {visibleOpponents.length > 0 && (
              <fieldset>
                <legend className="visually-hidden">{t('battler.bestiary.choose')}</legend>
                <ul className="bestiary-list">
                  {visibleOpponents.map((opponent) => {
                    const { book, enemy, stock, template, index, fights } = opponent;
                    const recordLevel = selected === index ? level : (enemy.level ?? 1);
                    const recordOrigin = book === entry?.book ? origin : '';
                    const record =
                      records.practice[opponentRecordKey(opponent, recordLevel, recordOrigin)];
                    const originName = book.origins?.find(
                      (option) => option.id === recordOrigin,
                    )?.name;
                    const recordKey =
                      `battler.bestiary.record.${stock || template ? 'level' : 'plain'}${originName ? 'Origin' : book.origins?.length ? 'Default' : ''}` as const;
                    const affinities = describeAffinities(t, enemy, locale);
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
                            <strong lang="en" translate="no">
                              {enemy.name}
                            </strong>
                            {book === STOCK_CHARACTER ? (
                              <span className="muted">{t('battler.bestiary.stock')}</span>
                            ) : (
                              <span className="muted" lang="en" translate="no">
                                {book.title}
                              </span>
                            )}
                            {fights === 0 ? (
                              <span className="muted">{t('battler.bestiary.unknown')}</span>
                            ) : (
                              <>
                                <span>
                                  {stock
                                    ? t('battler.bestiary.levels', { max: MAX_ENEMY_LEVEL })
                                    : enemy.level
                                      ? t('battler.bestiary.statsLevel', {
                                          level: format.number(enemy.level),
                                          ...enemyStats(t, format, enemy),
                                        })
                                      : t('battler.bestiary.stats', enemyStats(t, format, enemy))}
                                </span>
                                {enemy.abilities?.some(({ kind }) => kind === 'inflict') && (
                                  <span>
                                    {list(enemy.abilities.map(describeEnemyAbility), {
                                      type: 'unit',
                                      style: 'short',
                                    })}
                                  </span>
                                )}
                                {affinities && <span>{affinities}</span>}
                                <span className="muted">
                                  {record ? (
                                    <Trans
                                      i18nKey={recordKey}
                                      values={{
                                        level: recordLevel,
                                        origin: originName ?? '',
                                        summary: practiceSummary(t, record),
                                      }}
                                      components={{ content: CONTENT }}
                                    />
                                  ) : (
                                    t('battler.bestiary.foughtAcross', { count: fights })
                                  )}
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
              <h2 id="setup-heading">{t('battler.setup.title')}</h2>
              {!!entry.book.origins?.length && (
                <label className="battler-origin">
                  {t('battler.setup.origin')}
                  <select
                    value={origin}
                    onChange={(event) =>
                      setSelection({ index: selected, origin: event.target.value, level })
                    }
                  >
                    <option value="">{t('battler.setup.defaultCharacter')}</option>
                    {entry.book.origins.map((option) => (
                      <option key={option.id} value={option.id} lang="en" translate="no">
                        {option.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {entry.stock || entry.template ? (
                <label className="battler-origin">
                  {t('battler.setup.level')}
                  <select
                    value={level}
                    onChange={(event) =>
                      setSelection({ index: selected, origin, level: Number(event.target.value) })
                    }
                  >
                    {Array.from({ length: MAX_ENEMY_LEVEL }, (_, index) => index + 1).map(
                      (value) => (
                        <option key={value} value={value}>
                          {entry.template && value === entry.enemy.level
                            ? t('battler.setup.authoredLevel', { level: value })
                            : value}
                        </option>
                      ),
                    )}
                  </select>
                </label>
              ) : (
                <p className="muted">{t('battler.setup.fixedLevel')}</p>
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
            if (window.confirm(t('battler.record.resetConfirm'))) {
              updateRecords(emptyBattlerRecords());
            }
          }}
        >
          {t('battler.record.reset')}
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
  const { t } = useTranslation();
  return (
    <details className="practice-editor">
      <summary>{t('battler.character.title')}</summary>
      <fieldset>
        <legend>{t('battler.character.stats')}</legend>
        {PRACTICE_CHARACTER_FIELDS.slice(0, 3).map(renderField)}
      </fieldset>
      <fieldset>
        <legend>{t('battler.character.items')}</legend>
        {PRACTICE_CHARACTER_FIELDS.slice(3).map(renderField)}
      </fieldset>
      <fieldset>
        <legend>{t('battler.character.skills')}</legend>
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
            <span lang="en" translate="no">
              {name}
            </span>
            <small className="muted" id={`practice-skill-${id}`} lang="en" translate="no">
              {description}
            </small>
          </label>
        ))}
      </fieldset>
      <label className="battler-origin">
        {t('battler.character.element')}
        <select
          value={character.element}
          onChange={(event) => {
            const element = event.currentTarget.value;
            if (isDamageElement(element)) onChange({ ...character, element });
          }}
        >
          {DAMAGE_ELEMENTS.map((element) => (
            <option key={element} value={element}>
              {elementName(t, element)}
            </option>
          ))}
        </select>
      </label>
      <button className="ghost" onClick={() => onChange(DEFAULT_PRACTICE_CHARACTER)}>
        {t('battler.character.reset')}
      </button>
    </details>
  );

  function renderField(field: (typeof PRACTICE_CHARACTER_FIELDS)[number]) {
    return (
      <label key={field.key}>
        {t(`battler.character.fields.${field.key}`)}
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
  const { t } = useTranslation();
  const [seed] = useState(randomSeed);
  return (
    <section className="gauntlet-entry battle-ready" aria-labelledby="gauntlet-entry-title">
      <h2 id="gauntlet-entry-title">{t('battler.gauntlet.title')}</h2>
      <p>{t('battler.gauntlet.intro', { fights: GAUNTLET_FIGHTS })}</p>
      <p>
        <strong>{bestRunSummary(t, records.best)}</strong>
        <br />
        <span className="muted">
          {t('battler.gauntlet.records', { runs: records.runs, completed: records.completed })}
        </span>
      </p>
      <a className="button" href={`#/battler/fight?gauntlet=${seed}`}>
        {t('battler.gauntlet.start')}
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
  const { t } = useTranslation();
  const { locale, date, list, number, signed } = useFormatters();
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

  const originName = origin
    ? source.origins?.find((entry) => entry.id === origin)?.name
    : undefined;
  const inventory = book.items
    .filter((item) => item.id !== preview.equipment && preview.inventory[item.id] > 0)
    .map((item) =>
      t('battler.setup.inventoryItem', { item: item.name, count: preview.inventory[item.id] }),
    );
  const affinities = describeAffinities(t, enemy, locale);
  const enemyStats = [
    enemy.level !== undefined && t('battler.setup.enemyLevel', { level: number(enemy.level) }),
    t('battler.setup.enemyStats', {
      hp: number(enemy.hp),
      attack: signed(enemy.attack),
      defense: number(enemy.defense),
      damage: enemyDamageText(t, { number, signed }, enemy.damage),
      fleeDc: number(enemy.fleeDc),
    }),
    !!enemy.abilities?.length &&
      t('battler.setup.abilities', {
        abilities: list(enemy.abilities.map(describeEnemyAbility), {
          type: 'unit',
          style: 'short',
        }),
      }),
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <>
      <section className="practice-character" aria-label={t('battler.setup.character')}>
        <h3 className="practice-character-heading">
          <PlayerAvatar portrait={source.player.portrait} name={preview.player.name} />
          <span lang="en" translate="no">
            {preview.player.name}
            {origin && ` · ${originName}`}
          </span>
        </h3>
        <dl className="battle-stats">
          {book.stats
            .filter((stat) => !stat.hidden)
            .map((stat) => (
              <div key={stat.id}>
                <dt lang="en" translate="no">
                  {stat.name}
                </dt>
                <dd>{effectiveStat(book, preview, stat.id)}</dd>
              </div>
            ))}
        </dl>
        <p className="muted">
          {inventory.length ? (
            <Trans
              i18nKey="battler.setup.inventory"
              values={{ items: list(inventory, { type: 'unit', style: 'short' }) }}
              components={{ content: CONTENT }}
            />
          ) : (
            t('battler.setup.inventoryNone')
          )}
        </p>
        {!!skills.length && (
          <p className="muted">
            <Trans
              i18nKey="battler.setup.skills"
              values={{
                skills: list(
                  skills.map(({ name }) => name),
                  { type: 'unit', style: 'short' },
                ),
              }}
              components={{ content: CONTENT }}
            />
          </p>
        )}
        {character && (
          <p className="muted">
            {t('battler.setup.element', { element: elementName(t, character.element) })}
          </p>
        )}
      </section>
      <section className="battle-ready">
        <h3>
          <Trans
            i18nKey="battler.setup.ready"
            values={{ name: enemy.name }}
            components={{ content: CONTENT }}
          />
        </h3>
        <p className="muted">{enemyStats}</p>
        {fought && affinities && (
          <p className="muted">{t('battler.setup.affinities', { affinities })}</p>
        )}
        <a className="button" href={fightHref}>
          <Trans
            i18nKey="battler.setup.battle"
            values={{ name: enemy.name }}
            components={{ content: CONTENT }}
          />
        </a>
        {character ? (
          <p className="muted">{t('battler.setup.customNote')}</p>
        ) : (
          <>
            <h4>{t('battler.setup.record')}</h4>
            <p>{practiceSummary(t, record)}</p>
            {record?.fastestWin != null && (
              <p>
                {t('battler.setup.best', {
                  rounds: t('terms.rounds', { count: record.fastestWin }),
                  health: number(record.bestHealth ?? 0),
                })}
              </p>
            )}
          </>
        )}
        {record && (
          <p className="muted">
            {t('battler.setup.lastFought', { date: date(record.lastFought) })}
          </p>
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
  const { t } = useTranslation();
  const { number, percent } = useFormatters();
  const rate = (value: number) => percent(value / 100, { maximumFractionDigits: 1 });
  return (
    <>
      <div className="battle-odds" aria-live="polite" aria-atomic="true">
        {heading && <h4>{t('battler.odds.title')}</h4>}
        <dl className="battle-stats">
          <div>
            <dt>{t('battler.odds.win')}</dt>
            <dd>{rate(odds.winPercent)}</dd>
          </div>
          <div>
            <dt>{t('battler.odds.loss')}</dt>
            <dd>{rate(odds.lossPercent)}</dd>
          </div>
          {odds.unfinishedPercent > 0 && (
            <div>
              <dt>{t('battler.odds.unfinished')}</dt>
              <dd>{rate(odds.unfinishedPercent)}</dd>
            </div>
          )}
          <div>
            <dt>{t('battler.odds.rounds')}</dt>
            <dd>
              {number(odds.averageRounds, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
            </dd>
          </div>
        </dl>
      </div>
      <p className="battle-odds-note muted">
        {t('battler.odds.note', {
          runs: number(PRACTICE_ODDS_RUNS),
          round: number(PRACTICE_ODDS_ROUND_LIMIT),
        })}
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
  const { t } = useTranslation();
  const won = fight.scene.passageId === 'victory';
  const totals = summarizeGauntletFight(stage.totals, fight);
  const canContinue = won && totals.wins < GAUNTLET_FIGHTS;
  return (
    <>
      <h2 id="battle-result-title">
        <Trans
          i18nKey={won ? 'battler.result.defeated' : 'battler.result.defeatedBy'}
          values={{ name: enemy.name }}
          components={{ content: CONTENT }}
        />
      </h2>
      <p>{t('battler.result.health', { hp: fight.stats.hp })}</p>
      {canContinue ? (
        <div>
          <h3>{t('battler.gauntlet.chooseReward')}</h3>
          <div className="toolbar-actions">
            {GAUNTLET_REWARDS.map(({ id }) => (
              <button
                key={id}
                onClick={() => stage.onReward(totals, applyGauntletReward(fight, id))}
              >
                {gauntletRewardLabel(t, id)}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <>
          <dl className="battle-stats">
            <div>
              <dt>{t('battler.gauntlet.fightsWon')}</dt>
              <dd>
                {t('battler.gauntlet.fightsWonValue', {
                  wins: totals.wins,
                  total: GAUNTLET_FIGHTS,
                })}
              </dd>
            </div>
            <div>
              <dt>{t('battler.gauntlet.rounds')}</dt>
              <dd>{totals.rounds}</dd>
            </div>
            <div>
              <dt>{t('battler.gauntlet.damageDealt')}</dt>
              <dd>{totals.damageDealt}</dd>
            </div>
            <div>
              <dt>{t('battler.gauntlet.damageTaken')}</dt>
              <dd>{totals.damageTaken}</dd>
            </div>
          </dl>
          {newBest && (
            <p>
              <strong>{t('battler.gauntlet.newBest')}</strong>
            </p>
          )}
          <p>{bestRunSummary(t, stage.best)}</p>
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
  const { t } = useTranslation();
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
      setMessage(t('battler.seed.copied'));
    } catch {
      setMessage(t('battler.seed.copyFailed'));
    }
  }

  return (
    <div className="toolbar-actions">
      <span className="muted">{t('battler.seed.label', { seed })}</span>
      <button type="button" className="ghost" onClick={copyLink}>
        {t('battler.seed.copy')}
      </button>
      {message && <span role="status">{message}</span>}
    </div>
  );
}

/** Shows statistics about a finished practice fight, such as hit rate and damage dealt. */
function FightStats({ report }: { report: CombatReport }) {
  const { t } = useTranslation();
  const { number, percent } = useFormatters();
  const stats = summarizeFight(report);
  const noAttacks = t('battler.stats.noAttacks');
  const hitRate = stats.attacks
    ? t('battler.stats.hitRateValue', {
        percent: percent(stats.hits / stats.attacks, { maximumFractionDigits: 0 }),
        hits: number(stats.hits),
        attacks: number(stats.attacks),
      })
    : noAttacks;
  const rows = [
    ['rounds', number(stats.rounds)],
    ['hitRate', hitRate],
    ['damageDealt', number(stats.damageDealt)],
    ['damageTaken', number(stats.damageTaken)],
    ['playerCrits', number(stats.playerCrits)],
    ['enemyCrits', number(stats.enemyCrits)],
    ['playerFumbles', number(stats.playerFumbles)],
    ['enemyFumbles', number(stats.enemyFumbles)],
    ['bestRoll', stats.bestRoll === null ? noAttacks : number(stats.bestRoll)],
    ['worstRoll', stats.worstRoll === null ? noAttacks : number(stats.worstRoll)],
    ['healingItemsUsed', number(stats.healingItemsUsed)],
  ] as const;
  return (
    <section className="fight-stats" aria-labelledby="fight-stats-title">
      <h3 id="fight-stats-title">{t('battler.stats.title')}</h3>
      <dl>
        {rows.map(([key, value]) => (
          <div key={key}>
            <dt>{t(`battler.stats.${key}`)}</dt>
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
  const { t } = useTranslation();
  const { list } = useFormatters();
  const isGauntlet = !!gauntlet;
  const book = useMemo(
    () =>
      isGauntlet ? gauntletBook(enemy) : practiceBook(source, enemy.id, enemy, { companions }),
    [source, enemy, companions, isGauntlet],
  );
  const opponentName = companions?.length
    ? list(
        [enemy, ...companions].map(({ name }) => name),
        { type: 'unit', style: 'short' },
      )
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
          ? t('battler.battle.gauntletVictory')
          : t('battler.battle.fightWon')
        : t('battler.battle.victory')
      : outcome === 'fled'
        ? t('battler.battle.escaped')
        : outcome === 'defeat'
          ? gauntlet
            ? t('battler.battle.gauntletDefeat')
            : t('battler.battle.defeat')
          : gauntlet
            ? t('battler.battle.gauntletFight', {
                fight: gauntlet.totals.wins + 1,
                total: GAUNTLET_FIGHTS,
              })
            : t('battler.battle.practice');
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
      setError(t('engine.notices.actionFailed', { reason: errorText(t, cause) }));
    }
  }

  return (
    <main className="battle-screen">
      <header className="battle-screen-header">
        <a href="#/battler" className="button ghost">
          {t('battler.nav.back')}
        </a>
        <h1 ref={heading} tabIndex={-1}>
          {title}
        </h1>
        <p className="muted">
          <Trans
            i18nKey={originName ? 'battler.battle.versusOrigin' : 'battler.battle.versus'}
            values={{ player: fight.player.name, origin: originName, opponent: opponentName }}
            components={{ content: CONTENT }}
          />
        </p>
        {practice && seed !== undefined && (
          <PracticeSeed key={seed} seed={seed} query={practice.query} />
        )}
        {!!companions?.length && <p className="muted">{t('battler.battle.soloOdds')}</p>}
        {gauntlet && fight.combat && odds && (
          <details>
            <summary>{t('battler.battle.oddsAtStart')}</summary>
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
          {t('battler.record.saveError')}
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
                  <Trans
                    i18nKey={
                      outcome === 'victory'
                        ? 'battler.result.defeated'
                        : outcome === 'fled'
                          ? 'battler.result.escaped'
                          : 'battler.result.defeatedBy'
                    }
                    values={{ name: opponentName }}
                    components={{ content: CONTENT }}
                  />
                </h2>
                <p>{t('battler.result.health', { hp: fight.stats.hp })}</p>
                {fight.scene.combatReport && <FightStats report={fight.scene.combatReport} />}
                <div className="toolbar-actions">
                  {seed !== undefined && (
                    <>
                      <button onClick={() => rematch(seed)}>{t('battler.result.rematch')}</button>
                      <button
                        onClick={() => {
                          const nextSeed = randomSeed();
                          rematch(nextSeed === seed ? (seed + 1) >>> 0 : nextSeed);
                        }}
                      >
                        {t('battler.result.newDice')}
                      </button>
                    </>
                  )}
                  <a href="#/battler" className="button ghost">
                    {t('battler.result.changeSetup')}
                  </a>
                </div>
                <p className="muted">{t('battler.result.rematchNote')}</p>
                <CombatLog state={fight} />
              </>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
