import type {
  CombatBuff,
  CombatDebuff,
  CombatSide,
  CombatState,
  CombatStatus,
  GameState,
  ItemDef,
} from './types';
import { engineError, type EngineMessage } from './messages';

/**
 * The English display name of each combat status.
 *
 * @deprecated Use the reader's translated status names instead.
 */
export const statusNames: Record<CombatStatus['kind'], string> = {
  poison: 'Poison',
  bleed: 'Bleed',
  stun: 'Stun',
  weakened: 'Weakened',
  strengthened: 'Strengthened',
  fortified: 'Fortified',
  regen: 'Regeneration',
};

/** Returns whether a value is a buff kind. */
export function isBuffKind(value: unknown): value is CombatBuff['kind'] {
  return value === 'strengthened' || value === 'fortified' || value === 'regen';
}

/** Returns whether a value is a debuff kind. */
export function isDebuffKind(value: unknown): value is CombatDebuff['kind'] {
  return value === 'poison' || value === 'bleed' || value === 'stun' || value === 'weakened';
}

/** Returns whether an item removes a status. Only debuffs can be cured. */
export function itemCuresStatus(item: ItemDef, kind: CombatStatus['kind']): boolean {
  return isDebuffKind(kind) && (item.cures === 'all' || (item.cures?.includes(kind) ?? false));
}

/** Returns whether an item can be used in combat: it heals, cures, inflicts or buffs. */
export function isCombatItem(item: ItemDef): boolean {
  return !!(item.heal || item.cures || item.inflicts || item.buffs);
}

/**
 * Returns why the player can't use an item in the current fight, or `undefined` if they can.
 * Availability is evaluated before the round; only a stun cure can act through stun.
 */
export function combatItemUnavailableReason(
  item: ItemDef,
  state: GameState,
): EngineMessage | undefined {
  if (!state.combat || !isCombatItem(item)) return { key: 'item.notCombat' };
  if (!(state.inventory[item.id] > 0)) return { key: 'item.noneOwned' };
  const statuses = state.combat.statuses?.player ?? [];
  if (statuses.some(({ kind }) => kind === 'stun') && !itemCuresStatus(item, 'stun'))
    return { key: 'item.stunned' };
  if (
    !item.heal &&
    !item.inflicts &&
    !item.buffs &&
    !statuses.some(({ kind }) => itemCuresStatus(item, kind))
  )
    return { key: 'item.noStatusToCure' };
}

/** Returns whether a value is a safe integer of at least 1. */
export function positiveWhole(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;
}

/** Returns whether a value is a plain object, not `null` or an array. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Returns whether a value is a well-formed status: a known kind, at least one round, an amount of
 * at least 1 unless it is a stun, and no other fields.
 */
function isStatus(value: unknown): value is CombatStatus {
  if (
    !isRecord(value) ||
    !(isDebuffKind(value.kind) || isBuffKind(value.kind)) ||
    !positiveWhole(value.rounds)
  )
    return false;
  return (
    Object.keys(value).every(
      (key) => key === 'kind' || key === 'rounds' || (key === 'amount' && value.kind !== 'stun'),
    ) &&
    (value.kind === 'stun' || positiveWhole(value.amount))
  );
}

/**
 * Returns whether a value is a valid saved status map: `player` and `enemy` lists of well-formed
 * statuses, at most one of each kind per side, and only debuffs on the enemy side.
 */
export function validCombatStatuses(value: unknown): value is NonNullable<CombatState['statuses']> {
  const validList = (list: unknown, side: CombatSide) =>
    Array.isArray(list) &&
    list.every((status) => isStatus(status) && (side === 'player' || isDebuffKind(status.kind))) &&
    new Set(list.map((status) => status.kind)).size === list.length;
  return (
    isRecord(value) &&
    Object.keys(value).every((key) => key === 'player' || key === 'enemy') &&
    validList(value.player, 'player') &&
    validList(value.enemy, 'enemy')
  );
}

/**
 * Applies a status to one side of an active combat draft, mutating it. Reapplication keeps the
 * longer duration and stronger amount.
 *
 * @returns The status as now active on that side.
 * @throws `EngineError` if the status is malformed, or if it is a buff aimed at the enemy.
 */
export function applyStatus(
  combat: CombatState,
  side: CombatSide,
  status: CombatStatus,
): CombatStatus {
  if (!isStatus(status)) throw engineError('errors.invalidStatus', 'Invalid combat status');
  if (side === 'enemy' && isBuffKind(status.kind))
    throw engineError('errors.buffTarget', 'Buffs can only target the player');
  const list = (combat.statuses ??= { player: [], enemy: [] })[side];
  const existing = list.find(({ kind }) => kind === status.kind);
  if (!existing) {
    const active = { ...status };
    list.push(active);
    return active;
  }
  existing.rounds = Math.max(existing.rounds, status.rounds);
  if (existing.kind !== 'stun' && status.kind !== 'stun')
    existing.amount = Math.max(existing.amount, status.amount);
  return existing;
}

/** Removes one status from an active combat draft and reports whether it was present. */
export function clearStatus(
  combat: CombatState,
  side: CombatSide,
  kind: CombatStatus['kind'],
): boolean {
  const list = combat.statuses?.[side];
  if (!list) return false;
  const index = list.findIndex((status) => status.kind === kind);
  if (index === -1) return false;
  list.splice(index, 1);
  return true;
}
