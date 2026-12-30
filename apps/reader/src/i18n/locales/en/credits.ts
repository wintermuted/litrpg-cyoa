/** English text for the credits page. Artists, works, files and licenses are content. */
export default {
  title: 'Credits',
  documentTitle: 'Credits · Lit RPG Adventures',
  backToLibrary: 'Back to the library',
  icons: {
    heading: 'App icons',
    body: 'The logo, an open book with a path forking from its spine into two choices, and its PNG sizes are original geometric artwork created for this project, dedicated to the public domain under <license>{{license}}</license>. No third-party icon assets were used.',
  },
  covers: {
    heading: 'Paperback covers',
    body: 'These public-domain images were prepared as WebP files and cropped to fit the covers.',
    item: '<artist>{{artist}}</artist>: <work>{{work}}</work>.',
  },
  portraits: {
    item: '<subject>{{subject}}</subject>: <work>{{work}}</work> by <artist>{{artist}}</artist>.',
    body: 'Both portraits are from OpenGameArt and licensed under <license>{{license}}</license>. They were cropped, resized, and converted to WebP for the reader.',
  },
  battlefield: {
    heading: 'Battlefield',
    body: 'Forest clearing (<file>{{file}}</file>) by <artist>{{artist}}</artist>, from <page>{{page}}</page> on OpenGameArt, licensed under <license>{{license}}</license>. Converted to WebP for this site.',
  },
  music: {
    heading: 'Music',
    item: '<work>{{work}}</work> by <artist>{{artist}}</artist>.',
    body: 'All three tracks are from OpenGameArt and dedicated to the public domain under <license>{{license}}</license>. They were re-encoded as MP3; the two ambient tracks have short fades added so they loop smoothly.',
  },
  sounds: {
    heading: 'Sound effects',
    body: 'Sound effects are from these packs by Kenney, dedicated to the public domain under <license>{{license}}</license>. They were re-encoded as mono MP3.',
  },
} as const;
