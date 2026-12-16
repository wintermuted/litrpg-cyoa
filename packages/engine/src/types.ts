export type Value = number | boolean | string;

/** Identifiers for passages, stats, items and flags. */
export const ID_RE = /^[A-Za-z_]\w*$/;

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

export type Expr =
  | { kind: 'num'; value: number }
  | { kind: 'bool'; value: boolean }
  | { kind: 'str'; value: string }
  | { kind: 'ident'; name: string }
  | { kind: 'dice'; count: number; sides: number }
  | { kind: 'unary'; op: '!' | '-'; arg: Expr }
  | { kind: 'binary'; op: BinOp; left: Expr; right: Expr }
  | { kind: 'call'; name: string; args: Expr[] };

export type Effect =
  | { kind: 'xp'; amount: Expr }
  | { kind: 'set'; target: string; value: Expr }
  | { kind: 'give'; item: string; amount: Expr }
  | { kind: 'take'; item: string; amount: Expr }
  | { kind: 'stat'; stat: string; op: '+' | '-' | '='; amount: Expr };

export interface Choice {
  text: string;
  target: string;
  cond?: Expr;
  condSource?: string;
  /** `hide` (from `| if:`) removes the choice; `lock` (from `| req:`) shows it disabled. */
  mode?: 'hide' | 'lock';
}

export interface Check {
  expr: Expr;
  source: string;
  success: string;
  failure: string;
  label?: string;
}

export interface Combat {
  enemy: string;
  /** Additional enemies, in deterministic turn order. Repeated ids are separate enemies. */
  enemyGroup?: string[];
  victory: string;
  defeat: string;
  flee?: string;
}

export type EnemyDamage = number | { count: number; sides: number; modifier: number };

/** Built-in damage types; attacks without one are physical. */
export type DamageElement = 'physical' | 'fire' | 'frost' | 'lightning' | 'poison';

export type ElementAffinity = 'weak' | 'resist' | 'immune';

export type CombatDebuff =
  | { kind: 'poison' | 'bleed' | 'weakened'; rounds: number; amount: number }
  | { kind: 'stun'; rounds: number; amount?: never };

export type CombatBuff = {
  kind: 'strengthened' | 'fortified' | 'regen';
  rounds: number;
  amount: number;
};

export type CombatStatus = CombatDebuff | CombatBuff;

export type CombatSide = 'player' | 'enemy';

export type EnemyAbility =
  | { kind: 'heavy'; every: number; damageBonus: number }
  | { kind: 'enrage'; below: number; attackBonus: number; damageBonus: number }
  | { kind: 'heal'; below: number; amount: number }
  | { kind: 'flee'; below: number }
  | ({ kind: 'inflict'; chance: number; rounds: number } & (
      | { status: 'poison' | 'bleed' | 'weakened'; amount: number }
      | { status: 'stun'; amount?: never }
    ));

export interface EnemyDef {
  id: string;
  name: string;
  portrait?: string;
  hp: number;
  attack: number;
  defense: number;
  damage: EnemyDamage;
  fleeDc: number;
  xp?: number;
  level?: number;
  stockId?: string;
  abilities?: EnemyAbility[];
  /** Disjoint lists of elements that deal extra, reduced or no damage to this enemy. */
  weak?: DamageElement[];
  resist?: DamageElement[];
  immune?: DamageElement[];
}

export type EnemyStat = 'hp' | 'attack' | 'defense' | 'damage' | 'fleeDc';

export interface StockEnemy extends Omit<EnemyDef, 'level' | 'xp' | 'stockId'> {
  growth: Partial<Record<EnemyStat, number>>;
}

export interface CombatState extends Combat {
  hp: number;
  round: number;
  log: string[];
  /** Runtime state for enemies after `enemy`; the first enemy keeps legacy root fields. */
  additionalEnemies?: CombatEnemyState[];
  enemyRetreated?: true;
  events?: CombatEvent[];
  statuses?: Record<CombatSide, CombatStatus[]>;
  skillUses?: Record<string, { uses: number; lastRound: number }>;
  enemyAbilityState?: {
    windingUp?: true;
    enraged?: true;
    healed?: true;
  };
}

export interface CombatEnemyState {
  enemy: string;
  hp: number;
  statuses: CombatStatus[];
  abilityState?: CombatState['enemyAbilityState'];
  retreated?: true;
}

export type CombatEvent =
  | {
      kind: 'attack';
      attacker: CombatSide;
      roll: number;
      damage?: number;
      /** Zero-based target position; omitted on legacy single-enemy events. */
      target?: number;
      /** Player hits only, when not physical. */
      element?: DamageElement;
      affinity?: ElementAffinity;
    }
  | { kind: 'healing-item' }
  | { kind: 'status-damage'; side: CombatSide; damage: number; target?: number };

export interface CombatReport {
  rounds: number;
  events: CombatEvent[];
}

export type CombatAction =
  | { kind: 'attack'; target?: number }
  | { kind: 'defend' | 'flee' }
  | { kind: 'item'; item: string; target?: number }
  | { kind: 'skill'; skill: string; target?: number };

