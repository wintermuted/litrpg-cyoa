import { parse as parseYaml } from 'yaml';
import { compileCatalog } from './catalog';
import { DEFAULT_PLAYER_NAME } from './compile';
import { compileCoverArtwork } from './cover';
import { checkSave, newGame } from './engine';
import {
  evaluate,
  FUNCTIONS,
  nameArg,
  parseExpr,
  readsAsDice,
  splitRef,
  toNum,
  truthy,
  type EvalContext,
} from './expr';
import { journalView } from './journal';
import { engineError, type EngineMessage } from './messages';
import { walkNodes } from './passage';
import { randomSeed } from './rng';
import {
  ID_RE,
  type AdventureRecord,
  type AdventureStatus,
  type BookDef,
  type CampaignAdventureDef,
  type CampaignCharacter,
  type CampaignCheckpoint,
  type CampaignCondition,
  type CampaignConsequence,
  type CampaignDef,
  type CampaignExport,
  type CampaignImport,
  type CampaignProgress,
  type CampaignSave,
  type ConsequencePart,
  type ExportRule,
  type Expr,
  type GameState,
  type Value,
} from './types';

/** Functions available in campaign conditions and imports (book functions are not). */
export const CAMPAIGN_FUNCTIONS = ['completed', 'closed', 'ending', 'min', 'max', 'abs'] as const;

const ARITY: Record<string, [number, number]> = {
  has: [1, 2],
  count: [1, 1],
  visited: [1, 1],
  min: [1, 99],
  max: [1, 99],
  abs: [1, 1],
  completed: [1, 1],
  closed: [1, 1],
  ending: [1, 1],
};

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const RESERVED_STATE = new Set<string>([
  'xp',
  'level',
  'true',
  'false',
  'and',
  'or',
  'not',
  'player',
  'stat',
  'stats',
  'flag',
  'flags',
  'item',
  'items',
  'visited',
  'npc',
  ...FUNCTIONS,
  ...CAMPAIGN_FUNCTIONS,
  ...UNSAFE_KEYS,
]);
const STATUSES = new Set<AdventureStatus>(['locked', 'available', 'completed', 'closed']);

/** A plain object from parsed YAML or save data, keyed by property name. */
type Obj = Record<string, unknown>;
/** Returns whether a value is a plain object, not `null` or an array. */
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Returns whether a value is text, a boolean or a finite number. */
const isValue = (v: unknown): v is Value =>
  typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v));
/** Returns whether a value is a non-negative safe integer. */
const isCount = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
/** Returns whether a value is an array of strings. */
const isTextList = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((entry) => typeof entry === 'string');

const NAME_FUNCTIONS = new Set(['has', 'count', 'visited', 'completed', 'closed', 'ending']);

/** Like `walkExpr`, but skips name arguments such as the `key` in `has(key)`. */
function walkRefs(e: Expr, fn: (e: Expr) => void): void {
  fn(e);
  if (e.kind === 'unary') walkRefs(e.arg, fn);
  else if (e.kind === 'binary') {
    walkRefs(e.left, fn);
    walkRefs(e.right, fn);
  } else if (e.kind === 'call')
    e.args.forEach((arg, i) => {
      if (i > 0 || !NAME_FUNCTIONS.has(e.name)) walkRefs(arg, fn);
    });
}

/** Returns an expression that always evaluates to a constant value. */
function literal(value: Value): Expr {
  return typeof value === 'number'
    ? { kind: 'num', value }
    : typeof value === 'boolean'
      ? { kind: 'bool', value }
      : { kind: 'str', value };
}

/** Returns the 32-bit FNV-1a hash of a string as 8 lowercase hex digits. */
function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Flags a book declares or sets in a passage. */
function bookFlags(book: BookDef): Set<string> {
  const stats = new Set(book.stats.map((stat) => stat.id));
  const items = new Set(book.items.map((item) => item.id));
  const flags = new Set(Object.keys(book.flags));
  for (const passage of Object.values(book.passages)) {
    walkNodes(passage.body, (node) => {
      if (node.kind !== 'effect' || node.effect.kind !== 'set') return;
      const [ns, key] = splitRef(node.effect.target);
      if (ns === 'flag' || (!ns && !stats.has(key) && !items.has(key))) flags.add(key);
    });
  }
  return flags;
}

/** The result of compiling a campaign. */
export interface CampaignCompileOutput {
  /** The compiled campaign. Left out when there are any errors. */
  campaign?: CampaignDef;
  /** Problems that stop the campaign from compiling, each prefixed with the file path. */
  errors: string[];
  /** Problems that don't stop the campaign from compiling, each prefixed with the file path. */
  warnings: string[];
}

/**
 * Compiles a `campaign.yaml` against already compiled books. Like `compileBook`, this is pure,
 * so the build, tests and future tools can share it.
 *
 * @param slug - The campaign's folder name under `campaigns/`.
 * @param yamlText - The contents of `campaign.yaml`.
 * @param books - The compiled books that adventures may refer to by slug.
 */
