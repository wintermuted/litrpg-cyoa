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

export class ExprError extends Error {
  constructor(message: string, source: string, pos: number) {
    super(`${message} in "${source}" (column ${pos + 1})`);
    this.name = 'ExprError';
  }
}

export const FUNCTIONS = ['has', 'count', 'visited', 'min', 'max', 'abs'] as const;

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
    let m = /^(\d*)d(\d+)(?![\w.])/.exec(rest);
    if (m) {
      const count = m[1] ? parseInt(m[1], 10) : 1;
      const sides = parseInt(m[2], 10);
      if (count < 1 || count > 100 || sides < 2 || sides > 1000)
        throw new ExprError(`Invalid dice '${m[0]}'`, src, i);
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
      if (end < 0) throw new ExprError('Unterminated string', src, i);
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
    if (c === '=') throw new ExprError("Unexpected '=' (use '==' to compare)", src, i);
    throw new ExprError(`Unexpected character '${c}'`, src, i);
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

/** `functions` limits which calls are allowed; campaigns use their own set. */
export function parseExpr(src: string, functions: readonly string[] = FUNCTIONS): Expr {
  const toks = tokenize(src);
  let pos = 0;
  const isOp = (v: string) => {
    const t = toks[pos];
    return t.t === 'op' && t.v === v;
  };
  const expectOp = (v: string) => {
    if (!isOp(v)) throw new ExprError(`Expected '${v}'`, src, toks[pos].p);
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
        if (!functions.includes(t.v)) throw new ExprError(`Unknown function '${t.v}'`, src, t.p);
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
        throw new ExprError('Unexpected end of expression', src, t.p);
    }
    throw new ExprError('Unexpected token', src, t.p);
  }

  if (!src.trim()) throw new ExprError('Empty expression', src, 0);
  const expr = parseLevel(0);
  if (toks[pos].t !== 'eof') throw new ExprError('Unexpected token', src, toks[pos].p);
  return expr;
}

export function truthy(v: Value): boolean {
  return typeof v === 'string' ? v.length > 0 : Boolean(v);
}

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

/** Splits `stat.hp` into `['stat', 'hp']`; bare names return `[undefined, name]`. */
export function splitRef(name: string): [string | undefined, string] {
  const dot = name.indexOf('.');
  if (dot < 0) return [undefined, name];
  const ns = name.slice(0, dot);
  return [NAMESPACES[ns] ?? ns, name.slice(dot + 1)];
}

/** The name passed to has()/count()/visited(): a bare identifier or a string literal. */
export function nameArg(e: Expr | undefined): string | undefined {
  if (!e) return undefined;
  if (e.kind === 'ident') return e.name;
  if (e.kind === 'str') return e.value;
  return undefined;
}

export interface EvalContext {
  book: Pick<BookDef, 'items' | 'npcs' | 'kidsSkillLevel'>;
  state: Pick<GameState, 'stats' | 'flags' | 'inventory' | 'visited' | 'player'> &
    Partial<Pick<GameState, 'xp' | 'level' | 'sceneDice' | 'equipment' | 'standing'>>;
  rng?: Rng;
  rolls?: DiceRoll[];
  diceCacheKey?: string;
  diceSeed?: number;
  /** Extra functions, checked before the built-ins (used by campaign conditions). */
  functions?: Record<string, (args: Expr[]) => Value>;
}

export function effectiveStat(
  book: Pick<BookDef, 'items'>,
  state: Pick<GameState, 'stats' | 'equipment'>,
  id: string,
): number {
  const gear = state.equipment && book.items.find((item) => item.id === state.equipment);
  return (state.stats[id] ?? 0) + (gear ? (gear.equip?.[id] ?? 0) : 0);
}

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
  throw new Error(`Unknown reference '${name}'`);
}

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
  throw new Error(`Unknown function '${e.name}'`);
}

function diceSeed(seed: number, key: string): number {
  let hash = seed ^ 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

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
        if (!rng) throw new Error('Dice cannot be rolled here');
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
      throw new Error(`Unknown operator '${e.op}'`);
    }
    case 'call':
      return callFn(e, ctx, path);
  }
}

function looseEquals(l: Value, r: Value): boolean {
  if (typeof l === 'string' || typeof r === 'string') return String(l) === String(r);
  return toNum(l) === toNum(r);
}

/** Visits every sub-expression. */
export function walkExpr(e: Expr, fn: (e: Expr) => void): void {
  fn(e);
  if (e.kind === 'unary') walkExpr(e.arg, fn);
  else if (e.kind === 'binary') {
    walkExpr(e.left, fn);
    walkExpr(e.right, fn);
  } else if (e.kind === 'call') e.args.forEach((a) => walkExpr(a, fn));
}
