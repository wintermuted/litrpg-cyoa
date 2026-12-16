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
export { npcStanding, knownNpcs } from './standing';
export { combatSkillAvailability, learnedSkills, skillEffects } from './skills';
export {
  affinityPhrases,
  applyAffinity,
  attackElement,
  DAMAGE_ELEMENTS,
  describeAffinities,
  elementAffinity,
  elementNames,
  isDamageElement,
} from './elements';
export { storyMap, type StoryMap, type MapNode, type MapEdge, type MapEdgeKind } from './storyMap';
export {
  compileBook,
  compileBestiary,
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
  statusNames,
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
