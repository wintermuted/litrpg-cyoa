export * from './types';
export {
  checkCoverage,
  coverageSteps,
  type CoverageOptions,
  type CoverageReport,
  type CoverageWitness,
} from './coverage';
export { parseExpr, effectiveStat, evaluate, truthy, toNum, ExprError, FUNCTIONS } from './expr';
export { MAX_ENCOUNTER_ENEMIES, parsePassages, parseBody, walkNodes } from './passage';
export {
  newGame,
  enterPassage,
  choose,
  rollCheck,
  submitLearningAnswer,
  getLearningFeedback,
  continueLearning,
  combatAction,
  spendStatPoints,
  setEquipment,
  trade,
  consumeItem,
  editPlaytestState,
  jumpToPassage,
  checkSave,
  escapeHtml,
  type SaveCheck,
  type PlaytestEdits,
  MAX_JOURNAL,
} from './engine';
export { journalView, type JournalView, type JournalLead } from './journal';
export {
  COMBAT_LOG_KEYS,
  EngineError,
  isCombatLogLine,
  isEngineMessage,
  JOURNAL_MESSAGE_KEYS,
  type AvailabilityKey,
  type CombatLogEntry,
  type CombatLogKey,
  type CombatLogLine,
  type CompileMessageKey,
  type Diagnostic,
  type EnemyName,
  type EnemyNameKey,
  type EngineErrorKey,
  type EngineMessage,
  type EngineMessageKey,
  type EngineMessageParam,
  type ExprErrorKey,
  type JournalMessageKey,
  type SaveMessageKey,
} from './messages';
export { npcStanding, knownNpcs } from './standing';
export { combatSkillAvailability, learnedSkills, skillEffects } from './skills';
export {
  applyAffinity,
  attackElement,
  DAMAGE_ELEMENTS,
  elementAffinity,
  isDamageElement,
} from './elements';
export { storyMap, type StoryMap, type MapNode, type MapEdge, type MapEdgeKind } from './storyMap';
export {
  compileBook,
  compileBestiary,
  DEFAULT_PLAYER_NAME,
  enemyDefinitionYaml,
  validateEnemyDefinition,
  type CompileOutput,
  type SourceFile,
} from './compile';
export {
  formatEnemyDamage,
  ENEMY_STATS,
  isEnemyLevel,
  MAX_ENEMY_LEVEL,
  scaleEnemy,
  scaleStoryEnemy,
} from './enemies';
export {
  applyStatus,
  clearStatus,
  combatItemUnavailableReason,
  isBuffKind,
  isCombatItem,
} from './statuses';
export {
  CAMPAIGN_FUNCTIONS,
  abandonAdventure,
  campaignConsequences,
  campaignFinished,
  checkCampaignSave,
  commitAdventure,
  compileCampaign,
  evaluateCampaign,
  newCampaign,
  rewindCampaign,
  startAdventure,
  updateAdventure,
  updateStatuses,
  type CampaignCompileOutput,
  type CampaignSaveCheck,
} from './campaign';
export { createRng, randomSeed, type Rng, type DiceOverride } from './rng';
