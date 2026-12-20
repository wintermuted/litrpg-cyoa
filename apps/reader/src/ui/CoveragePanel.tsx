import { useEffect, useRef, useState } from 'react';
import { coverageSteps, type BookDef, type CoverageReport } from '@litrpg-cyoa/engine';

/**
 * Shows an author's soft-lock and coverage checker for a book and its report: the soft-locks it
 * witnessed, the endings it didn't reach and the choices it never unlocked. The check runs in
 * small steps so the page stays responsive, and doesn't change the current run or saves. A check
 * in progress is abandoned when the book changes.
 */
export function CoveragePanel({ book }: { book: BookDef }) {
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
        setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      if (generation.current === current) setProgress(undefined);
    }
  };
  const location = (id: string) => {
    const passage = book.passages[id];
    return `${id} (${passage.file}:${passage.line})`;
  };
  return (
    <details>
      <summary>Soft-lock and coverage checker</summary>
      <p className="muted">
        Starts fresh runs for every origin. Samples seeded, minimum and maximum check/combat rolls,
        gear and level-up moves. Does not change your run or saves. Uncovered does not mean
        impossible: bounded sampling can miss valid routes.
      </p>
      <button type="button" disabled={progress !== undefined} onClick={() => void run()}>
        {progress !== undefined ? `Exploring (${progress} states)...` : 'Check book coverage'}
      </button>
      {error && <p role="alert">Coverage failed: {error}</p>}
      {report && (
        <div aria-live="polite">
          <p>
            Explored {report.explored} states; reached {report.reachedPassages.length}/
            {Object.keys(book.passages).length} passages and {report.reachedEndings.length}/
            {book.endings?.length ?? 0} named endings.
            {report.limited ? ' State/depth limit reached.' : ' Sample exploration finished.'} This
            is not a proof of reachability or safety for all dice outcomes.
          </p>
          <h4>Witnessed soft-locks ({report.softLocks.length})</h4>
          {report.softLocks.length === 0 && <p>No soft-locks witnessed in sampled runs.</p>}
          {report.softLocks.map((lock) => (
            <details key={`${lock.passage}:${lock.origin}`}>
              <summary>
                {location(lock.passage)} — {lock.origin ?? 'default origin'}, seed {lock.seed}
              </summary>
              <ol>
                {lock.moves.map((move, index) => (
                  <li key={index}>{move}</li>
                ))}
              </ol>
              <p>No available exit or immediate gear remedy. Review this state in playtest mode.</p>
            </details>
          ))}
          <h4>Endings not reached ({report.uncoveredEndings.length})</h4>
          <ul>
            {report.uncoveredEndings.map((id) => (
              <li key={id}>{location(id)}</li>
            ))}
          </ul>
          <h4>Choices never unlocked in sample ({report.uncoveredChoices.length})</h4>
          <ul>
            {report.uncoveredChoices.map((choice, index) => (
              <li key={index}>
                {location(choice.passage)}: {choice.text} → {choice.target}
              </li>
            ))}
          </ul>
        </div>
      )}
    </details>
  );
}
