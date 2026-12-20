import {
  activeLearning,
  choose,
  combatAction,
  continueLearning,
  getLearningFeedback,
  newGame,
  rollCheck,
  setEquipment,
  spendStatPoints,
  submitLearningAnswer,
  trade,
  consumeItem,
} from './engine';
import { storyMap } from './storyMap';
import { combatSkillAvailability, learnedSkills } from './skills';
import { combatItemUnavailableReason } from './statuses';
import type { BookDef, CombatAction, GameState } from './types';

/** Limits and starting points for {@link coverageSteps} and {@link checkCoverage}. */
export interface CoverageOptions {
  /**
   * The most distinct game states to explore in total, shared equally between the starting
   * states. Must be a positive whole number. Defaults to `4000`.
   */
  maxStates?: number;
  /** The most moves in one route. Must be a positive whole number. Defaults to `60`. */
  maxDepth?: number;
  /**
   * The unsigned 32-bit seeds to start from, each combined with every origin of the book.
   * Must not be empty. Ignored when `starts` is given. Defaults to `[1, 42]`.
   */
  seeds?: number[];
  /**
   * Explicit starting states (for example campaign entry states with carried-over values).
   * Replaces the default seed × origin starts; each state's run seed and origin are reported.
   * Must not be empty when given.
   */
  starts?: GameState[];
}

/** A route of legal moves that leads to a soft lock. */
export interface CoverageWitness {
  /** The id of the passage where the player gets stuck. */
  passage: string;
  /** The origin the route starts with. Left out when the book has no origins. */
  origin?: string;
  /** The seed the route starts with. */
  seed: number;
  /** Readable descriptions of each move from the start, in order. */
  moves: string[];
}

/** What a coverage run reached and what it didn't. */
export interface CoverageReport {
  /** The number of distinct game states explored. */
  explored: number;
  /** Whether a state or depth limit stopped exploration before every route was finished. */
  limited: boolean;
  /** The ids of passages reached, sorted. */
  reachedPassages: string[];
  /** The passage ids of declared endings reached, sorted. */
  reachedEndings: string[];
  /** The passage ids of declared endings never reached, in declaration order. */
  uncoveredEndings: string[];
  /** Choices in the story that were never seen unlocked outside combat. */
  uncoveredChoices: { passage: string; text: string; target: string }[];
  /**
   * Routes to passages that have exits in the story map but leave the player with no move
   * and are not declared endings, at most one for each passage and origin.
   */
  softLocks: CoverageWitness[];
}

/** Returns a key that identifies a choice by its passage, text and target. */
const choiceKey = (passage: string, text: string, target: string) =>
  JSON.stringify([passage, text, target]);

/**
 * Bounded, deterministic playthrough sampling, not a proof of unreachability.
 * Every witness uses legal engine moves; RNG-equivalent story states share a sample.
 * Yields periodically so author interfaces can remain responsive.
 *
 * Each yielded value is the number of states explored so far; the generator returns the
 * finished report.
 *
 * @throws `Error` if a limit is not a positive whole number, `seeds` is empty or has a value
 *   outside the unsigned 32-bit range, or `starts` is empty.
 */
