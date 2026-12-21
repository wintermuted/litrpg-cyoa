/** English text for the top bar, navigation, page titles, not-found pages and footer settings. */
export default {
  name: 'Lit RPG Adventures',
  title: {
    library: 'Lit RPG Adventures | Play a branching gamebook',
    kids: "Kids' Adventures · Lit RPG Adventures",
  },
  nav: {
    label: 'Main navigation',
    library: 'Library',
    kids: "Kids' Adventures",
    battler: 'Battler',
    credits: 'Credits',
  },
  notFound: {
    campaign: 'Campaign not found',
    book: 'Book not found',
    backToLibrary: 'Back to the library',
  },
} as const;
