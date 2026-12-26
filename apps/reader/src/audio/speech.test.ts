import { describe, expect, it, vi } from 'vitest';
import { pickVoice, ReadAloud } from './speech';

const voice = (lang: string, localService = true, isDefault = false) =>
  ({ lang, localService, default: isDefault, name: lang }) as SpeechSynthesisVoice;

class FakeUtterance {
  voice?: SpeechSynthesisVoice;
  lang = '';
  rate = 1;
  onend?: () => void;
  onerror?: () => void;
  constructor(readonly text: string) {}
}

function fakeSynth(voices: SpeechSynthesisVoice[]) {
  return {
    getVoices: () => voices,
    speak: vi.fn(),
    cancel: vi.fn(),
    addEventListener: vi.fn(),
  };
}

const create = (voices: SpeechSynthesisVoice[], languages = ['en-US']) => {
  const synth = fakeSynth(voices);
  const speaker = new ReadAloud(
    synth as unknown as SpeechSynthesis,
    FakeUtterance as unknown as typeof SpeechSynthesisUtterance,
    languages,
  );
  return { synth, speaker };
};

describe('pickVoice', () => {
  it('uses only on-device English voices, preferring the browser language', () => {
    const network = voice('en-US', false, true);
    const british = voice('en-GB');
    const american = voice('en-US');
    expect(pickVoice([network, british, american], ['en-US'])).toBe(american);
    expect(pickVoice([network, british, american], ['en-GB'])).toBe(british);
    expect(pickVoice([network, voice('fr-FR')], ['fr-FR'])).toBeUndefined();
  });

  it('picks an on-device voice for another language by its primary language', () => {
    const english = voice('en-US');
    const french = voice('fr-FR');
    const canadian = voice('fr-CA', true, true);
    expect(pickVoice([english, french, canadian], ['fr-FR'], 'fr')).toBe(french);
    expect(pickVoice([english, french, canadian], [], 'fr-CA')).toBe(canadian);
    expect(pickVoice([english, french, canadian], [], 'fr')).toBe(canadian);
    expect(pickVoice([english], ['en-US'], 'en-XA')).toBe(english);
    expect(pickVoice([english, voice('de-DE', false)], [], 'de')).toBeUndefined();
  });
});

const said = (synth: ReturnType<typeof fakeSynth>) =>
  synth.speak.mock.calls.map(([utterance]) => {
    const { text, lang, voice } = utterance as FakeUtterance;
    return [text, lang, voice];
  });

describe('ReadAloud', () => {
  it('is unavailable without speech support or an on-device voice', () => {
    expect(new ReadAloud(undefined, undefined, []).getSnapshot().available).toBe(false);
    expect(create([voice('en-US', false)]).speaker.getSnapshot().available).toBe(false);
  });

  it('speaks with the chosen voice and tracks who is reading until it ends or stops', () => {
    const local = voice('en-US');
    const { synth, speaker } = create([local]);
    expect(speaker.getSnapshot().available).toBe(true);
    speaker.speak('The word is hen.', 'a');
    const utterance = synth.speak.mock.calls[0][0] as FakeUtterance;
    expect(utterance.text).toBe('The word is hen.');
    expect(utterance.voice).toBe(local);
    expect(speaker.getSnapshot().speaking).toBe('a');
    utterance.onend?.();
    expect(speaker.getSnapshot().speaking).toBeNull();

    speaker.speak('Again', 'a');
    speaker.stop('b');
    expect(speaker.getSnapshot().speaking).toBe('a');
    speaker.stop('a');
    expect(speaker.getSnapshot().speaking).toBeNull();
    expect(synth.cancel).toHaveBeenCalled();
  });

  it('says each part in a voice for its language, joining neighbours in the same language', () => {
    const english = voice('en-US');
    const french = voice('fr-FR');
    const { synth, speaker } = create([english, french]);
    speaker.speak(
      [
        { text: 'A bird calls.', lang: 'en' },
        {
          parts: [{ text: 'Tu peux choisir :', lang: 'fr' }],
          english: [{ text: 'You can choose:', lang: 'en' }],
        },
        { text: 'Follow the bird.', lang: 'en' },
        { text: 'Go home.', lang: 'en' },
        { text: ' ». ', lang: 'fr' },
      ],
      'a',
    );
    expect(said(synth)).toEqual([
      ['A bird calls.', 'en', english],
      ['Tu peux choisir :', 'fr', french],
      ['Follow the bird. Go home.', 'en', english],
    ]);
    const utterances = synth.speak.mock.calls.map(([utterance]) => utterance as FakeUtterance);
    utterances[0].onend?.();
    expect(speaker.getSnapshot().speaking).toBe('a');
    utterances[2].onend?.();
    expect(speaker.getSnapshot().speaking).toBeNull();
  });

  it('says translated words in English when the device has no voice for their language', () => {
    const english = voice('en-US');
    const { synth, speaker } = create([english, voice('fr-FR', false)]);
    speaker.speak(
      [
        {
          parts: [
            { text: 'Le mot est « ', lang: 'fr' },
            { text: 'cat', lang: 'en' },
            { text: ' ».', lang: 'fr' },
          ],
          english: [{ text: 'The word is “cat”.', lang: 'en' }],
        },
      ],
      'a',
    );
    expect(said(synth)).toEqual([['The word is “cat”.', 'en', english]]);
  });

  it('stops the rest when a part fails', () => {
    const { synth, speaker } = create([voice('en-US'), voice('fr-FR')]);
    speaker.speak(
      [
        { text: 'A bird calls.', lang: 'en' },
        { text: 'Un oiseau chante.', lang: 'fr' },
      ],
      'a',
    );
    const [first] = synth.speak.mock.calls[0] as [FakeUtterance];
    synth.cancel.mockClear();
    first.onerror?.();
    expect(speaker.getSnapshot().speaking).toBeNull();
    expect(synth.cancel).toHaveBeenCalled();
  });

  it('picks up voices that load after start', () => {
    const voices: SpeechSynthesisVoice[] = [];
    const { synth, speaker } = create(voices);
    const listener = vi.fn();
    speaker.subscribe(listener);
    expect(speaker.getSnapshot().available).toBe(false);
    voices.push(voice('en-US'));
    const onVoices = synth.addEventListener.mock.calls[0][1] as () => void;
    onVoices();
    expect(speaker.getSnapshot().available).toBe(true);
    expect(listener).toHaveBeenCalled();
  });
});
