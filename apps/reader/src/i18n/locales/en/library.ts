/** English text for the library, kids' shelf, book covers and offline status. */
export default {
  hero: {
    title: 'Choose your path. Roll your fate.',
    body: 'Short choose-your-own-adventure books with stats, inventory and dice. Your progress saves in this browser.',
    kidsLink: "Explore Kids' Adventures",
  },
  kids: {
    title: "Kids' Adventures",
    body: 'Pick a story. Read a little, then choose what happens next.',
    empty: 'There are no kids stories on the shelf yet.',
  },
  skillLevel: {
    heading: 'Skill level',
    choose: 'Choose a level',
    note: "An adult chooses the level. We never ask for a child's age.",
    options: {
      'level-1': 'Level 1',
      'level-2': 'Level 2',
    },
    damaged: 'The saved skill level is damaged. Using {{level}}.',
    unavailable: 'Browser storage is unavailable. Using {{level}} for this visit.',
    saveError: 'Could not save the skill level. This choice applies for this visit only.',
  },
  continue: {
    heading: 'Continue playing',
    action: 'Continue',
    book: 'Book · {{run}}',
    campaign: 'Campaign · {{book}} · {{cue}}',
    turn: 'Turn {{turn}}',
    endingToConfirm: 'Ending to confirm',
    delve: 'Floor {{depth}} of {{floors}} · Seed {{seed}}',
  },
  run: {
    autosave: 'Turn {{turn}}',
    slot: 'Turn {{turn}} · Slot {{slot}}',
  },
  filters: {
    heading: 'Browse the Library',
    type: { label: 'Type', any: 'Any type', book: 'Books', campaign: 'Campaigns' },
    genre: { label: 'Genre', any: 'Any genre' },
    length: { label: 'Length', any: 'Any length', short: 'Short', medium: 'Medium', long: 'Long' },
    difficulty: {
      label: 'Difficulty',
      any: 'Any difficulty',
      easy: 'Easy',
      standard: 'Standard',
      challenging: 'Challenging',
    },
    clear: 'Clear filters',
    none: 'No books or campaigns match. Change a filter or clear filters to see all titles.',
    count_one: '{{count, number}} title',
    count_other: '{{count, number}} titles',
  },
  byline: 'by <content>{{author}}</content>',
  start: 'Start',
  campaigns: {
    heading: 'Campaigns',
    unavailable: 'Saved progress could not be restored.',
    notStarted: 'Not started',
    completed_one: '{{completed}} of {{count, number}} adventures completed',
    completed_other: '{{completed}} of {{count, number}} adventures completed',
    closed_one: '{{count, number}} closed',
    closed_other: '{{count, number}} closed',
  },
  books: {
    heading: 'Books',
    runInProgress: 'Run in progress · {{run}}',
    noRun: 'No run in progress',
    endingsFound_one: '{{found}} of {{count, number}} endings found',
    endingsFound_other: '{{found}} of {{count, number}} endings found',
    unavailableSave: 'A saved run could not be restored. Your saves have not been changed.',
    empty: 'No books yet. Add one under <code>{{folder}}</code>.',
  },
  footnote: 'Want to write one? See the <guide>story format guide</guide>.',
  offline: {
    label: 'Offline reader',
    updateAvailable:
      'Update available. Reload when you reach a stopping point; open reader tabs will reload. Your saves stay on this device.',
    /** The update prompt in the old address's last release, after the app moved. */
    updateMoved:
      'Update available. Lit RPG Adventures has moved to a new address, and this update shows how to take your saves there. Reload when you reach a stopping point; open reader tabs will reload.',
    failed:
      'Offline setup or update check failed. You can keep reading; reconnect and reload to retry.',
    ready: 'Ready offline. This library, its books and portraits are saved on this device.',
    activateFailed: 'Could not activate the update. Keep reading and reload to retry.',
    reload: 'Reload to update',
    later: 'Later',
    dismiss: 'Dismiss',
  },
} as const;
