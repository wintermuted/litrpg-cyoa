import { parseExpr } from './expr';
import {
  ID_RE,
  type Check,
  type Choice,
  type Combat,
  type Effect,
  type Expr,
  type IfNode,
  type LearningInteraction,
  type Passage,
  type StoryNode,
} from './types';

/** A problem found while parsing a story file. */
export interface ParseError {
  /** The 1-based line number in the file where the problem is. */
  line: number;
  /** A description of the problem for authors. */
  message: string;
}

/** The most enemies one `{combat: ...}` encounter can contain, including the first. */
export const MAX_ENCOUNTER_ENEMIES = 8;

const HEADING = /^##\s+(\S+)\s*$/;
const DIRECTIVE =
  /^\{\s*(set|give|take|stat|xp|check|combat|shop|spell|math|if|else|\/if)\s*(:|\})/;
// A single `|` (not part of `||`) followed by `if:` or `req:`.
const CHOICE_COND = /(?<!\|)\|(?!\|)\s*(if|req)\s*:/;

/**
 * Splits a Markdown file into `## passage_id` sections and parses each body.
 *
 * @param text - The contents of the file.
 * @param file - The file's name, recorded on each passage.
 * @returns The passages in file order, and every problem found, with 1-based file lines.
 */
export function parsePassages(
  text: string,
  file: string,
): { passages: Passage[]; errors: ParseError[] } {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const errors: ParseError[] = [];
  const passages: Passage[] = [];
  let cur: { id: string; line: number; body: string[] } | null = null;

  const finish = () => {
    const c = cur;
    if (!c) return;
    const r = parseBody(c.body.join('\n'), c.line + 1);
    errors.push(...r.errors);
    passages.push({ id: c.id, file, line: c.line, body: r.nodes });
  };

  lines.forEach((ln, i) => {
    const m = HEADING.exec(ln);
    if (m) {
      finish();
      if (!ID_RE.test(m[1]))
        errors.push({
          line: i + 1,
          message: `Invalid passage id '${m[1]}' (use letters, digits and _)`,
        });
      cur = { id: m[1], line: i + 1, body: [] };
      return;
    }
    if (cur) {
      cur.body.push(ln);
      return;
    }
    const trimmed = ln.trim();
    // Before the first passage, allow blank lines, a `# Title` and HTML comments.
    if (trimmed && !/^#\s/.test(trimmed) && !trimmed.startsWith('<!--')) {
      errors.push({ line: i + 1, message: 'Text before the first "## passage_id" heading' });
    }
  });
  finish();
  return { passages, errors };
}

/** Counts the line feeds in a string before index `end`. */
function countNewlines(s: string, end: number): number {
  let n = 0;
  for (let i = 0; i < end; i++) if (s.charCodeAt(i) === 10) n++;
  return n;
}

/**
 * If the token at [start, end) sits alone on its line, returns the index just past that line.
 *
 * @returns The index after the line's line feed, or the body's length on the last line, or
 *   `-1` if other text shares the line.
 */
function standaloneLineEnd(body: string, start: number, end: number): number {
  const lineStart = body.lastIndexOf('\n', start - 1) + 1;
  if (start > 0 && body.slice(lineStart, start).trim() !== '') return -1;
  let nl = body.indexOf('\n', end);
  if (nl < 0) nl = body.length;
  if (body.slice(end, nl).trim() !== '') return -1;
  return Math.min(nl + 1, body.length);
}

/**
 * Parses a passage body into story nodes: text, choices, interpolations, directives and
 * `{if}` blocks.
 *
 * Choices and directives alone on a line take the whole line with them, so they don't leave
 * blank lines in the text. Problems are reported in `errors` rather than thrown.
 *
 * @param body - The passage text, without its heading.
 * @param firstLine - The 1-based file line of the body's first line, used in errors.
 *   Defaults to `1`.
 */
