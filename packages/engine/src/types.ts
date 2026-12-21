import type { CombatLogLine, EngineMessage } from './messages';

/** A value that a flag or campaign state key can hold, or that an expression can produce. */
export type Value = number | boolean | string;

/** The pattern that ids of passages, stats, items, flags and other authored entries must match. */
export const ID_RE = /^[A-Za-z_]\w*$/;

/** A binary operator in a story expression. */
export type BinOp =
  | '||'
  | '&&'
  | '=='
  | '!='
  | '<'
  | '<='
  | '>'
  | '>='
  | '+'
  | '-'
  | '*'
  | '/'
  | '%';

/**
 * A parsed story expression.
 *
 * - `num`, `bool` and `str`: a literal value.
 * - `ident`: a name such as `hp`, `stat.hp` or `player.name`, looked up when evaluated.
 * - `dice`: a roll of `count` dice with `sides` sides each, such as `2d6`.
 * - `unary` and `binary`: an operator applied to one or two operands.
 * - `call`: a built-in function such as `has(item)` or `max(a, b)`.
 */
export type Expr =
  | { kind: 'num'; value: number }
  | { kind: 'bool'; value: boolean }
  | { kind: 'str'; value: string }
  | { kind: 'ident'; name: string }
  | { kind: 'dice'; count: number; sides: number }
  | { kind: 'unary'; op: '!' | '-'; arg: Expr }
  | { kind: 'binary'; op: BinOp; left: Expr; right: Expr }
  | { kind: 'call'; name: string; args: Expr[] };

/**
 * A passage effect, run when the player enters the passage.
 *
 * - `xp`: awards experience.
 * - `set`: sets a flag, stat, item count or NPC standing (`npc.<id>`) named by `target`.
 * - `give` and `take`: adds or removes copies of an item. Counts never drop below zero.
 * - `stat`: raises, lowers or sets a stat, clamped to its bounds.
 */
export type Effect =
  | { kind: 'xp'; amount: Expr }
  | { kind: 'set'; target: string; value: Expr }
  | { kind: 'give'; item: string; amount: Expr }
  | { kind: 'take'; item: string; amount: Expr }
  | { kind: 'stat'; stat: string; op: '+' | '-' | '='; amount: Expr };

/** An authored choice link (`[[text -> target]]`) in a passage. */
export interface Choice {
  /** The link text shown to the player. */
  text: string;
  /** The id of the passage the choice leads to. */
  target: string;
  /** The condition that enables the choice. Omit for a choice that is always available. */
  cond?: Expr;
  /** The source text of `cond`, shown as the requirement of a locked choice. */
  condSource?: string;
  /**
   * `hide` (from `| if:`) removes the choice; `lock` (from `| req:`) shows it disabled.
   * Set only together with `cond`.
   */
  mode?: 'hide' | 'lock';
}

/** An authored skill check (`{check: ...}`) that rolls dice and branches on the result. */
export interface Check {
  /** The expression to roll. The check succeeds when it is truthy. */
  expr: Expr;
  /** The source text of `expr`. */
  source: string;
  /** The id of the passage to enter on success. */
  success: string;
  /** The id of the passage to enter on failure. */
  failure: string;
  /** The button label. Omit to show `Roll <source>`. */
  label?: string;
}

/** An authored combat encounter (`{combat: ...}`) and the passages it can end in. */
export interface Combat {
  /** The id of the first enemy. */
  enemy: string;
  /** Additional enemies, in deterministic turn order. Repeated ids are separate enemies. */
  enemyGroup?: string[];
  /** The id of the passage to enter once every enemy is defeated or has retreated. */
  victory: string;
  /** The id of the passage to enter when the player's health reaches zero. */
  defeat: string;
  /** The id of the passage to enter after a successful escape. Omit to disallow fleeing. */
  flee?: string;
}

/** An enemy's damage per hit: a fixed amount, or `count` dice of `sides` sides plus `modifier`. */
export type EnemyDamage = number | { count: number; sides: number; modifier: number };

/** Built-in damage types; attacks without one are physical. */
export type DamageElement = 'physical' | 'fire' | 'frost' | 'lightning' | 'poison';

/**
 * How an enemy reacts to a damage type.
 *
 * - `weak`: takes half again as much damage, rounded up.
 * - `resist`: takes half damage, rounded down, but at least 1.
 * - `immune`: takes no damage.
 */
export type ElementAffinity = 'weak' | 'resist' | 'immune';

