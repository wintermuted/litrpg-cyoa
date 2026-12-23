import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ReadAloudButton, isReadAloud, useReadAloud } from './ReadAloud';
import { useFormatters } from '../i18n/formatters';
import { CONTENT_ATTRIBUTES } from './content';

/** Props for {@link SpellTiles}. */
export interface SpellTilesProps {
  /** The lowercase letters to build the word from, including distractors, in display order. */
  tiles: string[];
  /** The number of letters in the word. */
  length: number;
  /**
   * The word a character is demonstrating; locks the tiles and fills every space. The user
   * builds their own word when unset.
   */
  solution?: string;
  /** Called when the user checks their word, with the letters of every space joined. */
  onSubmit: (word: string) => void;
}

/**
 * Lets the user build a word from letter tiles by tapping, dragging or typing. Says each letter
 * aloud as it is placed or taken back, when read-aloud is ready. The letters are English, which
 * the puzzle spells in; the labels around them follow the reader's language.
 */
export function SpellTiles({ tiles, length, solution, onSubmit }: SpellTilesProps) {
  const { t } = useTranslation();
  const formatters = useFormatters();
  const [slots, setSlots] = useState<(number | null)[]>(() => Array(length).fill(null));
  const [dragged, setDragged] = useState<number | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const tileButtons = useRef<(HTMLButtonElement | null)[]>([]);
  const check = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<(() => HTMLElement | null | undefined) | undefined>(undefined);
  const instructions = useId();
  const voiceOwner = useId();
  const readAloud = useReadAloud();
  // Upper case makes voices say the letter's name rather than read "a" as a word.
  const sayLetter = (letter: string) => {
    if (readAloud.status === 'ready') readAloud.speaker?.speak(letter.toUpperCase(), voiceOwner);
  };
  useEffect(() => {
    const target = pendingFocus.current?.();
    pendingFocus.current = undefined;
    target?.focus();
  });

  const shown = solution !== undefined;
  const used = new Set(slots.filter((slot): slot is number => slot !== null));
  const full = slots.every((slot) => slot !== null);
  const focusInside = () => !!root.current?.contains(document.activeElement);

  const place = (tile: number, at = slots.indexOf(null)) => {
    if (shown || used.has(tile) || at < 0) return;
    const wasFocused = document.activeElement === tileButtons.current[tile];
    const next = [...slots];
    next[at] = tile;
    setSlots(next);
    sayLetter(tiles[tile]);
    if (!focusInside()) return;
    const nextFull = next.every((slot) => slot !== null);
    if (wasFocused || nextFull)
      pendingFocus.current = () => {
        if (nextFull) return check.current;
        const free = tiles.findIndex((_, index) => !next.includes(index));
        return tileButtons.current[free];
      };
  };

  const remove = (at: number) => {
    const tile = slots[at];
    if (shown || tile === null) return;
    const focused = focusInside();
    setSlots(slots.map((slot, index) => (index === at ? null : slot)));
    sayLetter(tiles[tile]);
    if (focused) pendingFocus.current = () => tileButtons.current[tile];
  };

  const submit = () => {
    if (shown || !full) return;
    onSubmit(slots.map((slot) => tiles[slot!]).join(''));
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (shown || event.altKey || event.ctrlKey || event.metaKey) return;
    if (/^[a-z]$/i.test(event.key)) {
      const tile = tiles.findIndex(
        (letter, index) => letter === event.key.toLowerCase() && !used.has(index),
      );
      if (tile < 0) return;
      event.preventDefault();
      place(tile);
    } else if (event.key === 'Backspace') {
      const last = slots.reduce<number>(
        (found, slot, index) => (slot === null ? found : index),
        -1,
      );
      if (last < 0) return;
      event.preventDefault();
      remove(last);
    } else if (event.key === 'Enter' && full && !isReadAloud(event.target)) {
      event.preventDefault();
      submit();
    }
  };

  const letters = shown
    ? solution.split('')
    : slots.map((slot) => (slot === null ? '' : tiles[slot]));
  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- The letter buttons are the controls; the group only adds typing shortcuts for them.
    <div
      className="spell-tiles"
      role="group"
      aria-describedby={instructions}
      ref={root}
      onKeyDown={onKeyDown}
    >
      {!shown && (
        <p id={instructions} className="learning-instructions">
          {t('reader.spell.instructions')}
        </p>
      )}
      {/* The slots spell an English word, so they stay left to right in a right-to-left page. */}
      <ol className="spell-slots" dir="ltr" aria-label={t('reader.spell.yourWord')}>
        {letters.map((letter, index) => {
          const position = formatters.number(index + 1);
          return (
            // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Dropping is a pointer shortcut; the letter buttons place and remove letters too.
            <li
              key={index}
              onDragOver={(event) => {
                if (dragged !== null) event.preventDefault();
              }}
              onDrop={(event) => {
                event.preventDefault();
                if (dragged !== null) place(dragged, index);
                setDragged(null);
              }}
            >
              {letter && !shown ? (
                <button
                  type="button"
                  className="spell-slot filled"
                  aria-label={t('reader.spell.takeBack', { position, letter })}
                  onClick={() => remove(index)}
                >
                  <span {...CONTENT_ATTRIBUTES}>{letter}</span>
                </button>
              ) : (
                <span className={`spell-slot ${shown ? 'filled shown' : 'vacant'}`}>
                  {letter ? (
                    <>
                      <span aria-hidden="true" {...CONTENT_ATTRIBUTES}>
                        {letter}
                      </span>
                      <span className="visually-hidden">
                        {t('reader.spell.space', { position, letter })}
                      </span>
                    </>
                  ) : (
                    <span className="visually-hidden">
                      {t('reader.spell.spaceEmpty', { position })}
                    </span>
                  )}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {shown && (
        <div className="learning-actions">
          <ReadAloudButton text={solution}>{t('reader.spell.hearWord')}</ReadAloudButton>
        </div>
      )}
      {!shown && (
        <>
          <ul className="spell-bank" aria-label={t('reader.spell.tiles')}>
            {tiles.map((letter, index) => (
              <li key={index}>
                <button
                  type="button"
                  className="spell-tile"
                  ref={(node) => {
                    tileButtons.current[index] = node;
                  }}
                  disabled={used.has(index)}
                  draggable={!used.has(index)}
                  aria-label={
                    used.has(index)
                      ? t('reader.spell.letterUsed', { letter })
                      : t('reader.spell.letter', { letter })
                  }
                  onClick={() => place(index)}
                  onDragStart={(event) => {
                    event.dataTransfer?.setData('text/plain', letter);
                    setDragged(index);
                  }}
                  onDragEnd={() => setDragged(null)}
                >
                  <span {...CONTENT_ATTRIBUTES}>{letter}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="learning-actions">
            <button
              type="button"
              ref={check}
              className="learning-submit"
              disabled={!full}
              onClick={submit}
            >
              {t('reader.spell.check')}
            </button>
            <ReadAloudButton text={letters.join('')}>
              {t('reader.spell.hearMyWord')}
            </ReadAloudButton>
            <button
              type="button"
              className="ghost"
              disabled={!used.size}
              onClick={() => {
                setSlots(Array(length).fill(null));
                pendingFocus.current = () => tileButtons.current[0];
              }}
            >
              {t('reader.spell.startOver')}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
