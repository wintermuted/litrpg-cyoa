// @vitest-environment jsdom

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { compileBook, newGame } from '@litrpg-cyoa/engine';
import { expect, it, vi } from 'vitest';
import { SaveMenu } from './SaveMenu';

const result = compileBook('saves', 'title: Saves\nstart: start\n', [
  { file: 'story.md', text: '## start\nThe end.' },
]);
if (!result.book) throw new Error(result.errors.join('\n'));
const book = result.book;

it('closes on a backdrop click but not on a click inside the dialog', () => {
  const node = document.createElement('div');
  document.body.append(node);
  const root = createRoot(node);
  const onClose = vi.fn();
  try {
    act(() =>
      root.render(<SaveMenu book={book} state={null} onLoad={() => {}} onClose={onClose} />),
    );
    act(() => node.querySelector<HTMLElement>('[role="dialog"] h2')!.click());
    expect(onClose).not.toHaveBeenCalled();
    act(() => node.querySelector<HTMLElement>('.modal-backdrop')!.click());
    expect(onClose).toHaveBeenCalledOnce();
  } finally {
    act(() => root.unmount());
    node.remove();
  }
});

it('shows the turn of a save whose time is missing instead of failing to open', () => {
  localStorage.setItem('litrpg-cyoa:saves:1', JSON.stringify({ state: newGame(book, 1) }));
  const node = document.createElement('div');
  document.body.append(node);
  const root = createRoot(node);
  try {
    act(() =>
      root.render(<SaveMenu book={book} state={null} onLoad={() => {}} onClose={() => {}} />),
    );
    expect(node.querySelector('.slots li .muted')?.textContent).toBe('Turn 1');
  } finally {
    act(() => root.unmount());
    node.remove();
    localStorage.clear();
  }
});
