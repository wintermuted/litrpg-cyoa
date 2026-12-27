import {
  effectiveStat,
  evaluate,
  splitRef,
  toNum,
  truthy,
  walkExpr,
  type EvalContext,
} from './expr';
import { rollEnemyDamage } from './enemies';
import {
  applyAffinity,
  attackElement,
  ELEMENT_AFFINITIES,
  elementAffinity,
  isDamageElement,
} from './elements';
import { createRng, randomSeed, type DiceOverride } from './rng';
import { walkNodes } from './passage';
import { combatSkillAvailability, learnedSkills, skillEffects } from './skills';
import {
  applyStatus,
  clearStatus,
  combatItemUnavailableReason,
  itemCuresStatus,
  positiveWhole,
  validCombatStatuses,
} from './statuses';
import {
  engineError,
  isCombatLogLine,
  isEngineMessage,
  JOURNAL_MESSAGE_KEYS,
  type CombatLogKey,
  type EnemyName,
  type EngineMessage,
  type SaveMessageKey,
} from './messages';
import {
  ID_RE,
  type BookDef,
  type Combat,
  type CombatAction,
  type CombatEvent,
  type CombatSide,
  type CombatState,
  type CombatStatus,
  type DamageElement,
  type DiceRoll,
  type Effect,
  type Expr,
  type GameState,
  type LearningFeedback,
  type LearningInteraction,
  type SceneLearning,
  type JournalEntry,
  type RollResult,
  type Scene,
  type SceneCheck,
  type SceneChoice,
  type SceneEvalContext,
  type StoryNode,
  type Value,
} from './types';

const MAX_TRIGGER_DEPTH = 5;
const LEARNING_ATTEMPT_LIMIT = 3;
const COMPARISONS = ['<', '<=', '>', '>=', '==', '!='];
/** The most journal entries a save keeps. Older entries are dropped first. */
export const MAX_JOURNAL = 200;

const JOURNAL_KINDS = new Set<JournalEntry['kind']>(['choice', 'check', 'combat']);

/**
 * Returns a copy of the state with a journal entry added for the current turn and passage,
 * trimmed to the newest {@link MAX_JOURNAL} entries.
 *
 * @param state - The state to add the entry to. It is not changed.
 * @param kind - The kind of move.
 * @param move - The choice text, or a message describing a check or fight and its outcome.
 */
function withJournal(
  state: GameState,
  kind: JournalEntry['kind'],
  move: string | EngineMessage,
): GameState {
  const entry: JournalEntry = {
    turn: state.turn,
    passage: state.scene.passageId,
    kind,
    ...(typeof move === 'string' ? { text: move } : { message: move }),
  };
  return { ...state, journal: [...(state.journal ?? []), entry].slice(-MAX_JOURNAL) };
}

/** Returns whether a value is the id of one of the book's own passages. */
const hasPassage = (book: BookDef, id: unknown): id is string =>
  typeof id === 'string' && Object.hasOwn(book.passages, id);

/**
 * Starts a new run of a book and enters its start passage.
 *
 * `prepare` can adjust the fresh state before the start passage runs, so carried-over
 * campaign values are visible to its text, effects and choices.
 *
 * @param book - The book to play.
 * @param seed - The run's random seed, as an unsigned 32-bit integer. Defaults to a random seed.
 * @param originId - The id of the character origin whose stats and inventory to apply. Left
 *   out, the book's defaults are used.
 * @param prepare - Called with the fresh state before the start passage runs. It may mutate
 *   the state in place.
 * @returns The state after entering the start passage.
 * @throws `EngineError` if `originId` is not one of the book's origins.
 */
export function newGame(
  book: BookDef,
  seed: number = randomSeed(),
  originId?: string,
  prepare?: (state: GameState) => void,
): GameState {
  const origin = book.origins?.find((entry) => entry.id === originId);
  if (originId !== undefined && !origin)
    throw engineError('errors.unknownOrigin', `Unknown origin '${originId}'`, { origin: originId });
  const state: GameState = {
    format: 1,
    bookSlug: book.slug,
    bookVersion: book.version,
    stats: { ...Object.fromEntries(book.stats.map((s) => [s.id, s.default])), ...origin?.stats },
    inventory: { ...book.inventory, ...origin?.inventory },
    flags: { ...book.flags },
    standing: Object.fromEntries(
      (book.npcs ?? [])
        .filter((npc) => npc.standing !== undefined)
        .map((npc) => [npc.id, npc.standing!]),
    ),
    visited: {},
    player: { name: book.player.name, ...(origin ? { origin: origin.id } : {}) },
    rng: seed >>> 0,
    runSeed: seed >>> 0,
    turn: 0,
    sceneSeed: seed >>> 0,
    sceneDice: {},
    sceneContexts: {},
    xp: 0,
    level: 1,
    statPoints: 0,
    journal: [],
    scene: { passageId: book.start, markdown: '', choices: [], checks: [], ending: false },
  };
  prepare?.(state);
  return enterPassage(book, state, book.start);
}

/** Returns a stat value limited to the stat's `min` and `max`, if the book sets them. */
function clampStat(book: BookDef, id: string, value: number): number {
  const def = book.stats.find((s) => s.id === id);
  let v = value;
  if (def?.min !== undefined) v = Math.max(def.min, v);
  if (def?.max !== undefined) v = Math.min(def.max, v);
  return v;
}

/**
 * Returns the starting state of a fight, with every enemy at full health and no statuses.
 *
 * @throws `EngineError` if the lead enemy or any enemy in the group is not in the book.
 */
function initializeCombat(book: BookDef, definition: Combat): CombatState {
  const enemy = book.enemies.find((entry) => entry.id === definition.enemy);
  if (!enemy)
    throw engineError('errors.unknownEnemy', `Unknown enemy '${definition.enemy}'`, {
      enemy: definition.enemy,
    });
  const additionalEnemies = (definition.enemyGroup ?? []).map((id) => {
    const member = book.enemies.find((entry) => entry.id === id);
    if (!member) throw engineError('errors.unknownEnemy', `Unknown enemy '${id}'`, { enemy: id });
    return { enemy: id, hp: member.hp, statuses: [] };
  });
  const names = [
    enemy.name,
    ...additionalEnemies.map(
      ({ enemy: id }) => book.enemies.find((entry) => entry.id === id)!.name,
    ),
  ];
  return {
    ...definition,
    hp: enemy.hp,
    round: 0,
    log: [{ key: 'log.blocks', params: { names, count: names.length } }],
    events: [],
    statuses: { player: [], enemy: [] },
    ...(additionalEnemies.length ? { additionalEnemies } : {}),
    ...(book.skills?.length ? { skillUses: {} } : {}),
  };
}

/** Unequips the equipped item, in place, if the player no longer owns any. */
function clearUnownedEquipment(state: GameState): void {
  if (state.equipment && !(state.inventory[state.equipment] > 0)) delete state.equipment;
}

/**
 * Applies a passage effect to `ctx.state` in place.
 *
 * Item counts are floored and never go below zero, stats are clamped to their range, and
 * unowned equipment is unequipped.
 *
 * @throws `EngineError` if an `npc.` target names an NPC that is not in the book.
 * @throws `EngineError` if an NPC standing value is not a safe whole number.
 * @throws `EngineError` if an XP award is invalid or the book has no leveling settings.
 */
function applyEffect(effect: Effect, book: BookDef, ctx: EvalContext & { state: GameState }): void {
  const { state } = ctx;
  switch (effect.kind) {
    case 'xp':
      awardXp(book, state, evaluate(effect.amount, ctx));
      return;
    case 'set': {
      const value = evaluate(effect.value, ctx);
      const [ns, key] = splitRef(effect.target);
      if (ns === 'npc') {
        if (!book.npcs?.some((npc) => npc.id === key))
          throw engineError('errors.unknownNpc', `Unknown NPC '${key}'`, { npc: key });
        if (typeof value !== 'number' || !Number.isSafeInteger(value))
          throw engineError(
            'errors.invalidStanding',
            `NPC '${key}' standing must be a safe whole number`,
            { npc: key },
          );
        state.standing ??= {};
        state.standing[key] = value;
        state.introducedNpcs ??= [];
        if (!state.introducedNpcs.includes(key)) state.introducedNpcs.push(key);
      } else if (ns === 'stat' || (!ns && key in state.stats))
        state.stats[key] = clampStat(book, key, toNum(value));
      else if (ns === 'item' || (!ns && book.items.some((i) => i.id === key))) {
        state.inventory[key] = Math.max(0, Math.floor(toNum(value)));
        clearUnownedEquipment(state);
      } else state.flags[key] = value;
      return;
    }
    case 'give': {
      const n = Math.max(0, Math.floor(toNum(evaluate(effect.amount, ctx))));
      state.inventory[effect.item] = (state.inventory[effect.item] ?? 0) + n;
      return;
    }
    case 'take': {
      const n = Math.max(0, Math.floor(toNum(evaluate(effect.amount, ctx))));
      state.inventory[effect.item] = Math.max(0, (state.inventory[effect.item] ?? 0) - n);
      clearUnownedEquipment(state);
      return;
    }
    case 'stat': {
      const n = toNum(evaluate(effect.amount, ctx));
      const cur = state.stats[effect.stat] ?? 0;
      const next = effect.op === '+' ? cur + n : effect.op === '-' ? cur - n : n;
      state.stats[effect.stat] = clampStat(book, effect.stat, next);
      return;
    }
  }
}

/**
 * Returns the level a total amount of XP reaches: the number of the book's level thresholds
 * it meets, or `1` when the book has no leveling settings.
 */
function levelForXp(book: BookDef, xp: number): number {
  return book.leveling?.thresholds.filter((threshold) => xp >= threshold).length ?? 1;
}

/** Returns a copy of the parts of the state that conditions read, for later choice refreshes. */
function snapshotSceneContext(state: GameState): SceneEvalContext {
  return {
    standing: { ...state.standing },
    flags: structuredClone(state.flags),
    inventory: { ...state.inventory },
    visited: { ...state.visited },
    player: { ...state.player },
    xp: state.xp,
    level: state.level,
  };
}

/** The context a passage body is rendered with. */
type RenderContext = EvalContext & {
  /** The state being rendered. Effects and gate snapshots change it in place. */
  state: GameState;
  /**
   * Whether refreshed gates take a new snapshot of the current state instead of using the one
   * saved when the passage was entered. Defaults to `false`.
   */
  resnapshotGates?: boolean;
  /**
   * How gates treat learning stats.
   *
   * - `capture`: records the effective stats in each gate's snapshot.
   * - `validate`: evaluates gates with the captured stats and no equipment.
   *
   * Left out, learning stats are neither recorded nor used.
   */
  learningGates?: 'capture' | 'validate';
};