/**
 * A harmful timed combat status, lasting `rounds` rounds.
 *
 * - `poison` and `bleed`: deal `amount` damage each round.
 * - `weakened`: subtracts `amount` from attack and damage rolls.
 * - `stun`: skips the affected side's action each round. Has no `amount`.
 */
export type CombatDebuff =
  | { kind: 'poison' | 'bleed' | 'weakened'; rounds: number; amount: number }
  | { kind: 'stun'; rounds: number; amount?: never };

/** A beneficial timed combat status. Only the player can have one. */
export type CombatBuff = {
  /**
   * The kind of buff.
   *
   * - `strengthened`: adds `amount` to attack and damage rolls.
   * - `fortified`: adds `amount` to defense.
   * - `regen`: restores `amount` health each round, up to the maximum.
   */
  kind: 'strengthened' | 'fortified' | 'regen';
  /** The number of rounds the buff lasts. */
  rounds: number;
  /** The strength of the buff. */
  amount: number;
};

/** A timed combat status, harmful or beneficial. */
export type CombatStatus = CombatDebuff | CombatBuff;

/** A side in a fight. Every enemy in a group shares the `enemy` side. */
export type CombatSide = 'player' | 'enemy';

/**
 * A special behavior an enemy can have. Each kind may appear once per enemy. `below` is a
 * fraction of maximum health, strictly between 0 and 1, under which the ability triggers.
 *
 * - `heavy`: winds up on rounds divisible by `every`, then hits with `damageBonus` extra damage.
 * - `enrage`: gains `attackBonus` and `damageBonus` for the rest of the fight.
 * - `heal`: restores `amount` health once, instead of attacking.
 * - `flee`: retreats, which counts as a victory for the player.
 * - `inflict`: after a hit, applies `status` to the player with probability `chance` (0 to 1).
 */
export type EnemyAbility =
  | { kind: 'heavy'; every: number; damageBonus: number }
  | { kind: 'enrage'; below: number; attackBonus: number; damageBonus: number }
  | { kind: 'heal'; below: number; amount: number }
  | { kind: 'flee'; below: number }
  | ({ kind: 'inflict'; chance: number; rounds: number } & (
      | { status: 'poison' | 'bleed' | 'weakened'; amount: number }
      | { status: 'stun'; amount?: never }
    ));

/** An enemy's stat block, as compiled from a book or scaled from a bestiary template. */
export interface EnemyDef {
  /** The id used in combat directives. */
  id: string;
  /** The name shown in combat. */
  name: string;
  /** A relative path to a portrait image under the reader's public folder. Omit for none. */
  portrait?: string;
  /** The maximum and starting health. */
  hp: number;
  /** The bonus added to the enemy's d20 attack rolls. */
  attack: number;
  /** The number the player's attack roll must reach to hit. */
  defense: number;
  /** The damage dealt by each hit. */
  damage: EnemyDamage;
  /** The number the player's flee roll must reach to escape. */
  fleeDc: number;
  /** The XP awarded when the enemy is defeated or retreats. Omit to award none. */
  xp?: number;
  /** The level the enemy was scaled to, from 1. Set only on enemies built from a template. */
  level?: number;
  /** The id of the bestiary template the enemy was built from. Omitted for inline enemies. */
  stockId?: string;
  /** Special behaviors. Omit for an enemy that only attacks. */
  abilities?: EnemyAbility[];
  /** Disjoint lists of elements that deal extra, reduced or no damage to this enemy. */
  weak?: DamageElement[];
  /** Elements that deal half damage to this enemy. Omit for none. */
  resist?: DamageElement[];
  /** Elements that deal no damage to this enemy. Omit for none. */
  immune?: DamageElement[];
}

/** An enemy stat that grows with level. */
export type EnemyStat = 'hp' | 'attack' | 'defense' | 'damage' | 'fleeDc';

/** A shared bestiary template for an enemy, with its level-1 stats. */
export interface StockEnemy extends Omit<EnemyDef, 'level' | 'xp' | 'stockId'> {
  /**
   * The amount each stat gains per level above 1. Missing stats don't grow. For dice damage,
   * growth adds to the flat modifier.
   */
  growth: Partial<Record<EnemyStat, number>>;
}