export function compileCampaign(
  slug: string,
  yamlText: string,
  books: BookDef[],
): CampaignCompileOutput {
  const errors: string[] = [];
  const warnings: string[] = [];
  const where = `campaigns/${slug}/campaign.yaml`;
  const err = (msg: string) => errors.push(`${where}: ${msg}`);
  const warn = (msg: string) => warnings.push(`${where}: ${msg}`);

  let raw: unknown;
  try {
    raw = parseYaml(yamlText);
  } catch (e) {
    err(`Invalid YAML: ${(e as Error).message}`);
    return { errors, warnings };
  }
  if (!isObj(raw)) {
    err('Expected a mapping of campaign settings');
    return { errors, warnings };
  }
  const meta = raw;
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug))
    err('Campaign folder names must use lowercase letters, digits and dashes');

  const text = (value: unknown, key: string, required = false): string => {
    if (value === undefined || value === null) {
      if (required) err(`Missing '${key}'`);
      return '';
    }
    if (typeof value !== 'string') {
      err(`'${key}' must be text`);
      return '';
    }
    return value;
  };
  const mapping = (value: unknown, key: string): Obj => {
    if (value === undefined || value === null) return {};
    if (!isObj(value)) {
      err(`'${key}' must be a mapping`);
      return {};
    }
    return value;
  };
  const list = (value: unknown, key: string): string[] => {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value) || !value.every((entry) => typeof entry === 'string')) {
      err(`'${key}' must be a list of ids`);
      return [];
    }
    return value;
  };

  const title = text(meta.title, 'title', true);
  const author = text(meta.author, 'author');
  const description = text(meta.description, 'description');
  const catalog = compileCatalog(meta.catalog, err);
  const coverRaw = mapping(meta.cover, 'cover');
  const artwork = compileCoverArtwork(coverRaw.artwork, err);
  const cover = {
    emoji: typeof coverRaw.emoji === 'string' ? coverRaw.emoji : '🗺️',
    color: typeof coverRaw.color === 'string' ? coverRaw.color : '#3a3f58',
  };

  const state: Record<string, Value> = {};
  for (const [id, value] of Object.entries(mapping(meta.state, 'state'))) {
    if (!ID_RE.test(id) || RESERVED_STATE.has(id)) err(`Invalid campaign state id '${id}'`);
    else if (readsAsDice(id))
      err(`'${id}' reads as a dice roll and can't be used as a campaign state id`);
    else if (!isValue(value)) err(`Campaign state '${id}' must be true/false, a number or text`);
    else state[id] = value;
  }

  const bySlug = new Map(books.map((book) => [book.slug, book]));
  const rawAdventures = mapping(meta.adventures, 'adventures');
  const adventureBook = new Map<string, BookDef>();
  for (const [id, def] of Object.entries(rawAdventures)) {
    if (!ID_RE.test(id) || UNSAFE_KEYS.has(id) || !isObj(def) || typeof def.book !== 'string') {
      err(`Adventure '${id}' needs a valid id and a 'book'`);
      continue;
    }
    const book = bySlug.get(def.book);
    if (!book) err(`Adventure '${id}' uses unknown book '${def.book}'`);
    else adventureBook.set(id, book);
  }
  if (!Object.keys(rawAdventures).length) err('Add at least one adventure');
  const adventureIds = new Set(Object.keys(rawAdventures));
  const campaignBooks = [...new Set(adventureBook.values())];

  const start = typeof meta.start === 'string' ? [meta.start] : list(meta.start, 'start');
  if (!start.length) err("'start' must name at least one adventure");
  for (const id of start) if (!adventureIds.has(id)) err(`Start adventure '${id}' does not exist`);

  const characterRaw = mapping(meta.character, 'character');
  const sharedStats = list(characterRaw.stats, 'character.stats');
  const sharedItems = list(characterRaw.items, 'character.items');
  for (const book of campaignBooks) {
    for (const id of sharedStats)
      if (!book.stats.some((stat) => stat.id === id))
        err(`Shared stat '${id}' is missing from book '${book.slug}'`);
    for (const id of sharedItems)
      if (!book.items.some((item) => item.id === id))
        err(`Shared item '${id}' is missing from book '${book.slug}'`);
  }
  const levelings = campaignBooks.map(({ leveling }) =>
    leveling ? JSON.stringify([leveling.thresholds, leveling.pointsPerLevel]) : null,
  );
  const leveling =
    campaignBooks.length > 0 &&
    !!campaignBooks[0].leveling &&
    levelings.every((lv) => lv === levelings[0]);
  if (!leveling && campaignBooks.some((book) => book.leveling))
    warn('XP and levels are not carried over because adventure books have different leveling');
  const origins = campaignBooks.length
    ? (campaignBooks[0].origins ?? [])
        .map((origin) => origin.id)
        .filter((id) =>
          campaignBooks.every((book) => book.origins?.some((origin) => origin.id === id)),
        )
    : [];
  if (!origins.length && campaignBooks.some((book) => book.origins?.length))
    warn('No origin is declared by every adventure book, so the campaign has no origin choice');

  const playerRaw = mapping(meta.player, 'player');
  const firstBook = start[0] ? adventureBook.get(start[0]) : undefined;
  const player = {
    name:
      typeof playerRaw.name === 'string'
        ? playerRaw.name
        : (firstBook?.player.name ?? DEFAULT_PLAYER_NAME),
  };

  const campaignExpr = (source: unknown, label: string): CampaignCondition | undefined => {
    if (typeof source !== 'string') {
      err(`${label} must be an expression`);
      return undefined;
    }
    let expr: Expr;
    try {
      expr = parseExpr(source, CAMPAIGN_FUNCTIONS);
    } catch (e) {
      err(`${label}: ${(e as Error).message}`);
      return undefined;
    }
    walkRefs(expr, (e) => {
      if (e.kind === 'ident') {
        const [ns, key] = splitRef(e.name);
        if (ns === 'player') {
          if (key !== 'name' && key !== 'origin')
            err(`${label}: unknown reference '${e.name}' (use player.name or player.origin)`);
        } else if (ns !== undefined || !Object.hasOwn(state, key))
          err(`${label}: unknown campaign state '${e.name}'`);
      } else if (e.kind === 'dice') err(`${label}: dice rolls are not allowed in campaigns`);
      else if (e.kind === 'call') {
        const [lo, hi] = ARITY[e.name];
        if (e.args.length < lo || e.args.length > hi)
          err(`${label}: ${e.name}() takes ${lo === hi ? lo : `${lo}-${hi}`} argument(s)`);
        if (['completed', 'closed', 'ending'].includes(e.name)) {
          const name = nameArg(e.args[0]);
          if (!name || !adventureIds.has(name))
            err(`${label}: ${e.name}() needs an adventure id, not '${name ?? '?'}'`);
        }
      }
    });
    return { expr, source };
  };

  const flagCache = new Map<BookDef, Set<string>>();
  const bookExpr = (book: BookDef, source: string, label: string): Expr | undefined => {
    let expr: Expr;
    try {
      expr = parseExpr(source);
    } catch (e) {
      err(`${label}: ${(e as Error).message}`);
      return undefined;
    }
    if (!flagCache.has(book)) flagCache.set(book, bookFlags(book));
    const flags = flagCache.get(book)!;
    const stat = (id: string) => book.stats.some((entry) => entry.id === id);
    const item = (id: string) => book.items.some((entry) => entry.id === id);
    walkRefs(expr, (e) => {
      if (e.kind === 'dice') err(`${label}: dice rolls are not allowed in campaigns`);
      else if (e.kind === 'ident') {
        const [ns, key] = splitRef(e.name);
        const known =
          ns === undefined
            ? key === 'xp' || key === 'level' || stat(key) || item(key) || flags.has(key)
            : ns === 'stat'
              ? stat(key)
              : ns === 'item'
                ? item(key)
                : ns === 'flag'
                  ? flags.has(key)
                  : ns === 'visited'
                    ? Object.hasOwn(book.passages, key)
                    : ns === 'npc'
                      ? !!book.npcs?.some((npc) => npc.id === key)
                      : ns === 'player' && (key === 'name' || key === 'origin');
        if (!known) err(`${label}: unknown reference '${e.name}' in book '${book.slug}'`);
      } else if (e.kind === 'call') {
        const [lo, hi] = ARITY[e.name];
        if (e.args.length < lo || e.args.length > hi)
          err(`${label}: ${e.name}() takes ${lo === hi ? lo : `${lo}-${hi}`} argument(s)`);
        if (e.name === 'has' || e.name === 'count' || e.name === 'visited') {
          const name = nameArg(e.args[0]);
          const known =
            name !== undefined &&
            (e.name === 'visited' ? Object.hasOwn(book.passages, name) : item(name));
          if (!known) err(`${label}: unknown ${e.name === 'visited' ? 'passage' : 'item'}`);
        }
      }
    });
    return expr;
  };

  const exported = new Set<string>();
  const adventures: CampaignAdventureDef[] = [];
  for (const [id, def] of Object.entries(rawAdventures)) {
    const book = adventureBook.get(id);
    if (!book || !isObj(def)) continue;
    const label = `adventures.${id}`;
    const adventure: CampaignAdventureDef = { id, book: book.slug, exports: [], imports: [] };
    if (def.available !== undefined) {
      adventure.available = campaignExpr(def.available, `${label}.available`);
      if (start.includes(id)) warn(`${label}.available is ignored for start adventures`);
    } else if (!start.includes(id)) warn(`Adventure '${id}' can never become available`);
    if (def.closed !== undefined) adventure.closed = campaignExpr(def.closed, `${label}.closed`);
    for (const key of ['lockedText', 'closedText'] as const) {
      const value = text(def[key], `${label}.${key}`);
      if (value) adventure[key] = value;
    }
    if (def.hidden !== undefined) {
      if (typeof def.hidden !== 'boolean') err(`${label}.hidden must be true or false`);
      else if (def.hidden) adventure.hidden = true;
    }

    for (const [target, rawRules] of Object.entries(mapping(def.exports, `${label}.exports`))) {
      const exportLabel = `${label}.exports.${target}`;
      if (!Object.hasOwn(state, target)) {
        err(`${exportLabel}: '${target}' is not declared under campaign state`);
        continue;
      }
      exported.add(target);
      const entries: unknown[] = Array.isArray(rawRules) ? rawRules : [rawRules];
      const rules: ExportRule[] = [];
      entries.forEach((entry, index) => {
        const ruleLabel = `${exportLabel}[${index}]`;
        const rule: Obj | undefined =
          typeof entry === 'string' ? { expr: entry } : isObj(entry) ? entry : undefined;
        if (!rule || (rule.value === undefined) === (rule.expr === undefined)) {
          err(`${ruleLabel} needs exactly one of 'value' or 'expr'`);
          return;
        }
        if (rule.if !== undefined && typeof rule.if !== 'string') {
          err(`${ruleLabel}.if must be an expression`);
          return;
        }
        let value: Expr | undefined;
        let valueSource: string;
        if (rule.value !== undefined) {
          if (!isValue(rule.value)) {
            err(`${ruleLabel}.value must be true/false, a number or text`);
            return;
          }
          value = literal(rule.value);
          valueSource = JSON.stringify(rule.value);
        } else if (typeof rule.expr !== 'string') {
          err(`${ruleLabel}.expr must be an expression`);
          return;
        } else {
          value = bookExpr(book, rule.expr, ruleLabel);
          valueSource = rule.expr;
        }
        const cond = rule.if === undefined ? undefined : bookExpr(book, rule.if, `${ruleLabel}.if`);
        if (!value || (rule.if !== undefined && !cond)) return;
        rules.push({
          value,
          valueSource,
          ...(cond ? { cond, condSource: rule.if as string } : {}),
        });
      });
      if (rules.length) adventure.exports.push({ target, rules } satisfies CampaignExport);
    }

    const flags = bookFlags(book);
    for (const [target, source] of Object.entries(mapping(def.imports, `${label}.imports`))) {
      const importLabel = `${label}.imports.${target}`;
      const [ns, key] = splitRef(target);
      const stat = book.stats.some((entry) => entry.id === key);
      const item = book.items.some((entry) => entry.id === key);
      const ok =
        ns === 'npc'
          ? !!book.npcs?.some((npc) => npc.id === key)
          : ns === 'stat'
            ? stat
            : ns === 'item'
              ? item
              : ns === 'flag'
                ? Object.hasOwn(book.flags, key)
                : ns === undefined && (stat || item || Object.hasOwn(book.flags, key));
      if (!ok) {
        err(
          `${importLabel}: '${target}' is not a stat, item, declared flag or NPC of book '${book.slug}'` +
            (flags.has(key) ? ' (declare the flag under flags in book.yaml)' : ''),
        );
        continue;
      }
      const parsed = isValue(source)
        ? typeof source === 'string'
          ? campaignExpr(source, importLabel)
          : { expr: literal(source), source: JSON.stringify(source) }
        : campaignExpr(source, importLabel);
      if (parsed) adventure.imports.push({ target, ...parsed } satisfies CampaignImport);
    }
    adventures.push(adventure);
  }
  for (const key of Object.keys(state))
    if (!exported.has(key)) warn(`Campaign state '${key}' is never exported by an adventure`);

  const consequences: CampaignConsequence[] = [];
  const rawConsequences = meta.consequences ?? [];
  if (!Array.isArray(rawConsequences)) err("'consequences' must be a list");
  else
    rawConsequences.forEach((entry, index) => {
      const label = `consequences[${index}]`;
      if (!isObj(entry)) {
        err(`${label} must be a mapping with 'text' and an optional 'if'`);
        return;
      }
      for (const key of Object.keys(entry))
        if (key !== 'if' && key !== 'text') err(`${label}: unknown key '${key}'`);
      if (typeof entry.text !== 'string' || !entry.text.trim()) {
        err(`${label}.text must be non-empty text`);
        return;
      }
      const cond = entry.if === undefined ? undefined : campaignExpr(entry.if, `${label}.if`);
      const parts: ConsequencePart[] = [];
      const source = entry.text;
      let ok = entry.if === undefined || !!cond;
      let i = 0;
      while (i < source.length) {
        const open = source.indexOf('{{', i);
        if (open < 0) {
          parts.push({ text: source.slice(i) });
          break;
        }
        if (open > i) parts.push({ text: source.slice(i, open) });
        const close = source.indexOf('}}', open + 2);
        if (close < 0) {
          err(`${label}.text: unclosed interpolation: missing "}}"`);
          ok = false;
          break;
        }
        const parsed = campaignExpr(source.slice(open + 2, close).trim(), `${label}.text`);
        if (parsed) parts.push(parsed);
        else ok = false;
        i = close + 2;
      }
      if (ok) consequences.push({ ...(cond ? { if: cond } : {}), text: source, parts });
    });

  if (errors.length) return { errors, warnings };
  const content = {
    slug,
    title,
    author,
    description,
    cover,
    start,
    player,
    character: { stats: sharedStats, items: sharedItems, leveling },
    origins,
    state,
    adventures,
  };
  // Consequences, catalog metadata, and cover artwork don't invalidate saves.
  const version = hash(
    JSON.stringify([content, campaignBooks.map((book) => [book.slug, book.version])]),
  );
  return {
    campaign: {
      ...content,
      cover: artwork ? { ...cover, artwork } : cover,
      consequences,
      ...(catalog ? { catalog } : {}),
      version,
    },
    errors,
    warnings,
  };
}