/**
 * Evaluates a condition on an `if` node or choice and returns whether it passes.
 *
 * On first render it snapshots the state under `key`. On refresh it evaluates against that
 * snapshot, with current stats, and reuses the passage's dice so the result stays stable.
 *
 * @param expr - The condition.
 * @param ctx - The render context. Its state's `sceneContexts` may be updated in place.
 * @param key - The gate's cache key, unique within the passage.
 * @param refresh - Whether this is a choice refresh rather than the first render.
 */
function evaluateGate(expr: Expr, ctx: RenderContext, key: string, refresh: boolean): boolean {
  let state = ctx.state;
  if (refresh && !ctx.resnapshotGates) {
    const saved = state.sceneContexts[key];
    if (saved) {
      state = { ...state, ...structuredClone(saved), stats: state.stats };
      if (ctx.learningGates === 'validate' && saved.learningStats) {
        state.stats = saved.learningStats;
        delete state.equipment;
      }
    }
  } else {
    state.sceneContexts[key] = snapshotSceneContext(state);
  }
  if (ctx.learningGates === 'capture') {
    const snapshot = (ctx.state.sceneContexts[key] ??= snapshotSceneContext(state));
    snapshot.learningStats = Object.fromEntries(
      Object.keys(state.stats).map((id) => [id, effectiveStat(ctx.book, state, id)]),
    );
  }
  return truthy(
    evaluate(expr, {
      ...ctx,
      state,
      rng: ctx.rng,
      diceCacheKey: key,
      ...(refresh ? { diceSeed: ctx.state.sceneSeed } : {}),
    }),
  );
}

/**
 * Adds XP to the state in place, raising the level and granting stat points for each level
 * gained.
 *
 * @throws `EngineError` if the book has no leveling settings.
 * @throws `EngineError` if `amount` is not a non-negative safe whole number, or the new total isn't.
 */
function awardXp(book: BookDef, state: GameState, amount: unknown): void {
  if (!book.leveling)
    throw engineError('errors.xpNeedsLeveling', 'XP awards require leveling settings');
  if (
    typeof amount !== 'number' ||
    !Number.isSafeInteger(amount) ||
    amount < 0 ||
    !Number.isSafeInteger(state.xp + amount)
  ) {
    throw engineError('errors.invalidXp', 'XP awards must be non-negative safe whole numbers');
  }
  state.xp += amount;
  const level = levelForXp(book, state.xp);
  state.statPoints += (level - state.level) * book.leveling.pointsPerLevel;
  state.level = level;
}

/**
 * Spends unspent stat points on visible stats.
 *
 * Allocations are one immutable move, so undo restores the entire level-up.
 *
 * @param book - The book being played.
 * @param state - The current state. It is not changed.
 * @param allocations - The points to add to each stat, by stat id.
 * @returns The new state, with refreshed choices.
 * @throws `EngineError` if the book has no leveling settings, even when no points are allocated.
 * @throws `EngineError` if a stat is unknown or hidden, an amount is not a non-negative safe whole
 *   number, or a stat would go above its maximum.
 * @throws `EngineError` if the allocations add up to more than the unspent points.
 */
export function spendStatPoints(
  book: BookDef,
  state: GameState,
  allocations: Record<string, number>,
): GameState {
  const next = structuredClone(state);
  if (!book.leveling)
    throw engineError('errors.statPointsNeedLeveling', 'Stat points require leveling settings');
  let spent = 0;
  for (const [id, amount] of Object.entries(allocations)) {
    const stat = book.stats.find((s) => s.id === id && !s.hidden);
    if (
      !stat ||
      !Number.isSafeInteger(amount) ||
      amount < 0 ||
      !Number.isFinite(next.stats[id] + amount) ||
      (stat.max !== undefined && next.stats[id] + amount > stat.max)
    ) {
      throw engineError('errors.invalidAllocation', `Invalid point allocation for '${id}'`, {
        stat: id,
      });
    }
    spent += amount;
    next.stats[id] += amount;
  }
  if (!Number.isSafeInteger(spent) || spent > state.statPoints)
    throw engineError('errors.notEnoughPoints', 'Not enough stat points');
  next.statPoints -= spent;
  next.turn++;
  refreshChoices(book, next);
  return next;
}

/**
 * Equips an item, or unequips the current one, as an immutable move.
 *
 * @param book - The book being played.
 * @param state - The current state. It is not changed.
 * @param itemId - The id of an equippable item the player owns. Left out, the current item is
 *   unequipped.
 * @returns The new state, with refreshed choices.
 * @throws `EngineError` if combat is active.
 * @throws `EngineError` if the item is not equippable or the player doesn't own one.
 */
export function setEquipment(book: BookDef, state: GameState, itemId?: string): GameState {
  if (state.combat)
    throw engineError('errors.gearInCombat', 'You cannot change gear during combat');
  if (
    itemId !== undefined &&
    (!book.items.some((item) => item.id === itemId && item.equip) || !(state.inventory[itemId] > 0))
  ) {
    throw engineError('errors.gearUnavailable', 'That gear is not available');
  }
  const next = structuredClone(state);
  if (itemId === undefined) delete next.equipment;
  else next.equipment = itemId;
  next.turn++;
  refreshChoices(book, next);
  return next;
}

/**
 * Uses one healing item outside combat.
 *
 * Healing outside combat is an immutable move that never consumes RNG or replays effects.
 *
 * @returns The new state, with health restored and choices refreshed.
 * @throws `EngineError` if combat is active.
 * @throws `EngineError` if the item doesn't heal or the player doesn't own one.
 * @throws `EngineError` if the player's health is already at its maximum.
 */
export function consumeItem(book: BookDef, state: GameState, itemId: string): GameState {
  if (state.combat)
    throw engineError('errors.healInCombat', 'Use items from the combat panel during a fight');
  const item = book.items.find((entry) => entry.id === itemId);
  if (!item?.heal || !(state.inventory[itemId] > 0))
    throw engineError('errors.healUnavailable', 'That healing item is not available');
  const max = book.stats.find((stat) => stat.id === 'hp')?.max;
  if (max !== undefined && state.stats.hp >= max)
    throw engineError('errors.fullHealth', 'You are already at full health');
  const next = structuredClone(state);
  next.inventory[itemId]--;
  clearUnownedEquipment(next);
  next.stats.hp = clampStat(book, 'hp', next.stats.hp + item.heal);
  next.turn++;
  refreshChoices(book, next, true);
  return next;
}

/**
 * Buys one item from, or sells one item to, the merchant in the current passage.
 *
 * One-item trades are immutable moves and never consume RNG or replay passage effects. Limited
 * stock goes down when the player buys and up when they sell.
 *
 * @param book - The book being played.
 * @param state - The current state. It is not changed.
 * @param kind - Whether the player buys or sells.
 * @param itemId - The item to trade. The merchant must offer it.
 * @returns The new state, with refreshed choices.
 * @throws `EngineError` if combat is active, there is no merchant here, or it doesn't offer the item.
 * @throws `EngineError` if selling an item the merchant doesn't buy back.
 * @throws `EngineError` if buying an item that is sold out or that the player can't afford.
 * @throws `EngineError` if selling an item the player doesn't own.
 * @throws `EngineError` if any count would stop being a non-negative safe whole number.
 */
export function trade(
  book: BookDef,
  state: GameState,
  kind: 'buy' | 'sell',
  itemId: string,
): GameState {
  const merchant = book.merchants?.find((entry) => entry.id === state.scene.shop);
  const offer = merchant?.inventory.find((entry) => entry.item === itemId);
  if (state.combat || !merchant || !offer || (kind !== 'buy' && kind !== 'sell'))
    throw engineError('errors.tradeUnavailable', 'That trade is not available');
  const stock = state.shopStock?.[merchant.id]?.[itemId] ?? offer.stock;
  const owned = state.inventory[itemId] ?? 0;
  const balance = state.inventory[merchant.currency] ?? 0;
  const price = kind === 'buy' ? offer.price : offer.buyBack;
  if (price === undefined)
    throw engineError('errors.noBuyBack', 'This merchant does not buy that item');
  if (kind === 'buy' && stock === 0) throw engineError('errors.soldOut', 'That item is sold out');
  if (kind === 'buy' && balance < price)
    throw engineError('errors.notEnoughCurrency', 'Not enough currency');
  if (kind === 'sell' && owned < 1)
    throw engineError('errors.notOwned', 'You do not own that item');
  const nextOwned = owned + (kind === 'buy' ? 1 : -1);
  const nextBalance = balance + (kind === 'buy' ? -price : price);
  const nextStock = stock === undefined ? undefined : stock + (kind === 'buy' ? -1 : 1);
  if (
    ![
      owned,
      balance,
      nextOwned,
      nextBalance,
      ...(nextStock === undefined ? [] : [nextStock]),
    ].every((n) => Number.isSafeInteger(n) && n >= 0)
  )
    throw engineError(
      'errors.invalidTradeCounts',
      'Trade counts must remain non-negative safe whole numbers',
    );
  const next = structuredClone(state);
  next.inventory[itemId] = nextOwned;
  next.inventory[merchant.currency] = nextBalance;
  if (nextStock !== undefined) {
    next.shopStock ??= {};
    next.shopStock[merchant.id] ??= {};
    next.shopStock[merchant.id][itemId] = nextStock;
  }
  if (kind === 'sell' && next.equipment === itemId) delete next.equipment;
  next.turn++;
  refreshChoices(book, next, true);
  return next;
}

/**
 * Updates the current scene's choices, checks, shop, learning prompt and ending flag in place,
 * and starts a fight if the passage now has one.
 *
 * @param book - The book being played.
 * @param next - The state to update.
 * @param resnapshotGates - Whether conditions use the current state instead of the snapshot
 *   taken when the passage was entered. Defaults to `false`.
 */
