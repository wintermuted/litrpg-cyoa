import { engineError, EngineError, type EngineMessage } from './messages';
import { createRng, type Rng } from './rng';
import { npcStanding } from './standing';
import {
  DEFAULT_KIDS_SKILL_LEVEL,
  type BinOp,
  type BookDef,
  type DiceRoll,
  type Expr,
  type GameState,
  type Value,
} from './types';

/**
 * A small, sandboxed expression language. It is tokenized and parsed by hand and
 * evaluated against game state; nothing is ever passed to `eval`.
 */

/**
 * A syntax error in an expression. Its key names the problem, and its {@link
 * ExprError.engineMessage} wraps that in an `expr.at` message with the expression and column, so
 * the reader can show it in the author's language. `message` is English, for developers and logs.
 */
export class ExprError extends EngineError {
  /** The full expression text. */
  readonly source: string;
  /** The 1-based column of the problem. */
  readonly column: number;

  /**
   * Creates an error for a problem at a position in an expression.
   *
   * @param problem - The key and values of the problem, without the location.
   * @param english - What went wrong in English, without the location.
   * @param source - The full expression text, quoted in the message.
   * @param pos - The 0-based character offset of the problem. The message shows it 1-based.
   */
  constructor(problem: EngineMessage, english: string, source: string, pos: number) {
    super(problem, `${english} in "${source}" (column ${pos + 1})`);
    this.name = 'ExprError';
    this.source = source;
    this.column = pos + 1;
  }

  /** The problem wrapped in an `expr.at` message with the expression and column. */
  override get engineMessage(): EngineMessage {
    const problem = this.params ? { key: this.key, params: this.params } : { key: this.key };
    return { key: 'expr.at', params: { problem, source: this.source, column: this.column } };
  }
}

/** The names of the built-in functions that book expressions can call. */
export const FUNCTIONS = ['has', 'count', 'visited', 'min', 'max', 'abs'] as const;

/** Matches a dice roll, such as `d20` or `2d6`, at the start of the text. */
const DICE = /^(\d*)d(\d+)(?![\w.])/;

/**
 * Returns whether an expression reads a bare name as a dice roll, such as `d20`. Such a name
 * can't be used for something that expressions look up by its bare name.
 */
export const readsAsDice = (name: string) => DICE.exec(name)?.[0] === name;

/** A token of an expression, with its 0-based start offset in the source as `p`. */
type Tok =
  | { t: 'num'; v: number; p: number }
  | { t: 'dice'; count: number; sides: number; p: number }
  | { t: 'id'; v: string; p: number }
  | { t: 'str'; v: string; p: number }
  | { t: 'op'; v: string; p: number }
  | { t: 'eof'; p: number };

const OPS = [
  '>=',
  '<=',
  '==',
  '!=',
  '&&',
  '||',
  '!',
  '+',
  '-',
  '*',
  '/',
  '%',
  '(',
  ')',
  ',',
  '<',
  '>',
];
const WORD_OPS: Record<string, string> = { and: '&&', or: '||', not: '!' };

/**
 * Splits an expression into tokens, ending with an `eof` token.
 *
 * The words `and`, `or` and `not` become the operators `&&`, `||` and `!`.
 *
 * @throws `ExprError` if the text has invalid dice, an unterminated string or a character
 *   that can't start a token.
 */
