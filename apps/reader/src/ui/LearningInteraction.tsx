import { useEffect, useId, useRef } from 'react';
import { getLearningFeedback, type BookDef, type GameState } from '@litrpg-cyoa/engine';
import { CountAnswer } from './CountAnswer';
import { SpellTiles } from './SpellTiles';

const HINT_LEADS = ['Good try! Here’s a clue:', 'You’re getting closer! Another clue:'];

/**
 * Plays the passage's learning interaction. Retries happen in place, and after the
 * demonstration the same component offers the shared continuation. Key it by passage
 * so a new interaction starts with empty answers.
 */
export function LearningInteraction({
  book,
  state,
  onAnswer,
  onContinue,
}: {
  book: BookDef;
  state: GameState;
  onAnswer: (answer: string | number) => void;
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
            <strong>{HINT_LEADS[Math.min(learning.attempts, HINT_LEADS.length) - 1]}</strong>{' '}
            {feedback.text}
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
