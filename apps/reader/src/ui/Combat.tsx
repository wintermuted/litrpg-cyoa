import { useEffect, useMemo, useRef, useState } from 'react';
import { Footprints, Shield, Sword } from 'lucide-react';
import { createPortal } from 'react-dom';
import {
  attackElement,
  combatItemUnavailableReason,
  combatSkillAvailability,
  isBuffKind,
  isCombatItem,
  learnedSkills,
  skillEffects,
  type BookDef,
  type CombatAction,
  type CombatBuff,
  type CombatDebuff,
  type CombatLogLine,
  type CombatStatus,
  type GameState,
  type ItemDef,
  type SkillDef,
} from '@litrpg-cyoa/engine';
import type { TFunction } from 'i18next';
import { Trans, useTranslation } from 'react-i18next';
import { combatLogText, engineMessageText } from '../i18n/engineMessages';
import { useFormatters, type Formatters } from '../i18n/formatters';
import { elementName, enemyDamageText, statusName } from '../i18n/gameTerms';
import {
  centerOf,
  combatEvents,
  combatLogTone,
  enemyElement,
  playCombatEffects,
  prefersReducedMotion,
  sameCombatLogLine,
  type CombatEvent,
} from './combatEffects';

/** Time for one health-bar step: the change preview, then the bar settling into it. */
const BAR_STEP_MS = 1200;
const NO_STEPS: readonly number[] = [];
/** How long a finished fight stays on the battlefield before the outcome appears, in ms. */
export const FINALE_MS = 3000;

/** The separator between the parts of a combat description, such as two effects. */
const PART_SEPARATOR = ' · ';

/** The list style that joins status names and strike bonuses, such as `Poison, Bleed` in English. */
const LIST_STYLE = { type: 'unit', style: 'short' } as const satisfies Intl.ListFormatOptions;

/**
 * Returns a description of a status a skill or item inflicts on an enemy, with its duration
 * and effect.
 *
 * @param t - The translation function.
 * @param format - The formatters for the reader's language.
 * @param debuff - The status, its duration and its strength.
 * @param onHit - Whether the status only lands when a strike hits, which adds an "On hit:"
 *   prefix. Defaults to `false`.
 */
function describeInflict(
  t: TFunction,
  format: Formatters,
  { kind, rounds, amount }: CombatDebuff,
  onHit = false,
) {
  const values = {
    status: statusName(t, kind),
    rounds: t('terms.rounds', { count: rounds }),
    amount: format.number(amount ?? 0),
  };
  const effect =
    kind === 'stun'
      ? t('combat.effect.inflict', values)
      : kind === 'weakened'
        ? t('combat.effect.inflictWeakened', values)
        : t('combat.effect.inflictDamage', values);
  return onHit ? t('combat.effect.onHit', { effect }) : effect;
}

/**
 * Returns a description of a buff a skill or item grants, with its duration and benefit.
 *
 * @param t - The translation function.
 * @param format - The formatters for the reader's language.
 * @param buff - The buff, its duration and its strength.
 */
function describeBuff(t: TFunction, format: Formatters, { kind, rounds, amount }: CombatBuff) {
  const values = {
    status: statusName(t, kind),
    rounds: t('terms.rounds', { count: rounds }),
    amount: format.number(amount),
  };
  return kind === 'strengthened'
    ? t('combat.effect.buffStrengthened', values)
    : kind === 'fortified'
      ? t('combat.effect.buffFortified', values)
      : t('combat.effect.buffRegen', values);
}

/**
 * Returns what a combat item does, such as healing, curing or inflicting, joined by ` · `.
 *
 * @param t - The translation function.
 * @param format - The formatters for the reader's language.
 * @param item - The combat item.
 */
