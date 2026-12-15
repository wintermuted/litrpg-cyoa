import type {
  CombatBuff,
  CombatDebuff,
  CombatSide,
  CombatState,
  CombatStatus,
  GameState,
  ItemDef,
} from './types';

export const statusNames: Record<CombatStatus['kind'], string> = {
  poison: 'Poison',
  bleed: 'Bleed',
  stun: 'Stun',
  weakened: 'Weakened',
  strengthened: 'Strengthened',
  fortified: 'Fortified',
  regen: 'Regeneration',
};

export function isBuffKind(value: unknown): value is CombatBuff['kind'] {
  return value === 'strengthened' || value === 'fortified' || value === 'regen';
}

export function isDebuffKind(value: unknown): value is CombatDebuff['kind'] {
  return value === 'poison' || value === 'bleed' || value === 'stun' || value === 'weakened';
}

export function itemCuresStatus(item: ItemDef, kind: CombatStatus['kind']): boolean {
  return isDebuffKind(kind) && (item.cures === 'all' || (item.cures?.includes(kind) ?? false));
}

export function isCombatItem(item: ItemDef): boolean {
  return !!(item.heal || item.cures || item.inflicts || item.buffs);
}

/** Availability is evaluated before the round; only a stun cure can act through stun. */
export function combatItemUnavailableReason(item: ItemDef, state: GameState): string | undefined {
  if (!state.combat || !isCombatItem(item)) return 'This is not a combat item';
  if (!(state.inventory[item.id] > 0)) return 'None owned';
  const statuses = state.combat.statuses?.player ?? [];
  if (statuses.some(({ kind }) => kind === 'stun') && !itemCuresStatus(item, 'stun'))
    return 'Stunned: only a stun cure can be used';
  if (
    !item.heal &&
    !item.inflicts &&
    !item.buffs &&
    !statuses.some(({ kind }) => itemCuresStatus(item, kind))
  )
    return 'No matching status to cure';
}

export function positiveWhole(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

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

/** Mutates an active combat draft; reapplication keeps the longer duration and stronger amount. */
export function applyStatus(
  combat: CombatState,
  side: CombatSide,
  status: CombatStatus,
): CombatStatus {
  if (!isStatus(status)) throw new Error('Invalid combat status');
  if (side === 'enemy' && isBuffKind(status.kind))
    throw new Error('Buffs can only target the player');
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
