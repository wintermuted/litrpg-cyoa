import { Trans } from 'react-i18next';
import { CONTENT, CONTENT_ATTRIBUTES } from './content';

/**
 * Shows a check's label, which is the book's English text. A check without a label shows "Roll"
 * and its dice expression, with the expression marked as book text.
 */
export function CheckLabel({
  label,
  source,
}: {
  /** The label the book gives the check. None when unset. */
  label?: string;
  /** The check's dice expression as written in the book, such as `wits + 1d6 >= 6`. */
  source: string;
}) {
  return label === undefined ? (
    // The expression can contain `<`, so it's escaped for Trans's markup and unescaped after.
    <Trans
      i18nKey="engine.check.roll"
      values={{ source }}
      tOptions={{ interpolation: { escapeValue: true } }}
      shouldUnescape
      components={{ content: CONTENT }}
    />
  ) : (
    <span {...CONTENT_ATTRIBUTES}>{label}</span>
  );
}
