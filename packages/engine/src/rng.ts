export interface Rng {
  next(): number;
  int(min: number, max: number): number;
  readonly seed: number;
}

export type DiceOverride = 'min' | 'max' | number;

/** Seedable mulberry32 generator. `seed` exposes the current state so it can be persisted. */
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

export function randomSeed(): number {
  return Math.floor(Math.random() * 2 ** 32) >>> 0;
}
