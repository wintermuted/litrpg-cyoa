import { useEffect, useRef, useState } from 'react';
import type { BookDef, GameState } from '@litrpg-cyoa/engine';
import { runLink, validateSeededRun, type SeededRunInput } from './seededRuns';
import { FooterPopover } from './FooterPopover';

export function RunIdentity({
  book,
  state,
  onEnterSeed,
}: {
  book: BookDef;
  state: GameState;
  onEnterSeed: () => void;
}) {
  const [message, setMessage] = useState('');
  const link = runLink(book, state, window.location.href);
  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setMessage('Run link copied. Replay the same choices for the same rolls.');
    } catch {
      setMessage('Could not copy the link. Select and copy the run link below.');
    }
  };
  const originName =
    book.origins?.find((origin) => origin.id === state.player.origin)?.name ??
    'Default (no origin)';
  return (
    <FooterPopover
      id="run-identity"
      title="Run"
      status={`Seed ${state.runSeed ?? 'unavailable'} · ${originName}`}
      label="Run seed and sharing"
      className="run-identity"
    >
      <p>
        <strong>Seed:</strong> {state.runSeed ?? 'Unavailable for this older save'}
        {' · '}
        <strong>Origin:</strong> {originName}
      </p>
      <div className="toolbar-actions">
        <button className="ghost" disabled={!link} onClick={copy}>
          Copy run link
        </button>
        <button
          className="ghost"
          popovertarget="run-identity"
          popovertargetaction="hide"
          onClick={onEnterSeed}
        >
          Start from seed
        </button>
      </div>
      {message && (
        <div role="status">
          <p>{message}</p>
          {link && (
            <label>
              Run link
              <input readOnly value={link} onFocus={(event) => event.target.select()} />
            </label>
          )}
        </div>
      )}
    </FooterPopover>
  );
}

export function SeededRunForm({
  book,
  input,
  onStart,
  onCancel,
}: {
  book: BookDef;
  input: SeededRunInput;
  onStart: (seed: number, origin?: string) => void;
  onCancel: () => void;
}) {
  const [seed, setSeed] = useState(input.kind === 'valid' ? String(input.run.seed) : '');
  const [origin, setOrigin] = useState(input.kind === 'valid' ? (input.run.origin ?? '') : '');
  const [error, setError] = useState(input.kind === 'invalid' ? input.error : '');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <form
      className="seeded-run"
      aria-label="Start a seeded run"
      onSubmit={(event) => {
        event.preventDefault();
        const result = validateSeededRun(book, seed, origin);
        if (result.kind !== 'valid') {
          setError(result.kind === 'invalid' ? result.error : 'Enter a seed.');
          return;
        }
        if (
          window.confirm(
            `Start a new run with seed ${result.run.seed}? This replaces this book's autosave. Manual save slots and discovered endings are kept.`,
          )
        )
          onStart(result.run.seed, result.run.origin);
      }}
    >
      <h2 ref={heading} tabIndex={-1}>
        Start from seed
      </h2>
      <p>
        A seed starts a new adventure, not a saved position. The same book version, origin and
        choices produce the same rolls.
      </p>
      <p>Your current run and autosave stay unchanged until you confirm a new run.</p>
      <label>
        Run seed
        <input
          value={seed}
          inputMode="numeric"
          onChange={(event) => setSeed(event.target.value)}
          aria-describedby={error ? 'seed-error' : undefined}
        />
      </label>
      {book.origins?.length ? (
        <label>
          Origin
          <select value={origin} onChange={(event) => setOrigin(event.target.value)}>
            <option value="">Default character (no origin)</option>
            {book.origins.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {error && (
        <p id="seed-error" className="notice" role="alert">
          {error}
        </p>
      )}
      <div className="toolbar-actions">
        <button type="submit">Start seeded run</button>
        <button type="button" className="ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