/**
 * Returns a campaign adventure and the book it plays.
 *
 * @throws `EngineError` if the adventure or its book doesn't exist.
 */
function adventureOf(campaign: CampaignDef, books: BookDef[], id: string) {
  const adventure = campaign.adventures.find((entry) => entry.id === id);
  const book = adventure && books.find((entry) => entry.slug === adventure.book);
  if (!adventure || !book)
    throw engineError('errors.unknownAdventure', `Unknown adventure '${id}'`, { adventure: id });
  return { adventure, book };
}

/** Evaluation context for campaign conditions and imports. */
function campaignContext(progress: CampaignProgress): EvalContext {
  const record = (args: Expr[]): AdventureRecord | undefined => {
    const id = nameArg(args[0]);
    return id !== undefined && Object.hasOwn(progress.adventures, id)
      ? progress.adventures[id]
      : undefined;
  };
  return {
    book: { items: [], npcs: [] },
    state: {
      stats: {},
      inventory: {},
      visited: {},
      flags: progress.state,
      player: {
        name: progress.character.name,
        ...(progress.character.origin ? { origin: progress.character.origin } : {}),
      },
    },
    functions: {
      completed: (args) => record(args)?.status === 'completed',
      closed: (args) => record(args)?.status === 'closed',
      ending: (args) => record(args)?.ending ?? '',
    },
  };
}

