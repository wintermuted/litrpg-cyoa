import {
  isMap,
  isScalar,
  LineCounter,
  parse as parseYaml,
  parseDocument,
  stringify as stringifyYaml,
} from 'yaml';
import { compileCatalog } from './catalog';
import { compileCoverArtwork } from './cover';
import { evaluate, FUNCTIONS, nameArg, parseExpr, readsAsDice, splitRef, walkExpr } from './expr';
import { diagnostic, EngineError, type Diagnostic } from './messages';
import { parsePassages, walkNodes } from './passage';
import { isBuffKind, isDebuffKind, positiveWhole } from './statuses';
import { DAMAGE_ELEMENTS, ELEMENT_AFFINITIES, isDamageElement } from './elements';
import {
  ENEMY_STATS,
  FIXED_ENEMY_STATS,
  isEnemyLevel,
  MAX_ENEMY_LEVEL,
  scaleEnemy,
  validateEnemyAbilityTotals,
} from './enemies';
import {
  ID_RE,
  TRACK_RE,
  type BookAudio,
  type BookDef,
  type EndingDef,
  type EnemyAbility,
  type EnemyDef,
  type Expr,
  type ItemDef,
  type JournalDef,
  type JournalNote,
  type MerchantDef,
  type MerchantOffer,
  type NpcDef,
  type OriginDef,
  type Passage,
  type SkillDef,
  type SkillEffect,
  type StatDef,
  type StockEnemy,
  type Trigger,
  type Value,
} from './types';

/**
 * The player's name in a book or campaign that doesn't give one. It's English content, like an
 * authored name: the reader shows it unchanged in every language and marks it `lang="en"`.
 */
export const DEFAULT_PLAYER_NAME = 'Adventurer';

/** A Markdown passage file of a book. */
export interface SourceFile {
  /** The file's name, used in passage locations and error messages. */
  file: string;
  /** The file's Markdown contents. */
  text: string;
}

/** The result of compiling a book. */
export interface CompileOutput {
  /** The compiled book. Left out when there are any errors. */
  book?: BookDef;
  /** The problems that stop the book compiling, each prefixed with the book slug and location. */
  errors: string[];
  /** The problems that don't stop the book compiling. */
  warnings: string[];
}

/** A YAML mapping, keyed by field name. */
type Obj = Record<string, unknown>;
/** Returns whether a value is a mapping rather than `null`, an array or a scalar. */
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Returns whether a value is a finite number. */
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Called with each problem found in an enemy definition or portrait path. */
type Report = (problem: Diagnostic) => void;

/** Returns a caught {@link EngineError} as a diagnostic, and throws anything else again. */
function caughtDiagnostic(cause: unknown): Diagnostic {
  if (cause instanceof EngineError) return { ...cause.engineMessage, message: cause.message };
  throw cause;
}

/**
 * Reads an optional portrait path, reporting it if it isn't a relative image path.
 *
 * @param value - The raw `portrait` value.
 * @param where - The path of the mapping the value comes from, such as `player`, for the error.
 * @param report - Called with the problem when the value is invalid.
 * @returns The path, or `undefined` if it is left out or invalid.
 */
function portraitPath(value: unknown, where: string, report: Report): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value === 'string' && /^(?:[\w-]+\/)*[\w-]+\.(avif|jpe?g|png|webp)$/i.test(value))
    return value;
  const field = `${where}.portrait`;
  report(
    diagnostic('compile.portrait', `'${field}' must be a relative AVIF, JPEG, PNG or WebP path`, {
      field,
    }),
  );
  return undefined;
}

/**
 * Copies whole-number enemy fields from a mapping onto an enemy, reporting invalid ones.
 *
 * Fields that are left out keep the enemy's value, except `hp`, which is required and must be
 * positive. The other fields must not be negative.
 *
 * @param id - The enemy's id, for error messages.
 * @param def - The enemy's raw mapping.
 * @param enemy - The enemy to update in place.
 * @param keys - The fields to read.
 * @param report - Called with a problem for each invalid field.
 */
function readEnemyNumbers(
  id: string,
  def: Obj,
  enemy: EnemyDef,
  keys: readonly ((typeof FIXED_ENEMY_STATS)[number] | 'xp')[],
  report: Report,
): void {
  for (const key of keys) {
    if (def[key] === undefined && key !== 'hp') continue;
    const value = def[key];
    const positive = key === 'hp';
    if (!isNum(value) || !Number.isSafeInteger(value) || value < (positive ? 1 : 0)) {
      report(
        positive
          ? diagnostic(
              'compile.enemy.positiveNumber',
              `Enemy '${id}' ${key} must be a positive whole number`,
              { id, field: key },
            )
          : diagnostic(
              'compile.enemy.nonNegativeNumber',
              `Enemy '${id}' ${key} must be a non-negative whole number`,
              { id, field: key },
            ),
      );
    } else enemy[key] = value;
  }
}

/**
 * Reads an enemy's name, portrait, stats, abilities, affinities and damage from a mapping.
 *
 * `hp` is required. Other fields that are left out keep their defaults, as do invalid ones, which
 * are reported. `damage` may be a whole number or a dice expression such as `1d8+1`. Doesn't read
 * `xp`, `level` or `growth`.
 *
 * @param id - The enemy's id. Also its name when the mapping doesn't set one.
 * @param def - The enemy's raw mapping.
 * @param report - Called with a problem for each invalid field.
 */
function fixedEnemy(id: string, def: Obj, report: Report): EnemyDef {
  const enemy: EnemyDef = {
    id,
    name: typeof def.name === 'string' ? def.name : id,
    hp: 6,
    attack: 0,
    defense: 10,
    damage: 2,
    fleeDc: 10,
  };
  const portrait = portraitPath(def.portrait, `enemies.${id}`, report);
  if (portrait) enemy.portrait = portrait;
  readEnemyNumbers(id, def, enemy, FIXED_ENEMY_STATS, report);
  if (def.abilities !== undefined) enemy.abilities = readEnemyAbilities(id, def.abilities, report);
  readEnemyAffinities(id, def, enemy, report);
  const damage = def.damage;
  if (damage === undefined) return enemy;
  if (typeof damage === 'number' && Number.isSafeInteger(damage) && damage >= 1) {
    enemy.damage = damage;
    return enemy;
  }
  const dice =
    typeof damage === 'string' && /^(\d+)d(\d+)(?:\s*([+-])\s*(\d+))?$/.exec(damage.trim());
  if (!dice) {
    report(
      diagnostic(
        'compile.enemy.damage',
        `Enemy '${id}' damage must be a positive whole number or dice expression like 1d8+1`,
        { id },
      ),
    );
    return enemy;
  }
  const count = Number(dice[1]);
  const sides = Number(dice[2]);
  const modifier = dice[3] ? Number(`${dice[3]}${dice[4]}`) : 0;
  if (count < 1 || count > 100 || sides < 2 || sides > 1000)
    report(
      diagnostic(
        'compile.enemy.damageDice',
        `Enemy '${id}' damage dice must use 1 to 100 dice with 2 to 1000 sides`,
        { id },
      ),
    );
  else if (count + modifier < 1)
    report(
      diagnostic(
        'compile.enemy.damageMinimum',
        `Enemy '${id}' damage must roll at least 1 even when every die rolls its minimum`,
        { id },
      ),
    );
  else if (!Number.isSafeInteger(count * sides + modifier))
    report(
      diagnostic(
        'compile.enemy.damageUnsafe',
        `Enemy '${id}' damage exceeds the safe integer range`,
        { id },
      ),
    );
  else enemy.damage = { count, sides, modifier };
  return enemy;
}

