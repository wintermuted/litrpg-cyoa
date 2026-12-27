/** English text for the character sheet, level-up, dice rolls, inventory and shop. */
export default {
  sheet: {
    label: 'Character sheet',
    experience: {
      label: 'Experience',
      level: 'Level {{level}}',
      progress: '{{xp}} XP / {{next}} XP',
      maximum: '{{xp}} XP (maximum level)',
      toNextLevel: 'Experience to next level',
      spendPoints: 'Spend stat points ({{points}})',
    },
    stats: {
      heading: 'Stats',
      none: 'None',
      base: '({{value}} base)',
    },
    people: {
      label: 'NPC standing',
      heading: 'People',
      standing: '{{label}} ({{standing}})',
    },
    flags: {
      toggle: 'Show story flags',
      heading: 'Flags',
      /** The value of a story flag that is set. */
      true: 'true',
      /** The value of a story flag that is cleared. */
      false: 'false',
      position: 'Turn {{turn}} · passage <code>{{passage}}</code>',
    },
  },
  levelUp: {
    label: 'Level up',
    heading: 'Level {{level}}!',
    remaining_one: 'You have {{count}} stat point to spend. Each point adds 1 to a stat.',
    remaining_other: 'You have {{count}} stat points to spend. Each point adds 1 to a stat.',
    value: '<content>{{stat}}</content>: {{value}}',
    valueMax: '<content>{{stat}}</content>: {{value}} / {{max}}',
    removePoint: 'Remove point from {{stat}}',
    addPoint: 'Add point to {{stat}}',
    unspent: 'Unspent points are kept, including when every stat is at its maximum.',
    confirm: 'Confirm and continue',
    later: 'Spend later',
  },
  dice: {
    die: 'd{{sides}}',
    /**
     * A check's roll against its target, such as `7 >= 6`, with the operator from the book's
     * expression. It's shown left to right in every language, like the expression.
     */
    comparison: '{{left}} {{op}} {{right}}',
    success: 'Success',
    failure: 'Failure',
  },
  inventory: {
    label: 'Inventory',
    currency: 'Currency',
    groups: {
      equipped: 'Equipped',
      gear: 'Gear',
      consumable: 'Consumables',
      other: 'Items',
    },
    inCombat: 'In combat: use healing items from the combat panel and change gear after the fight.',
    empty: 'Your pack is empty.',
    count: '×{{amount}}',
    equippedBadge: 'Equipped',
    effectsLabel: '{{item}} effects',
    heals: 'Heals {{amount}}',
    statChange: '{{amount}} {{stat}}',
    elementAttacks: '{{element}} attacks',
    equip: 'Equip',
    equipItem: 'Equip {{item}}',
    remove: 'Remove',
    removeItem: 'Remove {{item}}',
    use: 'Use',
    useItem: 'Use {{item}}',
    fullHealth: 'Already at full health',
  },
  shop: {
    label: 'Shop: {{merchant}}',
    balance: '{{currency}}: {{balance}}',
    equipped: '(equipped)',
    holdings: 'Owned: {{owned}} · Stock: {{stock}}',
    unlimited: 'Unlimited',
    buyLabel: 'Buy {{item}} for {{price}} {{currency}}',
    buy: 'Buy · {{price}} {{currency}}',
    soldOut: 'Sold out',
    sellLabel: 'Sell {{item}} for {{price}} {{currency}}',
    sell: 'Sell · {{price}} {{currency}}',
  },
} as const;