export function* coverageSteps(
  book: BookDef,
  { maxStates = 4000, maxDepth = 60, seeds = [1, 42], starts }: CoverageOptions = {},
): Generator<number, CoverageReport> {
  if (
    !Number.isSafeInteger(maxStates) ||
    maxStates < 1 ||
    !Number.isSafeInteger(maxDepth) ||
    maxDepth < 1 ||
    seeds.length === 0 ||
    seeds.some((seed) => !Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) ||
    (starts !== undefined && starts.length === 0)
  )
    throw new Error('Coverage requires positive whole limits and unsigned 32-bit seeds');

  const graph = storyMap(book);
  const outgoing = new Set(graph.edges.map((edge) => edge.from));
  const reachedPassages = new Set<string>();
  const reachedEndings = new Set<string>();
  const unlocked = new Set<string>();
  const softLocks = new Map<string, CoverageWitness>();
  const seen = new Set<string>();
  const heavyIntervals = new Map(
    book.enemies.map((enemy) => [
      enemy.id,
      enemy.abilities?.find((ability) => ability.kind === 'heavy')?.every ?? 1,
    ]),
  );
  let explored = 0;
  let limited = false;
  const origins = book.origins?.length ? book.origins.map((origin) => origin.id) : [undefined];
  const runs =
    starts?.map((state, sample) => ({
      sample,
      seed: state.runSeed ?? state.rng,
      origin: state.player.origin,
      start: state,
    })) ??
    seeds.flatMap((seed, sample) =>
      origins.map((origin) => ({ sample, seed, origin, start: newGame(book, seed, origin) })),
    );
  // Each start gets an equal budget so a repeatable loop cannot starve later origins.
  const budget = Math.max(1, Math.floor(maxStates / runs.length));

  for (const { sample, seed, origin, start } of runs) {
    const stack = [{ state: start, moves: [] as string[] }];
    const runPassages = new Set<string>();
    let count = 0;
    while (stack.length && count < budget && explored < maxStates) {
      // Alternate deep routes with passage-first routes across seed samples.
      const fresh =
        sample % 2 === 0
          ? -1
          : stack.findIndex((entry) => !runPassages.has(entry.state.scene.passageId));
      const [{ state, moves }] = stack.splice(fresh < 0 ? stack.length - 1 : fresh, 1);
      const skills = state.combat
        ? learnedSkills(book, state).map((skill) => ({
            id: skill.id,
            ...combatSkillAvailability(skill, state),
          }))
        : [];
      // Rendering and logs do not affect future moves. RNG is deliberately sampled,
      // but gate snapshots must remain distinct after equipment/point refreshes.
      const key = JSON.stringify([
        seed,
        state.player,
        state.stats,
        state.inventory,
        state.flags,
        state.standing,
        state.visited,
        state.equipment,
        state.shopStock,
        state.scene.shop,
        state.xp,
        state.statPoints,
        state.scene.passageId,
        state.scene.choices,
        state.scene.checks,
        state.scene.learning,
        state.sceneDice,
        state.sceneContexts,
        state.combat && {
          ...state.combat,
          // Only the search key uses phases; the engine keeps the absolute numeric round.
          round: undefined,
          heavyPhases: [state.combat.enemy, ...(state.combat.enemyGroup ?? [])].map(
            (enemyId) => state.combat!.round % (heavyIntervals.get(enemyId) ?? 1),
          ),
          log: [],
          events: undefined,
          skillUses: skills.map(({ remaining, cooldown }) => [
            remaining,
            remaining === 0 ? 0 : cooldown,
          ]),
        },
      ]);
      if (seen.has(key)) continue;
      seen.add(key);
      count++;
      explored++;
      const id = state.scene.passageId;
      runPassages.add(id);
      reachedPassages.add(id);
      if (state.scene.ending && book.endings?.some((ending) => ending.passage === id))
        reachedEndings.add(id);
      if (!state.combat)
        for (const choice of state.scene.choices)
          if (!choice.locked) unlocked.add(choiceKey(id, choice.text, choice.target));

      const successors: { state: GameState; moves: string[] }[] = [];
      const add = (next: GameState, move: string) =>
        successors.push({ state: next, moves: [...moves, move] });
      if (moves.length >= maxDepth) {
        limited = true;
      } else if (state.combat) {
        const actions: CombatAction[] = [
          // The deep-route stack pops from the end; keep base actions ahead of skill variations.
          ...skills
            .filter(({ reason }) => !reason)
            .map(({ id: skill }): CombatAction => ({ kind: 'skill', skill })),
          { kind: 'attack' },
          { kind: 'defend' },
          ...(state.combat.flee ? [{ kind: 'flee' } as const] : []),
          ...book.items
            .filter((item) => !combatItemUnavailableReason(item, state))
            .map((item): CombatAction => ({ kind: 'item', item: item.id })),
        ];
        for (const action of actions) {
          const detail =
            action.kind === 'item' ? action.item : action.kind === 'skill' ? action.skill : '';
          const targets = [state.combat.enemy, ...(state.combat.enemyGroup ?? [])].flatMap(
            (_, index) => {
              const extra = state.combat!.additionalEnemies?.[index - 1];
              const hp = index === 0 ? state.combat!.hp : (extra?.hp ?? 0);
              const retreated = index === 0 ? state.combat!.enemyRetreated : extra?.retreated;
              return hp > 0 && !retreated ? [index] : [];
            },
          );
          const needsTarget =
            action.kind === 'attack' ||
            action.kind === 'skill' ||
            (action.kind === 'item' &&
              !!book.items.find((item) => item.id === action.item)?.inflicts);
          const variants = needsTarget
            ? targets.map((target): CombatAction => ({ ...action, target }))
            : [action];
          for (const variant of variants)
            for (const dice of ['max', 'min', undefined] as const)
              add(
                combatAction(book, state, variant, dice),
                `${id}: ${action.kind}${detail ? ` ${detail}` : ''}${'target' in variant && variant.target !== undefined ? ` target ${variant.target + 1}` : ''} (${dice ?? 'seeded'})`,
              );
        }
      } else if (state.scene.learning) {
        const { interaction } = activeLearning(book, state);
        const revealed = getLearningFeedback(book, state)?.kind === 'reveal';
        add(
          revealed
            ? continueLearning(book, state)
            : submitLearningAnswer(book, state, interaction.solution),
          `${id}: ${interaction.kind} ${revealed ? 'continue' : 'solve'} -> ${interaction.target}`,
        );
      } else {
        const merchant = book.merchants?.find((entry) => entry.id === state.scene.shop);
        if (merchant) {
          for (const offer of merchant.inventory) {
            const balance = state.inventory[merchant.currency] ?? 0;
            const owned = state.inventory[offer.item] ?? 0;
            const stock = state.shopStock?.[merchant.id]?.[offer.item] ?? offer.stock;
            if (balance >= offer.price && stock !== 0 && owned < Number.MAX_SAFE_INTEGER)
              add(trade(book, state, 'buy', offer.item), `${id}: buy ${offer.item}`);
            if (
              offer.buyBack !== undefined &&
              owned > 0 &&
              Number.isSafeInteger(balance + offer.buyBack) &&
              (stock === undefined || stock < Number.MAX_SAFE_INTEGER)
            )
              add(trade(book, state, 'sell', offer.item), `${id}: sell ${offer.item}`);
          }
        }
        for (const choice of state.scene.choices)
          if (!choice.locked)
            add(
              choose(book, state, choice.id),
              `${id}: choice ${choice.id} ${choice.text} -> ${choice.target}`,
            );
        for (const check of state.scene.checks)
          for (const dice of ['max', 'min', undefined] as const)
            add(
              rollCheck(book, state, check.id, dice),
              `${id}: check ${check.id} ${check.label} (${dice ?? 'seeded'})`,
            );
        if (!state.scene.ending || outgoing.has(id)) {
          for (const item of book.items)
            if (item.equip && state.inventory[item.id] > 0 && state.equipment !== item.id)
              add(setEquipment(book, state, item.id), `${id}: equip ${item.id}`);
          if (state.equipment) add(setEquipment(book, state), `${id}: unequip`);
          const maxHp = book.stats.find((stat) => stat.id === 'hp')?.max;
          if (maxHp === undefined || state.stats.hp < maxHp)
            for (const item of book.items)
              if (item.heal && state.inventory[item.id] > 0)
                add(consumeItem(book, state, item.id), `${id}: use ${item.id}`);
          if (state.statPoints > 0)
            for (const stat of book.stats)
              if (!stat.hidden && (stat.max === undefined || state.stats[stat.id] < stat.max))
                add(spendStatPoints(book, state, { [stat.id]: 1 }), `${id}: +1 ${stat.id}`);
        }
      }
      const canLeave =
        !state.combat &&
        (!!state.scene.learning ||
          state.scene.checks.length > 0 ||
          state.scene.choices.some((choice) => !choice.locked));
      const canPrepare = successors.some(
        (next) =>
          !!next.state.scene.shop ||
          !!next.state.combat ||
          !!next.state.scene.learning ||
          next.state.scene.checks.length > 0 ||
          next.state.scene.choices.some((choice) => !choice.locked),
      );
      if (
        moves.length < maxDepth &&
        !state.combat &&
        !canLeave &&
        !canPrepare &&
        outgoing.has(id) &&
        !(
          state.statPoints > 0 &&
          book.stats.some(
            (stat) => !stat.hidden && (stat.max === undefined || state.stats[stat.id] < stat.max),
          )
        ) &&
        !(state.scene.ending && book.endings?.some((ending) => ending.passage === id))
      ) {
        const lockKey = JSON.stringify([id, origin]);
        if (!softLocks.has(lockKey)) softLocks.set(lockKey, { passage: id, origin, seed, moves });
      }
      // New destinations first; deeper revisits can still discover changed gates.
      successors.sort(
        (a, b) =>
          Number(reachedPassages.has(b.state.scene.passageId)) -
          Number(reachedPassages.has(a.state.scene.passageId)),
      );
      stack.push(...successors);
      if (explored % 50 === 0) yield explored;
    }
    if (stack.length) limited = true;
  }
  const choices = new Map(
    graph.edges
      .filter((edge) => edge.kind === 'choice')
      .map((edge) => [
        choiceKey(edge.from, edge.label, edge.to),
        { passage: edge.from, text: edge.label, target: edge.to },
      ]),
  );
  return {
    explored,
    limited,
    reachedPassages: [...reachedPassages].sort(),
    reachedEndings: [...reachedEndings].sort(),
    uncoveredEndings: (book.endings ?? [])
      .map((ending) => ending.passage)
      .filter((id) => !reachedEndings.has(id)),
    uncoveredChoices: [...choices]
      .filter(([key]) => !unlocked.has(key))
      .map(([, choice]) => choice),
    softLocks: [...softLocks.values()],
  };
}

/**
 * Runs {@link coverageSteps} to completion without yielding and returns its report.
 *
 * @throws `Error` if the options are invalid, as for {@link coverageSteps}.
 */
export function checkCoverage(book: BookDef, options?: CoverageOptions): CoverageReport {
  const steps = coverageSteps(book, options);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}
