import { positiveWhole } from './statuses';
import { ID_RE, type BookDef, type GameState, type SkillDef, type SkillUsage } from './types';

/** Skills granted by the character's origin and level; derived, so nothing is saved. */
export function knownSkills(book: BookDef, state: GameState): SkillDef[] {
  const origin = state.player.origin;
  return (book.skills ?? []).filter(
    (skill) =>
      (!skill.origins || (origin !== undefined && skill.origins.includes(origin))) &&
      state.level >= (skill.level ?? 1),
  );
}

/** Rounds left before a used skill is ready again, counted from the next round. */
export function skillCooldownLeft(skill: SkillDef, state: GameState): number {
  const ready = state.combat?.skills?.[skill.id]?.ready;
  return ready === undefined || !state.combat ? 0 : Math.max(0, ready - (state.combat.round + 1));
}

/** Uses left this fight, or undefined for skills without a per-fight limit. */
export function skillUsesLeft(skill: SkillDef, state: GameState): number | undefined {
  if (skill.uses === undefined) return undefined;
  return Math.max(0, skill.uses - (state.combat?.skills?.[skill.id]?.used ?? 0));
}

/** Availability is evaluated before the round, so a stun blocks skills like any other action. */
export function skillUnavailableReason(
  book: BookDef,
  state: GameState,
  skill: SkillDef,
): string | undefined {
  if (!state.combat) return 'Skills can only be used in combat';
  if (!knownSkills(book, state).some((known) => known.id === skill.id)) return 'Not learned';
  if (skillUsesLeft(skill, state) === 0) return 'No uses left this fight';
  const cooldown = skillCooldownLeft(skill, state);
  if (cooldown) return `Ready in ${cooldown} ${cooldown === 1 ? 'round' : 'rounds'}`;
  if (state.combat.statuses?.player.some(({ kind }) => kind === 'stun')) return 'Stunned';
}

export function validSkillUsage(value: unknown): value is Record<string, SkillUsage> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.entries(value).every(
      ([id, usage]) =>
        ID_RE.test(id) &&
        !['__proto__', 'constructor', 'prototype'].includes(id) &&
        !!usage &&
        typeof usage === 'object' &&
        !Array.isArray(usage) &&
        Object.keys(usage).every((key) => key === 'used' || key === 'ready') &&
        positiveWhole(usage.used) &&
        (usage.ready === undefined || positiveWhole(usage.ready)),
    )
  );
}
