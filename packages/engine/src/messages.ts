/** The keys of combat log messages. Each names one kind of line the engine writes to the log. */
export const COMBAT_LOG_KEYS = [
  'log.blocks',
  'log.gainedXp',
  'log.allDefeated',
  'log.allDefeatedOrRetreated',
  'log.enemyDefeated',
  'log.playerDefeated',
  'log.playerPoisonDamage',
  'log.playerBleedDamage',
  'log.enemyPoisonDamage',
  'log.enemyBleedDamage',
  'log.regen',
  'log.itemCured',
  'log.playerHit',
  'log.playerHitElement',
  'log.playerHitAffinity',
  'log.playerCritical',
  'log.playerCriticalElement',
  'log.playerCriticalAffinity',
  'log.playerMiss',
  'log.playerFumble',
  'log.playerStunned',
  'log.skillHealed',
  'log.skillUsed',
  'log.skillBuffed',
  'log.skillInflicted',
  'log.defended',
  'log.itemHealed',
  'log.itemInflicted',
  'log.itemBuffed',
  'log.fleeEscaped',
  'log.fleeFailed',
  'log.enemyStunned',
  'log.enemyEnraged',
  'log.enemyHeavyAttack',
  'log.enemyRetreated',
  'log.enemyRetreatedOthersRemain',
  'log.enemyHealed',
  'log.enemyWindsUp',
  'log.enemyHit',
  'log.enemyCritical',
  'log.enemyMiss',
  'log.enemyFumble',
  'log.enemyInflicted',
] as const;

/** The key of a combat log message. */
export type CombatLogKey = (typeof COMBAT_LOG_KEYS)[number];

/** The keys of errors the engine throws when a player move or campaign step isn't allowed. */
export type EngineErrorKey =
  | 'errors.unknownOrigin'
  | 'errors.unknownEnemy'
  | 'errors.unknownNpc'
  | 'errors.invalidStanding'
  | 'errors.xpNeedsLeveling'
  | 'errors.invalidXp'
  | 'errors.invalidAllocation'
  | 'errors.statPointsNeedLeveling'
  | 'errors.notEnoughPoints'
  | 'errors.gearInCombat'
  | 'errors.gearUnavailable'
  | 'errors.healInCombat'
  | 'errors.healUnavailable'
  | 'errors.fullHealth'
  | 'errors.tradeUnavailable'
  | 'errors.noBuyBack'
  | 'errors.soldOut'
  | 'errors.notEnoughCurrency'
  | 'errors.notOwned'
  | 'errors.invalidTradeCounts'
  | 'errors.playtestNotObjects'
  | 'errors.invalidStat'
  | 'errors.unknownStat'
  | 'errors.invalidInventory'
  | 'errors.invalidFlag'
  | 'errors.invalidPlaytestState'
  | 'errors.unknownPassage'
  | 'errors.defeatLoop'
  | 'errors.noLearning'
  | 'errors.learningContinue'
  | 'errors.learningUnavailable'
  | 'errors.choiceInCombat'
  | 'errors.choiceUnavailable'
  | 'errors.choiceLocked'
  | 'errors.choiceLockedUnknown'
  | 'errors.checkInCombat'
  | 'errors.checkUnavailable'
  | 'errors.noCombat'
  | 'errors.invalidTarget'
  | 'errors.cannotFlee'
  | 'errors.itemUnavailable'
  | 'errors.skillUnavailable'
  | 'errors.unknownSkill'
  | 'errors.unknownItem'
  | 'errors.unknownAction'
  | 'errors.invalidStatus'
  | 'errors.buffTarget'
  | 'errors.unknownAdventure'
  | 'errors.invalidCampaignStanding'
  | 'errors.adventureInProgress'
  | 'errors.adventureUnavailable'
  | 'errors.noAdventure'
  | 'errors.adventureNotEnded'
  | 'errors.checkpointUnavailable';

/** The keys of the reasons a save can't be loaded and the notices shown when one is loaded. */
export type SaveMessageKey =
  | 'save.notASave'
  | 'save.differentBook'
  | 'save.damaged'
  | 'save.missingPassage'
  | 'save.invalidSeed'
  | 'save.npcStanding'
  | 'save.npcIntroductions'
  | 'save.shopStock'
  | 'save.shopData'
  | 'save.origin'
  | 'save.equipment'
  | 'save.combat'
  | 'save.combatStatus'
  | 'save.enemyAbility'
  | 'save.combatLog'
  | 'save.combatReport'
  | 'save.journal'
  | 'save.leveling'
  | 'save.passageEval'
  | 'save.npcPassageEval'
  | 'save.combatSkills'
  | 'save.learning'
  | 'save.bookUpdated'
  | 'campaignSave.notASave'
  | 'campaignSave.differentCampaign'
  | 'campaignSave.damaged'
  | 'campaignSave.damagedCheckpoint'
  | 'campaignSave.updated'
  | 'campaignSave.adventureNotRestored'
  | 'campaignSave.adventureNotRestoredReason';