function describeCombatItem(
  t: TFunction,
  format: Formatters,
  { heal, cures, inflicts, buffs }: ItemDef,
) {
  const effects: string[] = [];
  if (heal) effects.push(t('combat.effect.heal', { amount: format.number(heal) }));
  if (cures)
    effects.push(
      cures === 'all'
        ? t('combat.effect.cureAll')
        : t('combat.effect.cure', {
            statuses: format.list(
              cures.map((kind) => statusName(t, kind)),
              LIST_STYLE,
            ),
          }),
    );
  if (inflicts) effects.push(describeInflict(t, format, inflicts));
  if (buffs) effects.push(describeBuff(t, format, buffs));
  return effects.join(PART_SEPARATOR);
}

/**
 * Returns what a skill does, effect by effect and joined by ` · `, including the element its
 * strike deals with the player's current gear.
 *
 * @param t - The translation function.
 * @param format - The formatters for the reader's language.
 * @param book - The book being played.
 * @param state - The current game state, for the player's gear.
 * @param skill - The skill to describe.
 */
function describeSkill(
  t: TFunction,
  format: Formatters,
  book: BookDef,
  state: GameState,
  skill: SkillDef,
) {
  const effects = skillEffects(skill);
  const strikes = effects.some(({ kind }) => kind === 'strike');
  return effects
    .map((effect) => {
      switch (effect.kind) {
        case 'heal':
          return t('combat.effect.heal', { amount: format.number(effect.amount) });
        case 'buff':
          return describeBuff(t, format, effect.status);
        case 'strike': {
          const element = attackElement(book, state, skill);
          const bonuses = [
            effect.attackBonus
              ? t('combat.effect.attackBonus', { amount: format.number(effect.attackBonus) })
              : '',
            effect.damageBonus
              ? t('combat.effect.damageBonus', { amount: format.number(effect.damageBonus) })
              : '',
          ].filter(Boolean);
          const damage = t('combat.effect.elementDamage', { element: elementName(t, element) });
          return bonuses.length
            ? t('combat.effect.strikeBonus', {
                bonuses: format.list(bonuses, LIST_STYLE),
                damage,
              })
            : t('combat.effect.strike', { damage });
        }
        case 'inflict':
          return describeInflict(t, format, effect.status, strikes);
      }
    })
    .join(PART_SEPARATOR);
}

/**
 * Returns the player's maximum health: the `hp` stat's maximum, else its default, else the
 * current health, and never less than 1.
 */
function maxHealthOf(book: BookDef, state: GameState) {
  const health = book.stats.find((stat) => stat.id === 'hp');
  return Math.max(1, health?.max ?? health?.default ?? state.stats.hp);
}

/**
 * Returns the player's health after each heal or hit, in the order they happened.
 *
 * @param start - The player's health before the events.
 * @param events - The battle events, of which only heals and damage to the player count.
 * @param max - The player's maximum health, which heals don't go past.
 * @returns One value per heal or hit, never below 0. Empty if there were none.
 */
export function healthSteps(start: number, events: readonly CombatEvent[], max: number) {
  const steps: number[] = [];
  let hp = start;
  for (const event of events) {
    if (event.kind === 'heal') hp = Math.min(max, hp + event.amount);
    else if (
      event.kind === 'player-hit' ||
      (event.kind === 'status-damage' && event.side === 'player')
    )
      hp = Math.max(0, hp - event.amount);
    else continue;
    steps.push(hp);
  }
  return steps;
}

/** A fight that just finished, kept on screen while its last round plays out. */
export type CombatFinale = {
  /** The last game state of the fight, before the action that ended it. */
  previous: GameState;
  /**
   * The battlefield to show: `previous` with everyone's final health, the new inventory and
   * the closing log.
   */
  state: GameState;
};

/**
 * Keeps a just-finished fight on the battlefield for a moment, so the final blow,
 * health bars and enemy knockout play out before the outcome replaces it.
 *
 * Skipped when the browser asks for reduced motion.
 *
 * @param book - The book being played.
 * @param state - The current game state, or `undefined` before a game starts.
 * @returns The finale to show for {@link FINALE_MS} after a fight ends, or `undefined`.
 */
