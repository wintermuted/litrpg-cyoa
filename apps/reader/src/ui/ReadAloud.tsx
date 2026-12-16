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
import type { ReadAloud, ReadAloudSnapshot } from '../audio/speech';

interface ReadAloudContextValue {
  speaker?: ReadAloud;
  soundOn: boolean;
}

const ReadAloudContext = createContext<ReadAloudContextValue>({ soundOn: false });

const IDLE: ReadAloudSnapshot = { available: false, speaking: null };
const noSubscription = () => () => {};

/** Shares the read-aloud voice; it follows the Sound on/off setting. */
export function ReadAloudProvider({
  speaker,
  soundOn,
  children,
}: {
  speaker?: ReadAloud;
  soundOn: boolean;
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

export type ReadAloudStatus = 'ready' | 'sound-off' | 'unsupported';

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
 * A button that reads `text` aloud, then turns into a Stop button while reading. It
 * renders nothing when read-aloud is unavailable, because the same words are on screen.
 */
export function ReadAloudButton({
  text,
  children,
  className,
}: {
  text: string;
  /** Visible label, for example "Read to me". */
  children: string;
  className?: string;
}) {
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
      <span aria-hidden="true">{active ? '⏹️' : '🔊'}</span> {active ? 'Stop reading' : children}
    </button>
  );
}

/** True for a read-aloud button, whose Enter key must not also submit an answer. */
export const isReadAloud = (target: EventTarget | null) =>
  target instanceof Element && !!target.closest('.read-aloud');

const SKIPPED = new Set(['html', 'image', 'space', 'hr']);
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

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
  const { status } = useReadAloud();
  return (
    <section className="kids-read-aloud" aria-labelledby="kids-read-aloud-heading">
      <h2 id="kids-read-aloud-heading">Read aloud</h2>
      <p>
        {status === 'ready'
          ? 'Tap 🔊 buttons to hear the story, clues and puzzles. This uses a voice built into this device, so nothing is sent online.'
          : status === 'sound-off'
            ? 'Read-aloud is off because sound is turned off. A grown-up can turn on Sound from the main library.'
            : 'This browser has no built-in voice for reading aloud. The stories still work without it.'}
      </p>
    </section>
  );
}
