/** The game events that have a sound effect. */
export type Cue =
  | 'choice'
  | 'dice'
  | 'check-success'
  | 'check-fail'
  | 'hit'
  | 'miss'
  | 'hurt'
  | 'heal'
  | 'victory'
  | 'defeat'
  | 'flee'
  | 'level-up'
  | 'buy'
  | 'sell'
  | 'equip'
  | 'ending';

/** The licenses that audio assets are allowed to use. */
export type License = 'CC0 1.0' | 'CC BY 3.0' | 'CC BY 4.0';

/** Where an audio asset comes from, for attribution. */
export interface Source {
  /** The title of the track or asset pack. */
  title: string;
  /** The creator to credit. */
  author: string;
  /** The page the asset was downloaded from. */
  url: string;
  /** The license the asset is used under. */
  license: License;
}

/** An audio file shipped with the reader, with its attribution. */
export interface AudioAsset {
  /** Path under the reader's public folder. */
  file: string;
  /** Where the file comes from. */
  source: Source;
  /** Original file name within the source pack, when the source is a pack. Left out otherwise. */
  original?: string;
}

/** Returns the attribution for one of Kenney's CC0 asset packs. */
const kenney = (pack: string, slug: string): Source => ({
  title: pack,
  author: 'Kenney',
  url: `https://kenney.nl/assets/${slug}`,
  license: 'CC0 1.0',
});
const RPG = kenney('RPG Audio', 'rpg-audio');
const INTERFACE = kenney('Interface Sounds', 'interface-sounds');
const CASINO = kenney('Casino Audio', 'casino-audio');
const IMPACT = kenney('Impact Sounds', 'impact-sounds');
const JINGLES = kenney('Music Jingles', 'music-jingles');

/** Returns a {@link SOUND_EFFECTS} entry for a cue, stored at `audio/sfx/<cue>.mp3`. */
const sfx = (cue: Cue, source: Source, original: string): [Cue, AudioAsset] => [
  cue,
  { file: `audio/sfx/${cue}.mp3`, source, original },
];

/** The sound effect file for each cue. */
export const SOUND_EFFECTS: Record<Cue, AudioAsset> = Object.fromEntries([
  sfx('choice', RPG, 'bookFlip2.ogg'),
  sfx('dice', CASINO, 'dice-throw-1.ogg'),
  sfx('check-success', INTERFACE, 'confirmation_002.ogg'),
  sfx('check-fail', INTERFACE, 'error_004.ogg'),
  sfx('hit', RPG, 'knifeSlice.ogg'),
  sfx('miss', RPG, 'drawKnife2.ogg'),
  sfx('hurt', IMPACT, 'impactPunch_heavy_000.ogg'),
  sfx('heal', INTERFACE, 'maximize_004.ogg'),
  sfx('victory', JINGLES, 'jingles_STEEL00.ogg'),
  sfx('defeat', JINGLES, 'jingles_STEEL06.ogg'),
  sfx('flee', IMPACT, 'footstep_wood_001.ogg'),
  sfx('level-up', JINGLES, 'jingles_PIZZI01.ogg'),
  sfx('buy', RPG, 'handleCoins.ogg'),
  sfx('sell', RPG, 'handleCoins2.ogg'),
  sfx('equip', RPG, 'clothBelt.ogg'),
  sfx('ending', JINGLES, 'jingles_PIZZI10.ogg'),
]) as Record<Cue, AudioAsset>;

/** The music tracks books can choose, by track id. Tracks loop while they play. */
export const MUSIC: Record<string, AudioAsset> = {
  'tomb-ambience': {
    file: 'audio/music/tomb-ambience.mp3',
    source: {
      title: 'Forgoten tomb ambience',
      author: 'kindland',
      url: 'https://opengameart.org/content/forgoten-tomb-ambience',
      license: 'CC0 1.0',
    },
  },
  'battle-theme-a': {
    file: 'audio/music/battle-theme-a.mp3',
    source: {
      title: 'Battle Theme A',
      author: 'cynicmusic',
      url: 'https://opengameart.org/content/battle-theme-a',
      license: 'CC0 1.0',
    },
  },
  'beach-where-dreams-die': {
    file: 'audio/music/beach-where-dreams-die.mp3',
    source: {
      title: 'Ambient - The Beach Where Dreams Die',
      author: 'chloe-wolfe',
      url: 'https://opengameart.org/content/ambient-the-beach-where-dreams-die',
      license: 'CC0 1.0',
    },
  },
};

/** The track id for passages, used when a book doesn't choose its own music. */
export const DEFAULT_MUSIC = 'tomb-ambience';
/** The track id for combat, used when a book doesn't choose its own combat music. */
export const DEFAULT_COMBAT_MUSIC = 'battle-theme-a';
