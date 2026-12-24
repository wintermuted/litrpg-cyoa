import { useEffect, useMemo, useRef, useState } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import {
  DAMAGE_ELEMENTS,
  ENEMY_STATS,
  enemyDefinitionYaml,
  formatEnemyDamage,
  MAX_ENEMY_LEVEL,
  newGame,
  scaleEnemy,
  validateEnemyDefinition,
  type BookDef,
  type DamageElement,
  type ElementAffinity,
  type EnemyAbility,
  type EnemyDef,
  type StockEnemy,
} from '@litrpg-cyoa/engine';
import { elementName, enemyDamageText, statusName } from '../i18n/gameTerms';
import { useFormatters } from '../i18n/formatters';
import { BattleOdds, PracticeCharacterEditor } from './BattlerPage';
import { editedFightHref } from './editedEnemy';
import {
  DEFAULT_PRACTICE_CHARACTER,
  equipPracticeWeapon,
  practiceCharacterBook,
} from './practiceCharacter';
import { estimatePracticeOdds, practiceBook, STOCK_CHARACTER } from './practiceBattle';
import { CONTENT_ATTRIBUTES } from './content';
import { EngineMessageText } from './EngineMessageText';

const AFFINITIES = ['weak', 'resist', 'immune'] as const;
const ABILITIES = {
  heavy: { every: '2', damageBonus: '2' },
  enrage: { below: '0.5', attackBonus: '1', damageBonus: '1' },
  heal: { below: '0.5', amount: '2' },
  flee: { below: '0.25' },
  inflict: { status: 'poison', chance: '0.5', rounds: '2', amount: '1' },
};
const ABILITY_KINDS = [
  'heavy',
  'enrage',
  'heal',
  'flee',
  'inflict',
] as const satisfies readonly EnemyAbility['kind'][];
const INFLICT_STATUSES = ['poison', 'bleed', 'stun', 'weakened'] as const;
/** The enemy the editor starts from. {@link blankEnemy} gives it a name. */
const BLANK_ENEMY: EnemyDef = {
  id: 'new_enemy',
  name: '',
  hp: 6,
  attack: 0,
  defense: 10,
  damage: 2,
  fleeDc: 10,
};
/**
 * Returns {@link BLANK_ENEMY} with a placeholder name in the reader's language, for the author to
 * replace.
 */
const blankEnemy = (t: TFunction): EnemyDef => ({
  ...BLANK_ENEMY,
  name: t('battler.editor.newEnemyName'),
});
const ODDS_DELAY = 250;
/** A field of an enemy ability that the editor shows an input for. */
type AbilityField = {
  [Kind in keyof typeof ABILITIES]: keyof (typeof ABILITIES)[Kind];
}[keyof typeof ABILITIES];

/**
 * Returns the editor's form state for an enemy, with every value as text.
 *
 * @param enemy - The enemy to edit.
 * @param growth - The per-level growth of a stock enemy. Leave it out for a story enemy.
 */
function draftFrom(enemy: EnemyDef, growth?: StockEnemy['growth']) {
  const abilities: Partial<Record<EnemyAbility['kind'], Record<string, string>>> = {};
  const affinities: Partial<Record<DamageElement, ElementAffinity>> = Object.fromEntries(
    AFFINITIES.flatMap((affinity) => (enemy[affinity] ?? []).map((element) => [element, affinity])),
  );
  for (const { kind, ...fields } of enemy.abilities ?? []) {
    abilities[kind] = Object.fromEntries(
      Object.entries(fields).map(([field, value]) => [field, String(value)]),
    );
    if (kind === 'inflict' && !abilities[kind].amount)
      abilities[kind].amount = ABILITIES.inflict.amount;
  }
  return {
    id: enemy.id,
    name: enemy.name,
    hp: String(enemy.hp),
    attack: String(enemy.attack),
    defense: String(enemy.defense),
    damage: formatEnemyDamage(enemy.damage),
    fleeDc: String(enemy.fleeDc),
    portrait: enemy.portrait ?? '',
    xp: enemy.xp === undefined ? '' : String(enemy.xp),
    abilities,
    affinities,
    growth: Object.fromEntries(Object.entries(growth ?? {}).map(([key, n]) => [key, String(n)])),
  };
}