function refreshChoices(book: BookDef, next: GameState, resnapshotGates = false): void {
  // Refresh requirements and conditional choices without replaying effects, combat or text dice.
  const { body } = book.passages[next.scene.passageId];
  const out: RenderOut = { markdown: '', choices: [], checks: [] };
  render(
    body,
    book,
    {
      book,
      state: next,
      rng: createRng(next.sceneSeed),
      resnapshotGates,
      learningGates: hasLearning(body) ? 'capture' : undefined,
    },
    out,
    true,
  );
  next.scene.choices = out.choices;
  next.scene.checks = out.checks;
  if (out.shop) next.scene.shop = out.shop;
  else delete next.scene.shop;
  if (out.learning) {
    const attempts =
      next.scene.learning?.kind === out.learning.kind ? next.scene.learning.attempts : 0;
    next.scene.learning = learningPrompt(out.learning, attempts);
  } else delete next.scene.learning;
  if (!next.combat && out.combat) {
    next.combat = initializeCombat(book, out.combat);
  }
  next.scene.ending =
    !next.combat &&
    !out.combat &&
    !out.shop &&
    !out.learning &&
    !out.choices.length &&
    !out.checks.length;
}

/** The values an author can overwrite while playtesting, passed to {@link editPlaytestState}. */
export interface PlaytestEdits {
  /** The value of every stat, by stat id. Values are clamped to each stat's range. */
  stats: Record<string, number>;
  /** The full inventory, as item counts by item id. Replaces the current inventory. */
  inventory: Record<string, number>;
  /** Flag values by name. They are applied over the book's default flags. */
  flags: Record<string, Value>;
  /** The total XP. */
  xp: number;
  /** The character level. Must match `xp` under the book's level thresholds. */
  level: number;
  /** The unspent stat points. */
  statPoints: number;
}

/**
 * Overwrites the player's stats, inventory, flags and leveling values for playtesting.
 *
 * Reversible author edits without replaying passage effects or consuming dice.
 *
 * @returns The new state, with refreshed choices.
 * @throws `EngineError` if `stats`, `inventory` or `flags` is not a plain object.
 * @throws `EngineError` if a stat is missing, unknown or not a finite number.
 * @throws `EngineError` if an item is unknown or its count is not a non-negative safe whole number.
 * @throws `EngineError` if a flag name is invalid or reserved, or its value is not a finite number,
 *   string or boolean.
 * @throws `EngineError` if the edited state fails {@link checkSave}, with its reason as the
 *   `reason` param.
 */
export function editPlaytestState(
  book: BookDef,
  state: GameState,
  edits: PlaytestEdits,
): GameState {
  const record = (value: unknown): value is Record<string, unknown> =>
    !!value && typeof value === 'object' && !Array.isArray(value);
  if (!record(edits.stats) || !record(edits.inventory) || !record(edits.flags)) {
    throw engineError(
      'errors.playtestNotObjects',
      'Stats, inventory and flags must be JSON objects',
    );
  }
  const stats = Object.fromEntries(
    book.stats.map((stat) => {
      const value = edits.stats[stat.id];
      if (typeof value !== 'number' || !Number.isFinite(value))
        throw engineError('errors.invalidStat', `Invalid stat '${stat.id}'`, { stat: stat.id });
      return [stat.id, clampStat(book, stat.id, value)];
    }),
  );
  for (const id of Object.keys(edits.stats)) {
    if (!book.stats.some((s) => s.id === id))
      throw engineError('errors.unknownStat', `Unknown stat '${id}'`, { stat: id });
  }
  for (const [id, value] of Object.entries(edits.inventory)) {
    if (!book.items.some((i) => i.id === id) || !Number.isSafeInteger(value) || value < 0) {
      throw engineError('errors.invalidInventory', `Invalid inventory count for '${id}'`, {
        item: id,
      });
    }
  }
  for (const [id, value] of Object.entries(edits.flags)) {
    if (
      !ID_RE.test(id) ||
      ['xp', 'level', '__proto__', 'constructor', 'prototype'].includes(id) ||
      book.stats.some((s) => s.id === id) ||
      book.items.some((i) => i.id === id) ||
      !['number', 'string', 'boolean'].includes(typeof value) ||
      (typeof value === 'number' && !Number.isFinite(value))
    ) {
      throw engineError('errors.invalidFlag', `Invalid flag '${id}'`, { flag: id });
    }
  }
  const next = structuredClone(state);
  Object.assign(next, {
    stats,
    inventory: { ...edits.inventory },
    flags: { ...book.flags, ...edits.flags },
    xp: edits.xp,
    level: edits.level,
    statPoints: edits.statPoints,
  });
  clearUnownedEquipment(next);
  const result = checkSave(book, next);
  if (!result.ok)
    throw engineError(
      'errors.invalidPlaytestState',
      `The edited state is not a valid save (${result.reason.key})`,
      { reason: result.reason },
    );
  next.turn++;
  refreshChoices(book, next, true);
  return next;
}

/**
 * Moves straight to any passage, for playtesting.
 *
 * Uses normal entry rules, including effects, fresh combat and triggers.
 *
 * @throws `EngineError` if the passage doesn't exist.
 */
export function jumpToPassage(book: BookDef, state: GameState, id: string): GameState {
  return enterPassage(book, state, id);
}

/** Returns text with `&`, `<`, `>`, `"` and `'` replaced by numeric HTML character references. */
export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** What rendering a passage body collects. */
interface RenderOut {
  /** The id of the merchant the passage opens. Left out, there is no shop. */
  shop?: string;
  /** The passage's learning interaction. Left out, there is none. */
  learning?: LearningInteraction;
  /** The passage text, as Markdown. Empty on refresh, which skips text. */
  markdown: string;
  /** The choices shown, including locked ones, in document order. */
  choices: SceneChoice[];
  /** The checks the player can roll, in document order. */
  checks: SceneCheck[];
  /** The fight the passage starts. Left out, there is none. */
  combat?: Combat;
}

/** Returns whether any of the nodes, including those inside `if` branches, is a learning node. */
function hasLearning(nodes: StoryNode[]): boolean {
  return nodes.some(
    (node) =>
      node.kind === 'learning' ||
      (node.kind === 'if' && (hasLearning(node.then) || hasLearning(node.else))),
  );
}

/**
 * Renders story nodes in document order into `out`, applying effects to `ctx.state` in place.
 *
 * @param nodes - The nodes to render.
 * @param book - The book being played.
 * @param ctx - The render context.
 * @param out - Where text, choices, checks, combat, shop and learning are collected.
 * @param refresh - Whether to only refresh gated content, skipping text, interpolations and
 *   effects. Defaults to `false`.
 * @param path - The key prefix for gate caches, built from node indexes. Defaults to `root`.
 */
function render(
  nodes: StoryNode[],
  book: BookDef,
  ctx: RenderContext,
  out: RenderOut,
  refresh = false,
  path = 'root',
): void {
  nodes.forEach((n, index) => {
    const key = `${path}.${index}`;
    if (refresh && ['text', 'interp', 'effect'].includes(n.kind)) return;
    switch (n.kind) {
      case 'text':
        out.markdown += n.text;
        break;
      case 'interp':
        out.markdown += escapeHtml(String(evaluate(n.expr, ctx)));
        break;
      case 'if':
        render(
          evaluateGate(n.cond, ctx, `${key}:if`, refresh) ? n.then : n.else,
          book,
          ctx,
          out,
          refresh,
          key,
        );
        break;
      case 'effect':
        applyEffect(n.effect, book, ctx);
        break;
      case 'choice': {
        const c = n.choice;
        const ok = c.cond ? evaluateGate(c.cond, ctx, `${key}:choice`, refresh) : true;
        if (!ok && c.mode === 'hide') break;
        out.choices.push({
          id: out.choices.length,
          text: c.text,
          target: c.target,
          locked: !ok,
          ...(!ok && c.condSource ? { requirement: c.condSource } : {}),
        });
        break;
      }
      case 'check':
        out.checks.push({
          id: out.checks.length,
          ...(n.check.label !== undefined ? { label: n.check.label } : {}),
          source: n.check.source,
          expr: n.check.expr,
          success: n.check.success,
          failure: n.check.failure,
        });
        break;
      case 'combat':
        out.combat = n.combat;
        break;
      case 'shop':
        out.shop = n.merchant;
        break;
      case 'learning':
        out.learning = n.interaction;
        break;
    }
  });
}

/**
 * Moves to a passage: applies its effects in document order, renders its text and
 * collects the available choices and checks. Global triggers (such as "hp <= 0 goes
 * to death") are evaluated afterwards.
 *
 * If the passage starts a fight while the player has no health left, the fight's defeat
 * passage is entered instead.
 *
 * @param book - The book being played.
 * @param prev - The current state. It is not changed.
 * @param id - The passage to enter.
 * @param lastRoll - The check roll that led here, shown in the new scene. Left out, the scene
 *   shows no roll.
 * @param depth - How many trigger or defeat redirects led here. Triggers stop at the limit.
 *   Defaults to `0`.
 * @returns The state after entering the passage and following any triggers.
 * @throws `EngineError` if the passage doesn't exist.
 * @throws `EngineError` if combat defeat passages redirect into each other too many times.
 */
export function enterPassage(
  book: BookDef,
  prev: GameState,
  id: string,
  lastRoll?: RollResult,
  depth = 0,
): GameState {
  const passage = hasPassage(book, id) ? book.passages[id] : undefined;
  if (!passage)
    throw engineError('errors.unknownPassage', `Unknown passage '${id}'`, { passage: id });
  const state = structuredClone(prev);
  delete state.combat;
  state.sceneSeed = state.rng;
  state.sceneDice = {};
  state.sceneContexts = {};
  state.visited[id] = (state.visited[id] ?? 0) + 1;
  state.turn++;
  const rng = createRng(state.rng);
  const ctx: RenderContext = {
    book,
    state,
    rng,
    rolls: [],
    learningGates: hasLearning(passage.body) ? 'capture' : undefined,
  };
  const out: RenderOut = { markdown: '', choices: [], checks: [] };
  render(passage.body, book, ctx, out);
  state.rng = rng.seed;
  const scene: Scene = {
    passageId: id,
    markdown: out.markdown.trim(),
    choices: out.choices,
    checks: out.checks,
    ending:
      !out.combat &&
      !out.shop &&
      !out.learning &&
      out.choices.length === 0 &&
      out.checks.length === 0,
    ...(out.shop ? { shop: out.shop } : {}),
    ...(out.learning ? { learning: learningPrompt(out.learning, 0) } : {}),
  };
  if (lastRoll) scene.lastRoll = lastRoll;
  state.scene = scene;
  if (out.combat) {
    state.combat = initializeCombat(book, out.combat);
    if (state.stats.hp <= 0) {
      if (depth >= MAX_TRIGGER_DEPTH)
        throw engineError('errors.defeatLoop', 'Combat defeat passages form a loop');
      return enterPassage(book, state, out.combat.defeat, lastRoll, depth + 1);
    }
  }

  if (depth < MAX_TRIGGER_DEPTH) {
    for (const trigger of book.triggers) {
      if (trigger.goto !== id && truthy(evaluate(trigger.cond, { book, state }))) {
        return enterPassage(book, state, trigger.goto, lastRoll, depth + 1);
      }
    }
  }
  return state;
}

