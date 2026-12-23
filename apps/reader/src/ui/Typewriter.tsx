import { useEffect, useLayoutEffect, useRef } from 'react';
import { CONTENT_ATTRIBUTES } from './content';

/** The speed at which {@link Typewriter} reveals text, in characters per second. */
export const CHARS_PER_SECOND = 80;

/** A text node of the passage and the full text it shows once revealed. */
type Run = {
  /** The text node whose content is revealed. */
  node: Text;
  /** The node's full text from the author HTML. */
  text: string;
};

/**
 * Returns the total characters revealed after `elapsedMs` milliseconds, never exceeding `total`.
 * Defaults to {@link CHARS_PER_SECOND} when `cps` is left out.
 */
export function revealedCount(elapsedMs: number, total: number, cps = CHARS_PER_SECOND) {
  return Math.min(total, Math.max(0, Math.floor((elapsedMs * cps) / 1000)));
}

/**
 * Writes the first `count` characters across text runs in document order, and empties the rest.
 * Only touches nodes whose text changes.
 */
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
 * Shows author HTML and reveals its text character by character, keeping the markup
 * intact. Screen readers get the full passage immediately via a hidden copy. Clicking the
 * passage shows all of it at once. The reveal restarts when `html` changes. The passage is
 * marked as English, which stories are written in, whatever language the reader shows.
 */
export function Typewriter({
  html,
  skip,
  onDone,
}: {
  /** The passage HTML to show. It is trusted and inserted without sanitizing. */
  html: string;
  /** Whether to show the whole passage at once. Changing it to `true` finishes the reveal. */
  skip: boolean;
  /** Called once per `html` when the whole passage is shown, by the reveal, a click or `skip`. */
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
      <div
        className="visually-hidden"
        {...CONTENT_ATTRIBUTES}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      <article
        ref={ref}
        className="passage"
        {...CONTENT_ATTRIBUTES}
        aria-hidden="true"
        onClick={() => finishRef.current()}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </>
  );
}
