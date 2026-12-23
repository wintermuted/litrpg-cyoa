import { Trans, useTranslation } from 'react-i18next';
import { journalView, type BookDef, type GameState, type JournalEntry } from '@litrpg-cyoa/engine';
import { useFormatters } from '../i18n/formatters';
import { EngineMessageText } from './EngineMessageText';
import { CONTENT, CONTENT_ATTRIBUTES } from './content';

const RECENT = 8;

/**
 * Shows one move in the journal's path: a choice's text, or a check or fight and its outcome.
 * Book text, and the English descriptions in older saves, are marked as English.
 */
function PathEntry({ entry }: { entry: JournalEntry }) {
  return entry.message ? (
    <li className={`path-${entry.kind}`}>
      <EngineMessageText message={entry.message} />
    </li>
  ) : (
    <li className={`path-${entry.kind}`}>
      <span {...CONTENT_ATTRIBUTES}>{entry.text}</span>
    </li>
  );
}

/**
 * Shows a collapsible journal of the people met, open and resolved leads, discoveries,
 * decisions and the moves made, with the older moves folded away.
 *
 * `defaultOpen` sets whether the journal starts expanded. Entries are the book's English text and
 * are marked as English whatever language the reader shows.
 */
export function Journal({
  book,
  state,
  defaultOpen,
}: {
  book: BookDef;
  state: GameState;
  defaultOpen: boolean;
}) {
  const { t } = useTranslation();
  const formatters = useFormatters();
  const view = journalView(book, state);
  const open = view.leads.filter((lead) => !lead.resolved);
  const resolved = view.leads.filter((lead) => lead.resolved);
  const recent = view.path.slice(-RECENT).reverse();
  const older = view.path.slice(0, -RECENT).reverse();
  const empty =
    !view.path.length &&
    !view.decisions.length &&
    !view.discoveries.length &&
    !view.leads.length &&
    !view.npcs.length;
  const summary = [
    book.journal?.leads.length ? t('reader.journal.openLeads', { count: open.length }) : '',
    view.discoveries.length
      ? t('reader.journal.discoveries', { count: view.discoveries.length })
      : '',
    t('reader.journal.moves', { count: view.path.length }),
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <details className="journal" open={defaultOpen || undefined}>
      <summary>
        {t('reader.journal.heading')} <span className="muted">{summary}</span>
      </summary>
      {empty && <p className="muted">{t('reader.journal.empty')}</p>}
      {view.npcs.length > 0 && (
        <section aria-label={t('reader.journal.people')}>
          <h3>{t('reader.journal.people')}</h3>
          <ul>
            {view.npcs.map((npc) => (
              <li key={npc.id}>
                <Trans
                  i18nKey="reader.journal.npc"
                  values={{
                    name: npc.name,
                    label: npc.label,
                    standing: formatters.number(npc.standing),
                  }}
                  components={{ content: CONTENT }}
                />
              </li>
            ))}
          </ul>
        </section>
      )}
      {view.leads.length > 0 && (
        <section aria-label={t('reader.journal.leads')}>
          <h3>{t('reader.journal.leads')}</h3>
          {open.length === 0 && <p className="muted">{t('reader.journal.noOpenLeads')}</p>}
          <ul>
            {open.map((lead) => (
              <li key={lead.id}>
                <span {...CONTENT_ATTRIBUTES}>{lead.text}</span>
              </li>
            ))}
            {resolved.map((lead) => (
              <li key={lead.id} className="resolved">
                <span className="visually-hidden">{t('reader.journal.resolved')} </span>
                <s {...CONTENT_ATTRIBUTES}>{lead.text}</s>
              </li>
            ))}
          </ul>
        </section>
      )}
      {view.discoveries.length > 0 && (
        <section aria-label={t('reader.journal.discoveriesHeading')}>
          <h3>{t('reader.journal.discoveriesHeading')}</h3>
          <ul>
            {view.discoveries.map((note) => (
              <li key={note.id}>
                <span {...CONTENT_ATTRIBUTES}>{note.text}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {view.decisions.length > 0 && (
        <section aria-label={t('reader.journal.decisions')}>
          <h3>{t('reader.journal.decisions')}</h3>
          <ul>
            {view.decisions.map((note) => (
              <li key={note.id}>
                <span {...CONTENT_ATTRIBUTES}>{note.text}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {view.path.length > 0 && (
        <section aria-label={t('reader.journal.path')}>
          <h3>{t('reader.journal.path')}</h3>
          <ol className="journal-path" reversed start={view.path.length}>
            {recent.map((entry, index) => (
              <PathEntry key={`${entry.turn}-${index}`} entry={entry} />
            ))}
          </ol>
          {older.length > 0 && (
            <details>
              <summary className="muted">
                {t('reader.journal.earlierMoves', { number: formatters.number(older.length) })}
              </summary>
              <ol className="journal-path" reversed start={older.length}>
                {older.map((entry, index) => (
                  <PathEntry key={`${entry.turn}-${index}`} entry={entry} />
                ))}
              </ol>
            </details>
          )}
        </section>
      )}
    </details>
  );
}