function tokenize(src: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    const rest = src.slice(i);
    let m = DICE.exec(rest);
    if (m) {
      const count = m[1] ? parseInt(m[1], 10) : 1;
      const sides = parseInt(m[2], 10);
      if (count < 1 || count > 100 || sides < 2 || sides > 1000)
        throw new ExprError(
          { key: 'expr.invalidDice', params: { dice: m[0] } },
          `Invalid dice '${m[0]}'`,
          src,
          i,
        );
      toks.push({ t: 'dice', count, sides, p: i });
      i += m[0].length;
      continue;
    }
    m = /^\d+(\.\d+)?/.exec(rest);
    if (m) {
      toks.push({ t: 'num', v: parseFloat(m[0]), p: i });
      i += m[0].length;
      continue;
    }
    m = /^[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*/.exec(rest);
    if (m) {
      const word = m[0];
      if (WORD_OPS[word]) toks.push({ t: 'op', v: WORD_OPS[word], p: i });
      else toks.push({ t: 'id', v: word, p: i });
      i += word.length;
      continue;
    }
    if (c === '"' || c === "'") {
      const end = src.indexOf(c, i + 1);
      if (end < 0)
        throw new ExprError({ key: 'expr.unterminatedString' }, 'Unterminated string', src, i);
      toks.push({ t: 'str', v: src.slice(i + 1, end), p: i });
      i = end + 1;
      continue;
    }
    const op = OPS.find((o) => src.startsWith(o, i));
    if (op) {
      toks.push({ t: 'op', v: op, p: i });
      i += op.length;
      continue;
    }
    if (c === '=')
      throw new ExprError(
        { key: 'expr.singleEquals' },
        "Unexpected '=' (use '==' to compare)",
        src,
        i,
      );
    throw new ExprError(
      { key: 'expr.unexpectedCharacter', params: { character: c } },
      `Unexpected character '${c}'`,
      src,
      i,
    );
  }
  toks.push({ t: 'eof', p: src.length });
  return toks;
}

const LEVELS: string[][] = [
  ['||'],
  ['&&'],
  ['==', '!='],
  ['<', '<=', '>', '>='],
  ['+', '-'],
  ['*', '/', '%'],
];

/**
 * Parses an expression into a syntax tree.
 *
 * Argument counts and the names passed to functions aren't checked here.
 *
 * @param src - The expression text.
 * @param functions - The function names that calls may use. Defaults to {@link FUNCTIONS};
 *   campaigns use their own set.
 * @returns The root of the parsed expression.
 * @throws `ExprError` if the text is empty, isn't a valid expression or calls a function not in
 *   `functions`.
 */
export function parseExpr(src: string, functions: readonly string[] = FUNCTIONS): Expr {
  const toks = tokenize(src);
  let pos = 0;
  const isOp = (v: string) => {
    const t = toks[pos];
    return t.t === 'op' && t.v === v;
  };
  const expectOp = (v: string) => {
    if (!isOp(v))
      throw new ExprError(
        { key: 'expr.expected', params: { token: v } },
        `Expected '${v}'`,
        src,
        toks[pos].p,
      );
    pos++;
  };

  function parseLevel(level: number): Expr {
    if (level === LEVELS.length) return parseUnary();
    let left = parseLevel(level + 1);
    for (;;) {
      const t = toks[pos];
      if (t.t !== 'op' || !LEVELS[level].includes(t.v)) return left;
      pos++;
      left = { kind: 'binary', op: t.v as BinOp, left, right: parseLevel(level + 1) };
    }
  }

  function parseUnary(): Expr {
    if (isOp('!')) {
      pos++;
      return { kind: 'unary', op: '!', arg: parseUnary() };
    }
    if (isOp('-')) {
      pos++;
      return { kind: 'unary', op: '-', arg: parseUnary() };
    }
    return parsePrimary();
  }

  function parsePrimary(): Expr {
    const t = toks[pos];
    switch (t.t) {
      case 'num':
        pos++;
        return { kind: 'num', value: t.v };
      case 'str':
        pos++;
        return { kind: 'str', value: t.v };
      case 'dice':
        pos++;
        return { kind: 'dice', count: t.count, sides: t.sides };
      case 'id': {
        pos++;
        if (t.v === 'true' || t.v === 'false') return { kind: 'bool', value: t.v === 'true' };
        if (!isOp('(')) return { kind: 'ident', name: t.v };
        pos++;
        const args: Expr[] = [];
        if (!isOp(')')) {
          for (;;) {
            args.push(parseLevel(0));
            if (!isOp(',')) break;
            pos++;
          }
        }
        expectOp(')');
        if (!functions.includes(t.v))
          throw new ExprError(
            { key: 'expr.unknownFunction', params: { name: t.v } },
            `Unknown function '${t.v}'`,
            src,
            t.p,
          );
        return { kind: 'call', name: t.v, args };
      }
      case 'op':
        if (t.v === '(') {
          pos++;
          const e = parseLevel(0);
          expectOp(')');
          return e;
        }
        break;
      case 'eof':
        throw new ExprError(
          { key: 'expr.unexpectedEnd' },
          'Unexpected end of expression',
          src,
          t.p,
        );
    }
    throw new ExprError({ key: 'expr.unexpectedToken' }, 'Unexpected token', src, t.p);
  }

  if (!src.trim()) throw new ExprError({ key: 'expr.empty' }, 'Empty expression', src, 0);
  const expr = parseLevel(0);
  if (toks[pos].t !== 'eof')
    throw new ExprError({ key: 'expr.unexpectedToken' }, 'Unexpected token', src, toks[pos].p);
  return expr;
}