export function useCombatFinale(book: BookDef, state: GameState | undefined) {
  const [last, setLast] = useState(state?.combat ? state : undefined);
  const [finale, setFinale] = useState<CombatFinale>();
  if (state?.combat) {
    if (state !== last) {
      setLast(state);
      if (finale) setFinale(undefined);
    }
  } else if (last?.combat) {
    setLast(undefined);
    const log = state?.scene.combatLog;
    const lines = newCombatLines(last.combat.log, log);
    if (state && log && lines.length && lines.length < log.length && !prefersReducedMotion()) {
      const events = combatEvents(lines);
      const terminal = [...events]
        .reverse()
        .find(
          (event) => event.kind === 'victory' || event.kind === 'defeat' || event.kind === 'fled',
        );
      const soloKnockout = terminal?.kind === 'victory' && !terminal.retreat && !terminal.group;
      const retreated = (target: number) =>
        events.some((event) => event.kind === 'enemy-retreat' && event.target === target);
      const damageTo = (target: number) =>
        events.reduce(
          (sum, event) =>
            sum +
            ((event.kind === 'enemy-hit' ||
              (event.kind === 'status-damage' && event.side === 'enemy')) &&
            (event.target ?? 0) === target
              ? event.amount
              : 0),
          0,
        );
      const enemyHp = soloKnockout ? 0 : Math.max(0, last.combat.hp - damageTo(0));
      const additionalEnemies = last.combat.additionalEnemies?.map((extra, index) => ({
        ...extra,
        hp: Math.max(0, extra.hp - damageTo(index + 1)),
        ...(retreated(index + 1) ? { retreated: true as const } : {}),
        statuses: [],
      }));
      const hp =
        healthSteps(last.stats.hp, events, maxHealthOf(book, last)).at(-1) ?? last.stats.hp;
      setFinale({
        previous: last,
        state: {
          ...last,
          stats: { ...last.stats, hp },
          inventory: state.inventory,
          combat: {
            ...last.combat,
            hp: enemyHp,
            ...(retreated(0) ? { enemyRetreated: true as const } : {}),
            ...(additionalEnemies ? { additionalEnemies } : {}),
            log,
            statuses: { player: [], enemy: [] },
          },
        },
      });
    }
  }
  useEffect(() => {
    if (!finale) return;
    const timer = window.setTimeout(() => setFinale(undefined), FINALE_MS);
    return () => window.clearTimeout(timer);
  }, [finale]);
  return finale;
}

/** Shows the player's portrait, or the first letter of their name when the book has none. */
export function PlayerAvatar({ portrait, name }: { portrait?: string; name: string }) {
  return portrait ? (
    <img
      className="portrait combat-player-portrait"
      src={`${import.meta.env.BASE_URL}${portrait}`}
      alt=""
      width={56}
      height={56}
    />
  ) : (
    <span
      className="portrait combat-player-portrait combat-player-initial"
      aria-hidden="true"
      lang="en"
      translate="no"
    >
      {name.charAt(0)}
    </span>
  );
}

/** Shows the battlefield background image behind the combatants. */
export function CombatBackdrop() {
  return (
    <img
      className="combat-backdrop"
      src={`${import.meta.env.BASE_URL}battlefields/forest-clearing.webp`}
      alt=""
      width={1104}
      height={621}
    />
  );
}

/**
 * Shows a health bar that previews a change before settling: damage leaves a highlighted
 * trail that then drains, and healing shows the gain before the fill catches up.
 * `steps` are intermediate values (a heal, then a hit) played one after another, each
 * {@link BAR_STEP_MS} apart; `from` starts a newly mounted bar at an earlier value and
 * animates to `value`. `tone` picks the enemy or player colors. With reduced motion, the bar
 * skips the steps.
 */
