import { animate } from 'motion';
import confetti from 'canvas-confetti';
import {
  statusNames,
  type CombatSide,
  type ElementAffinity,
  type EnemyAbility,
} from '@litrpg-cyoa/engine';

/** Matches a hit's damage, with an optional element and effectiveness note. */
const DEALT = String.raw`dealt (\d+)(?: [a-z]+)? damage(?: \((super effective|resisted|immune)\))?\.$`;
const affinityOf: Record<string, ElementAffinity> = {
  'super effective': 'weak',
  resisted: 'resist',
  immune: 'immune',
};
/** The callout text shown over an enemy for each element affinity a hit triggered. */
export const affinityCallouts: Record<ElementAffinity, string> = {
  weak: 'Super effective!',
  resist: 'Resisted',
  immune: 'Immune',
};

const enemyAbilityName: Record<Exclude<EnemyAbility['kind'], 'inflict'>, string> = {
  heavy: 'Heavy attack',
  enrage: 'Enrage',
  heal: 'Self-heal',
  flee: 'Enemy retreat',
};

/**
 * Returns a short label for an enemy ability, such as "Heavy attack" or, for a status it
 * inflicts, the status with its chance per hit, duration in rounds and effect.
 */
export function describeEnemyAbility(ability: EnemyAbility): string {
  if (ability.kind !== 'inflict') return enemyAbilityName[ability.kind];
  const { status, chance, rounds, amount } = ability;
  const effect =
    status === 'stun'
      ? ''
      : status === 'weakened'
        ? `, −${amount} attack/damage`
        : `, ${amount} damage/round`;
  return `${statusNames[status]} (${Intl.NumberFormat('en', { style: 'percent', maximumSignificantDigits: 3 }).format(chance)} on hit, ${rounds} ${rounds === 1 ? 'round' : 'rounds'}${effect})`;
}

/**
 * Returns the ability label that a combat log message starts with, or `undefined` if the
 * message isn't an enemy using a heavy attack, enrage, self-heal or retreat.
 *
 * @param text - A log message with its `Round N: ` and target prefixes removed.
 */
