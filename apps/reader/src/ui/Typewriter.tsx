import { useEffect, useLayoutEffect, useRef } from 'react';

export const CHARS_PER_SECOND = 80;

type Run = { node: Text; text: string };

/** Total characters revealed after `elapsedMs`, never exceeding `total`. */
export function revealedCount(elapsedMs: number, total: number, cps = CHARS_PER_SECOND) {
  return Math.min(total, Math.max(0, Math.floor((elapsedMs * cps) / 1000)));
}

/** Writes the first `count` characters across text runs in document order. */
export function applyReveal(runs: Run[], count: number) {
  let left = count;
  for (const run of runs) {
    const take = Math.min(left, run.text.length);
    const next = run.text.slice(0, take);
    if (run.node.data !== next) run.node.data = next;
    left -= take;
  }
}

/**
 * Renders author HTML and reveals its text character by character, keeping the markup
 * intact. Screen readers get the full passage immediately via a hidden copy.
 */
export function Typewriter({
  html,
  skip,
  onDone,
}: {
  html: string;
  skip: boolean;
  onDone: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const finishRef = useRef<() => void>(() => {});
  const onDoneRef = useRef(onDone);

  useLayoutEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const runs: Run[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      runs.push({ node, text: node.data });
    }
    const total = runs.reduce((sum, run) => sum + run.text.length, 0);
    let finished = false;
    let frame = 0;
    let start: number | undefined;

    const finish = () => {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(frame);
      applyReveal(runs, total);
      onDoneRef.current();
    };
    const tick = (now: number) => {
      start ??= now;
      const shown = revealedCount(now - start, total);
      applyReveal(runs, shown);
      if (shown >= total) finish();
      else frame = requestAnimationFrame(tick);
    };

    applyReveal(runs, 0);
    finishRef.current = finish;
    frame = requestAnimationFrame(tick);
    return () => {
      finished = true;
      cancelAnimationFrame(frame);
      // Restore the full text so a re-run (or React strict mode) starts from the source.
      applyReveal(runs, total);
    };
  }, [html]);

  useEffect(() => {
    if (skip) finishRef.current();
  }, [skip]);

  return (
    <>
      <div className="visually-hidden" dangerouslySetInnerHTML={{ __html: html }} />
      <article
        ref={ref}
        className="passage"
        aria-hidden="true"
        onClick={() => finishRef.current()}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </>
  );
}