export function HealthBar({
  label,
  value,
  max,
  tone,
  from,
  steps = NO_STEPS,
}: {
  label: string;
  value: number;
  max: number;
  tone: 'enemy' | 'player';
  from?: number;
  steps?: readonly number[];
}) {
  const [ready, setReady] = useState(from === undefined || (from === value && !steps.length));
  const [target, setTarget] = useState(from ?? value);
  const [shown, setShown] = useState(from ?? value);
  const [seenSteps, setSeenSteps] = useState(from === undefined ? steps : NO_STEPS);
  const [queue, setQueue] = useState<number[]>([]);
  const [change, setChange] = useState<'damage' | 'heal' | undefined>();
  // New steps replay even when health ends where it started (a heal, then an equal hit).
  if (ready && (value !== target || steps !== seenSteps)) {
    setSeenSteps(steps);
    if (value !== target || steps.length) {
      setTarget(value);
      const path = prefersReducedMotion() ? [value] : [...steps, value];
      const changes = path.filter((step, index) => step !== (index ? path[index - 1] : shown));
      if (changes.length) {
        setChange(changes[0] < shown ? 'damage' : 'heal');
        setShown(changes[0]);
      }
      setQueue(changes.slice(1));
    }
  }
  useEffect(() => {
    if (ready) return;
    // Let the starting value paint first so the change can transition from it.
    const timer = window.setTimeout(() => setReady(true), 60);
    return () => window.clearTimeout(timer);
  }, [ready]);
  useEffect(() => {
    if (!queue.length) return;
    const timer = window.setTimeout(() => {
      setChange(queue[0] < shown ? 'damage' : 'heal');
      setShown(queue[0]);
      setQueue(queue.slice(1));
    }, BAR_STEP_MS);
    return () => window.clearTimeout(timer);
  }, [queue, shown]);
  const fraction = Math.min(Math.max(shown, 0), max) / Math.max(max, 1);
  const size = { inlineSize: `${fraction * 100}%` };
  return (
    <div
      className={`health-bar health-bar-${tone}`}
      data-change={change}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
    >
      <span className="health-bar-trail" style={size} />
      <span className="health-bar-fill" style={size} />
    </div>
  );
}

/**
 * Shows a fight: each enemy with its health and statuses, the player's health and statuses,
 * and the commands to pick a target, attack, defend, flee, use a skill or item, and open the
 * combat log. Shows nothing when there is no fight or its enemy isn't in the book.
 *
 * `onAction` is called with the command the user picks. Attacks, skills and items that
 * inflict a status are aimed at the selected enemy.
 */
