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
  },
  nav: {
    label: 'Main navigation',
    library: 'Library',
    kids: "Kids' Adventures",
    battler: 'Battler',
    credits: 'Credits',
  },
  footer: {
    /** The link to the accessibility statement, an English page on GitHub. */
    accessibility: 'Accessibility',
  },
  notFound: {
    campaign: 'Campaign not found',
    book: 'Book not found',
    backToLibrary: 'Back to the library',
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
} as const;
