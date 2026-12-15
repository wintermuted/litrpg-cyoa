import { useEffect, useState } from 'react';
import {
  abandonAdventure,
  campaignConsequences,
  campaignFinished,
  commitAdventure,
  newCampaign,
  rewindCampaign,
  startAdventure,
  updateAdventure,
  type BookDef,
  type CampaignDef,
  type CampaignSave,
  type GameState,
} from '@litrpg-cyoa/engine';
import type { AudioPlayer } from '../audio/player';
import { Reader } from './Reader';
import { deleteCampaign, readCampaign, writeCampaign } from './storage';

const STATUS_LABELS = {
  available: 'Available',
  completed: 'Completed',
  locked: 'Locked',
  closed: 'Closed',
} as const;

/** The book an adventure plays, and the title of an ending reached in it. */
function adventureInfo(campaign: CampaignDef, books: BookDef[], id: string) {
  const adventure = campaign.adventures.find((entry) => entry.id === id);
  const book = adventure && books.find((entry) => entry.slug === adventure.book);
  return { adventure, book };
}

function endingTitle(book: BookDef | undefined, passage: string | undefined) {
  if (!passage) return undefined;
  return book?.endings?.find((entry) => entry.passage === passage)?.title ?? 'The End';
}

export function CampaignHub({
  campaign,
  books,
  save,
  notice,
  onBegin,
  onPlay,
  onAbandon,
  onRewind,
  onRestart,
}: {
  campaign: CampaignDef;
  books: BookDef[];
  save: CampaignSave | null;
  notice?: string;
  onBegin: (origin?: string) => void;
  onPlay: (adventure: string) => void;
  onAbandon: () => void;
  onRewind: (checkpoint: number) => void;
  onRestart: () => void;
}) {
  const firstBook = adventureInfo(campaign, books, campaign.start[0]).book;
  const origins = campaign.origins
    .map((id) => firstBook?.origins?.find((origin) => origin.id === id))
    .filter((origin) => origin !== undefined);
  const header = (
    <header className="campaign-header">
      <div className="cover" style={{ background: campaign.cover.color }} aria-hidden="true">
        {campaign.cover.emoji}
      </div>
      <div>
        <h1>{campaign.title}</h1>
        {campaign.author && <p className="byline">by {campaign.author}</p>}
        {campaign.description && <p>{campaign.description}</p>}
      </div>
    </header>
  );
  const notices = notice && (
    <p className="notice" role="status">
      {notice}
    </p>
  );

  if (!save) {
    return (
      <main className="campaign empty origins">
        {header}
        {notices}
        <p>
          A campaign links several adventures. Your character and the choices you make carry from
          one adventure to the next, and some adventures may close for good.
        </p>
        {origins.length > 0 ? (
          <>
            <h2>Choose an origin</h2>
            <ul className="origin-options">
              {origins.map((origin) => (
                <li key={origin.id}>
                  <div>
                    <h3>{origin.name}</h3>
                    <p>{origin.description}</p>
                  </div>
                  <button
                    aria-label={`Begin the campaign as ${origin.name}`}
                    onClick={() => onBegin(origin.id)}
                  >
                    Begin
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <button onClick={() => onBegin()}>Begin the campaign</button>
        )}
        <a className="button ghost" href="#/">
          Back to the library
        </a>
      </main>
    );
  }

  const character = save.character;
  const originName = origins.find((origin) => origin.id === character.origin)?.name;
  const stats = campaign.character.stats.map((id) => ({
    id,
    name: firstBook?.stats.find((stat) => stat.id === id)?.name ?? id,
    value: character.stats[id],
  }));
  const items = campaign.character.items
    .filter((id) => character.inventory[id] > 0)
    .map((id) => ({
      id,
      name: firstBook?.items.find((item) => item.id === id)?.name ?? id,
      count: character.inventory[id],
    }));
  const current = save.current && adventureInfo(campaign, books, save.current.adventure);
  const finished = campaignFinished(save);
  const consequences = campaignConsequences(campaign, save);
  const completed = campaign.adventures.flatMap(({ id, book: slug }) => {
    const record = save.adventures[id];
    if (record?.status !== 'completed') return [];
    const book = books.find((entry) => entry.slug === slug);
    return [
      { id, title: book?.title ?? id, ending: endingTitle(book, record.ending), ...record.codex },
    ];
  });

  return (
    <main className="campaign">
      {header}
      {notices}
      {current?.book && (
        <section className="campaign-current" aria-label="Adventure in progress">
          <p>
            In progress: <strong>{current.book.title}</strong>
          </p>
          <div className="toolbar-actions">
            <button onClick={() => onPlay(save.current!.adventure)}>Continue</button>
            <button
              className="ghost"
              onClick={() => {
                if (window.confirm('Abandon this adventure? Its progress will be lost.'))
                  onAbandon();
              }}
            >
              Abandon adventure
            </button>
          </div>
        </section>
      )}
      {finished && (
        <section className="campaign-finished" aria-label="Campaign complete">
          <h2>Campaign complete</h2>
          <p>There are no more adventures to play in this campaign.</p>
        </section>
      )}

      <h2>Adventures</h2>
      <ul className="shelf campaign-adventures">
        {campaign.adventures.map((adventure) => {
          const record = save.adventures[adventure.id];
          const status = record?.status ?? 'locked';
          if (adventure.hidden && (status === 'locked' || status === 'closed')) return null;
          const book = books.find((entry) => entry.slug === adventure.book);
          if (!book) return null;
          const detail =
            status === 'completed'
              ? `Ending: ${endingTitle(book, record?.ending)}`
              : status === 'closed'
                ? (adventure.closedText ?? 'This adventure is no longer available.')
                : status === 'locked'
                  ? (adventure.lockedText ?? 'Not available yet.')
                  : book.description;
          return (
            <li key={adventure.id}>
              <div className={`card adventure-${status}`} data-status={status}>
                <div className="cover" style={{ background: book.cover.color }} aria-hidden="true">
                  {status === 'locked' ? '🔒' : book.cover.emoji}
                </div>
                <div className="card-body">
                  <h3>{book.title}</h3>
                  <p className="status-badge">{STATUS_LABELS[status]}</p>
                  {detail && <p>{detail}</p>}
                  {status === 'available' && save.current?.adventure !== adventure.id && (
                    <button disabled={!!save.current} onClick={() => onPlay(adventure.id)}>
                      Play
                    </button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <section className="campaign-character" aria-label="Your character">
        <h2>{character.name}</h2>
        {originName && <p className="muted">{originName}</p>}
        {stats.length > 0 && (
          <ul>
            {stats.map((stat) => (
              <li key={stat.id}>
                {stat.name}: {stat.value}
              </li>
            ))}
          </ul>
        )}
        <p>
          {items.length
            ? `Carrying: ${items.map((item) => (item.count > 1 ? `${item.name} ×${item.count}` : item.name)).join(', ')}`
            : 'Carrying nothing between adventures.'}
        </p>
      </section>

      {consequences.length > 0 && (
        <section className="campaign-consequences" aria-label="Consequences">
          <h2>Consequences</h2>
          <ul>
            {consequences.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </ul>
        </section>
      )}

      <section className="campaign-codex" aria-label="Campaign codex">
        <h2>Campaign codex</h2>
        {completed.length === 0 && (
          <p>Finish an adventure to record its lore, people met, and ending here.</p>
        )}
        {completed.map(({ id, title, ending, lore, npcs }) => (
          <div key={id}>
            <h3>{title}</h3>
            {lore && lore.length > 0 && (
              <>
                <h4>Lore</h4>
                <ul>
                  {lore.map((text, index) => (
                    <li key={index}>{text}</li>
                  ))}
                </ul>
              </>
            )}
            {npcs && npcs.length > 0 && <p>People met: {npcs.join(', ')}</p>}
            {ending && <p>Ending: {ending}</p>}
          </div>
        ))}
      </section>

      {save.checkpoints.length > 0 && (
        <section className="campaign-story" aria-label="The story so far">
          <h2>The story so far</h2>
          <ol>
            {save.checkpoints.map((checkpoint, index) => {
              const { book } = adventureInfo(campaign, books, checkpoint.adventure);
              const reached = save.adventures[checkpoint.adventure]?.ending;
              const changes = campaignConsequences(
                campaign,
                save.checkpoints[index + 1]?.progress ?? save,
                checkpoint.progress,
              );
              return (
                <li key={`${checkpoint.adventure}:${index}`}>
                  <span>
                    {book?.title ?? checkpoint.adventure}: {endingTitle(book, reached)}
                  </span>{' '}
                  <button
                    className="ghost"
                    onClick={() => {
                      if (
                        window.confirm(
                          `Rewind to before ${book?.title ?? 'this adventure'}? Everything after it will be lost.`,
                        )
                      )
                        onRewind(index);
                    }}
                  >
                    Rewind to before this
                  </button>
                  {changes.length > 0 && (
                    <ul className="story-consequences" aria-label="Consequences of this adventure">
                      {changes.map((line, lineIndex) => (
                        <li key={lineIndex}>{line}</li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <div className="toolbar-actions">
        <a className="button ghost" href="#/">
          Back to the library
        </a>
        <button
          className="ghost"
          onClick={() => {
            if (window.confirm('Start the campaign over? All campaign progress will be lost.'))
              onRestart();
          }}
        >
          Start over
        </button>
      </div>
    </main>
  );
}

/** Routes between the campaign hub and the adventure being played. */
export function CampaignView({
  campaign,
  books,
  play,
  reducedMotion,
  audio,
  footerSlot,
}: {
  campaign: CampaignDef;
  books: BookDef[];
  play: boolean;
  reducedMotion: boolean;
  audio?: AudioPlayer;
  footerSlot?: HTMLElement | null;
}) {
  const hubHref = `#/campaign/${campaign.slug}`;
  const [load] = useState(() => readCampaign(campaign, books));
  const [save, setSave] = useState(load.save);
  const [notice, setNotice] = useState(load.notice);
  const [history, setHistory] = useState<GameState[]>(load.undo);

  useEffect(() => {
    document.title = `${campaign.title} · Lit RPG Adventures`;
  }, [campaign.title]);

  const persist = (next: CampaignSave | null, undo: GameState[] = []) => {
    setHistory(undo);
    setSave(next);
    if (next) setNotice(writeCampaign(campaign.slug, next, undo));
    else {
      deleteCampaign(campaign.slug);
      setNotice(undefined);
    }
  };
  const attempt = (fn: () => CampaignSave | null) => {
    try {
      persist(fn());
      return true;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
      return false;
    }
  };

  const current = save?.current;
  const book = current && adventureInfo(campaign, books, current.adventure).book;
  if (play && save && current && book) {
    return (
      <Reader
        key={`${current.adventure}:${current.game.runSeed}`}
        book={book}
        reducedMotion={reducedMotion}
        audio={audio}
        footerSlot={footerSlot}
        campaign={{
          title: campaign.title,
          hubHref,
          initial: current.game,
          history,
          notice,
          onChange: (state, undo) => {
            const next = updateAdventure(save, state);
            setHistory(undo);
            setSave(next);
            return writeCampaign(campaign.slug, next, undo);
          },
          onFinish: (state) => {
            if (attempt(() => commitAdventure(campaign, books, updateAdventure(save, state))))
              window.location.hash = hubHref;
          },
        }}
      />
    );
  }

  return (
    <CampaignHub
      campaign={campaign}
      books={books}
      save={save}
      notice={notice}
      onBegin={(origin) => attempt(() => newCampaign(campaign, books, origin))}
      onPlay={(adventure) => {
        const ok =
          save?.current?.adventure === adventure ||
          attempt(() => startAdventure(campaign, books, save!, adventure));
        if (ok) window.location.hash = `${hubHref}/play`;
      }}
      onAbandon={() => attempt(() => abandonAdventure(save!))}
      onRewind={(index) => attempt(() => rewindCampaign(campaign, save!, index))}
      onRestart={() => attempt(() => null)}
    />
  );
}
