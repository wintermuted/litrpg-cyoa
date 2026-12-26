/** The read-aloud state that buttons show. */
export interface ReadAloudSnapshot {
  /** Whether a built-in, on-device voice for the books' English is ready. */
  available: boolean;
  /** Owner id of the button whose text is being read, or `null` when nothing is being read. */
  speaking: string | null;
}

/** Words to read aloud in one language. */
export interface SpeechPart {
  /** The words to say. */
  text: string;
  /** The BCP 47 tag of the language the words are in, such as `en` for a book's text. */
  lang: string;
}

/**
 * Read-aloud text from the reader's catalog, in the language the reader shows, with the same text
 * in English for a device that has no voice for that language.
 */
export interface TranslatedSpeech {
  /** The text in the reader's language. Book text inside it can be a separate English part. */
  parts: readonly SpeechPart[];
  /** The same text in English, said instead when a part of `parts` has no on-device voice. */
  english: readonly SpeechPart[];
}

/**
 * What to read aloud: English book text, or a sequence of parts, each said in its own language.
 */
export type Speech = string | readonly (SpeechPart | TranslatedSpeech)[];

/** The language of book text, which stays English in every reader language. */
const BOOK_LANGUAGE = 'en';

/** The parts of a speech synthesis voice that voice selection looks at. */
type VoiceLike = Pick<SpeechSynthesisVoice, 'lang' | 'localService' | 'default'>;

/** Returns a language tag in lower case with `-` separators, such as `en-us`. */
const normalize = (lang: string) => lang.toLowerCase().replace(/_/g, '-');

/** Returns a voice's language tag in lower case with `-` separators, such as `en-us`. */
const language = (voice: VoiceLike) => normalize(voice.lang);

/** Returns a language tag's primary language, such as `en` for `en-XA`. */
const primary = (lang: string) => normalize(lang).split('-')[0];

/** Whether a part has something to say, rather than only spaces or punctuation. */
const sayable = (part: SpeechPart) => /[\p{L}\p{N}]/u.test(part.text);

/**
 * Picks a voice that runs on the device for a language. Network voices are never used, so the
 * text a child hears is not sent anywhere. A voice matches when its primary language does, so
 * `en-XA` uses an English voice.
 *
 * @param voices - The voices the browser offers.
 * @param preferred - The user's preferred language tags, in order. They are tried after `lang`
 *   itself, when it names a region, and before `en-US` and `en-GB` for English. Defaults to none.
 * @param lang - The BCP 47 tag of the language to speak. Defaults to `en`, the books' language.
 * @returns The chosen voice, preferring the browser's default voice for a language, or
 *   `undefined` if no on-device voice speaks the language.
 */
export function pickVoice<Voice extends VoiceLike>(
  voices: readonly Voice[],
  preferred: readonly string[] = [],
  lang: string = BOOK_LANGUAGE,
): Voice | undefined {
  const base = primary(lang);
  const local = voices.filter((voice) => voice.localService && primary(voice.lang) === base);
  const exact = normalize(lang);
  const wanted = [
    ...(exact === base ? [] : [exact]),
    ...preferred.map(normalize),
    ...(base === 'en' ? ['en-us', 'en-gb'] : []),
  ];
  for (const tag of wanted) {
    const matches = local.filter((voice) => language(voice) === tag);
    if (matches.length) return matches.find((voice) => voice.default) ?? matches[0];
  }
  return local.find((voice) => voice.default) ?? local[0];
}

/**
 * Reads short passages aloud with the browser's built-in speech synthesis, each part in a voice
 * for its language. It is unavailable when the browser has no speech support or no on-device
 * voice for the books' English.
 */
export class ReadAloud {
  private listeners = new Set<() => void>();
  private current?: SpeechSynthesisUtterance;
  private snapshot: ReadAloudSnapshot;
  private watching = false;

  /**
   * Creates a read-aloud controller.
   *
   * @param synth - The speech engine. Defaults to the browser's.
   * @param Utterance - The utterance class. Defaults to the browser's.
   * @param languages - The user's preferred languages. Defaults to the browser's.
   */
  constructor(
    private readonly synth: SpeechSynthesis | undefined = globalThis.speechSynthesis,
    private readonly Utterance:
      | typeof SpeechSynthesisUtterance
      | undefined = globalThis.SpeechSynthesisUtterance,
    private readonly languages: readonly string[] = globalThis.navigator?.languages ?? [],
  ) {
    this.snapshot = { available: !!this.voice(BOOK_LANGUAGE), speaking: null };
  }