/**
 * Copies an enemy's `weak`, `resist` and `immune` element lists onto it, reporting invalid lists
 * and elements listed under more than one of them.
 *
 * @param id - The enemy's id, for error messages.
 * @param def - The enemy's raw mapping.
 * @param enemy - The enemy to update in place.
 * @param report - Called with a problem for each invalid list.
 */
function readEnemyAffinities(id: string, def: Obj, enemy: EnemyDef, report: Report): void {
  const seen = new Set<string>();
  for (const affinity of ELEMENT_AFFINITIES) {
    const value = def[affinity];
    if (value === undefined) continue;
    if (
      !Array.isArray(value) ||
      !value.length ||
      !value.every(isDamageElement) ||
      new Set(value).size !== value.length
    ) {
      report(
        diagnostic(
          'compile.enemy.affinityList',
          `Enemy '${id}' ${affinity} must be a nonempty list of distinct elements (${DAMAGE_ELEMENTS.join(', ')})`,
          { id, field: affinity, values: DAMAGE_ELEMENTS },
        ),
      );
      continue;
    }
    const repeated = value.find((element) => seen.has(element));
    if (repeated) {
      report(
        diagnostic(
          'compile.enemy.affinityRepeated',
          `Enemy '${id}' lists '${repeated}' in more than one of weak, resist and immune`,
          { id, value: repeated },
        ),
      );
      continue;
    }
    for (const element of value) seen.add(element);
    enemy[affinity] = value;
  }
}

/**
 * Reads an enemy's list of abilities, reporting and skipping invalid ones.
 *
 * Each kind of ability may appear once. Invalid whole numbers are reported and replaced with
 * their minimum.
 *
 * @param id - The enemy's id, for error messages.
 * @param raw - The raw `abilities` value.
 * @param report - Called with each problem.
 * @returns The valid abilities, in order. Empty if `raw` isn't a list.
 */
function readEnemyAbilities(id: string, raw: unknown, report: Report): EnemyAbility[] {
  const abilities: EnemyAbility[] = [];
  if (!Array.isArray(raw)) {
    report(
      diagnostic('compile.enemy.abilitiesList', `Enemy '${id}' abilities must be a list`, { id }),
    );
    return abilities;
  }
  const kinds = new Set<string>();
  for (const [index, entry] of raw.entries()) {
    const ability = `abilities[${index}]`;
    const where = `Enemy '${id}' ${ability}`;
    if (
      !isObj(entry) ||
      !['heavy', 'enrage', 'heal', 'flee', 'inflict'].some((kind) => kind === entry.kind)
    ) {
      report(
        diagnostic(
          'compile.enemy.abilityKind',
          `${where} must have kind 'heavy', 'enrage', 'heal', 'flee' or 'inflict'`,
          { id, field: ability },
        ),
      );
      continue;
    }
    const { kind } = entry;
    if (typeof kind !== 'string') continue;
    if (kinds.has(kind)) {
      report(
        diagnostic('compile.enemy.abilityDuplicate', `${where} duplicates ability '${kind}'`, {
          id,
          field: ability,
          value: kind,
        }),
      );
      continue;
    }
    kinds.add(kind);
    const fields =
      kind === 'heavy'
        ? ['every', 'damageBonus']
        : kind === 'enrage'
          ? ['below', 'attackBonus', 'damageBonus']
          : kind === 'heal'
            ? ['below', 'amount']
            : kind === 'inflict'
              ? ['status', 'chance', 'rounds', ...(entry.status === 'stun' ? [] : ['amount'])]
              : ['below'];
    for (const key of Object.keys(entry)) {
      if (key !== 'kind' && !fields.includes(key))
        report(
          diagnostic('compile.enemy.abilityUnknownField', `${where} has unknown field '${key}'`, {
            id,
            field: ability,
            value: key,
          }),
        );
    }
    const whole = (key: string, min: number) => {
      const value = entry[key];
      if (typeof value === 'number' && Number.isSafeInteger(value) && value >= min) return value;
      report(
        diagnostic(
          'compile.enemy.abilityWholeNumber',
          `${where}.${key} must be a whole number of at least ${min}`,
          { id, field: `${ability}.${key}`, min },
        ),
      );
      return min;
    };
    if (kind === 'heavy') {
      abilities.push({ kind, every: whole('every', 2), damageBonus: whole('damageBonus', 1) });
      continue;
    }
    if (kind === 'inflict') {
      const { status, chance } = entry;
      if (!isDebuffKind(status)) {
        report(
          diagnostic(
            'compile.enemy.inflictStatus',
            `${where}.status must be 'poison', 'bleed', 'stun' or 'weakened'`,
            { id, field: `${ability}.status` },
          ),
        );
        continue;
      }
      if (!isNum(chance) || chance <= 0 || chance > 1) {
        report(
          diagnostic(
            'compile.enemy.inflictChance',
            `${where}.chance must be a fraction greater than 0 and at most 1`,
            { id, field: `${ability}.chance` },
          ),
        );
        continue;
      }
      const rounds = whole('rounds', 1);
      abilities.push(
        status === 'stun'
          ? { kind, status, chance, rounds }
          : { kind, status, chance, rounds, amount: whole('amount', 1) },
      );
      continue;
    }
    const { below } = entry;
    if (!isNum(below) || below <= 0 || below >= 1) {
      report(
        diagnostic(
          'compile.enemy.abilityBelow',
          `${where}.below must be a fraction greater than 0 and less than 1`,
          { id, field: `${ability}.below` },
        ),
      );
      continue;
    }
    if (kind === 'enrage') {
      const attackBonus = whole('attackBonus', 0);
      const damageBonus = whole('damageBonus', 0);
      if (!attackBonus && !damageBonus)
        report(
          diagnostic('compile.enemy.enrageBonus', `${where} must increase attack or damage`, {
            id,
            field: ability,
          }),
        );
      abilities.push({ kind, below, attackBonus, damageBonus });
    } else if (kind === 'heal') {
      abilities.push({ kind, below, amount: whole('amount', 1) });
    } else if (kind === 'flee') abilities.push({ kind, below });
  }
  return abilities;
}

/** Returns whether an enemy has a valid id and a mapping, reporting it if not. */
function validEnemyEntry(id: string, def: unknown, report: Report): def is Obj {
  if (ID_RE.test(id) && isObj(def)) return true;
  report(
    diagnostic(
      'compile.enemy.invalidEntry',
      `Enemy '${id}' must have a valid id and a stat mapping`,
      { id },
    ),
  );
  return false;
}

/**
 * Reads an enemy defined in full in a book, rather than by reference to a stock enemy.
 *
 * Reports `level` and `growth`, which only stock enemy references support, and ability totals
 * that are out of range.
 *
 * @param id - The enemy's id.
 * @param def - The enemy's raw mapping.
 * @param report - Called with each problem.
 */
function inlineEnemy(id: string, def: Obj, report: Report): EnemyDef {
  if (Object.hasOwn(def, 'level') || Object.hasOwn(def, 'growth'))
    report(
      diagnostic(
        'compile.enemy.levelNeedsStock',
        `Enemy '${id}' must reference a stock enemy to set level or growth`,
        { id },
      ),
    );
  const enemy = fixedEnemy(id, def, report);
  try {
    validateEnemyAbilityTotals(enemy);
  } catch (cause) {
    report(caughtDiagnostic(cause));
  }
  readEnemyNumbers(id, def, enemy, ['xp'], report);
  return enemy;
}