/**
 * Returns the part of a learning interaction the player sees, without its solution, hints or
 * target.
 *
 * @param interaction - The interaction from the book.
 * @param attempts - The number of wrong answers given so far.
 */
function learningPrompt(interaction: LearningInteraction, attempts: number): SceneLearning {
  if (interaction.kind === 'spell')
    return { kind: 'spell', tiles: [...interaction.tiles], length: interaction.length, attempts };
  const { left, operator, right, objects, max } = interaction;
  return { kind: 'math', left, operator, right, objects, max, attempts };
}

/**
 * Returns the learning interaction the current passage shows, or `undefined` if it shows none.
 * The state is not changed.
 */
function passageLearning(book: BookDef, state: GameState): LearningInteraction | undefined {
  const out: RenderOut = { markdown: '', choices: [], checks: [] };
  // Validate against the last rendered gates without replaying effects or mutating cached dice.
  const replay = { ...state, sceneDice: { ...state.sceneDice } };
  render(
    book.passages[state.scene.passageId].body,
    book,
    { book, state: replay, learningGates: 'validate' },
    out,
    true,
  );
  return out.learning;
}

/**
 * Returns the current scene's learning prompt together with its full interaction from the
 * book.
 *
 * @throws `EngineError` if no learning interaction is active, or the passage no longer shows one of
 *   the same kind.
 */
export function activeLearning(book: BookDef, state: GameState) {
  const prompt = state.scene.learning;
  const interaction = prompt && passageLearning(book, state);
  if (!prompt || !interaction || prompt.kind !== interaction.kind)
    throw engineError('errors.noLearning', 'No learning interaction is active');
  return { prompt, interaction };
}

/**
 * Returns the hint for the latest wrong answer, or the demonstration and solution once the
 * attempts run out.
 *
 * Feedback is derived from the book at display time, not stored in saves or undo frames.
 *
 * @returns The feedback, or `undefined` if there is no learning prompt or no wrong answer yet.
 * @throws `EngineError` if the prompt no longer matches the passage's learning interaction.
 */
export function getLearningFeedback(book: BookDef, state: GameState): LearningFeedback | undefined {
  if (!state.scene.learning || state.scene.learning.attempts === 0) return undefined;
  const { prompt, interaction } = activeLearning(book, state);
  if (prompt.attempts === LEARNING_ATTEMPT_LIMIT)
    return { kind: 'reveal', text: interaction.demonstration, solution: interaction.solution };
  return {
    kind: 'hint',
    text: interaction.hints[Math.min(prompt.attempts, interaction.hints.length) - 1],
  };
}

/**
 * Checks an answer to the current learning prompt.
 *
 * Text answers are trimmed and lowercased, and digit-only text counts as a number for math
 * prompts.
 *
 * @returns The state after entering the interaction's target passage if the answer is right,
 *   otherwise the state with one more attempt recorded.
 * @throws `EngineError` if no learning interaction is active.
 * @throws `EngineError` if the attempts have run out and the player must continue instead.
 */
export function submitLearningAnswer(
  book: BookDef,
  state: GameState,
  answer: string | number,
): GameState {
  const { prompt, interaction } = activeLearning(book, state);
  if (prompt.attempts === LEARNING_ATTEMPT_LIMIT)
    throw engineError('errors.learningContinue', 'Continue after the learning demonstration');
  const normalized = typeof answer === 'string' ? answer.trim().toLowerCase() : answer;
  const value =
    interaction.kind === 'math' && typeof normalized === 'string' && /^\d+$/.test(normalized)
      ? Number(normalized)
      : normalized;
  if (value === interaction.solution) return enterPassage(book, state, interaction.target);
  return {
    ...state,
    turn: state.turn + 1,
    scene: { ...state.scene, learning: learningPrompt(interaction, prompt.attempts + 1) },
  };
}

/**
 * Moves on to the learning interaction's target passage after its demonstration.
 *
 * @throws `EngineError` if no learning interaction is active.
 * @throws `EngineError` if the attempts haven't run out yet.
 */
export function continueLearning(book: BookDef, state: GameState): GameState {
  const { prompt, interaction } = activeLearning(book, state);
  if (prompt.attempts !== LEARNING_ATTEMPT_LIMIT)
    throw engineError(
      'errors.learningUnavailable',
      'The learning demonstration is not available yet',
    );
  return enterPassage(book, state, interaction.target);
}

/**
 * Takes a choice in the current scene, records it in the journal and enters its target.
 *
 * @param book - The book being played.
 * @param state - The current state. It is not changed.
 * @param choiceId - The choice's index in the scene's choices.
 * @throws `EngineError` if combat is active.
 * @throws `EngineError` if there is no such choice.
 * @throws `EngineError` if the choice is locked.
 */
export function choose(book: BookDef, state: GameState, choiceId: number): GameState {
  if (state.combat)
    throw engineError('errors.choiceInCombat', 'Finish combat before choosing a passage');
  const choice = state.scene.choices[choiceId];
  if (!choice) throw engineError('errors.choiceUnavailable', 'That choice is not available');
  if (choice.locked)
    throw choice.requirement === undefined
      ? engineError(
          'errors.choiceLockedUnknown',
          'That choice is locked (requires something you lack)',
        )
      : engineError(
          'errors.choiceLocked',
          `That choice is locked (requires ${choice.requirement})`,
          {
            requirement: choice.requirement,
          },
        );
  return enterPassage(book, withJournal(state, 'choice', choice.text), choice.target);
}

/**
 * Rolls a check in the current scene, records the outcome in the journal and enters its
 * success or failure passage.
 *
 * @param book - The book being played.
 * @param state - The current state. It is not changed.
 * @param checkId - The check's index in the scene's checks.
 * @param override - Forces dice results, for testing. Left out, dice roll normally.
 * @returns The state after entering the outcome passage, with the roll shown in its scene.
 * @throws `EngineError` if combat is active.
 * @throws `EngineError` if there is no such check.
 */
export function rollCheck(
  book: BookDef,
  state: GameState,
  checkId: number,
  override?: DiceOverride,
): GameState {
  if (state.combat)
    throw engineError('errors.checkInCombat', 'Finish combat before rolling a check');
  const check = state.scene.checks[checkId];
  if (!check) throw engineError('errors.checkUnavailable', 'That check is not available');
  const next = structuredClone(state);
  const rng = createRng(next.rng, override);
  const rolls: DiceRoll[] = [];
  const ctx = { book, state: next, rng, rolls };
  const e = check.expr;
  const label = check.label !== undefined ? { label: check.label } : {};
  let result: RollResult;
  if (e.kind === 'binary' && COMPARISONS.includes(e.op)) {
    const left = toNum(evaluate(e.left, ctx));
    const right = toNum(evaluate(e.right, ctx));
    const success = truthy(
      evaluate(
        {
          kind: 'binary',
          op: e.op,
          left: { kind: 'num', value: left },
          right: { kind: 'num', value: right },
        },
        ctx,
      ),
    );
    result = { ...label, source: check.source, rolls, left, op: e.op, right, success };
  } else {
    result = { ...label, source: check.source, rolls, success: truthy(evaluate(e, ctx)) };
  }
  next.rng = rng.seed;
  const logged = withJournal(next, 'check', {
    key: result.success ? 'journal.checkSucceeded' : 'journal.checkFailed',
    params: { label: check.label ?? { key: 'check.roll', params: { source: check.source } } },
  });
  return enterPassage(book, logged, result.success ? check.success : check.failure, result);
}

/**
 * Plays one round of combat: status effects tick, the player acts, then each active enemy
 * acts.
 *
 * Attack rolls: a natural 20 always hits and rolls the damage dice twice (modifiers once);
 * a natural 1 always misses. Flee rolls ignore both.
 *
 * @param book - The book being played.
 * @param state - The current state. It is not changed.
 * @param action - What the player does this round.
 * @param override - Forces dice results and status chances, for testing. Left out, dice roll
 *   normally.
 * @returns The state after the round. When the fight ends in victory, defeat or escape, the
 *   matching passage has been entered and its scene carries the combat log and report.
 * @throws `EngineError` if no combat is active, or the fight names an enemy that is not in the book.
 * @throws `EngineError` if the action needs a target and the target is not an active enemy.
 * @throws `EngineError` if the player tries to flee a fight that doesn't allow it.
 * @throws `EngineError` if the combat item or skill is not available.
 * @throws `EngineError` if the action kind is unknown.
 */
