import { animate } from 'motion';
import confetti from 'canvas-confetti';
import type {
  CombatLogEntry,
  CombatLogKey,
  CombatLogLine,
  CombatSide,
  ElementAffinity,
  EnemyAbility,
} from '@litrpg-cyoa/engine';
import i18n from '../i18n/config';
import { currentFormatters } from '../i18n/formatters';
import { statusName } from '../i18n/gameTerms';

/** An enemy ability that has a name of its own, rather than a status it inflicts. */
type NamedAbility = Exclude<EnemyAbility['kind'], 'inflict'>;

/** Returns the callout shown over an enemy when a hit triggers an element affinity. */
export function affinityCallout(affinity: ElementAffinity): string {
  return i18n.t(`engine.effects.affinity.${affinity}`);
}

/** Returns the name of an enemy ability that isn't a status, such as "Heavy attack". */
function enemyAbilityName(kind: NamedAbility): string {
  return i18n.t(`engine.effects.ability.${kind}`);
}

/**
 * Returns a short label for an enemy ability, such as "Heavy attack" or, for a status it
 * inflicts, the status with its chance per hit, duration in rounds and effect, in the reader's
 * language.
 */
export function describeEnemyAbility(ability: EnemyAbility): string {
  if (ability.kind !== 'inflict') return enemyAbilityName(ability.kind);
  const { status, chance, rounds, amount } = ability;
  const effect = status === 'stun' ? 'stun' : status === 'weakened' ? 'weakened' : 'damage';
  return i18n.t(`engine.effects.inflict.${effect}`, {
    status: statusName(i18n.t, status),
    chance: currentFormatters().percent(chance, { maximumSignificantDigits: 3 }),
    count: rounds,
    amount: amount ?? 0,
  });
}

/** The enemy ability each log key reports, for the keys that report one. */
const ABILITY_KEYS: Partial<Record<CombatLogKey, NamedAbility>> = {
  'log.enemyHeavyAttack': 'heavy',
  'log.enemyWindsUp': 'heavy',
  'log.enemyEnraged': 'enrage',
  'log.enemyHealed': 'heal',
  'log.enemyRetreated': 'flee',
  'log.enemyRetreatedOthersRemain': 'flee',
};

/** The log keys of a status, skill or enemy ability message, which get the ability toast color. */
const ABILITY_TONE_KEYS: ReadonlySet<CombatLogKey> = new Set<CombatLogKey>([
  'log.playerPoisonDamage',
  'log.playerBleedDamage',
  'log.enemyPoisonDamage',
  'log.enemyBleedDamage',
  'log.regen',
  'log.playerStunned',
  'log.itemInflicted',
  'log.itemBuffed',
  'log.enemyStunned',
  'log.enemyInflicted',
  'log.skillHealed',
  'log.skillUsed',
  'log.skillBuffed',
  'log.skillInflicted',
  ...(Object.keys(ABILITY_KEYS) as CombatLogKey[]),
]);

/** The log keys of a critical hit, by the player or an enemy. */
const CRITICAL_KEYS: ReadonlySet<CombatLogKey> = new Set<CombatLogKey>([
  'log.playerCritical',
  'log.playerCriticalElement',
  'log.playerCriticalAffinity',
  'log.enemyCritical',
]);

/** Returns whether a log line is a critical hit, by the player or an enemy. */
const isCritical = (line: CombatLogEntry) => CRITICAL_KEYS.has(line.key);

/** Returns whether a log line is a fumbled attack, by the player or an enemy. */
const isFumble = (line: CombatLogEntry) =>
  line.key === 'log.playerFumble' || line.key === 'log.enemyFumble';

/**
 * Returns the class, with a leading space, that colors a combat toast by what its log line
 * describes: a super effective, critical, resisted, fumbled or ability message. Returns an
 * empty string for other lines, including the English lines of older saves.
 */