/**
 * Reads a level-1 stock enemy template, with how its stats grow per level.
 *
 * @param id - The template's id.
 * @param def - The template's raw mapping.
 * @param problems - The list to append problems to.
 * @returns The template, or `undefined` if it has any problems, including when scaling it to
 *   {@link MAX_ENEMY_LEVEL} fails.
 */
function stockEnemy(id: string, def: Obj, problems: Diagnostic[]): StockEnemy | undefined {
  const before = problems.length;
  const report: Report = (problem) => problems.push(problem);
  for (const key of Object.keys(def)) {
    if (
      !['name', 'portrait', 'growth', 'abilities', ...ELEMENT_AFFINITIES, ...ENEMY_STATS].includes(
        key,
      )
    )
      report(
        diagnostic('compile.stock.unknownField', `Stock enemy '${id}' has unknown field '${key}'`, {
          id,
          value: key,
        }),
      );
  }
  if (typeof def.name !== 'string' || !def.name.trim())
    report(
      diagnostic('compile.stock.name', `Stock enemy '${id}' needs a name`, {
        id,
      }),
    );
  const stock: StockEnemy = { ...fixedEnemy(id, def, report), growth: {} };
  if (def.growth !== undefined) {
    if (!isObj(def.growth))
      report(
        diagnostic(
          'compile.stock.growthMapping',
          `Stock enemy '${id}' growth must be a stat mapping`,
          { id },
        ),
      );
    else {
      for (const key of Object.keys(def.growth)) {
        if (!ENEMY_STATS.some((stat) => stat === key))
          report(
            diagnostic(
              'compile.stock.growthUnknownStat',
              `Stock enemy '${id}' has unknown growth stat '${key}'`,
              { id, value: key },
            ),
          );
      }
      for (const stat of ENEMY_STATS) {
        if (!Object.hasOwn(def.growth, stat)) continue;
        const value = def.growth[stat];
        if (!isNum(value) || !Number.isSafeInteger(value) || value < 0)
          report(
            diagnostic(
              'compile.stock.growthNumber',
              `Stock enemy '${id}' growth.${stat} must be a non-negative whole number`,
              { id, field: `growth.${stat}` },
            ),
          );
        else stock.growth[stat] = value;
      }
    }
  }
  if (problems.length !== before) return undefined;
  try {
    scaleEnemy(stock, MAX_ENEMY_LEVEL);
    return stock;
  } catch (cause) {
    report(caughtDiagnostic(cause));
    return undefined;
  }
}

/**
 * Validates one inline story enemy with the compiler's rules.
 *
 * @returns The enemy when there are no errors, and the problems, each with a message key the
 *   reader shows in its own language.
 */
export function validateEnemyDefinition(
  id: string,
  def: unknown,
  format: 'story',
): {
  enemy?: EnemyDef;
  errors: Diagnostic[];
};
/**
 * Validates one level-1 stock enemy template with the compiler's rules.
 *
 * @returns The template when there are no errors, and the problems, each with a message key the
 *   reader shows in its own language.
 */
export function validateEnemyDefinition(
  id: string,
  def: unknown,
  format: 'stock',
): {
  enemy?: StockEnemy;
  errors: Diagnostic[];
};
export function validateEnemyDefinition(
  id: string,
  def: unknown,
  format: 'story' | 'stock',
): {
  enemy?: EnemyDef | StockEnemy;
  errors: Diagnostic[];
} {
  const errors: Diagnostic[] = [];
  const report: Report = (problem) => errors.push(problem);
  if (!validEnemyEntry(id, def, report)) return { errors };
  if (format === 'story' && Object.hasOwn(def, 'stock'))
    return {
      errors: [
        diagnostic('compile.enemy.notInline', `Enemy '${id}' must be an inline stat mapping`, {
          id,
        }),
      ],
    };
  const enemy = format === 'stock' ? stockEnemy(id, def, errors) : inlineEnemy(id, def, report);
  return errors.length ? { errors } : { enemy, errors };
}

/** Serializes a validated enemy mapping as a snippet for an author's enemies section. */
export function enemyDefinitionYaml(id: string, def: Obj): string {
  return stringifyYaml({ enemies: { [id]: def } });
}

/**
 * Compiles the shared, level-1 enemy templates without importing any story data.
 *
 * @param yamlText - YAML text with an `enemies` mapping of templates by id.
 * @returns The valid templates, and the error messages for the invalid ones or the file.
 */
export function compileBestiary(yamlText: string): {
  stockEnemies: StockEnemy[];
  errors: string[];
} {
  const errors: string[] = [];
  const stockEnemies: StockEnemy[] = [];
  let raw: unknown;
  try {
    raw = parseYaml(yamlText);
  } catch (error) {
    return { stockEnemies, errors: [`Invalid YAML: ${(error as Error).message}`] };
  }
  if (!isObj(raw) || !isObj(raw.enemies))
    return { stockEnemies, errors: ["Expected an 'enemies' mapping"] };
  for (const [id, def] of Object.entries(raw.enemies)) {
    const { enemy, errors: enemyErrors } = validateEnemyDefinition(id, def, 'stock');
    errors.push(...enemyErrors.map((problem) => problem.message));
    if (enemy) stockEnemies.push(enemy);
  }
  return { stockEnemies, errors };
}

const RESERVED = new Set<string>([
  'xp',
  'level',
  'true',
  'false',
  'and',
  'or',
  'not',
  'stat',
  'stats',
  'flag',
  'flags',
  'item',
  'items',
  'player',
  'visited',
  'npc',
  ...FUNCTIONS,
]);
const ARITY: Record<string, [number, number]> = {
  has: [1, 2],
  count: [1, 1],
  visited: [1, 1],
  min: [1, 99],
  max: [1, 99],
  abs: [1, 1],
} satisfies Record<(typeof FUNCTIONS)[number], [number, number]>;

/** Returns an 8-digit hexadecimal FNV-1a hash of a string, used as a book's version. */
function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * Compiles one book (its `book.yaml` plus Markdown passage files) into a validated
 * BookDef. This is pure, with no file system access, so the reader, the build and a
 * future visual editor can all share it.
 *
 * @param slug - The book's folder name, used as its id and to prefix error messages.
 * @param yamlText - The contents of `book.yaml`.
 * @param files - The book's passage files.
 * @param stockEnemies - The stock enemy templates that the book's enemies can reference.
 *   Defaults to none.
 */