export type SkillEffect =
  | { kind: 'heal'; amount: number }
  | { kind: 'buff'; status: CombatBuff }
  | { kind: 'strike'; attackBonus: number; damageBonus: number; element?: DamageElement }
  | { kind: 'inflict'; status: CombatDebuff };

export type SkillDef = {
  id: string;
  name: string;
  description: string;
  cooldown?: number;
  usesPerFight?: number;
} & ({ effect: SkillEffect; effects?: never } | { effects: SkillEffect[]; effect?: never });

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

export type LearningInteraction = LearningPrompt & {
  solution: string | number;
  target: string;
  hints: string[];
  demonstration: string;
};

export type SceneLearning = LearningPrompt & { attempts: number };

export type LearningFeedback =
  | { kind: 'hint'; text: string }
  | { kind: 'reveal'; text: string; solution: string | number };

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

export type IfNode = Extract<StoryNode, { kind: 'if' }>;

export interface Passage {
  id: string;
  body: StoryNode[];
  file: string;
  line: number;
}

export interface StatDef {
  id: string;
  name: string;
  default: number;
  min?: number;
  max?: number;
  hidden?: boolean;
}

export interface ItemDef {
  id: string;
  name: string;
  description?: string;
  heal?: number;
  cures?: 'all' | CombatDebuff['kind'][];
  inflicts?: CombatDebuff;
  buffs?: CombatBuff;
  equip?: Record<string, number>;
  /** Equipment only: the damage type of the player's attacks while it is equipped. */
  element?: DamageElement;
}

export interface MerchantOffer {
  item: string;
  price: number;
  buyBack?: number;
  stock?: number;
}

export interface MerchantDef {
  id: string;
  name: string;
  currency: string;
  inventory: MerchantOffer[];
}

export interface NpcDef {
  id: string;
  name: string;
  /** Omit to keep the NPC unknown until a standing effect introduces them. */
  standing?: number;
  /** Label -> minimum standing; the lowest label also covers lower values. */
  thresholds: Record<string, number>;
}

export interface OriginDef {
  skills?: string[];
  id: string;
  name: string;
  description: string;
  stats: Record<string, number>;
  inventory: Record<string, number>;
}

export interface EndingDef {
  passage: string;
  title: string;
}

/** An author-defined journal note, shown while its condition holds. */
export interface JournalNote {
  id: string;
  text: string;
  cond: Expr;
  source: string;
  /** Leads only: the lead is resolved once this condition holds. */
  until?: Expr;
  untilSource?: string;
}

export interface JournalDef {
  decisions: JournalNote[];
  discoveries: JournalNote[];
  leads: JournalNote[];
}

/** One move the player made, recorded in the save so a run can be picked up later. */
export interface JournalEntry {
  turn: number;
  /** The passage where the move was made. */
  passage: string;
  kind: 'choice' | 'check' | 'combat';
  text: string;
}

export interface PlayerState {
  name: string;
  origin?: string;
}

export interface Trigger {
  cond: Expr;
  source: string;
  goto: string;
}

/** Music track ids from the reader's audio catalog; `null` plays silence. */
export interface BookAudio {
  music?: string | null;
  combat?: string | null;
  passages?: Record<string, string | null>;
}

/** Track ids use lowercase letters, digits and dashes; `none` means silence. */
export const TRACK_RE = /^[a-z0-9][a-z0-9-]*$/;

export const KIDS_SKILL_LEVELS = ['level-1', 'level-2'] as const;
export type KidsSkillLevel = (typeof KIDS_SKILL_LEVELS)[number];
export const DEFAULT_KIDS_SKILL_LEVEL: KidsSkillLevel = 'level-1';

export const CATALOG_LENGTHS = ['short', 'medium', 'long'] as const;
export const CATALOG_DIFFICULTIES = ['easy', 'standard', 'challenging'] as const;

/** Browse metadata; does not affect gameplay or save compatibility. */
export interface CatalogMetadata {
  genres?: string[];
  length?: (typeof CATALOG_LENGTHS)[number];
  difficulty?: (typeof CATALOG_DIFFICULTIES)[number];
}

export interface CoverDef {
  emoji: string;
  color: string;
  artwork?: string;
}

export interface BookDef {
  slug: string;
  title: string;
  author: string;
  description: string;
  cover: CoverDef;
  start: string;
  player: { name: string; portrait?: string };
  stats: StatDef[];
  items: ItemDef[];
  enemies: EnemyDef[];
  merchants?: MerchantDef[];
  npcs?: NpcDef[];
  skills?: SkillDef[];
  leveling?: { thresholds: number[]; pointsPerLevel: number; skills?: Record<number, string[]> };
  origins?: OriginDef[];
  endings?: EndingDef[];
  journal?: JournalDef;
  inventory: Record<string, number>;
  flags: Record<string, Value>;
  triggers: Trigger[];
  passages: Record<string, Passage>;
  /** Presentation only, so it is excluded from `version`. */
  audio?: BookAudio;
  /** Compiled books default to general; synthetic books may omit it. */
  audience?: 'general' | 'kids';
  catalog?: CatalogMetadata;
  /** Runtime reader preference, not authored content or saved game state. */
  kidsSkillLevel?: KidsSkillLevel;
  /** Hidden from the library shelf; the book is meant to be played inside a campaign. */
  campaignOnly?: boolean;
  /** Content hash, used to detect saves made against an older edition of the book. */
  version: string;
}

