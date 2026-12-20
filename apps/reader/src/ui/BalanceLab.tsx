import { useEffect, useMemo, useRef, useState } from 'react';
import {
  describeAffinities,
  MAX_ENEMY_LEVEL,
  type BookDef,
  type StockEnemy,
} from '@litrpg-cyoa/engine';
import {
  balanceFlag,
  balanceGroups,
  EASY_WIN_PERCENT,
  IMPOSSIBLE_WIN_PERCENT,
  LAB_RUNS,
  measureMatchup,
} from './balanceMatchups';
import { PRACTICE_ODDS_ROUND_LIMIT } from './practiceBattle';

/**
 * Shows the estimated win rate of every practice matchup: each stock enemy at every level and
 * each story enemy against every origin of its book. Results fill in one matchup at a time.
 */
export function BalanceLab({
  books,
  stockEnemies,
}: {
  /** The books whose enemies and origins to compare. Books with no enemies are skipped. */
  books: readonly BookDef[];
  /** The stock bestiary, measured at every level and used to rescale stock-based story enemies. */
  stockEnemies: readonly StockEnemy[];
}) {
  const [storyLevel, setStoryLevel] = useState<number>();
  const groups = useMemo(
    () => balanceGroups(books, stockEnemies, storyLevel),
    [books, stockEnemies, storyLevel],
  );
  const hasScalableStoryEnemies = books.some((book) =>
    book.enemies.some((enemy) => stockEnemies.some((stock) => stock.id === enemy.stockId)),
  );
  const [progress, setProgress] = useState<{
    groups: typeof groups;
    results: Record<string, ReturnType<typeof measureMatchup>>;
  }>();
  const results = progress?.groups === groups ? progress.results : undefined;
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.title = 'Balance lab · Lit RPG Adventures';
    heading.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const matchups = groups.flatMap((group) => group.rows.flatMap((row) => row.matchups));
    let timer: ReturnType<typeof setTimeout> | undefined;
    let index = 0;

    // Yield to the browser between matchups, including while the tables scroll.
    function measureNext() {
      const matchup = matchups[index++];
      const result = measureMatchup(matchup);
      setProgress((previous) => ({
        groups,
        results: {
          ...(previous?.groups === groups ? previous.results : undefined),
          [matchup.href]: result,
        },
      }));
      if (index < matchups.length) timer = setTimeout(measureNext, 0);
    }

    if (matchups.length) timer = setTimeout(measureNext, 0);
    return () => clearTimeout(timer);
  }, [groups]);

  return (
    <main className="battler">
      <header className="hero">
        <div className="toolbar-actions">
          <a href="#/battler">Back to Battler</a>
          <a href="#/battler/editor">Live enemy editor</a>
        </div>
        <h1 ref={heading} tabIndex={-1}>
          Balance lab
        </h1>
        <p>
          Compare fresh practice matchups. Open any result to try that exact opponent and character.
        </p>
        <p>
          Each matchup uses {LAB_RUNS} seeded fights, attacking every round without skills, items or
          fleeing. Fights still going at {PRACTICE_ODDS_ROUND_LIMIT} rounds count toward average
          rounds, but not as wins. Flags are estimates: too easy at {EASY_WIN_PERCENT}% wins or
          more, near-impossible at {IMPOSSIBLE_WIN_PERCENT}% or less.
        </p>
      </header>
      {groups.map((group, index) => (
        <section key={group.id}>
          {index === 1 && hasScalableStoryEnemies && (
            <label className="battler-origin">
              Story opponent level
              <select
                value={storyLevel ?? ''}
                onChange={(event) =>
                  setStoryLevel(event.target.value ? Number(event.target.value) : undefined)
                }
              >
                <option value="">Authored levels</option>
                {Array.from({ length: MAX_ENEMY_LEVEL }, (_, i) => i + 1).map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
              <small className="muted">Inline enemies keep their authored stats.</small>
            </label>
          )}
          <h2>{group.title}</h2>
          {group.rows.length ? (
            <div
              className="balance-grid"
              role="region"
              aria-label={`${group.title} matchups`}
              // Keyboard users focus the scrollable grid to scroll it.
              // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
              tabIndex={0}
            >
              <table aria-label={`${group.title} matchups`}>
                <thead>
                  <tr>
                    <th scope="col">Opponent</th>
                    {group.columns.map((column, i) => (
                      <th key={i} scope="col">
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {group.rows.map((row) => (
                    <tr key={row.id}>
                      <th scope="row">
                        {row.name}
                        {row.matchups[0].enemy.stockId && ` · Level ${row.matchups[0].enemy.level}`}
                        {describeAffinities(row.matchups[0].enemy) && (
                          <small className="muted balance-affinities">
                            {describeAffinities(row.matchups[0].enemy)}
                          </small>
                        )}
                      </th>
                      {row.matchups.map(({ href }, i) => {
                        const result = results?.[href];
                        const flag = result && balanceFlag(result.winPercent);
                        const rounds = result?.averageRounds.toFixed(1);
                        return (
                          <td key={href} data-balance={flag}>
                            <a href={href}>
                              <span className="visually-hidden">
                                {`${row.name}, ${group.columns[i]}: `}
                              </span>
                              {result ? (
                                <>
                                  <strong>{result.winPercent}% wins</strong>
                                  <span>{rounds} avg rounds</span>
                                  {flag && <span>{flag}</span>}
                                </>
                              ) : (
                                'Calculating…'
                              )}
                              <span className="visually-hidden">. Open practice fight.</span>
                            </a>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>No stock opponents.</p>
          )}
        </section>
      ))}
    </main>
  );
}
