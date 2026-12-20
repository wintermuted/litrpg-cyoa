import { useEffect, useId, useRef } from 'react';
import { getLearningFeedback, type BookDef, type GameState } from '@litrpg-cyoa/engine';
import { CountAnswer } from './CountAnswer';
import { ReadAloudButton } from './ReadAloud';
import { SpellTiles } from './SpellTiles';

const HINT_LEADS = ['Good try! Here’s a clue:', 'You’re getting closer! Another clue:'];

/**
 * Lets the user play the passage's learning interaction: building a word from letter tiles or
 * answering a counting sum. Shows a clue after a wrong answer and, once the answer is revealed,
 * the worked solution and the shared continuation. Retries happen in place. Key it by passage
 * so a new interaction starts with empty answers. Renders nothing when the scene has no
 * learning interaction.
 */
export function LearningInteraction({
  book,
  state,
  onAnswer,
  onContinue,
}: {
  /** The book being played, used to look up feedback for the interaction. */
  book: BookDef;
  /** The current game, whose scene holds the learning interaction. */
  state: GameState;
  /** Called when the user submits an answer: the spelled word, or the number for a sum. */
  onAnswer: (answer: string | number) => void;
  /** Called when the user continues the story after the solution is revealed. */
  onContinue: () => void;
}) {
  const learning = state.scene.learning;
  const heading = useId();
  const continueButton = useRef<HTMLButtonElement>(null);
  const attempts = useRef(learning?.attempts);
  const feedback = learning ? getLearningFeedback(book, state) : undefined;
  const reveal = feedback?.kind === 'reveal' ? feedback : undefined;
  useEffect(() => {
    if (attempts.current === learning?.attempts) return;
    attempts.current = learning?.attempts;
    if (reveal) continueButton.current?.focus();
  });
  if (!learning) return null;

  const solution =
    reveal &&
    (learning.kind === 'spell'
      ? `The word is “${reveal.solution}”.`
      : `${learning.left} ${learning.operator === '+' ? '+' : '−'} ${learning.right} = ${reveal.solution}`);
  const hintLead =
    feedback?.kind === 'hint'
      ? HINT_LEADS[Math.min(learning.attempts, HINT_LEADS.length) - 1]
      : undefined;
  const spokenFeedback =
    feedback?.kind === 'hint'
      ? `${hintLead} ${feedback.text}`
      : reveal
        ? `Let’s solve it together. ${reveal.text} ${
            learning.kind === 'spell'
              ? `The word is ${reveal.solution}.`
              : `${learning.left} ${learning.operator === '+' ? 'plus' : 'minus'} ${learning.right} equals ${reveal.solution}.`
          }`
        : '';
  return (
    <section className="learning" aria-labelledby={heading}>
      <h2 id={heading}>{learning.kind === 'spell' ? 'Build the word' : 'Count and answer'}</h2>
      {learning.kind === 'spell' ? (
        <SpellTiles
          tiles={learning.tiles}
          length={learning.length}
          solution={reveal ? String(reveal.solution) : undefined}
          onSubmit={onAnswer}
        />
      ) : (
        <CountAnswer
          left={learning.left}
          operator={learning.operator}
          right={learning.right}
          objects={learning.objects}
          max={learning.max}
          solution={reveal ? Number(reveal.solution) : undefined}
          onSubmit={onAnswer}
        />
      )}
      <div className="learning-feedback" role="status">
        {feedback?.kind === 'hint' && (
          <p className="learning-bubble">
            <span aria-hidden="true">💬 </span>
            <strong>{hintLead}</strong> {feedback.text}
          </p>
        )}
        {reveal && (
          <div className="learning-bubble reveal-bubble">
            <p>
              <span aria-hidden="true">✨ </span>
              <strong>Let’s solve it together.</strong> {reveal.text}
            </p>
            <p className="learning-solution">{solution}</p>
          </div>
        )}
      </div>
      {spokenFeedback && (
        <div className="learning-actions">
          <ReadAloudButton text={spokenFeedback}>
            {reveal ? 'Hear how to solve it' : 'Hear the clue'}
          </ReadAloudButton>
        </div>
      )}
      {reveal && (
        <div className="learning-actions">
          <button
            type="button"
            ref={continueButton}
            className="learning-submit"
            onClick={onContinue}
          >
            Continue the story
          </button>
        </div>
      )}
    </section>
  );
}
