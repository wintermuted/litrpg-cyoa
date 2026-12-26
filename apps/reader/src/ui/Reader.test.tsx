// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { compileBook } from '@litrpg-cyoa/engine';
import { ReadAloud } from '../audio/speech';
import i18n from '../i18n/config';
import { ReadAloudProvider } from './ReadAloud';
import { Reader } from './Reader';

const result = compileBook('notice-book', 'title: Notice book\nstart: start', [
  { file: 'story.md', text: '## start\nThe story begins.' },
]);
if (!result.book) throw new Error(result.errors.join('\n'));
const book = result.book;

const kidsResult = compileBook(
  'bird-book',
  'title: Bird book\nstart: start\naudience: kids\nendings:\n  end: The End',
  [
    {
      file: 'story.md',
      text: '## start\nA bird calls.\n\n[[Follow the bird -> end]]\n[[Visit the stream -> end]]\n## end\nThe bird sings goodbye.',
    },
  ],
);
if (!kidsResult.book) throw new Error(kidsResult.errors.join('\n'));
const kidsBook = kidsResult.book;

describe('reader', () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    window.history.replaceState(null, '', '/#/book/notice-book?slot=2');
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    localStorage.clear();
    window.history.replaceState(null, '', '/');
    vi.unstubAllGlobals();
  });

  it('translates the missing save slot notice again when the language changes', async () => {
    act(() => root.render(<Reader book={book} resumeSlot="2" reducedMotion={false} />));
    const notice = () => container.querySelector('.notice')?.textContent;
    expect(notice()).toBe('That save slot is no longer available.');
    await act(() => i18n.changeLanguage('en-XA'));
    expect(notice()).toBe(i18n.t('reader.notices.slotUnavailable'));
    expect(notice()).not.toBe('That save slot is no longer available.');
  });

  it('reads a kids passage aloud with the words between its choices in the reader language', async () => {
    const english = { lang: 'en-US', localService: true, default: true } as SpeechSynthesisVoice;
    const synth = { getVoices: () => [english], speak: vi.fn(), cancel: vi.fn() };
    const speaker = new ReadAloud(
      synth as unknown as SpeechSynthesis,
      class {
        constructor(readonly text: string) {}
      } as unknown as typeof SpeechSynthesisUtterance,
      ['en-US'],
    );
    await i18n.changeLanguage('en-XA');
    act(() =>
      root.render(
        <ReadAloudProvider speaker={speaker} soundOn>
          <Reader book={kidsBook} reducedMotion={false} />
        </ReadAloudProvider>,
      ),
    );
    act(() => container.querySelector<HTMLButtonElement>('.read-aloud-passage')!.click());
    const said = synth.speak.mock.calls.map(([utterance]) => ({
      text: utterance.text as string,
      lang: utterance.lang as string,
      voice: utterance.voice as SpeechSynthesisVoice,
    }));
    expect(said).toEqual([
      { text: 'A bird calls.', lang: 'en', voice: english },
      { text: i18n.t('reader.readAloud.choices'), lang: 'en-XA', voice: english },
      { text: 'Follow the bird.', lang: 'en', voice: english },
      { text: i18n.t('reader.readAloud.or'), lang: 'en-XA', voice: english },
      { text: 'Visit the stream.', lang: 'en', voice: english },
    ]);
    expect(i18n.t('reader.readAloud.choices')).not.toBe('You can choose:');
  });
});