export function combatAction(
  book: BookDef,
  state: GameState,
  action: CombatAction,
  override?: DiceOverride,
): GameState {
  if (!state.combat) throw engineError('errors.noCombat', 'No combat is active');
  const enemyList = [state.combat.enemy, ...(state.combat.enemyGroup ?? [])].map((id) => {
    const enemy = book.enemies.find((entry) => entry.id === id);
    if (!enemy) throw engineError('errors.unknownEnemy', `Unknown enemy '${id}'`, { enemy: id });
    return enemy;
  });
  const item = action.kind === 'item' ? book.items.find((i) => i.id === action.item) : undefined;
  const isLiving = (index: number) =>
    index === 0
      ? state.combat!.hp > 0 && !state.combat!.enemyRetreated
      : (state.combat!.additionalEnemies?.[index - 1]?.hp ?? 0) > 0 &&
        !state.combat!.additionalEnemies?.[index - 1]?.retreated;
  const firstActive = enemyList.findIndex((_, index) => isLiving(index));
  let targetIndex =
    action.kind === 'attack' || action.kind === 'skill' || action.kind === 'item'
      ? (action.target ?? Math.max(0, firstActive))
      : 0;
  const requiresTarget =
    action.kind === 'attack' ||
    action.kind === 'skill' ||
    (action.kind === 'item' && !!item?.inflicts) ||
    (action.kind === 'item' && action.target !== undefined);
  if (
    requiresTarget &&
    (!Number.isSafeInteger(targetIndex) ||
      targetIndex < 0 ||
      targetIndex >= enemyList.length ||
      !isLiving(targetIndex))
  )
    throw engineError('errors.invalidTarget', 'That enemy is not a valid target');
  let enemy = enemyList[targetIndex];
  if (action.kind === 'flee' && !state.combat.flee)
    throw engineError('errors.cannotFlee', 'You cannot flee this fight');
  if (action.kind === 'item') {
    const reason = item
      ? combatItemUnavailableReason(item, state)
      : ({ key: 'item.unknown' } as const);
    if (reason)
      throw engineError(
        'errors.itemUnavailable',
        `That combat item is not available (${reason.key})`,
        { reason },
      );
  }
  const skill =
    action.kind === 'skill'
      ? learnedSkills(book, state).find(({ id }) => id === action.skill)
      : undefined;
  if (action.kind === 'skill') {
    const reason = skill
      ? combatSkillAvailability(skill, state).reason
      : ({ key: 'skill.notLearned' } as const);
    if (reason)
      throw engineError(
        'errors.skillUnavailable',
        `That combat skill is not available (${reason.key})`,
        { reason },
      );
  }
  // Log entries are never changed once written, so they are shared rather than cloned each round.
  const previousLog = state.combat!.log;
  const next = structuredClone({
    ...state,
    combat: { ...state.combat!, log: [] as CombatState['log'] },
  });
  const combat = next.combat!;
  combat.log = [...previousLog];
  const rng = createRng(next.rng, override);
  const roll = (sides: number) => rng.int(1, sides);
  combat.round++;
  next.turn++;
  delete next.scene.lastRoll;
  const extraAt = (index: number) => combat.additionalEnemies?.[index - 1];
  const hpAt = (index: number) => (index === 0 ? combat.hp : extraAt(index)!.hp);
  const setHp = (index: number, hp: number) => {
    if (index === 0) combat.hp = hp;
    else extraAt(index)!.hp = hp;
  };
  const statusesAt = (index: number) =>
    index === 0 ? (combat.statuses ??= { player: [], enemy: [] }).enemy : extraAt(index)!.statuses;
  const setStatuses = (index: number, statuses: CombatStatus[]) => {
    if (index === 0) (combat.statuses ??= { player: [], enemy: [] }).enemy = statuses;
    else extraAt(index)!.statuses = statuses;
  };
  const abilityStateAt = (index: number) =>
    index === 0 ? combat.enemyAbilityState : extraAt(index)?.abilityState;
  const isActive = (index: number) =>
    hpAt(index) > 0 && !(index === 0 ? combat.enemyRetreated : extraAt(index)?.retreated);
  const activeIndices = () => enemyList.map((_, index) => index).filter(isActive);
  const labelAt = (index: number): EnemyName => {
    const member = enemyList[index];
    const repeated = enemyList.filter(({ id }) => id === member.id).length > 1;
    if (!repeated) return member.name;
    const number = enemyList.slice(0, index + 1).filter(({ id }) => id === member.id).length;
    return { key: 'enemy.numbered', params: { name: member.name, number } };
  };
  const log = (key: CombatLogKey, params?: EngineMessage['params'], target?: number) =>
    combat.log.push({
      round: combat.round,
      ...(target !== undefined && enemyList.length > 1
        ? { target, targetName: labelAt(target) }
        : {}),
      key,
      ...(params ? { params } : {}),
    });
  const grantXp = (index: number) => {
    const xp = enemyList[index].xp;
    if (xp) {
      awardXp(book, next, xp);
      log('log.gainedXp', { xp });
    }
  };
  const attackRoll = (
    attacker: CombatSide,
    roll: number,
    key: CombatLogKey,
    params: EngineMessage['params'],
    damage?: number,
    target?: number,
  ) => {
    log(key, params, target);
    combat.events?.push({
      kind: 'attack',
      attacker,
      roll,
      ...(damage === undefined ? {} : { damage }),
      ...(target !== undefined && enemyList.length > 1 ? { target } : {}),
    });
  };
  const finish = (target: string, outcome: EngineMessage) => {
    next.rng = rng.seed;
    const result = enterPassage(book, withJournal(next, 'combat', outcome), target);
    result.scene.combatLog = [...combat.log];
    if (combat.events) {
      result.scene.combatReport = { rounds: combat.round, events: combat.events };
    }
    return result;
  };
  const completeVictory = () => {
    if (enemyList.length === 1) {
      const params = { name: enemyList[0].name };
      return finish(
        combat.victory,
        combat.enemyRetreated
          ? { key: 'journal.enemyFled', params }
          : { key: 'journal.defeatedEnemy', params },
      );
    }
    const retreated =
      combat.enemyRetreated || combat.additionalEnemies?.some(({ retreated }) => retreated);
    log(retreated ? 'log.allDefeatedOrRetreated' : 'log.allDefeated');
    return finish(combat.victory, {
      key: retreated ? 'journal.allDefeatedOrRetreated' : 'journal.allDefeated',
    });
  };
  const defeatedEnemy = (index: number) => {
    log('log.enemyDefeated', { name: labelAt(index) }, index);
    grantXp(index);
  };
  const activeNames = () => enemyList.filter((_, index) => isActive(index)).map(({ name }) => name);
  const defeat = () => {
    log('log.playerDefeated');
    return finish(combat.defeat, { key: 'journal.defeatedBy', params: { names: activeNames() } });
  };
  const tick = (side: CombatSide, index = 0) => {
    const statuses = side === 'player' ? (combat.statuses?.player ?? []) : statusesAt(index);
    for (const status of statuses) {
      if (status.kind !== 'poison' && status.kind !== 'bleed') continue;
      const player = side === 'player';
      const hp = player ? next.stats.hp : hpAt(index);
      const damage = Math.min(hp, status.amount);
      if (player) next.stats.hp = clampStat(book, 'hp', hp - damage);
      else setHp(index, hp - damage);
      const poison = status.kind === 'poison';
      if (player) log(poison ? 'log.playerPoisonDamage' : 'log.playerBleedDamage', { damage });
      else
        log(
          poison ? 'log.enemyPoisonDamage' : 'log.enemyBleedDamage',
          { name: labelAt(index), damage },
          index,
        );
      combat.events?.push({
        kind: 'status-damage',
        side,
        damage,
        ...(!player && enemyList.length > 1 ? { target: index } : {}),
      });
      if ((player ? next.stats.hp : hpAt(index)) <= 0) break;
    }
    const regen = statuses.find(({ kind }) => kind === 'regen')?.amount ?? 0;
    if (side === 'player' && regen && next.stats.hp > 0) {
      const before = next.stats.hp;
      next.stats.hp = clampStat(book, 'hp', before + regen);
      if (next.stats.hp > before)
        log('log.regen', { status: 'regen', amount: next.stats.hp - before });
    }
    const remaining = statuses
      .filter(({ rounds }) => rounds > 1)
      .map((status) => ({ ...status, rounds: status.rounds - 1 }));
    if (side === 'player') {
      if (combat.statuses) combat.statuses.player = remaining;
    } else setStatuses(index, remaining);
    return {
      stunned: statuses.some(({ kind }) => kind === 'stun'),
      penalty: statuses.find(({ kind }) => kind === 'weakened')?.amount ?? 0,
      strengthBonus: statuses.find(({ kind }) => kind === 'strengthened')?.amount ?? 0,
      defenseBonus: statuses.find(({ kind }) => kind === 'fortified')?.amount ?? 0,
    };
  };
  const spendItem = (id: string) => {
    next.inventory[id]--;
    clearUnownedEquipment(next);
  };
  let spentItem = false;
  const stunned = combat.statuses?.player.some(({ kind }) => kind === 'stun');
  if (item?.cures && (!stunned || itemCuresStatus(item, 'stun'))) {
    const cured = (combat.statuses?.player ?? []).filter(({ kind }) => itemCuresStatus(item, kind));
    if (cured.length) {
      spendItem(item.id);
      spentItem = true;
      for (const { kind } of cured) clearStatus(combat, 'player', kind);
      log('log.itemCured', { item: item.name, statuses: cured.map(({ kind }) => kind) });
    }
  }
  const playerStatus = tick('player');
  if (next.stats.hp <= 0) return defeat();
  const enemyStatuses = enemyList.map((_, index) => {
    if (!isActive(index)) return { stunned: false, penalty: 0, strengthBonus: 0, defenseBonus: 0 };
    const status = tick('enemy', index);
    if (hpAt(index) === 0) defeatedEnemy(index);
    return status;
  });
  if (!activeIndices().length) return completeVictory();
  if (!isActive(targetIndex)) targetIndex = activeIndices()[0];
  enemy = enemyList[targetIndex];

  const playerAttack = (attackBonus = 0, damageBonus = 0, element: DamageElement = 'physical') => {
    const strength = effectiveStat(book, next, 'str') + playerStatus.strengthBonus;
    const natural = roll(20);
    const hit = natural + strength - playerStatus.penalty + attackBonus;
    const critical = natural === 20;
    if (critical || (natural !== 1 && hit >= enemy.defense)) {
      const dice = critical ? roll(6) + roll(6) : roll(6);
      const affinity = elementAffinity(enemy, element);
      const damage = applyAffinity(
        Math.max(1, dice + strength - playerStatus.penalty + damageBonus),
        affinity,
      );
      setHp(targetIndex, Math.max(0, hpAt(targetIndex) - damage));
      const typed = element !== 'physical' || !!affinity;
      const keys = critical
        ? ([
            'log.playerCritical',
            'log.playerCriticalElement',
            'log.playerCriticalAffinity',
          ] as const)
        : (['log.playerHit', 'log.playerHitElement', 'log.playerHitAffinity'] as const);
      log(
        keys[affinity ? 2 : typed ? 1 : 0],
        {
          hit,
          defense: enemy.defense,
          damage,
          ...(typed ? { element } : {}),
          ...(affinity ? { affinity } : {}),
        },
        targetIndex,
      );
      combat.events?.push({
        kind: 'attack',
        attacker: 'player',
        roll: natural,
        damage,
        ...(enemyList.length > 1 ? { target: targetIndex } : {}),
        ...(element === 'physical' ? {} : { element }),
        ...(affinity ? { affinity } : {}),
      });
      if (hpAt(targetIndex) === 0) defeatedEnemy(targetIndex);
      return true;
    }
    attackRoll(
      'player',
      natural,
      natural === 1 ? 'log.playerFumble' : 'log.playerMiss',
      { hit, defense: enemy.defense },
      undefined,
      targetIndex,
    );
    return false;
  };
  const playerAction = playerStatus.stunned ? undefined : action;
  const allDefeated = () => activeIndices().length === 0;
  if (!playerAction) log('log.playerStunned');
  switch (playerAction?.kind) {
    case 'attack':
      playerAttack(0, 0, attackElement(book, next));
      if (allDefeated()) return completeVictory();
      break;
    case 'skill': {
      if (!skill) throw engineError('errors.unknownSkill', 'Unknown combat skill');
      const usage = (combat.skillUses ??= {});
      const priorUses = Object.hasOwn(usage, skill.id) ? usage[skill.id].uses : 0;
      usage[skill.id] = { uses: priorUses + 1, lastRound: combat.round };
      let landed = true;
      for (const effect of skillEffects(skill)) {
        if (effect.kind === 'heal') {
          const before = next.stats.hp;
          next.stats.hp = clampStat(book, 'hp', before + effect.amount);
          log('log.skillHealed', { skill: skill.name, amount: next.stats.hp - before });
        } else if (effect.kind === 'strike') {
          log('log.skillUsed', { skill: skill.name });
          landed = playerAttack(
            effect.attackBonus,
            effect.damageBonus,
            attackElement(book, next, skill),
          );
          if (allDefeated()) return completeVictory();
        } else if (effect.kind === 'buff' || landed) {
          let active: CombatStatus | undefined;
          if (effect.kind === 'buff') active = applyStatus(combat, 'player', effect.status);
          else if (isActive(targetIndex)) {
            const statuses = statusesAt(targetIndex);
            const existing = statuses.find(({ kind }) => kind === effect.status.kind);
            if (existing) {
              existing.rounds = Math.max(existing.rounds, effect.status.rounds);
              if (existing.kind !== 'stun' && effect.status.kind !== 'stun')
                existing.amount = Math.max(existing.amount, effect.status.amount);
              active = existing;
            } else {
              statuses.push({ ...effect.status });
              active = effect.status;
            }
          }
          if (!active) continue;
          const applied = { skill: skill.name, status: active.kind, count: active.rounds };
          if (effect.kind === 'buff') log('log.skillBuffed', applied);
          else log('log.skillInflicted', { ...applied, name: labelAt(targetIndex) });
        }
      }
      break;
    }
    case 'defend':
      log('log.defended');
      break;
    case 'item': {
      if (!item) throw engineError('errors.unknownItem', 'Unknown combat item');
      if (!spentItem) spendItem(item.id);
      if (item.heal) {
        const before = next.stats.hp;
        next.stats.hp = clampStat(book, 'hp', before + item.heal);
        log('log.itemHealed', { item: item.name, amount: next.stats.hp - before });
        combat.events?.push({ kind: 'healing-item' });
      }
      if (item.inflicts) {
        if (isActive(targetIndex)) {
          const statuses = statusesAt(targetIndex);
          const existing = statuses.find(({ kind }) => kind === item.inflicts!.kind);
          const active = existing
            ? existing
            : (statuses.push({ ...item.inflicts }), statuses[statuses.length - 1]);
          if (existing) {
            existing.rounds = Math.max(existing.rounds, item.inflicts.rounds);
            if (existing.kind !== 'stun' && item.inflicts.kind !== 'stun')
              existing.amount = Math.max(existing.amount, item.inflicts.amount);
          }
          log('log.itemInflicted', {
            item: item.name,
            status: active.kind,
            name: labelAt(targetIndex),
            count: active.rounds,
          });
        }
      }
      if (item.buffs) {
        const active = applyStatus(combat, 'player', item.buffs);
        log('log.itemBuffed', { item: item.name, status: active.kind, count: active.rounds });
      }
      break;
    }
    case 'flee': {
      const escape = roll(20) + effectiveStat(book, next, 'dex');
      const fleeDc = Math.max(...activeIndices().map((index) => enemyList[index].fleeDc));
      log(escape >= fleeDc ? 'log.fleeEscaped' : 'log.fleeFailed', { roll: escape, dc: fleeDc });
      if (escape >= fleeDc)
        return finish(combat.flee!, {
          key: 'journal.fledFrom',
          params: { names: activeNames() },
        });
      break;
    }
    case undefined:
      break;
    default:
      throw engineError('errors.unknownAction', 'Unknown combat action');
  }
  for (const index of activeIndices()) {
    const actingEnemy = enemyList[index];
    const enemyStatus = enemyStatuses[index];
    if (enemyStatus.stunned) {
      log('log.enemyStunned', { name: labelAt(index) });
      continue;
    }
    const abilities = actingEnemy.abilities ?? [];
    const heavy = abilities.find((ability) => ability.kind === 'heavy');
    const enrage = abilities.find((ability) => ability.kind === 'enrage');
    const heal = abilities.find((ability) => ability.kind === 'heal');
    const flee = abilities.find((ability) => ability.kind === 'flee');
    const abilityState = abilityStateAt(index) ?? {};
    const below = (fraction: number) => hpAt(index) / actingEnemy.hp < fraction;
    if (enrage && !abilityState.enraged && below(enrage.below)) {
      (index === 0
        ? (combat.enemyAbilityState ??= {})
        : (extraAt(index)!.abilityState ??= {})
      ).enraged = true;
      log('log.enemyEnraged', { name: labelAt(index) });
    }
    const enraged = abilityState.enraged ? enrage : undefined;
    let damageBonus = enraged?.damageBonus ?? 0;
    if (heavy && abilityState.windingUp) {
      delete abilityState.windingUp;
      damageBonus += heavy.damageBonus;
      log('log.enemyHeavyAttack', { name: labelAt(index) });
    } else {
      if (flee && below(flee.below)) {
        if (index === 0) combat.enemyRetreated = true;
        else extraAt(index)!.retreated = true;
        log(
          enemyList.length > 1 && activeIndices().length
            ? 'log.enemyRetreatedOthersRemain'
            : 'log.enemyRetreated',
          { name: labelAt(index) },
          index,
        );
        grantXp(index);
        continue;
      }
      if (heal && !abilityState.healed && below(heal.below)) {
        (index === 0
          ? (combat.enemyAbilityState ??= {})
          : (extraAt(index)!.abilityState ??= {})
        ).healed = true;
        const restored = Math.min(heal.amount, actingEnemy.hp - hpAt(index));
        setHp(index, hpAt(index) + restored);
        log('log.enemyHealed', { name: labelAt(index), amount: restored });
        continue;
      }
      if (heavy && combat.round % heavy.every === 0) {
        (index === 0
          ? (combat.enemyAbilityState ??= {})
          : (extraAt(index)!.abilityState ??= {})
        ).windingUp = true;
        log('log.enemyWindsUp', { name: labelAt(index) });
        continue;
      }
    }
    const defense =
      10 +
      effectiveStat(book, next, 'dex') +
      playerStatus.defenseBonus +
      (playerAction?.kind === 'defend' ? 5 : 0);
    const natural = roll(20);
    const hit = natural + actingEnemy.attack + (enraged?.attackBonus ?? 0) - enemyStatus.penalty;
    const critical = natural === 20;
    if (critical || (natural !== 1 && hit >= defense)) {
      const rolledDamage = rollEnemyDamage(actingEnemy.damage, roll, critical) + damageBonus;
      const damage = enemyStatus.penalty
        ? Math.max(1, rolledDamage - enemyStatus.penalty)
        : rolledDamage;
      next.stats.hp = clampStat(book, 'hp', Math.max(0, next.stats.hp - damage));
      attackRoll(
        'enemy',
        natural,
        critical ? 'log.enemyCritical' : 'log.enemyHit',
        { name: labelAt(index), hit, defense, damage },
        damage,
      );
      if (next.stats.hp <= 0) return defeat();
      const inflict = abilities.find((ability) => ability.kind === 'inflict');
      if (inflict) {
        const chanceRoll = inflict.chance === 1 ? 0 : rng.next();
        if (
          inflict.chance === 1 ||
          override === 'max' ||
          (override !== 'min' && chanceRoll < inflict.chance)
        ) {
          const { status: kind, rounds, amount } = inflict;
          const active = applyStatus(
            combat,
            'player',
            kind === 'stun' ? { kind, rounds } : { kind, rounds, amount },
          );
          log('log.enemyInflicted', { name: labelAt(index), status: kind, count: active.rounds });
        }
      }
    } else
      attackRoll('enemy', natural, natural === 1 ? 'log.enemyFumble' : 'log.enemyMiss', {
        name: labelAt(index),
        hit,
        defense,
      });
  }
  if (!activeIndices().length) return completeVictory();
  next.rng = rng.seed;
  return next;
}