export interface DiceRoll {
  notation: string;
  sides: number;
  values: number[];
  total: number;
}

export interface RollResult {
  label: string;
  source: string;
  rolls: DiceRoll[];
  left?: number;
  op?: string;
  right?: number;
  success: boolean;
}

export interface SceneChoice {
  id: number;
  text: string;
  target: string;
  locked: boolean;
  requirement?: string;
}

export interface SceneCheck {
  id: number;
  label: string;
  source: string;
  expr: Expr;
  success: string;
  failure: string;
}

export interface Scene {
  passageId: string;
  markdown: string;
  choices: SceneChoice[];
  checks: SceneCheck[];
  ending: boolean;
  shop?: string;
  learning?: SceneLearning;
  lastRoll?: RollResult;
  combatLog?: string[];
  combatReport?: CombatReport;
}

export interface SceneEvalContext {
  standing?: Record<string, number>;
  /** Effective stats at the last render of a learning gate. */
  learningStats?: Record<string, number>;
  flags: Record<string, Value>;
  inventory: Record<string, number>;
  visited: Record<string, number>;
  player: PlayerState;
  xp: number;
  level: number;
}

export interface GameState {
  format: 1;
  bookSlug: string;
  bookVersion: string;
  stats: Record<string, number>;
  inventory: Record<string, number>;
  flags: Record<string, Value>;
  visited: Record<string, number>;
  player: PlayerState;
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
  turn: number;
  /** Seed and cached gate dice for repeatable choice refreshes in this passage visit. */
  sceneSeed: number;
  sceneDice: Record<string, number[]>;
  sceneContexts: Record<string, SceneEvalContext>;
  xp: number;
  level: number;
  statPoints: number;
  /** Moves made this run, oldest first (capped). */
  journal: JournalEntry[];
  scene: Scene;
  combat?: CombatState;
}

export type AdventureStatus = 'locked' | 'available' | 'completed' | 'closed';

export interface CampaignCondition {
  expr: Expr;
  source: string;
}

/** One export rule; the first rule whose condition holds sets the campaign value. */
export interface ExportRule {
  cond?: Expr;
  condSource?: string;
  value: Expr;
  valueSource: string;
}

export interface CampaignExport {
  /** Campaign state key. */
  target: string;
  rules: ExportRule[];
}

export interface CampaignImport {
  /** Book reference to set: a stat, item, flag or `npc.<id>`. */
  target: string;
  expr: Expr;
  source: string;
}

export interface CampaignAdventureDef {
  id: string;
  book: string;
  available?: CampaignCondition;
  closed?: CampaignCondition;
  lockedText?: string;
  closedText?: string;
  /** Hide the adventure in the hub while it is locked or closed. */
  hidden?: boolean;
  exports: CampaignExport[];
  imports: CampaignImport[];
}

/** Literal text or a `{{campaign expression}}` in a consequence line. */
export type ConsequencePart = { text: string } | { expr: Expr; source: string };

/** A line shown on the campaign hub while its condition holds. */
export interface CampaignConsequence {
  if?: CampaignCondition;
  /** Source text, including any `{{interpolation}}`. */
  text: string;
  parts: ConsequencePart[];
}

export interface CampaignDef {
  slug: string;
  title: string;
  author: string;
  description: string;
  catalog?: CatalogMetadata;
  cover: CoverDef;
  /** Adventures available when the campaign begins. */
  start: string[];
  player: { name: string };
  /** Shared character values carried between adventures. */
  character: { stats: string[]; items: string[]; leveling: boolean };
  /** Origin ids declared by every adventure book. */
  origins: string[];
  state: Record<string, Value>;
  adventures: CampaignAdventureDef[];
  /** Hub lines describing what has carried over, in file order. */
  consequences: CampaignConsequence[];
  version: string;
}

export interface CampaignCharacter {
  name: string;
  origin?: string;
  stats: Record<string, number>;
  inventory: Record<string, number>;
  equipment?: string;
  xp: number;
  level: number;
  statPoints: number;
}

export interface AdventureRecord {
  status: AdventureStatus;
  /** Ending passage reached, for completed adventures. */
  ending?: string;
  /** Recap captured at completion; absent in saves made before the codex. */
  codex?: { lore: string[]; npcs: string[] };
}

export interface CampaignProgress {
  character: CampaignCharacter;
  state: Record<string, Value>;
  adventures: Record<string, AdventureRecord>;
}

/** Campaign progress as it was before an adventure was played. */
export interface CampaignCheckpoint {
  adventure: string;
  progress: CampaignProgress;
}

export interface CampaignSave extends CampaignProgress {
  format: 1;
  campaignSlug: string;
  campaignVersion: string;
  /** Oldest first; rewinding to one discards it and everything after it. */
  checkpoints: CampaignCheckpoint[];
  /** The adventure being played. Progress only changes when it is committed. */
  current?: { adventure: string; game: GameState };
}
