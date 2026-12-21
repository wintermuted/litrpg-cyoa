import { useEffect, useMemo, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { MAX_ENEMY_LEVEL, type BookDef, type StockEnemy } from '@litrpg-cyoa/engine';
import { useFormatters } from '../i18n/formatters';
import { describeAffinities } from '../i18n/gameTerms';
import {
  BALANCE_FLAG_KEYS,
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
  const { t } = useTranslation();
  const { locale, number, percent } = useFormatters();
  const [storyLevel, setStoryLevel] = useState<number>();
  const groups = useMemo(
    () => balanceGroups(books, stockEnemies, storyLevel, t),
    [books, stockEnemies, storyLevel, t],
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
    heading.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    document.title = t('battler.title.lab');
  }, [t]);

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

  const content = <span lang="en" translate="no" />;
  return (
    <main className="battler">
      <header className="hero">
        <div className="toolbar-actions">
          <a href="#/battler">{t('battler.nav.back')}</a>
          <a href="#/battler/editor">{t('battler.nav.editor')}</a>
        </div>
        <h1 ref={heading} tabIndex={-1}>
          {t('battler.lab.title')}
        </h1>
        <p>{t('battler.lab.intro')}</p>
        <p>
          {t('battler.lab.method', {
            runs: number(LAB_RUNS),
            rounds: number(PRACTICE_ODDS_ROUND_LIMIT),
            easy: percent(EASY_WIN_PERCENT / 100),
            impossible: percent(IMPOSSIBLE_WIN_PERCENT / 100),
          })}
        </p>
      </header>
      {groups.map((group, index) => (
        <section key={group.id}>
          {index === 1 && hasScalableStoryEnemies && (
            <label className="battler-origin">
              {t('battler.lab.storyLevel')}
              <select
                value={storyLevel ?? ''}
                onChange={(event) =>
                  setStoryLevel(event.target.value ? Number(event.target.value) : undefined)
                }
              >
                <option value="">{t('battler.lab.authoredLevels')}</option>
                {Array.from({ length: MAX_ENEMY_LEVEL }, (_, i) => i + 1).map((level) => (
                  <option key={level} value={level}>
                    {number(level)}
                  </option>
                ))}
              </select>
              <small className="muted">{t('battler.lab.inlineNote')}</small>
            </label>
          )}
          <h2 {...(group.contentTitle && { lang: 'en', translate: 'no' })}>{group.title}</h2>
          {group.rows.length ? (
            <div
              className="balance-grid"
              role="region"
              aria-label={t('battler.lab.matchups', { group: group.title })}
              tabIndex={0}
            >
              <table aria-label={t('battler.lab.matchups', { group: group.title })}>
                <thead>
                  <tr>
                    <th scope="col">{t('battler.lab.opponent')}</th>
                    {group.columns.map((column, i) => (
                      <th
                        key={i}
                        scope="col"
                        {...(group.contentColumns && { lang: 'en', translate: 'no' })}
                      >
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {group.rows.map((row) => {
                    const enemy = row.matchups[0].enemy;
                    const affinities = describeAffinities(t, enemy, locale);
                    return (
                      <tr key={row.id}>
                        <th scope="row">
                          {enemy.stockId ? (
                            <Trans
                              i18nKey="battler.lab.rowLevel"
                              values={{ name: row.name, level: number(enemy.level ?? 1) }}
                              components={{ content }}
                            />
                          ) : (
                            <span lang="en" translate="no">
                              {row.name}
                            </span>
                          )}
                          {affinities && (
                            <small className="muted balance-affinities">{affinities}</small>
                          )}
                        </th>
                        {row.matchups.map(({ href }, i) => {
                          const result = results?.[href];
                          const flag = result && balanceFlag(result.winPercent);
                          return (
                            <td key={href} data-balance={flag}>
                              <a href={href}>
                                <span className="visually-hidden">
                                  {t('battler.lab.cellLabel', {
                                    name: row.name,
                                    column: group.columns[i],
                                  })}{' '}
                                </span>
                                {result ? (
                                  <>
                                    <strong>
                                      {t('battler.lab.wins', {
                                        percent: percent(result.winPercent / 100, {
                                          maximumFractionDigits: 1,
                                        }),
                                      })}
                                    </strong>
                                    <span>
                                      {t('battler.lab.rounds', {
                                        rounds: number(result.averageRounds, {
                                          minimumFractionDigits: 1,
                                          maximumFractionDigits: 1,
                                        }),
                                      })}
                                    </span>
                                    {flag && <span>{t(BALANCE_FLAG_KEYS[flag])}</span>}
                                  </>
                                ) : (
                                  t('battler.lab.calculating')
                                )}
                                <span className="visually-hidden">{t('battler.lab.open')}</span>
                              </a>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p>{t('battler.lab.noStock')}</p>
          )}
        </section>
      ))}
    </main>
  );
}