/** The keys of the reasons a skill or combat item can't be used right now. */
export type AvailabilityKey =
  | 'skill.noFight'
  | 'skill.stunned'
  | 'skill.noUses'
  | 'skill.cooldown'
  | 'skill.notLearned'
  | 'item.notCombat'
  | 'item.noneOwned'
  | 'item.stunned'
  | 'item.noStatusToCure'
  | 'item.unknown';

/**
 * The keys of problems in a book expression. The syntax problems, from `parseExpr`, are wrapped
 * in an `expr.at` message that adds the expression and column. The others come from evaluating
 * an expression.
 */
export type ExprErrorKey =
  | 'expr.at'
  | 'expr.invalidDice'
  | 'expr.unterminatedString'
  | 'expr.singleEquals'
  | 'expr.unexpectedCharacter'
  | 'expr.expected'
  | 'expr.unknownFunction'
  | 'expr.unexpectedEnd'
  | 'expr.unexpectedToken'
  | 'expr.empty'
  | 'expr.unknownReference'
  | 'expr.diceNotAllowed'
  | 'expr.unknownOperator';

/**
 * The keys of problems in an enemy definition or a portrait path, which the compiler and the enemy
 * editor report. Their `id` parameter is the enemy's id, and `field`, `value` and `values` are YAML
 * field names and values as the author wrote them, which stay as they are in every language.
 */
export type CompileMessageKey =
  | 'compile.portrait'
  | 'compile.enemy.invalidEntry'
  | 'compile.enemy.notInline'
  | 'compile.enemy.levelNeedsStock'
  | 'compile.enemy.positiveNumber'
  | 'compile.enemy.nonNegativeNumber'
  | 'compile.enemy.damage'
  | 'compile.enemy.damageDice'
  | 'compile.enemy.damageMinimum'
  | 'compile.enemy.damageUnsafe'
  | 'compile.enemy.affinityList'
  | 'compile.enemy.affinityRepeated'
  | 'compile.enemy.abilitiesList'
  | 'compile.enemy.abilityKind'
  | 'compile.enemy.abilityDuplicate'
  | 'compile.enemy.abilityUnknownField'
  | 'compile.enemy.abilityWholeNumber'
  | 'compile.enemy.inflictStatus'
  | 'compile.enemy.inflictChance'
  | 'compile.enemy.abilityBelow'
  | 'compile.enemy.enrageBonus'
  | 'compile.enemy.abilityDamageUnsafe'
  | 'compile.enemy.abilityAttackUnsafe'
  | 'compile.enemy.scaledUnsafe'
  | 'compile.stock.unknownField'
  | 'compile.stock.name'
  | 'compile.stock.growthMapping'
  | 'compile.stock.growthUnknownStat'
  | 'compile.stock.growthNumber';

/** The keys of journal entries the engine writes for checks and fights. */
export const JOURNAL_MESSAGE_KEYS = [
  'journal.checkSucceeded',
  'journal.checkFailed',
  'journal.defeatedEnemy',
  'journal.enemyFled',
  'journal.allDefeated',
  'journal.allDefeatedOrRetreated',
  'journal.defeatedBy',
  'journal.fledFrom',
] as const;

/** The key of a journal entry the engine writes for a check or fight. */
export type JournalMessageKey = (typeof JOURNAL_MESSAGE_KEYS)[number];

/**
 * The key of every message the engine produces for players. The reader shows each one as the
 * catalog entry `engine.<key>`.
 */
export type EngineMessageKey =
  | CombatLogKey
  | EngineErrorKey
  | SaveMessageKey
  | AvailabilityKey
  | ExprErrorKey
  | CompileMessageKey
  | JournalMessageKey
  | EnemyNameKey
  | 'check.roll';

/**
 * The key of the name the engine gives an enemy in a fight with more than one of it. Its `name`
 * parameter is the enemy's name and `number` counts that enemy from `1`, in fight order.
 */
export type EnemyNameKey = 'enemy.numbered';

/**
 * The name the engine gives an enemy in a combat message: its book name, or an
 * `enemy.numbered` message when the fight has more than one of it, so each language can place
 * the number.
 */
export type EnemyName = string | EngineMessage;

/**
 * A value filled into a message. Most are shown as they are; some parameter names carry ids the
 * reader names in the player's language:
 *
 * - `status`: a combat status kind, such as `poison`.
 * - `statuses`: a list of combat status kinds.
 * - `element`: a damage type, such as `fire`.
 * - `affinity`: an element affinity, such as `weak`.
 * - `count`: a number that picks the plural form.
 *
 * Other lists hold book names, such as enemy names, and are joined into one list. A nested
 * message, such as a numbered enemy name, is shown in full in its place.
 */
