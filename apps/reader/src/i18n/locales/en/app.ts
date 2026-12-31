/** English text for the top bar, navigation, page titles, not-found pages and footer settings. */
export default {
  name: 'Lit RPG Adventures',
  /** The installed app's name where the full name doesn't fit, such as under its icon. */
  shortName: 'Lit RPG',
  /** The description in search results, link previews and the installed app's details. */
  description:
    'Choose a character, face dice checks and explore different endings. Share a fresh start with a friend.',
  title: {
    library: 'Lit RPG Adventures | Play a branching gamebook',
    kids: "Kids' Adventures · Lit RPG Adventures",
    bookNotFound: 'Book not found · Lit RPG Adventures',
    campaignNotFound: 'Campaign not found · Lit RPG Adventures',
    /** The title of the 404 page the server shows at an address with no page. */
    pageNotFound: 'Page not found · Lit RPG Adventures',
  },
  nav: {
    label: 'Main navigation',
    library: 'Library',
    kids: "Kids' Adventures",
    battler: 'Battler',
    credits: 'Credits',
  },
  footer: {
    /** Accessible name of the app switcher button and list. */
    apps: 'Apps',
    /** The link to the accessibility statement, an English page on GitHub. */
    accessibility: 'Accessibility',
  },
  notFound: {
    campaign: 'Campaign not found',
    book: 'Book not found',
    backToLibrary: 'Back to the library',
    /** The 404 page's heading. */
    page: 'Page not found',
    /** The 404 page's text, under its heading. */
    pageBody: "There's no page at this address. The link may be wrong, or the page may have moved.",
  },
  popover: {
    close: 'Close',
  },
  readingSettings: {
    title: 'Reading settings',
    language: 'Language',
    textSize: {
      label: 'Text size',
      standard: 'Standard',
      large: 'Large',
      'extra-large': 'Extra large',
    },
    lineSpacing: {
      label: 'Line spacing',
      standard: 'Standard',
      relaxed: 'Relaxed',
      wide: 'Wide',
    },
    theme: {
      label: 'Theme',
      system: 'System preference',
      light: 'Light',
      dark: 'Dark',
      sepia: 'Sepia',
    },
    motion: {
      label: 'Motion',
      system: 'System preference',
      reduced: 'Reduced motion',
      full: 'Full motion',
    },
    note: 'Applies to every book on this browser, without changing your saves.',
    loadError: 'Could not load reading settings. Using defaults; your game saves are unchanged.',
    saveError: 'Could not save reading settings. Changes apply for this visit only.',
  },
  sound: {
    title: 'Sound',
    on: 'On',
    off: 'Off',
    toggle: 'Play music and sound effects',
    musicVolume: 'Music volume',
    effectsVolume: 'Effects volume',
    note: 'On by default. Every sound repeats something shown on screen. Audio downloads the first time it plays and is then available offline.',
    loadError:
      'Could not load sound settings, so they were reset to the defaults. Your game saves are unchanged.',
    saveError: 'Could not save sound settings. Changes apply for this visit only.',
  },
  /** Backing up and restoring everything the reader keeps in this browser, in Reading settings. */
  backup: {
    title: 'Back up and restore',
    intro:
      "Save all your reading progress, records and settings to one file, then restore it here or in another browser. The file is made on this device and isn't sent anywhere.",
    backUp: 'Back up all data',
    restore: 'Restore from backup',
    /** `file` is the name of the downloaded file. */
    backedUp: 'Downloading <file>{{file}}</file>. Keep it somewhere safe.',
    /** `date` is when the backup was made. */
    restored: 'Restored the backup from <date>{{date}}</date>.',
    unavailable: "Browser storage is unavailable, so there's nothing to back up.",
    restoreFailed:
      "Couldn't restore the backup, because browser storage is full or turned off. Nothing was changed.",
    /** `file` is the name of the file the reader picked. */
    refused: {
      malformed:
        "<file>{{file}}</file> isn't a backup from this app, or it's damaged. Nothing was changed.",
      /** `app` is the name of the app the file says it's from. */
      otherApp:
        '<file>{{file}}</file> is a backup from <app>{{app}}</app>, another app. Nothing was changed.',
      newerSchema:
        '<file>{{file}}</file> is from a newer version of this app. Update the app, then try again. Nothing was changed.',
    },
    confirm: {
      heading: 'Restore this backup?',
      /** `date` is when the backup was made. */
      made: 'It was made <date>{{date}}</date> and holds:',
      madeEmpty: 'It was made <date>{{date}}</date> and holds no progress or settings.',
      /** `number` is `count`, formatted. */
      books_one: 'Progress in {{number}} book',
      books_other: 'Progress in {{number}} books',
      campaigns_one: 'Progress in {{number}} campaign',
      campaigns_other: 'Progress in {{number}} campaigns',
      delve: 'Delve and Daily Delve runs and records',
      battler: 'Battler records',
      settings: 'Settings',
      replaces:
        "Restoring replaces all progress, records and settings saved in this browser, including books the backup doesn't have.",
      restore: 'Restore',
      cancel: 'Cancel',
    },
  },
  /**
   * The notice that only the old address's last release shows, after the app moved to a new
   * address. That address stops serving the app on the given day.
   */
  moved: {
    /** `address` is the new address, such as litrpg-cyoa.jnyeholt.io, and links there. */
    heading: 'Lit RPG Adventures has moved to <site>{{address}}</site>.',
    /** `date` is the day this address stops serving the app. */
    body: 'Your reading progress stays in this browser, at this address. To keep it, back it up here and restore it at the new address. This address stops serving the app on <date>{{date}}</date>.',
    backUp: 'Back up your progress',
  },
} as const;
