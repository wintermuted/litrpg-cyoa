import { useTranslation } from 'react-i18next';
import type { RollResult } from '@litrpg-cyoa/engine';
import { useFormatters } from '../i18n/formatters';
import { CheckLabel } from './CheckLabel';
import { DirectionGlyph } from './DirectionGlyph';

/** The decorative die shown before a check's label. */
const DICE_ICON = '🎲';

/** Shows a dice check: its label, each die rolled, the expression, and whether it succeeded. */
export function DiceRoll({ roll }: { roll: RollResult }) {
  const { t } = useTranslation();
  const { number } = useFormatters();
  const dice = roll.rolls.flatMap((r) => r.values.map((value) => ({ value, sides: r.sides })));
  return (
    <div className={`roll ${roll.success ? 'success' : 'failure'}`} role="status">
      <div className="roll-label">
        {DICE_ICON} <CheckLabel label={roll.label} source={roll.source} />
      </div>
      {dice.length > 0 && (
        <div className="dice">
          {dice.map((d, i) => (
            <span
              key={i}
              className="die"
              style={{ animationDelay: `${i * 90}ms` }}
              title={t('character.dice.die', { sides: number(d.sides) })}
            >
              {number(d.value)}
            </span>
          ))}
        </div>
      )}
      <div className="roll-math">
        <code translate="no">{roll.source}</code>
        {roll.left !== undefined && (
          <span>
            <DirectionGlyph />{' '}
            {/* The comparison is the check's expression worked out, so it reads left to right like the
                expression in every language, rather than as a right-to-left formula. */}
            <bdi dir="ltr">
              {t('character.dice.comparison', {
                left: number(roll.left),
                op: roll.op ?? '',
                right: roll.right !== undefined ? number(roll.right) : '',
              })}
            </bdi>
          </span>
        )}
        <strong>{roll.success ? t('character.dice.success') : t('character.dice.failure')}</strong>
      </div>
    </div>
  );
}
