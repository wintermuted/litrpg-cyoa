export interface ReadAloudSnapshot {
  /** A built-in, on-device English voice is ready. */
  available: boolean;
  /** Owner id of the button whose text is being read, if any. */
  speaking: string | null;
}

type VoiceLike = Pick<SpeechSynthesisVoice, 'lang' | 'localService' | 'default'>;

const language = (voice: VoiceLike) => voice.lang.toLowerCase().replace('_', '-');

/**
 * Picks an English voice that runs on the device. Network voices are never used, so the
 * text a child hears is not sent anywhere. Stories are written in English, so other
 * languages are skipped even when they are the browser's preference.
 */
export function pickVoice<Voice extends VoiceLike>(
  voices: readonly Voice[],
  preferred: readonly string[] = [],
): Voice | undefined {
  const english = voices.filter((voice) => voice.localService && language(voice).startsWith('en'));
  const wanted = [...preferred.map((lang) => lang.toLowerCase()), 'en-us', 'en-gb'];
  for (const lang of wanted) {
    const matches = english.filter((voice) => language(voice) === lang);
    if (matches.length) return matches.find((voice) => voice.default) ?? matches[0];
  }
  return english.find((voice) => voice.default) ?? english[0];
}

/**
 * Reads short passages aloud with the browser's built-in speech synthesis. It is
 * unavailable when the browser has no speech support or no on-device English voice.
 */
export class ReadAloud {
  private listeners = new Set<() => void>();
  private current?: SpeechSynthesisUtterance;
  private snapshot: ReadAloudSnapshot;
  private watching = false;

  constructor(
    private readonly synth: SpeechSynthesis | undefined = globalThis.speechSynthesis,
    private readonly Utterance:
      | typeof SpeechSynthesisUtterance
      | undefined = globalThis.SpeechSynthesisUtterance,
    private readonly languages: readonly string[] = globalThis.navigator?.languages ?? [],
  ) {
    this.snapshot = { available: !!this.voice(), speaking: null };
  }

  readonly getSnapshot = () => this.snapshot;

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

  speak(text: string, owner: string) {
    const voice = this.voice();
    if (!voice || !this.synth || !this.Utterance || !text.trim()) return;
    this.synth.cancel();
    const utterance = new this.Utterance(text);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = 0.9;
    const done = () => {
      if (this.current !== utterance) return;
      this.current = undefined;
      this.update({ speaking: null });
    };
    utterance.onend = done;
    utterance.onerror = done;
    this.current = utterance;
    this.update({ speaking: owner });
    this.synth.speak(utterance);
  }

  /** Stops reading; with an owner, only when that owner is the one reading. */
  stop(owner?: string) {
    if (owner !== undefined && this.snapshot.speaking !== owner) return;
    if (!this.current && this.snapshot.speaking === null) return;
    this.current = undefined;
    this.synth?.cancel();
    this.update({ speaking: null });
  }

  private readonly refresh = () => this.update({ available: !!this.voice() });

  private voice() {
    if (!this.synth || !this.Utterance) return undefined;
    try {
      return pickVoice(this.synth.getVoices(), this.languages);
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
