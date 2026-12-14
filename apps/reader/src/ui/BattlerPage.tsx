import { useEffect, useMemo, useRef, useState } from 'react';
import {
  combatAction,
  effectiveStat,
  formatEnemyDamage,
  isEnemyLevel,
  MAX_ENEMY_LEVEL,
  newGame,
  scaleEnemy,
  type BookDef,
  type CombatAction,
  type EnemyDef,
  type StockEnemy,
} from '@litrpg-cyoa/engine';
import type { AudioPlayer } from '../audio/player';
import { deriveCues, musicFor } from '../audio/cues';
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

const NO_STOCK_ENEMIES: readonly StockEnemy[] = [];

export function BattlerPage({
  books,
  stockEnemies = NO_STOCK_ENEMIES,
  audio,
  battleParams,
}: {
  books: BookDef[];
  stockEnemies?: readonly StockEnemy[];
  audio?: AudioPlayer;
  battleParams?: URLSearchParams;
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
  const [selected, setSelected] = useState(() => Math.max(0, battleIndex));
  const [origin, setOrigin] = useState(() => (validOrigin ? (battleOrigin ?? '') : ''));
  const [level, setLevel] = useState(() => (battleEntry?.stock && validLevel ? battleLevel : 1));
  const entry = entries[selected];
  const setupEnemy = useMemo(
    () => (entry?.stock && level !== 1 ? scaleEnemy(entry.stock, level) : entry?.enemy),
    [entry, level],
  );
  const inBattle = battleParams !== undefined;
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.title = `${inBattle ? 'Practice battle' : 'Battler'} · Lit RPG Adventures`;
    heading.current?.focus({ preventScroll: true });
  }, [inBattle]);

  if (inBattle) {
    return battleEntry && validOrigin && validLevel ? (
      <BattleScreen
        key={`${battleEntry.stock ? 'stock' : 'book'}:${battleEntry.book.slug}:${battleEntry.enemy.id}:${battleOrigin ?? ''}:${battleLevel}`}
        source={battleEntry.book}
        enemy={battleEntry.stock ? scaleEnemy(battleEntry.stock, battleLevel) : battleEntry.enemy}
        origin={battleOrigin}
        audio={audio}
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
          Meet the bestiary. Pick a monster, choose your origin, and practice a fight. Every battle
          starts fresh. Your adventures and saves stay untouched.
        </p>
      </header>
      {!entry || !setupEnemy ? (
        <section className="empty">
          <h2>The bestiary is empty</h2>
          <p>Monsters will appear here when a book includes enemies.</p>
          <a href="#/">Back to the library</a>
        </section>
      ) : (
        <div className="battler-layout">
          <section className="bestiary" aria-labelledby="bestiary-heading">
            <h2 id="bestiary-heading">
              Bestiary <span className="muted">({entries.length})</span>
            </h2>
            <p className="muted">
              Choose a story opponent or a stock enemy with an adjustable level.
            </p>
            <fieldset>
              <legend className="visually-hidden">Choose a monster</legend>
              <ul className="bestiary-list">
                {entries.map(({ book, enemy, stock }, index) => (
                  <li key={stock ? `stock:${stock.id}` : `book:${book.slug}:${enemy.id}`}>
                    <button
                      className="ghost bestiary-monster"
                      aria-pressed={selected === index}
                      onClick={() => {
                        setSelected(index);
                        if (book !== entry.book) setOrigin('');
                        if (index !== selected) setLevel(1);
                      }}
                    >
                      {enemy.portrait && (
                        <img
                          src={`${import.meta.env.BASE_URL}${enemy.portrait}`}
                          alt=""
                          width={64}
                          height={64}
                        />
                      )}
                      <span>
                        <strong>{enemy.name}</strong>
                        <span className="muted">{book.title}</span>
                        <span>
                          {stock
                            ? `Levels 1–${MAX_ENEMY_LEVEL}`
                            : `${enemy.level ? `Level ${enemy.level} · ` : ''}${enemy.hp} HP · ${enemy.attack} attack · ${enemy.defense} defense · ${formatEnemyDamage(enemy.damage)} damage`}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </fieldset>
          </section>
          <section aria-labelledby="setup-heading">
            <h2 id="setup-heading">Battle setup</h2>
            {!!entry.book.origins?.length && (
              <label className="battler-origin">
                Character origin
                <select value={origin} onChange={(event) => setOrigin(event.target.value)}>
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
                <select value={level} onChange={(event) => setLevel(Number(event.target.value))}>
                  {Array.from({ length: MAX_ENEMY_LEVEL }, (_, index) => index + 1).map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <BattleSetup
              source={entry.book}
              enemy={setupEnemy}
              origin={origin}
              stock={!!entry.stock}
            />
          </section>
        </div>
      )}
    </main>
  );
}

export function BattleSetup({
  source,
  enemy,
  origin,
  stock,
}: {
  source: BookDef;
  enemy: EnemyDef;
  origin: string;
  stock: boolean;
}) {
  const book = useMemo(() => practiceBook(source, enemy.id, enemy), [source, enemy]);
  const preview = useMemo(() => newGame(book, 1, origin || undefined), [book, origin]);
  const odds = useMemo(() => estimatePracticeOdds(book, origin || undefined), [book, origin]);
  const params = new URLSearchParams(
    stock
      ? { stock: enemy.id, level: String(enemy.level) }
      : { book: source.slug, enemy: enemy.id },
  );
  if (origin) params.set('origin', origin);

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
            .filter((item) => preview.inventory[item.id] > 0)
            .map((item) => `${item.name} (${preview.inventory[item.id]})`)
            .join(', ') || 'None'}
        </p>
      </section>
      <section className="battle-ready">
        <h3>Ready to face {enemy.name}?</h3>
        <p className="muted">
          {enemy.level !== undefined && `Level ${enemy.level} · `}
          {enemy.hp} HP · Attack +{enemy.attack} · Defense {enemy.defense} · Damage{' '}
          {formatEnemyDamage(enemy.damage)} · Escape difficulty {enemy.fleeDc}
        </p>
        <a className="button" href={`#/battler/fight?${params}`}>
          Battle {enemy.name}
        </a>
        <div className="battle-odds" aria-live="polite" aria-atomic="true">
          <h4>Estimated battle odds</h4>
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
          Based on {PRACTICE_ODDS_RUNS} simulated fights, attacking every round without items or
          fleeing. Fights still going at round {PRACTICE_ODDS_ROUND_LIMIT} count as unfinished.
        </p>
      </section>
    </>
  );
}

function BattleScreen({
  source,
  enemy,
  origin,
  audio,
}: {
  source: BookDef;
  enemy: EnemyDef;
  origin?: string;
  audio?: AudioPlayer;
}) {
  const book = useMemo(() => practiceBook(source, enemy.id, enemy), [source, enemy]);
  const [fight, setFight] = useState(() => newGame(book, undefined, origin));
  const [error, setError] = useState<string>();
  const heading = useRef<HTMLHeadingElement>(null);
  const originName = source.origins?.find((option) => option.id === origin)?.name;
  const finale = useCombatFinale(book, fight);
  const outcome = fight.combat || finale ? undefined : fight.scene.passageId;
  const title =
    outcome === 'victory'
      ? 'Victory'
      : outcome === 'fled'
        ? 'Escaped'
        : outcome === 'defeat'
          ? 'Defeat'
          : 'Practice battle';
  const track = fight.combat ? musicFor(book, fight) : null;

  useEffect(() => {
    audio?.setMusic(track);
    return () => audio?.setMusic(null);
  }, [audio, track]);
  useEffect(() => {
    heading.current?.focus();
  }, [title]);

  function act(action: CombatAction) {
    try {
      const next = combatAction(book, fight, action);
      audio?.play(deriveCues(fight, next, { kind: 'combat', action: action.kind }));
      setFight(next);
      setError(undefined);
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
      </header>
      {error && (
        <p className="notice" role="alert">
          {error}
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
            <h2 id="battle-result-title">
              {outcome === 'victory'
                ? `You defeated ${enemy.name}`
                : outcome === 'fled'
                  ? `You escaped from ${enemy.name}`
                  : `${enemy.name} defeated you`}
            </h2>
            <p>Your remaining health: {fight.stats.hp}.</p>
            <div className="toolbar-actions">
              <button
                onClick={() => {
                  setFight(newGame(book, undefined, origin));
                  setError(undefined);
                }}
              >
                Rematch
              </button>
              <a href="#/battler" className="button ghost">
                Change setup
              </a>
            </div>
            <p className="muted">Rematches restore your starting health and inventory.</p>
            <CombatLog state={fight} />
          </section>
        </div>
      )}
    </main>
  );
}