/** Returns whether a value counts as true: nonempty text, a nonzero number or `true`. */
export function truthy(v: Value): boolean {
  return typeof v === 'string' ? v.length > 0 : Boolean(v);
}

/** Converts a value to a number: `true` is `1`, `false` is `0` and non-numeric text is `0`. */
export function toNum(v: Value): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

const NAMESPACES: Record<string, string> = {
  stat: 'stat',
  stats: 'stat',
  flag: 'flag',
  flags: 'flag',
  item: 'item',
  items: 'item',
  visited: 'visited',
  player: 'player',
  npc: 'npc',
};

/**
 * Splits `stat.hp` into `['stat', 'hp']`; bare names return `[undefined, name]`.
 *
 * Plural namespaces such as `stats` are normalized to their singular form. Other namespaces are
 * returned unchanged, and everything after the first dot is the key.
 */
export function splitRef(name: string): [string | undefined, string] {
  const dot = name.indexOf('.');
  if (dot < 0) return [undefined, name];
  const ns = name.slice(0, dot);
  return [NAMESPACES[ns] ?? ns, name.slice(dot + 1)];
}

/**
 * The name passed to has()/count()/visited(): a bare identifier or a string literal.
 *
 * @returns The name, or `undefined` if the argument is missing or is any other expression.
 */
export function nameArg(e: Expr | undefined): string | undefined {
  if (!e) return undefined;
  if (e.kind === 'ident') return e.name;
  if (e.kind === 'str') return e.value;
  return undefined;
}

/** The game data and state that an expression is evaluated against. */
export interface EvalContext {
  /** The book that defines the items and NPCs that names refer to. */
  book: Pick<BookDef, 'items' | 'npcs' | 'kidsSkillLevel'>;
  /**
   * The game state that names read from. Missing `xp` reads as `0` and missing `level` as `1`.
   * Dice results are cached in `sceneDice` when it and {@link EvalContext.diceCacheKey} are set.
   */
  state: Pick<GameState, 'stats' | 'flags' | 'inventory' | 'visited' | 'player'> &
    Partial<Pick<GameState, 'xp' | 'level' | 'sceneDice' | 'equipment' | 'standing'>>;
  /**
   * The random number generator for dice when {@link EvalContext.diceSeed} is left out. Without
   * either, rolling dice throws.
   */
  rng?: Rng;
  /** A list that every dice roll is appended to. Left out, rolls aren't recorded. */
  rolls?: DiceRoll[];
  /**
   * The prefix for the keys that dice results are cached under in `state.sceneDice`, so the same
   * dice give the same results when evaluated again. Left out, dice aren't cached.
   */
  diceCacheKey?: string;
  /**
   * The seed that each die expression's generator is derived from, together with its cache key or
   * position in the expression. When set, it is used instead of {@link EvalContext.rng}, but
   * cached results are still reused.
   */
  diceSeed?: number;
  /** Extra functions, checked before the built-ins (used by campaign conditions). */
  functions?: Record<string, (args: Expr[]) => Value>;
}

