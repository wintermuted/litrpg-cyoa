import { describe, expect, it } from 'vitest';
import { applyReveal, revealedCount } from './Typewriter';

const run = (text: string) => ({ node: { data: text } as Text, text });

describe('typewriter reveal', () => {
  it('advances at the configured rate and clamps to the passage length', () => {
    expect(revealedCount(0, 10, 80)).toBe(0);
    expect(revealedCount(50, 10, 80)).toBe(4);
    expect(revealedCount(10_000, 10, 80)).toBe(10);
  });

  it('fills text runs in document order without touching later runs early', () => {
    const runs = [run('Hello '), run('brave'), run(' world')];
    applyReveal(runs, 8);
    expect(runs.map((r) => r.node.data)).toEqual(['Hello ', 'br', '']);
    applyReveal(runs, 17);
    expect(runs.map((r) => r.node.data)).toEqual(['Hello ', 'brave', ' world']);
  });
});
