import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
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

const BLOCKS = 'p, li, h1, h2, h3, h4, h5, h6, blockquote, br';

/**
 * Turns passage HTML into words to speak. The HTML is parsed into an inert document, so
 * images and other resources in it are never loaded. Emoji are dropped because voices
 * read their names aloud.
 */
export function speechText(html: string): string {
  const body = new DOMParser().parseFromString(html, 'text/html').body;
  body.querySelectorAll(BLOCKS).forEach((element) => element.after(' '));
  return (body.textContent ?? '')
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