export function enemyAbilityMessage(text: string): string | undefined {
  return Object.values(enemyAbilityName).find((label) => text.startsWith(`${label}: `));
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
 * - `status-damage`: poison or bleed hurt the player or an enemy.
 * - `enemy-ability`: an enemy used an ability, named by `label`.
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
  | { kind: 'status-damage'; side: CombatSide; amount: number; label: string; target?: number }
  | { kind: 'enemy-ability'; label: string }
  | { kind: 'enemy-retreat'; target: number }
  | { kind: 'flee-failed' }
  | { kind: 'victory'; xp?: number; retreat?: true; group?: true }
  | { kind: 'defeat' }
  | { kind: 'fled' };

/** Returns `{ critical: true }` when a log line's critical-hit marker matched, or `{}`. */
const critical = (marker?: string) => (marker ? { critical: true as const } : {});
/** Returns `{ fumble: true }` when a log line's fumble marker matched, or `{}`. */
const fumble = (marker?: string) => (marker ? { fumble: true as const } : {});

/**
 * Returns the battle events described by new combat log lines, in the order they happened.
 *
 * Lines that don't start with `Round N: ` or don't describe an animated event are skipped.
 */
export function combatEvents(lines: readonly string[]): CombatEvent[] {
  const events: CombatEvent[] = [];
  let gainedXp = 0;
  for (const line of lines) {
    const round = /^Round \d+: (.*)$/.exec(line);
    if (!round) continue;
    const targetPrefix = /^Target (\d+) \(.*?\): (.*)$/.exec(round[1]);
    const text = targetPrefix ? targetPrefix[2] : round[1];
    const target = targetPrefix ? Number(targetPrefix[1]) - 1 : undefined;
    const ability = enemyAbilityMessage(text);
    let match: RegExpExecArray | null;
    if (ability) {
      events.push({ kind: 'enemy-ability', label: ability });
      if (ability === enemyAbilityName.flee) {
        if (target === undefined) events.push({ kind: 'victory', retreat: true });
        else events.push({ kind: 'enemy-retreat', target });
      }
    } else if ((match = /^Status: (You take|.+ takes) (\d+) (poison|bleed) damage\.$/.exec(text)))
      events.push({
        kind: 'status-damage',
        side: match[1] === 'You take' ? 'player' : 'enemy',
        amount: Number(match[2]),
        label: match[3] === 'poison' ? statusNames.poison : statusNames.bleed,
        ...(target !== undefined && match[1] !== 'You take' ? { target } : {}),
      });
    else if ((match = new RegExp(`^Attack -?\\d+ vs -?\\d+: (critical hit, )?${DEALT}`).exec(text)))
      events.push({
        kind: 'enemy-hit',
        amount: Number(match[2]),
        ...(target !== undefined ? { target } : {}),
        ...critical(match[1]),
        ...(match[3] ? { affinity: affinityOf[match[3]] } : {}),
      });
    else if ((match = /^Attack -?\d+ vs -?\d+: (fumble, )?missed\.$/.exec(text)))
      events.push({
        kind: 'player-miss',
        ...(target !== undefined ? { target } : {}),
        ...fumble(match[1]),
      });
    else if ((match = / attack -?\d+ vs -?\d+: (critical hit, )?dealt (\d+) damage\.$/.exec(text)))
      events.push({ kind: 'player-hit', amount: Number(match[2]), ...critical(match[1]) });
    else if ((match = / attack -?\d+ vs -?\d+: (fumble, )?missed\.$/.exec(text)))
      events.push({ kind: 'dodge', ...fumble(match[1]) });
    else if (text.startsWith('Defended:')) events.push({ kind: 'defend' });
    else if (
      (match = /^(?:Used .+:|Status: Regeneration|Skill: .+) restored (\d+) health\.$/.exec(text))
    )
      events.push({ kind: 'heal', amount: Number(match[1]) });
    else if (/^Flee \d+ vs \d+: failed\.$/.test(text)) events.push({ kind: 'flee-failed' });
    else if (/^Flee \d+ vs \d+: escaped\.$/.test(text)) events.push({ kind: 'fled' });
    else if (text === 'You were defeated.') events.push({ kind: 'defeat' });
    else if (text === 'All enemies defeated.' || text === 'All enemies defeated or retreated.')
      events.push({ kind: 'victory', group: true, ...(gainedXp ? { xp: gainedXp } : {}) });
    else if (target === undefined && text.startsWith('Defeated ')) events.push({ kind: 'victory' });
    else if ((match = /^Gained (\d+) XP\.$/.exec(text))) {
      gainedXp += Number(match[1]);
      const victory = events.find((event) => event.kind === 'victory');
      if (victory?.kind === 'victory') victory.xp = Number(match[1]);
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
        float(layer, 'combat-fx-damage', enemySpot, `−${event.amount}`, delay + 80);
        if (event.affinity)
          float(
            layer,
            `combat-fx-affinity combat-fx-${event.affinity}`,
            enemySpot,
            affinityCallouts[event.affinity],
            delay + (event.critical ? 320 : 200),
          );
        if (event.critical) {
          flash(layer, 'combat-fx-critical-flash', delay);
          float(layer, 'combat-fx-critical', enemySpot, 'Critical!', delay + 200);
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
        float(layer, 'combat-fx-miss', enemySpot, event.fumble ? 'Fumble' : 'Miss', delay);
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
        float(layer, 'combat-fx-damage', playerSpot, `−${event.amount}`, delay + 60);
        if (event.critical)
          float(layer, 'combat-fx-critical', playerSpot, 'Critical!', delay + 200);
        break;
      case 'dodge':
        float(
          layer,
          'combat-fx-miss',
          playerSpot,
          event.fumble ? 'Enemy fumbled' : 'Dodged',
          delay,
        );
        break;
      case 'defend':
        burst(layer, 'combat-fx-shield', playerSpot, delay);
        float(layer, 'combat-fx-guard', playerSpot, 'Guard', delay);
        break;
      case 'heal':
        burst(layer, 'combat-fx-heal-ring', playerSpot, delay);
        float(layer, 'combat-fx-heal', playerSpot, `+${event.amount}`, delay);
        break;
      case 'enemy-ability':
        if (enemySpot) float(layer, 'combat-fx-guard', enemySpot, event.label, delay);
        break;
      case 'status-damage': {
        const spot = event.side === 'player' ? playerSpot : enemySpot;
        if (spot) float(layer, 'combat-fx-damage', spot, `${event.label} −${event.amount}`, delay);
        break;
      }
      case 'flee-failed':
        float(layer, 'combat-fx-miss', playerSpot, "Can't escape", delay);
        break;
      case 'fled':
        banner(layer, 'combat-fx-fled', 'Escaped', delay);
        break;
      case 'defeat':
        flash(layer, 'combat-fx-hurt', delay);
        banner(layer, 'combat-fx-defeat', 'Defeated', delay + 150);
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
          if (enemySpot) float(layer, 'combat-fx-ko', enemySpot, 'Retreated', knockout + 200);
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
          float(layer, 'combat-fx-ko', enemySpot, 'Knocked out', knockout + 200);
        }
        const celebrate = knockout + 800;
        banner(layer, 'combat-fx-victory', 'Victory', celebrate);
        if (event.xp) {
          const at = { x: window.innerWidth / 2, y: window.innerHeight * 0.4 + 56 };
          float(layer, 'combat-fx-xp', at, `+${event.xp} XP`, celebrate + 400);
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