/** An active fight, saved in the game state. The root fields describe the first enemy. */
export interface CombatState extends Combat {
  /** The first enemy's current health. */
  hp: number;
  /** The number of rounds played so far, starting from 0. */
  round: number;
  /** The combat log lines, oldest first. Saves from older versions hold English text lines. */
  log: CombatLogLine[];
  /** Runtime state for enemies after `enemy`; the first enemy keeps legacy root fields. */
  additionalEnemies?: CombatEnemyState[];
  /** Whether the first enemy has retreated. */
  enemyRetreated?: true;
  /** Dice and damage events for the fight report. Absent in older saves. */
  events?: CombatEvent[];
  /**
   * Active statuses on each side. The `enemy` list belongs to the first enemy. Absent in older
   * saves, where neither side is affected.
   */
  statuses?: Record<CombatSide, CombatStatus[]>;
  /**
   * The number of times each skill was used this fight and the round of its last use, by skill
   * id. Present only in books with skills.
   */
  skillUses?: Record<string, { uses: number; lastRound: number }>;
  /**
   * The first enemy's ability state: whether a heavy attack is pending, whether it has enraged
   * and whether it has used its heal.
   */
  enemyAbilityState?: {
    windingUp?: true;
    enraged?: true;
    healed?: true;
  };
}

/** The runtime state of an enemy after the first in a group fight. */
export interface CombatEnemyState {
  /** The enemy's id. */
  enemy: string;
  /** The enemy's current health. */
  hp: number;
  /** The enemy's active statuses. */
  statuses: CombatStatus[];
  /** The enemy's ability state, like {@link CombatState.enemyAbilityState}. */
  abilityState?: CombatState['enemyAbilityState'];
  /** Whether the enemy has retreated. */
  retreated?: true;
}

/**
 * Something that happened in a fight, recorded for the fight report.
 *
 * - `attack`: an attack roll. `roll` is the natural d20 and `damage` is absent on a miss.
 * - `healing-item`: the player used a healing item.
 * - `status-damage`: poison or bleed damaged a side.
 */
export type CombatEvent =
  | {
      kind: 'attack';
      attacker: CombatSide;
      roll: number;
      damage?: number;
      /** Zero-based target position; omitted in single-enemy fights. */
      target?: number;
      /** Player hits only, when not physical. */
      element?: DamageElement;
      /** Player hits only: the target's affinity to the hit's element, if it has one. */
      affinity?: ElementAffinity;
    }
  | { kind: 'healing-item' }
  | { kind: 'status-damage'; side: CombatSide; damage: number; target?: number };

/** A summary of a finished fight, shown after leaving combat. */
export interface CombatReport {
  /** The number of rounds the fight lasted. */
  rounds: number;
  /** The fight's events, oldest first. */
  events: CombatEvent[];
}

/**
 * A move the player makes in combat. `target` is the zero-based position of the enemy to act
 * on; it defaults to the first enemy still fighting.
 */
export type CombatAction =
  | { kind: 'attack'; target?: number }
  | { kind: 'defend' | 'flee' }
  | { kind: 'item'; item: string; target?: number }
  | { kind: 'skill'; skill: string; target?: number };

/**
 * One effect of a player skill. A skill's effects resolve in the order heal, buff, strike,
 * inflict.
 *
 * - `heal`: restores `amount` health, up to the maximum.
 * - `buff`: applies a status to the player from the next round.
 * - `strike`: attacks with flat bonuses, optionally with a damage type.
 * - `inflict`: applies a status to the target enemy from the next round.
 */
export type SkillEffect =
  | { kind: 'heal'; amount: number }
  | { kind: 'buff'; status: CombatBuff }
  | { kind: 'strike'; attackBonus: number; damageBonus: number; element?: DamageElement }
  | { kind: 'inflict'; status: CombatDebuff };

/** A player skill usable in combat, with either one `effect` or a list of `effects`. */
export type SkillDef = {
  /** The skill's id. */
  id: string;
  /** The name shown on the skill button. */
  name: string;
  /** A description of what the skill does, shown to the player. */
  description: string;
  /**
   * The number of rounds that must pass between uses; `1` means one round in between. Omit to
   * allow use on consecutive rounds.
   */
  cooldown?: number;
  /** The most times the skill can be used in one fight. Omit for no limit. */
  usesPerFight?: number;
} & ({ effect: SkillEffect; effects?: never } | { effects: SkillEffect[]; effect?: never });

/**
 * The puzzle part of a learning interaction, safe to show to the player.
 *
 * - `spell`: build a word of `length` letters from letter `tiles`, which include distractors.
 * - `math`: count `objects` and answer `left operator right`, with numbers from 0 to `max`.
 */
