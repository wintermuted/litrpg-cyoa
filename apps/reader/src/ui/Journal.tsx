import { journalView, type BookDef, type GameState } from '@litrpg-cyoa/engine';

const RECENT = 8;

/**
 * Shows a collapsible journal of the people met, open and resolved leads, discoveries,
 * decisions and the moves made, with the older moves folded away.
 *
 * `defaultOpen` sets whether the journal starts expanded.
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
    book.journal?.leads.length ? `${open.length} open ${open.length === 1 ? 'lead' : 'leads'}` : '',
    view.discoveries.length
      ? `${view.discoveries.length} ${view.discoveries.length === 1 ? 'discovery' : 'discoveries'}`
      : '',
    `${view.path.length} ${view.path.length === 1 ? 'move' : 'moves'}`,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <details className="journal" open={defaultOpen || undefined}>
      <summary>
        Journal <span className="muted">{summary}</span>
      </summary>
      {empty && <p className="muted">Nothing recorded yet. Your choices will appear here.</p>}
      {view.npcs.length > 0 && (
        <section aria-label="People">
          <h3>People</h3>
          <ul>
            {view.npcs.map((npc) => (
              <li key={npc.id}>
                {npc.name}: {npc.label} ({npc.standing})
              </li>
            ))}
          </ul>
        </section>
      )}
      {view.leads.length > 0 && (
        <section aria-label="Leads">
          <h3>Leads</h3>
          {open.length === 0 && <p className="muted">No open leads.</p>}
          <ul>
            {open.map((lead) => (
              <li key={lead.id}>{lead.text}</li>
            ))}
            {resolved.map((lead) => (
              <li key={lead.id} className="resolved">
                <span className="visually-hidden">Resolved: </span>
                <s>{lead.text}</s>
              </li>
            ))}
          </ul>
        </section>
      )}
      {view.discoveries.length > 0 && (
        <section aria-label="Discoveries">
          <h3>Discoveries</h3>
          <ul>
            {view.discoveries.map((note) => (
              <li key={note.id}>{note.text}</li>
            ))}
          </ul>
        </section>
      )}
      {view.decisions.length > 0 && (
        <section aria-label="Decisions">
          <h3>Decisions</h3>
          <ul>
            {view.decisions.map((note) => (
              <li key={note.id}>{note.text}</li>
            ))}
          </ul>
        </section>
      )}
      {view.path.length > 0 && (
        <section aria-label="Your path">
          <h3>Your path</h3>
          <ol className="journal-path" reversed start={view.path.length}>
            {recent.map((entry, index) => (
              <li key={`${entry.turn}-${index}`} className={`path-${entry.kind}`}>
                {entry.text}
              </li>
            ))}
          </ol>
          {older.length > 0 && (
            <details>
              <summary className="muted">Earlier moves ({older.length})</summary>
              <ol className="journal-path" reversed start={older.length}>
                {older.map((entry, index) => (
                  <li key={`${entry.turn}-${index}`} className={`path-${entry.kind}`}>
                    {entry.text}
                  </li>
                ))}
              </ol>
            </details>
          )}
        </section>
      )}
    </details>
  );
}
