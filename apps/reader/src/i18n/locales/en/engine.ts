/**
 * English text for messages the engine emits as keys and parameters (combat log lines, journal
 * entries, errors, save problems and problems in enemy definitions), plus the combat effects,
 * storage notices and sentences the reader shows around them.
 */
export default {
  logPrefix: {
    round: 'Round {{round}}: {{text}}',
    target: 'Target {{number}} ({{name}}): {{text}}',
  },
  enemy: {
    numbered: '{{name}} {{number}}',
  },
  log: {
    blocks_one: '{{names}} blocks your path.',
    blocks_other: '{{names}} block your path.',
    gainedXp: 'Gained {{xp}} XP.',
    allDefeated: 'All enemies defeated.',
    allDefeatedOrRetreated: 'All enemies defeated or retreated.',
    enemyDefeated: 'Defeated {{name}}.',
    playerDefeated: 'You were defeated.',
    playerPoisonDamage: 'Status: You take {{damage}} poison damage.',
    playerBleedDamage: 'Status: You take {{damage}} bleed damage.',
    enemyPoisonDamage: 'Status: {{name}} takes {{damage}} poison damage.',
    enemyBleedDamage: 'Status: {{name}} takes {{damage}} bleed damage.',
    regen: 'Status: {{status}} restored {{amount}} health.',
    itemCured: 'Used {{item}}: cured {{statuses}}.',
    playerHit: 'Attack {{hit}} vs {{defense}}: dealt {{damage}} damage.',
    playerHitElement: 'Attack {{hit}} vs {{defense}}: dealt {{damage}} {{element}} damage.',
    playerHitAffinity:
      'Attack {{hit}} vs {{defense}}: dealt {{damage}} {{element}} damage ({{affinity}}).',
    playerCritical: 'Attack {{hit}} vs {{defense}}: critical hit, dealt {{damage}} damage.',
    playerCriticalElement:
      'Attack {{hit}} vs {{defense}}: critical hit, dealt {{damage}} {{element}} damage.',
    playerCriticalAffinity:
      'Attack {{hit}} vs {{defense}}: critical hit, dealt {{damage}} {{element}} damage ({{affinity}}).',
    playerMiss: 'Attack {{hit}} vs {{defense}}: missed.',
    playerFumble: 'Attack {{hit}} vs {{defense}}: fumble, missed.',
    playerStunned: 'Status: You are stunned and skip your action.',
    skillHealed: 'Skill: {{skill}} restored {{amount}} health.',
    skillUsed: 'Skill: Used {{skill}}.',
    skillBuffed_one:
      'Skill: {{skill}} applied {{status}} to you ({{count, number}} round remaining).',
    skillBuffed_other:
      'Skill: {{skill}} applied {{status}} to you ({{count, number}} rounds remaining).',
    skillInflicted_one:
      'Skill: {{skill}} applied {{status}} to {{name}} ({{count, number}} round remaining).',
    skillInflicted_other:
      'Skill: {{skill}} applied {{status}} to {{name}} ({{count, number}} rounds remaining).',
    defended: 'Defended: +5 defense this round.',
    itemHealed: 'Used {{item}}: restored {{amount}} health.',
    itemInflicted_one:
      'Status: {{item}} inflicted {{status}} on {{name}} ({{count, number}} round remaining).',
    itemInflicted_other:
      'Status: {{item}} inflicted {{status}} on {{name}} ({{count, number}} rounds remaining).',
    itemBuffed_one:
      'Status: {{item}} granted the {{status}} buff ({{count, number}} round remaining).',
    itemBuffed_other:
      'Status: {{item}} granted the {{status}} buff ({{count, number}} rounds remaining).',
    fleeEscaped: 'Flee {{roll}} vs {{dc}}: escaped.',
    fleeFailed: 'Flee {{roll}} vs {{dc}}: failed.',
    enemyStunned: 'Status: {{name}} is stunned and skips its action.',
    enemyEnraged: 'Enrage: {{name}} becomes enraged.',
    enemyHeavyAttack: 'Heavy attack: {{name}} unleashes a heavy attack.',
    enemyRetreated: 'Enemy retreat: {{name}} fled.',
    enemyRetreatedOthersRemain: 'Enemy retreat: {{name}} fled (other enemies remain).',
    enemyHealed: 'Self-heal: {{name}} regained {{amount}} health.',
    enemyWindsUp: 'Heavy attack: {{name}} winds up. Defend next round to raise your defense.',
    enemyHit: '{{name}} attack {{hit}} vs {{defense}}: dealt {{damage}} damage.',
    enemyCritical: '{{name}} attack {{hit}} vs {{defense}}: critical hit, dealt {{damage}} damage.',
    enemyMiss: '{{name}} attack {{hit}} vs {{defense}}: missed.',
    enemyFumble: '{{name}} attack {{hit}} vs {{defense}}: fumble, missed.',
    enemyInflicted_one:
      'Status: {{name}} inflicted {{status}} on you ({{count, number}} round remaining).',
    enemyInflicted_other:
      'Status: {{name}} inflicted {{status}} on you ({{count, number}} rounds remaining).',
  },
  journal: {
    checkSucceeded: '<content>{{label}}</content>: succeeded',
    checkFailed: '<content>{{label}}</content>: failed',
    defeatedEnemy: 'Defeated {{name}}',
    enemyFled: '{{name}} fled',
    allDefeated: 'All enemies defeated',
    allDefeatedOrRetreated: 'All enemies defeated or retreated',
    defeatedBy: 'Defeated by {{names}}',
    fledFrom: 'Fled from {{names}}',
  },
  check: {
    roll: 'Roll <content>{{source}}</content>',
  },
  damageType: {
    physical: 'physical',
    fire: 'fire',
    frost: 'frost',
    lightning: 'lightning',
    poison: 'poison',
  },
  affinity: {
    weak: 'super effective',
    resist: 'resisted',
    immune: 'immune',
  },
  skill: {
    noFight: 'No active fight',
    stunned: 'Stunned: skills cannot be used',
    noUses: 'No uses left this fight',
    cooldown_one: 'Ready in {{count, number}} round',
    cooldown_other: 'Ready in {{count, number}} rounds',
    notLearned: 'Skill not learned',
  },
  item: {
    notCombat: 'This is not a combat item',
    noneOwned: 'None owned',
    stunned: 'Stunned: only a stun cure can be used',
    noStatusToCure: 'No matching status to cure',
    unknown: 'Unknown item',
  },
  expr: {
    at: '{{problem}} in "{{source}}" (column {{column}})',
    invalidDice: "Invalid dice '{{dice}}'",
    unterminatedString: 'Unterminated string',
    singleEquals: "Unexpected '=' (use '==' to compare)",
    unexpectedCharacter: "Unexpected character '{{character}}'",
    expected: "Expected '{{token}}'",
    unknownFunction: "Unknown function '{{name}}'",
    unexpectedEnd: 'Unexpected end of expression',
    unexpectedToken: 'Unexpected token',
    empty: 'Empty expression',
    unknownReference: "Unknown reference '{{name}}'",
    diceNotAllowed: 'Dice cannot be rolled here',
    unknownOperator: "Unknown operator '{{operator}}'",
  },
  // Problems in an enemy definition or a portrait path. Words in quotes, such as 'heavy', and the
  // marked values are YAML the author types, so they stay as they are.
  compile: {
    portrait: "'<content>{{field}}</content>' must be a relative AVIF, JPEG, PNG or WebP path",
    enemy: {
      invalidEntry: "Enemy '<content>{{id}}</content>' must have a valid id and a stat mapping",
      notInline: "Enemy '<content>{{id}}</content>' must be an inline stat mapping",
      levelNeedsStock:
        "Enemy '<content>{{id}}</content>' must reference a stock enemy to set level or growth",
      positiveNumber:
        "Enemy '<content>{{id}}</content>' <content>{{field}}</content> must be a positive whole number",
      nonNegativeNumber:
        "Enemy '<content>{{id}}</content>' <content>{{field}}</content> must be a non-negative whole number",
      damage:
        "Enemy '<content>{{id}}</content>' damage must be a positive whole number or dice expression like 1d8+1",
      damageDice:
        "Enemy '<content>{{id}}</content>' damage dice must use 1 to 100 dice with 2 to 1000 sides",
      damageMinimum:
        "Enemy '<content>{{id}}</content>' damage must roll at least 1 even when every die rolls its minimum",
      damageUnsafe: "Enemy '<content>{{id}}</content>' damage exceeds the safe integer range",
      affinityList:
        "Enemy '<content>{{id}}</content>' <content>{{field}}</content> must be a nonempty list of distinct elements (<content>{{values}}</content>)",
      affinityRepeated:
        "Enemy '<content>{{id}}</content>' lists '<content>{{value}}</content>' in more than one of weak, resist and immune",
      abilitiesList: "Enemy '<content>{{id}}</content>' abilities must be a list",
      abilityKind:
        "Enemy '<content>{{id}}</content>' <content>{{field}}</content> must have kind 'heavy', 'enrage', 'heal', 'flee' or 'inflict'",
      abilityDuplicate:
        "Enemy '<content>{{id}}</content>' <content>{{field}}</content> duplicates ability '<content>{{value}}</content>'",
      abilityUnknownField:
        "Enemy '<content>{{id}}</content>' <content>{{field}}</content> has unknown field '<content>{{value}}</content>'",
      abilityWholeNumber:
        "Enemy '<content>{{id}}</content>' <content>{{field}}</content> must be a whole number of at least {{min}}",
      inflictStatus:
        "Enemy '<content>{{id}}</content>' <content>{{field}}</content> must be 'poison', 'bleed', 'stun' or 'weakened'",
      inflictChance:
        "Enemy '<content>{{id}}</content>' <content>{{field}}</content> must be a fraction greater than 0 and at most 1",
      abilityBelow:
        "Enemy '<content>{{id}}</content>' <content>{{field}}</content> must be a fraction greater than 0 and less than 1",
      enrageBonus:
        "Enemy '<content>{{id}}</content>' <content>{{field}}</content> must increase attack or damage",
      abilityDamageUnsafe:
        "Enemy '<content>{{id}}</content>' damage with abilities exceeds the safe integer range",
      abilityAttackUnsafe:
        "Enemy '<content>{{id}}</content>' attack with abilities exceeds the safe integer range",
      scaledUnsafe:
        "Enemy '<content>{{id}}</content>' <content>{{field}}</content> exceeds the safe integer range at level {{level}}",
    },
    stock: {
      unknownField:
        "Stock enemy '<content>{{id}}</content>' has unknown field '<content>{{value}}</content>'",
      name: "Stock enemy '<content>{{id}}</content>' needs a name",
      growthMapping: "Stock enemy '<content>{{id}}</content>' growth must be a stat mapping",
      growthUnknownStat:
        "Stock enemy '<content>{{id}}</content>' has unknown growth stat '<content>{{value}}</content>'",
      growthNumber:
        "Stock enemy '<content>{{id}}</content>' <content>{{field}}</content> must be a non-negative whole number",
    },
  },
  errors: {
    generic: 'Something went wrong. Try again, or reload the page.',
    unknownOrigin: "Unknown origin '{{origin}}'",
    unknownEnemy: "Unknown enemy '{{enemy}}'",
    unknownNpc: "Unknown NPC '{{npc}}'",
    invalidStanding: "NPC '{{npc}}' standing must be a safe whole number",
    xpNeedsLeveling: 'XP awards require leveling settings',
    invalidXp: 'XP awards must be non-negative safe whole numbers',
    invalidAllocation: "Invalid point allocation for '{{stat}}'",
    statPointsNeedLeveling: 'Stat points require leveling settings',
    notEnoughPoints: 'Not enough stat points',
    gearInCombat: 'You cannot change gear during combat',
    gearUnavailable: 'That gear is not available',
    healInCombat: 'Use items from the combat panel during a fight',
    healUnavailable: 'That healing item is not available',
    fullHealth: 'You are already at full health',
    tradeUnavailable: 'That trade is not available',
    noBuyBack: 'This merchant does not buy that item',
    soldOut: 'That item is sold out',
    notEnoughCurrency: 'Not enough currency',
    notOwned: 'You do not own that item',
    invalidTradeCounts: 'Trade counts must remain non-negative safe whole numbers',
    playtestNotObjects: 'Stats, inventory and flags must be JSON objects',
    invalidStat: "Invalid stat '{{stat}}'",
    unknownStat: "Unknown stat '{{stat}}'",
    invalidInventory: "Invalid inventory count for '{{item}}'",
    invalidFlag: "Invalid flag '{{flag}}'",
    invalidPlaytestState: '{{reason}}',
    unknownPassage: "Unknown passage '{{passage}}'",
    defeatLoop: 'Combat defeat passages form a loop',
    noLearning: 'No learning interaction is active',
    learningContinue: 'Continue after the learning demonstration',
    learningUnavailable: 'The learning demonstration is not available yet',
    choiceInCombat: 'Finish combat before choosing a passage',
    choiceUnavailable: 'That choice is not available',
    choiceLocked: 'That choice is locked (requires {{requirement}})',
    choiceLockedUnknown: 'That choice is locked (requires something you lack)',
    checkInCombat: 'Finish combat before rolling a check',
    checkUnavailable: 'That check is not available',
    noCombat: 'No combat is active',
    invalidTarget: 'That enemy is not a valid target',
    cannotFlee: 'You cannot flee this fight',
    itemUnavailable: 'That combat item is not available: {{reason}}',
    skillUnavailable: 'That combat skill is not available: {{reason}}',
    unknownSkill: 'Unknown combat skill',
    unknownItem: 'Unknown combat item',
    unknownAction: 'Unknown combat action',
    invalidStatus: 'Invalid combat status',
    buffTarget: 'Buffs can only target the player',
    unknownAdventure: "Unknown adventure '{{adventure}}'",
    invalidCampaignStanding: "Invalid standing for '{{npc}}'",
    adventureInProgress: 'Finish or abandon the current adventure first',
    adventureUnavailable: 'That adventure is not available',
    noAdventure: 'No adventure is in progress',
    adventureNotEnded: 'The adventure has not ended yet',
    checkpointUnavailable: 'That checkpoint is not available',
  },
  save: {
    notASave: 'This is not a save file for this site.',
    differentBook: "This save belongs to a different book ('{{book}}').",
    damaged: 'This save file is damaged.',
    missingPassage: "The book has changed and passage '{{passage}}' no longer exists.",
    invalidSeed: 'This save has an invalid run seed.',
    npcStanding: 'This save has damaged or incompatible NPC standing.',
    npcIntroductions: 'This save has damaged or incompatible NPC introductions.',
    shopStock: 'This save has damaged or incompatible shop stock.',
    shopData: 'This save has damaged or incompatible shop data.',
    origin: 'This save has an invalid character origin.',
    equipment: 'This save has invalid equipment.',
    combat: 'This save has damaged or incompatible combat data.',
    combatStatus: 'This save has damaged or incompatible combat status data.',
    enemyAbility: 'This save has damaged or incompatible enemy ability data.',
    combatLog: 'This save has a damaged combat log.',
    combatReport: 'This save has a damaged combat report.',
    journal: 'This save has a damaged journal.',
    leveling: 'This save has damaged or incompatible leveling data.',
    passageEval: 'This save has damaged passage evaluation data.',
    npcPassageEval: 'This save has incompatible NPC passage evaluation data.',
    combatSkills: 'This save has damaged or incompatible combat skill data.',
    learning: 'This save has damaged or incompatible learning data.',
    bookUpdated:
      'This book was updated after this save was made. You can keep playing, but some text may differ.',
  },
  campaignSave: {
    notASave: 'This is not a campaign save for this site.',
    differentCampaign: "This save belongs to a different campaign ('{{campaign}}').",
    damaged: 'This campaign save is damaged.',
    damagedCheckpoint: 'This campaign save has a damaged checkpoint.',
    updated:
      'This campaign was updated after this save was made. You can keep playing, but some details may differ.',
    adventureNotRestored:
      "The adventure in progress couldn't be restored. Your campaign progress is unchanged.",
    adventureNotRestoredReason:
      "The adventure in progress couldn't be restored: {{reason}} Your campaign progress is unchanged.",
  },
  effects: {
    affinity: {
      weak: 'Super effective!',
      resist: 'Resisted',
      immune: 'Immune',
    },
    ability: {
      heavy: 'Heavy attack',
      enrage: 'Enrage',
      heal: 'Self-heal',
      flee: 'Enemy retreat',
    },
    inflict: {
      stun_one: '{{status}} ({{chance}} on hit, {{count, number}} round)',
      stun_other: '{{status}} ({{chance}} on hit, {{count, number}} rounds)',
      weakened_one:
        '{{status}} ({{chance}} on hit, {{count, number}} round, −{{amount}} attack/damage)',
      weakened_other:
        '{{status}} ({{chance}} on hit, {{count, number}} rounds, −{{amount}} attack/damage)',
      damage_one:
        '{{status}} ({{chance}} on hit, {{count, number}} round, {{amount}} damage/round)',
      damage_other:
        '{{status}} ({{chance}} on hit, {{count, number}} rounds, {{amount}} damage/round)',
    },
    damage: '−{{amount}}',
    heal: '+{{amount}}',
    statusDamage: '{{status}} −{{amount}}',
    critical: 'Critical!',
    fumble: 'Fumble',
    miss: 'Miss',
    enemyFumbled: 'Enemy fumbled',
    dodged: 'Dodged',
    guard: 'Guard',
    cantEscape: "Can't escape",
    escaped: 'Escaped',
    defeated: 'Defeated',
    retreated: 'Retreated',
    knockedOut: 'Knocked out',
    victory: 'Victory',
    xp: '+{{xp}} XP',
  },
  notices: {
    actionFailed: 'Could not take that action: {{reason}}',
    restoreFailed:
      "Your previous run couldn't be restored. Its save is preserved as a backup until you make a move. {{reason}}",
    startFailed: "This book couldn't be started: {{reason}}",
    campaignRestoreFailed:
      "Your campaign couldn't be restored and was kept as a backup. {{reason}}",
  },
  storage: {
    undoNotSaved:
      'Your run was saved, but undo history could not be saved. Undo is available for this visit only.',
    autosaveFailed:
      'Could not autosave to browser storage. Your run and undo history are available for this visit only. Export a save before closing.',
    endingsDamaged: 'The saved ending collection is damaged.',
    endingsUnavailable:
      'Browser storage is unavailable. Endings can only be tracked for this visit.',
    endingsNotSaved: 'Could not save your ending collection to browser storage.',
    campaignUndoNotSaved:
      'Your campaign was saved, but undo history could not be saved. Undo is available for this visit only.',
    campaignNotSaved:
      'Could not save your campaign to browser storage. Progress is available for this visit only.',
    campaignStorageUnavailable:
      'Browser storage is unavailable. Campaign progress lasts for this visit only.',
  },
  gauntletReward: {
    heal: 'Recover up to {{amount}} HP',
    potion: 'Gain a healing potion',
    strength: 'Gain +1 Strength for this run',
  },
  delve: {
    mode: {
      delve: 'Delve',
      daily: 'Daily Delve',
    },
    recordsDamaged: 'Delve records are damaged.',
    saveDamaged: 'The {{mode}} save is damaged.',
    invalidDate: 'The save has an invalid challenge date.',
    recordsDateMismatch: 'The records do not match the challenge date.',
    invalidSeed: 'The {{mode}} save has an invalid seed.',
    seedDateMismatch: 'The saved seed does not match the challenge date.',
    differentVersion: 'The {{mode}} save was created with a different version of the dungeon.',
    resumeFailed: 'Could not resume {{mode}}: {{reason}}',
    notSaved:
      '{{mode}} could not be saved in this browser. Reloading may lose your latest progress.',
  },
} as const;
