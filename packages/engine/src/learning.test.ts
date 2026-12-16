import { describe, expect, it } from 'vitest';
import {
  checkSave,
  continueLearning,
  getLearningFeedback,
  newGame,
  submitLearningAnswer,
} from './index';
import { compileFixture, LEARNING_MD, LEARNING_YAML } from './testFixtures';

function startLearning(md = LEARNING_MD) {
  const { book, errors } = compileFixture(LEARNING_YAML, md);
  if (!book) throw new Error(errors.join('\n'));
  return { book, start: newGame(book, 42) };
}

describe('learning interactions', () => {
  it('exposes only the prompt and advances on correct answers without dice', () => {
    const { book, start } = startLearning();
    expect(start.scene).toMatchObject({
      ending: false,
      learning: { kind: 'spell', length: 3, attempts: 0 },
    });
    expect(getLearningFeedback(book, start)).toBeUndefined();
    expect(() => continueLearning(book, start)).toThrow('not available yet');
    const garden = submitLearningAnswer(book, start, ' CAT ');
    expect(garden.scene.learning).toEqual({
      kind: 'math',
      left: 7,
      operator: '-',
      right: 2,
      objects: 'shells',
      max: 10,
      attempts: 0,
    });
    const shore = submitLearningAnswer(book, garden, 5);
    expect(shore.scene).toMatchObject({ passageId: 'shore', ending: true });
    expect(shore.scene.learning).toBeUndefined();
    expect(shore.rng).toBe(start.rng);
  });

  it('accepts a whole-number math answer from a text input', () => {
    const { book, start } = startLearning();
    const garden = submitLearningAnswer(book, start, 'cat');
    expect(submitLearningAnswer(book, garden, ' 5 ').scene.passageId).toBe('shore');
  });

  it('does not interpret blank or nonnumeric answers as zero', () => {
    const { book, start } = startLearning(LEARNING_MD.replace('7 - 2', '2 - 2'));
    const garden = submitLearningAnswer(book, start, 'cat');
    for (const answer of ['', '  ', 'shells', '0x0'])
      expect(submitLearningAnswer(book, garden, answer).scene.learning?.attempts).toBe(1);
    expect(submitLearningAnswer(book, garden, '0').scene.passageId).toBe('shore');
  });

  it('keeps retry snapshots undoable and resets attempts when replayed from a prior snapshot', () => {
    const { book, start } = startLearning();
    const retry = submitLearningAnswer(book, start, 'mat');
    expect(retry.scene.passageId).toBe('start');
    expect(retry.turn).toBe(start.turn + 1);
    expect(retry.stats).toEqual(start.stats);
    expect(retry.rng).toBe(start.rng);
    expect(getLearningFeedback(book, retry)).toEqual({ kind: 'hint', text: 'Listen for /k/.' });
    const garden = submitLearningAnswer(book, retry, 'cat');
    expect(garden.scene.passageId).toBe('garden');

    // Undo restores an earlier serialized GameState, not the submitted input.
    const restored = checkSave(book, JSON.parse(JSON.stringify(retry)));
    expect(restored).toEqual({ ok: true, state: retry });
    if (!restored.ok) throw new Error(restored.reason);
    expect(submitLearningAnswer(book, restored.state, 'cat')).toEqual(garden);
    expect(start.scene.learning?.attempts).toBe(0);
  });

  it('escalates hints, reconstructs the demonstration from a save and always allows continue', () => {
    const { book, start } = startLearning();
    const first = submitLearningAnswer(book, start, 'mat');
    const second = submitLearningAnswer(book, first, 'sat');
    expect(getLearningFeedback(book, second)).toEqual({
      kind: 'hint',
      text: 'Listen for /a/ in the middle.',
    });
    const failed = submitLearningAnswer(book, second, 'tam');
    expect(failed.stats).toEqual(start.stats);
    expect(failed.journal).toEqual(start.journal);
    const saved = JSON.stringify(failed);
    for (const secret of [
      '"mat"',
      '"sat"',
      '"tam"',
      '"cat"',
      'Mina arranges the letters.',
      '"solution"',
    ])
      expect(saved).not.toContain(secret);
    const restored = checkSave(book, JSON.parse(saved));
    if (!restored.ok) throw new Error(restored.reason);
    expect(getLearningFeedback(book, restored.state)).toEqual({
      kind: 'reveal',
      text: 'Mina arranges the letters.',
      solution: 'cat',
    });
    expect(() => submitLearningAnswer(book, restored.state, 'cat')).toThrow('Continue');
    expect(continueLearning(book, restored.state).scene.passageId).toBe('garden');
    expect(
      checkSave(book, {
        ...failed,
        scene: { ...failed.scene, learning: { kind: 'spell', attempts: 4 } },
      }).ok,
    ).toBe(false);
  });

  it('does not activate learning in an untaken conditional branch', () => {
    const spell = LEARNING_MD.split('\n')[2];
    const before = startLearning(LEARNING_MD.replace(spell, `{if: true}\n${spell}\n{/if}`));
    const { book, start } = startLearning(
      LEARNING_MD.replace(spell, `{if: false}\n${spell}\n{/if}`),
    );
    expect(start.scene.learning).toBeUndefined();
    expect(() => submitLearningAnswer(book, start, 'cat')).toThrow('No learning interaction');
    expect(checkSave(book, start).ok).toBe(true);
    expect(checkSave(book, before.start)).toEqual({
      ok: false,
      reason: 'This save has damaged or incompatible learning data.',
    });
  });

  it('loads and answers the rendered prompt when later passage effects changed its gate', () => {
    const spell = LEARNING_MD.split('\n')[2];
    const { book, start } = startLearning(
      LEARNING_MD.replace(spell, `{if: hp > 3 and 1d2 > 0}\n${spell}\n{/if}\n{stat: hp -3}`),
    );
    expect(start.stats.hp).toBe(2);
    const retry = submitLearningAnswer(book, start, 'mat');
    const restored = checkSave(book, JSON.parse(JSON.stringify(retry)));
    if (!restored.ok) throw new Error(restored.reason);
    expect(restored.state).toEqual(retry);
    expect(restored.state.scene.learning?.attempts).toBe(1);
    const garden = submitLearningAnswer(book, restored.state, 'cat');
    expect(garden.scene.passageId).toBe('garden');
    expect(garden.stats.hp).toBe(2);
    expect(garden.rng).toBe(start.rng);
  });
});
