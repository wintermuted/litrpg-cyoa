import {
  formatEnemyDamage,
  validateEnemyDefinition,
  type BookDef,
  type EnemyDef,
} from '@litrpg-cyoa/engine';
import { STOCK_CHARACTER } from './practiceBattle';
import {
  decodePracticeCharacter,
  encodePracticeCharacter,
  practiceCharacterBook,
  PRACTICE_CHARACTER_PARAM,
  type PracticeCharacter,
} from './practiceCharacter';

const ENEMY_PARAM = 'edit';
const MAX_TOKEN_LENGTH = 2048;

export function authoredEnemyStats(enemy: EnemyDef) {
  const {
    name,
    hp,
    attack,
    defense,
    damage,
    fleeDc,
    portrait,
    abilities,
    weak,
    resist,
    immune,
    xp,
  } = enemy;
  return {
    name,
    hp,
    attack,
    defense,
    damage: typeof damage === 'number' ? damage : formatEnemyDamage(damage),
    fleeDc,
    ...(portrait ? { portrait } : {}),
    ...(abilities?.length ? { abilities } : {}),
    ...(weak ? { weak } : {}),
    ...(resist ? { resist } : {}),
    ...(immune ? { immune } : {}),
    ...(xp !== undefined ? { xp } : {}),
  };
}

export function editedFightHref(
  enemy: EnemyDef,
  source: BookDef,
  origin?: string,
  character?: PracticeCharacter,
): string | undefined {
  const bytes = new TextEncoder().encode(JSON.stringify([1, enemy.id, authoredEnemyStats(enemy)]));
  if (bytes.length > (MAX_TOKEN_LENGTH * 3) / 4) return undefined;
  const token = btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
  const params = new URLSearchParams({ [ENEMY_PARAM]: token });
  if (source !== STOCK_CHARACTER) params.set('book', source.slug);
  if (origin) params.set('origin', origin);
  const pc = character && encodePracticeCharacter(character);
  if (pc) params.set(PRACTICE_CHARACTER_PARAM, pc);
  return `#/battler/fight?${params}`;
}

/** Undefined means an ordinary fight; null means the edited fight URL is invalid. */
export function decodeEditedFight(params: URLSearchParams, books: readonly BookDef[]) {
  const tokens = params.getAll(ENEMY_PARAM);
  if (!tokens.length) return undefined;
  if (
    tokens.length !== 1 ||
    tokens[0].length > MAX_TOKEN_LENGTH ||
    !/^[\w-]+$/.test(tokens[0]) ||
    ['stock', 'enemy', 'level', 'gauntlet'].some((key) => params.has(key)) ||
    params.getAll('book').length > 1 ||
    params.getAll('origin').length > 1 ||
    (params.has('book') && params.has(PRACTICE_CHARACTER_PARAM))
  ) {
    return null;
  }
  let payload: unknown;
  try {
    const binary = atob(tokens[0].replaceAll('-', '+').replaceAll('_', '/'));
    payload = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(
        Uint8Array.from(binary, (char) => char.charCodeAt(0)),
      ),
    );
  } catch {
    return null;
  }
  if (
    !Array.isArray(payload) ||
    payload.length !== 3 ||
    payload[0] !== 1 ||
    typeof payload[1] !== 'string'
  )
    return null;
  const { enemy } = validateEnemyDefinition(payload[1], payload[2], 'story');
  if (!enemy) return null;
  const character = decodePracticeCharacter(params);
  if (character === null) return null;
  const source = params.has('book')
    ? books.find(({ slug }) => slug === params.get('book'))
    : practiceCharacterBook(character);
  const origin = params.get('origin') ?? undefined;
  if (!source || (origin !== undefined && !source.origins?.some(({ id }) => id === origin)))
    return null;
  return { enemy, source, origin, character };
}