export function CombatEncounter({
  book,
  state,
  onAction,
  previous,
  ended = false,
}: {
  book: BookDef;
  state: GameState;
  onAction: (action: CombatAction) => void;
  /** State before the latest action, for a battlefield mounted mid-change (the finale). */
  previous?: GameState;
  /** Whether the fight is over and only playing out, which disables commands. Defaults to no. */
  ended?: boolean;
}) {
  const { t } = useTranslation();
  const format = useFormatters();
  const [logOpen, setLogOpen] = useState(false);
  const [target, setTarget] = useState(0);
  const [track, setTrack] = useState({ before: previous ?? state, now: state });
  if (state !== track.now) setTrack({ before: track.now, now: state });
  const maxHealth = maxHealthOf(book, state);
  const playerSteps = useMemo(
    () =>
      healthSteps(
        track.before.stats.hp,
        combatEvents(newCombatLines(track.before.combat?.log, track.now.combat?.log)),
        maxHealth,
      ),
    [track, maxHealth],
  );
  const logToggle = useRef<HTMLButtonElement>(null);
  const logPanel = useRef<HTMLElement>(null);
  const logClose = useRef<HTMLButtonElement>(null);

  function closeLog() {
    setLogOpen(false);
    logToggle.current?.focus();
  }

  useEffect(() => {
    if (!logOpen) return;
    logClose.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeLog();
    };
    // The panel covers part of the page, so it closes when a pointer press or keyboard focus
    // moves anywhere but the panel and its toggle.
    const closeIfOutside = (event: Event) => {
      const target = event.target as Node;
      if (!logPanel.current?.contains(target) && !logToggle.current?.contains(target)) {
        setLogOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', closeIfOutside);
    document.addEventListener('focusin', closeIfOutside);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', closeIfOutside);
      document.removeEventListener('focusin', closeIfOutside);
    };
  }, [logOpen]);

  const combat = state.combat;
  const enemy = book.enemies.find((entry) => entry.id === combat?.enemy);
  if (!combat || !enemy) return null;
  const enemyIds = [combat.enemy, ...(combat.enemyGroup ?? [])];
  const combatants = enemyIds.flatMap((id, index) => {
    const definition = book.enemies.find((entry) => entry.id === id);
    if (!definition) return [];
    const extra = combat.additionalEnemies?.[index - 1];
    const numbered = enemyIds.filter((enemyId) => enemyId === id).length > 1;
    return [
      {
        definition,
        index,
        name: numbered
          ? t('combat.enemy.numbered', {
              name: definition.name,
              number: format.number(
                enemyIds.slice(0, index + 1).filter((enemyId) => enemyId === id).length,
              ),
            })
          : definition.name,
        numbered,
        hp: index === 0 ? combat.hp : (extra?.hp ?? definition.hp),
        statuses: index === 0 ? combat.statuses?.enemy : extra?.statuses,
        abilityState: index === 0 ? combat.enemyAbilityState : extra?.abilityState,
        retreated: index === 0 ? combat.enemyRetreated : extra?.retreated,
      },
    ];
  });
  const livingTargets = combatants.filter(({ hp, retreated }) => hp > 0 && !retreated);
  const selectedTarget = livingTargets.some(({ index }) => index === target)
    ? target
    : (livingTargets[0]?.index ?? 0);
  const combatItems = book.items.filter(isCombatItem);
  const skills = learnedSkills(book, state);
  const attackType = attackElement(book, state);
  const sendAction = (action: CombatAction) => {
    if (action.kind === 'attack' || action.kind === 'skill') {
      onAction({ ...action, target: selectedTarget });
      return;
    }
    if (action.kind === 'item' && book.items.find(({ id }) => id === action.item)?.inflicts) {
      onAction({ ...action, target: selectedTarget });
      return;
    }
    onAction(action);
  };

  const arena = (
    <section
      className="combat combat-arena"
      aria-label={t('combat.encounter')}
      data-ended={ended || undefined}
    >
      <div className="combat-field">
        <CombatBackdrop />
        <div className={combatants.length > 1 ? 'combat-enemy-group' : undefined}>
          {combatants.map(
            ({ definition, index, name, numbered, hp, statuses, abilityState, retreated }) => {
              const previousExtra = previous?.combat?.additionalEnemies?.[index - 1];
              const previousHp =
                index === 0 ? previous?.combat?.hp : (previousExtra?.hp ?? definition.hp);
              return (
                <article
                  key={`${index}:${definition.id}`}
                  className={combatants.length > 1 ? 'combat-enemy' : undefined}
                  data-combatant-index={index}
                  data-selected={selectedTarget === index || undefined}
                >
                  <header
                    className={
                      definition.portrait ? 'portrait-heading combat-portrait-heading' : undefined
                    }
                  >
                    {definition.portrait ? (
                      <img
                        className="portrait"
                        src={`${import.meta.env.BASE_URL}${definition.portrait}`}
                        alt=""
                        width={112}
                        height={112}
                      />
                    ) : (
                      <svg className="combat-silhouette" viewBox="0 0 96 96" aria-hidden="true">
                        <path
                          fill="#13242a"
                          stroke="#90b6a4"
                          strokeWidth="2"
                          d="M22 39 15 13l25 15h16l25-15-7 26 7 11 3 21-16 13H28L12 71l3-21z"
                        />
                        <path fill="#ffe5a1" d="m27 48 15 5-11 5zm42 0-15 5 11 5z" />
                      </svg>
                    )}
                    <div>
                      {numbered ? (
                        <h2>{name}</h2>
                      ) : (
                        <h2 lang="en" translate="no">
                          {name}
                        </h2>
                      )}
                      <p>
                        {[
                          ...(definition.level !== undefined
                            ? [t('combat.enemy.level', { level: format.number(definition.level) })]
                            : []),
                          t('combat.enemy.health', {
                            hp: format.number(hp),
                            max: format.number(definition.hp),
                          }),
                          t('combat.enemy.round', { round: format.number(combat.round + 1) }),
                          t('combat.enemy.damage', {
                            damage: enemyDamageText(t, format, definition.damage),
                          }),
                          ...(retreated ? [t('combat.enemy.retreated')] : []),
                        ].join(PART_SEPARATOR)}
                      </p>
                      {abilityState?.windingUp && (
                        <p>
                          <Trans
                            i18nKey="combat.enemy.windUp"
                            components={{ strong: <strong /> }}
                          />
                        </p>
                      )}
                      <StatusBadges
                        label={
                          combatants.length > 1
                            ? t('combat.enemy.statusLabelNumbered', {
                                number: format.number(index + 1),
                              })
                            : t('combat.enemy.statusLabel')
                        }
                        statuses={statuses}
                      />
                    </div>
                  </header>
                  <HealthBar
                    label={
                      combatants.length > 1
                        ? t('combat.enemy.healthLabelNumbered', {
                            number: format.number(index + 1),
                          })
                        : t('combat.enemy.healthLabel')
                    }
                    value={hp}
                    max={definition.hp}
                    tone="enemy"
                    from={previousHp}
                  />
                </article>
              );
            },
          )}
        </div>
      </div>
      <div className="combat-hud">
        <div className="combat-health">
          <PlayerAvatar portrait={book.player.portrait} name={state.player.name} />
          <div className="combat-player-status">
            <div className="combat-player-health">
              <span lang="en" translate="no">
                {state.player.name}
              </span>
              <span>
                {t('combat.player.health', {
                  hp: format.number(state.stats.hp),
                  max: format.number(maxHealth),
                })}
              </span>
            </div>
            <HealthBar
              label={t('combat.player.healthLabel')}
              value={state.stats.hp}
              max={maxHealth}
              tone="player"
              from={previous?.stats.hp}
              steps={playerSteps}
            />
            <StatusBadges
              label={t('combat.player.statusLabel')}
              statuses={combat.statuses?.player}
            />
          </div>
        </div>
        <div className="combat-commands" role="group" aria-label={t('combat.commands.label')}>
          {combatants.length > 1 && (
            <fieldset className="combat-targets" aria-label={t('combat.commands.targets')}>
              <legend>{t('combat.commands.target')}</legend>
              {combatants.map(({ definition, index, name, hp, retreated }) => (
                <label key={`${index}:${definition.id}`}>
                  <input
                    type="radio"
                    name="combat-target"
                    value={index}
                    checked={selectedTarget === index}
                    disabled={ended || hp <= 0 || !!retreated}
                    onChange={() => setTarget(index)}
                  />
                  <span>
                    {t('combat.commands.targetOption', {
                      name,
                      hp: format.number(hp),
                      max: format.number(definition.hp),
                    })}
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          <div className="toolbar-actions">
            <button
              disabled={ended || !livingTargets.length}
              onClick={() => sendAction({ kind: 'attack' })}
            >
              <Sword aria-hidden="true" />
              {t('combat.commands.attack')}
              {attackType !== 'physical' && (
                <small>
                  {' '}
                  {t('combat.commands.attackElement', { element: elementName(t, attackType) })}
                </small>
              )}
            </button>
            <button disabled={ended} onClick={() => onAction({ kind: 'defend' })}>
              <Shield aria-hidden="true" />
              {t('combat.commands.defend')}
            </button>
            <button disabled={ended || !combat.flee} onClick={() => onAction({ kind: 'flee' })}>
              <Footprints aria-hidden="true" />
              {t('combat.commands.flee')}
            </button>
          </div>
          {!!skills.length && (
            <fieldset aria-label={t('combat.commands.skills')}>
              <legend>{t('combat.commands.skills')}</legend>
              {skills.map((skill) => {
                const { remaining, reason } = combatSkillAvailability(skill, state);
                return (
                  <button
                    key={skill.id}
                    disabled={ended || !!reason}
                    onClick={() => sendAction({ kind: 'skill', skill: skill.id })}
                  >
                    <span lang="en" translate="no">
                      {skill.name}
                    </span>
                    <small lang="en" translate="no">
                      {skill.description}
                    </small>
                    <small>
                      {[
                        describeSkill(t, format, book, state, skill),
                        ...(remaining !== undefined
                          ? [
                              t('combat.commands.usesLeft', {
                                count: remaining,
                                number: format.number(remaining),
                              }),
                            ]
                          : []),
                        ...(reason ? [engineMessageText(t, reason)] : []),
                      ].join(PART_SEPARATOR)}
                    </small>
                  </button>
                );
              })}
            </fieldset>
          )}
          <fieldset>
            <legend>{t('combat.commands.useItem')}</legend>
            {combatItems.map((item) => {
              const reason = combatItemUnavailableReason(item, state);
              return (
                <button
                  key={item.id}
                  disabled={ended || !!reason}
                  onClick={() => sendAction({ kind: 'item', item: item.id })}
                >
                  <span>
                    {t('combat.commands.itemCount', {
                      name: item.name,
                      quantity: format.number(state.inventory[item.id] ?? 0),
                    })}
                  </span>
                  <small>
                    {[
                      describeCombatItem(t, format, item),
                      ...(reason && reason.key !== 'item.noneOwned'
                        ? [engineMessageText(t, reason)]
                        : []),
                    ].join(PART_SEPARATOR)}
                  </small>
                </button>
              );
            })}
            {!combatItems.length && <p>{t('combat.commands.noItems')}</p>}
          </fieldset>
        </div>
        <button
          ref={logToggle}
          className="ghost combat-log-toggle"
          aria-expanded={logOpen}
          aria-controls={logOpen ? 'combat-log-panel' : undefined}
          onClick={() => setLogOpen((open) => !open)}
        >
          {t('combat.log.toggle', {
            count: combat.log.length,
            number: format.number(combat.log.length),
          })}
        </button>
      </div>
    </section>
  );

  // The panel goes after the arena, not inside it: it follows its toggle in the Tab order, and
  // the arena's shake transform would otherwise move this fixed panel with it.
  return (
    <>
      {arena}
      {logOpen && (
        <aside
          ref={logPanel}
          id="combat-log-panel"
          className="combat-log-panel"
          role="dialog"
          aria-labelledby="combat-log-panel-title"
        >
          <header>
            <h2 id="combat-log-panel-title">{t('combat.log.title')}</h2>
            <button ref={logClose} className="ghost" onClick={closeLog}>
              {t('combat.log.close')}
            </button>
          </header>
          <CombatLog state={state} compact />
        </aside>
      )}
    </>
  );
}

const TOAST_MS = 3500;
const TOAST_STAGGER_MS = 700;
const MAX_TOASTS = 4;

/** Returns the lines added to a combat log since `previous`; a restarted log counts as all new. */
export function newCombatLines(
  previous: readonly CombatLogLine[] | undefined,
  next: readonly CombatLogLine[] | undefined,
): CombatLogLine[] {
  if (!next?.length || next === previous) return [];
  const continues =
    previous !== undefined &&
    next.length >= previous.length &&
    previous.every((line, index) => sameCombatLogLine(next[index], line));
  return next.slice(continues ? previous.length : 0);
}

/** Shows a combatant's active statuses with the rounds left, or nothing when there are none. */
function StatusBadges({ label, statuses }: { label: string; statuses?: CombatStatus[] }) {
  const { t } = useTranslation();
  if (!statuses?.length) return null;
  return (
    <ul className="combat-statuses" aria-label={label}>
      {statuses.map(({ kind, rounds }) => (
        <li key={kind}>
          {t(isBuffKind(kind) ? 'combat.status.buffBadge' : 'combat.status.badge', {
            status: statusName(t, kind),
            rounds: t('terms.rounds', { count: rounds }),
          })}
        </li>
      ))}
    </ul>
  );
}

/**
 * Shows new combat log lines as short-lived toasts at the top of the screen and plays
 * on-screen animations for the battle events they describe. Stays mounted around the
 * encounter so closing lines (final blow, victory, XP) still appear after it closes.
 * Set `announceInitial` to also show the lines already in the log when it mounts.
 */
export function CombatFeedback({
  state,
  announceInitial = false,
}: {
  state: GameState;
  announceInitial?: boolean;
}) {
  const log = state.combat?.log ?? state.scene.combatLog;
  const seen = useRef(announceInitial ? undefined : log);
  const nextId = useRef(0);
  const fxLayer = useRef<HTMLDivElement>(null);
  const lastEnemy = useRef<{ x: number; y: number }>();
  const { t } = useTranslation();
  const [toasts, setToasts] = useState<{ id: number; line: CombatLogLine; expires: number }[]>([]);
  const host = typeof document === 'undefined' ? null : document.body;

  useEffect(() => {
    const lines = newCombatLines(seen.current, log);
    seen.current = log;
    if (lines.length && fxLayer.current)
      playCombatEffects(fxLayer.current, combatEvents(lines), lastEnemy.current);
    lastEnemy.current = centerOf(enemyElement()) ?? lastEnemy.current;
    if (!lines.length) return;
    const now = Date.now();
    const added = lines.map((line, index) => ({
      id: nextId.current++,
      line,
      expires: now + TOAST_MS + index * TOAST_STAGGER_MS,
    }));
    setToasts((current) => [...current, ...added].slice(-MAX_TOASTS));
  }, [log]);
  useEffect(() => {
    if (!toasts.length) return;
    const soonest = Math.min(...toasts.map((toast) => toast.expires));
    const timer = window.setTimeout(
      () => setToasts((current) => current.filter((toast) => toast.expires > Date.now())),
      Math.max(0, soonest - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [toasts]);

  if (!host) return null;
  return createPortal(
    <>
      <div ref={fxLayer} className="combat-fx" aria-hidden="true" />
      <ol className="combat-toasts" aria-live="polite" aria-label={t('combat.log.messages')}>
        {toasts.map((toast) => (
          <li
            key={toast.id}
            className={`combat-toast${combatLogTone(toast.line)}`}
            {...(typeof toast.line === 'string' ? { lang: 'en', translate: 'no' as const } : {})}
          >
            {combatLogText(t, toast.line)}
          </li>
        ))}
      </ol>
    </>,
    host,
  );
}

/**
 * Shows the fight's combat log, or the log of the fight that just ended, scrolled to the
 * newest line. `compact` hides the heading and live announcements, for use inside the log
 * panel. Shows nothing when there is no log.
 */
export function CombatLog({ state, compact = false }: { state: GameState; compact?: boolean }) {
  const { t } = useTranslation();
  const listRef = useRef<HTMLOListElement>(null);
  const log = state.combat?.log ?? state.scene.combatLog;
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [log]);
  if (!log) return null;
  return (
    <section className="combat-log" aria-label={compact ? undefined : t('combat.log.title')}>
      {!compact && <h3>{t('combat.log.title')}</h3>}
      <ol
        ref={listRef}
        aria-live={compact ? undefined : 'polite'}
        aria-relevant={compact ? undefined : 'additions'}
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Keyboard users focus the scrollable log to scroll it.
        tabIndex={0}
      >
        {log.map((line, index) =>
          typeof line === 'string' ? (
            <li key={index} lang="en" translate="no">
              {line}
            </li>
          ) : (
            <li key={index}>{combatLogText(t, line)}</li>
          ),
        )}
      </ol>
    </section>
  );
}