export function parseBody(
  body: string,
  firstLine = 1,
): { nodes: StoryNode[]; errors: ParseError[] } {
  const errors: ParseError[] = [];
  const root: StoryNode[] = [];
  const stack: { node: IfNode; inElse: boolean; line: number }[] = [];
  const out = () => {
    const top = stack[stack.length - 1];
    return top ? (top.inElse ? top.node.else : top.node.then) : root;
  };
  let buf = '';
  const flush = () => {
    if (buf) out().push({ kind: 'text', text: buf });
    buf = '';
  };
  const lineAt = (idx: number) => firstLine + countNewlines(body, idx);
  const fail = (idx: number, message: string) => errors.push({ line: lineAt(idx), message });

  let i = 0;
  while (i < body.length) {
    let kind: 'choice' | 'interp' | 'directive' | null = null;
    let inner = '';
    let end = -1;
    let keyword = '';

    if (body.startsWith('[[', i)) {
      const close = body.indexOf(']]', i + 2);
      if (close < 0) {
        fail(i, 'Unclosed choice: missing "]]"');
        buf += body.slice(i);
        break;
      }
      kind = 'choice';
      inner = body.slice(i + 2, close);
      end = close + 2;
    } else if (body.startsWith('{{', i)) {
      const close = body.indexOf('}}', i + 2);
      if (close < 0) {
        fail(i, 'Unclosed interpolation: missing "}}"');
        buf += body.slice(i);
        break;
      }
      kind = 'interp';
      inner = body.slice(i + 2, close);
      end = close + 2;
    } else if (body[i] === '{') {
      const m = DIRECTIVE.exec(body.slice(i));
      if (m) {
        const close = body.indexOf('}', i);
        if (close < 0) {
          fail(i, 'Unclosed directive: missing "}"');
          buf += body.slice(i);
          break;
        }
        kind = 'directive';
        keyword = m[1];
        inner = m[2] === ':' ? body.slice(i + m[0].length, close) : '';
        end = close + 1;
      }
    }

    if (!kind) {
      buf += body[i];
      i++;
      continue;
    }

    const start = i;
    const lineEnd = kind === 'interp' ? -1 : standaloneLineEnd(body, start, end);
    if (lineEnd >= 0) buf = buf.replace(/[ \t]*$/, '');
    flush();
    try {
      if (kind === 'choice') {
        out().push({ kind: 'choice', choice: parseChoice(inner) });
      } else if (kind === 'interp') {
        out().push({ kind: 'interp', expr: parseExpr(inner.trim()) });
      } else if (keyword === 'if') {
        let cond: Expr;
        try {
          cond = parseExpr(inner.trim());
        } catch (e) {
          fail(start, (e as Error).message);
          cond = { kind: 'bool', value: false };
        }
        const node: IfNode = { kind: 'if', cond, then: [], else: [] };
        out().push(node);
        stack.push({ node, inElse: false, line: lineAt(start) });
      } else if (keyword === 'else') {
        const top = stack[stack.length - 1];
        if (!top) throw new Error('{else} without a matching {if: ...}');
        if (top.inElse) throw new Error('More than one {else} in the same {if: ...}');
        top.inElse = true;
      } else if (keyword === '/if') {
        if (!stack.pop()) throw new Error('{/if} without a matching {if: ...}');
      } else if (keyword === 'check') {
        out().push({ kind: 'check', check: parseCheck(inner) });
      } else if (keyword === 'combat') {
        out().push({ kind: 'combat', combat: parseCombat(inner) });
      } else if (keyword === 'shop') {
        const merchant = inner.trim();
        if (!ID_RE.test(merchant)) throw new Error('Shop needs "{shop: merchant_id}"');
        out().push({ kind: 'shop', merchant });
      } else if (keyword === 'spell' || keyword === 'math') {
        out().push({
          kind: 'learning',
          interaction: parseLearning(keyword, inner),
          line: lineAt(start),
        });
      } else {
        out().push({ kind: 'effect', effect: parseEffect(keyword, inner) });
      }
    } catch (e) {
      fail(start, (e as Error).message);
    }
    i = lineEnd >= 0 ? lineEnd : end;
  }
  flush();
  for (const open of stack)
    errors.push({ line: open.line, message: 'Unclosed {if: ...}: missing {/if}' });
  return { nodes: root, errors };
}

/**
 * Parses the inside of a `[[text -> passage_id]]` choice, with an optional `| if: ...` (hide
 * when false) or `| req: ...` (lock when false) condition.
 *
 * @throws `Error` if the choice has no `->`, no text or an invalid target, or its condition
 *   is not a valid expression.
 */