type LearningPrompt =
  | { kind: 'spell'; tiles: string[]; length: number }
  | {
      kind: 'math';
      left: number;
      operator: '+' | '-';
      right: number;
      objects: string;
      max: number;
    };

/** An authored learning interaction (`{spell: ...}` or `{math: ...}`), including its answer. */
export type LearningInteraction = LearningPrompt & {
  /** The correct answer: a lowercase word, or a whole number. */
  solution: string | number;
  /** The id of the passage to enter after a correct answer or the demonstration. */
  target: string;
  /** One or two hints, shown after the first and second misses. */
  hints: string[];
  /** The text that narrates a character demonstrating the answer after the third miss. */
  demonstration: string;
};

/** The learning interaction in the current scene, without its answer, and the misses so far. */
export type SceneLearning = LearningPrompt & { attempts: number };

/** Feedback after a missed learning answer: a hint, or the demonstration with the answer. */
export type LearningFeedback =
  | { kind: 'hint'; text: string }
  | { kind: 'reveal'; text: string; solution: string | number };

/**
 * A node of a parsed passage body.
 *
 * - `text`: Markdown text.
 * - `interp`: an interpolated expression (`{{expr}}`).
 * - `if`: a conditional block with `then` and `else` branches.
 * - `effect`, `choice`, `shop`, `learning`, `combat` and `check`: a directive. `line` is the
 *   1-based line of a learning directive in its file.
 */
export type StoryNode =
  | { kind: 'text'; text: string }
  | { kind: 'interp'; expr: Expr }
  | { kind: 'if'; cond: Expr; then: StoryNode[]; else: StoryNode[] }
  | { kind: 'effect'; effect: Effect }
  | { kind: 'choice'; choice: Choice }
  | { kind: 'shop'; merchant: string }
  | { kind: 'learning'; interaction: LearningInteraction; line: number }
  | { kind: 'combat'; combat: Combat }
  | { kind: 'check'; check: Check };

/** A conditional block (`{if: ...}`) in a passage body. */
export type IfNode = Extract<StoryNode, { kind: 'if' }>;

/** A compiled passage. */
export interface Passage {
  /** The passage id from its `## id` heading. */
  id: string;
  /** The parsed passage text and directives. */
  body: StoryNode[];
  /** The name of the Markdown file the passage is in. */
  file: string;
  /** The 1-based line of the passage heading in its file. */
  line: number;
}

/** A stat declared in a book, such as health. */
export interface StatDef {
  /** The stat's id. */
  id: string;
  /** The name shown on the character sheet. */
  name: string;
  /** The starting value. */
  default: number;
  /** The lowest base value. Omit for no lower bound. */
  min?: number;
  /** The highest base value. Omit for no upper bound. */
  max?: number;
  /** Whether the stat is hidden from the character sheet and level-up screen. */
  hidden?: boolean;
}

/** An item in a book's catalog. */
export interface ItemDef {
  /** The item's id. */
  id: string;
  /** The name shown in the inventory. */
  name: string;
  /** A description shown as a tooltip. Omit for none. */
  description?: string;
  /** The health one use restores, up to the maximum. Omit for an item that doesn't heal. */
  heal?: number;
  /** The player debuffs one use removes in combat: a list of kinds, or `all`. */
  cures?: 'all' | CombatDebuff['kind'][];
  /** A debuff one use applies to the target enemy in combat. */
  inflicts?: CombatDebuff;
  /** A buff one use applies to the player in combat. */
  buffs?: CombatBuff;
  /** Stat modifiers, by stat id, applied while the item is equipped. Omit for non-gear. */
  equip?: Record<string, number>;
  /** Equipment only: the damage type of the player's attacks while it is equipped. */
  element?: DamageElement;
}

/** An item a merchant sells. */
export interface MerchantOffer {
  /** The id of the item. */
  item: string;
  /** The purchase price, in the merchant's currency. */
  price: number;
  /** The price the merchant pays for one copy. Omit if the merchant doesn't buy the item. */
  buyBack?: number;
  /** The number of copies in stock at the start. Omit for unlimited stock. */
  stock?: number;
}

/** A merchant that a passage's `{shop: ...}` directive opens. */
export interface MerchantDef {
  /** The merchant's id. */
  id: string;
  /** The shop name shown to the player. */
  name: string;
  /** The id of the item used as money. */
  currency: string;
  /** The items for sale. */
  inventory: MerchantOffer[];
}