/** Returns a stat's value plus the modifier of the equipped item; a missing stat counts as `0`. */
export function effectiveStat(
  book: Pick<BookDef, 'items'>,
  state: Pick<GameState, 'stats' | 'equipment'>,
  id: string,
): number {
  const gear = state.equipment && book.items.find((item) => item.id === state.equipment);
  return (state.stats[id] ?? 0) + (gear ? (gear.equip?.[id] ?? 0) : 0);
}

/**
 * Returns the value a name refers to, such as a stat, flag, item count or NPC standing.
 *
 * A bare name is looked up as `xp`, `level`, a stat, a flag and then an item, and is `false` if
 * it is none of these.
 *
 * @throws `EngineError` if a namespaced name refers to nothing the namespace supports.
 */
function resolveIdent(name: string, ctx: EvalContext): Value {
  const { state, book } = ctx;
  const [ns, key] = splitRef(name);
  switch (ns) {
    case undefined:
      if (key === 'xp') return state.xp ?? 0;
      if (key === 'level') return state.level ?? 1;
      if (key in state.stats) return effectiveStat(book, state, key);
      if (key in state.flags) return state.flags[key];
      if (book.items.some((i) => i.id === key)) return state.inventory[key] ?? 0;
      return false;
    case 'stat':
      return effectiveStat(book, state, key);
    case 'flag':
      return state.flags[key] ?? false;
    case 'item':
      return state.inventory[key] ?? 0;
    case 'visited':
      return state.visited[key] ?? 0;
    case 'npc':
      return npcStanding(book, state, key);
    case 'kids':
      if (key === 'skillLevel') return book.kidsSkillLevel ?? DEFAULT_KIDS_SKILL_LEVEL;
      break;
    case 'player':
      if (key === 'name') return state.player.name;
      if (key === 'origin') return state.player.origin ?? '';
  }
  throw engineError('expr.unknownReference', `Unknown reference '${name}'`, { name });
}

/**
 * Calls a function in an expression, trying `ctx.functions` before the built-ins.
 *
 * @param e - The call to evaluate.
 * @param ctx - The context to evaluate the arguments against.
 * @param path - The position of the call in the expression, used to key its arguments' dice.
 * @throws `EngineError` if the function is neither a custom function nor a built-in.
 */
function callFn(e: Extract<Expr, { kind: 'call' }>, ctx: EvalContext, path: string): Value {
  const num = (i: number) => toNum(evaluate(e.args[i], ctx, `${path}.a${i}`));
  const custom = ctx.functions && Object.hasOwn(ctx.functions, e.name) && ctx.functions[e.name];
  if (custom) return custom(e.args);
  switch (e.name) {
    case 'has': {
      const item = nameArg(e.args[0]) ?? '';
      return (ctx.state.inventory[item] ?? 0) >= (e.args.length > 1 ? num(1) : 1);
    }
    case 'count':
      return ctx.state.inventory[nameArg(e.args[0]) ?? ''] ?? 0;
    case 'visited':
      return (ctx.state.visited[nameArg(e.args[0]) ?? ''] ?? 0) > 0;
    case 'min':
      return Math.min(...e.args.map((_, i) => num(i)));
    case 'max':
      return Math.max(...e.args.map((_, i) => num(i)));
    case 'abs':
      return Math.abs(num(0));
  }
  throw engineError('expr.unknownFunction', `Unknown function '${e.name}'`, { name: e.name });
}

