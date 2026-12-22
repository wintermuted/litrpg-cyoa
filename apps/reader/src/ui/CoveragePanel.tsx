import { useEffect, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useFormatters } from '../i18n/formatters';
import { engineErrorText } from '../i18n/engineMessages';
import { DirectionGlyph } from './DirectionGlyph';
import { coverageSteps, type BookDef, type CoverageReport } from '@litrpg-cyoa/engine';

/**
 * Shows an author's soft-lock and coverage checker for a book and its report: the soft-locks it
 * witnessed, the endings it didn't reach and the choices it never unlocked. The check runs in
 * small steps so the page stays responsive, and doesn't change the current run or saves. A check
 * in progress is abandoned when the book changes.
 */
export function CoveragePanel({ book }: { book: BookDef }) {
  const { t } = useTranslation();
  const { number } = useFormatters();
  const [report, setReport] = useState<CoverageReport>();
  const [progress, setProgress] = useState<number>();
  const [error, setError] = useState<string>();
  const generation = useRef(0);
  useEffect(
    () => () => {
      generation.current++;
    },
    [book],
  );
  const run = async () => {
    const current = ++generation.current;
    setReport(undefined);
    setError(undefined);
    setProgress(0);
    try {
      const steps = coverageSteps(book);
      let step = steps.next();
      while (!step.done) {
        setProgress(step.value);
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (generation.current !== current) return;
        step = steps.next();
      }
      if (generation.current === current) setReport(step.value);
    } catch (cause) {
      if (generation.current === current)
        setError(
          engineErrorText(t, cause) ?? (cause instanceof Error ? cause.message : String(cause)),
        );
    } finally {
      if (generation.current === current) setProgress(undefined);
    }
  };
  const location = (id: string) => {
    const passage = book.passages[id];
    return `${id} (${passage.file}:${passage.line})`;
  };
  // English content is isolated as left-to-right text, so in a right-to-left language it keeps its
  // own order and the parts around it follow the reader's direction.
  const content = <span lang="en" dir="ltr" translate="no" />;
  const arrow = <DirectionGlyph label={t('battler.coverage.leadsTo')} />;
  return (
    <details>
      <summary>{t('battler.coverage.title')}</summary>
      <p className="muted">{t('battler.coverage.intro')}</p>
      <button type="button" disabled={progress !== undefined} onClick={() => void run()}>
        {progress !== undefined
          ? t('battler.coverage.exploring', { count: progress, states: number(progress) })
          : t('battler.coverage.check')}
      </button>
      {error && <p role="alert">{t('battler.coverage.failed', { error })}</p>}
      {report && (
        <div aria-live="polite">
          <p>
            {t(report.limited ? 'battler.coverage.summaryLimited' : 'battler.coverage.summary', {
              count: report.explored,
              explored: number(report.explored),
              passages: number(report.reachedPassages.length),
              totalPassages: number(Object.keys(book.passages).length),
              endings: number(report.reachedEndings.length),
              totalEndings: number(book.endings?.length ?? 0),
            })}
          </p>
          <h4>{t('battler.coverage.softLocks', { total: number(report.softLocks.length) })}</h4>
          {report.softLocks.length === 0 && <p>{t('battler.coverage.noSoftLocks')}</p>}
          {report.softLocks.map((lock) => (
            <details key={`${lock.passage}:${lock.origin}`}>
              <summary>
                <Trans
                  i18nKey={
                    lock.origin ? 'battler.coverage.softLock' : 'battler.coverage.softLockDefault'
                  }
                  values={{
                    location: location(lock.passage),
                    origin: lock.origin,
                    seed: lock.seed,
                  }}
                  components={{ content }}
                />
              </summary>
              <ol lang="en" translate="no">
                {lock.moves.map((move, index) => (
                  <li key={index}>{move}</li>
                ))}
              </ol>
              <p>{t('battler.coverage.softLockHelp')}</p>
            </details>
          ))}
          <h4>
            {t('battler.coverage.endings', { total: number(report.uncoveredEndings.length) })}
          </h4>
          <ul lang="en" translate="no">
            {report.uncoveredEndings.map((id) => (
              <li key={id}>{location(id)}</li>
            ))}
          </ul>
          <h4>
            {t('battler.coverage.choices', { total: number(report.uncoveredChoices.length) })}
          </h4>
          <ul>
            {report.uncoveredChoices.map((choice, index) => (
              <li key={index}>
                <Trans
                  i18nKey="battler.coverage.choice"
                  values={{
                    location: location(choice.passage),
                    text: choice.text,
                    target: choice.target,
                  }}
                  components={{ content, arrow }}
                />
              </li>
            ))}
          </ul>
        </div>
      )}
    </details>
  );
}
