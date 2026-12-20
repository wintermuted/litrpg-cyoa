import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { ReadAloudButton, isReadAloud, useReadAloud } from './ReadAloud';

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
 * aloud as it is placed or taken back, when read-aloud is ready.
 */
export function SpellTiles({ tiles, length, solution, onSubmit }: SpellTilesProps) {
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
    // The letter buttons are the controls; the group only adds typing shortcuts for them.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div
      className="spell-tiles"
      role="group"
      aria-describedby={instructions}
      ref={root}
      onKeyDown={onKeyDown}
    >
      {!shown && (
        <p id={instructions} className="learning-instructions">
          Tap a letter to add it. Tap a letter in your word to take it back. You can also drag
          letters, or type them and press Enter.
        </p>
      )}
      <ol className="spell-slots" aria-label="Your word">
        {letters.map((letter, index) => (
          // Dropping is a pointer shortcut; the letter buttons place and remove letters too.
          // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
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
                aria-label={`Space ${index + 1}: ${letter}. Take it back`}
                onClick={() => remove(index)}
              >
                {letter}
              </button>
            ) : (
              <span className={`spell-slot ${shown ? 'filled shown' : 'vacant'}`}>
                {letter ? (
                  <>
                    <span aria-hidden="true">{letter}</span>
                    <span className="visually-hidden">{`Space ${index + 1}: ${letter}`}</span>
                  </>
                ) : (
                  <span className="visually-hidden">{`Space ${index + 1}: empty`}</span>
                )}
              </span>
            )}
          </li>
        ))}
      </ol>
      {shown && (
        <div className="learning-actions">
          <ReadAloudButton text={solution}>Hear the word</ReadAloudButton>
        </div>
      )}
      {!shown && (
        <>
          <ul className="spell-bank" aria-label="Letter tiles">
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
                    used.has(index) ? `Letter ${letter}, in your word` : `Letter ${letter}`
                  }
                  onClick={() => place(index)}
                  onDragStart={(event) => {
                    event.dataTransfer?.setData('text/plain', letter);
                    setDragged(index);
                  }}
                  onDragEnd={() => setDragged(null)}
                >
                  {letter}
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
              Check my word
            </button>
            <ReadAloudButton text={letters.join('')}>Hear my word</ReadAloudButton>
            <button
              type="button"
              className="ghost"
              disabled={!used.size}
              onClick={() => {
                setSlots(Array(length).fill(null));
                pendingFocus.current = () => tileButtons.current[0];
              }}
            >
              Start over
            </button>
          </div>
        </>
      )}
    </div>
  );
}
