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

export function enemyAbilityMessage(text: string): string | undefined {
  return Object.values(enemyAbilityName).find((label) => text.startsWith(`${label}: `));
}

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

const critical = (marker?: string) => (marker ? { critical: true as const } : {});
const fumble = (marker?: string) => (marker ? { fumble: true as const } : {});

/** Battle events described by new combat log lines, in the order they happened. */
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

type Spot = { x: number; y: number };

export function centerOf(element: Element | null): Spot | undefined {
  if (!element) return undefined;
  const rect = element.getBoundingClientRect();
  if (!rect.width && !rect.height) return undefined;
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

export const enemyElement = (index = 0) =>
  document.querySelector(
    `[data-combatant-index="${index}"] header :is(.portrait, .combat-silhouette)`,
  ) ?? document.querySelector('.combat-field header :is(.portrait, .combat-silhouette)');
const playerElement = () => document.querySelector('.combat-arena .combat-health');

function spawn(layer: HTMLElement, className: string, at: Spot, text = '') {
  const element = document.createElement('div');
  element.className = `combat-fx-item ${className}`;
  element.textContent = text;
  element.style.left = `${at.x}px`;
  element.style.top = `${at.y}px`;
  layer.append(element);
  return element;
}

function float(layer: HTMLElement, className: string, at: Spot, text: string, delay: number) {
  const element = spawn(layer, `combat-fx-float ${className}`, at, text);
  element.style.opacity = '0';
  animate(
    element,
    { opacity: [0, 1, 1, 0], y: [8, -30, -46, -64], scale: [0.6, 1.25, 1, 1] },
    { duration: 1.2, delay: delay / 1000, ease: 'easeOut', times: [0, 0.2, 0.7, 1] },
  ).then(() => element.remove());
}

function burst(layer: HTMLElement, className: string, at: Spot, delay: number) {
  const element = spawn(layer, className, at);
  element.style.opacity = '0';
  animate(
    element,
    { opacity: [0, 1, 0], scale: [0.3, 1.15, 1.4] },
    { duration: 0.5, delay: delay / 1000, ease: EASE_OUT },
  ).then(() => element.remove());
}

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

function flash(layer: HTMLElement, className: string, delay: number) {
  const element = spawn(layer, `combat-fx-flash ${className}`, { x: 0, y: 0 });
  element.style.opacity = '0';
  animate(
    element,
    { opacity: [0, 1, 0] },
    { duration: 0.45, delay: delay / 1000, ease: 'easeOut' },
  ).then(() => element.remove());
}

function shake(element: Element | null, delay: number, distance = 10) {
  if (!element) return;
  animate(
    element,
    { x: [0, -distance, distance, -distance / 2, distance / 2, 0] },
    { duration: 0.4, delay: delay / 1000, ease: 'easeInOut' },
  );
}

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

/**
 * Plays on-screen animations for battle events, one step apart so a round reads in order.
 * `lastEnemy` is where the enemy was last drawn, for the final blow after the encounter closes.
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
