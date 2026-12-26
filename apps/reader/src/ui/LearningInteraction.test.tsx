// @vitest-environment jsdom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { compileBook, continueLearning, newGame, submitLearningAnswer } from '@litrpg-cyoa/engine';
import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';
import { ReadAloud } from '../audio/speech';
import i18n from '../i18n/config';
import { CountAnswer } from './CountAnswer';
import { LearningInteraction } from './LearningInteraction';
import { ReadAloudProvider, speechText } from './ReadAloud';

const compiled = compileBook('learning-test', 'title: Shell Trail\nstart: start', [
  {
    file: 'story.md',
    text: `## start
Mina points to a cat.
{spell: cat -> garden | tiles: t a c | distractors: m s | hint: Listen for /k/. | hint: Listen for /a/ in the middle. | reveal: Mina arranges the letters for you.}

## garden
Mina sets out some shells.
{math: 7 - 2 -> shore | objects: shells | max: 10 | hint: Take two away. | hint: Count back two. | reveal: Mina counts the shells left.}

## shore
The path opens!
`,
  },
]);
if (!compiled.book) throw new Error(compiled.errors.join('\n'));
const book = compiled.book;

describe('learning interactions', () => {
  let node: HTMLDivElement;
  let root: Root;
  let state: ReturnType<typeof newGame>;
  let speaker: ReadAloud | undefined;
  let soundOn = true;
  let synth: {
    getVoices: () => SpeechSynthesisVoice[];
    speak: Mock;
    cancel: Mock;
  };

  const render = () => {
    act(() =>
      root.render(
        <ReadAloudProvider speaker={speaker} soundOn={soundOn}>
          <LearningInteraction
            key={state.scene.passageId}
            book={book}
            state={state}
            onAnswer={(answer) => {
              state = submitLearningAnswer(book, state, answer);
              render();
            }}
            onContinue={() => {
              state = continueLearning(book, state);
              render();
            }}
          />
        </ReadAloudProvider>,
      ),
    );
  };
  const withSpeech = () => {
    const voices = [
      {
        lang: 'en-US',
        localService: true,
        default: true,
      } as SpeechSynthesisVoice,
    ];
    synth = { getVoices: () => voices, speak: vi.fn(), cancel: vi.fn() };
    speaker = new ReadAloud(
      synth as unknown as SpeechSynthesis,
      class {
        constructor(readonly text: string) {}
      } as unknown as typeof SpeechSynthesisUtterance,
      ['en-US'],
    );
  };
  const spoken = () => synth.speak.mock.calls.map(([utterance]) => utterance.text as string);
  const button = (text: string) =>
    [...node.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.includes(text),
    );
  const click = (selector: string) => {
    const button = node.querySelector<HTMLButtonElement>(selector);
    if (!button) throw new Error(`Missing button: ${selector}`);
    act(() => button.click());
  };
  const key = (target: Element, value: string) =>
    act(() => target.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true })));
  const start = () => {
    node = document.createElement('div');
    root = createRoot(node);
    state = newGame(book, 1);
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    render();
  };

  afterEach(() => {
    if (root) act(() => root.unmount());
    vi.unstubAllGlobals();
    speaker = undefined;
    soundOn = true;
  });

  it('shows no read-aloud buttons without a voice or when sound is off', () => {
    start();
    expect(node.querySelector('.read-aloud')).toBeNull();
    act(() => root.unmount());
    withSpeech();
    soundOn = false;
    start();
    click('button[aria-label="Letter c"]');
    expect(node.querySelector('.read-aloud')).toBeNull();
    expect(synth.speak).not.toHaveBeenCalled();
  });

  it('says each letter as it is placed, typed or taken back', () => {
    withSpeech();
    start();
    click('button[aria-label="Letter t"]');
    key(node.querySelector('.spell-tile')!, 'a');
    expect(spoken()).toEqual(['T', 'A']);
    click('button[aria-label="Space 1: t. Take it back"]');
    expect(spoken().at(-1)).toBe('T');
  });

  it('reads the built word, never the hidden answer, and Enter on it does not submit', () => {
    withSpeech();
    start();
    expect(button('Hear my word')).toBeUndefined();
    click('button[aria-label="Letter c"]');
    click('button[aria-label="Letter a"]');
    click('button[aria-label="Letter t"]');
    const hear = button('Hear my word')!;
    key(hear, 'Enter');
    expect(state.scene.passageId).toBe('start');
    act(() => hear.click());
    expect(spoken()).toEqual(['C', 'A', 'T', 'cat']);
    expect(hear.textContent).toContain('Stop reading');
    act(() => hear.click());
    expect(hear.textContent).toContain('Hear my word');
    expect(synth.cancel).toHaveBeenCalled();
  });

  it('reads clues and the math problem aloud', () => {
    withSpeech();
    start();
    click('button[aria-label="Letter m"]');
    click('button[aria-label="Letter a"]');
    click('button[aria-label="Letter c"]');
    click('.learning-submit');
    act(() => button('Hear the clue')!.click());
    expect(spoken().at(-1)).toBe('Good try! Here’s a clue: Listen for /k/.');
    state = submitLearningAnswer(book, state, 'cat');
    render();
    act(() => button('Hear the problem')!.click());
    expect(spoken().at(-1)).toBe('7 shells, with 2 taken away. 7 minus 2 equals what?');
  });

  const feedbackReadAloud = () => {
    const button = node.querySelector<HTMLButtonElement>(
      '.learning > .learning-actions .read-aloud',
    );
    if (!button) throw new Error('Missing feedback read-aloud button');
    act(() => button.click());
  };
  const said = () =>
    synth.speak.mock.calls.map(([utterance]) => ({
      text: utterance.text as string,
      lang: utterance.lang as string,
    }));
  const revealAnswer = (wrong: string | number) => {
    while ((state.scene.learning?.attempts ?? 3) < 3)
      state = submitLearningAnswer(book, state, wrong);
    render();
  };

  it('reads each worked solution aloud as one English sentence', () => {
    withSpeech();
    start();
    revealAnswer('mac');
    feedbackReadAloud();
    expect(spoken().at(-1)).toBe(
      'Let’s solve it together. Mina arranges the letters for you. The word is “cat”.',
    );
    state = continueLearning(book, state);
    render();
    revealAnswer(1);
    feedbackReadAloud();
    expect(spoken().at(-1)).toBe(
      'Let’s solve it together. Mina counts the shells left. 7 minus 2 equals 5.',
    );
  });

  it('says its own words in the reader language and the book text in English', async () => {
    await i18n.changeLanguage('en-XA');
    const xa = i18n.getFixedT('en-XA');
    withSpeech();
    start();
    for (const letter of ['m', 'a', 'c', 'Enter']) key(node.querySelector('.spell-tile')!, letter);
    let from = synth.speak.mock.calls.length;
    feedbackReadAloud();
    expect(said().slice(from)).toEqual([
      { text: xa('reader.learning.firstHint'), lang: 'en-XA' },
      { text: 'Listen for /k/.', lang: 'en' },
    ]);
    expect(xa('reader.learning.firstHint')).not.toBe('Good try! Here’s a clue:');

    revealAnswer('mac');
    from = synth.speak.mock.calls.length;
    feedbackReadAloud();
    const [before, word, after] = xa('reader.learning.wordIs', { word: 'cat' }).split(
      /<\/?content>/,
    );
    expect(said().slice(from)).toEqual([
      { text: xa('reader.learning.solveTogether'), lang: 'en-XA' },
      { text: 'Mina arranges the letters for you.', lang: 'en' },
      { text: before.trim(), lang: 'en-XA' },
      { text: word, lang: 'en' },
      { text: after.trim(), lang: 'en-XA' },
    ]);

    state = continueLearning(book, state);
    render();
    act(() => node.querySelector<HTMLButtonElement>('.count-answer .read-aloud')!.click());
    expect(said().at(-1)).toEqual({
      text: xa('reader.readAloud.problemMinus', { left: '7', right: '2', objects: 'shells' }),
      lang: 'en-XA',
    });
  });

  it('turns passage Markdown into speech without creating DOM or keeping HTML and images', () => {
    const parse = vi.spyOn(DOMParser.prototype, 'parseFromString');
    const create = vi.spyOn(document, 'createElement');
    expect(
      speechText(
        '🏮 Build **map** &amp; go.\n\nPip waits. ![lamp](x.png)<img src="y.png">\n\n- Up\n- Down',
      ),
    ).toBe('Build map & go. Pip waits. Up Down');
    expect(parse).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it('builds and submits a word with the keyboard', () => {
    start();
    const firstTile = node.querySelector<HTMLButtonElement>('.spell-tile:not(:disabled)');
    firstTile?.focus();
    key(firstTile!, 'c');
    key(firstTile!, 'a');
    key(firstTile!, 't');
    expect(node.querySelectorAll('.spell-slot.filled')).toHaveLength(3);
    key(firstTile!, 'Enter');
    expect(state.scene.passageId).toBe('garden');
    expect(node.textContent).toContain('Count and answer');
  });

  it('keeps tile progress for a kind hint and allows a tap-to-remove retry', () => {
    start();
    click('button[aria-label="Letter m"]');
    click('button[aria-label="Letter a"]');
    click('button[aria-label="Letter c"]');
    click('.learning-submit');
    expect(node.textContent).toContain('Good try! Here’s a clue:');
    expect(node.textContent).toContain('Listen for /k/.');
    expect(node.querySelectorAll('.spell-slot.filled')).toHaveLength(3);
    click('.spell-slot.filled');
    expect(node.querySelectorAll('.spell-slot.filled')).toHaveLength(2);
  });

  it('shows the character reveal and continues to the next story interaction', () => {
    start();
    for (let attempt = 0; attempt < 3; attempt++) {
      click('.spell-tile:not(:disabled)');
      click('.spell-tile:not(:disabled)');
      click('.spell-tile:not(:disabled)');
      click('.learning-submit');
      if (attempt < 2) {
        click('.spell-slot.filled');
        click('.spell-slot.filled');
        click('.spell-slot.filled');
      }
    }
    expect(node.textContent).toContain('Mina arranges the letters for you.');
    expect(node.textContent).toContain('The word is “cat”.');
    click('.learning-submit');
    expect(state.scene.passageId).toBe('garden');
    const five = node.querySelector<HTMLButtonElement>('.number-pad button:nth-child(5)');
    key(five!, '5');
    key(five!, 'Enter');
    expect(state.scene.passageId).toBe('shore');
  });

  it('counts groups and supports number entry and Enter', () => {
    start();
    for (const letter of ['c', 'a', 't']) key(node.querySelector('.spell-tile')!, letter);
    key(node.querySelector('.spell-tile')!, 'Enter');
    const digit = node.querySelector<HTMLButtonElement>('.number-pad button');
    digit?.focus();
    key(digit!, '5');
    key(digit!, 'Enter');
    expect(state.scene.passageId).toBe('shore');
  });

  it('groups counted objects and provides working clear and backspace controls', () => {
    node = document.createElement('div');
    root = createRoot(node);
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    act(() =>
      root.render(
        <CountAnswer
          left={2}
          operator="+"
          right={3}
          objects="apples"
          max={10}
          onSubmit={() => {}}
        />,
      ),
    );
    expect(node.querySelectorAll('.count-group')).toHaveLength(2);
    expect(node.querySelectorAll('.count-object')).toHaveLength(5);
    expect(node.querySelectorAll('.count-group')[0].getAttribute('aria-label')).toBe('2 apples');
    click('.number-pad button:nth-child(1)');
    expect(node.querySelector('.math-answer')?.textContent).toBe('1');
    click('button[aria-label="Delete the last number"]');
    expect(node.querySelector('.math-answer')?.textContent).toBe('?');
    click('.number-pad button:nth-child(5)');
    expect(node.querySelector('.math-answer')?.textContent).toBe('5');
    click('.number-pad button:nth-child(12)');
    expect(node.querySelector('.math-answer')?.textContent).toBe('?');
  });

  it('shows a targeted math hint, then a reveal with the solution', () => {
    start();
    for (const letter of ['c', 'a', 't']) key(node.querySelector('.spell-tile')!, letter);
    key(node.querySelector('.spell-tile')!, 'Enter');
    click('.number-pad button:nth-child(1)');
    click('.learning-submit');
    expect(node.textContent).toContain('Take two away.');
    click('.number-pad button:nth-child(1)');
    click('.learning-submit');
    click('.number-pad button:nth-child(1)');
    click('.learning-submit');
    expect(node.textContent).toContain('Mina counts the shells left.');
    expect(node.textContent).toContain('7 − 2 = 5');
    click('.learning-submit');
    expect(state.scene.passageId).toBe('shore');
  });
});