/** Evaluates a campaign condition or import against campaign progress. */
export function evaluateCampaign(expr: Expr, progress: CampaignProgress): Value {
  return evaluate(expr, campaignContext(progress));
}

/**
 * Renders active consequences, or only newly active or changed entries given prior progress.
 *
 * @param campaign - The campaign whose consequences to render.
 * @param progress - The progress to evaluate the consequences against.
 * @param previous - Earlier progress. When given, consequences that were already active there
 *   with the same text are left out. Defaults to returning every active consequence.
 * @returns The rendered text of each consequence, in the order the campaign declares them.
 */
export function campaignConsequences(
  campaign: CampaignDef,
  progress: CampaignProgress,
  previous?: CampaignProgress,
): string[] {
  const after = campaignContext(progress);
  const before = previous && campaignContext(previous);
  const active = (entry: CampaignConsequence, ctx: EvalContext) =>
    !entry.if || truthy(evaluate(entry.if.expr, ctx));
  const render = (entry: CampaignConsequence, ctx: EvalContext) =>
    entry.parts
      .map((part) => ('text' in part ? part.text : String(evaluate(part.expr, ctx))))
      .join('');
  return campaign.consequences.flatMap((entry) => {
    if (!active(entry, after)) return [];
    const line = render(entry, after);
    return before && active(entry, before) && render(entry, before) === line ? [] : [line];
  });
}