export type EngineMessageParam = string | number | readonly string[] | EngineMessage;

/** A player-facing message as a key with the values to fill into it, rather than as text. */
export interface EngineMessage {
  /** The kind of message. */
  key: EngineMessageKey;
  /** The values to fill into the message, by name. Left out when it has none. */
  params?: Readonly<Record<string, EngineMessageParam>>;
}

/** One line of a combat log. */
export interface CombatLogEntry extends EngineMessage {
  /** The kind of line. */
  key: CombatLogKey;
  /** The round the line happened in. Left out for the line that opens the fight. */
  round?: number;
  /**
   * The 0-based index of the enemy the line is about, in a fight with more than one enemy. Left
   * out in a one-enemy fight and for lines about the whole fight or the player.
   */
  target?: number;
  /**
   * The name of the enemy at `target`, as an `enemy.numbered` message when the fight has more
   * than one of it. Saves made before numbered names were messages hold the numbered name as
   * English text.
   */
  targetName?: EnemyName;
}

/**
 * One line of a saved combat log: a {@link CombatLogEntry}, or English text in a save made
 * before the engine stored messages.
 */
export type CombatLogLine = CombatLogEntry | string;

/**
 * An error thrown when a player move or campaign step isn't allowed, with a message key the
 * reader can show in the player's language. `message` is English, for developers.
 */
export class EngineError extends Error {
  /** The kind of error. */
  readonly key: EngineMessageKey;
  /** The values to fill into the error's message. Left out when it has none. */
  readonly params?: EngineMessage['params'];

  /**
   * Creates an error from a player-facing message.
   *
   * @param message - The key and values the reader shows.
   * @param english - The English text for developers and logs.
   */
  constructor(message: EngineMessage, english: string) {
    super(english);
    this.name = 'EngineError';
    this.key = message.key;
    if (message.params) this.params = message.params;
  }

  /** The error as a message the reader can show. */
  get engineMessage(): EngineMessage {
    return this.params ? { key: this.key, params: this.params } : { key: this.key };
  }
}

/**
 * Returns an {@link EngineError} to throw.
 *
 * @param key - The kind of error.
 * @param english - The English text for developers and logs.
 * @param params - The values to fill into the player-facing message. Left out when it has none.
 */
export function engineError(
  key: EngineMessageKey,
  english: string,
  params?: EngineMessage['params'],
): EngineError {
  return new EngineError(params ? { key, params } : { key }, english);
}

/**
 * A problem in authored content, such as an invalid enemy field: a message the reader shows in its
 * own language, with the same problem in English.
 */
export interface Diagnostic extends EngineMessage {
  /** The problem in English, for the command line, the build and logs. */
  message: string;
}

/**
 * Returns a {@link Diagnostic}.
 *
 * @param key - The kind of problem.
 * @param english - The problem in English.
 * @param params - The values to fill into the message. Left out when it has none.
 */
export function diagnostic(
  key: EngineMessageKey,
  english: string,
  params?: EngineMessage['params'],
): Diagnostic {
  return params ? { key, params, message: english } : { key, message: english };
}

/** Returns whether a value is a plain object, not `null` or an array. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** Returns whether a value is a finite number. */
const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/**
 * Returns whether a saved value is a well-formed message: a string `key`, and `params` whose
 * values are strings, finite numbers, string lists or well-formed messages.
 *
 * @param value - The saved value to check.
 * @param keys - The keys allowed at the top level. Left out, any string key is allowed.
 */
export function isEngineMessage(value: unknown, keys?: readonly string[]): value is EngineMessage {
  if (!isRecord(value) || typeof value.key !== 'string') return false;
  if (keys && !keys.includes(value.key)) return false;
  if (value.params === undefined) return true;
  if (!isRecord(value.params)) return false;
  return Object.values(value.params).every(
    (param) =>
      typeof param === 'string' ||
      isFiniteNumber(param) ||
      (Array.isArray(param) && param.every((item) => typeof item === 'string')) ||
      isEngineMessage(param),
  );
}

/**
 * Returns whether a saved value is a combat log line: English text from an older save, or a
 * well-formed {@link CombatLogEntry} with a known key.
 */
export function isCombatLogLine(value: unknown): value is CombatLogLine {
  if (typeof value === 'string') return true;
  if (!isEngineMessage(value, COMBAT_LOG_KEYS)) return false;
  const { round, target, targetName } = value as Partial<CombatLogEntry>;
  return (
    (round === undefined || (Number.isSafeInteger(round) && round >= 0)) &&
    (target === undefined || (Number.isSafeInteger(target) && target >= 0)) &&
    (targetName === undefined || typeof targetName === 'string' || isEngineMessage(targetName))
  );
}
