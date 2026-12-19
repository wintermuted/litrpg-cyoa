import type { RollResult } from '@litrpg-cyoa/engine';

/** Shows a dice check: its label, each die rolled, the expression, and whether it succeeded. */
export function DiceRoll({ roll }: { roll: RollResult }) {
  const dice = roll.rolls.flatMap((r) => r.values.map((value) => ({ value, sides: r.sides })));
  return (
    <div className={`roll ${roll.success ? 'success' : 'failure'}`} role="status">
      <div className="roll-label">🎲 {roll.label}</div>
      {dice.length > 0 && (
        <div className="dice">
          {dice.map((d, i) => (
            <span
              key={i}
              className="die"
              style={{ animationDelay: `${i * 90}ms` }}
              title={`d${d.sides}`}
            >
              {d.value}
            </span>
          ))}
        </div>
      )}
      <div className="roll-math">
        <code>{roll.source}</code>
        {roll.left !== undefined && (
          <span>
            {' '}
            → {roll.left} {roll.op} {roll.right}
          </span>
        )}
        <strong>{roll.success ? 'Success' : 'Failure'}</strong>
      </div>
    </div>
  );
}
