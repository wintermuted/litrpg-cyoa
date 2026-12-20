// @vitest-environment jsdom

import { afterEach, expect, it, vi } from 'vitest';
import { playCombatEffects, prefersReducedMotion } from './combatEffects';

afterEach(() => {
  delete document.documentElement.dataset.reducedMotion;
  vi.unstubAllGlobals();
});

const systemPrefersReducedMotion = (matches: boolean) =>
  vi.stubGlobal('matchMedia', () => ({ matches }));

it('follows the reader Motion setting over the system preference', () => {
  systemPrefersReducedMotion(false);
  document.documentElement.dataset.reducedMotion = 'true';
  expect(prefersReducedMotion()).toBe(true);

  systemPrefersReducedMotion(true);
  document.documentElement.dataset.reducedMotion = 'false';
  expect(prefersReducedMotion()).toBe(false);
});

it('follows the system preference until the reader applies a setting', () => {
  systemPrefersReducedMotion(true);
  expect(prefersReducedMotion()).toBe(true);
  systemPrefersReducedMotion(false);
  expect(prefersReducedMotion()).toBe(false);
});

it('plays no effects when the reader setting reduces motion', () => {
  systemPrefersReducedMotion(false);
  document.documentElement.dataset.reducedMotion = 'true';
  const layer = document.createElement('div');
  playCombatEffects(layer, [{ kind: 'player-hit', amount: 3 }]);
  expect(layer.childElementCount).toBe(0);
});
