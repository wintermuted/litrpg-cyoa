import { elementNames, isDamageElement } from '@litrpg-cyoa/engine';
import { STOCK_CHARACTER } from './practiceBattle';
import {
  DEFAULT_PRACTICE_LOADOUT,
  MAX_PRACTICE_ITEMS,
  PRACTICE_ELEMENTS,
  PRACTICE_ITEMS,
  PRACTICE_SKILLS,
  PRACTICE_STATS,
  type PracticeLoadout,
} from './practiceLoadout';

export function PracticeCharacterControls({
  loadout,
  custom,
  onChange,
}: {
  loadout: PracticeLoadout;
  custom: boolean;
  onChange: (loadout: PracticeLoadout) => void;
}) {
  return (
    <details className="practice-loadout">
      <summary>Customize practice character</summary>
      <fieldset className="practice-loadout-options">
        <legend>Starting stats</legend>
        {PRACTICE_STATS.map(({ id, label, min, max }) => (
          <label key={id}>
            <span>
              {label}: <strong aria-hidden="true">{loadout.stats[id]}</strong>
            </span>
            <input
              type="range"
              min={min}
              max={max}
              value={loadout.stats[id]}
              onChange={(event) =>
                onChange({
                  ...loadout,
                  stats: { ...loadout.stats, [id]: event.target.valueAsNumber },
                })
              }
            />
          </label>
        ))}
      </fieldset>
      <fieldset className="practice-loadout-options">
        <legend>Starting item counts</legend>
        {PRACTICE_ITEMS.map((id) => (
          <label key={id}>
            {STOCK_CHARACTER.items.find((item) => item.id === id)?.name}
            <select
              value={loadout.items[id]}
              onChange={(event) =>
                onChange({
                  ...loadout,
                  items: { ...loadout.items, [id]: Number(event.target.value) },
                })
              }
            >
              {Array.from({ length: MAX_PRACTICE_ITEMS + 1 }, (_, count) => (
                <option key={count}>{count}</option>
              ))}
            </select>
          </label>
        ))}
      </fieldset>
      <fieldset className="practice-loadout-skills">
        <legend>Known skills</legend>
        {PRACTICE_SKILLS.map(({ id, name, description }, index) => (
          <label key={id} title={description}>
            <input
              type="checkbox"
              checked={!!(loadout.skills & (1 << index))}
              onChange={() => onChange({ ...loadout, skills: loadout.skills ^ (1 << index) })}
            />{' '}
            {name}
          </label>
        ))}
      </fieldset>
      <label className="practice-loadout-element">
        Weapon element
        <select
          value={loadout.element}
          onChange={(event) => {
            const element = event.target.value;
            if (isDamageElement(element)) onChange({ ...loadout, element });
          }}
        >
          {PRACTICE_ELEMENTS.map((element) => (
            <option key={element} value={element}>
              {elementNames[element]}
            </option>
          ))}
        </select>
      </label>
      <button
        className="ghost"
        type="button"
        disabled={!custom}
        onClick={() => onChange(DEFAULT_PRACTICE_LOADOUT)}
      >
        Reset to default
      </button>
    </details>
  );
}