export function parseChoice(inner: string): Choice {
  let main = inner;
  let cond: Expr | undefined;
  let condSource: string | undefined;
  let mode: 'hide' | 'lock' | undefined;
  const m = CHOICE_COND.exec(inner);
  if (m) {
    main = inner.slice(0, m.index);
    condSource = inner.slice(m.index + m[0].length).trim();
    cond = parseExpr(condSource);
    mode = m[1] === 'if' ? 'hide' : 'lock';
  }
  const arrow = main.lastIndexOf('->');
  if (arrow < 0) throw new Error(`Choice "[[${inner}]]" needs the form "text -> passage_id"`);
  const text = main.slice(0, arrow).trim();
  const target = main.slice(arrow + 2).trim();
  if (!text) throw new Error(`Choice "[[${inner}]]" has no text`);
  if (!ID_RE.test(target)) throw new Error(`Invalid choice target '${target}'`);
  return cond ? { text, target, cond, condSource, mode } : { text, target };
}

/**
 * Parses the inside of a `{check: expression -> success_id | failure_id | label}` directive.
 * The label is optional.
 *
 * @throws `Error` if the `->`, either target or the expression is missing or invalid, or
 *   there are too many parts.
 */
export function parseCheck(inner: string): Check {
  const arrow = inner.indexOf('->');
  if (arrow < 0)
    throw new Error(
      'Check needs the form "{check: expression -> success_id | failure_id | Optional label}"',
    );
  const source = inner.slice(0, arrow).trim();
  const parts = inner
    .slice(arrow + 2)
    .split('|')
    .map((s) => s.trim());
  if (parts.length < 2 || parts.length > 3)
    throw new Error('Check needs "-> success_id | failure_id" and an optional label');
  const [success, failure, label] = parts;
  for (const id of [success, failure])
    if (!ID_RE.test(id)) throw new Error(`Invalid check target '${id}'`);
  const check: Check = { expr: parseExpr(source), source, success, failure };
  if (label) check.label = label;
  return check;
}

/**
 * Parses the inside of a `{combat: enemy_id [+ enemy_id ...] -> victory_id | defeat_id |
 * flee_id}` directive. The flee target is optional.
 *
 * @throws `Error` if the directive doesn't match that form.
 * @throws `Error` if it names more than {@link MAX_ENCOUNTER_ENEMIES} enemies.
 */
export function parseCombat(inner: string): Combat {
  const match =
    /^\s*([A-Za-z_]\w*(?:\s*\+\s*[A-Za-z_]\w*)*)\s*->\s*([A-Za-z_]\w*)\s*\|\s*([A-Za-z_]\w*)(?:\s*\|\s*([A-Za-z_]\w*))?\s*$/.exec(
      inner,
    );
  if (!match)
    throw new Error(
      'Combat needs "{combat: enemy_id [+ enemy_id ...] -> victory_id | defeat_id | optional_flee_id}"',
    );
  const enemies = match[1].split(/\s*\+\s*/);
  if (enemies.length > MAX_ENCOUNTER_ENEMIES)
    throw new Error(`Combat groups can contain at most ${MAX_ENCOUNTER_ENEMIES} enemies`);
  return {
    enemy: enemies[0],
    ...(enemies.length > 1 ? { enemyGroup: enemies.slice(1) } : {}),
    victory: match[2],
    defeat: match[3],
    ...(match[4] ? { flee: match[4] } : {}),
  };
}

/**
 * Parses the inside of a `{spell: ...}` or `{math: ...}` learning directive.
 *
 * Spell tiles are mixed with distractors in a fixed order, so parsing never uses story
 * randomness.
 *
 * @param kind - The directive keyword.
 * @param inner - The text after the keyword's colon.
 * @throws `Error` if the target, options, hints or reveal are missing or invalid.
 * @throws `Error` if a spell word or its tiles are invalid.
 * @throws `Error` if a math problem, its `max` or its `objects` are missing or invalid, or
 *   a number is out of range.
 */
