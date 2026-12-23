/** English names for the game's built-in terms, shared by every screen. */
export default {
  element: {
    physical: 'Physical',
    fire: 'Fire',
    frost: 'Frost',
    lightning: 'Lightning',
    poison: 'Poison',
  },
  status: {
    poison: 'Poison',
    bleed: 'Bleed',
    stun: 'Stun',
    weakened: 'Weakened',
    strengthened: 'Strengthened',
    fortified: 'Fortified',
    regen: 'Regeneration',
  },
  affinity: {
    weak: 'Weak to {{elements}}',
    resist: 'Resists {{elements}}',
    immune: 'Immune to {{elements}}',
  },
  rounds_one: '{{count}} round',
  rounds_other: '{{count}} rounds',
  /** Dice notation, such as "1d6": the number of dice, then the number of sides on each. */
  dice: '{{number}}d{{sides}}',
  /** Dice notation with a signed modifier added to the roll, such as "1d6+2" or "2d4-1". */
  diceModifier: '{{number}}d{{sides}}{{modifier}}',
} as const;