export function compileBook(
  slug: string,
  yamlText: string,
  files: SourceFile[],
  stockEnemies: readonly StockEnemy[] = [],
): CompileOutput {
  const errors: string[] = [];
  const warnings: string[] = [];
  const err = (where: string, msg: string) =>
    errors.push(`${slug}${where ? `/${where}` : ''}: ${msg}`);

  const lineCounter = new LineCounter();
  const document = parseDocument(yamlText, { lineCounter });
  let raw: unknown;
  try {
    if (document.errors.length) throw document.errors[0];
    raw = document.toJS();
  } catch (e) {
    err('book.yaml', `Invalid YAML: ${(e as Error).message}`);
    return { errors, warnings };
  }
  if (!isObj(raw)) {
    err('book.yaml', 'Expected a mapping of book settings');
    return { errors, warnings };
  }
  const meta: Obj = raw;
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug))
    err('', 'Book folder names must use lowercase letters, digits and dashes');

  const text = (key: string, fallback?: string): string => {
    const v = meta[key];
    if (v === undefined || v === null) {
      if (fallback === undefined) err('book.yaml', `Missing '${key}'`);
      return fallback ?? '';
    }
    if (typeof v !== 'string') {
      err('book.yaml', `'${key}' must be text`);
      return fallback ?? '';
    }
    return v;
  };
  const mapping = (key: string, parent = meta, label = key): Obj => {
    const v = parent[key];
    if (v === undefined || v === null) return {};
    if (!isObj(v)) {
      err('book.yaml', `'${label}' must be a mapping`);
      return {};
    }
    return v;
  };

  const title = text('title');
  const author = text('author', '');
  const description = text('description', '');
  const catalog = compileCatalog(meta.catalog, (msg) => err('book.yaml', msg));
  const start = text('start');
  if (Object.hasOwn(meta, 'audience') && meta.audience !== 'kids' && meta.audience !== 'general') {
    const key = isMap(document.contents)
      ? document.contents.items.find(({ key }) => isScalar(key) && key.value === 'audience')?.key
      : undefined;
    const line = isScalar(key) && key.range ? lineCounter.linePos(key.range[0]).line : 1;
    err(`book.yaml:${line}`, "'audience' must be 'general' or 'kids'");
  }
  const audience = meta.audience === 'kids' ? 'kids' : 'general';
  if (meta.campaignOnly !== undefined && typeof meta.campaignOnly !== 'boolean')
    err('book.yaml', "'campaignOnly' must be true or false");
  const campaignOnly = meta.campaignOnly === true;
  const coverRaw = mapping('cover');
  const artwork = compileCoverArtwork(coverRaw.artwork, (msg) => err('book.yaml', msg));
  const cover = {
    emoji: typeof coverRaw.emoji === 'string' ? coverRaw.emoji : '📖',
    color: typeof coverRaw.color === 'string' ? coverRaw.color : '#3a3f58',
  };
  const playerRaw = mapping('player');
  const bookError = (message: string) => err('book.yaml', message);
  const bookProblem: Report = (problem) => bookError(problem.message);
  const playerPortrait = portraitPath(playerRaw.portrait, 'player', bookProblem);
  const player = {
    name: typeof playerRaw.name === 'string' ? playerRaw.name : DEFAULT_PLAYER_NAME,
    ...(playerPortrait ? { portrait: playerPortrait } : {}),
  };
  const parseSkillEffect = (label: string, effect: unknown): SkillEffect | undefined => {
    if (!isObj(effect)) {
      err('book.yaml', `${label} must be a mapping`);
      return;
    }
    const { kind, status, rounds, amount, attackBonus = 0, damageBonus = 0, element } = effect;
    const fields =
      kind === 'strike'
        ? ['kind', 'attackBonus', 'damageBonus', 'element']
        : kind === 'heal'
          ? ['kind', 'amount']
          : ['kind', 'status', 'rounds', ...(status === 'stun' ? [] : ['amount'])];
    for (const key of Object.keys(effect)) {
      if (!fields.includes(key)) err('book.yaml', `${label} has unknown field '${key}'`);
    }
    if (kind === 'strike') {
      if (
        !(attackBonus === 0 || positiveWhole(attackBonus)) ||
        !(damageBonus === 0 || positiveWhole(damageBonus)) ||
        (attackBonus === 0 && damageBonus === 0 && element === undefined)
      ) {
        err(
          'book.yaml',
          `${label} strike requires non-negative whole bonuses, at least one positive unless it sets an element`,
        );
        return;
      }
      if (element !== undefined && !isDamageElement(element)) {
        err('book.yaml', `${label}.element must be one of ${DAMAGE_ELEMENTS.join(', ')}`);
        return;
      }
      return { kind, attackBonus, damageBonus, ...(element === undefined ? {} : { element }) };
    }
    if (kind === 'heal') {
      if (positiveWhole(amount)) return { kind, amount };
      err('book.yaml', `${label}.amount must be a positive whole number`);
      return;
    }
    if (kind === 'buff' && isBuffKind(status) && positiveWhole(rounds) && positiveWhole(amount))
      return { kind, status: { kind: status, rounds, amount } };
    if (kind === 'inflict' && isDebuffKind(status) && positiveWhole(rounds)) {
      if (status === 'stun') return { kind, status: { kind: status, rounds } };
      if (positiveWhole(amount)) return { kind, status: { kind: status, rounds, amount } };
      err('book.yaml', `${label}.amount must be a positive whole number`);
      return;
    }
    err(
      'book.yaml',
      `${label} must be a heal, a strike, a timed player buff or a timed enemy debuff`,
    );
  };
  const skills: SkillDef[] = [];
  for (const [id, def] of Object.entries(mapping('skills'))) {
    const label = `Skill '${id}'`;
    if (!ID_RE.test(id) || ['__proto__', 'constructor', 'prototype'].includes(id)) {
      err('book.yaml', `Invalid skill id '${id}'`);
      continue;
    }
    if (
      !isObj(def) ||
      typeof def.name !== 'string' ||
      !def.name.trim() ||
      typeof def.description !== 'string' ||
      !def.description.trim()
    ) {
      err('book.yaml', `${label} needs a name and description`);
      continue;
    }
    const { name, description, cooldown, usesPerFight, effect, effects } = def;
    for (const key of Object.keys(def)) {
      if (!['name', 'description', 'cooldown', 'usesPerFight', 'effect', 'effects'].includes(key))
        err('book.yaml', `${label} has unknown field '${key}'`);
    }
    if (cooldown !== undefined && !positiveWhole(cooldown)) {
      err('book.yaml', `${label}.cooldown must be a positive whole number`);
      continue;
    }
    if (usesPerFight !== undefined && !positiveWhole(usesPerFight)) {
      err('book.yaml', `${label}.usesPerFight must be a positive whole number`);
      continue;
    }
    if ((effect === undefined) === (effects === undefined)) {
      err('book.yaml', `${label} needs exactly one of effect or effects`);
      continue;
    }
    const skill = {
      id,
      name,
      description,
      ...(cooldown === undefined ? {} : { cooldown }),
      ...(usesPerFight === undefined ? {} : { usesPerFight }),
    };
    if (effects === undefined) {
      const parsed = parseSkillEffect(`${label}.effect`, effect);
      if (parsed) skills.push({ ...skill, effect: parsed });
    } else {
      if (!Array.isArray(effects) || !effects.length) {
        err('book.yaml', `${label}.effects must be a non-empty list`);
        continue;
      }
      const entries: unknown[] = effects;
      const parsed = entries
        .map((entry, index) => parseSkillEffect(`${label}.effects[${index}]`, entry))
        .filter((entry) => entry !== undefined);
      if (parsed.length !== effects.length) continue;
      if (parsed.filter((entry) => entry.kind === 'strike').length > 1) {
        err('book.yaml', `${label}.effects may contain at most one strike`);
        continue;
      }
      skills.push({ ...skill, effects: parsed });
    }
  }
  const skillIds = new Set(skills.map(({ id }) => id));
  const skillGrants = (value: unknown, label: string): string[] | undefined => {
    if (
      Array.isArray(value) &&
      value.length &&
      value.every((id: unknown): id is string => typeof id === 'string' && skillIds.has(id)) &&
      new Set(value).size === value.length
    )
      return value;
    err('book.yaml', `${label} must list distinct, declared skill ids`);
  };

  let leveling: BookDef['leveling'];
  if (meta.leveling !== undefined) {
    const config = mapping('leveling');
    const thresholds = config.thresholds;
    if (
      !Array.isArray(thresholds) ||
      thresholds.length < 2 ||
      thresholds[0] !== 0 ||
      !thresholds.every(
        (n: unknown, i: number) =>
          isNum(n) && Number.isSafeInteger(n) && n >= 0 && (i === 0 || n > thresholds[i - 1]),
      )
    ) {
      err(
        'book.yaml',
        'leveling.thresholds must be strictly increasing whole-number XP totals starting at 0, with at least two levels',
      );
    } else if (
      !isNum(config.pointsPerLevel) ||
      !Number.isSafeInteger(config.pointsPerLevel) ||
      config.pointsPerLevel < 0 ||
      !Number.isSafeInteger(config.pointsPerLevel * (thresholds.length - 1))
    ) {
      err('book.yaml', 'leveling.pointsPerLevel must be a non-negative safe whole number');
    } else {
      leveling = { thresholds, pointsPerLevel: config.pointsPerLevel };
      for (const [minimum, value] of Object.entries(mapping('skills', config, 'leveling.skills'))) {
        const level = Number(minimum);
        if (!/^[1-9]\d*$/.test(minimum) || level > thresholds.length) {
          err('book.yaml', `leveling.skills has invalid level '${minimum}'`);
        } else {
          const ids = skillGrants(value, `leveling.skills.${minimum}`);
          if (ids) (leveling.skills ??= {})[level] = ids;
        }
      }
    }
  }

  // Stats
  const stats: StatDef[] = [];
  for (const [id, def] of Object.entries(mapping('stats'))) {
    if (!ID_RE.test(id)) {
      err('book.yaml', `Invalid stat id '${id}'`);
      continue;
    }
    if (!isNum(def) && !isObj(def)) {
      err('book.yaml', `Stat '${id}' must be a number or a mapping`);
      continue;
    }
    const d: Obj = isNum(def) ? { default: def } : def;
    const stat: StatDef = {
      id,
      name: typeof d.name === 'string' ? d.name : id,
      default: isNum(d.default) ? d.default : 0,
    };
    for (const k of ['min', 'max'] as const) {
      if (d[k] === undefined) continue;
      if (isNum(d[k])) stat[k] = d[k];
      else err('book.yaml', `Stat '${id}' ${k} must be a number`);
    }
    if (d.hidden === true) stat.hidden = true;
    if (
      (stat.min !== undefined && stat.default < stat.min) ||
      (stat.max !== undefined && stat.default > stat.max)
    ) {
      err('book.yaml', `Stat '${id}' default ${stat.default} is outside its min/max`);
    }
    stats.push(stat);
  }

  // Items
  const items: ItemDef[] = [];
  for (const [id, def] of Object.entries(mapping('items'))) {
    if (!ID_RE.test(id)) {
      err('book.yaml', `Invalid item id '${id}'`);
      continue;
    }
    if (def === null) items.push({ id, name: id });
    else if (typeof def === 'string') items.push({ id, name: def });
    else if (isObj(def)) {
      const item: ItemDef = { id, name: typeof def.name === 'string' ? def.name : id };
      if (typeof def.description === 'string') item.description = def.description;
      if (def.heal !== undefined) {
        if (!isNum(def.heal) || !Number.isInteger(def.heal) || def.heal <= 0)
          err('book.yaml', `Item '${id}' heal must be a positive whole number`);
        else item.heal = def.heal;
      }
      if (def.cures !== undefined) {
        const cures = def.cures;
        if (cures === 'all') item.cures = cures;
        else if (
          Array.isArray(cures) &&
          cures.length > 0 &&
          cures.every(isDebuffKind) &&
          new Set(cures).size === cures.length
        )
          item.cures = cures;
        else
          err(
            'book.yaml',
            `Item '${id}' cures must be 'all' or a nonempty list of distinct statuses (poison, bleed, stun, weakened)`,
          );
      }
      if (def.inflicts !== undefined) {
        const where = `Item '${id}' inflicts`;
        const inflicts = def.inflicts;
        if (!isObj(inflicts)) err('book.yaml', `${where} must be a mapping`);
        else {
          const { status, rounds, amount } = inflicts;
          for (const key of Object.keys(inflicts)) {
            if (key !== 'status' && key !== 'rounds' && (key !== 'amount' || status === 'stun'))
              err('book.yaml', `${where} has unknown field '${key}'`);
          }
          if (!isDebuffKind(status))
            err('book.yaml', `${where}.status must be 'poison', 'bleed', 'stun' or 'weakened'`);
          else if (!positiveWhole(rounds))
            err('book.yaml', `${where}.rounds must be a positive whole number`);
          else if (status === 'stun') item.inflicts = { kind: status, rounds };
          else if (!positiveWhole(amount))
            err('book.yaml', `${where}.amount must be a positive whole number`);
          else item.inflicts = { kind: status, rounds, amount };
        }
      }
      if (def.buffs !== undefined) {
        const where = `Item '${id}' buffs`;
        const buffs = def.buffs;
        if (!isObj(buffs)) err('book.yaml', `${where} must be a mapping`);
        else {
          const { status, rounds, amount } = buffs;
          for (const key of Object.keys(buffs)) {
            if (key !== 'status' && key !== 'rounds' && key !== 'amount')
              err('book.yaml', `${where} has unknown field '${key}'`);
          }
          if (!isBuffKind(status))
            err('book.yaml', `${where}.status must be 'strengthened', 'fortified' or 'regen'`);
          else if (!positiveWhole(rounds))
            err('book.yaml', `${where}.rounds must be a positive whole number`);
          else if (!positiveWhole(amount))
            err('book.yaml', `${where}.amount must be a positive whole number`);
          else item.buffs = { kind: status, rounds, amount };
        }
      }
      if (def.equip !== undefined) {
        const modifiers = Object.entries(mapping('equip', def, `items.${id}.equip`));
        if (modifiers.length === 0)
          err('book.yaml', `Item '${id}' equip needs at least one stat modifier`);
        const equip: Record<string, number> = Object.create(null);
        for (const [stat, value] of modifiers) {
          if (stat === 'hp' || !stats.some((entry) => entry.id === stat)) {
            err('book.yaml', `Item '${id}' cannot modify stat '${stat}' when equipped`);
          } else if (!isNum(value) || !Number.isSafeInteger(value) || value === 0) {
            err('book.yaml', `Item '${id}' modifier for '${stat}' must be a nonzero whole number`);
          } else equip[stat] = value;
        }
        item.equip = equip;
      }
      if (def.element !== undefined) {
        if (!isDamageElement(def.element))
          err('book.yaml', `Item '${id}' element must be one of ${DAMAGE_ELEMENTS.join(', ')}`);
        else if (def.equip === undefined)
          err('book.yaml', `Item '${id}' element requires equip; only gear sets attack elements`);
        else item.element = def.element;
      }
      items.push(item);
    } else err('book.yaml', `Item '${id}' must be a name or a mapping`);
  }
  const itemIds = new Set(items.map((i) => i.id));
  const statIds = new Set(stats.map((s) => s.id));

  const npcs: NpcDef[] = [];
  for (const [id, def] of Object.entries(mapping('npcs'))) {
    if (
      !ID_RE.test(id) ||
      ['__proto__', 'constructor', 'prototype'].includes(id) ||
      !isObj(def) ||
      typeof def.name !== 'string' ||
      !def.name.trim()
    ) {
      err('book.yaml', `NPC '${id}' needs a valid id and a non-empty name`);
      continue;
    }
    if (def.standing !== undefined && (!isNum(def.standing) || !Number.isSafeInteger(def.standing)))
      err('book.yaml', `NPC '${id}' standing must be a safe whole number`);
    const thresholds: Record<string, number> = Object.create(null);
    const rawThresholds =
      def.thresholds === undefined
        ? { hostile: -10, wary: -1, neutral: 0, friendly: 3, trusted: 6 }
        : mapping('thresholds', def, `npcs.${id}.thresholds`);
    for (const [label, minimum] of Object.entries(rawThresholds)) {
      if (!ID_RE.test(label) || !isNum(minimum) || !Number.isSafeInteger(minimum)) {
        err('book.yaml', `NPC '${id}' thresholds need valid labels and safe whole-number minima`);
      } else if (Object.values(thresholds).includes(minimum)) {
        err('book.yaml', `NPC '${id}' threshold minima must be distinct`);
      } else thresholds[label] = minimum;
    }
    if (!Object.keys(thresholds).length)
      err('book.yaml', `NPC '${id}' needs at least one threshold`);
    npcs.push({
      id,
      name: def.name,
      ...(isNum(def.standing) ? { standing: def.standing } : {}),
      thresholds,
    });
  }
  const npcIds = new Set(npcs.map((npc) => npc.id));

  const merchants: MerchantDef[] = [];
  for (const [id, def] of Object.entries(mapping('merchants'))) {
    if (!ID_RE.test(id) || ['__proto__', 'constructor', 'prototype'].includes(id) || !isObj(def)) {
      err('book.yaml', `Merchant '${id}' needs a valid id and a mapping`);
      continue;
    }
    if (
      typeof def.currency !== 'string' ||
      !itemIds.has(def.currency) ||
      ['__proto__', 'constructor', 'prototype'].includes(def.currency)
    ) {
      err('book.yaml', `Merchant '${id}' currency must name an existing item`);
      continue;
    }
    const offers: MerchantOffer[] = [];
    for (const [item, rawOffer] of Object.entries(
      mapping('inventory', def, `merchants.${id}.inventory`),
    )) {
      const offer = isNum(rawOffer) ? { price: rawOffer } : rawOffer;
      if (
        !itemIds.has(item) ||
        ['__proto__', 'constructor', 'prototype'].includes(item) ||
        item === def.currency ||
        !isObj(offer)
      ) {
        err(
          'book.yaml',
          `Merchant '${id}' offer '${item}' must be a non-currency item with a price`,
        );
        continue;
      }
      const parsed: MerchantOffer = { item, price: 0 };
      for (const key of ['price', 'buyBack', 'stock'] as const) {
        const value = offer[key];
        if (value === undefined && key !== 'price') continue;
        if (!isNum(value) || !Number.isSafeInteger(value) || value < 0) {
          err(
            'book.yaml',
            `Merchant '${id}' ${item}.${key} must be a non-negative safe whole number`,
          );
        } else parsed[key] = value;
      }
      if (parsed.buyBack !== undefined && parsed.buyBack > parsed.price)
        err('book.yaml', `Merchant '${id}' ${item}.buyBack cannot exceed its price`);
      offers.push(parsed);
    }
    if (!offers.length) err('book.yaml', `Merchant '${id}' needs inventory`);
    merchants.push({
      id,
      name: typeof def.name === 'string' ? def.name : id,
      currency: def.currency,
      inventory: offers,
    });
  }

  const enemies: EnemyDef[] = [];
  for (const [id, def] of Object.entries(mapping('enemies'))) {
    if (!validEnemyEntry(id, def, bookProblem)) continue;
    let enemy: EnemyDef;
    if (Object.hasOwn(def, 'stock')) {
      const stock = stockEnemies.find((entry) => entry.id === def.stock);
      if (!stock) {
        bookError(`Enemy '${id}' references unknown stock enemy '${String(def.stock)}'`);
        continue;
      }
      const level = def.level === undefined ? 1 : def.level;
      if (!isEnemyLevel(level)) {
        bookError(`Enemy '${id}' level must be a whole number from 1 to ${MAX_ENEMY_LEVEL}`);
        continue;
      }
      for (const key of Object.keys(def)) {
        if (!['stock', 'level', 'name', 'portrait', 'xp'].includes(key))
          bookError(`Stock enemy reference '${id}' does not support '${key}'`);
      }
      enemy = { ...scaleEnemy(stock, level), id, stockId: stock.id };
      if (typeof def.name === 'string') enemy.name = def.name;
      if (def.portrait !== undefined) {
        const portrait = portraitPath(def.portrait, `enemies.${id}`, bookProblem);
        if (portrait) enemy.portrait = portrait;
      }
      readEnemyNumbers(id, def, enemy, ['xp'], bookProblem);
    } else {
      enemy = inlineEnemy(id, def, bookProblem);
    }
    enemies.push(enemy);
    if (def.xp !== undefined && !leveling)
      err('book.yaml', `Enemy '${id}' XP requires leveling settings`);
  }
  if ((enemies.length || items.some((item) => item.heal)) && !statIds.has('hp'))
    err('book.yaml', "Combat and healing items require an 'hp' stat");
  const hp = stats.find((stat) => stat.id === 'hp');
  if (enemies.length && hp?.min !== undefined && hp.min > 0)
    err('book.yaml', "Combat requires the 'hp' stat minimum to allow zero");

  const inventory: Record<string, number> = {};
  for (const [id, n] of Object.entries(mapping('inventory'))) {
    if (!itemIds.has(id)) err('book.yaml', `Starting inventory has unknown item '${id}'`);
    else if (!isNum(n) || n < 0 || !Number.isInteger(n))
      err('book.yaml', `Starting amount of '${id}' must be a whole number`);
    else inventory[id] = n;
  }

  const flags: Record<string, Value> = {};
  for (const [id, v] of Object.entries(mapping('flags'))) {
    if (!ID_RE.test(id)) err('book.yaml', `Invalid flag id '${id}'`);
    else if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string')
      flags[id] = v;
    else err('book.yaml', `Flag '${id}' must be true/false, a number or text`);
  }

  const origins: OriginDef[] = [];
  for (const [id, def] of Object.entries(mapping('origins'))) {
    if (
      !ID_RE.test(id) ||
      !isObj(def) ||
      typeof def.name !== 'string' ||
      !def.name.trim() ||
      typeof def.description !== 'string' ||
      !def.description.trim()
    ) {
      err('book.yaml', `Origin '${id}' needs a valid id, name and description`);
      continue;
    }
    const origin: OriginDef = {
      id,
      name: def.name,
      description: def.description,
      stats: Object.create(null),
      inventory: Object.create(null),
    };
    for (const [key, value] of Object.entries(mapping('stats', def, `origins.${id}.stats`))) {
      const stat = stats.find((entry) => entry.id === key);
      if (
        !stat ||
        !isNum(value) ||
        (stat.min !== undefined && value < stat.min) ||
        (stat.max !== undefined && value > stat.max)
      ) {
        err('book.yaml', `Origin '${id}' needs a valid starting value for stat '${key}'`);
      } else origin.stats[key] = value;
    }
    for (const [key, value] of Object.entries(
      mapping('inventory', def, `origins.${id}.inventory`),
    )) {
      if (!itemIds.has(key) || !isNum(value) || !Number.isSafeInteger(value) || value < 0) {
        err('book.yaml', `Origin '${id}' needs a valid starting count for item '${key}'`);
      } else origin.inventory[key] = value;
    }
    if (def.skills !== undefined) {
      const ids = skillGrants(def.skills, `origins.${id}.skills`);
      if (ids) origin.skills = ids;
    }
    origins.push(origin);
  }

  const owners = new Map<string, string>();
  for (const [kind, ids] of [
    ['stat', [...statIds]],
    ['item', [...itemIds]],
    ['flag', Object.keys(flags)],
  ] as const) {
    for (const id of ids) {
      if (RESERVED.has(id))
        err('book.yaml', `'${id}' is a reserved word and can't be used as a ${kind} id`);
      else if (readsAsDice(id))
        err(
          'book.yaml',
          `'${id}' reads as a dice roll and can't be used as ${kind === 'item' ? 'an' : 'a'} ${kind} id`,
        );
      const prev = owners.get(id);
      if (prev) err('book.yaml', `'${id}' is used as both a ${prev} and a ${kind}`);
      owners.set(id, kind);
    }
  }

  // Passages
  const passages: Record<string, Passage> = Object.create(null);
  if (!files.length) err('', 'No passage files (*.md) found');
  for (const f of files) {
    const r = parsePassages(f.text, f.file);
    r.errors.forEach((e) => err(`${f.file}:${e.line}`, e.message));
    for (const p of r.passages) {
      const prev = passages[p.id];
      if (prev)
        err(
          `${f.file}:${p.line}`,
          `Duplicate passage '${p.id}' (first defined at ${prev.file}:${prev.line})`,
        );
      else passages[p.id] = p;
    }
  }
  if (start && !passages[start]) err('book.yaml', `Start passage '${start}' does not exist`);

  const endings: EndingDef[] = [];
  for (const [id, title] of Object.entries(mapping('endings'))) {
    const passage = passages[id];
    if (!passage || typeof title !== 'string' || !title.trim()) {
      err('book.yaml', `Ending '${id}' needs an existing passage and a non-empty title`);
      continue;
    }
    let terminal = true;
    let hasLearning = false;
    walkNodes(passage.body, (node) => {
      if (node.kind === 'learning') {
        hasLearning = true;
        err(
          `${passage.file}:${node.line} (${id})`,
          `Ending '${id}' cannot contain a learning interaction`,
        );
      }
      if (
        node.kind === 'choice' ||
        node.kind === 'check' ||
        node.kind === 'combat' ||
        node.kind === 'shop'
      ) {
        terminal = false;
      }
    });
    if (!terminal)
      err('book.yaml', `Ending '${id}' cannot contain choices, checks, combat or shops`);
    else if (!hasLearning) endings.push({ passage: id, title });
  }

  // Audio: track ids are validated against the reader's catalog at build time.
  let audio: BookAudio | undefined;
  if (meta.audio !== undefined && meta.audio !== null) {
    const audioRaw = mapping('audio');
    const track = (value: unknown, label: string): string | null | undefined => {
      if (value === undefined) return undefined;
      if (value === 'none') return null;
      if (typeof value === 'string' && TRACK_RE.test(value)) return value;
      err('book.yaml', `'${label}' must be a track id or 'none'`);
      return undefined;
    };
    audio = {};
    for (const key of Object.keys(audioRaw)) {
      if (!['music', 'combat', 'passages'].includes(key))
        err('book.yaml', `Unknown audio setting '${key}'`);
    }
    const music = track(audioRaw.music, 'audio.music');
    if (music !== undefined) audio.music = music;
    const combat = track(audioRaw.combat, 'audio.combat');
    if (combat !== undefined) audio.combat = combat;
    const overrides: Record<string, string | null> = Object.create(null);
    for (const [id, value] of Object.entries(mapping('passages', audioRaw, 'audio.passages'))) {
      if (!Object.hasOwn(passages, id)) {
        err('book.yaml', `audio.passages: unknown passage '${id}'`);
        continue;
      }
      const t = track(value, `audio.passages.${id}`);
      if (t !== undefined) overrides[id] = t;
    }
    if (Object.keys(overrides).length) audio.passages = overrides;
  }

  // Triggers
  const triggers: Trigger[] = [];
  const rawTriggers = meta.triggers ?? [];
  if (!Array.isArray(rawTriggers)) err('book.yaml', "'triggers' must be a list");
  else
    rawTriggers.forEach((t: unknown, i: number) => {
      if (!isObj(t) || typeof t.if !== 'string' || typeof t.goto !== 'string') {
        err('book.yaml', `triggers[${i}] needs text 'if' and 'goto' fields`);
        return;
      }
      try {
        triggers.push({ cond: parseExpr(t.if), source: t.if, goto: t.goto });
      } catch (e) {
        err('book.yaml', `triggers[${i}]: ${(e as Error).message}`);
      }
      if (!passages[t.goto]) err('book.yaml', `triggers[${i}] goes to unknown passage '${t.goto}'`);
    });

  // Every flag that a passage sets counts as declared.
  const flagIds = new Set(Object.keys(flags));
  for (const p of Object.values(passages)) {
    walkNodes(p.body, (n) => {
      if (n.kind !== 'effect' || n.effect.kind !== 'set') return;
      const [ns, key] = splitRef(n.effect.target);
      if (ns === 'flag' || (!ns && !statIds.has(key) && !itemIds.has(key))) {
        if (RESERVED.has(key))
          err(`${p.file}:${p.line}`, `'${key}' is a reserved word and can't be used as a flag`);
        else if (readsAsDice(key))
          err(`${p.file}:${p.line}`, `'${key}' reads as a dice roll and can't be used as a flag`);
        flagIds.add(key);
      }
    });
  }

  const checkExpr = (expr: Expr, where: string, allowDice = true, allowKidsLevel = false) => {
    const visit = (e: Expr): void => {
      switch (e.kind) {
        case 'ident': {
          const [ns, key] = splitRef(e.name);
          if (ns === undefined) {
            if (key === 'level' || key === 'xp') return;
            if (!statIds.has(key) && !flagIds.has(key) && !itemIds.has(key))
              err(where, `Unknown name '${key}' (not a stat, item or flag)`);
          } else if (ns === 'stat') {
            if (!statIds.has(key)) err(where, `Unknown stat '${key}'`);
          } else if (ns === 'flag') {
            if (!flagIds.has(key)) err(where, `Unknown flag '${key}'`);
          } else if (ns === 'item') {
            if (!itemIds.has(key)) err(where, `Unknown item '${key}'`);
          } else if (ns === 'visited') {
            if (!passages[key]) err(where, `Unknown passage '${key}'`);
          } else if (ns === 'npc') {
            if (!npcIds.has(key)) err(where, `Unknown NPC '${key}'`);
          } else if (ns === 'player') {
            if (key !== 'name' && key !== 'origin')
              err(where, `Unknown reference '${e.name}' (use player.name or player.origin)`);
          } else if (allowKidsLevel && audience === 'kids' && e.name === 'kids.skillLevel') {
            return;
          } else err(where, `Unknown reference '${e.name}'`);
          return;
        }
        case 'dice':
          if (!allowDice) err(where, 'Dice rolls are not allowed here');
          return;
        case 'unary':
          return visit(e.arg);
        case 'binary':
          visit(e.left);
          return visit(e.right);
        case 'call': {
          const [lo, hi] = ARITY[e.name];
          if (e.args.length < lo || e.args.length > hi)
            err(where, `${e.name}() takes ${lo === hi ? lo : `${lo}-${hi}`} argument(s)`);
          if (e.name === 'has' || e.name === 'count' || e.name === 'visited') {
            const name = nameArg(e.args[0]);
            if (!name) err(where, `${e.name}() needs a name as its first argument`);
            else if (e.name === 'visited' ? !passages[name] : !itemIds.has(name)) {
              err(where, `Unknown ${e.name === 'visited' ? 'passage' : 'item'} '${name}'`);
            }
            e.args.slice(1).forEach(visit);
          } else e.args.forEach(visit);
          return;
        }
        default:
          return;
      }
    };
    visit(expr);
  };

  triggers.forEach((t, i) => checkExpr(t.cond, `book.yaml triggers[${i}]`, false));

  let journal: JournalDef | undefined;
  if (meta.journal !== undefined) {
    const config = mapping('journal');
    journal = { decisions: [], discoveries: [], leads: [] };
    for (const key of Object.keys(config)) {
      if (!['decisions', 'discoveries', 'leads'].includes(key))
        err('book.yaml', `Unknown journal section '${key}' (use decisions, discoveries or leads)`);
    }
    for (const section of ['decisions', 'discoveries', 'leads'] as const) {
      for (const [id, def] of Object.entries(mapping(section, config, `journal.${section}`))) {
        const where = `book.yaml journal.${section}.${id}`;
        const entry: Obj | undefined =
          typeof def === 'string' ? { text: def, if: id } : isObj(def) ? def : undefined;
        if (
          !ID_RE.test(id) ||
          !entry ||
          typeof entry.text !== 'string' ||
          !entry.text.trim() ||
          (entry.if !== undefined && typeof entry.if !== 'string') ||
          (entry.until !== undefined && typeof entry.until !== 'string')
        ) {
          err(
            'book.yaml',
            `Journal entry '${section}.${id}' needs a valid id, text and text conditions`,
          );
          continue;
        }
        if (entry.until !== undefined && section !== 'leads') {
          err('book.yaml', `Journal entry '${section}.${id}': only leads can use 'until'`);
          continue;
        }
        const source = (entry.if as string | undefined) ?? id;
        try {
          const note: JournalNote = { id, text: entry.text, cond: parseExpr(source), source };
          checkExpr(note.cond, where, false);
          if (typeof entry.until === 'string') {
            note.until = parseExpr(entry.until);
            note.untilSource = entry.until;
            checkExpr(note.until, where, false);
          }
          journal[section].push(note);
        } catch (e) {
          err('book.yaml', `journal.${section}.${id}: ${(e as Error).message}`);
        }
      }
    }
  }

  for (const p of Object.values(passages)) {
    const where = `${p.file}:${p.line} (${p.id})`;
    let combats = 0;
    let shops = 0;
    let hasOtherAction = false;
    const learningLines: number[] = [];
    walkNodes(p.body, (n) => {
      switch (n.kind) {
        case 'learning': {
          const location = `${p.file}:${n.line} (${p.id})`;
          if (learningLines.length)
            err(location, 'Only one learning interaction is allowed per passage');
          learningLines.push(n.line);
          if (!passages[n.interaction.target])
            err(location, `Learning interaction goes to unknown passage '${n.interaction.target}'`);
          return;
        }
        case 'shop':
          shops++;
          if (!merchants.some((merchant) => merchant.id === n.merchant))
            err(where, `Unknown merchant '${n.merchant}'`);
          return;
        case 'combat':
          combats++;
          for (const id of [n.combat.enemy, ...(n.combat.enemyGroup ?? [])])
            if (!enemies.some((enemy) => enemy.id === id)) err(where, `Unknown enemy '${id}'`);
          for (const target of [
            n.combat.victory,
            n.combat.defeat,
            ...(n.combat.flee ? [n.combat.flee] : []),
          ]) {
            if (!passages[target]) err(where, `Combat goes to unknown passage '${target}'`);
          }
          return;
        case 'interp':
          return checkExpr(n.expr, where);
        case 'if':
          return checkExpr(n.cond, where);
        case 'choice':
          hasOtherAction = true;
          if (!passages[n.choice.target])
            err(where, `Choice "${n.choice.text}" goes to unknown passage '${n.choice.target}'`);
          if (n.choice.cond) checkExpr(n.choice.cond, where, true, n.choice.mode === 'hide');
          return;
        case 'check':
          hasOtherAction = true;
          for (const t of [n.check.success, n.check.failure])
            if (!passages[t]) err(where, `Check goes to unknown passage '${t}'`);
          return checkExpr(n.check.expr, where);
        case 'effect': {
          const ef = n.effect;
          if (ef.kind === 'xp') {
            if (!leveling) err(where, 'XP awards require leveling settings');
            const amount = ef.amount;
            let constant = true;
            walkExpr(amount, (expr) => {
              if (expr.kind === 'ident' || expr.kind === 'dice' || expr.kind === 'call')
                constant = false;
            });
            if (constant) {
              const value = evaluate(amount, {
                book: { items },
                state: { stats: {}, flags: {}, inventory: {}, visited: {}, player },
              });
              if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
                err(where, 'XP awards must be non-negative whole numbers');
              }
            }
            return checkExpr(amount, where);
          }
          if (ef.kind === 'set') {
            const [ns, key] = splitRef(ef.target);
            if (ns === 'stat' && !statIds.has(key)) err(where, `Unknown stat '${key}'`);
            else if (ns === 'item' && !itemIds.has(key)) err(where, `Unknown item '${key}'`);
            else if (ns === 'npc' && !npcIds.has(key)) err(where, `Unknown NPC '${key}'`);
            else if (ns !== undefined && !['stat', 'item', 'flag', 'npc'].includes(ns))
              err(where, `Can't set '${ef.target}'`);
            return checkExpr(ef.value, where);
          }
          if (ef.kind === 'give' || ef.kind === 'take') {
            if (!itemIds.has(ef.item)) err(where, `Unknown item '${ef.item}'`);
          } else if (!statIds.has(ef.stat)) err(where, `Unknown stat '${ef.stat}'`);
          return checkExpr(ef.amount, where);
        }
        default:
          return;
      }
    });
    if (combats > 1) err(where, 'Only one combat directive is allowed per passage');
    if (shops > 1) err(where, 'Only one shop directive is allowed per passage');
    if (shops && combats) err(where, 'Shops and combat cannot share a passage');
    if (hasOtherAction || shops || combats) {
      for (const line of learningLines)
        err(
          `${p.file}:${line} (${p.id})`,
          'Learning interactions cannot share a passage with choices, checks, combat or shops',
        );
    }
  }

  // Reachability from the start passage (trigger destinations are reachable from anywhere).
  if (start && passages[start]) {
    const seen = new Set<string>();
    const queue = [start, ...triggers.map((t) => t.goto)].filter((id) => passages[id]);
    while (queue.length) {
      const id = queue.pop()!;
      if (seen.has(id)) continue;
      seen.add(id);
      walkNodes(passages[id].body, (n) => {
        const targets =
          n.kind === 'choice'
            ? [n.choice.target]
            : n.kind === 'check'
              ? [n.check.success, n.check.failure]
              : n.kind === 'combat'
                ? [n.combat.victory, n.combat.defeat, ...(n.combat.flee ? [n.combat.flee] : [])]
                : n.kind === 'learning'
                  ? [n.interaction.target]
                  : [];
        for (const t of targets) if (passages[t] && !seen.has(t)) queue.push(t);
      });
    }
    for (const p of Object.values(passages)) {
      if (!seen.has(p.id))
        err(`${p.file}:${p.line}`, `Passage '${p.id}' can't be reached from '${start}'`);
    }
  }

  if (errors.length) return { errors, warnings };
  const content = {
    slug,
    title,
    author,
    description,
    cover,
    start,
    player,
    stats,
    items,
    ...(skills.length ? { skills } : {}),
    enemies,
    inventory,
    flags,
    triggers,
    passages,
    ...(leveling ? { leveling } : {}),
    ...(origins.length ? { origins } : {}),
    ...(endings.length ? { endings } : {}),
    ...(journal ? { journal } : {}),
    ...(merchants.length ? { merchants } : {}),
    ...(npcs.length ? { npcs } : {}),
    ...(campaignOnly ? { campaignOnly } : {}),
  };
  return {
    book: {
      ...content,
      cover: artwork ? { ...cover, artwork } : cover,
      audience,
      ...(catalog ? { catalog } : {}),
      ...(audio ? { audio } : {}),
      version: hash(JSON.stringify(content)),
    },
    errors,
    warnings,
  };
}
