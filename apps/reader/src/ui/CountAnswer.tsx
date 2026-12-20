import { useId, useState, type KeyboardEvent } from 'react';
import { ReadAloudButton, isReadAloud } from './ReadAloud';

/** Props for {@link CountAnswer}. */
export interface CountAnswerProps {
  /** The number of objects in the first group. */
  left: number;
  /** Whether the right group is added to the left one or taken away from it. */
  operator: '+' | '-';
  /** The number of objects added, or taken away from the left group. */
  right: number;
  /** The plural name of the objects to count, such as `apples`. Also picks their icon. */
  objects: string;
  /** The largest answer the number pad accepts. It also limits how many digits can be entered. */
  max: number;
  /**
   * The answer a character is demonstrating; locks the number pad. The user enters their own
   * answer when unset.
   */
  solution?: number;
  /** Called when the user checks their answer, with the number they entered. */
  onSubmit: (answer: number) => void;
}

const ICONS: Record<string, string> = {
  acorn: '🌰',
  apple: '🍎',
  berry: '🫐',
  bird: '🐦',
  book: '📘',
  candle: '🕯️',
  coin: '🪙',
  cookie: '🍪',
  egg: '🥚',
  feather: '🪶',
  fish: '🐟',
  flower: '🌸',
  gem: '💎',
  glowstone: '💎',
  heart: '❤️',
  key: '🔑',
  lantern: '🏮',
  leaf: '🍃',
  moon: '🌙',
  mushroom: '🍄',
  shell: '🐚',
  star: '⭐',
  stone: '🪨',
};

/**
 * Returns the emoji for the objects in a counting problem, matched on the last word of their
 * name in singular or plural form, or a blue circle when there is no match.
 */
export function objectIcon(objects: string): string {
  const word = objects.trim().toLowerCase().split(/\s+/).pop() ?? '';
  const forms = [word, word.replace(/ies$/, 'y'), word.replace(/es$/, ''), word.replace(/s$/, '')];
  return forms.map((form) => ICONS[form]).find(Boolean) ?? '🔵';
}

/** Shows a group of objects to count, with the last `removed` of them marked as taken away. */
function ObjectGroup({
  count,
  removed = 0,
  icon,
  label,
}: {
  /** The number of objects in the group. */
  count: number;
  /** The number of objects shown as taken away, from the end. Defaults to `0`. */
  removed?: number;
  /** The emoji shown for each object. */
  icon: string;
  /** The accessible description of the group, read instead of the emoji. */
  label: string;
}) {
  return (
    <div className="count-group" role="img" aria-label={label}>
      {Array.from({ length: count }, (_, index) => (
        <span
          key={index}
          className={index >= count - removed ? 'count-object removed' : 'count-object'}
          aria-hidden="true"
        >
          {icon}
        </span>
      ))}
    </div>
  );
}

/**
 * Shows groups of objects to count and lets the user enter the answer on a large number pad or
 * by typing it.
 */
export function CountAnswer({
  left,
  operator,
  right,
  objects,
  max,
  solution,
  onSubmit,
}: CountAnswerProps) {
  const [entry, setEntry] = useState('');
  const instructions = useId();
  const shown = solution !== undefined;
  const digits = String(max).length;
  const icon = objectIcon(objects);
  const word = operator === '+' ? 'plus' : 'minus';

  const add = (digit: string) => {
    if (shown) return;
    setEntry((current) => {
      if (current.length >= digits) return current;
      const next = current === '0' ? digit : current + digit;
      return Number(next) <= max ? next : current;
    });
  };
  const backspace = () => setEntry((current) => current.slice(0, -1));
  const submit = () => {
    if (shown || !entry) return;
    onSubmit(Number(entry));
    setEntry('');
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (shown || event.altKey || event.ctrlKey || event.metaKey) return;
    if (/^\d$/.test(event.key)) add(event.key);
    else if (event.key === 'Backspace') backspace();
    else if (event.key === 'Escape' || event.key === 'Delete') setEntry('');
    else if (event.key === 'Enter' && entry && !isReadAloud(event.target)) submit();
    else return;
    event.preventDefault();
  };

  const answer = shown ? String(solution) : entry;
  const problem =
    operator === '+'
      ? `${left} ${objects}, and ${right} more ${objects}.`
      : `${left} ${objects}, with ${right} taken away.`;
  const spoken = shown
    ? `${left} ${word} ${right} equals ${solution}.`
    : `${problem} ${left} ${word} ${right} equals what?`;
  return (
    // The number pad's buttons are the controls; the group only adds typing shortcuts for them.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div
      className="count-answer"
      role="group"
      aria-describedby={instructions}
      onKeyDown={onKeyDown}
    >
      <div className="count-groups">
        {operator === '+' ? (
          <>
            <ObjectGroup count={left} icon={icon} label={`${left} ${objects}`} />
            <span className="count-operator" aria-hidden="true">
              +
            </span>
            <ObjectGroup count={right} icon={icon} label={`${right} more ${objects}`} />
          </>
        ) : (
          <ObjectGroup
            count={left}
            removed={right}
            icon={icon}
            label={`${left} ${objects}, with ${right} taken away`}
          />
        )}
      </div>
      <p className="math-equation">
        <span aria-hidden="true">
          {left} {operator === '+' ? '+' : '−'} {right} ={' '}
        </span>
        <span className="visually-hidden">
          {left} {word} {right} equals
        </span>
        <output
          className={shown ? 'math-answer shown' : 'math-answer'}
          aria-label={shown ? 'Answer' : 'Your answer'}
        >
          {answer || '?'}
        </output>
      </p>
      <div className="learning-actions">
        <ReadAloudButton text={spoken}>
          {shown ? 'Hear the answer' : 'Hear the problem'}
        </ReadAloudButton>
      </div>
      {!shown && (
        <>
          <p id={instructions} className="learning-instructions">
            Count, then tap the numbers. You can also type them and press Enter.
          </p>
          <div className="number-pad" aria-label="Number pad" role="group">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map((digit) => (
              <button type="button" key={digit} onClick={() => add(digit)}>
                {digit}
              </button>
            ))}
            <button
              type="button"
              className="ghost"
              aria-label="Delete the last number"
              aria-disabled={!entry}
              onClick={backspace}
            >
              ⌫
            </button>
            <button
              type="button"
              className="ghost"
              aria-disabled={!entry}
              onClick={() => setEntry('')}
            >
              Clear
            </button>
          </div>
          <div className="learning-actions">
            <button
              type="button"
              className="learning-submit"
              aria-disabled={!entry}
              onClick={submit}
            >
              Check my answer
            </button>
          </div>
        </>
      )}
    </div>
  );
}