  /** Returns the current state, as a stable object until the state changes. */
  readonly getSnapshot = () => this.snapshot;

  /**
   * Registers a listener called whenever the state changes, for `useSyncExternalStore`.
   * Starts watching for the browser's voice list to load.
   *
   * @returns A function that removes the listener.
   */
  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    if (!this.watching && this.synth?.addEventListener) {
      // Some browsers load their voice list after the page starts.
      this.synth.addEventListener('voiceschanged', this.refresh);
      this.watching = true;
    }
    this.refresh();
    return () => {
      this.listeners.delete(listener);
    };
  };

  /**
   * Reads speech aloud, cutting off anything already being read. Each part is said with an
   * on-device voice for its language, as its own utterance with that `lang`; neighbouring parts in
   * the same language are said together. Translated text is said in English instead when its
   * language has no on-device voice, and parts with no voice at all are skipped. Does nothing when
   * nothing is left to say.
   *
   * @param speech - What to read: English book text, or parts in their own languages.
   * @param owner - An id for the button that asked, reported as `speaking` until reading ends.
   */
  speak(speech: Speech, owner: string) {
    const { synth, Utterance } = this;
    if (!synth || !Utterance) return;
    const lines = this.lines(speech);
    if (!lines.length) return;
    synth.cancel();
    const utterances = lines.map(({ text, lang, voice }) => {
      const utterance = new Utterance(text);
      utterance.voice = voice;
      utterance.lang = lang;
      utterance.rate = 0.9;
      return utterance;
    });
    const last = utterances[utterances.length - 1];
    last.onend = () => {
      if (this.current !== last) return;
      this.current = undefined;
      this.update({ speaking: null });
    };
    const fail = () => {
      if (this.current === last) this.stop();
    };
    for (const utterance of utterances) utterance.onerror = fail;
    this.current = last;
    this.update({ speaking: owner });
    for (const utterance of utterances) synth.speak(utterance);
  }

  /** Stops reading; with an owner, only when that owner is the one reading. */
  stop(owner?: string) {
    if (owner !== undefined && this.snapshot.speaking !== owner) return;
    if (!this.current && this.snapshot.speaking === null) return;
    this.current = undefined;
    this.synth?.cancel();
    this.update({ speaking: null });
  }

  private readonly refresh = () => this.update({ available: !!this.voice(BOOK_LANGUAGE) });

  /** Returns the voice for each run of speech, merging neighbouring parts said the same way. */
  private lines(speech: Speech) {
    const voices = new Map<string, SpeechSynthesisVoice | undefined>();
    const voiceFor = (lang: string) => {
      if (!voices.has(lang)) voices.set(lang, this.voice(lang));
      return voices.get(lang);
    };
    const items = typeof speech === 'string' ? [{ text: speech, lang: BOOK_LANGUAGE }] : speech;
    const lines: { text: string; lang: string; voice: SpeechSynthesisVoice }[] = [];
    for (const item of items) {
      const parts =
        'parts' in item
          ? item.parts.every((part) => !sayable(part) || voiceFor(part.lang))
            ? item.parts
            : item.english
          : [item];
      for (const part of parts) {
        const voice = sayable(part) ? voiceFor(part.lang) : undefined;
        if (!voice) continue;
        const text = part.text.trim();
        const previous = lines[lines.length - 1];
        if (previous?.voice === voice && previous.lang === part.lang) previous.text += ` ${text}`;
        else lines.push({ text, lang: part.lang, voice });
      }
    }
    return lines;
  }

  private voice(lang: string) {
    if (!this.synth || !this.Utterance) return undefined;
    try {
      return pickVoice(this.synth.getVoices(), this.languages, lang);
    } catch {
      return undefined;
    }
  }

  private update(change: Partial<ReadAloudSnapshot>) {
    const next = { ...this.snapshot, ...change };
    if (next.available === this.snapshot.available && next.speaking === this.snapshot.speaking)
      return;
    this.snapshot = next;
    this.listeners.forEach((listener) => listener());
  }
}