/**
 * The result of {@link checkSave}.
 *
 * - `ok: true`: `state` is the save, migrated to the current book. `warning` is set when the
 *   book changed since the save was made.
 * - `ok: false`: `reason` is a message for the player saying why the save can't be loaded.
 */
export type SaveCheck =
  | { ok: true; state: GameState; warning?: EngineMessage }
  | { ok: false; reason: EngineMessage };

/** Returns a failed {@link SaveCheck} with the given reason. */
function invalidSave(key: SaveMessageKey, params?: EngineMessage['params']): SaveCheck {
  return { ok: false, reason: params ? { key, params } : { key } };
}

/** Returns whether a value is a list of well-formed combat events. */
function validCombatEvents(events: unknown): events is CombatEvent[] {
  return (
    Array.isArray(events) &&
    events.every(
      (event: CombatEvent | null) =>
        event?.kind === 'healing-item' ||
        (event?.kind === 'status-damage' &&
          (event.side === 'player' || event.side === 'enemy') &&
          Number.isFinite(event.damage) &&
          event.damage >= 0 &&
          (event.target === undefined ||
            (Number.isSafeInteger(event.target) && event.target >= 0))) ||
        (event?.kind === 'attack' &&
          (event.attacker === 'player' || event.attacker === 'enemy') &&
          Number.isInteger(event.roll) &&
          event.roll >= 1 &&
          event.roll <= 20 &&
          (event.damage === undefined || (Number.isFinite(event.damage) && event.damage >= 0)) &&
          (event.target === undefined ||
            (Number.isSafeInteger(event.target) && event.target >= 0)) &&
          (event.element === undefined || isDamageElement(event.element)) &&
          (event.affinity === undefined ||
            ELEMENT_AFFINITIES.some((affinity) => affinity === event.affinity))),
    )
  );
}

/** Returns whether a value is a plain object of safe whole-number standings by valid NPC id. */
function validStanding(value: unknown): value is Record<string, number> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.entries(value).every(
      ([id, n]) =>
        ID_RE.test(id) &&
        !['__proto__', 'constructor', 'prototype'].includes(id) &&
        typeof n === 'number' &&
        Number.isSafeInteger(n),
    )
  );
}

