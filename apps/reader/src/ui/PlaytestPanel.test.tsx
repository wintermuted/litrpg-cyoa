// @vitest-environment jsdom

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { compileBook, newGame, type GameState } from '@litrpg-cyoa/engine';
import { afterEach, describe, expect, it, vi } from 'vitest';
import i18n from '../i18n/config';
import { PlaytestPanel } from './PlaytestPanel';

const compiled = compileBook('playtest', 'title: Playtest\nstart: start\n', [
  { file: 'story.md', text: '## start\nThe end.' },
]);
if (!compiled.book) throw new Error(compiled.errors.join('\n'));
const book = compiled.book;

type Field = 'stats' | 'inventory' | 'flags';
type Problem = 'empty' | 'invalid' | 'notObject';

const FIELDS: Field[] = ['stats', 'inventory', 'flags'];
const INPUTS: [Problem, string][] = [
  ['empty', '  '],
  ['invalid', '{not json'],
  ['notObject', '[1, 2]'],
];

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

/** Renders the playtest panel for a new game and returns helpers to fill in and apply its form. */
function renderPanel(panelBook = book) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const node = document.createElement('div');
  document.body.append(node);
  const root = createRoot(node);
  const onMove = vi.fn<(move: () => GameState) => void>();
  act(() =>
    root.render(
      <PlaytestPanel
        book={panelBook}
        state={newGame(panelBook, 1)}
        override={undefined}
        onOverride={() => {}}
        onMove={onMove}
      />,
    ),
  );
  cleanup = () => {
    act(() => root.unmount());
    node.remove();
    vi.unstubAllGlobals();
  };
  const field = (name: Field) => node.querySelector<HTMLTextAreaElement>(`#playtest-${name}`)!;
  const type = (name: Field, value: string) =>
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(
        field(name),
        value,
      );
      field(name).dispatchEvent(new Event('input', { bubbles: true }));
    });
  const apply = () =>
    act(() =>
      [...node.querySelectorAll('button')]
        .find((button) => button.textContent === i18n.t('battler.playtest.apply'))!
        .click(),
    );
  const message = (name: Field) => {
    const id = field(name).getAttribute('aria-describedby');
    return id ? document.getElementById(id) : null;
  };
  const number = (name: 'xp' | 'level' | 'points') =>
    node.querySelector<HTMLInputElement>(`#playtest-${name}`)!;
  const enter = (name: 'xp' | 'level' | 'points', value: string) =>
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
        number(name),
        value,
      );
      number(name).dispatchEvent(new Event('input', { bubbles: true }));
    });
  return { field, type, apply, message, onMove, number, enter };
}

describe.each(['en', 'en-XA', 'en-Arab'])('the playtest JSON fields in %s', (locale) => {
  for (const name of FIELDS) {
    for (const [problem, text] of INPUTS) {
      it(`report ${problem} ${name} beside the field and focus it`, async () => {
        await i18n.changeLanguage(locale);
        const { field, type, apply, message, onMove } = renderPanel();
        type(name, text);
        apply();
        expect(onMove).not.toHaveBeenCalled();
        expect(field(name).getAttribute('aria-invalid')).toBe('true');
        expect(document.activeElement).toBe(field(name));
        const label = i18n.t(`battler.playtest.${name}`);
        expect(message(name)?.textContent).toBe(
          i18n.t(`battler.playtest.errors.${problem}`, { field: label }),
        );
        expect(message(name)?.textContent).toContain(label);
        expect(field(name).nextElementSibling).toBe(message(name));
        for (const other of FIELDS.filter((entry) => entry !== name)) {
          expect(field(other).hasAttribute('aria-invalid')).toBe(false);
          expect(message(other)).toBeNull();
        }
      });
    }
  }
});

it('focuses the first invalid field when several are invalid', () => {
  const { field, type, apply, message } = renderPanel();
  type('inventory', '');
  type('flags', '{');
  apply();
  expect(document.activeElement).toBe(field('inventory'));
  expect(field('stats').hasAttribute('aria-invalid')).toBe(false);
  expect(message('inventory')?.textContent).toBe(
    'Inventory (JSON) is empty. Enter a JSON object in braces.',
  );
  expect(message('flags')?.textContent).toBe(
    "Flags (JSON) isn't valid JSON. Check its quotes, commas and braces.",
  );
});

it('clears a field error when the field is edited and applies valid edits', () => {
  const { field, type, apply, message, onMove } = renderPanel();
  type('stats', '{');
  apply();
  expect(field('stats').getAttribute('aria-invalid')).toBe('true');
  type('stats', '{}');
  expect(field('stats').hasAttribute('aria-invalid')).toBe(false);
  expect(message('stats')).toBeNull();
  apply();
  expect(onMove).toHaveBeenCalledOnce();
  expect(onMove.mock.calls[0][0]().scene.passageId).toBe('start');
});

it('keeps the level and stat points while the XP field is cleared and retyped', () => {
  const leveled = compileBook(
    'leveled',
    'title: Leveled\nstart: start\nleveling: { thresholds: [0, 10], pointsPerLevel: 3 }\n',
    [{ file: 'story.md', text: '## start\n{xp: +10}\nThe end.' }],
  ).book!;
  const { number, enter } = renderPanel(leveled);
  const values = () => [number('xp').value, number('level').value, number('points').value];
  expect(values()).toEqual(['10', '2', '3']);
  enter('xp', '');
  expect(values()).toEqual(['', '2', '3']);
  enter('xp', '10');
  expect(values()).toEqual(['10', '2', '3']);
  enter('xp', '0');
  expect(values()).toEqual(['0', '1', '0']);
});