/**
 * Recomputes locked and available adventures. Completed and closed adventures never change.
 * Conditions can depend on each other through `completed()` and `closed()`, so this repeats
 * until nothing changes.
 *
 * @returns A copy of `progress` with updated adventure statuses. `progress` is not changed.
 */
export function updateStatuses(
  campaign: CampaignDef,
  progress: CampaignProgress,
): CampaignProgress {
  const adventures: Record<string, AdventureRecord> = structuredClone(progress.adventures);
  const current = { ...progress, adventures };
  for (let pass = 0; pass <= campaign.adventures.length; pass++) {
    let changed = false;
    for (const adventure of campaign.adventures) {
      const previous = adventures[adventure.id];
      if (previous?.status === 'completed' || previous?.status === 'closed') continue;
      const status: AdventureStatus =
        adventure.closed && truthy(evaluateCampaign(adventure.closed.expr, current))
          ? 'closed'
          : campaign.start.includes(adventure.id) ||
              (adventure.available && truthy(evaluateCampaign(adventure.available.expr, current)))
            ? 'available'
            : 'locked';
      if (previous?.status !== status) {
        adventures[adventure.id] = { status };
        changed = true;
      }
    }
    if (!changed) break;
  }
  return current;
}

/**
 * Returns the shared character a new campaign starts with, using the first start adventure's
 * book and, if given, an origin's stats and inventory.
 */
function defaultCharacter(
  campaign: CampaignDef,
  books: BookDef[],
  origin?: string,
): CampaignCharacter {
  const { book } = adventureOf(campaign, books, campaign.start[0]);
  const bookOrigin = book.origins?.find((entry) => entry.id === origin);
  return {
    name: campaign.player.name,
    ...(origin !== undefined ? { origin } : {}),
    stats: Object.fromEntries(
      campaign.character.stats.map((id) => [
        id,
        bookOrigin?.stats[id] ?? book.stats.find((stat) => stat.id === id)?.default ?? 0,
      ]),
    ),
    inventory: Object.fromEntries(
      campaign.character.items.map((id) => [
        id,
        bookOrigin?.inventory[id] ?? book.inventory[id] ?? 0,
      ]),
    ),
    xp: 0,
    level: 1,
    statPoints: 0,
  };
}

