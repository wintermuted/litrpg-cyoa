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
import { Trans, useTranslation } from 'react-i18next';
import type { AudioPlayer } from '../audio/player';
import { useFormatters } from '../i18n/formatters';
import { errorText } from '../i18n/engineMessages';
import { BookCover } from './BookCover';
import { Reader } from './Reader';
import { deleteCampaign, readCampaign, writeCampaign } from './storage';

/** Marks author-written text placed inside a catalog message as English book content. */
const CONTENT = <span lang="en" translate="no" />;

/**
 * Returns an adventure of a campaign and the book it plays. Either is `undefined` when it
 * can't be found.
 */
function adventureInfo(campaign: CampaignDef, books: BookDef[], id: string) {
  const adventure = campaign.adventures.find((entry) => entry.id === id);
  const book = adventure && books.find((entry) => entry.slug === adventure.book);
  return { adventure, book };
}

/**
 * Returns the author-written title of the ending at a passage of a book, `null` for an unnamed
 * ending, or `undefined` when no ending was reached.
 */
function endingTitle(book: BookDef | undefined, passage: string | undefined) {
  if (!passage) return undefined;
  return book?.endings?.find((entry) => entry.passage === passage)?.title ?? null;
}

/**
 * Shows a campaign's hub: before it begins, the origins to begin with; afterwards, the
 * adventure in progress, every adventure and its status, the character carried between
 * adventures, consequences, the codex and the story so far. Asks for confirmation before
 * abandoning, rewinding or starting over.
 */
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
  /** The campaign to show. */
  campaign: CampaignDef;
  /** Every book, used to look up the campaign's adventures. */
  books: BookDef[];
  /** The player's progress through the campaign, or `null` if they haven't begun it. */
  save: CampaignSave | null;
  /** A message to show at the top, such as a save error. Nothing is shown when unset. */
  notice?: string;
  /** Called when the user begins the campaign, with the chosen origin id, if any. */
  onBegin: (origin?: string) => void;
  /** Called when the user plays or continues an adventure, with its id. */
  onPlay: (adventure: string) => void;
  /** Called when the user confirms abandoning the adventure in progress. */
  onAbandon: () => void;
  /** Called when the user confirms rewinding, with the 0-based index of the checkpoint. */
  onRewind: (checkpoint: number) => void;
  /** Called when the user confirms starting the campaign over. */
  onRestart: () => void;
}) {
  const { t } = useTranslation();
  const { number, list } = useFormatters();
  const firstBook = adventureInfo(campaign, books, campaign.start[0]).book;
  const origins = campaign.origins
    .map((id) => firstBook?.origins?.find((origin) => origin.id === id))
    .filter((origin) => origin !== undefined);
  const header = (
    <header className="campaign-header">
      <BookCover entry={campaign} eager />
      <div>
        <h1 lang="en" translate="no">
          {campaign.title}
        </h1>
        {campaign.author && (
          <p className="byline">
            <Trans
              i18nKey="campaign.byline"
              values={{ author: campaign.author }}
              components={{ content: CONTENT }}
            />
          </p>
        )}
        {campaign.description && (
          <p lang="en" translate="no">
            {campaign.description}
          </p>
        )}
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
        <p>{t('campaign.begin.intro')}</p>
        {origins.length > 0 ? (
          <>
            <h2>{t('campaign.begin.chooseOrigin')}</h2>
            <ul className="origin-options">
              {origins.map((origin) => (
                <li key={origin.id}>
                  <div lang="en" translate="no">
                    <h3>{origin.name}</h3>
                    <p>{origin.description}</p>
                  </div>
                  <button
                    aria-label={t('campaign.begin.beginAs', { name: origin.name })}
                    onClick={() => onBegin(origin.id)}
                  >
                    {t('campaign.begin.begin')}
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <button onClick={() => onBegin()}>{t('campaign.begin.beginCampaign')}</button>
        )}
        <a className="button ghost" href="#/">
          {t('campaign.backToLibrary')}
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
        <section className="campaign-current" aria-label={t('campaign.current.label')}>
          <p>
            <Trans
              i18nKey="campaign.current.inProgress"
              values={{ title: current.book.title }}
              components={{ strong: <strong /> }}
            />
          </p>
          <div className="toolbar-actions">
            <button onClick={() => onPlay(save.current!.adventure)}>
              {t('campaign.current.continue')}
            </button>
            <button
              className="ghost"
              onClick={() => {
                if (window.confirm(t('campaign.current.abandonConfirm'))) onAbandon();
              }}
            >
              {t('campaign.current.abandon')}
            </button>
          </div>
        </section>
      )}
      {finished && (
        <section className="campaign-finished" aria-label={t('campaign.finished.heading')}>
          <h2>{t('campaign.finished.heading')}</h2>
          <p>{t('campaign.finished.body')}</p>
        </section>
      )}

      <h2>{t('campaign.adventures.heading')}</h2>
      <ul className="shelf campaign-adventures">
        {campaign.adventures.map((adventure) => {
          const record = save.adventures[adventure.id];
          const status = record?.status ?? 'locked';
          if (adventure.hidden && (status === 'locked' || status === 'closed')) return null;
          const book = books.find((entry) => entry.slug === adventure.book);
          if (!book) return null;
          const ending = endingTitle(book, record?.ending);
          const authored =
            status === 'closed'
              ? adventure.closedText
              : status === 'locked'
                ? adventure.lockedText
                : status === 'available'
                  ? book.description
                  : undefined;
          const detail =
            status === 'completed'
              ? ending
                ? t('campaign.adventures.ending', { ending })
                : t('campaign.adventures.endingUnnamed')
              : status === 'closed'
                ? t('campaign.adventures.closed')
                : status === 'locked'
                  ? t('campaign.adventures.locked')
                  : undefined;
          return (
            <li key={adventure.id}>
              <div className={`card adventure-${status}`} data-status={status}>
                <BookCover entry={book} locked={status === 'locked'} />
                <div className="card-body">
                  <h3 lang="en" translate="no">
                    {book.title}
                  </h3>
                  <p className="status-badge">{t(`campaign.status.${status}`)}</p>
                  {authored ? (
                    <p lang="en" translate="no">
                      {authored}
                    </p>
                  ) : (
                    detail && <p>{detail}</p>
                  )}
                  {status === 'available' && save.current?.adventure !== adventure.id && (
                    <button disabled={!!save.current} onClick={() => onPlay(adventure.id)}>
                      {t('campaign.adventures.play')}
                    </button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <section className="campaign-character" aria-label={t('campaign.character.label')}>
        <h2 lang="en" translate="no">
          {character.name}
        </h2>
        {originName && (
          <p className="muted" lang="en" translate="no">
            {originName}
          </p>
        )}
        {stats.length > 0 && (
          <ul>
            {stats.map((stat) => (
              <li key={stat.id}>
                <Trans
                  i18nKey="campaign.character.stat"
                  values={{ name: stat.name, value: number(stat.value) }}
                  components={{ content: CONTENT }}
                />
              </li>
            ))}
          </ul>
        )}
        <p>
          {items.length ? (
            <Trans
              i18nKey="campaign.character.carrying"
              values={{
                items: list(
                  items.map((item) =>
                    item.count > 1
                      ? t('campaign.character.item', { name: item.name, count: item.count })
                      : item.name,
                  ),
                  { type: 'unit', style: 'short' },
                ),
              }}
              components={{ content: CONTENT }}
            />
          ) : (
            t('campaign.character.carryingNothing')
          )}
        </p>
      </section>

      {consequences.length > 0 && (
        <section className="campaign-consequences" aria-label={t('campaign.consequences.heading')}>
          <h2>{t('campaign.consequences.heading')}</h2>
          <ul>
            {consequences.map((line, index) => (
              <li key={index} lang="en" translate="no">
                {line}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="campaign-codex" aria-label={t('campaign.codex.heading')}>
        <h2>{t('campaign.codex.heading')}</h2>
        {completed.length === 0 && <p>{t('campaign.codex.empty')}</p>}
        {completed.map(({ id, title, ending, lore, npcs }) => (
          <div key={id}>
            <h3 lang="en" translate="no">
              {title}
            </h3>
            {lore && lore.length > 0 && (
              <>
                <h4>{t('campaign.codex.lore')}</h4>
                <ul lang="en" translate="no">
                  {lore.map((text, index) => (
                    <li key={index}>{text}</li>
                  ))}
                </ul>
              </>
            )}
            {npcs && npcs.length > 0 && (
              <p>
                <Trans
                  i18nKey="campaign.codex.people"
                  values={{ names: list(npcs, { type: 'unit', style: 'short' }) }}
                  components={{ content: CONTENT }}
                />
              </p>
            )}
            {ending && (
              <p>
                <Trans
                  i18nKey="campaign.codex.ending"
                  values={{ ending }}
                  components={{ content: CONTENT }}
                />
              </p>
            )}
            {ending === null && <p>{t('campaign.codex.endingUnnamed')}</p>}
          </div>
        ))}
      </section>

      {save.checkpoints.length > 0 && (
        <section className="campaign-story" aria-label={t('campaign.story.heading')}>
          <h2>{t('campaign.story.heading')}</h2>
          <ol>
            {save.checkpoints.map((checkpoint, index) => {
              const { book } = adventureInfo(campaign, books, checkpoint.adventure);
              const ending = endingTitle(book, save.adventures[checkpoint.adventure]?.ending);
              const title = book?.title ?? checkpoint.adventure;
              const changes = campaignConsequences(
                campaign,
                save.checkpoints[index + 1]?.progress ?? save,
                checkpoint.progress,
              );
              return (
                <li key={`${checkpoint.adventure}:${index}`}>
                  <span>
                    {ending ? (
                      <Trans
                        i18nKey="campaign.story.entry"
                        values={{ title, ending }}
                        components={{ content: CONTENT }}
                      />
                    ) : (
                      <Trans
                        i18nKey="campaign.story.entryUnnamed"
                        values={{ title }}
                        components={{ content: CONTENT }}
                      />
                    )}
                  </span>{' '}
                  <button
                    className="ghost"
                    onClick={() => {
                      if (
                        window.confirm(
                          book
                            ? t('campaign.story.rewindConfirm', { title: book.title })
                            : t('campaign.story.rewindConfirmUnknown'),
                        )
                      )
                        onRewind(index);
                    }}
                  >
                    {t('campaign.story.rewind')}
                  </button>
                  {changes.length > 0 && (
                    <ul
                      className="story-consequences"
                      aria-label={t('campaign.consequences.ofAdventure')}
                    >
                      {changes.map((line, lineIndex) => (
                        <li key={lineIndex} lang="en" translate="no">
                          {line}
                        </li>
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
          {t('campaign.backToLibrary')}
        </a>
        <button
          className="ghost"
          onClick={() => {
            if (window.confirm(t('campaign.restart.confirm'))) onRestart();
          }}
        >
          {t('campaign.restart.action')}
        </button>
      </div>
    </main>
  );
}

/**
 * Routes between the campaign hub and the adventure being played, and saves campaign progress
 * to browser storage after every change.
 */
export function CampaignView({
  campaign,
  books,
  play,
  reducedMotion,
  audio,
  footerSlot,
}: {
  /** The campaign to show. */
  campaign: CampaignDef;
  /** Every book, used to look up the campaign's adventures. */
  books: BookDef[];
  /** Whether to play the adventure in progress. Shows the hub when there is none. */
  play: boolean;
  /** Whether to reduce motion in the reader, such as by skipping the typewriter effect. */
  reducedMotion: boolean;
  /** The player for music and sound effects. Adventures are silent when unset. */
  audio?: AudioPlayer;
  /** Footer element that hosts the reader's run seed panel; renders inline when absent. */
  footerSlot?: HTMLElement | null;
}) {
  const { t } = useTranslation();
  const hubHref = `#/campaign/${campaign.slug}`;
  const [load] = useState(() => readCampaign(campaign, books));
  const [save, setSave] = useState(load.save);
  const [notice, setNotice] = useState(load.notice);
  const [history, setHistory] = useState<GameState[]>(load.undo);

  useEffect(() => {
    document.title = t('campaign.documentTitle', { title: campaign.title });
  }, [campaign.title, t]);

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
      setNotice(errorText(t, error));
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
