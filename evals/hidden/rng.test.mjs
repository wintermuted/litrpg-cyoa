// The hidden test for forced-roll-repair. The runner copies it to
// packages/engine/src/rng.hidden.test.mjs after the agent has finished, so the agent never sees it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRng } from './rng.ts';

test('a forced roll consumes exactly one draw, like an ordinary roll', () => {
  for (const [override, value] of [
    ['min', 1],
    ['max', 6],
    [4, 4],
  ]) {
    const forced = createRng(42, override);
    const ordinary = createRng(42);
    assert.equal(forced.int(1, 6), value);
    ordinary.int(1, 6);
    assert.equal(forced.seed, ordinary.seed, `state after forcing ${override}`);
    const resumedForced = createRng(forced.seed);
    const resumedOrdinary = createRng(ordinary.seed);
    for (let roll = 0; roll < 5; roll += 1) {
      assert.equal(resumedForced.int(1, 20), resumedOrdinary.int(1, 20));
    }
  }
});

test('an invalid forced roll still throws', () => {
  assert.throws(() => createRng(1, 7).int(1, 6));
  assert.throws(() => createRng(1, 2.5).int(1, 6));
});

test('ordinary rolls stay in range and repeat for the same seed', () => {
  const first = createRng(123);
  const second = createRng(123);
  for (let roll = 0; roll < 100; roll += 1) {
    const value = first.int(1, 6);
    assert.ok(value >= 1 && value <= 6, `${value} is from 1 to 6`);
    assert.equal(value, second.int(1, 6));
  }
});