/** Returns a deep copy of only the progress fields of a save, without checkpoints. */
function progressOf(save: CampaignProgress): CampaignProgress {
  return structuredClone({
    character: save.character,
    state: save.state,
    adventures: save.adventures,
  });
}

/** Returns a campaign save with no adventure in progress. */
function withProgress(
  campaign: CampaignDef,
  progress: CampaignProgress,
  checkpoints: CampaignCheckpoint[],
): CampaignSave {
  return {
    format: 1,
    campaignSlug: campaign.slug,
    campaignVersion: campaign.version,
    ...progress,
    checkpoints,
  };
}

/**
 * Starts a fresh campaign. The shared character starts from the first start adventure's book.
 *
 * @throws `EngineError` if `origin` is not one of the campaign's origins.
 */
export function newCampaign(
  campaign: CampaignDef,
  books: BookDef[],
  origin?: string,
): CampaignSave {
  if (origin !== undefined && !campaign.origins.includes(origin))
    throw engineError('errors.unknownOrigin', `Unknown origin '${origin}'`, { origin });
  const progress = updateStatuses(campaign, {
    character: defaultCharacter(campaign, books, origin),
    state: structuredClone(campaign.state),
    adventures: {},
  });
  return withProgress(campaign, progress, []);
}

/** Limits a stat value to the stat's `min` and `max` in a book, where they are set. */
function clampStat(book: BookDef, id: string, value: number): number {
  const stat = book.stats.find((entry) => entry.id === id);
  let next = value;
  if (stat?.min !== undefined) next = Math.max(stat.min, next);
  if (stat?.max !== undefined) next = Math.min(stat.max, next);
  return next;
}

/**
 * Writes an imported campaign value into a new game state.
 *
 * NPC standings are truncated to whole numbers, stats are clamped to their range, item
 * counts are rounded down and floored at `0`, and anything else is set as a flag.
 *
 * @param book - The book the game plays.
 * @param state - The game state to update in place.
 * @param target - The import target, such as `stat.hp`, `item.key`, `npc.mira` or a flag id.
 * @param value - The value to write.
 * @throws `EngineError` if an NPC standing is not a safe integer.
 */
function applyImport(book: BookDef, state: GameState, target: string, value: Value): void {
  const [ns, key] = splitRef(target);
  if (ns === 'npc') {
    const standing = Math.trunc(toNum(value));
    if (!Number.isSafeInteger(standing))
      throw engineError('errors.invalidCampaignStanding', `Invalid standing for '${target}'`, {
        npc: target,
      });
    state.standing ??= {};
    state.standing[key] = standing;
  } else if (ns === 'stat' || (!ns && book.stats.some((stat) => stat.id === key)))
    state.stats[key] = clampStat(book, key, toNum(value));
  else if (ns === 'item' || (!ns && book.items.some((item) => item.id === key)))
    state.inventory[key] = Math.max(0, Math.floor(toNum(value)));
  else state.flags[key] = value;
}

/**
 * Begins an available adventure with the shared character and imports applied.
 *
 * @param campaign - The campaign being played.
 * @param books - The compiled books the campaign's adventures use.
 * @param save - The campaign save. It is not changed.
 * @param id - The id of the adventure to start.
 * @param seed - The adventure's random seed. Defaults to a new random seed.
 * @throws `EngineError` if another adventure is already in progress.
 * @throws `EngineError` if the adventure is not available.
 */
export function startAdventure(
  campaign: CampaignDef,
  books: BookDef[],
  save: CampaignSave,
  id: string,
  seed: number = randomSeed(),
): CampaignSave {
  if (save.current)
    throw engineError(
      'errors.adventureInProgress',
      'Finish or abandon the current adventure first',
    );
  if (save.adventures[id]?.status !== 'available')
    throw engineError('errors.adventureUnavailable', 'That adventure is not available');
  const { adventure, book } = adventureOf(campaign, books, id);
  const imports = adventure.imports.map(
    (entry) => [entry.target, evaluateCampaign(entry.expr, save)] as const,
  );
  const { character } = save;
  const game = newGame(book, seed, character.origin, (state) => {
    state.player = { ...state.player, name: character.name };
    for (const stat of campaign.character.stats)
      state.stats[stat] = clampStat(book, stat, character.stats[stat] ?? state.stats[stat]);
    for (const item of campaign.character.items)
      state.inventory[item] = character.inventory[item] ?? 0;
    const gear = character.equipment;
    if (
      gear &&
      campaign.character.items.includes(gear) &&
      book.items.some((item) => item.id === gear && item.equip) &&
      state.inventory[gear] > 0
    )
      state.equipment = gear;
    if (campaign.character.leveling) {
      state.xp = character.xp;
      state.level = character.level;
      state.statPoints = character.statPoints;
    }
    for (const [target, value] of imports) applyImport(book, state, target, value);
  });
  return { ...structuredClone(save), current: { adventure: id, game } };
}

/**
 * Replaces the in-progress adventure's game state (after a move, undo or load).
 *
 * @throws `EngineError` if no adventure is in progress.
 */
export function updateAdventure(save: CampaignSave, game: GameState): CampaignSave {
  if (!save.current) throw engineError('errors.noAdventure', 'No adventure is in progress');
  return { ...save, current: { ...save.current, game } };
}

