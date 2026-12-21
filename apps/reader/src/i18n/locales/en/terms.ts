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
} as const;
