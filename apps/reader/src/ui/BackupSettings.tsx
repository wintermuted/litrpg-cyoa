import { useEffect, useId, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useFormatters } from '../i18n/formatters';
import {
  backupFileName,
  checkBackup,
  createBackup,
  restoreBackup,
  summarizeBackup,
  type Backup,
  type BackupProblem,
} from './dataBackup';

/** A message shown after backing up or restoring, kept as data so it follows a language change. */
type Message =
  | { kind: 'backedUp'; file: string }
  | { kind: 'restored'; exportedAt: string }
  | { kind: 'unavailable' }
  | { kind: 'restoreFailed' }
  | { kind: 'refused'; file: string; problem: BackupProblem };

/** Isolates a file or app name, which keeps its own direction and isn't translated. */
const NAME = <bdi translate="no" />;
/** Isolates a formatted date, which keeps its own order in a right-to-left message. */
const DATE = <bdi />;

/**
 * Lets the reader download one file with all their reading progress, records and settings, and
 * restore such a file after checking it and asking first. Everything stays in the browser.
 */
export function BackupSettings({
  onRestored,
}: {
  /** Called after a backup replaced the stored data, so the reader can load it. */
  onRestored: () => void;
}) {
  const { t } = useTranslation();
  const formatters = useFormatters();
  const [message, setMessage] = useState<Message>();
  // The checked backup the reader picked and hasn't yet confirmed or cancelled.
  const [pending, setPending] = useState<Backup>();
  const fileRef = useRef<HTMLInputElement>(null);
  const restoreRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const headingId = useId();
  const confirmId = useId();

  useEffect(() => {
    if (pending) cancelRef.current?.focus();
  }, [pending]);

  const date = (exportedAt: string) => formatters.dateTime(new Date(exportedAt));

  const backUp = () => {
    setPending(undefined);
    const now = new Date();
    const backup = createBackup(now);
    if (!backup) {
      setMessage({ kind: 'unavailable' });
      return;
    }
    const file = backupFileName(now);
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = file;
    link.click();
    URL.revokeObjectURL(url);
    setMessage({ kind: 'backedUp', file });
  };

  const pick = async (file: File) => {
    setPending(undefined);
    let text: string;
    try {
      text = await file.text();
    } catch {
      setMessage({ kind: 'refused', file: file.name, problem: { reason: 'malformed' } });
      return;
    }
    const result = checkBackup(text);
    if (!result.ok) {
      setMessage({ kind: 'refused', file: file.name, problem: result.problem });
      return;
    }
    setMessage(undefined);
    setPending(result.backup);
  };

  const finish = (next: Message | undefined) => {
    setPending(undefined);
    setMessage(next);
    restoreRef.current?.focus();
  };

  const restore = () => {
    if (!pending) return;
    if (!restoreBackup(pending)) {
      finish({ kind: 'restoreFailed' });
      return;
    }
    finish({ kind: 'restored', exportedAt: pending.exportedAt });
    onRestored();
  };

  const summary = pending && summarizeBackup(pending.data);
  const candidates: Array<string | false> = summary
    ? [
        summary.books > 0 &&
          t('app.backup.confirm.books', {
            count: summary.books,
            number: formatters.number(summary.books),
          }),
        summary.campaigns > 0 &&
          t('app.backup.confirm.campaigns', {
            count: summary.campaigns,
            number: formatters.number(summary.campaigns),
          }),
        summary.delve && t('app.backup.confirm.delve'),
        summary.battler && t('app.backup.confirm.battler'),
        summary.settings && t('app.backup.confirm.settings'),
      ]
    : [];
  const holds = candidates.filter((item): item is string => !!item);

  const status =
    message?.kind === 'backedUp' ? (
      <Trans
        i18nKey="app.backup.backedUp"
        values={{ file: message.file }}
        components={{ file: NAME }}
      />
    ) : message?.kind === 'restored' ? (
      <Trans
        i18nKey="app.backup.restored"
        values={{ date: date(message.exportedAt) }}
        components={{ date: DATE }}
      />
    ) : undefined;

  const alert =
    message?.kind === 'unavailable' ? (
      t('app.backup.unavailable')
    ) : message?.kind === 'restoreFailed' ? (
      t('app.backup.restoreFailed')
    ) : message?.kind === 'refused' ? (
      <Trans
        i18nKey={`app.backup.refused.${message.problem.reason}`}
        values={{
          file: message.file,
          app: message.problem.reason === 'otherApp' ? message.problem.app : '',
        }}
        components={{ file: NAME, app: NAME }}
      />
    ) : undefined;

  return (
    <section className="data-backup" aria-labelledby={headingId}>
      <h3 id={headingId}>{t('app.backup.title')}</h3>
      <p className="muted">{t('app.backup.intro')}</p>
      <div className="toolbar-actions">
        <button type="button" onClick={backUp}>
          {t('app.backup.backUp')}
        </button>
        <button type="button" ref={restoreRef} onClick={() => fileRef.current?.click()}>
          {t('app.backup.restore')}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void pick(file);
            event.target.value = '';
          }}
        />
      </div>
      {pending && (
        <div className="data-backup-confirm" role="group" aria-labelledby={confirmId}>
          <h4 id={confirmId}>{t('app.backup.confirm.heading')}</h4>
          <p>
            <Trans
              i18nKey={holds.length ? 'app.backup.confirm.made' : 'app.backup.confirm.madeEmpty'}
              values={{ date: date(pending.exportedAt) }}
              components={{ date: DATE }}
            />
          </p>
          {holds.length > 0 && (
            <ul>
              {holds.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
          <p>{t('app.backup.confirm.replaces')}</p>
          <div className="toolbar-actions">
            <button type="button" onClick={restore}>
              {t('app.backup.confirm.restore')}
            </button>
            <button
              type="button"
              className="ghost"
              ref={cancelRef}
              onClick={() => finish(undefined)}
            >
              {t('app.backup.confirm.cancel')}
            </button>
          </div>
        </div>
      )}
      <div role="status">{status && <p>{status}</p>}</div>
      {alert && <p role="alert">{alert}</p>}
    </section>
  );
}
