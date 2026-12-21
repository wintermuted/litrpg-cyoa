import { useEffect, useId, useRef } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { getLearningFeedback, type BookDef, type GameState } from '@litrpg-cyoa/engine';
import { CountAnswer } from './CountAnswer';
import { ReadAloudButton } from './ReadAloud';
import { SpellTiles } from './SpellTiles';
import { useFormatters } from '../i18n/formatters';

/**
 * The English words read aloud before each clue, by wrong attempt. Read-aloud uses an English
 * voice, so it speaks English whatever language the reader shows.
 */
const SPOKEN_HINT_LEADS = ['Good try! Here’s a clue:', 'You’re getting closer! Another clue:'];

/** The catalog keys of the words shown before each clue, by wrong attempt. */
const HINT_LEADS = ['reader.learning.firstHint', 'reader.learning.laterHint'] as const;

/** The decorative icon before a clue. */
const HINT_ICON = '💬';
/** The decorative icon before the worked solution. */
const REVEAL_ICON = '✨';

/**
 * Lets the user play the passage's learning interaction: building a word from letter tiles or
 * answering a counting sum. Shows a clue after a wrong answer and, once the answer is revealed,
 * the worked solution and the shared continuation. Retries happen in place. Key it by passage
 * so a new interaction starts with empty answers. Renders nothing when the scene has no
 * learning interaction. Clues, words and read-aloud are the book's English; the labels around
 * them follow the reader's language.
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
  const { t } = useTranslation();
  const formatters = useFormatters();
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
    (learning.kind === 'spell' ? (
      <Trans
        i18nKey="reader.learning.wordIs"
        values={{ word: String(reveal.solution) }}
        components={{ content: <span lang="en" translate="no" /> }}
      />
    ) : (
      t(
        learning.operator === '+'
          ? 'reader.learning.equationPlus'
          : 'reader.learning.equationMinus',
        {
          left: formatters.number(learning.left),
          right: formatters.number(learning.right),
          answer: formatters.number(Number(reveal.solution)),
        },
      )
    ));
  const hintIndex =
    feedback?.kind === 'hint' ? Math.min(learning.attempts, HINT_LEADS.length) - 1 : undefined;
  const hintLead = hintIndex === undefined ? undefined : t(HINT_LEADS[hintIndex]);
  const spokenFeedback =
    feedback?.kind === 'hint' && hintIndex !== undefined
      ? `${SPOKEN_HINT_LEADS[hintIndex]} ${feedback.text}`
      : reveal
        ? `Let’s solve it together. ${reveal.text} ${
            learning.kind === 'spell'
              ? `The word is ${reveal.solution}.`
              : `${learning.left} ${learning.operator === '+' ? 'plus' : 'minus'} ${learning.right} equals ${reveal.solution}.`
          }`
        : '';
  return (
    <section className="learning" aria-labelledby={heading}>
      <h2 id={heading}>
        {learning.kind === 'spell'
          ? t('reader.learning.spellHeading')
          : t('reader.learning.countHeading')}
      </h2>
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
            <span aria-hidden="true">{HINT_ICON} </span>
            <strong>{hintLead}</strong>{' '}
            <span lang="en" translate="no">
              {feedback.text}
            </span>
          </p>
        )}
        {reveal && (
          <div className="learning-bubble reveal-bubble">
            <p>
              <span aria-hidden="true">{REVEAL_ICON} </span>
              <strong>{t('reader.learning.solveTogether')}</strong>{' '}
              <span lang="en" translate="no">
                {reveal.text}
              </span>
            </p>
            <p className="learning-solution">{solution}</p>
          </div>
        )}
      </div>
      {spokenFeedback && (
        <div className="learning-actions">
          <ReadAloudButton text={spokenFeedback}>
            {reveal ? t('reader.learning.hearSolution') : t('reader.learning.hearClue')}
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
            {t('reader.learning.continue')}
          </button>
        </div>
      )}
    </section>
  );
}
