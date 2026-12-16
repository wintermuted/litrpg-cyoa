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