/**
 * Returns whether a value holds well-formed cached gate dice and gate snapshots for a saved
 * passage visit. Missing caches count as empty.
 */
function validSceneCaches(
  value: unknown,
): value is { sceneDice: GameState['sceneDice']; sceneContexts: GameState['sceneContexts'] } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const caches = value as Record<string, unknown>;
  const sceneDice = caches.sceneDice ?? {};
  const sceneContexts = caches.sceneContexts ?? {};
  if (
    !sceneDice ||
    typeof sceneDice !== 'object' ||
    Array.isArray(sceneDice) ||
    !sceneContexts ||
    typeof sceneContexts !== 'object' ||
    Array.isArray(sceneContexts)
  )
    return false;
  if (
    !Object.values(sceneDice).every(
      (dice) =>
        Array.isArray(dice) &&
        dice.length > 0 &&
        dice.every((n) => Number.isSafeInteger(n) && n >= 1 && n <= 1000),
    )
  )
    return false;
  return Object.values(sceneContexts).every((context) => {
    if (!context || typeof context !== 'object' || Array.isArray(context)) return false;
    const snapshot = context as Record<string, unknown>;
    const record = (candidate: unknown) =>
      !!candidate && typeof candidate === 'object' && !Array.isArray(candidate);
    return (
      (snapshot.standing === undefined || validStanding(snapshot.standing)) &&
      (snapshot.learningStats === undefined ||
        (record(snapshot.learningStats) &&
          Object.values(snapshot.learningStats as Record<string, unknown>).every(
            (n) => typeof n === 'number' && Number.isFinite(n),
          ))) &&
      record(snapshot.flags) &&
      Object.values(snapshot.flags as Record<string, unknown>).every(
        (v) =>
          typeof v === 'string' ||
          typeof v === 'boolean' ||
          (typeof v === 'number' && Number.isFinite(v)),
      ) &&
      record(snapshot.inventory) &&
      Object.values(snapshot.inventory as Record<string, unknown>).every(
        (n) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0,
      ) &&
      record(snapshot.visited) &&
      Object.values(snapshot.visited as Record<string, unknown>).every(
        (n) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0,
      ) &&
      !!snapshot.player &&
      typeof snapshot.player === 'object' &&
      typeof (snapshot.player as { name?: unknown }).name === 'string' &&
      ((snapshot.player as { origin?: unknown }).origin === undefined ||
        typeof (snapshot.player as { origin?: unknown }).origin === 'string') &&
      typeof snapshot.xp === 'number' &&
      Number.isSafeInteger(snapshot.xp) &&
      snapshot.xp >= 0 &&
      typeof snapshot.level === 'number' &&
      Number.isSafeInteger(snapshot.level) &&
      snapshot.level >= 1
    );
  });
}

/**
 * Validates untrusted save data (localStorage or an imported file) against a book.
 *
 * Saves made with an older version of the book are migrated where possible: removed NPCs,
 * equipment and skills are dropped, and combat adopts the book's current targets.
 *
 * @returns The migrated state, or the reason the save can't be loaded.
 */