/**
 * Records the ending of the current adventure: evaluates exports, carries the shared
 * character back, saves a checkpoint and recomputes which adventures are available.
 *
 * @throws `EngineError` if no adventure is in progress.
 * @throws `EngineError` if the adventure hasn't reached an ending, or is still in combat.
 */
export function commitAdventure(
  campaign: CampaignDef,
  books: BookDef[],
  save: CampaignSave,
): CampaignSave {
  const current = save.current;
  if (!current) throw engineError('errors.noAdventure', 'No adventure is in progress');
  const { game } = current;
  if (!game.scene.ending || game.combat)
    throw engineError('errors.adventureNotEnded', 'The adventure has not ended yet');
  const { adventure, book } = adventureOf(campaign, books, current.adventure);
  const ctx: EvalContext = { book, state: game };
  const state = { ...save.state };
  for (const entry of adventure.exports) {
    const rule = entry.rules.find(
      (candidate) => !candidate.cond || truthy(evaluate(candidate.cond, ctx)),
    );
    if (rule) state[entry.target] = evaluate(rule.value, ctx);
  }
  const shared = campaign.character;
  const character: CampaignCharacter = {
    ...structuredClone(save.character),
    stats: Object.fromEntries(shared.stats.map((id) => [id, game.stats[id] ?? 0])),
    inventory: Object.fromEntries(shared.items.map((id) => [id, game.inventory[id] ?? 0])),
  };
  if (game.equipment && shared.items.includes(game.equipment)) character.equipment = game.equipment;
  else delete character.equipment;
  if (shared.leveling) {
    character.xp = game.xp;
    character.level = game.level;
    character.statPoints = game.statPoints;
  }
  const journal = journalView(book, game);
  const importedNpcs = new Set(
    adventure.imports
      .map(({ target }) => splitRef(target))
      .filter(([ns]) => ns === 'npc')
      .map(([, id]) => id),
  );
  const codex = {
    lore: [...journal.discoveries, ...journal.decisions].map(({ text }) => text),
    npcs: journal.npcs
      .filter(
        ({ id }) =>
          !importedNpcs.has(id) ||
          game.introducedNpcs?.includes(id) ||
          book.npcs?.some((npc) => npc.id === id && npc.standing !== undefined),
      )
      .map(({ name }) => name),
  };
  const progress = updateStatuses(campaign, {
    character,
    state,
    adventures: {
      ...save.adventures,
      [current.adventure]: { status: 'completed', ending: game.scene.passageId, codex },
    },
  });
  return withProgress(campaign, progress, [
    ...save.checkpoints,
    { adventure: current.adventure, progress: progressOf(save) },
  ]);
}

/** Discards the in-progress adventure; campaign progress is unchanged. */
export function abandonAdventure(save: CampaignSave): CampaignSave {
  const next = { ...save };
  delete next.current;
  return next;
}

/**
 * Restores the campaign to just before the checkpoint's adventure, discarding later progress.
 *
 * @param campaign - The campaign being played.
 * @param save - The campaign save. It is not changed.
 * @param index - The 0-based index of the checkpoint in `save.checkpoints`. That checkpoint
 *   and every later one are removed.
 * @throws `EngineError` if there is no checkpoint at `index`.
 */
export function rewindCampaign(
  campaign: CampaignDef,
  save: CampaignSave,
  index: number,
): CampaignSave {
  const checkpoint = save.checkpoints[index];
  if (!checkpoint)
    throw engineError('errors.checkpointUnavailable', 'That checkpoint is not available');
  return withProgress(
    campaign,
    updateStatuses(campaign, structuredClone(checkpoint.progress)),
    save.checkpoints.slice(0, index),
  );
}

/** True when no adventure can be played or is in progress. */
export function campaignFinished(save: CampaignSave): boolean {
  return (
    !save.current && !Object.values(save.adventures).some((entry) => entry.status === 'available')
  );
}

/**
 * The result of checking campaign save data: the restored save, with any `warnings` to show the
 * player in order, or the `reason` it couldn't be restored.
 */
export type CampaignSaveCheck =
  | { ok: true; save: CampaignSave; warnings?: EngineMessage[] }
  | { ok: false; reason: EngineMessage };

/**
 * Validates untrusted campaign progress and fills it in to match the current campaign.
 *
 * Missing shared stats, items and campaign state take their default values, entries the
 * campaign no longer declares are dropped, and adventure statuses are recomputed.
 *
 * @returns The restored progress, or `undefined` if the data is damaged.
 */
