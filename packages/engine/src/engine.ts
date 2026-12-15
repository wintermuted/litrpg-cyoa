import { effectiveStat, evaluate, splitRef, toNum, truthy, type EvalContext } from './expr';
import { rollEnemyDamage } from './enemies';
import {
  affinityPhrases,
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
  statusNames,
  validCombatStatuses,
} from './statuses';
import {
  ID_RE,
  type BookDef,
  type Combat,
  type CombatAction,
  type CombatEvent,
  type CombatSide,
  type CombatState,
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
export const MAX_JOURNAL = 200;

const JOURNAL_KINDS = new Set<JournalEntry['kind']>(['choice', 'check', 'combat']);

function withJournal(state: GameState, kind: JournalEntry['kind'], text: string): GameState {
  const entry: JournalEntry = { turn: state.turn, passage: state.scene.passageId, kind, text };
  return { ...state, journal: [...(state.journal ?? []), entry].slice(-MAX_JOURNAL) };
}

const hasPassage = (book: BookDef, id: unknown): id is string =>
  typeof id === 'string' && Object.hasOwn(book.passages, id);

/**
 * `prepare` can adjust the fresh state before the start passage runs, so carried-over
 * campaign values are visible to its text, effects and choices.
 */
export function newGame(
  book: BookDef,
  seed: number = randomSeed(),
  originId?: string,
  prepare?: (state: GameState) => void,
): GameState {
  const origin = book.origins?.find((entry) => entry.id === originId);
  if (originId !== undefined && !origin) throw new Error(`Unknown origin '${originId}'`);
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

function clampStat(book: BookDef, id: string, value: number): number {
  const def = book.stats.find((s) => s.id === id);
  let v = value;
  if (def?.min !== undefined) v = Math.max(def.min, v);
  if (def?.max !== undefined) v = Math.min(def.max, v);
  return v;
}

function clearUnownedEquipment(state: GameState): void {
  if (state.equipment && !(state.inventory[state.equipment] > 0)) delete state.equipment;
}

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
        if (!book.npcs?.some((npc) => npc.id === key)) throw new Error(`Unknown NPC '${key}'`);
        if (typeof value !== 'number' || !Number.isSafeInteger(value))
          throw new Error(`NPC '${key}' standing must be a safe whole number`);
        state.standing ??= {};
        state.standing[key] = value;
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

function levelForXp(book: BookDef, xp: number): number {
  return book.leveling?.thresholds.filter((threshold) => xp >= threshold).length ?? 1;
}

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

type RenderContext = EvalContext & { state: GameState; resnapshotGates?: boolean };

function evaluateGate(expr: Expr, ctx: RenderContext, key: string, refresh: boolean): boolean {
  let state = ctx.state;
  if (refresh && !ctx.resnapshotGates) {
    const saved = state.sceneContexts[key];
    if (saved) state = { ...state, ...structuredClone(saved), stats: state.stats };
  } else {
    state.sceneContexts[key] = snapshotSceneContext(state);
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

function awardXp(book: BookDef, state: GameState, amount: unknown): void {
  if (!book.leveling) throw new Error('XP awards require leveling settings');
  if (
    typeof amount !== 'number' ||
    !Number.isSafeInteger(amount) ||
    amount < 0 ||
    !Number.isSafeInteger(state.xp + amount)
  ) {
    throw new Error('XP awards must be non-negative safe whole numbers');
  }
  state.xp += amount;
  const level = levelForXp(book, state.xp);
  state.statPoints += (level - state.level) * book.leveling.pointsPerLevel;
  state.level = level;
}

/** Allocations are one immutable move, so undo restores the entire level-up. */
export function spendStatPoints(
  book: BookDef,
  state: GameState,
  allocations: Record<string, number>,
): GameState {
  const next = structuredClone(state);
  let spent = 0;
  for (const [id, amount] of Object.entries(allocations)) {
    const stat = book.stats.find((s) => s.id === id && !s.hidden);
    if (
      !book.leveling ||
      !stat ||
      !Number.isSafeInteger(amount) ||
      amount < 0 ||
      !Number.isFinite(next.stats[id] + amount) ||
      (stat.max !== undefined && next.stats[id] + amount > stat.max)
    ) {
      throw new Error(`Invalid point allocation for '${id}'`);
    }
    spent += amount;
    next.stats[id] += amount;
  }
  if (!Number.isSafeInteger(spent) || spent > state.statPoints)
    throw new Error('Not enough stat points');
  next.statPoints -= spent;
  next.turn++;
  refreshChoices(book, next);
  return next;
}

export function setEquipment(book: BookDef, state: GameState, itemId?: string): GameState {
  if (state.combat) throw new Error('You cannot change gear during combat');
  if (
    itemId !== undefined &&
    (!book.items.some((item) => item.id === itemId && item.equip) || !(state.inventory[itemId] > 0))
  ) {
    throw new Error('That gear is not available');
  }
  const next = structuredClone(state);
  if (itemId === undefined) delete next.equipment;
  else next.equipment = itemId;
  next.turn++;
  refreshChoices(book, next);
  return next;
}

/** Healing outside combat is an immutable move that never consumes RNG or replays effects. */
export function consumeItem(book: BookDef, state: GameState, itemId: string): GameState {
  if (state.combat) throw new Error('Use items from the combat panel during a fight');
  const item = book.items.find((entry) => entry.id === itemId);
  if (!item?.heal || !(state.inventory[itemId] > 0))
    throw new Error('That healing item is not available');
  const max = book.stats.find((stat) => stat.id === 'hp')?.max;
  if (max !== undefined && state.stats.hp >= max) throw new Error('You are already at full health');
  const next = structuredClone(state);
  next.inventory[itemId]--;
  clearUnownedEquipment(next);
  next.stats.hp = clampStat(book, 'hp', next.stats.hp + item.heal);
  next.turn++;
  refreshChoices(book, next, true);
  return next;
}

/** One-item trades are immutable moves and never consume RNG or replay passage effects. */
export function trade(
  book: BookDef,
  state: GameState,
  kind: 'buy' | 'sell',
  itemId: string,
): GameState {
  const merchant = book.merchants?.find((entry) => entry.id === state.scene.shop);
  const offer = merchant?.inventory.find((entry) => entry.item === itemId);
  if (state.combat || !merchant || !offer || (kind !== 'buy' && kind !== 'sell'))
    throw new Error('That trade is not available');
  const stock = state.shopStock?.[merchant.id]?.[itemId] ?? offer.stock;
  const owned = state.inventory[itemId] ?? 0;
  const balance = state.inventory[merchant.currency] ?? 0;
  const price = kind === 'buy' ? offer.price : offer.buyBack;
  if (price === undefined) throw new Error('This merchant does not buy that item');
  if (kind === 'buy' && stock === 0) throw new Error('That item is sold out');
  if (kind === 'buy' && balance < price) throw new Error('Not enough currency');
  if (kind === 'sell' && owned < 1) throw new Error('You do not own that item');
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
    throw new Error('Trade counts must remain non-negative safe whole numbers');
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

function refreshChoices(book: BookDef, next: GameState, resnapshotGates = false): void {
  // Refresh requirements and conditional choices without replaying effects, combat or text dice.
  const out: RenderOut = { markdown: '', choices: [], checks: [] };
  render(
    book.passages[next.scene.passageId].body,
    book,
    { book, state: next, rng: createRng(next.sceneSeed), resnapshotGates },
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
    const enemy = book.enemies.find((entry) => entry.id === out.combat!.enemy);
    if (!enemy) throw new Error(`Unknown enemy '${out.combat.enemy}'`);
    next.combat = {
      ...out.combat,
      hp: enemy.hp,
      round: 0,
      log: [`${enemy.name} blocks your path.`],
      events: [],
      statuses: { player: [], enemy: [] },
      ...(book.skills?.length ? { skillUses: {} } : {}),
    };
  }
  next.scene.ending =
    !next.combat &&
    !out.combat &&
    !out.shop &&
    !out.learning &&
    !out.choices.length &&
    !out.checks.length;
}

export interface PlaytestEdits {
  stats: Record<string, number>;
  inventory: Record<string, number>;
  flags: Record<string, Value>;
  xp: number;
  level: number;
  statPoints: number;
}

/** Reversible author edits without replaying passage effects or consuming dice. */
export function editPlaytestState(
  book: BookDef,
  state: GameState,
  edits: PlaytestEdits,
): GameState {
  const record = (value: unknown): value is Record<string, unknown> =>
    !!value && typeof value === 'object' && !Array.isArray(value);
  if (!record(edits.stats) || !record(edits.inventory) || !record(edits.flags)) {
    throw new Error('Stats, inventory and flags must be JSON objects');
  }
  const stats = Object.fromEntries(
    book.stats.map((stat) => {
      const value = edits.stats[stat.id];
      if (typeof value !== 'number' || !Number.isFinite(value))
        throw new Error(`Invalid stat '${stat.id}'`);
      return [stat.id, clampStat(book, stat.id, value)];
    }),
  );
  for (const id of Object.keys(edits.stats)) {
    if (!book.stats.some((s) => s.id === id)) throw new Error(`Unknown stat '${id}'`);
  }
  for (const [id, value] of Object.entries(edits.inventory)) {
    if (!book.items.some((i) => i.id === id) || !Number.isSafeInteger(value) || value < 0) {
      throw new Error(`Invalid inventory count for '${id}'`);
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
      throw new Error(`Invalid flag '${id}'`);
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
  if (!result.ok) throw new Error(result.reason);
  next.turn++;
  refreshChoices(book, next, true);
  return next;
}

/** Uses normal entry rules, including effects, fresh combat and triggers. */
export function jumpToPassage(book: BookDef, state: GameState, id: string): GameState {
  return enterPassage(book, state, id);
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

interface RenderOut {
  shop?: string;
  learning?: LearningInteraction;
  markdown: string;
  choices: SceneChoice[];
  checks: SceneCheck[];
  combat?: Combat;
}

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
          label: n.check.label ?? `Roll ${n.check.source}`,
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
 */
export function enterPassage(
  book: BookDef,
  prev: GameState,
  id: string,
  lastRoll?: RollResult,
  depth = 0,
): GameState {
  const passage = hasPassage(book, id) ? book.passages[id] : undefined;
  if (!passage) throw new Error(`Unknown passage '${id}'`);
  const state = structuredClone(prev);
  delete state.combat;
  state.sceneSeed = state.rng;
  state.sceneDice = {};
  state.sceneContexts = {};
  state.visited[id] = (state.visited[id] ?? 0) + 1;
  state.turn++;
  const rng = createRng(state.rng);
  const ctx = { book, state, rng, rolls: [] as DiceRoll[] };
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
    const enemy = book.enemies.find((e) => e.id === out.combat!.enemy);
    if (!enemy) throw new Error(`Unknown enemy '${out.combat.enemy}'`);
    state.combat = {
      ...out.combat,
      hp: enemy.hp,
      round: 0,
      log: [`${enemy.name} blocks your path.`],
      events: [],
      statuses: { player: [], enemy: [] },
      ...(book.skills?.length ? { skillUses: {} } : {}),
    };
    if (state.stats.hp <= 0) {
      if (depth >= MAX_TRIGGER_DEPTH) throw new Error('Combat defeat passages form a loop');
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

function learningPrompt(interaction: LearningInteraction, attempts: number): SceneLearning {
  if (interaction.kind === 'spell')
    return { kind: 'spell', tiles: [...interaction.tiles], length: interaction.length, attempts };
  const { left, operator, right, objects, max } = interaction;
  return { kind: 'math', left, operator, right, objects, max, attempts };
}

function passageLearning(book: BookDef, id: string): LearningInteraction | undefined {
  let interaction: LearningInteraction | undefined;
  walkNodes(book.passages[id].body, (node) => {
    if (node.kind === 'learning') interaction = node.interaction;
  });
  return interaction;
}

export function activeLearning(book: BookDef, state: GameState) {
  const prompt = state.scene.learning;
  const interaction = prompt && passageLearning(book, state.scene.passageId);
  if (!prompt || !interaction || prompt.kind !== interaction.kind)
    throw new Error('No learning interaction is active');
  return { prompt, interaction };
}

/** Feedback is derived from the book at display time, not stored in saves or undo frames. */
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

export function submitLearningAnswer(
  book: BookDef,
  state: GameState,
  answer: string | number,
): GameState {
  const { prompt, interaction } = activeLearning(book, state);
  if (prompt.attempts === LEARNING_ATTEMPT_LIMIT)
    throw new Error('Continue after the learning demonstration');
  const normalized = typeof answer === 'string' ? answer.trim().toLowerCase() : answer;
  if (normalized === interaction.solution) return enterPassage(book, state, interaction.target);
  return {
    ...state,
    turn: state.turn + 1,
    scene: { ...state.scene, learning: learningPrompt(interaction, prompt.attempts + 1) },
  };
}

export function continueLearning(book: BookDef, state: GameState): GameState {
  const { prompt, interaction } = activeLearning(book, state);
  if (prompt.attempts !== LEARNING_ATTEMPT_LIMIT)
    throw new Error('The learning demonstration is not available yet');
  return enterPassage(book, state, interaction.target);
}

export function choose(book: BookDef, state: GameState, choiceId: number): GameState {
  if (state.combat) throw new Error('Finish combat before choosing a passage');
  const choice = state.scene.choices[choiceId];
  if (!choice) throw new Error('That choice is not available');
  if (choice.locked)
    throw new Error(
      `That choice is locked (requires ${choice.requirement ?? 'something you lack'})`,
    );
  return enterPassage(book, withJournal(state, 'choice', choice.text), choice.target);
}

export function rollCheck(
  book: BookDef,
  state: GameState,
  checkId: number,
  override?: DiceOverride,
): GameState {
  if (state.combat) throw new Error('Finish combat before rolling a check');
  const check = state.scene.checks[checkId];
  if (!check) throw new Error('That check is not available');
  const next = structuredClone(state);
  const rng = createRng(next.rng, override);
  const rolls: DiceRoll[] = [];
  const ctx = { book, state: next, rng, rolls };
  const e = check.expr;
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
    result = { label: check.label, source: check.source, rolls, left, op: e.op, right, success };
  } else {
    result = { label: check.label, source: check.source, rolls, success: truthy(evaluate(e, ctx)) };
  }
  next.rng = rng.seed;
  const logged = withJournal(
    next,
    'check',
    `${check.label}: ${result.success ? 'succeeded' : 'failed'}`,
  );
  return enterPassage(book, logged, result.success ? check.success : check.failure, result);
}

const CRITICAL_PREFIX = 'critical hit, ';
const FUMBLE_PREFIX = 'fumble, ';

/**
 * Attack rolls: a natural 20 always hits and rolls the damage dice twice (modifiers once);
 * a natural 1 always misses. Flee rolls ignore both.
 */
export function combatAction(
  book: BookDef,
  state: GameState,
  action: CombatAction,
  override?: DiceOverride,
): GameState {
  if (!state.combat) throw new Error('No combat is active');
  const enemy = book.enemies.find((e) => e.id === state.combat!.enemy);
  if (!enemy) throw new Error(`Unknown enemy '${state.combat.enemy}'`);
  if (action.kind === 'flee' && !state.combat.flee) throw new Error('You cannot flee this fight');
  const item = action.kind === 'item' ? book.items.find((i) => i.id === action.item) : undefined;
  if (action.kind === 'item') {
    const reason = item ? combatItemUnavailableReason(item, state) : 'Unknown item';
    if (reason) throw new Error(`That combat item is not available: ${reason}`);
  }
  const skill =
    action.kind === 'skill'
      ? learnedSkills(book, state).find(({ id }) => id === action.skill)
      : undefined;
  if (action.kind === 'skill') {
    const reason = skill ? combatSkillAvailability(skill, state).reason : 'Skill not learned';
    if (reason) throw new Error(`That combat skill is not available: ${reason}`);
  }
  const next = structuredClone(state);
  const combat = next.combat!;
  const rng = createRng(next.rng, override);
  const roll = (sides: number) => rng.int(1, sides);
  combat.round++;
  next.turn++;
  delete next.scene.lastRoll;
  const log = (text: string) => combat.log.push(`Round ${combat.round}: ${text}`);
  const attackRoll = (attacker: CombatSide, roll: number, text: string, damage?: number) => {
    log(text);
    combat.events?.push({
      kind: 'attack',
      attacker,
      roll,
      ...(damage === undefined ? {} : { damage }),
    });
  };
  const finish = (target: string, outcome: string) => {
    next.rng = rng.seed;
    const result = enterPassage(book, withJournal(next, 'combat', outcome), target);
    result.scene.combatLog = [...combat.log];
    if (combat.events) {
      result.scene.combatReport = { rounds: combat.round, events: combat.events };
    }
    return result;
  };
  const victory = (outcome: string, label = '') => {
    log(`${label}${outcome}.`);
    if (enemy.xp) {
      awardXp(book, next, enemy.xp);
      log(`Gained ${enemy.xp} XP.`);
    }
    return finish(combat.victory, outcome);
  };
  const defeat = () => {
    log('You were defeated.');
    return finish(combat.defeat, `Defeated by ${enemy.name}`);
  };
  const tick = (side: CombatSide) => {
    const statuses = combat.statuses?.[side] ?? [];
    for (const status of statuses) {
      if (status.kind !== 'poison' && status.kind !== 'bleed') continue;
      const player = side === 'player';
      const hp = player ? next.stats.hp : combat.hp;
      const damage = Math.min(hp, status.amount);
      if (player) next.stats.hp = clampStat(book, 'hp', hp - damage);
      else combat.hp = hp - damage;
      log(
        `Status: ${player ? 'You take' : `${enemy.name} takes`} ${damage} ${status.kind} damage.`,
      );
      combat.events?.push({ kind: 'status-damage', side, damage });
      if ((player ? next.stats.hp : combat.hp) <= 0) break;
    }
    const regen = statuses.find(({ kind }) => kind === 'regen')?.amount ?? 0;
    if (side === 'player' && regen && next.stats.hp > 0) {
      const before = next.stats.hp;
      next.stats.hp = clampStat(book, 'hp', before + regen);
      if (next.stats.hp > before)
        log(`Status: ${statusNames.regen} restored ${next.stats.hp - before} health.`);
    }
    if (combat.statuses)
      combat.statuses[side] = statuses
        .filter(({ rounds }) => rounds > 1)
        .map((status) => ({ ...status, rounds: status.rounds - 1 }));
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
      log(`Used ${item.name}: cured ${cured.map(({ kind }) => statusNames[kind]).join(', ')}.`);
    }
  }
  const playerStatus = tick('player');
  if (next.stats.hp <= 0) return defeat();
  const enemyStatus = tick('enemy');
  if (combat.hp <= 0) return victory(`Defeated ${enemy.name}`);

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
      combat.hp = Math.max(0, combat.hp - damage);
      const typed = element !== 'physical' || affinity ? ` ${element}` : '';
      log(
        `Attack ${hit} vs ${enemy.defense}: ${critical ? CRITICAL_PREFIX : ''}dealt ${damage}${typed} damage${affinity ? ` (${affinityPhrases[affinity]})` : ''}.`,
      );
      combat.events?.push({
        kind: 'attack',
        attacker: 'player',
        roll: natural,
        damage,
        ...(element === 'physical' ? {} : { element }),
        ...(affinity ? { affinity } : {}),
      });
      return true;
    }
    attackRoll(
      'player',
      natural,
      `Attack ${hit} vs ${enemy.defense}: ${natural === 1 ? FUMBLE_PREFIX : ''}missed.`,
    );
    return false;
  };
  const playerAction = playerStatus.stunned ? undefined : action;
  if (!playerAction) log('Status: You are stunned and skip your action.');
  switch (playerAction?.kind) {
    case 'attack':
      playerAttack(0, 0, attackElement(book, next));
      if (combat.hp === 0) return victory(`Defeated ${enemy.name}`);
      break;
    case 'skill': {
      if (!skill) throw new Error('Unknown combat skill');
      const usage = (combat.skillUses ??= {});
      const priorUses = Object.hasOwn(usage, skill.id) ? usage[skill.id].uses : 0;
      usage[skill.id] = { uses: priorUses + 1, lastRound: combat.round };
      let landed = true;
      for (const effect of skillEffects(skill)) {
        if (effect.kind === 'heal') {
          const before = next.stats.hp;
          next.stats.hp = clampStat(book, 'hp', before + effect.amount);
          log(`Skill: ${skill.name} restored ${next.stats.hp - before} health.`);
        } else if (effect.kind === 'strike') {
          log(`Skill: Used ${skill.name}.`);
          landed = playerAttack(
            effect.attackBonus,
            effect.damageBonus,
            attackElement(book, next, skill),
          );
          if (combat.hp === 0) return victory(`Defeated ${enemy.name}`);
        } else if (effect.kind === 'buff' || landed) {
          const side = effect.kind === 'buff' ? 'player' : 'enemy';
          const active = applyStatus(combat, side, effect.status);
          const target = side === 'player' ? 'you' : enemy.name;
          log(
            `Skill: ${skill.name} applied ${statusNames[active.kind]} to ${target} (${active.rounds} ${active.rounds === 1 ? 'round' : 'rounds'} remaining).`,
          );
        }
      }
      break;
    }
    case 'defend':
      log('Defended: +5 defense this round.');
      break;
    case 'item': {
      if (!item) throw new Error('Unknown combat item');
      if (!spentItem) spendItem(item.id);
      if (item.heal) {
        const before = next.stats.hp;
        next.stats.hp = clampStat(book, 'hp', before + item.heal);
        log(`Used ${item.name}: restored ${next.stats.hp - before} health.`);
        combat.events?.push({ kind: 'healing-item' });
      }
      if (item.inflicts) {
        const active = applyStatus(combat, 'enemy', item.inflicts);
        log(
          `Status: ${item.name} inflicted ${statusNames[active.kind]} on ${enemy.name} (${active.rounds} ${active.rounds === 1 ? 'round' : 'rounds'} remaining).`,
        );
      }
      if (item.buffs) {
        const active = applyStatus(combat, 'player', item.buffs);
        log(
          `Status: ${item.name} granted the ${statusNames[active.kind]} buff (${active.rounds} ${active.rounds === 1 ? 'round' : 'rounds'} remaining).`,
        );
      }
      break;
    }
    case 'flee': {
      const escape = roll(20) + effectiveStat(book, next, 'dex');
      log(`Flee ${escape} vs ${enemy.fleeDc}: ${escape >= enemy.fleeDc ? 'escaped' : 'failed'}.`);
      if (escape >= enemy.fleeDc) return finish(combat.flee!, `Fled from ${enemy.name}`);
      break;
    }
    case undefined:
      break;
    default:
      throw new Error('Unknown combat action');
  }
  if (enemyStatus.stunned) {
    log(`Status: ${enemy.name} is stunned and skips its action.`);
    next.rng = rng.seed;
    return next;
  }
  const heavy = enemy.abilities?.find((ability) => ability.kind === 'heavy');
  const enrage = enemy.abilities?.find((ability) => ability.kind === 'enrage');
  const heal = enemy.abilities?.find((ability) => ability.kind === 'heal');
  const flee = enemy.abilities?.find((ability) => ability.kind === 'flee');
  const below = (fraction: number) => combat.hp / enemy.hp < fraction;
  if (enrage && !combat.enemyAbilityState?.enraged && below(enrage.below)) {
    (combat.enemyAbilityState ??= {}).enraged = true;
    log(`Enrage: ${enemy.name} becomes enraged.`);
  }
  const enraged = combat.enemyAbilityState?.enraged ? enrage : undefined;
  let damageBonus = enraged?.damageBonus ?? 0;
  if (heavy && combat.enemyAbilityState?.windingUp) {
    delete combat.enemyAbilityState.windingUp;
    damageBonus += heavy.damageBonus;
    log(`Heavy attack: ${enemy.name} unleashes a heavy attack.`);
  } else {
    if (flee && below(flee.below)) return victory(`${enemy.name} fled`, 'Enemy retreat: ');
    if (heal && !combat.enemyAbilityState?.healed && below(heal.below)) {
      (combat.enemyAbilityState ??= {}).healed = true;
      const restored = Math.min(heal.amount, enemy.hp - combat.hp);
      combat.hp += restored;
      log(`Self-heal: ${enemy.name} regained ${restored} health.`);
      next.rng = rng.seed;
      return next;
    }
    if (heavy && combat.round % heavy.every === 0) {
      (combat.enemyAbilityState ??= {}).windingUp = true;
      log(`Heavy attack: ${enemy.name} winds up. Defend next round to raise your defense.`);
      next.rng = rng.seed;
      return next;
    }
  }
  const defense =
    10 +
    effectiveStat(book, next, 'dex') +
    playerStatus.defenseBonus +
    (playerAction?.kind === 'defend' ? 5 : 0);
  const natural = roll(20);
  const hit = natural + enemy.attack + (enraged?.attackBonus ?? 0) - enemyStatus.penalty;
  const critical = natural === 20;
  if (critical || (natural !== 1 && hit >= defense)) {
    const rolledDamage = rollEnemyDamage(enemy.damage, roll, critical) + damageBonus;
    const damage = enemyStatus.penalty
      ? Math.max(1, rolledDamage - enemyStatus.penalty)
      : rolledDamage;
    next.stats.hp = clampStat(book, 'hp', Math.max(0, next.stats.hp - damage));
    attackRoll(
      'enemy',
      natural,
      `${enemy.name} attack ${hit} vs ${defense}: ${critical ? CRITICAL_PREFIX : ''}dealt ${damage} damage.`,
      damage,
    );
    if (next.stats.hp <= 0) return defeat();
    const inflict = enemy.abilities?.find((ability) => ability.kind === 'inflict');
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
        log(
          `Status: ${enemy.name} inflicted ${statusNames[kind]} on you (${active.rounds} ${active.rounds === 1 ? 'round' : 'rounds'} remaining).`,
        );
      }
    }
  } else
    attackRoll(
      'enemy',
      natural,
      `${enemy.name} attack ${hit} vs ${defense}: ${natural === 1 ? FUMBLE_PREFIX : ''}missed.`,
    );
  next.rng = rng.seed;
  return next;
}

export type SaveCheck =
  | { ok: true; state: GameState; warning?: string }
  | { ok: false; reason: string };

function validCombatEvents(events: unknown): events is CombatEvent[] {
  return (
    Array.isArray(events) &&
    events.every(
      (event: CombatEvent | null) =>
        event?.kind === 'healing-item' ||
        (event?.kind === 'status-damage' &&
          (event.side === 'player' || event.side === 'enemy') &&
          Number.isFinite(event.damage) &&
          event.damage >= 0) ||
        (event?.kind === 'attack' &&
          (event.attacker === 'player' || event.attacker === 'enemy') &&
          Number.isInteger(event.roll) &&
          event.roll >= 1 &&
          event.roll <= 20 &&
          (event.damage === undefined || (Number.isFinite(event.damage) && event.damage >= 0)) &&
          (event.element === undefined || isDamageElement(event.element)) &&
          (event.affinity === undefined ||
            ELEMENT_AFFINITIES.some((affinity) => affinity === event.affinity))),
    )
  );
}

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

/** Validates untrusted save data (localStorage or an imported file) against a book. */
export function checkSave(book: BookDef, data: unknown): SaveCheck {
  const s = data as Partial<GameState> | null;
  if (!s || typeof s !== 'object' || s.format !== 1 || !s.scene || typeof s.scene !== 'object') {
    return { ok: false, reason: 'This is not a save file for this site.' };
  }
  if (s.bookSlug !== book.slug)
    return {
      ok: false,
      reason: `This save belongs to a different book ('${String(s.bookSlug)}').`,
    };
  const scene = s.scene as Scene;
  if (
    !Array.isArray(scene.choices) ||
    !Array.isArray(scene.checks) ||
    typeof scene.markdown !== 'string'
  ) {
    return { ok: false, reason: 'This save file is damaged.' };
  }
  const targets = [
    scene.passageId,
    ...scene.choices.map((c) => c.target),
    ...scene.checks.flatMap((c) => [c.success, c.failure]),
  ];
  const missing = targets.findIndex((t) => !hasPassage(book, t));
  if (missing !== -1) {
    return {
      ok: false,
      reason: `The book has changed and passage '${String(targets[missing])}' no longer exists.`,
    };
  }
  const updated = s.bookVersion !== book.version;
  if (
    s.runSeed !== undefined &&
    (typeof s.runSeed !== 'number' ||
      !Number.isSafeInteger(s.runSeed) ||
      s.runSeed < 0 ||
      s.runSeed > 0xffffffff)
  )
    return { ok: false, reason: 'This save has an invalid run seed.' };
  const npcIds = new Set(book.npcs?.map((npc) => npc.id));
  if (
    s.standing !== undefined &&
    (!validStanding(s.standing) ||
      (!updated && Object.keys(s.standing).some((id) => !npcIds.has(id))))
  )
    return { ok: false, reason: 'This save has damaged or incompatible NPC standing.' };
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
      return { ok: false, reason: 'This save has damaged or incompatible shop stock.' };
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
      return { ok: false, reason: 'This save has damaged or incompatible shop data.' };
  }
  let learning: SceneLearning | undefined;
  if (scene.learning !== undefined) {
    const saved = scene.learning;
    const interaction = passageLearning(book, scene.passageId);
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
      return { ok: false, reason: 'This save has damaged or incompatible learning data.' };
    learning = learningPrompt(interaction, saved.attempts);
  }
  const origin = book.origins?.find((entry) => entry.id === s.player?.origin);
  if (
    s.player?.origin !== undefined &&
    (typeof s.player.origin !== 'string' || (!origin && !updated))
  ) {
    return { ok: false, reason: 'This save has an invalid character origin.' };
  }
  const gear = book.items.find((item) => item.id === s.equipment && item.equip);
  const gearCount = gear ? (s.inventory?.[gear.id] ?? 0) : 0;
  const equipment = gear && Number.isSafeInteger(gearCount) && gearCount > 0 ? gear.id : undefined;
  if (s.equipment !== undefined && (typeof s.equipment !== 'string' || (!equipment && !updated))) {
    return { ok: false, reason: 'This save has invalid equipment.' };
  }
  let combat: CombatState | undefined;
  if (s.combat !== undefined) {
    const c = s.combat;
    const enemy = c && book.enemies.find((e) => e.id === c.enemy);
    let declared = undefined as Combat | undefined;
    walkNodes(book.passages[scene.passageId].body, (n) => {
      if (declared || n.kind !== 'combat' || n.combat.enemy !== c?.enemy) return;
      // Same book version: targets must match exactly. After a book update, adopt the current targets.
      if (
        updated ||
        (n.combat.victory === c.victory && n.combat.defeat === c.defeat && n.combat.flee === c.flee)
      )
        declared = n.combat;
    });
    if (
      !c ||
      !enemy ||
      !declared ||
      typeof c.hp !== 'number' ||
      !Number.isFinite(c.hp) ||
      c.hp <= 0 ||
      (!updated && c.hp > enemy.hp) ||
      !Number.isSafeInteger(c.round) ||
      c.round < 0 ||
      !Array.isArray(c.log) ||
      !c.log.every((line) => typeof line === 'string') ||
      (c.events !== undefined && !validCombatEvents(c.events)) ||
      typeof s.stats?.hp !== 'number' ||
      !Number.isFinite(s.stats.hp) ||
      s.stats.hp <= 0
    ) {
      return { ok: false, reason: 'This save has damaged or incompatible combat data.' };
    }
    const { victory, defeat, flee } = declared as Combat;
    combat = { ...structuredClone(c), victory, defeat, hp: Math.min(c.hp, enemy.hp) };
    if (c.statuses !== undefined && !validCombatStatuses(c.statuses))
      return { ok: false, reason: 'This save has damaged or incompatible combat status data.' };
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
        return { ok: false, reason: 'This save has damaged or incompatible enemy ability data.' };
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
    (!Array.isArray(scene.combatLog) || !scene.combatLog.every((line) => typeof line === 'string'))
  ) {
    return { ok: false, reason: 'This save has a damaged combat log.' };
  }
  const report = scene.combatReport;
  if (
    report !== undefined &&
    (!report ||
      !Number.isSafeInteger(report.rounds) ||
      report.rounds < 1 ||
      !validCombatEvents(report.events))
  ) {
    return { ok: false, reason: 'This save has a damaged combat report.' };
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
        typeof entry.text === 'string' &&
        JOURNAL_KINDS.has(entry.kind!),
    )
  ) {
    return { ok: false, reason: 'This save has a damaged journal.' };
  }
  const xp = legacy ? 0 : s.xp;
  const changedBook = s.bookVersion !== book.version;
  if (typeof xp !== 'number' || !Number.isSafeInteger(xp) || xp < 0) {
    return { ok: false, reason: 'This save has damaged or incompatible leveling data.' };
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
    return { ok: false, reason: 'This save has damaged passage evaluation data.' };
  }
  if (
    !updated &&
    Object.values(s.sceneContexts ?? {}).some((context) =>
      Object.keys(context.standing ?? {}).some((id) => !npcIds.has(id)),
    )
  )
    return { ok: false, reason: 'This save has incompatible NPC passage evaluation data.' };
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
    return { ok: false, reason: 'This save has damaged or incompatible leveling data.' };
  }
  if (combat) {
    const usage = combat.skillUses;
    const invalid = {
      ok: false,
      reason: 'This save has damaged or incompatible combat skill data.',
    } as const;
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
    visited: { ...(s.visited ?? {}) },
    player: {
      name: typeof s.player?.name === 'string' ? s.player.name : book.player.name,
      ...(origin ? { origin: origin.id } : {}),
    },
    ...(equipment ? { equipment } : {}),
    ...(s.shopStock !== undefined ? { shopStock: structuredClone(s.shopStock) } : {}),
    rng: typeof s.rng === 'number' ? s.rng >>> 0 : randomSeed(),
    ...(s.runSeed !== undefined ? { runSeed: s.runSeed } : {}),
    turn: typeof s.turn === 'number' ? s.turn : 0,
    sceneSeed,
    sceneDice: structuredClone((s.sceneDice ?? {}) as GameState['sceneDice']),
    sceneContexts: Object.fromEntries(
      Object.entries(s.sceneContexts ?? {}).map(([key, context]) => [
        key,
        { ...structuredClone(context), standing: migrateStanding(context.standing) },
      ]),
    ),
    scene: { ...structuredClone(scene), ...(learning ? { learning } : {}) },
    xp,
    level,
    statPoints,
    journal: journal.map(({ turn, passage, kind, text }) => ({ turn, passage, kind, text })),
    ...(combat ? { combat } : {}),
  };
  const warning = updated
    ? 'This book was updated after this save was made. You can keep playing, but some text may differ.'
    : undefined;
  return warning ? { ok: true, state, warning } : { ok: true, state };
}
