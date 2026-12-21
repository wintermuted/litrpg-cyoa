import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { marked, type Token } from 'marked';
import { useTranslation } from 'react-i18next';
import type { ReadAloud, ReadAloudSnapshot } from '../audio/speech';

/** The read-aloud voice and sound setting shared by {@link ReadAloudProvider}. */
interface ReadAloudContextValue {
  /** The voice that reads text aloud. Read-aloud is unavailable when unset. */
  speaker?: ReadAloud;
  /** Whether sound is turned on. Read-aloud only speaks when it is. */
  soundOn: boolean;
}

const ReadAloudContext = createContext<ReadAloudContextValue>({ soundOn: false });

/** The decorative icon on a read-aloud button while it can start reading. */
const SPEAK_ICON = '🔊';
/** The decorative icon on a read-aloud button while it is reading. */
const STOP_ICON = '⏹️';

const IDLE: ReadAloudSnapshot = { available: false, speaking: null };
/** Subscribes to nothing and returns a function that does nothing, for when there is no voice. */
const noSubscription = () => () => {};

/**
 * Provides the read-aloud voice to the components inside it. Stops reading when sound is turned
 * off, the page is hidden, or the voice changes or goes away.
 */
export function ReadAloudProvider({
  speaker,
  soundOn,
  children,
}: {
  /** The voice that reads text aloud. Read-aloud is unavailable when unset. */
  speaker?: ReadAloud;
  /** Whether sound is turned on. Read-aloud only speaks when it is. */
  soundOn: boolean;
  /** The components that can use read-aloud. */
  children: ReactNode;
}) {
  useEffect(() => {
    if (!soundOn) speaker?.stop();
  }, [speaker, soundOn]);
  useEffect(() => {
    if (!speaker) return;
    const onVisibility = () => {
      if (document.hidden) speaker.stop();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      speaker.stop();
    };
  }, [speaker]);
  const value = useMemo(() => ({ speaker, soundOn }), [speaker, soundOn]);
  return <ReadAloudContext.Provider value={value}>{children}</ReadAloudContext.Provider>;
}

/**
 * Whether read-aloud can be used.
 *
 * - `ready`: a voice is available and sound is on.
 * - `sound-off`: a voice is available but sound is turned off.
 * - `unsupported`: the browser has no voice for reading aloud.
 */
export type ReadAloudStatus = 'ready' | 'sound-off' | 'unsupported';

/**
 * Returns the read-aloud state from the nearest {@link ReadAloudProvider}, and re-renders when
 * reading starts or stops.
 *
 * @returns `status`, whether read-aloud can be used; `speaking`, the owner id of the text being
 * read, or `null` when nothing is; and `speaker`, the voice, if any.
 */
export function useReadAloud() {
  const { speaker, soundOn } = useContext(ReadAloudContext);
  const snapshot = useSyncExternalStore(
    speaker?.subscribe ?? noSubscription,
    speaker?.getSnapshot ?? (() => IDLE),
    speaker?.getSnapshot ?? (() => IDLE),
  );
  const status: ReadAloudStatus = !snapshot.available
    ? 'unsupported'
    : soundOn
      ? 'ready'
      : 'sound-off';
  return { status, speaking: snapshot.speaking, speaker };
}

/**
 * Shows a button that reads `text` aloud, then turns into a Stop button while reading. It
 * renders nothing when read-aloud is unavailable or `text` is blank, because the same words are
 * on screen. Reading stops when `text` changes or the button goes away.
 */
export function ReadAloudButton({
  text,
  children,
  className,
}: {
  /** The words to read aloud. */
  text: string;
  /** Visible label, for example "Read to me", in the language the reader shows. */
  children: string;
  /** An extra class name for the button. */
  className?: string;
}) {
  const { t } = useTranslation();
  const owner = useId();
  const { status, speaking, speaker } = useReadAloud();
  // Stop when the words change, for example on a new passage, or the button goes away.
  useEffect(() => () => speaker?.stop(owner), [speaker, owner, text]);
  if (status !== 'ready' || !text.trim()) return null;
  const active = speaking === owner;
  return (
    <button
      type="button"
      className={className ? `ghost read-aloud ${className}` : 'ghost read-aloud'}
      onClick={() => (active ? speaker?.stop(owner) : speaker?.speak(text, owner))}
    >
      <span aria-hidden="true">{active ? STOP_ICON : SPEAK_ICON}</span>{' '}
      {active ? t('reader.readAloud.stop') : children}
    </button>
  );
}

/**
 * Returns whether an event target is in a read-aloud button, whose Enter key must not also
 * submit an answer.
 */
export const isReadAloud = (target: EventTarget | null) =>
  target instanceof Element && !!target.closest('.read-aloud');

const SKIPPED = new Set(['html', 'image', 'space', 'hr']);
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/**
 * Appends the text of Markdown tokens to `out`, followed by a space for each token, skipping raw
 * HTML, images, blank lines and rules. Entities are left encoded.
 */
function collectText(tokens: Token[], out: string[]) {
  for (const token of tokens) {
    if (SKIPPED.has(token.type)) continue;
    if (token.type === 'list') for (const item of token.items) collectText(item.tokens, out);
    else if ('tokens' in token && token.tokens?.length) collectText(token.tokens, out);
    else if ('text' in token && typeof token.text === 'string') out.push(token.text);
    out.push(' ');
  }
}

/**
 * Turns passage Markdown into words to speak without creating any DOM, so images and other
 * resources in a passage can never be fetched. Raw HTML and images are skipped. Emoji are
 * dropped because voices read their names aloud.
 */
export function speechText(markdown: string): string {
  const out: string[] = [];
  collectText(marked.lexer(markdown), out);
  return out
    .join('')
    .replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (entity, dec, hex, name) =>
      dec || hex
        ? String.fromCodePoint(dec ? Number(dec) : parseInt(hex, 16))
        : (ENTITIES[name.toLowerCase()] ?? entity),
    )
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Tells a grown-up whether read-aloud can be used on this device. */
export function ReadAloudNote() {
  const { t } = useTranslation();
  const { status } = useReadAloud();
  return (
    <section className="kids-read-aloud" aria-labelledby="kids-read-aloud-heading">
      <h2 id="kids-read-aloud-heading">{t('reader.readAloud.noteHeading')}</h2>
      <p>
        {status === 'ready'
          ? t('reader.readAloud.ready')
          : status === 'sound-off'
            ? t('reader.readAloud.soundOff')
            : t('reader.readAloud.unsupported')}
      </p>
    </section>
  );
}