function checkProgress(
  campaign: CampaignDef,
  books: BookDef[],
  raw: unknown,
): CampaignProgress | undefined {
  if (!isObj(raw) || !isObj(raw.character) || !isObj(raw.state) || !isObj(raw.adventures))
    return undefined;
  const c = raw.character;
  if (
    typeof c.name !== 'string' ||
    (c.origin !== undefined &&
      (typeof c.origin !== 'string' || !campaign.origins.includes(c.origin))) ||
    !isObj(c.stats) ||
    !Object.values(c.stats).every((n) => typeof n === 'number' && Number.isFinite(n)) ||
    !isObj(c.inventory) ||
    !Object.values(c.inventory).every(isCount) ||
    (c.equipment !== undefined && typeof c.equipment !== 'string') ||
    !isCount(c.xp) ||
    !isCount(c.level) ||
    c.level < 1 ||
    !isCount(c.statPoints) ||
    !Object.values(raw.state).every(isValue) ||
    !Object.values(raw.adventures).every(
      (entry) =>
        isObj(entry) &&
        STATUSES.has(entry.status as AdventureStatus) &&
        (entry.ending === undefined || typeof entry.ending === 'string') &&
        (entry.codex === undefined ||
          (entry.status === 'completed' &&
            isObj(entry.codex) &&
            isTextList(entry.codex.lore) &&
            isTextList(entry.codex.npcs))),
    )
  )
    return undefined;
  const base = defaultCharacter(campaign, books, c.origin as string | undefined);
  const stats = c.stats as Record<string, number>;
  const inventory = c.inventory as Record<string, number>;
  const character: CampaignCharacter = {
    ...base,
    name: c.name,
    stats: Object.fromEntries(
      Object.entries(base.stats).map(([id, value]) => [
        id,
        Object.hasOwn(stats, id) ? stats[id] : value,
      ]),
    ),
    inventory: Object.fromEntries(
      Object.entries(base.inventory).map(([id, value]) => [
        id,
        Object.hasOwn(inventory, id) ? inventory[id] : value,
      ]),
    ),
    xp: c.xp,
    level: c.level,
    statPoints: c.statPoints,
  };
  const gear = c.equipment;
  if (
    typeof gear === 'string' &&
    campaign.character.items.includes(gear) &&
    character.inventory[gear] > 0
  )
    character.equipment = gear;
  const savedState = raw.state as Record<string, Value>;
  const state = Object.fromEntries(
    Object.entries(campaign.state).map(([id, value]) => [
      id,
      Object.hasOwn(savedState, id) ? savedState[id] : value,
    ]),
  );
  const savedAdventures = raw.adventures as Record<string, AdventureRecord>;
  const adventures: Record<string, AdventureRecord> = {};
  for (const adventure of campaign.adventures) {
    const entry = Object.hasOwn(savedAdventures, adventure.id)
      ? savedAdventures[adventure.id]
      : undefined;
    if (entry)
      adventures[adventure.id] = {
        status: entry.status,
        ...(entry.ending !== undefined ? { ending: entry.ending } : {}),
        ...(entry.codex
          ? { codex: { lore: [...entry.codex.lore], npcs: [...entry.codex.npcs] } }
          : {}),
      };
  }
  return updateStatuses(campaign, { character, state, adventures });
}

/** Validates untrusted campaign save data against the current campaign and its books. */
export function checkCampaignSave(
  campaign: CampaignDef,
  books: BookDef[],
  data: unknown,
): CampaignSaveCheck {
  if (!isObj(data) || data.format !== 1)
    return { ok: false, reason: { key: 'campaignSave.notASave' } };
  if (data.campaignSlug !== campaign.slug)
    return {
      ok: false,
      reason: {
        key: 'campaignSave.differentCampaign',
        params: { campaign: String(data.campaignSlug) },
      },
    };
  const progress = checkProgress(campaign, books, data);
  if (!progress) return { ok: false, reason: { key: 'campaignSave.damaged' } };
  if (!Array.isArray(data.checkpoints))
    return { ok: false, reason: { key: 'campaignSave.damaged' } };
  const known = new Set(campaign.adventures.map((entry) => entry.id));
  const checkpoints: CampaignCheckpoint[] = [];
  for (const entry of data.checkpoints as unknown[]) {
    const checkpointProgress = isObj(entry)
      ? checkProgress(campaign, books, entry.progress)
      : undefined;
    if (!isObj(entry) || typeof entry.adventure !== 'string' || !checkpointProgress)
      return { ok: false, reason: { key: 'campaignSave.damagedCheckpoint' } };
    // Checkpoints for adventures removed from an updated campaign can no longer be replayed.
    if (known.has(entry.adventure))
      checkpoints.push({ adventure: entry.adventure, progress: checkpointProgress });
  }
  const notices: EngineMessage[] = [];
  if (data.campaignVersion !== campaign.version) notices.push({ key: 'campaignSave.updated' });
  const save = withProgress(campaign, progress, checkpoints);
  if (data.current !== undefined) {
    const current = data.current;
    const id = isObj(current) && typeof current.adventure === 'string' ? current.adventure : '';
    const adventure = campaign.adventures.find((entry) => entry.id === id);
    const book = adventure && books.find((entry) => entry.slug === adventure.book);
    const game = book && isObj(current) ? checkSave(book, current.game) : undefined;
    if (game?.ok && save.adventures[id]?.status === 'available') {
      save.current = { adventure: id, game: game.state };
      if (game.warning) notices.push(game.warning);
    } else
      notices.push(
        game && !game.ok
          ? { key: 'campaignSave.adventureNotRestoredReason', params: { reason: game.reason } }
          : { key: 'campaignSave.adventureNotRestored' },
      );
  }
  return { ok: true, save, ...(notices.length ? { warnings: notices } : {}) };
}