/** A character whose standing with the player is tracked as `npc.<id>`. */
export interface NpcDef {
  /** The NPC's id. */
  id: string;
  /** The name shown on the character sheet and in the journal. */
  name: string;
  /** Omit to keep the NPC unknown until a standing effect introduces them. */
  standing?: number;
  /** Label -> minimum standing; the lowest label also covers lower values. */
  thresholds: Record<string, number>;
}

/** A background the player can choose before a fresh run. */
export interface OriginDef {
  /** The ids of the skills the origin grants. Omit for none. */
  skills?: string[];
  /** The origin's id, readable as `player.origin`. */
  id: string;
  /** The name shown in the origin picker. */
  name: string;
  /** A description shown in the origin picker. */
  description: string;
  /** Starting stat values, by stat id, that replace the book defaults. */
  stats: Record<string, number>;
  /** Starting item counts, by item id, that replace the book defaults. */
  inventory: Record<string, number>;
}

/** A named ending. */
export interface EndingDef {
  /** The id of the ending passage. */
  passage: string;
  /** The ending's title, shown when it is reached. */
  title: string;
}

/** An author-defined journal note, shown while its condition holds. */
export interface JournalNote {
  /** The note's id. */
  id: string;
  /** The note's text. */
  text: string;
  /** The condition under which the note is shown. */
  cond: Expr;
  /** The source text of `cond`. */
  source: string;
  /** Leads only: the lead is resolved once this condition holds. */
  until?: Expr;
  /** The source text of `until`. */
  untilSource?: string;
}

/** A book's authored journal notes, by section. */
export interface JournalDef {
  /** Notes about decisions the player made. */
  decisions: JournalNote[];
  /** Notes about things the player found out. */
  discoveries: JournalNote[];
  /** Open tasks, which can be marked resolved. */
  leads: JournalNote[];
}

/** One move the player made, recorded in the save so a run can be picked up later. */
export interface JournalEntry {
  /** The game's turn counter when the move was made. */
  turn: number;
  /** The passage where the move was made. */
  passage: string;
  /** The kind of move. */
  kind: 'choice' | 'check' | 'combat';
  /** The choice text, or for checks and fights in older saves, an English description. */
  text?: string;
  /** The check or fight and its outcome. Left out for choices and in older saves. */
  message?: EngineMessage;
}

/** The player character's identity. */
export interface PlayerState {
  /** The player character's name. */
  name: string;
  /** The id of the chosen origin. Absent when the run has no origin. */
  origin?: string;
}

/** A global rule, checked after every passage, that sends the player to another passage. */
export interface Trigger {
  /** The condition that fires the trigger. */
  cond: Expr;
  /** The source text of `cond`. */
  source: string;
  /** The id of the passage to go to. */
  goto: string;
}

/** Music track ids from the reader's audio catalog; `null` plays silence. */
export interface BookAudio {
  /** The book's default track. Omit to use the reader's default. */
  music?: string | null;
  /** The track while a fight is active. Omit to use the reader's default. */
  combat?: string | null;
  /** Tracks for specific passages, by passage id. Combat music takes precedence. */
  passages?: Record<string, string | null>;
}

/** Track ids use lowercase letters, digits and dashes; `none` means silence. */
export const TRACK_RE = /^[a-z0-9][a-z0-9-]*$/;

/** The reading levels an adult can choose for kids books, easiest first. */
export const KIDS_SKILL_LEVELS = ['level-1', 'level-2'] as const;
/** A reading level for kids books, readable in stories as `kids.skillLevel`. */
export type KidsSkillLevel = (typeof KIDS_SKILL_LEVELS)[number];
/** The reading level used when none is chosen. */
export const DEFAULT_KIDS_SKILL_LEVEL: KidsSkillLevel = 'level-1';

/** The allowed values of a catalog entry's `length`, shortest first. */
export const CATALOG_LENGTHS = ['short', 'medium', 'long'] as const;
/** The allowed values of a catalog entry's `difficulty`, easiest first. */
export const CATALOG_DIFFICULTIES = ['easy', 'standard', 'challenging'] as const;

/** Browse metadata; does not affect gameplay or save compatibility. */
export interface CatalogMetadata {
  /** Unique lowercase genre tags, with hyphens between words. Omit for none. */
  genres?: string[];
  /** The length of a typical playthrough. Omit if unknown. */
  length?: (typeof CATALOG_LENGTHS)[number];
  /** The expected challenge. Omit if unknown. */
  difficulty?: (typeof CATALOG_DIFFICULTIES)[number];
}

