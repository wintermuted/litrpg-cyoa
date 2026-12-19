import { useEffect, useMemo, useRef, useState } from 'react';
import {
  DAMAGE_ELEMENTS,
  elementNames,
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
import { BattleOdds, PracticeCharacterEditor } from './BattlerPage';
import { editedFightHref } from './editedEnemy';
import {
  DEFAULT_PRACTICE_CHARACTER,
  equipPracticeWeapon,
  practiceCharacterBook,
} from './practiceCharacter';
import { estimatePracticeOdds, practiceBook, STOCK_CHARACTER } from './practiceBattle';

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
const STAT_LABELS = {
  hp: 'Health (HP)',
  attack: 'Attack',
  defense: 'Defense',
  damage: 'Damage',
  fleeDc: 'Flee DC',
};
const ABILITY_LABELS: Record<string, string> = {
  every: 'Every N rounds',
  damageBonus: 'Damage bonus',
  below: 'Below health fraction',
  attackBonus: 'Attack bonus',
  amount: 'Amount',
  status: 'Status',
  chance: 'Chance per hit',
  rounds: 'Rounds',
};
const BLANK_ENEMY: EnemyDef = {
  id: 'new_enemy',
  name: 'New enemy',
  hp: 6,
  attack: 0,
  defense: 10,
  damage: 2,
  fleeDc: 10,
};
const ODDS_DELAY = 250;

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
  const examples = useMemo<
    {
      key: string;
      label: string;
      enemy: EnemyDef;
      stock?: StockEnemy;
      book?: BookDef;
    }[]
  >(
    () => [
      { key: '', label: 'Blank enemy', enemy: BLANK_ENEMY },
      ...stockEnemies.map((enemy) => ({
        key: `stock:${enemy.id}`,
        label: `Stock · ${enemy.name}`,
        enemy,
        stock: enemy,
      })),
      ...books.flatMap((book) =>
        book.enemies.map((enemy) => ({
          key: `book:${book.slug}:${enemy.id}`,
          label: `${book.title} · ${enemy.name}`,
          enemy,
          book,
        })),
      ),
    ],
    [books, stockEnemies],
  );
  const players = useMemo<
    {
      label: string;
      source: BookDef;
      origin?: string;
      custom?: boolean;
    }[]
  >(
    () => [
      { label: 'Default practice character', source: STOCK_CHARACTER },
      { label: 'Custom practice character', source: STOCK_CHARACTER, custom: true },
      ...books
        .filter((book) => book.stats.some(({ id }) => id === 'hp'))
        .flatMap((source) => [
          { label: `${source.title} · Default character`, source },
          ...(source.origins ?? []).map((origin) => ({
            label: `${source.title} · ${origin.name}`,
            source,
            origin: origin.id,
          })),
        ]),
    ],
    [books],
  );
  const [example, setExample] = useState('');
  const [playerIndex, setPlayerIndex] = useState(0);
  const [character, setCharacter] = useState(DEFAULT_PRACTICE_CHARACTER);
  const [format, setFormat] = useState<Format>('story');
  const [level, setLevel] = useState(1);
  const [draft, setDraft] = useState(() => draftFrom(BLANK_ENEMY));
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
    document.title = 'Live enemy editor · Lit RPG Adventures';
    heading.current?.focus({ preventScroll: true });
  }, []);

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
    setDraft(draftFrom(next.enemy, stock?.growth));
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
    key: 'id' | 'name' | 'portrait' | 'xp' | keyof typeof STAT_LABELS,
    value: string,
  ) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  async function copyYaml(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setClipboardStatus({ yaml: text, message: 'YAML copied.' });
    } catch {
      setClipboardStatus({
        yaml: text,
        message: 'Could not copy YAML. Select it below to copy manually.',
      });
    }
  }

  return (
    <main className="battler enemy-editor">
      <header className="hero">
        <div className="toolbar-actions">
          <a href="#/battler">Back to Battler</a>
          <a href="#/battler/lab">Balance lab</a>
        </div>
        <h1 ref={heading} tabIndex={-1}>
          Live enemy editor
        </h1>
        <p>
          Prototype an enemy, try a practice fight, and copy the YAML into your book or bestiary.
        </p>
        <label>
          Start from (replaces the draft)
          <select value={example} onChange={(event) => chooseExample(event.currentTarget.value)}>
            {examples.map(({ key, label }) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </header>
      <div className="enemy-editor-layout">
        <section aria-label="Enemy definition">
          <fieldset>
            <legend>Enemy stats</legend>
            <div className="enemy-editor-fields">
              <label>
                YAML format
                <select
                  value={format}
                  onChange={(event) =>
                    setFormat(event.currentTarget.value === 'stock' ? 'stock' : 'story')
                  }
                >
                  <option value="story">Inline story enemy (book.yaml)</option>
                  <option value="stock">Stock template (bestiary.yaml)</option>
                </select>
              </label>
              <label>
                Enemy ID
                <input
                  value={draft.id}
                  onChange={(event) => setField('id', event.currentTarget.value)}
                />
              </label>
              <label>
                Name
                <input
                  value={draft.name}
                  onChange={(event) => setField('name', event.currentTarget.value)}
                />
              </label>
              {ENEMY_STATS.map((key) => (
                <label key={key}>
                  {STAT_LABELS[key]}
                  <input
                    value={draft[key]}
                    inputMode={key === 'damage' ? 'text' : 'numeric'}
                    onChange={(event) => setField(key, event.currentTarget.value)}
                    aria-describedby={key === 'damage' ? 'editor-damage-hint' : undefined}
                  />
                  {key === 'damage' && (
                    <small id="editor-damage-hint">Flat damage or dice, e.g. 1d8+1</small>
                  )}
                </label>
              ))}
              <label>
                Portrait path (optional)
                <input
                  value={draft.portrait}
                  onChange={(event) => setField('portrait', event.currentTarget.value)}
                />
              </label>
              {format === 'story' && (
                <label>
                  XP (optional)
                  <input
                    inputMode="numeric"
                    value={draft.xp}
                    onChange={(event) => setField('xp', event.currentTarget.value)}
                  />
                  <small>Requires leveling in the destination book.</small>
                </label>
              )}
            </div>
          </fieldset>
          {format === 'stock' && (
            <fieldset>
              <legend>Growth per level</legend>
              <div className="enemy-editor-fields">
                {ENEMY_STATS.map((key) => (
                  <label key={key}>
                    {STAT_LABELS[key]} growth
                    <input
                      inputMode="numeric"
                      placeholder="0"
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
            <legend>Elemental affinities</legend>
            <div className="enemy-editor-fields">
              {DAMAGE_ELEMENTS.map((element) => (
                <label key={element}>
                  {elementNames[element]}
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
                    <option value="">Normal</option>
                    <option value="weak">Weak</option>
                    <option value="resist">Resistant</option>
                    <option value="immune">Immune</option>
                  </select>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>Abilities</legend>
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
                    {kind[0].toUpperCase() + kind.slice(1)}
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
                            {ABILITY_LABELS[key]}
                            {key === 'status' ? (
                              <select
                                value={ability[key]}
                                onChange={(event) => change(event.currentTarget.value)}
                              >
                                {['poison', 'bleed', 'stun', 'weakened'].map((status) => (
                                  <option key={status} value={status}>
                                    {status}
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
          <h2 id="editor-preview">Practice preview</h2>
          <label>
            Practice character
            <select
              value={playerIndex}
              onChange={(event) => setPlayerIndex(Number(event.currentTarget.value))}
            >
              {players.map(({ label }, index) => (
                <option key={index} value={index}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {custom && <PracticeCharacterEditor character={custom} onChange={setCharacter} />}
          {format === 'stock' && (
            <label>
              Preview level
              <select
                value={level}
                onChange={(event) => setLevel(Number(event.currentTarget.value))}
              >
                {Array.from({ length: MAX_ENEMY_LEVEL }, (_, index) => (
                  <option key={index} value={index + 1}>
                    {index + 1}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div aria-live="polite">
            {errors.length ? (
              <>
                <p>Fix these enemy fields to preview or export:</p>
                <ul className="notice">
                  {errors.map((error, index) => (
                    <li key={index}>{error}</li>
                  ))}
                </ul>
              </>
            ) : !odds ? (
              <p>Calculating win odds…</p>
            ) : null}
          </div>
          {odds && <BattleOdds odds={odds} heading={false} />}
          {enemy && (
            <p className="muted">
              {enemy.hp} HP · Attack {enemy.attack} · Defense {enemy.defense} · Damage{' '}
              {formatEnemyDamage(enemy.damage)} · Flee DC {enemy.fleeDc}
            </p>
          )}
          <div className="toolbar-actions">
            {fight ? (
              <a className="button" href={fight}>
                Fight it
              </a>
            ) : (
              <button disabled>Fight it</button>
            )}
            <button type="button" disabled={!yaml} onClick={() => yaml && void copyYaml(yaml)}>
              Copy YAML
            </button>
          </div>
          {enemy && !fight && (
            <p className="notice">
              This enemy is too large for a fight link. Shorten its ID, name or portrait path.
            </p>
          )}
          <p className="muted">Edited fights do not count toward bestiary records.</p>
          {clipboardStatus && clipboardStatus.yaml === yaml && (
            <p role="status">{clipboardStatus.message}</p>
          )}
          {yaml && (
            <label>
              Enemy YAML
              <textarea readOnly rows={10} value={yaml} />
            </label>
          )}
        </section>
      </div>
    </main>
  );
}
