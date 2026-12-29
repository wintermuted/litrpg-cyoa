import { useId, useState, type ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import type { MovedSettings } from '../build/site';
import { useFormatters } from '../i18n/formatters';
import { downloadBackup } from './dataBackup';

/** A message shown after backing up, kept as data so it follows a language change. */
type Message = { kind: 'backedUp'; file: string } | { kind: 'unavailable' };

/** Isolates a file name, which keeps its own direction and isn't translated. */
const NAME = <bdi translate="no" />;
/** Isolates a formatted date, which keeps its own order in a right-to-left message. */
const DATE = <bdi />;

/** Links to the new address, isolated and untranslated, since it's an address and not text. */
function AddressLink({
  href,
  children,
}: {
  /** The new address. */
  href: string;
  /** The address as the reader sees it, which `<Trans>` passes in. */
  children?: ReactNode;
}) {
  return (
    <a href={href}>
      <bdi translate="no">{children}</bdi>
    </a>
  );
}

/**
 * Tells the reader the app has moved, links to the new address, and lets them back up their
 * progress here to restore it there. Only the old address's last release shows it. It doesn't
 * redirect: the reader follows the link when they choose.
 */
export function MovedNotice({
  moved,
}: {
  /** Where the app has moved, and when this address stops serving it. */
  moved: MovedSettings;
}) {
  const { t } = useTranslation();
  const formatters = useFormatters();
  const [message, setMessage] = useState<Message>();
  const headingId = useId();
  const url = new URL(moved.to);
  const address = url.host + url.pathname.replace(/\/$/, '');
  // A day, not a moment, so it's formatted in UTC and reads the same in every time zone.
  const stopDate = formatters.date(new Date(`${moved.stopDate}T00:00:00Z`), {
    dateStyle: 'long',
    timeZone: 'UTC',
  });

  const backUp = () => {
    const file = downloadBackup();
    setMessage(file === undefined ? { kind: 'unavailable' } : { kind: 'backedUp', file });
  };

  return (
    <aside className="moved-notice" aria-labelledby={headingId}>
      <p>
        <strong id={headingId}>
          <Trans
            i18nKey="app.moved.heading"
            values={{ address }}
            components={{ site: <AddressLink href={moved.to} /> }}
          />
        </strong>
      </p>
      <p>
        <Trans i18nKey="app.moved.body" values={{ date: stopDate }} components={{ date: DATE }} />
      </p>
      <button type="button" onClick={backUp}>
        {t('app.moved.backUp')}
      </button>
      <div role="status">
        {message?.kind === 'backedUp' && (
          <p>
            <Trans
              i18nKey="app.backup.backedUp"
              values={{ file: message.file }}
              components={{ file: NAME }}
            />
          </p>
        )}
      </div>
      {message?.kind === 'unavailable' && <p role="alert">{t('app.backup.unavailable')}</p>}
    </aside>
  );
}