/** How a book or campaign's cover looks in the library. */
export interface CoverDef {
  /** The emoji on the cover badge. */
  emoji: string;
  /** The CSS color of the cover. */
  color: string;
  /** The id of a paperback cover image. Omit to show the emoji badge instead. */
  artwork?: string;
}

/** A compiled book: its settings, catalogs and passages. */
export interface BookDef {
  /** The book's URL slug, from its folder name. */
  slug: string;
  /** The book's title. */
  title: string;
  /** The book's author. */
  author: string;
  /** A description shown on the library card. */
  description: string;
  /** The book's cover. */
  cover: CoverDef;
  /** The id of the first passage. */
  start: string;
  /** The default player name and an optional portrait image path. */
  player: { name: string; portrait?: string };
  /** The book's stats. */
  stats: StatDef[];
  /** The book's item catalog. */
  items: ItemDef[];
  /** The book's enemies. */
  enemies: EnemyDef[];
  /** The book's merchants. Omit for none. */
  merchants?: MerchantDef[];
  /** The NPCs whose standing is tracked. Omit for none. */
  npcs?: NpcDef[];
  /** The book's skills. Omit for none. */
  skills?: SkillDef[];
  /**
   * Leveling settings: cumulative XP `thresholds` starting at 0, stat points per level, and skill
   * ids granted at each minimum level. Omit for a book without leveling.
   */
  leveling?: { thresholds: number[]; pointsPerLevel: number; skills?: Record<number, string[]> };
  /** The origins the player can choose from. Omit for a book without origins. */
  origins?: OriginDef[];
  /** The book's named endings. Omit for none. */
  endings?: EndingDef[];
  /** The book's authored journal notes. Omit for none. */
  journal?: JournalDef;
  /** Starting item counts, by item id. */
  inventory: Record<string, number>;
  /** Starting flag values, by flag name. */
  flags: Record<string, Value>;
  /** Global rules checked after every passage. */
  triggers: Trigger[];
  /** The book's passages, by id. */
  passages: Record<string, Passage>;
  /** Presentation only, so it is excluded from `version`. */
  audio?: BookAudio;
  /** Compiled books default to general; synthetic books may omit it. */
  audience?: 'general' | 'kids';
  /** Library browse metadata. Omit for none. */
  catalog?: CatalogMetadata;
  /** Runtime reader preference, not authored content or saved game state. */
  kidsSkillLevel?: KidsSkillLevel;
  /** Hidden from the library shelf; the book is meant to be played inside a campaign. */
  campaignOnly?: boolean;
  /** Content hash, used to detect saves made against an older edition of the book. */
  version: string;
}

/** One dice term of a check and what it rolled. */
export interface DiceRoll {
  /** The dice notation, such as `2d6`. */
  notation: string;
  /** The number of sides on each die. */
  sides: number;
  /** The face each die showed, in roll order. */
  values: number[];
  /** The sum of `values`. */
  total: number;
}

/** The outcome of a check. */
export interface RollResult {
  /** The check's label. Left out when the book gives none; show "Roll" and `source` instead. */
  label?: string;
  /** The source text of the check's expression. */
  source: string;
  /** The dice rolled for the check. */
  rolls: DiceRoll[];
  /** The left-hand value of a comparison check. Absent for other checks. */
  left?: number;
  /** The comparison operator. Absent for checks that aren't comparisons. */
  op?: string;
  /** The right-hand value of a comparison check. Absent for other checks. */
  right?: number;
  /** Whether the check succeeded. */
  success: boolean;
}

/** A choice as presented in the current scene. */
export interface SceneChoice {
  /** The choice's index in `Scene.choices`, used to pick it. */
  id: number;
  /** The rendered choice text. */
  text: string;
  /** The id of the passage the choice leads to. */
  target: string;
  /** Whether the choice is shown but can't be picked. */
  locked: boolean;
  /** The source text of the unmet condition. Set only when the choice is locked. */
  requirement?: string;
}

/** A check as presented in the current scene. */
export interface SceneCheck {
  /** The check's index in `Scene.checks`, used to roll it. */
  id: number;
  /**
   * The text on the check's button. Left out when the book gives none; show "Roll" and `source`
   * instead.
   */
  label?: string;
  /** The source text of the check's expression. */
  source: string;
  /** The expression to roll. */
  expr: Expr;
  /** The id of the passage to go to on success. */
  success: string;
  /** The id of the passage to go to on failure. */
  failure: string;
}