export function combatLogTone(line: CombatLogLine): string {
  if (typeof line === 'string' || line.round === undefined) return '';
  const affinity = line.params?.affinity;
  if (affinity === 'weak') return ' combat-toast-weak';
  if (CRITICAL_KEYS.has(line.key)) return ' combat-toast-critical';
  if (affinity === 'resist' || affinity === 'immune') return ' combat-toast-resist';
  if (isFumble(line)) return ' combat-toast-fumble';
  if (line.target === undefined && ABILITY_TONE_KEYS.has(line.key)) return ' combat-toast-ability';
  return '';
}

/** Returns whether two combat log lines are the same line. */
export function sameCombatLogLine(a: CombatLogLine, b: CombatLogLine): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Something that happened in a battle round that the reader animates.
 *
 * `target` is the 0-based index of the enemy involved in a group fight, and is left out when
 * the log line names no target, as in a fight with one enemy:
 *
 * - `enemy-hit`: the player hit an enemy, possibly critically or with an element affinity.
 * - `player-miss`: the player missed an enemy, possibly by fumbling.
 * - `player-hit`: an enemy hit the player.
 * - `dodge`: an enemy missed the player, possibly by fumbling.
 * - `defend`: the player defended.
 * - `heal`: the player restored health with an item, regeneration or a skill.
 * - `status-damage`: poison or bleed, named by `status`, hurt the player or an enemy.
 * - `enemy-ability`: an enemy used the named `ability`.
 * - `enemy-retreat`: one enemy in a group retreated.
 * - `flee-failed`: the player failed to flee.
 * - `victory`: the fight was won, with the XP gained if any. `retreat` means the only
 *   enemy retreated, and `group` means every enemy in a group was beaten.
 * - `defeat`: the player was defeated.
 * - `fled`: the player escaped.
 */
export type CombatEvent =
  | {
      kind: 'enemy-hit';
      amount: number;
      target?: number;
      critical?: true;
      affinity?: ElementAffinity;
    }
  | { kind: 'player-miss'; target?: number; fumble?: true }
  | { kind: 'player-hit'; amount: number; critical?: true }
  | { kind: 'dodge'; fumble?: true }
  | { kind: 'defend' }
  | { kind: 'heal'; amount: number }
  | {
      kind: 'status-damage';
      side: CombatSide;
      amount: number;
      status: 'poison' | 'bleed';
      target?: number;
    }
  | { kind: 'enemy-ability'; ability: NamedAbility }
  | { kind: 'enemy-retreat'; target: number }
  | { kind: 'flee-failed' }
  | { kind: 'victory'; xp?: number; retreat?: true; group?: true }
  | { kind: 'defeat' }
  | { kind: 'fled' };

/** Returns a numeric log parameter, or `0` when it is missing. */
const num = (entry: CombatLogEntry, name: string) => {
  const value = entry.params?.[name];
  return typeof value === 'number' ? value : 0;
};

/**
 * Returns the battle events described by new combat log lines, in the order they happened.
 *
 * Lines without a round, such as the one that opens the fight, lines that don't describe an
 * animated event and the English lines of older saves are skipped.
 *
 * @param lines - The new log lines.
 * @param log - The fight's whole log, ending with `lines`. A victory carries the XP gained over
 *   the whole fight, so a group's includes the enemies beaten in earlier turns. Defaults to
 *   `lines`.
 */
