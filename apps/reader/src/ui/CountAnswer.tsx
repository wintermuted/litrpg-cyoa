import { useId, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ReadAloudButton, isReadAloud, useSpeechPrompt } from './ReadAloud';
import { useFormatters } from '../i18n/formatters';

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

/** The number pad's digit keys, in the order they are shown. */
const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];

/** The decorative plus sign between the groups of an addition. */
const PLUS_SIGN = '+';

/** The placeholder shown in the answer box before a number is entered. */
const NO_ANSWER = '?';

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
 * by typing it. Numbers and read-aloud follow the reader's language; the object names stay
 * English.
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
  const { t } = useTranslation();
  const formatters = useFormatters();
  const prompt = useSpeechPrompt();
  const [entry, setEntry] = useState('');
  const instructions = useId();
  const shown = solution !== undefined;
  const digits = String(max).length;
  const icon = objectIcon(objects);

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
  const number = (value: number) => formatters.number(value, { useGrouping: false });
  const terms = { left: number(left), right: number(right) };
  const spoken = prompt((t, format) => {
    const values = {
      left: format.number(left, { useGrouping: false }),
      right: format.number(right, { useGrouping: false }),
    };
    if (solution !== undefined) {
      const sum = { ...values, answer: format.number(solution, { useGrouping: false }) };
      return t(
        operator === '+' ? 'reader.readAloud.answerPlus' : 'reader.readAloud.answerMinus',
        sum,
      );
    }
    return t(operator === '+' ? 'reader.readAloud.problemPlus' : 'reader.readAloud.problemMinus', {
      ...values,
      objects,
    });
  });
  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- The number pad's buttons are the controls; the group only adds typing shortcuts for them.
    <div
      className="count-answer"
      role="group"
      aria-describedby={instructions}
      onKeyDown={onKeyDown}
    >
      <div className="count-groups">
        {operator === '+' ? (
          <>
            <ObjectGroup
              count={left}
              icon={icon}
              label={t('reader.count.group', { number: terms.left, objects })}
            />
            <span className="count-operator" aria-hidden="true">
              {PLUS_SIGN}
            </span>
            <ObjectGroup
              count={right}
              icon={icon}
              label={t('reader.count.groupMore', { number: terms.right, objects })}
            />
          </>
        ) : (
          <ObjectGroup
            count={left}
            removed={right}
            icon={icon}
            label={t('reader.count.groupTakenAway', {
              number: terms.left,
              objects,
              removed: terms.right,
            })}
          />
        )}
      </div>
      <p className="math-equation">
        <span aria-hidden="true">
          {t(operator === '+' ? 'reader.count.promptPlus' : 'reader.count.promptMinus', terms)}{' '}
        </span>
        <span className="visually-hidden">
          {t(operator === '+' ? 'reader.count.spokenPlus' : 'reader.count.spokenMinus', terms)}
        </span>
        <output
          className={shown ? 'math-answer shown' : 'math-answer'}
          aria-label={shown ? t('reader.count.answer') : t('reader.count.yourAnswer')}
        >
          {answer ? number(Number(answer)) : NO_ANSWER}
        </output>
      </p>
      <div className="learning-actions">
        <ReadAloudButton text={[spoken]}>
          {shown ? t('reader.count.hearAnswer') : t('reader.count.hearProblem')}
        </ReadAloudButton>
      </div>
      {!shown && (
        <>
          <p id={instructions} className="learning-instructions">
            {t('reader.count.instructions')}
          </p>
          <div className="number-pad" aria-label={t('reader.count.numberPad')} role="group">
            {DIGITS.map((digit) => (
              <button type="button" key={digit} onClick={() => add(digit)}>
                {number(Number(digit))}
              </button>
            ))}
            <button
              type="button"
              className="ghost"
              aria-label={t('reader.count.deleteLast')}
              aria-disabled={!entry}
              onClick={backspace}
            >
              {t('reader.count.backspace')}
            </button>
            <button
              type="button"
              className="ghost"
              aria-disabled={!entry}
              onClick={() => setEntry('')}
            >
              {t('reader.count.clear')}
            </button>
          </div>
          <div className="learning-actions">
            <button
              type="button"
              className="learning-submit"
              aria-disabled={!entry}
              onClick={submit}
            >
              {t('reader.count.check')}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