/** What the player sees and can do in the current passage. */
export interface Scene {
  /** The id of the current passage. */
  passageId: string;
  /** The passage text as Markdown, with interpolated values HTML-escaped. */
  markdown: string;
  /** The choices on offer. */
  choices: SceneChoice[];
  /** The checks on offer. */
  checks: SceneCheck[];
  /** Whether the passage is an ending, with no way forward. */
  ending: boolean;
  /** The id of the merchant whose shop is open. Absent when there is no shop. */
  shop?: string;
  /** The learning interaction in the passage. Absent when there is none. */
  learning?: SceneLearning;
  /** The check that led here. Absent when the player arrived another way. */
  lastRoll?: RollResult;
  /** The log of the fight that led here. Absent when the player arrived another way. */
  combatLog?: CombatLogLine[];
  /** The summary of the fight that led here. Absent when the player arrived another way. */
  combatReport?: CombatReport;
}

/** A snapshot of the state a gate was first evaluated against during this passage visit. */
export interface SceneEvalContext {
  /** NPC standing by id. Absent in older saves. */
  standing?: Record<string, number>;
  /** Effective stats at the last render of a learning gate. */
  learningStats?: Record<string, number>;
  /** Flag values by name. */
  flags: Record<string, Value>;
  /** Item counts by id. */
  inventory: Record<string, number>;
  /** Visit counts by passage id. */
  visited: Record<string, number>;
  /** The player's identity. */
  player: PlayerState;
  /** The player's experience points. */
  xp: number;
  /** The player's level. */
  level: number;
}

/** A saved game in progress. */
export interface GameState {
  /** The save format version. */
  format: 1;
  /** The slug of the book being played. */
  bookSlug: string;
  /** The `version` of the book the save was made with. */
  bookVersion: string;
  /** Base stat values by id, without equipment modifiers. */
  stats: Record<string, number>;
  /** Item counts by id. */
  inventory: Record<string, number>;
  /** Flag values by name. */
  flags: Record<string, Value>;
  /** The number of times each passage has been entered, by passage id. */
  visited: Record<string, number>;
  /** The player's identity. */
  player: PlayerState;
  /** The id of the equipped item. Absent when nothing is equipped. */
  equipment?: string;
  /** Remaining finite stock by merchant and item; missing entries use authored stock. */
  shopStock?: Record<string, Record<string, number>>;
  /** Known NPCs only; missing entries read the authored starting value or zero. */
  standing?: Record<string, number>;
  /** NPC standing set by a passage, rather than initialized by a campaign import. */
  introducedNpcs?: string[];
  /** Current RNG state, so rolls are reproducible across save/load. */
  rng: number;
  /** Original run seed; absent in saves created before seed sharing. */
  runSeed?: number;
  /** The number of moves made this run. */
  turn: number;
  /** Seed and cached gate dice for repeatable choice refreshes in this passage visit. */
  sceneSeed: number;
  /** Dice already rolled for each gate in this passage visit, by gate key. */
  sceneDice: Record<string, number[]>;
  /** The state each gate was first evaluated against in this passage visit, by gate key. */
  sceneContexts: Record<string, SceneEvalContext>;
  /** The player's experience points. */
  xp: number;
  /** The player's level, starting at 1. */
  level: number;
  /** Unspent stat points from leveling up. */
  statPoints: number;
  /** Moves made this run, oldest first (capped). */
  journal: JournalEntry[];
  /** The current scene. */
  scene: Scene;
  /** The fight in progress. Absent outside combat. */
  combat?: CombatState;
}

/**
 * Where an adventure stands in a campaign: `locked` (not yet playable), `available`,
 * `completed` (reached a named ending) or `closed` (permanently unavailable).
 */
export type AdventureStatus = 'locked' | 'available' | 'completed' | 'closed';

/** A campaign expression with its source text. */
export interface CampaignCondition {
  /** The parsed expression. */
  expr: Expr;
  /** The expression's source text. */
  source: string;
}

/** One export rule; the first rule whose condition holds sets the campaign value. */
export interface ExportRule {
  /** The book condition under which the rule applies. Omit for a rule that always applies. */
  cond?: Expr;
  /** The source text of `cond`. */
  condSource?: string;
  /** The book expression that gives the value. */
  value: Expr;
  /** The source text of `value`. */
  valueSource: string;
}

/** A campaign value set from a finished adventure. */
export interface CampaignExport {
  /** Campaign state key. */
  target: string;
  /** The rules tried in order. */
  rules: ExportRule[];
}