export function combatEvents(
  lines: readonly CombatLogLine[],
  log: readonly CombatLogLine[] = lines,
): CombatEvent[] {
  const events: CombatEvent[] = [];
  const xp = log.reduce(
    (total, line) =>
      typeof line !== 'string' && line.key === 'log.gainedXp' ? total + num(line, 'xp') : total,
    0,
  );
  const gained = xp ? { xp } : {};
  for (const line of lines) {
    if (typeof line === 'string' || line.round === undefined) continue;
    const { key, target } = line;
    const at = target !== undefined ? { target } : {};
    const ability = ABILITY_KEYS[key];
    if (ability) {
      events.push({ kind: 'enemy-ability', ability });
      if (ability === 'flee') {
        if (target === undefined) events.push({ kind: 'victory', retreat: true, ...gained });
        else events.push({ kind: 'enemy-retreat', target });
      }
      continue;
    }
    switch (key) {
      case 'log.playerPoisonDamage':
      case 'log.playerBleedDamage':
        events.push({
          kind: 'status-damage',
          side: 'player',
          amount: num(line, 'damage'),
          status: key === 'log.playerPoisonDamage' ? 'poison' : 'bleed',
        });
        break;
      case 'log.enemyPoisonDamage':
      case 'log.enemyBleedDamage':
        events.push({
          kind: 'status-damage',
          side: 'enemy',
          amount: num(line, 'damage'),
          status: key === 'log.enemyPoisonDamage' ? 'poison' : 'bleed',
          ...at,
        });
        break;
      case 'log.playerHit':
      case 'log.playerHitElement':
      case 'log.playerHitAffinity':
      case 'log.playerCritical':
      case 'log.playerCriticalElement':
      case 'log.playerCriticalAffinity': {
        const affinity = line.params?.affinity;
        events.push({
          kind: 'enemy-hit',
          amount: num(line, 'damage'),
          ...at,
          ...(isCritical(line) ? { critical: true as const } : {}),
          ...(typeof affinity === 'string' ? { affinity: affinity as ElementAffinity } : {}),
        });
        break;
      }
      case 'log.playerMiss':
      case 'log.playerFumble':
        events.push({
          kind: 'player-miss',
          ...at,
          ...(key === 'log.playerFumble' ? { fumble: true as const } : {}),
        });
        break;
      case 'log.enemyHit':
      case 'log.enemyCritical':
        events.push({
          kind: 'player-hit',
          amount: num(line, 'damage'),
          ...(key === 'log.enemyCritical' ? { critical: true as const } : {}),
        });
        break;
      case 'log.enemyMiss':
      case 'log.enemyFumble':
        events.push({
          kind: 'dodge',
          ...(key === 'log.enemyFumble' ? { fumble: true as const } : {}),
        });
        break;
      case 'log.defended':
        events.push({ kind: 'defend' });
        break;
      case 'log.itemHealed':
      case 'log.regen':
      case 'log.skillHealed':
        events.push({ kind: 'heal', amount: num(line, 'amount') });
        break;
      case 'log.fleeFailed':
        events.push({ kind: 'flee-failed' });
        break;
      case 'log.fleeEscaped':
        events.push({ kind: 'fled' });
        break;
      case 'log.playerDefeated':
        events.push({ kind: 'defeat' });
        break;
      case 'log.allDefeated':
      case 'log.allDefeatedOrRetreated':
        events.push({ kind: 'victory', group: true, ...gained });
        break;
      case 'log.enemyDefeated':
        if (target === undefined) events.push({ kind: 'victory', ...gained });
        break;
    }
  }
  return events;
}

const STEP_MS = 420;
const EASE_OUT = [0.22, 1, 0.36, 1] as const;

/** A point in the viewport, in CSS pixels. */
type Spot = {
  /** The distance from the left edge of the viewport. */
  x: number;
  /** The distance from the top edge of the viewport. */
  y: number;
};

/**
 * Returns the center of an element in the viewport, or `undefined` if there is no element or
 * it has no size, such as when it is hidden.
 */