/** The enemy editor's form state, with every value as the text the user typed. */
type Draft = ReturnType<typeof draftFrom>;
/**
 * The YAML format the editor exports:
 *
 * - `story`: an inline enemy for a book's `book.yaml`.
 * - `stock`: a stock template with per-level growth for `bestiary.yaml`.
 */
type Format = 'story' | 'stock';

/**
 * Returns the enemy definition the editor's form describes, ready for validation and export.
 * Numeric fields are converted to numbers; blank or invalid ones are kept as text so validation
 * can report them.
 *
 * @param draft - The form state.
 * @param format - The format to export. Story enemies keep `xp`; stock templates keep `growth`.
 */
function draftDefinition(draft: Draft, format: Format) {
  const { name, damage, portrait, xp, growth } = draft;
  const abilities = Object.entries(draft.abilities).flatMap(([kind, fields]) => {
    if (!fields) return [];
    return [
      {
        kind,
        ...Object.fromEntries(
          Object.entries(fields)
            .filter(
              ([key]) => !(kind === 'inflict' && fields.status === 'stun' && key === 'amount'),
            )
            .map(([key, value]) => [
              key,
              key === 'status' || !value.trim() ? value : Number(value),
            ]),
        ),
      },
    ];
  });
  return {
    ...(format === 'stock' || name.trim() ? { name } : {}),
    ...Object.fromEntries(
      ENEMY_STATS.filter((key) => key !== 'damage').map((key) => [
        key,
        draft[key].trim() ? Number(draft[key]) : draft[key],
      ]),
    ),
    damage: /^\d+$/.test(damage.trim()) ? Number(damage) : damage.trim(),
    ...(portrait ? { portrait } : {}),
    ...(format === 'story' && xp.trim() ? { xp: Number(xp) } : {}),
    ...(format === 'stock'
      ? {
          growth: Object.fromEntries(
            Object.entries(growth)
              .filter(([, value]) => value.trim())
              .map(([key, value]) => [key, Number(value)]),
          ),
        }
      : {}),
    ...(abilities.length ? { abilities } : {}),
    ...Object.fromEntries(
      AFFINITIES.flatMap((affinity) => {
        const elements = DAMAGE_ELEMENTS.filter(
          (element) => draft.affinities[element] === affinity,
        );
        return elements.length ? [[affinity, elements]] : [];
      }),
    ),
  };
}

/**
 * Lets the user design an enemy, see its estimated win odds against a chosen practice character
 * as they type, open a practice fight against it, and copy its YAML.
 */