/** A book value set from campaign state when an adventure starts. */
export interface CampaignImport {
  /** Book reference to set: a stat, item, flag or `npc.<id>`. */
  target: string;
  /** The campaign expression that gives the value. */
  expr: Expr;
  /** The source text of `expr`. */
  source: string;
}

/** An adventure in a campaign. */
export interface CampaignAdventureDef {
  /** The adventure's id. */
  id: string;
  /** The slug of the book to play. */
  book: string;
  /** When the adventure unlocks. Omit to make it available only if listed in `start`. */
  available?: CampaignCondition;
  /** When the adventure closes for good. Checked before `available`. Omit to never close it. */
  closed?: CampaignCondition;
  /** The hub text while the adventure is locked. Omit for none. */
  lockedText?: string;
  /** The hub text once the adventure is closed. Omit for none. */
  closedText?: string;
  /** Hide the adventure in the hub while it is locked or closed. */
  hidden?: boolean;
  /** The campaign values set when the adventure is completed. */
  exports: CampaignExport[];
  /** The book values set when the adventure starts. */
  imports: CampaignImport[];
}

/** Literal text or a `{{campaign expression}}` in a consequence line. */
export type ConsequencePart = { text: string } | { expr: Expr; source: string };

/** A line shown on the campaign hub while its condition holds. */
export interface CampaignConsequence {
  /** The condition for showing the line. Omit to always show it. */
  if?: CampaignCondition;
  /** Source text, including any `{{interpolation}}`. */
  text: string;
  /** The parsed text. */
  parts: ConsequencePart[];
}

/** A compiled campaign: a series of adventures sharing a character and state. */
export interface CampaignDef {
  /** The campaign's URL slug, from its folder name. */
  slug: string;
  /** The campaign's title. */
  title: string;
  /** The campaign's author. */
  author: string;
  /** A description shown on the library card. */
  description: string;
  /** Library browse metadata. Omit for none. */
  catalog?: CatalogMetadata;
  /** The campaign's cover. */
  cover: CoverDef;
  /** Adventures available when the campaign begins. */
  start: string[];
  /** The default player name. */
  player: { name: string };
  /** Shared character values carried between adventures. */
  character: { stats: string[]; items: string[]; leveling: boolean };
  /** Origin ids declared by every adventure book. */
  origins: string[];
  /** Starting campaign state values, by key. */
  state: Record<string, Value>;
  /** The campaign's adventures. */
  adventures: CampaignAdventureDef[];
  /** Hub lines describing what has carried over, in file order. */
  consequences: CampaignConsequence[];
  /** Content hash, used to detect saves made against an older edition of the campaign. */
  version: string;
}

/** The character carried between a campaign's adventures. */
export interface CampaignCharacter {
  /** The player character's name. */
  name: string;
  /** The id of the chosen origin. Absent before one is chosen or without origins. */
  origin?: string;
  /** Shared stat values, by id. */
  stats: Record<string, number>;
  /** Shared item counts, by id. */
  inventory: Record<string, number>;
  /** The id of the equipped shared item. Absent when nothing is equipped. */
  equipment?: string;
  /** The character's experience points. */
  xp: number;
  /** The character's level. */
  level: number;
  /** Unspent stat points from leveling up. */
  statPoints: number;
}

/** A campaign's record of one adventure. */
export interface AdventureRecord {
  /** Where the adventure stands. */
  status: AdventureStatus;
  /** Ending passage reached, for completed adventures. */
  ending?: string;
  /** Recap captured at completion; absent in saves made before the codex. */
  codex?: { lore: string[]; npcs: string[] };
}

/** The committed state of a campaign run. */
export interface CampaignProgress {
  /** The shared character. */
  character: CampaignCharacter;
  /** Campaign state values, by key. */
  state: Record<string, Value>;
  /** The record of each adventure, by adventure id. */
  adventures: Record<string, AdventureRecord>;
}

/** Campaign progress as it was before an adventure was played. */
export interface CampaignCheckpoint {
  /** The id of the adventure played after this point. */
  adventure: string;
  /** The progress before that adventure. */
  progress: CampaignProgress;
}

/** A saved campaign run. */
export interface CampaignSave extends CampaignProgress {
  /** The save format version. */
  format: 1;
  /** The slug of the campaign being played. */
  campaignSlug: string;
  /** The `version` of the campaign the save was made with. */
  campaignVersion: string;
  /** Oldest first; rewinding to one discards it and everything after it. */
  checkpoints: CampaignCheckpoint[];
  /** The adventure being played. Progress only changes when it is committed. */
  current?: { adventure: string; game: GameState };
}