/** Derives an unsigned 32-bit seed for one die expression from a base seed and a key. */
function diceSeed(seed: number, key: string): number {
  let hash = seed ^ 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Evaluates an expression, rolling any dice it contains.
 *
 * Arithmetic treats values as numbers, except that `+` joins text when either side is text.
 * Division truncates towards zero, and dividing by zero gives `0`. `&&` and `||` stop early and
 * return booleans.
 *
 * @param e - The expression to evaluate.
 * @param ctx - The data to evaluate against. Rolled dice may be cached in its state and
 *   appended to its `rolls`.
 * @param path - The position of `e` in the whole expression, used to key dice results. Defaults
 *   to `'root'`.
 * @throws `EngineError` if the expression rolls uncached dice and `ctx` has neither `rng` nor
 *   `diceSeed`.
 * @throws `EngineError` if a binary operator isn't supported.
 */
export function evaluate(e: Expr, ctx: EvalContext, path = 'root'): Value {
  switch (e.kind) {
    case 'num':
    case 'bool':
    case 'str':
      return e.value;
    case 'ident':
      return resolveIdent(e.name, ctx);
    case 'dice': {
      const key = ctx.diceCacheKey === undefined ? undefined : `${ctx.diceCacheKey}:${path}`;
      let values = key === undefined ? undefined : ctx.state.sceneDice?.[key];
      if (!values) {
        const rng =
          ctx.diceSeed === undefined ? ctx.rng : createRng(diceSeed(ctx.diceSeed, key ?? path));
        if (!rng) throw engineError('expr.diceNotAllowed', 'Dice cannot be rolled here');
        values = Array.from({ length: e.count }, () => rng.int(1, e.sides));
        if (key !== undefined && ctx.state.sceneDice) ctx.state.sceneDice[key] = values;
      }
      const total = values.reduce((a, b) => a + b, 0);
      ctx.rolls?.push({ notation: `${e.count}d${e.sides}`, sides: e.sides, values, total });
      return total;
    }
    case 'unary': {
      const v = evaluate(e.arg, ctx, `${path}.u`);
      return e.op === '!' ? !truthy(v) : -toNum(v);
    }
    case 'binary': {
      if (e.op === '&&')
        return (
          truthy(evaluate(e.left, ctx, `${path}.l`)) && truthy(evaluate(e.right, ctx, `${path}.r`))
        );
      if (e.op === '||')
        return (
          truthy(evaluate(e.left, ctx, `${path}.l`)) || truthy(evaluate(e.right, ctx, `${path}.r`))
        );
      const l = evaluate(e.left, ctx, `${path}.l`);
      const r = evaluate(e.right, ctx, `${path}.r`);
      switch (e.op) {
        case '+':
          return typeof l === 'string' || typeof r === 'string' ? `${l}${r}` : toNum(l) + toNum(r);
        case '-':
          return toNum(l) - toNum(r);
        case '*':
          return toNum(l) * toNum(r);
        case '/':
          return toNum(r) === 0 ? 0 : Math.trunc(toNum(l) / toNum(r));
        case '%':
          return toNum(r) === 0 ? 0 : toNum(l) % toNum(r);
        case '==':
          return looseEquals(l, r);
        case '!=':
          return !looseEquals(l, r);
        case '<':
          return toNum(l) < toNum(r);
        case '<=':
          return toNum(l) <= toNum(r);
        case '>':
          return toNum(l) > toNum(r);
        case '>=':
          return toNum(l) >= toNum(r);
      }
      throw engineError('expr.unknownOperator', `Unknown operator '${e.op}'`, { operator: e.op });
    }
    case 'call':
      return callFn(e, ctx, path);
  }
}

/** Returns whether two values are equal: as text if either is text, and as numbers otherwise. */
function looseEquals(l: Value, r: Value): boolean {
  if (typeof l === 'string' || typeof r === 'string') return String(l) === String(r);
  return toNum(l) === toNum(r);
}

/** Visits every sub-expression, including `e` itself, parents before their children. */
export function walkExpr(e: Expr, fn: (e: Expr) => void): void {
  fn(e);
  if (e.kind === 'unary') walkExpr(e.arg, fn);
  else if (e.kind === 'binary') {
    walkExpr(e.left, fn);
    walkExpr(e.right, fn);
  } else if (e.kind === 'call') e.args.forEach((a) => walkExpr(a, fn));
}