function parseLearning(kind: 'spell' | 'math', inner: string): LearningInteraction {
  const [main, ...fields] = inner.split('|').map((part) => part.trim());
  const [problem, target, ...extra] = main.split('->').map((part) => part.trim());
  if (!target || !ID_RE.test(target) || extra.length)
    throw new Error(`{${kind}: ...} needs "-> continue_id"`);
  const options = new Map<string, string>();
  const hints: string[] = [];
  const allowed = kind === 'spell' ? ['tiles', 'distractors'] : ['objects', 'max'];
  for (const field of fields) {
    const match = /^(\w+):\s*(\S.*)$/s.exec(field);
    if (!match) throw new Error(`Invalid ${kind} option '${field}'; expected "name: value"`);
    const [, name, value] = match;
    if (name === 'hint') {
      hints.push(value);
    } else {
      if (name !== 'reveal' && !allowed.includes(name))
        throw new Error(`Unknown ${kind} option '${name}'`);
      if (options.has(name)) throw new Error(`Duplicate ${kind} option '${name}'`);
      options.set(name, value);
    }
  }
  const demonstration = options.get('reveal');
  if (!demonstration || !hints.length || hints.length > 2)
    throw new Error(`{${kind}: ...} needs one or two hints and a reveal`);
  const common = { target, hints, demonstration };
  if (kind === 'spell') {
    if (!/^[a-z]{2,8}$/i.test(problem))
      throw new Error('Spell needs a target word of 2 to 8 ASCII letters');
    const solution = problem.toLowerCase();
    const letters = options.get('tiles')?.toLowerCase().split(/\s+/) ?? [];
    const distractors = options.get('distractors')?.toLowerCase().split(/\s+/) ?? [];
    const tiles = [...letters, ...distractors];
    if (
      tiles.some((tile) => !/^[a-z]$/.test(tile)) ||
      [...letters].sort().join('') !== [...solution].sort().join('')
    )
      throw new Error(
        'Spell tiles must contain exactly the word letters; add extras as distractors',
      );
    // Interleave distractors without consuming story RNG or relying on a stable random shuffle.
    distractors.forEach((tile, i) => letters.splice((i * 2) % (letters.length + 1), 0, tile));
    return { ...common, kind, solution, tiles: letters, length: solution.length };
  }
  const equation = /^(\d+)\s*([+-])\s*(\d+)$/.exec(problem);
  if (!equation) throw new Error('Math needs an addition or subtraction of whole numbers');
  const [, lhs, op, rhs] = equation;
  const operator = op === '+' ? '+' : '-';
  const left = Number(lhs);
  const right = Number(rhs);
  const solution = operator === '+' ? left + right : left - right;
  const limit = options.get('max') ?? '10';
  const max = Number(limit);
  if (!/^\d+$/.test(limit) || max < 1 || max > 100)
    throw new Error('Math max must be a whole number from 1 to 100');
  if ([left, right, solution].some((value) => value < 0 || value > max))
    throw new Error(`Math operands and answer must be within 0 to ${max}`);
  const objects = options.get('objects');
  if (!objects) throw new Error('Math needs "objects: ..." to name what to count');
  return { ...common, kind, left, operator, right, solution, objects, max };
}

/**
 * Parses an effect directive: `{set: ...}`, `{give: ...}`, `{take: ...}`, `{stat: ...}` or
 * `{xp: ...}`.
 *
 * @param keyword - The directive keyword.
 * @param inner - The text after the keyword's colon.
 * @throws `Error` if the arguments don't match the directive's form.
 * @throws `Error` if the keyword is not an effect.
 */
export function parseEffect(keyword: string, inner: string): Effect {
  const arg = inner.trim();
  switch (keyword) {
    case 'xp':
      return { kind: 'xp', amount: parseExpr(arg.replace(/^\+\s*/, '')) };
    case 'set': {
      const m = /^([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)?)\s*=(?!=)\s*([\s\S]+)$/.exec(arg);
      if (!m) throw new Error(`{set: ...} needs "name = value", got "${arg}"`);
      return { kind: 'set', target: m[1], value: parseExpr(m[2]) };
    }
    case 'give':
    case 'take': {
      const m = /^([A-Za-z_]\w*)(?:\s+([\s\S]+))?$/.exec(arg);
      if (!m) throw new Error(`{${keyword}: ...} needs "item_id [amount]", got "${arg}"`);
      const amount: Expr = m[2] ? parseExpr(m[2]) : { kind: 'num', value: 1 };
      return { kind: keyword === 'give' ? 'give' : 'take', item: m[1], amount };
    }
    case 'stat': {
      const m = /^([A-Za-z_]\w*)\s*([+\-=])\s*([\s\S]+)$/.exec(arg);
      if (!m)
        throw new Error(
          `{stat: ...} needs "stat_id +N", "stat_id -N" or "stat_id = N", got "${arg}"`,
        );
      return { kind: 'stat', stat: m[1], op: m[2] as '+' | '-' | '=', amount: parseExpr(m[3]) };
    }
  }
  throw new Error(`Unknown directive '${keyword}'`);
}

/** Visits every node, including both branches of conditionals. */
export function walkNodes(nodes: StoryNode[], fn: (n: StoryNode) => void): void {
  for (const n of nodes) {
    fn(n);
    if (n.kind === 'if') {
      walkNodes(n.then, fn);
      walkNodes(n.else, fn);
    }
  }
}