export function checkSave(book: BookDef, data: unknown): SaveCheck {
  const s = data as Partial<GameState> | null;
  if (!s || typeof s !== 'object' || s.format !== 1 || !s.scene || typeof s.scene !== 'object') {
    return invalidSave('save.notASave');
  }
  if (s.bookSlug !== book.slug)
    return invalidSave('save.differentBook', { book: String(s.bookSlug) });
  const scene = s.scene as Scene;
  if (
    !Array.isArray(scene.choices) ||
    !Array.isArray(scene.checks) ||
    typeof scene.markdown !== 'string'
  ) {
    return invalidSave('save.damaged');
  }
  const targets = [
    scene.passageId,
    ...scene.choices.map((c) => c.target),
    ...scene.checks.flatMap((c) => [c.success, c.failure]),
  ];
  const missing = targets.findIndex((t) => !hasPassage(book, t));
  if (missing !== -1) {
    return invalidSave('save.missingPassage', { passage: String(targets[missing]) });
  }
  const updated = s.bookVersion !== book.version;
  if (
    s.runSeed !== undefined &&
    (typeof s.runSeed !== 'number' ||
      !Number.isSafeInteger(s.runSeed) ||
      s.runSeed < 0 ||
      s.runSeed > 0xffffffff)
  )
    return invalidSave('save.invalidSeed');
  if (s.turn !== undefined && (!Number.isSafeInteger(s.turn) || s.turn < 0))
    return invalidSave('save.damaged');
  const npcIds = new Set(book.npcs?.map((npc) => npc.id));
  if (
    s.standing !== undefined &&
    (!validStanding(s.standing) ||
      (!updated && Object.keys(s.standing).some((id) => !npcIds.has(id))))
  )
    return invalidSave('save.npcStanding');
  if (
    s.introducedNpcs !== undefined &&
    (!Array.isArray(s.introducedNpcs) ||
      !s.introducedNpcs.every((id) => typeof id === 'string' && (updated || npcIds.has(id))))
  )
    return invalidSave('save.npcIntroductions');
  const migrateStanding = (saved: Record<string, number> = {}) => ({
    ...Object.fromEntries(
      (book.npcs ?? [])
        .filter((npc) => npc.standing !== undefined)
        .map((npc) => [npc.id, npc.standing!]),
    ),
    ...Object.fromEntries(Object.entries(saved).filter(([id]) => npcIds.has(id))),
  });
  const record = (value: unknown): value is Record<string, unknown> =>
    !!value && typeof value === 'object' && !Array.isArray(value);
  if (s.shopStock !== undefined) {
    if (
      !record(s.shopStock) ||
      !Object.entries(s.shopStock).every(([id, stock]) => {
        const merchant = book.merchants?.find((entry) => entry.id === id);
        return (
          merchant &&
          record(stock) &&
          Object.entries(stock).every(
            ([item, count]) =>
              merchant.inventory.some(
                (offer) => offer.item === item && offer.stock !== undefined,
              ) &&
              typeof count === 'number' &&
              Number.isSafeInteger(count) &&
              count >= 0,
          )
        );
      })
    )
      return invalidSave('save.shopStock');
  }
  if (scene.shop !== undefined) {
    let declared = false;
    walkNodes(book.passages[scene.passageId].body, (node) => {
      if (node.kind === 'shop' && node.merchant === scene.shop) declared = true;
    });
    if (
      typeof scene.shop !== 'string' ||
      !declared ||
      s.combat ||
      !book.merchants?.some((merchant) => merchant.id === scene.shop)
    )
      return invalidSave('save.shopData');
  }
  const origin = book.origins?.find((entry) => entry.id === s.player?.origin);
  if (
    s.player?.origin !== undefined &&
    (typeof s.player.origin !== 'string' || (!origin && !updated))
  ) {
    return invalidSave('save.origin');
  }
  const gear = book.items.find((item) => item.id === s.equipment && item.equip);
  const gearCount = gear ? (s.inventory?.[gear.id] ?? 0) : 0;
  const equipment = gear && Number.isSafeInteger(gearCount) && gearCount > 0 ? gear.id : undefined;
  if (s.equipment !== undefined && (typeof s.equipment !== 'string' || (!equipment && !updated))) {
    return invalidSave('save.equipment');
  }
  let combat: CombatState | undefined;
  if (s.combat !== undefined) {
    const c = s.combat;
    const enemy = c && book.enemies.find((e) => e.id === c.enemy);
    const enemyGroupIsValid =
      c?.enemyGroup === undefined ||
      (Array.isArray(c.enemyGroup) &&
        c.enemyGroup.length > 0 &&
        c.enemyGroup.every((id) => typeof id === 'string'));
    const savedEnemyGroup = c?.enemyGroup ?? [];
    let declared = undefined as Combat | undefined;
    walkNodes(book.passages[scene.passageId].body, (n) => {
      if (declared || n.kind !== 'combat' || n.combat.enemy !== c?.enemy) return;
      // Same book version: targets must match exactly. After a book update, adopt the current targets.
      if (
        updated ||
        (n.combat.victory === c.victory &&
          n.combat.defeat === c.defeat &&
          n.combat.flee === c.flee &&
          JSON.stringify(n.combat.enemyGroup ?? []) === JSON.stringify(savedEnemyGroup))
      )
        declared = n.combat;
    });
    const declaredGroup = declared?.enemyGroup ?? [];
    const additionalIsValid =
      c?.additionalEnemies === undefined
        ? !declaredGroup.length || updated
        : Array.isArray(c.additionalEnemies) &&
          c.additionalEnemies.length === savedEnemyGroup.length &&
          c.additionalEnemies.every((saved, index) => {
            if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return false;
            const member = book.enemies.find((entry) => entry.id === savedEnemyGroup[index]);
            const ability = saved?.abilityState;
            const supported = {
              windingUp: member?.abilities?.some((entry) => entry.kind === 'heavy'),
              enraged: member?.abilities?.some((entry) => entry.kind === 'enrage'),
              healed: member?.abilities?.some((entry) => entry.kind === 'heal'),
            };
            const validAbility =
              ability === undefined ||
              (!!ability &&
                typeof ability === 'object' &&
                !Array.isArray(ability) &&
                Object.entries(ability).every(
                  ([key, value]) => Object.hasOwn(supported, key) && value === true,
                ) &&
                (updated ||
                  ((!ability.windingUp || supported.windingUp) &&
                    (!ability.enraged || supported.enraged) &&
                    (!ability.healed || supported.healed) &&
                    (c!.round !== 0 || Object.keys(ability).length === 0))));
            return (
              (updated || !!member) &&
              saved.enemy === savedEnemyGroup[index] &&
              Number.isSafeInteger(saved.hp) &&
              saved.hp >= 0 &&
              (updated || (!!member && saved.hp <= member.hp)) &&
              Array.isArray(saved.statuses) &&
              validCombatStatuses({ player: [], enemy: saved.statuses }) &&
              validAbility &&
              (saved.retreated === undefined || saved.retreated === true)
            );
          });
    if (
      !c ||
      !enemy ||
      !declared ||
      !enemyGroupIsValid ||
      typeof c.hp !== 'number' ||
      !Number.isFinite(c.hp) ||
      c.hp < 0 ||
      (!declaredGroup.length && c.hp === 0) ||
      (!updated && c.hp > enemy.hp) ||
      (!updated && JSON.stringify(declaredGroup) !== JSON.stringify(savedEnemyGroup)) ||
      !additionalIsValid ||
      (c.enemyRetreated !== undefined && (c.enemyRetreated !== true || !declaredGroup.length)) ||
      !Number.isSafeInteger(c.round) ||
      c.round < 0 ||
      !Array.isArray(c.log) ||
      !c.log.every(isCombatLogLine) ||
      (c.events !== undefined && !validCombatEvents(c.events)) ||
      (c.events !== undefined &&
        c.events.some(
          (event) =>
            'target' in event &&
            event.target !== undefined &&
            event.target > savedEnemyGroup.length,
        )) ||
      typeof s.stats?.hp !== 'number' ||
      !Number.isFinite(s.stats.hp) ||
      s.stats.hp <= 0
    ) {
      return invalidSave('save.combat');
    }
    const { victory, defeat, flee } = declared as Combat;
    combat = {
      ...structuredClone(c),
      victory,
      defeat,
      ...(declaredGroup.length ? { enemyGroup: declaredGroup } : {}),
      hp: Math.min(c.hp, enemy.hp),
    };
    if (!declaredGroup.length) delete combat.enemyGroup;
    if (declaredGroup.length) {
      combat.additionalEnemies = declaredGroup.map((id, index) => {
        const member = book.enemies.find((entry) => entry.id === id)!;
        const saved = c.additionalEnemies?.[index];
        if (saved?.enemy === id) return { ...saved, hp: Math.min(saved.hp, member.hp) };
        return { enemy: id, hp: member.hp, statuses: [] };
      });
    } else delete combat.additionalEnemies;
    if (updated && combat.events) {
      combat.events = combat.events.filter(
        (event) =>
          !('target' in event) ||
          event.target === undefined ||
          event.target <= declaredGroup.length,
      );
    }
    if (c.statuses !== undefined && !validCombatStatuses(c.statuses))
      return invalidSave('save.combatStatus');
    combat.statuses ??= { player: [], enemy: [] };
    const abilityState = c.enemyAbilityState;
    if (abilityState !== undefined) {
      const supported = {
        windingUp: enemy.abilities?.some((ability) => ability.kind === 'heavy'),
        enraged: enemy.abilities?.some((ability) => ability.kind === 'enrage'),
        healed: enemy.abilities?.some((ability) => ability.kind === 'heal'),
      };
      if (
        !abilityState ||
        typeof abilityState !== 'object' ||
        Array.isArray(abilityState) ||
        !Object.entries(abilityState).every(
          ([key, value]) => Object.hasOwn(supported, key) && value === true,
        ) ||
        (!updated &&
          ((abilityState.windingUp && !supported.windingUp) ||
            (abilityState.enraged && !supported.enraged) ||
            (abilityState.healed && !supported.healed) ||
            (c.round === 0 && Object.keys(abilityState).length > 0)))
      ) {
        return invalidSave('save.enemyAbility');
      }
      if (updated) {
        if (!supported.windingUp) delete combat.enemyAbilityState?.windingUp;
        if (!supported.enraged) delete combat.enemyAbilityState?.enraged;
        if (!supported.healed) delete combat.enemyAbilityState?.healed;
      }
    }
    if (flee) combat.flee = flee;
    else delete combat.flee;
  }
  if (
    scene.combatLog !== undefined &&
    (!Array.isArray(scene.combatLog) || !scene.combatLog.every(isCombatLogLine))
  ) {
    return invalidSave('save.combatLog');
  }
  const report = scene.combatReport;
  if (
    report !== undefined &&
    (!report ||
      !Number.isSafeInteger(report.rounds) ||
      report.rounds < 1 ||
      !validCombatEvents(report.events))
  ) {
    return invalidSave('save.combatReport');
  }
  const legacy = s.xp === undefined && s.level === undefined && s.statPoints === undefined;
  const journal = s.journal ?? [];
  if (
    !Array.isArray(journal) ||
    journal.length > MAX_JOURNAL ||
    !journal.every(
      (entry: Partial<JournalEntry> | null) =>
        !!entry &&
        typeof entry === 'object' &&
        typeof entry.turn === 'number' &&
        Number.isSafeInteger(entry.turn) &&
        entry.turn >= 0 &&
        typeof entry.passage === 'string' &&
        (entry.message === undefined
          ? typeof entry.text === 'string'
          : entry.text === undefined && isEngineMessage(entry.message, JOURNAL_MESSAGE_KEYS)) &&
        JOURNAL_KINDS.has(entry.kind!),
    )
  ) {
    return invalidSave('save.journal');
  }
  const xp = legacy ? 0 : s.xp;
  const changedBook = s.bookVersion !== book.version;
  if (typeof xp !== 'number' || !Number.isSafeInteger(xp) || xp < 0) {
    return invalidSave('save.leveling');
  }
  const level = legacy ? 1 : changedBook ? levelForXp(book, xp) : s.level;
  const statPoints = legacy ? 0 : s.statPoints;
  const sceneSeed =
    s.sceneSeed === undefined
      ? typeof s.rng === 'number'
        ? s.rng >>> 0
        : randomSeed()
      : s.sceneSeed;
  if (
    !validSceneCaches({ sceneDice: s.sceneDice, sceneContexts: s.sceneContexts }) ||
    typeof sceneSeed !== 'number' ||
    !Number.isSafeInteger(sceneSeed) ||
    sceneSeed < 0 ||
    sceneSeed > 0xffffffff
  ) {
    return invalidSave('save.passageEval');
  }
  if (
    !updated &&
    Object.values(s.sceneContexts ?? {}).some((context) =>
      Object.keys(context.standing ?? {}).some((id) => !npcIds.has(id)),
    )
  )
    return invalidSave('save.npcPassageEval');
  if (
    typeof level !== 'number' ||
    !Number.isSafeInteger(level) ||
    level < 1 ||
    (!changedBook && level !== levelForXp(book, xp)) ||
    typeof statPoints !== 'number' ||
    !Number.isSafeInteger(statPoints) ||
    statPoints < 0 ||
    (!changedBook && statPoints > (level - 1) * (book.leveling?.pointsPerLevel ?? 0)) ||
    (!changedBook && !book.leveling && xp !== 0)
  ) {
    return invalidSave('save.leveling');
  }
  if (combat) {
    const usage = combat.skillUses;
    const invalid = invalidSave('save.combatSkills');
    if (usage !== undefined) {
      if (!usage || typeof usage !== 'object' || Array.isArray(usage)) return invalid;
      const learned = learnedSkills(book, {
        player: { name: book.player.name, origin: origin?.id },
        level,
      });
      let totalUses = 0;
      const roundsUsed = new Set<number>();
      for (const [id, record] of Object.entries(usage)) {
        if (
          !record ||
          typeof record !== 'object' ||
          Object.keys(record).length !== 2 ||
          !positiveWhole(record.uses) ||
          !positiveWhole(record.lastRound) ||
          record.uses > record.lastRound ||
          record.lastRound > combat.round ||
          roundsUsed.has(record.lastRound)
        )
          return invalid;
        roundsUsed.add(record.lastRound);
        totalUses += record.uses;
        if (totalUses > combat.round) return invalid;
        const skill = learned.find((skill) => skill.id === id);
        if (!updated && (!skill || record.uses > (skill.usesPerFight ?? Infinity))) return invalid;
        if (!skill) delete usage[id];
        else if (skill.usesPerFight !== undefined)
          record.uses = Math.min(record.uses, skill.usesPerFight);
      }
    } else if (book.skills?.length) {
      combat.skillUses = {};
    }
  }
  const state: GameState = {
    format: 1,
    bookSlug: book.slug,
    bookVersion: book.version,
    stats: {
      ...Object.fromEntries(book.stats.map((st) => [st.id, st.default])),
      ...(s.stats ?? {}),
    },
    inventory: { ...(s.inventory ?? {}) },
    flags: { ...book.flags, ...(s.flags ?? {}) },
    standing: migrateStanding(s.standing),
    ...(s.introducedNpcs !== undefined
      ? { introducedNpcs: s.introducedNpcs.filter((id) => npcIds.has(id)) }
      : {}),
    visited: { ...(s.visited ?? {}) },
    player: {
      name: typeof s.player?.name === 'string' ? s.player.name : book.player.name,
      ...(origin ? { origin: origin.id } : {}),
    },
    ...(equipment ? { equipment } : {}),
    ...(s.shopStock !== undefined ? { shopStock: structuredClone(s.shopStock) } : {}),
    rng: typeof s.rng === 'number' ? s.rng >>> 0 : randomSeed(),
    ...(s.runSeed !== undefined ? { runSeed: s.runSeed } : {}),
    turn: s.turn ?? 0,
    sceneSeed,
    sceneDice: structuredClone((s.sceneDice ?? {}) as GameState['sceneDice']),
    sceneContexts: Object.fromEntries(
      Object.entries(s.sceneContexts ?? {}).map(([key, context]) => [
        key,
        { ...structuredClone(context), standing: migrateStanding(context.standing) },
      ]),
    ),
    scene: structuredClone(scene),
    xp,
    level,
    statPoints,
    journal: journal.map(({ turn, passage, kind, text, message }) => ({
      turn,
      passage,
      kind,
      ...(message ? { message: structuredClone(message) } : { text }),
    })),
    ...(combat ? { combat } : {}),
  };
  if (scene.learning !== undefined) {
    const saved = scene.learning;
    const interaction = passageLearning(book, state);
    if (
      !record(saved) ||
      !interaction ||
      saved.kind !== interaction.kind ||
      !Number.isInteger(saved.attempts) ||
      saved.attempts < 0 ||
      saved.attempts > LEARNING_ATTEMPT_LIMIT ||
      s.combat ||
      scene.shop !== undefined ||
      scene.checks.length ||
      scene.choices.length ||
      scene.ending !== false
    )
      return invalidSave('save.learning');
    state.scene.learning = learningPrompt(interaction, saved.attempts);
  } else if (book.audience === 'kids' && !state.combat && state.scene.choices.length) {
    let hasLevelChoice = false;
    walkNodes(book.passages[state.scene.passageId].body, (node) => {
      if (node.kind !== 'choice' || !node.choice.cond) return;
      walkExpr(node.choice.cond, (expr) => {
        if (expr.kind === 'ident' && expr.name === 'kids.skillLevel') hasLevelChoice = true;
      });
    });
    if (hasLevelChoice) refreshChoices(book, state);
  }
  return updated ? { ok: true, state, warning: { key: 'save.bookUpdated' } } : { ok: true, state };
}
