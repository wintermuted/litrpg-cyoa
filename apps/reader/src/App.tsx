import { createElement, Fragment, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { defineAppSwitcher } from '@wintermuted/ui-app-switcher';
import books from 'virtual:books';
import campaigns from 'virtual:campaigns';
import stockEnemies from 'virtual:bestiary';
import { CampaignView } from './ui/Campaign';
import { Credits } from './ui/Credits';
import { Library } from './ui/Library';
import { Reader } from './ui/Reader';
import { BattlerPage } from './ui/BattlerPage';
import { DelvePage } from './ui/DelvePage';
import { EnemyEditor } from './ui/EnemyEditor';
import { BalanceLab } from './ui/BalanceLab';
import { ReadingSettings, useSystemPreferences } from './ui/ReaderPreferences';
import { BackupSettings } from './ui/BackupSettings';
import { MovedNotice } from './ui/MovedNotice';
import { OfflineStatus } from './ui/OfflineStatus';
import { CONTENT_ID, scrollContentToTop } from './ui/layout';
import { SoundSettings } from './ui/SoundSettings';
import { readKidsSkillLevel, writeKidsSkillLevel, type KidsSkillLevel } from './ui/kidsSettings';
import { AudioPlayer } from './audio/player';
import { availableLanguages, chooseLanguage } from './i18n/config';
import { ReadAloud } from './audio/speech';
import { ReadAloudProvider } from './ui/ReadAloud';
import { readAudioSettings, writeAudioSettings, type AudioSettings } from './audio/audioSettings';
import {
  readReadingSettings,
  resolveReadingSettings,
  writeReadingSettings,
  type ReadingSettings as Settings,
} from './ui/readingSettings';

defineAppSwitcher();

const generalBooks = books.filter((book) => book.audience !== 'kids');
const kidsSlugs = new Set(
  books.filter((book) => book.audience === 'kids').map((book) => book.slug),
);
const generalCampaigns = campaigns.filter(
  (campaign) => !campaign.adventures.some((adventure) => kidsSlugs.has(adventure.book)),
);

/** The URL of the app's logo, shown before the reader's name in the top bar. */
const BRAND_ICON = `${import.meta.env.BASE_URL}icons/book.svg`;

/**
 * Where the app has moved, in the old address's last release only, which shows a notice and says
 * so in its update prompt. `undefined` in every other build.
 */
const MOVED = __MOVED__ ?? undefined;

/** The accessibility statement on GitHub, which the footer links to as "Accessibility". */
const STATEMENT_URL = 'https://github.com/wintermuted/litrpg-cyoa/blob/main/docs/accessibility.md';

/**
 * Returns the current URL hash, updating on `hashchange`.
 *
 * @returns The `hash`, and a `revision` that goes up on every hash change, even back to the
 *   same hash, so pages keyed on it remount.
 */
function useHash() {
  // Start parameters are consumed with replaceState; revisiting the same link must still remount.
  const [route, setRoute] = useState({ hash: window.location.hash, revision: 0 });
  useEffect(() => {
    const onChange = () =>
      setRoute((previous) => ({
        hash: window.location.hash,
        revision: previous.revision + 1,
      }));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

/**
 * Shows the whole reader: the top bar, the page for the current hash route (library, kids'
 * shelf, book, campaign, battler or delve) and the footer settings. Applies the reading
 * settings to the document and owns the shared audio player and read-aloud voice.
 */
export function App() {
  const { t, i18n } = useTranslation();
  const [preferences, setPreferences] = useState(readReadingSettings);
  const [kidsSkill, setKidsSkill] = useState(readKidsSkillLevel);
  const readerBooks = useMemo(
    () =>
      books.map((book) =>
        book.audience === 'kids' ? { ...book, kidsSkillLevel: kidsSkill.skillLevel } : book,
      ),
    [kidsSkill.skillLevel],
  );
  const { prefersDark, prefersReducedMotion } = useSystemPreferences();
  const { theme, reducedMotion } = resolveReadingSettings(
    preferences.settings,
    prefersDark,
    prefersReducedMotion,
  );
  const { textSize, lineSpacing } = preferences.settings;
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.dataset.textSize = textSize;
    root.dataset.lineSpacing = lineSpacing;
    root.dataset.reducedMotion = String(reducedMotion);
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', getComputedStyle(root).getPropertyValue('--wm-color-bg').trim());
  }, [theme, textSize, lineSpacing, reducedMotion]);
  const [sound, setSound] = useState(readAudioSettings);
  const [runSlot, setRunSlot] = useState<HTMLDivElement | null>(null);
  const [audio] = useState(() => new AudioPlayer(import.meta.env.BASE_URL));
  const [speaker] = useState(() => new ReadAloud());
  useEffect(() => audio.setSettings(sound.settings), [audio, sound.settings]);
  useEffect(() => {
    window.addEventListener('pointerdown', audio.unlock, true);
    window.addEventListener('keydown', audio.unlock, true);
    return () => {
      window.removeEventListener('pointerdown', audio.unlock, true);
      window.removeEventListener('keydown', audio.unlock, true);
    };
  }, [audio]);
  const changeSound = (settings: AudioSettings) => {
    // Create or resume the audio context inside the enabling gesture.
    audio.setSettings(settings);
    setSound({ settings, error: writeAudioSettings(settings) });
  };
  const { hash, revision } = useHash();
  const match = /^#\/book\/([\w-]+)/.exec(hash);
  const book = match ? readerBooks.find((b) => b.slug === match[1]) : undefined;
  const kidsShelf = /^#\/kids\/?(?:\?|$)/.test(hash);
  const inKids = kidsShelf || book?.audience === 'kids';
  const changeSettings = (settings: Settings) => {
    setPreferences({
      settings,
      error: inKids ? undefined : writeReadingSettings(settings),
    });
  };
  const changeKidsSkillLevel = (skillLevel: KidsSkillLevel) => {
    setKidsSkill({ skillLevel, error: writeKidsSkillLevel(skillLevel) });
  };
  // Goes up after each restore, so every page loads the restored data instead of keeping its own.
  const [restores, setRestores] = useState(0);
  const loadRestoredData = () => {
    setPreferences(readReadingSettings());
    setSound(readAudioSettings());
    setKidsSkill(readKidsSkillLevel());
    // With no language given, i18next detects it again: a `?lng=` link, then the restored pick.
    void i18n.changeLanguage();
    // The library shows the restored progress. Changing the route in the same render as the
    // remount keeps the open page from remounting and rewriting its own address.
    if (window.location.hash !== '#/') {
      window.history.pushState(null, '', '#/');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    }
    setRestores((count) => count + 1);
  };
  const campaignMatch = /^#\/campaign\/([\w-]+)(\/play)?(?:[/?]|$)/.exec(hash);
  const campaign = campaignMatch
    ? generalCampaigns.find((entry) => entry.slug === campaignMatch[1])
    : undefined;
  const params = new URLSearchParams(hash.split('?')[1]);

  const inBattle = /^#\/battler\/fight\/?(?:\?|$)/.test(hash);
  const labRoute = /^#\/battler\/lab\/?(?:\?|$)/.test(hash);
  const editorRoute = /^#\/battler\/editor\/?(?:\?|$)/.test(hash);
  const debug = new URLSearchParams(window.location.search).has('debug');
  const inBattler = inBattle || labRoute || editorRoute || /^#\/battler\/?(?:\?|$)/.test(hash);
  const inDailyDelve = /^#\/delve\/daily\/?(?:\?|$)/.test(hash);
  const inDelve = inDailyDelve || /^#\/delve\/?(?:\?|$)/.test(hash);
  const inCredits = /^#\/credits\/?(?:\?|$)/.test(hash);
  const inLibrary = !kidsShelf && !match && !campaignMatch && !inBattler && !inDelve && !inCredits;

  useEffect(() => scrollContentToTop('instant'), [revision]);

  useEffect(() => {
    if (inLibrary || kidsShelf) {
      document.title = kidsShelf ? t('app.title.kids') : t('app.title.library');
      const url = new URL(window.location.href);
      if (url.searchParams.has('seed') || url.searchParams.has('origin')) {
        url.searchParams.delete('seed');
        url.searchParams.delete('origin');
        window.history.replaceState(null, '', url.href);
      }
    }
  }, [inLibrary, kidsShelf, t, i18n.resolvedLanguage]);

  const bookMissing = !!match && !book;
  const campaignMissing = !!campaignMatch && !campaign;
  useEffect(() => {
    if (bookMissing) document.title = t('app.title.bookNotFound');
    else if (campaignMissing) document.title = t('app.title.campaignNotFound');
  }, [bookMissing, campaignMissing, t, i18n.resolvedLanguage]);

  const app = (
    <div className={inKids ? 'app kids-mode' : 'app'}>
      {!inBattle && (
        <header className="topbar">
          <a href="#/" className="brand">
            <img className="brand-icon" src={BRAND_ICON} alt="" width={24} height={24} />
            {t('app.name')}
          </a>
          <nav className="topbar-links" aria-label={t('app.nav.label')}>
            <a href="#/" aria-current={inLibrary ? 'page' : undefined}>
              {t('app.nav.library')}
            </a>
            <a href="#/kids" aria-current={inKids ? 'page' : undefined}>
              {t('app.nav.kids')}
            </a>
            {!inKids && (
              <>
                <a href="#/battler" aria-current={inBattler ? 'page' : undefined}>
                  {t('app.nav.battler')}
                </a>
                <a
                  className="art-credits-link"
                  href="#/credits"
                  aria-current={inCredits ? 'page' : undefined}
                >
                  {t('app.nav.credits')}
                </a>
              </>
            )}
          </nav>
        </header>
      )}
      <div id={CONTENT_ID} className="app-content" tabIndex={-1}>
        {!inBattle && MOVED && <MovedNotice moved={MOVED} />}
        {!inBattle && <OfflineStatus moved={MOVED !== undefined} />}
        <Fragment key={restores}>
          {inCredits ? (
            <Credits />
          ) : editorRoute && debug ? (
            <EnemyEditor books={books} stockEnemies={stockEnemies} />
          ) : labRoute && debug ? (
            <BalanceLab books={books} stockEnemies={stockEnemies} />
          ) : inDelve ? (
            <DelvePage
              key={revision}
              stockEnemies={stockEnemies}
              rawSeed={params.get('seed')}
              daily={inDailyDelve}
              audio={audio}
            />
          ) : inBattler ? (
            <BattlerPage
              books={generalBooks}
              stockEnemies={stockEnemies}
              audio={audio}
              battleParams={inBattle ? params : undefined}
              battleRevision={revision}
              showBalanceLab={debug}
            />
          ) : campaignMatch ? (
            campaign ? (
              <CampaignView
                key={campaign.slug}
                campaign={campaign}
                books={generalBooks}
                play={!!campaignMatch[2]}
                reducedMotion={reducedMotion}
                audio={audio}
                footerSlot={runSlot}
              />
            ) : (
              <main className="empty">
                <h1>{t('app.notFound.campaign')}</h1>
                <p>
                  <a href="#/">{t('app.notFound.backToLibrary')}</a>
                </p>
              </main>
            )
          ) : match ? (
            book ? (
              <Reader
                key={`${book.slug}:${revision}`}
                book={book}
                resumeSlot={params.get('slot') ?? undefined}
                startNew={params.has('new')}
                reducedMotion={reducedMotion}
                audio={audio}
                footerSlot={runSlot}
                skillLevel={kidsSkill.skillLevel}
              />
            ) : (
              <main className="empty">
                <h1>{t('app.notFound.book')}</h1>
                <p>
                  <a href="#/">{t('app.notFound.backToLibrary')}</a>
                </p>
              </main>
            )
          ) : (
            <Library
              books={readerBooks}
              campaigns={generalCampaigns}
              stockEnemies={stockEnemies}
              kids={kidsShelf}
              skillLevel={kidsSkill.skillLevel}
              skillLevelError={kidsSkill.error}
              onSkillLevelChange={changeKidsSkillLevel}
            />
          )}
        </Fragment>
      </div>
      {!inBattle && (
        <footer className="app-footer">
          {!inKids && createElement('wm-app-switcher', { label: t('app.footer.apps') })}
          <div ref={setRunSlot} className="footer-slot" />
          <ReadingSettings
            settings={preferences.settings}
            error={preferences.error}
            onChange={changeSettings}
            languages={availableLanguages}
            onLanguageChange={(language) => void chooseLanguage(language, { save: !inKids })}
          >
            {/* Restoring replaces everything, so it's for grown-ups, outside Kids' Adventures. */}
            {!inKids && <BackupSettings onRestored={loadRestoredData} />}
          </ReadingSettings>
          {!inKids && (
            <SoundSettings settings={sound.settings} error={sound.error} onChange={changeSound} />
          )}
          {/* The statement is an English document on GitHub, whatever the app's language. */}
          <a className="footer-link" href={STATEMENT_URL} hrefLang="en">
            {t('app.footer.accessibility')}
          </a>
        </footer>
      )}
    </div>
  );
  return (
    <ReadAloudProvider speaker={speaker} soundOn={sound.settings.enabled}>
      {app}
    </ReadAloudProvider>
  );
}
