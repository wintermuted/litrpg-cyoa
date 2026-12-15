import type { CombatSide, CombatState, CombatStatus } from './types';

export const statusNames: Record<CombatStatus['kind'], string> = {
  poison: 'Poison',
  bleed: 'Bleed',
  stun: 'Stun',
  weakened: 'Weakened',
};

export function isStatusKind(value: unknown): value is CombatStatus['kind'] {
  return typeof value === 'string' && Object.hasOwn(statusNames, value);
}

function positiveWhole(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isStatus(value: unknown): value is CombatStatus {
  if (!isRecord(value) || !isStatusKind(value.kind) || !positiveWhole(value.rounds)) return false;
  return (
    Object.keys(value).every(
      (key) => key === 'kind' || key === 'rounds' || (key === 'amount' && value.kind !== 'stun'),
    ) &&
    (value.kind === 'stun' || positiveWhole(value.amount))
  );
}

export function validCombatStatuses(value: unknown): value is NonNullable<CombatState['statuses']> {
  const validList = (list: unknown) =>
    Array.isArray(list) &&
    list.every(isStatus) &&
    new Set(list.map((status) => status.kind)).size === list.length;
  return (
    isRecord(value) &&
    Object.keys(value).every((key) => key === 'player' || key === 'enemy') &&
    validList(value.player) &&
    validList(value.enemy)
  );
}

/** Mutates an active combat draft; reapplication keeps the longer duration and stronger amount. */
export function applyStatus(
  combat: CombatState,
  side: CombatSide,
  status: CombatStatus,
): CombatStatus {
  if (!isStatus(status)) throw new Error('Invalid combat status');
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
