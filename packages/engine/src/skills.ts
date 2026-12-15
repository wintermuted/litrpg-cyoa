import type { BookDef, GameState, SkillDef } from './types';

export function learnedSkills(
  book: BookDef,
  { player, level }: Pick<GameState, 'player' | 'level'>,
) {
  const ids = new Set(book.origins?.find(({ id }) => id === player.origin)?.skills);
  for (const [minimum, skills] of Object.entries(book.leveling?.skills ?? {})) {
    if (Number(minimum) <= level) for (const id of skills) ids.add(id);
  }
  return book.skills?.filter(({ id }) => ids.has(id)) ?? [];
}

export function combatSkillAvailability(skill: SkillDef, state: GameState) {
  const combat = state.combat;
  const prior =
    combat?.skillUses && Object.hasOwn(combat.skillUses, skill.id)
      ? combat.skillUses[skill.id]
      : undefined;
  const remaining =
    skill.usesPerFight === undefined
      ? undefined
      : Math.max(0, skill.usesPerFight - (prior?.uses ?? 0));
  const cooldown =
    combat && prior ? Math.max(0, (skill.cooldown ?? 0) - (combat.round - prior.lastRound)) : 0;
  const reason = !combat
    ? 'No active fight'
    : combat.statuses?.player.some(({ kind }) => kind === 'stun')
      ? 'Stunned: skills cannot be used'
      : remaining === 0
        ? 'No uses left this fight'
        : cooldown > 0
          ? `Ready in ${cooldown} ${cooldown === 1 ? 'round' : 'rounds'}`
          : undefined;
  return { remaining, cooldown, reason };
}
