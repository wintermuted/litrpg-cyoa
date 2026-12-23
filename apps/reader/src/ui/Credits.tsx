import { useEffect, type ReactElement, type ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { CONTENT, CONTENT_ATTRIBUTES } from './content';

/** A credited work: who made it, what it's called and where it's published. */
interface Work {
  /** The artist, as credited by the source. */
  artist: string;
  /** The work's title, as published. */
  work: string;
  /** The work's page. */
  href: string;
}

/** A license the credited works are published under. */
interface License {
  /** The license's short name, such as `CC0 1.0`. */
  name: string;
  /** The license's page. */
  href: string;
}

/** The public-domain dedication most assets use. */
const CC0: License = {
  name: 'CC0 1.0',
  href: 'https://creativecommons.org/publicdomain/zero/1.0/',
};

/** The license the portraits use. */
const CC_BY: License = { name: 'CC BY 3.0', href: 'https://creativecommons.org/licenses/by/3.0/' };

/** The public-domain paintings and illustrations used for book covers. */
const COVERS: Work[] = [
  {
    artist: 'Thomas Cole',
    work: 'The Course of Empire: Desolation',
    href: 'https://commons.wikimedia.org/wiki/File:Cole_Thomas_The_Course_of_Empire_Desolation_1836.jpg',
  },
  {
    artist: 'Caspar David Friedrich',
    work: 'Moonrise over the Sea',
    href: 'https://commons.wikimedia.org/wiki/File:Caspar_David_Friedrich_-_Mondaufgang_am_Meer_%281822%29.jpg',
  },
  {
    artist: 'Joseph Wright of Derby',
    work: 'A Philosopher Lecturing on the Orrery',
    href: 'https://commons.wikimedia.org/wiki/File:Wright_of_Derby%2C_The_Orrery.jpg',
  },
  {
    artist: 'NASA/JPL',
    work: 'Neptune from Voyager 2',
    href: 'https://commons.wikimedia.org/wiki/File:Neptune.jpg',
  },
  {
    artist: 'Beatrix Potter',
    work: 'Title illustration from The Tale of Mr. Tod',
    href: 'https://commons.wikimedia.org/wiki/File:The_tale_of_mr_tod.jpg',
  },
];

/** The book whose portraits are credited, as its title reads. */
const PORTRAIT_BOOK = 'The Sunken Vault';

/** The portraits used in {@link PORTRAIT_BOOK}, with the character each one shows. */
const PORTRAITS: (Work & { subject: string })[] = [
  {
    subject: 'Wren',
    artist: 'Buch',
    work: 'Desert wanderer',
    href: 'https://opengameart.org/content/desert-wanderer',
  },
  {
    subject: 'Vault goblin',
    artist: 'Buch',
    work: 'Fool Goblin Shaman',
    href: 'https://opengameart.org/content/fool-goblin-shaman',
  },
];

/** The music tracks. */
const MUSIC: Work[] = [
  {
    artist: 'kindland',
    work: 'Forgoten tomb ambience',
    href: 'https://opengameart.org/content/forgoten-tomb-ambience',
  },
  {
    artist: 'cynicmusic',
    work: 'Battle Theme A',
    href: 'https://opengameart.org/content/battle-theme-a',
  },
  {
    artist: 'chloe-wolfe',
    work: 'Ambient - The Beach Where Dreams Die',
    href: 'https://opengameart.org/content/ambient-the-beach-where-dreams-die',
  },
];

/** The sound effect packs, all by Kenney. */
const SOUND_PACKS: Omit<Work, 'artist'>[] = [
  { work: 'RPG Audio', href: 'https://kenney.nl/assets/rpg-audio' },
  { work: 'Interface Sounds', href: 'https://kenney.nl/assets/interface-sounds' },
  { work: 'Casino Audio', href: 'https://kenney.nl/assets/casino-audio' },
  { work: 'Impact Sounds', href: 'https://kenney.nl/assets/impact-sounds' },
  { work: 'Music Jingles', href: 'https://kenney.nl/assets/music-jingles' },
];

/** Props for {@link CreditLink}. */
interface CreditLinkProps {
  /** The page to link to. */
  href: string;
  /** The link text, which `<Trans>` fills in from the message. */
  children?: ReactNode;
}

/** Shows a link to a credited work or license, whose name stays in English. */
function CreditLink({ href, children }: CreditLinkProps) {
  return (
    <a href={href} {...CONTENT_ATTRIBUTES}>
      {children}
    </a>
  );
}

/** Returns `<Trans>` components that keep a credit's names and titles in English. */
function creditParts(href?: string): Record<string, ReactElement> {
  const name = CONTENT;
  return {
    artist: name,
    subject: name,
    file: <code translate="no" />,
    work: href ? <CreditLink href={href} /> : name,
  };
}

/** Returns the `<Trans>` component for a license link. */
function licenseLink({ href }: License): ReactElement {
  return <CreditLink href={href} />;
}

/**
 * Shows who made the reader's icons, cover art, portraits, battle backgrounds, music and sound
 * effects, with links to each work and its license.
 */
export function Credits() {
  const { t, i18n } = useTranslation();

  useEffect(() => {
    document.title = t('credits.documentTitle');
  }, [t, i18n.resolvedLanguage]);

  return (
    <main className="credits">
      <p>
        <a href="#/">{t('credits.backToLibrary')}</a>
      </p>
      <h1>{t('credits.title')}</h1>
      <h2>{t('credits.icons.heading')}</h2>
      <p>
        <Trans
          i18nKey="credits.icons.body"
          values={{ license: CC0.name }}
          components={{ license: licenseLink(CC0) }}
        />
      </p>
      <h2>{t('credits.covers.heading')}</h2>
      <p>{t('credits.covers.body')}</p>
      <ul>
        {COVERS.map(({ artist, work, href }) => (
          <li key={href}>
            <Trans
              i18nKey="credits.covers.item"
              values={{ artist, work }}
              components={creditParts(href)}
            />
          </li>
        ))}
      </ul>
      <h2 {...CONTENT_ATTRIBUTES}>{PORTRAIT_BOOK}</h2>
      <ul>
        {PORTRAITS.map(({ subject, artist, work, href }) => (
          <li key={href}>
            <Trans
              i18nKey="credits.portraits.item"
              values={{ subject, artist, work }}
              components={creditParts(href)}
            />
          </li>
        ))}
      </ul>
      <p>
        <Trans
          i18nKey="credits.portraits.body"
          values={{ license: CC_BY.name }}
          components={{ license: licenseLink(CC_BY) }}
        />
      </p>
      <h2>{t('credits.battlefield.heading')}</h2>
      <p>
        <Trans
          i18nKey="credits.battlefield.body"
          values={{
            file: 'battleback1.png',
            artist: 'Nidhoggn',
            page: 'Backgrounds',
            license: 'CC0',
          }}
          components={{
            ...creditParts(),
            page: <CreditLink href="https://opengameart.org/content/backgrounds-3" />,
            license: licenseLink(CC0),
          }}
        />
      </p>
      <h2>{t('credits.music.heading')}</h2>
      <ul>
        {MUSIC.map(({ artist, work, href }) => (
          <li key={href}>
            <Trans
              i18nKey="credits.music.item"
              values={{ artist, work }}
              components={creditParts(href)}
            />
          </li>
        ))}
      </ul>
      <p>
        <Trans
          i18nKey="credits.music.body"
          values={{ license: CC0.name }}
          components={{ license: licenseLink(CC0) }}
        />
      </p>
      <h2>{t('credits.sounds.heading')}</h2>
      <p>
        <Trans
          i18nKey="credits.sounds.body"
          values={{ license: CC0.name }}
          components={{ license: licenseLink(CC0) }}
        />
      </p>
      <ul>
        {SOUND_PACKS.map(({ work, href }) => (
          <li key={href}>
            <a href={href} {...CONTENT_ATTRIBUTES}>
              {work}
            </a>
          </li>
        ))}
      </ul>
    </main>
  );
}