export function centerOf(element: Element | null): Spot | undefined {
  if (!element) return undefined;
  const rect = element.getBoundingClientRect();
  if (!rect.width && !rect.height) return undefined;
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

/**
 * Returns the portrait or silhouette of an enemy on the battlefield, falling back to the first
 * one shown, or `null` if there is none.
 *
 * @param index - The 0-based index of the enemy in the fight. Defaults to `0`.
 */
export const enemyElement = (index = 0) =>
  document.querySelector(
    `[data-combatant-index="${index}"] header :is(.portrait, .combat-silhouette)`,
  ) ?? document.querySelector('.combat-field header :is(.portrait, .combat-silhouette)');
/** Returns the player's health bar in the combat arena, or `null` if it isn't shown. */
const playerElement = () => document.querySelector('.combat-arena .combat-health');

/**
 * Adds an effect element to the layer, centered by CSS on a point, and returns it.
 *
 * @param layer - The fixed overlay that holds the effects.
 * @param className - Extra classes for the element, after `combat-fx-item`.
 * @param at - Where to place the element.
 * @param text - The element's text. Defaults to none.
 */
function spawn(layer: HTMLElement, className: string, at: Spot, text = '') {
  const element = document.createElement('div');
  element.className = `combat-fx-item ${className}`;
  element.textContent = text;
  element.style.left = `${at.x}px`;
  element.style.top = `${at.y}px`;
  layer.append(element);
  return element;
}

/**
 * Shows text that pops up from a point, drifts upward and fades, then removes it.
 *
 * @param layer - The fixed overlay that holds the effects.
 * @param className - Extra classes for the text, after `combat-fx-float`.
 * @param at - Where the text starts.
 * @param text - The text to show.
 * @param delay - How long to wait before starting, in milliseconds.
 */
function float(layer: HTMLElement, className: string, at: Spot, text: string, delay: number) {
  const element = spawn(layer, `combat-fx-float ${className}`, at, text);
  element.style.opacity = '0';
  animate(
    element,
    { opacity: [0, 1, 1, 0], y: [8, -30, -46, -64], scale: [0.6, 1.25, 1, 1] },
    { duration: 1.2, delay: delay / 1000, ease: 'easeOut', times: [0, 0.2, 0.7, 1] },
  ).then(() => element.remove());
}

/**
 * Shows a shape that grows and fades at a point, such as a slash or shield, then removes it.
 *
 * @param layer - The fixed overlay that holds the effects.
 * @param className - Extra classes for the shape, which set how it looks.
 * @param at - Where to center the shape.
 * @param delay - How long to wait before starting, in milliseconds.
 */
function burst(layer: HTMLElement, className: string, at: Spot, delay: number) {
  const element = spawn(layer, className, at);
  element.style.opacity = '0';
  animate(
    element,
    { opacity: [0, 1, 0], scale: [0.3, 1.15, 1.4] },
    { duration: 0.5, delay: delay / 1000, ease: EASE_OUT },
  ).then(() => element.remove());
}

/**
 * Shows a large heading in the upper middle of the window for about two seconds, then
 * removes it.
 *
 * @param layer - The fixed overlay that holds the effects.
 * @param className - Extra classes for the heading, after `combat-fx-banner`.
 * @param text - The heading text.
 * @param delay - How long to wait before starting, in milliseconds.
 */
function banner(layer: HTMLElement, className: string, text: string, delay: number) {
  const at = { x: window.innerWidth / 2, y: window.innerHeight * 0.4 };
  const element = spawn(layer, `combat-fx-banner ${className}`, at, text);
  element.style.opacity = '0';
  animate(
    element,
    { opacity: [0, 1, 1, 0], scale: [1.6, 1, 1, 0.96] },
    { duration: 2.2, delay: delay / 1000, ease: EASE_OUT, times: [0, 0.15, 0.8, 1] },
  ).then(() => element.remove());
}

/**
 * Briefly flashes an overlay, such as red when the player is hurt, then removes it.
 *
 * @param layer - The fixed overlay that holds the effects.
 * @param className - Extra classes for the overlay, after `combat-fx-flash`.
 * @param delay - How long to wait before starting, in milliseconds.
 */
function flash(layer: HTMLElement, className: string, delay: number) {
  const element = spawn(layer, `combat-fx-flash ${className}`, { x: 0, y: 0 });
  element.style.opacity = '0';
  animate(
    element,
    { opacity: [0, 1, 0] },
    { duration: 0.45, delay: delay / 1000, ease: 'easeOut' },
  ).then(() => element.remove());
}

/**
 * Shakes an element from side to side for 0.4 seconds. Does nothing if there is no element.
 *
 * @param element - The element to shake.
 * @param delay - How long to wait before starting, in milliseconds.
 * @param distance - How far to move each way, in CSS pixels. Defaults to `10`.
 */
function shake(element: Element | null, delay: number, distance = 10) {
  if (!element) return;
  animate(
    element,
    { x: [0, -distance, distance, -distance / 2, distance / 2, 0] },
    { duration: 0.4, delay: delay / 1000, ease: 'easeInOut' },
  );
}

/**
 * Returns whether to reduce motion: the reader's Motion setting as applied to the page, or the
 * browser's preference before a setting is applied. Returns `false` outside a browser or when
 * neither is available.
 */
export const prefersReducedMotion = () => {
  if (typeof window === 'undefined') return false;
  const setting = document.documentElement.dataset.reducedMotion;
  if (setting !== undefined) return setting === 'true';
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
};

/**
 * Plays on-screen animations for battle events, one step apart so a round reads in order.
 *
 * Does nothing when motion is reduced (see {@link prefersReducedMotion}). A victory also fires
 * confetti.
 *
 * @param layer - The fixed overlay that the effect elements are added to.
 * @param events - The events to animate, in order.
 * @param lastEnemy - Where the enemy was last drawn, for the final blow after the encounter
 *   closes and its portrait is gone. When left out, enemy effects are skipped if no enemy is
 *   shown.
 */
export function playCombatEffects(
  layer: HTMLElement,
  events: readonly CombatEvent[],
  lastEnemy?: Spot,
) {
  if (prefersReducedMotion()) return;
  const { t } = i18n;
  const { number } = currentFormatters();
  const damageText = (amount: number) => t('engine.effects.damage', { amount: number(amount) });
  events.forEach((event, index) => {
    const delay = index * STEP_MS;
    const target =
      event.kind === 'enemy-hit' ||
      event.kind === 'player-miss' ||
      (event.kind === 'status-damage' && event.side === 'enemy')
        ? (event.target ?? 0)
        : 0;
    const enemy = enemyElement(target);
    const enemySpot = centerOf(enemy) ?? lastEnemy;
    const player = playerElement();
    const playerSpot = centerOf(player) ?? {
      x: window.innerWidth / 2,
      y: window.innerHeight * 0.8,
    };
    switch (event.kind) {
      case 'enemy-hit':
        if (!enemySpot) break;
        burst(layer, 'combat-fx-slash', enemySpot, delay);
        float(layer, 'combat-fx-damage', enemySpot, damageText(event.amount), delay + 80);
        if (event.affinity)
          float(
            layer,
            `combat-fx-affinity combat-fx-${event.affinity}`,
            enemySpot,
            affinityCallout(event.affinity),
            delay + (event.critical ? 320 : 200),
          );
        if (event.critical) {
          flash(layer, 'combat-fx-critical-flash', delay);
          float(layer, 'combat-fx-critical', enemySpot, t('engine.effects.critical'), delay + 200);
        }
        if (enemy) {
          shake(enemy, delay + 60, event.critical ? 18 : 10);
          animate(
            enemy,
            { filter: ['brightness(1)', 'brightness(2.4)', 'brightness(1)'] },
            { duration: 0.35, delay: (delay + 60) / 1000 },
          );
        }
        break;
      case 'player-miss':
        if (!enemySpot) break;
        float(
          layer,
          'combat-fx-miss',
          enemySpot,
          event.fumble ? t('engine.effects.fumble') : t('engine.effects.miss'),
          delay,
        );
        if (enemy)
          animate(
            enemy,
            { x: [0, 22, 0] },
            { duration: 0.4, delay: delay / 1000, ease: 'easeOut' },
          );
        break;
      case 'player-hit':
        flash(layer, 'combat-fx-hurt', delay);
        shake(document.querySelector('.combat-arena'), delay, event.critical ? 16 : 8);
        float(layer, 'combat-fx-damage', playerSpot, damageText(event.amount), delay + 60);
        if (event.critical)
          float(layer, 'combat-fx-critical', playerSpot, t('engine.effects.critical'), delay + 200);
        break;
      case 'dodge':
        float(
          layer,
          'combat-fx-miss',
          playerSpot,
          event.fumble ? t('engine.effects.enemyFumbled') : t('engine.effects.dodged'),
          delay,
        );
        break;
      case 'defend':
        burst(layer, 'combat-fx-shield', playerSpot, delay);
        float(layer, 'combat-fx-guard', playerSpot, t('engine.effects.guard'), delay);
        break;
      case 'heal':
        burst(layer, 'combat-fx-heal-ring', playerSpot, delay);
        float(
          layer,
          'combat-fx-heal',
          playerSpot,
          t('engine.effects.heal', { amount: number(event.amount) }),
          delay,
        );
        break;
      case 'enemy-ability':
        if (enemySpot)
          float(layer, 'combat-fx-guard', enemySpot, enemyAbilityName(event.ability), delay);
        break;
      case 'status-damage': {
        const spot = event.side === 'player' ? playerSpot : enemySpot;
        if (spot)
          float(
            layer,
            'combat-fx-damage',
            spot,
            t('engine.effects.statusDamage', {
              status: statusName(t, event.status),
              amount: number(event.amount),
            }),
            delay,
          );
        break;
      }
      case 'flee-failed':
        float(layer, 'combat-fx-miss', playerSpot, t('engine.effects.cantEscape'), delay);
        break;
      case 'fled':
        banner(layer, 'combat-fx-fled', t('engine.effects.escaped'), delay);
        break;
      case 'defeat':
        flash(layer, 'combat-fx-hurt', delay);
        banner(layer, 'combat-fx-defeat', t('engine.effects.defeated'), delay + 150);
        break;
      case 'victory': {
        // Knockout once the health bar has drained: a hit flash, then the enemy slumps and fades.
        const knockout = delay + 650;
        if (!event.group && event.retreat) {
          if (enemy)
            animate(
              enemy.closest('header') ?? enemy,
              { x: [0, 60], opacity: [1, 0.2] },
              { duration: 0.9, delay: knockout / 1000, ease: EASE_OUT },
            );
          if (enemySpot)
            float(layer, 'combat-fx-ko', enemySpot, t('engine.effects.retreated'), knockout + 200);
        } else if (!event.group && enemy)
          animate(
            enemy.closest('header') ?? enemy,
            {
              y: [0, -10, 40],
              rotate: [0, -4, 12],
              opacity: [1, 1, 0.3],
              filter: [
                'grayscale(0) brightness(1)',
                'grayscale(0) brightness(2.6)',
                'grayscale(1) brightness(0.5)',
              ],
            },
            { duration: 0.9, delay: knockout / 1000, ease: EASE_OUT, times: [0, 0.2, 1] },
          );
        if (enemySpot && !event.retreat && !event.group) {
          burst(layer, 'combat-fx-ko-ring', enemySpot, knockout + 120);
          float(layer, 'combat-fx-ko', enemySpot, t('engine.effects.knockedOut'), knockout + 200);
        }
        const celebrate = knockout + 800;
        banner(layer, 'combat-fx-victory', t('engine.effects.victory'), celebrate);
        if (event.xp) {
          const at = { x: window.innerWidth / 2, y: window.innerHeight * 0.4 + 56 };
          float(
            layer,
            'combat-fx-xp',
            at,
            t('engine.effects.xp', { xp: number(event.xp) }),
            celebrate + 400,
          );
        }
        window.setTimeout(
          () =>
            void confetti({
              particleCount: 120,
              spread: 80,
              origin: { y: 0.45 },
              colors: ['#d7a64b', '#f3d27a', '#fff8e6', '#7fbf8a'],
              disableForReducedMotion: true,
            }),
          celebrate,
        );
        break;
      }
    }
  });
}
