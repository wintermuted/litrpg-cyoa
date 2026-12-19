/** A seeded random number generator. */
export interface Rng {
  /** Returns a random number from 0 up to, but not including, 1. */
  next(): number;
  /**
   * Returns a random whole number from `min` to `max`, inclusive. A forced value still advances
   * the generator by one draw.
   *
   * @throws `Error` if a forced value isn't a whole number from `min` to `max`.
   */
  int(min: number, max: number): number;
  /** The current state, which can be saved and passed to `createRng` to resume. */
  readonly seed: number;
}

/** A forced result for every die: the lowest face, the highest face, or a fixed number. */
export type DiceOverride = 'min' | 'max' | number;

/**
 * Creates a seedable mulberry32 generator. `seed` exposes the current state so it can be
 * persisted.
 *
 * @param seed - The starting state, converted to an unsigned 32-bit integer.
 * @param override - A forced result for every `int` call. Omit for real rolls.
 */
export function createRng(seed: number, override?: DiceOverride): Rng {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min, max) => {
      const forced = override === 'min' ? min : override === 'max' ? max : override;
      if (forced !== undefined && (!Number.isSafeInteger(forced) || forced < min || forced > max)) {
        throw new Error(`Forced die must be a whole number between ${min} and ${max}`);
      }
      const rolled = min + Math.floor(next() * (max - min + 1));
      return forced ?? rolled;
    },
    get seed() {
      return s;
    },
  };
}

/** Returns a random unsigned 32-bit seed from `Math.random`. */
export function randomSeed(): number {
  return Math.floor(Math.random() * 2 ** 32) >>> 0;
}
