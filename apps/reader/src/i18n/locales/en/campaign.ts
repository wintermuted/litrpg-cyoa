/** English text for campaigns and their adventures. */
export default {
  documentTitle: '{{title}} · Lit RPG Adventures',
  byline: 'by <content>{{author}}</content>',
  backToLibrary: 'Back to the library',
  status: {
    available: 'Available',
    completed: 'Completed',
    locked: 'Locked',
    closed: 'Closed',
  },
  begin: {
    intro:
      'A campaign links several adventures. Your character and the choices you make carry from one adventure to the next, and some adventures may close for good.',
    chooseOrigin: 'Choose an origin',
    beginAs: 'Begin the campaign as {{name}}',
    begin: 'Begin',
    beginCampaign: 'Begin the campaign',
  },
  current: {
    label: 'Adventure in progress',
    inProgress: 'In progress: <strong>{{title}}</strong>',
    continue: 'Continue',
    abandon: 'Abandon adventure',
    abandonConfirm: 'Abandon this adventure? Its progress will be lost.',
  },
  finished: {
    heading: 'Campaign complete',
    body: 'There are no more adventures to play in this campaign.',
  },
  adventures: {
    heading: 'Adventures',
    ending: 'Ending: {{ending}}',
    endingUnnamed: 'Ending: The End',
    closed: 'This adventure is no longer available.',
    locked: 'Not available yet.',
    play: 'Play',
  },
  character: {
    label: 'Your character',
    stat: '<content>{{name}}</content>: {{value}}',
    item: '{{name}} ×{{count, number}}',
    carrying: 'Carrying: <content>{{items}}</content>',
    carryingNothing: 'Carrying nothing between adventures.',
  },
  consequences: {
    heading: 'Consequences',
    ofAdventure: 'Consequences of this adventure',
  },
  codex: {
    heading: 'Campaign codex',
    empty: 'Finish an adventure to record its lore, people met, and ending here.',
    lore: 'Lore',
    people: 'People met: <content>{{names}}</content>',
    ending: 'Ending: <content>{{ending}}</content>',
    endingUnnamed: 'Ending: The End',
  },
  story: {
    heading: 'The story so far',
    entry: '<content>{{title}}</content>: <content>{{ending}}</content>',
    entryUnnamed: '<content>{{title}}</content>: The End',
    rewind: 'Rewind to before this',
    rewindConfirm: 'Rewind to before {{title}}? Everything after it will be lost.',
    rewindConfirmUnknown: 'Rewind to before this adventure? Everything after it will be lost.',
  },
  restart: {
    action: 'Start over',
    confirm: 'Start the campaign over? All campaign progress will be lost.',
  },
} as const;