export function EnemyEditor({
  books,
  stockEnemies,
}: {
  /** The books whose enemies can be used as a starting point and whose characters can fight. */
  books: readonly BookDef[];
  /** The stock enemies that can be used as a starting point. */
  stockEnemies: readonly StockEnemy[];
}) {
  const { t, i18n } = useTranslation();
  const { number, signed, locale } = useFormatters();
  const examples = useMemo<
    {
      key: string;
      enemy: EnemyDef;
      stock?: StockEnemy;
      book?: BookDef;
    }[]
  >(
    () => [
      { key: '', enemy: BLANK_ENEMY },
      ...stockEnemies.map((enemy) => ({ key: `stock:${enemy.id}`, enemy, stock: enemy })),
      ...books.flatMap((book) =>
        book.enemies.map((enemy) => ({ key: `book:${book.slug}:${enemy.id}`, enemy, book })),
      ),
    ],
    [books, stockEnemies],
  );
  const players = useMemo<
    {
      label: string;
      /** Whether the label is book content. */
      content?: boolean;
      source: BookDef;
      origin?: string;
      custom?: boolean;
      /** The book whose group lists the character, or none for the practice characters. */
      book?: BookDef;
    }[]
  >(
    () => [
      { label: t('battler.editor.defaultCharacter'), source: STOCK_CHARACTER },
      { label: t('battler.editor.customCharacter'), source: STOCK_CHARACTER, custom: true },
      ...books
        .filter((book) => book.stats.some(({ id }) => id === 'hp'))
        .flatMap((source) => [
          { label: t('battler.editor.bookDefault'), source, book: source },
          ...(source.origins ?? []).map((origin) => ({
            label: origin.name,
            content: true,
            source,
            origin: origin.id,
            book: source,
          })),
        ]),
    ],
    [books, t],
  );
  const playerBooks = useMemo(
    () => [...new Set(players.flatMap(({ book }) => (book ? [book] : [])))],
    [players],
  );
  const [example, setExample] = useState('');
  const [playerIndex, setPlayerIndex] = useState(0);
  const [character, setCharacter] = useState(DEFAULT_PRACTICE_CHARACTER);
  const [format, setFormat] = useState<Format>('story');
  const [level, setLevel] = useState(1);
  const [draft, setDraft] = useState(() => draftFrom(blankEnemy(t)));
  const [clipboardStatus, setClipboardStatus] = useState<{ yaml: string; message: string }>();
  const heading = useRef<HTMLHeadingElement>(null);
  const player = players[playerIndex] ?? players[0];
  const def = useMemo(() => draftDefinition(draft, format), [draft, format]);
  const validation = useMemo(() => {
    if (format === 'story') return validateEnemyDefinition(draft.id, def, 'story');
    const { enemy, errors } = validateEnemyDefinition(draft.id, def, 'stock');
    return { enemy: enemy && scaleEnemy(enemy, level), errors };
  }, [def, draft.id, format, level]);
  const { enemy, errors } = validation;
  const custom = player.custom ? character : undefined;
  const origin = player.origin;
  const matchup = useMemo(
    () =>
      enemy && {
        book: practiceBook(custom ? practiceCharacterBook(custom) : player.source, enemy.id, enemy),
        origin,
        custom,
      },
    [enemy, player.source, origin, custom],
  );
  const [result, setResult] = useState<{
    matchup: NonNullable<typeof matchup>;
    odds: ReturnType<typeof estimatePracticeOdds>;
  }>();

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    document.title = t('battler.title.editor');
  }, [t]);

  useEffect(() => {
    if (!matchup) return;
    const { book, origin, custom } = matchup;
    const timer = setTimeout(() => {
      const initial = custom ? newGame(book, 1, origin, equipPracticeWeapon) : undefined;
      setResult({ matchup, odds: estimatePracticeOdds(book, origin, initial) });
    }, ODDS_DELAY);
    return () => clearTimeout(timer);
  }, [matchup]);

  const fight = enemy && editedFightHref(enemy, player.source, origin, custom);
  const yaml = enemy ? enemyDefinitionYaml(draft.id, def) : undefined;
  const odds = result && result.matchup === matchup ? result.odds : undefined;

  function chooseExample(key: string) {
    const next = examples.find((option) => option.key === key);
    if (!next) return;
    const { stock, book } = next;
    setExample(key);
    setDraft(draftFrom(next.enemy === BLANK_ENEMY ? blankEnemy(t) : next.enemy, stock?.growth));
    setFormat(stock ? 'stock' : 'story');
    setLevel(1);
    setPlayerIndex(
      Math.max(
        0,
        players.findIndex((player) => player.source === book),
      ),
    );
    setClipboardStatus(undefined);
  }

  function setField(
    key: 'id' | 'name' | 'portrait' | 'xp' | (typeof ENEMY_STATS)[number],
    value: string,
  ) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  async function copyYaml(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setClipboardStatus({ yaml: text, message: t('battler.editor.copied') });
    } catch {
      setClipboardStatus({ yaml: text, message: t('battler.editor.copyFailed') });
    }
  }

  return (
    <main className="battler enemy-editor">
      <header className="hero">
        <div className="toolbar-actions">
          <a href="#/battler">{t('battler.nav.back')}</a>
          <a href="#/battler/lab">{t('battler.nav.lab')}</a>
        </div>
        <h1 ref={heading} tabIndex={-1}>
          {t('battler.editor.title')}
        </h1>
        <p>{t('battler.editor.intro')}</p>
        <label>
          {t('battler.editor.startFrom')}
          <select value={example} onChange={(event) => chooseExample(event.currentTarget.value)}>
            <option value="">{t('battler.editor.blankEnemy')}</option>
            {stockEnemies.length > 0 && (
              <optgroup label={t('battler.editor.stockExamples')}>
                {stockEnemies.map((enemy) => (
                  <option key={enemy.id} value={`stock:${enemy.id}`} {...CONTENT_ATTRIBUTES}>
                    {enemy.name}
                  </option>
                ))}
              </optgroup>
            )}
            {books
              .filter((book) => book.enemies.length > 0)
              .map((book) => (
                <optgroup key={book.slug} label={book.title} {...CONTENT_ATTRIBUTES}>
                  {book.enemies.map((enemy) => (
                    <option key={enemy.id} value={`book:${book.slug}:${enemy.id}`}>
                      {enemy.name}
                    </option>
                  ))}
                </optgroup>
              ))}
          </select>
        </label>
      </header>
      <div className="enemy-editor-layout">
        <section aria-label={t('battler.editor.definition')}>
          <fieldset>
            <legend>{t('battler.editor.stats')}</legend>
            <div className="enemy-editor-fields">
              <label>
                {t('battler.editor.format')}
                <select
                  value={format}
                  onChange={(event) =>
                    setFormat(event.currentTarget.value === 'stock' ? 'stock' : 'story')
                  }
                >
                  <option value="story">{t('battler.editor.formatStory')}</option>
                  <option value="stock">{t('battler.editor.formatStock')}</option>
                </select>
              </label>
              <label>
                {t('battler.editor.id')}
                <input
                  value={draft.id}
                  onChange={(event) => setField('id', event.currentTarget.value)}
                />
              </label>
              <label>
                {t('battler.editor.name')}
                <input
                  value={draft.name}
                  onChange={(event) => setField('name', event.currentTarget.value)}
                />
              </label>
              {ENEMY_STATS.map((key) => (
                <label key={key}>
                  {t(`battler.editor.stat.${key}`)}
                  <input
                    value={draft[key]}
                    inputMode={key === 'damage' ? 'text' : 'numeric'}
                    onChange={(event) => setField(key, event.currentTarget.value)}
                    aria-describedby={key === 'damage' ? 'editor-damage-hint' : undefined}
                  />
                  {key === 'damage' && (
                    <small id="editor-damage-hint">{t('battler.editor.damageHint')}</small>
                  )}
                </label>
              ))}
              <label>
                {t('battler.editor.portrait')}
                <input
                  value={draft.portrait}
                  onChange={(event) => setField('portrait', event.currentTarget.value)}
                />
              </label>
              {format === 'story' && (
                <label>
                  {t('battler.editor.xp')}
                  <input
                    inputMode="numeric"
                    value={draft.xp}
                    onChange={(event) => setField('xp', event.currentTarget.value)}
                  />
                  <small>{t('battler.editor.xpHint')}</small>
                </label>
              )}
            </div>
          </fieldset>
          {format === 'stock' && (
            <fieldset>
              <legend>{t('battler.editor.growthTitle')}</legend>
              <div className="enemy-editor-fields">
                {ENEMY_STATS.map((key) => (
                  <label key={key}>
                    {t('battler.editor.growth', { stat: t(`battler.editor.stat.${key}`) })}
                    <input
                      inputMode="numeric"
                      placeholder={number(0)}
                      value={draft.growth[key] ?? ''}
                      onChange={(event) => {
                        const value = event.currentTarget.value;
                        setDraft((current) => ({
                          ...current,
                          growth: { ...current.growth, [key]: value },
                        }));
                      }}
                    />
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <fieldset>
            <legend>{t('battler.editor.affinities')}</legend>
            <div className="enemy-editor-fields">
              {DAMAGE_ELEMENTS.map((element) => (
                <label key={element}>
                  {elementName(t, element)}
                  <select
                    value={draft.affinities[element] ?? ''}
                    onChange={(event) => {
                      const value = event.currentTarget.value;
                      const affinity = AFFINITIES.find((option) => option === value);
                      setDraft((current) => ({
                        ...current,
                        affinities: { ...current.affinities, [element]: affinity },
                      }));
                    }}
                  >
                    <option value="">{t('battler.editor.affinity.normal')}</option>
                    <option value="weak">{t('battler.editor.affinity.weak')}</option>
                    <option value="resist">{t('battler.editor.affinity.resist')}</option>
                    <option value="immune">{t('battler.editor.affinity.immune')}</option>
                  </select>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>{t('battler.editor.abilities')}</legend>
            {ABILITY_KINDS.map((kind) => {
              const ability = draft.abilities[kind];
              return (
                <div className="enemy-editor-ability" key={kind}>
                  <label>
                    <input
                      type="checkbox"
                      checked={!!ability}
                      onChange={(event) => {
                        const enabled = event.currentTarget.checked;
                        setDraft((current) => ({
                          ...current,
                          abilities: {
                            ...current.abilities,
                            [kind]: enabled ? ABILITIES[kind] : undefined,
                          },
                        }));
                      }}
                    />{' '}
                    {t(`battler.editor.ability.${kind}`)}
                  </label>
                  {ability && (
                    <div className="enemy-editor-fields">
                      {Object.keys(ABILITIES[kind]).map((key) => {
                        if (kind === 'inflict' && ability.status === 'stun' && key === 'amount')
                          return null;
                        const change = (value: string) =>
                          setDraft((current) => ({
                            ...current,
                            abilities: {
                              ...current.abilities,
                              [kind]: { ...ability, [key]: value },
                            },
                          }));
                        return (
                          <label key={key}>
                            {t(`battler.editor.abilityField.${key as AbilityField}`)}
                            {key === 'status' ? (
                              <select
                                value={ability[key]}
                                onChange={(event) => change(event.currentTarget.value)}
                              >
                                {INFLICT_STATUSES.map((status) => (
                                  <option key={status} value={status}>
                                    {statusName(t, status)}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                value={ability[key]}
                                inputMode="decimal"
                                onChange={(event) => change(event.currentTarget.value)}
                              />
                            )}
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </fieldset>
        </section>
        <section aria-labelledby="editor-preview">
          <h2 id="editor-preview">{t('battler.editor.preview')}</h2>
          <label>
            {t('battler.setup.character')}
            <select
              value={playerIndex}
              onChange={(event) => setPlayerIndex(Number(event.currentTarget.value))}
            >
              {players.map(
                ({ label, book }, index) =>
                  !book && (
                    <option key={index} value={index}>
                      {label}
                    </option>
                  ),
              )}
              {playerBooks.map((group) => (
                <optgroup key={group.slug} label={group.title} {...CONTENT_ATTRIBUTES}>
                  {players.map(
                    ({ label, content, book }, index) =>
                      book === group && (
                        // Inside a book's group, catalog text switches back to the reader's language.
                        <option
                          key={index}
                          value={index}
                          lang={content ? undefined : locale}
                          dir={content ? undefined : i18n.dir(locale)}
                          translate={content ? undefined : 'yes'}
                        >
                          {label}
                        </option>
                      ),
                  )}
                </optgroup>
              ))}
            </select>
          </label>
          {custom && <PracticeCharacterEditor character={custom} onChange={setCharacter} />}
          {format === 'stock' && (
            <label>
              {t('battler.editor.previewLevel')}
              <select
                value={level}
                onChange={(event) => setLevel(Number(event.currentTarget.value))}
              >
                {Array.from({ length: MAX_ENEMY_LEVEL }, (_, index) => (
                  <option key={index} value={index + 1}>
                    {number(index + 1)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div aria-live="polite">
            {errors.length ? (
              <>
                <p>{t('battler.editor.fixErrors')}</p>
                <ul className="notice">
                  {errors.map((error, index) => (
                    <li key={index}>
                      <EngineMessageText message={error} />
                    </li>
                  ))}
                </ul>
              </>
            ) : !odds ? (
              <p>{t('battler.editor.calculating')}</p>
            ) : null}
          </div>
          {odds && <BattleOdds odds={odds} heading={false} />}
          {enemy && (
            <p className="muted">
              {t('battler.editor.summary', {
                hp: number(enemy.hp),
                attack: number(enemy.attack),
                defense: number(enemy.defense),
                damage: enemyDamageText(t, { number, signed }, enemy.damage),
                fleeDc: number(enemy.fleeDc),
              })}
            </p>
          )}
          <div className="toolbar-actions">
            {fight ? (
              <a className="button" href={fight}>
                {t('battler.editor.fight')}
              </a>
            ) : (
              <button disabled>{t('battler.editor.fight')}</button>
            )}
            <button type="button" disabled={!yaml} onClick={() => yaml && void copyYaml(yaml)}>
              {t('battler.editor.copy')}
            </button>
          </div>
          {enemy && !fight && <p className="notice">{t('battler.editor.tooLarge')}</p>}
          <p className="muted">{t('battler.editor.noRecords')}</p>
          {clipboardStatus && clipboardStatus.yaml === yaml && (
            <p role="status">{clipboardStatus.message}</p>
          )}
          {yaml && (
            <label>
              {t('battler.editor.yaml')}
              <textarea readOnly rows={10} value={yaml} {...CONTENT_ATTRIBUTES} />
            </label>
          )}
        </section>
      </div>
    </main>
  );
}
