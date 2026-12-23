import { useEffect, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import type { BookDef, GameState } from '@litrpg-cyoa/engine';
import { runLink, validateSeededRun, type SeededRunInput } from './seededRuns';
import { FooterPopover } from './FooterPopover';
import { CONTENT, CONTENT_ATTRIBUTES } from './content';

/**
 * Shows the run's seed and origin in a footer popover, and lets the user copy a link that starts
 * the same run or open the form to start a run from a seed.
 */
export function RunIdentity({
  book,
  state,
  onEnterSeed,
}: {
  /** The book being played. */
  book: BookDef;
  /** The current game. Older saves have no seed, so they can't be shared. */
  state: GameState;
  /** Called when the user chooses to start a run from a seed. */
  onEnterSeed: () => void;
}) {
  const { t } = useTranslation();
  const [message, setMessage] = useState('');
  const link = runLink(book, state, window.location.href);
  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setMessage(t('battler.seededRun.copied'));
    } catch {
      setMessage(t('battler.seededRun.copyFailed'));
    }
  };
  const bookOrigin = book.origins?.find((origin) => origin.id === state.player.origin)?.name;
  const originName = bookOrigin ?? t('battler.seededRun.defaultOrigin');
  return (
    <FooterPopover
      id="run-identity"
      title={t('battler.seededRun.title')}
      status={t('battler.seededRun.status', {
        seed: state.runSeed ?? t('battler.seededRun.seedUnavailableShort'),
        origin: originName,
      })}
      label={t('battler.seededRun.label')}
      className="run-identity"
    >
      <p>
        <Trans
          i18nKey={bookOrigin ? 'battler.seededRun.identity' : 'battler.seededRun.identityDefault'}
          values={{
            seed: state.runSeed ?? t('battler.seededRun.seedUnavailable'),
            origin: originName,
          }}
          components={{ strong: <strong />, content: CONTENT }}
        />
      </p>
      <div className="toolbar-actions">
        <button className="ghost" disabled={!link} onClick={copy}>
          {t('battler.seededRun.copy')}
        </button>
        <button
          className="ghost"
          popovertarget="run-identity"
          popovertargetaction="hide"
          onClick={onEnterSeed}
        >
          {t('battler.seededRun.startFromSeed')}
        </button>
      </div>
      {message && (
        <div role="status">
          <p>{message}</p>
          {link && (
            <label>
              {t('battler.seededRun.link')}
              <input readOnly value={link} onFocus={(event) => event.target.select()} />
            </label>
          )}
        </div>
      )}
    </FooterPopover>
  );
}

/**
 * Lets the user start a new run of a book from a seed and, if the book has origins, an origin.
 * Asks for confirmation first, because the new run replaces the book's autosave. Moves focus to
 * its heading when shown.
 */
export function SeededRunForm({
  book,
  input,
  onStart,
  onCancel,
}: {
  /** The book to start a run of. */
  book: BookDef;
  /** The seed and origin to fill in, such as from a run link, or the error to show for them. */
  input: SeededRunInput;
  /** Called when the user confirms the run, with its seed and origin id, if any. */
  onStart: (seed: number, origin?: string) => void;
  /** Called when the user cancels. */
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [seed, setSeed] = useState(input.kind === 'valid' ? String(input.run.seed) : '');
  const [origin, setOrigin] = useState(input.kind === 'valid' ? (input.run.origin ?? '') : '');
  const [error, setError] = useState(input.kind === 'invalid' ? input.error : '');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <form
      className="seeded-run"
      aria-label={t('battler.seededRun.formLabel')}
      onSubmit={(event) => {
        event.preventDefault();
        const result = validateSeededRun(book, seed, origin);
        if (result.kind !== 'valid') {
          setError(result.kind === 'invalid' ? result.error : t('battler.seededRun.errors.empty'));
          return;
        }
        if (window.confirm(t('battler.seededRun.confirm', { seed: result.run.seed })))
          onStart(result.run.seed, result.run.origin);
      }}
    >
      <h2 ref={heading} tabIndex={-1}>
        {t('battler.seededRun.startFromSeed')}
      </h2>
      <p>{t('battler.seededRun.intro')}</p>
      <p>{t('battler.seededRun.unchanged')}</p>
      <label>
        {t('battler.seededRun.seedLabel')}
        <input
          value={seed}
          inputMode="numeric"
          onChange={(event) => setSeed(event.target.value)}
          aria-describedby={error ? 'seed-error' : undefined}
        />
      </label>
      {book.origins?.length ? (
        <label>
          {t('battler.seededRun.originLabel')}
          <select value={origin} onChange={(event) => setOrigin(event.target.value)}>
            <option value="">{t('battler.seededRun.noOrigin')}</option>
            {book.origins.map((entry) => (
              <option key={entry.id} {...CONTENT_ATTRIBUTES} value={entry.id}>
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
        <button type="submit">{t('battler.seededRun.start')}</button>
        <button type="button" className="ghost" onClick={onCancel}>
          {t('battler.seededRun.cancel')}
        </button>
      </div>
    </form>
  );
}
