import {
  EngineError,
  type CombatLogLine,
  type CombatStatus,
  type EngineMessage,
  type EngineMessageKey,
  type EngineMessageParam,
} from '@litrpg-cyoa/engine';
import type { ParseKeys, TFunction } from 'i18next';
import { currentFormatters } from './formatters';
import { statusName } from './gameTerms';

/**
 * A translation function for engine message keys. Each key needs its own parameters, which the
 * engine supplies, so they aren't checked; {@link CatalogHasEngineKeys} checks the keys instead.
 */
type EngineT = (
  key: `engine.${EngineMessageKey}`,
  options: Record<string, string | number>,
) => string;

/** Fails to compile if the English catalog is missing a message key the engine emits. */
export type CatalogHasEngineKeys = `engine.${EngineMessageKey}` extends ParseKeys ? true : never;

/** The list style that joins names in engine messages, such as `Goblin, Goblin` in English. */
const LIST_STYLE = { type: 'unit', style: 'short' } as const satisfies Intl.ListFormatOptions;

/**
 * Returns one message parameter as display text. Status, element and affinity ids are named in
 * the reader's language, lists are joined, numbers are formatted for the reader's language and
 * nested messages are shown in full. `count` stays a number so it can pick the plural form; the
 * catalog formats it with `{{count, number}}`.
 */
function paramText(t: TFunction, name: string, value: EngineMessageParam): string | number {
  if (typeof value === 'number')
    return name === 'count' ? value : currentFormatters().number(value);
  if (typeof value === 'string') {
    if (name === 'status') return statusName(t, value as CombatStatus['kind']);
    if (name === 'element') return t(`engine.damageType.${value as 'fire'}`);
    if (name === 'affinity') return t(`engine.affinity.${value as 'weak'}`);
    return value;
  }
  if (Array.isArray(value)) {
    const items: readonly string[] = value;
    const names =
      name === 'statuses'
        ? items.map((kind) => statusName(t, kind as CombatStatus['kind']))
        : items;
    return currentFormatters().list(names, LIST_STYLE);
  }
  return engineMessageText(t, value as EngineMessage);
}

/**
 * Returns a message's parameters as display text, ready to fill in its catalog entry.
 *
 * @param t - The translation function.
 * @param message - The message's key and parameters.
 */
export function engineMessageParams(
  t: TFunction,
  message: EngineMessage,
): Record<string, string | number> {
  return Object.fromEntries(
    Object.entries(message.params ?? {}).map(([name, value]) => [name, paramText(t, name, value)]),
  );
}

/** Matches the tags that mark book text in a catalog entry, which plain text leaves out. */
const CONTENT_TAGS = /<\/?content>/g;

/**
 * Returns the text of a message from the engine, such as a save problem or the reason a skill
 * can't be used, in the reader's language. To mark the book text in it, such as a check's label,
 * render the message with `EngineMessageText` instead.
 *
 * @param t - The translation function.
 * @param message - The message's key and parameters.
 */
export function engineMessageText(t: TFunction, message: EngineMessage): string {
  return (t as EngineT)(`engine.${message.key}`, engineMessageParams(t, message)).replace(
    CONTENT_TAGS,
    '',
  );
}

/**
 * Returns the text of one combat log line, with its `Round N:` and target prefixes. Lines from
 * saves made before the engine stored messages are English text and are returned as they are.
 *
 * @param t - The translation function.
 * @param line - The log line.
 */
export function combatLogText(t: TFunction, line: CombatLogLine): string {
  if (typeof line === 'string') return line;
  const { number } = currentFormatters();
  let text = engineMessageText(t, line);
  if (line.target !== undefined)
    text = t('engine.logPrefix.target', {
      number: number(line.target + 1),
      name: line.targetName === undefined ? '' : paramText(t, 'name', line.targetName),
      text,
    });
  if (line.round !== undefined)
    text = t('engine.logPrefix.round', { round: number(line.round), text });
  return text;
}

/**
 * Returns the message to show for an error the engine threw, or `undefined` if it isn't an
 * {@link EngineError}.
 *
 * @param t - The translation function.
 * @param error - The caught value.
 */
export function engineErrorText(t: TFunction, error: unknown): string | undefined {
  return error instanceof EngineError ? engineMessageText(t, error.engineMessage) : undefined;
}

/**
 * Returns the message to show the player for a caught error. An {@link EngineError} shows its own
 * message; anything else shows a general message and is logged to the console.
 *
 * @param t - The translation function.
 * @param error - The caught value.
 */
export function errorText(t: TFunction, error: unknown): string {
  const text = engineErrorText(t, error);
  if (text !== undefined) return text;
  console.error(error);
  return t('engine.errors.generic');
}
