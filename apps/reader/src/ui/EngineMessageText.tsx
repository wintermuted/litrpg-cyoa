import { Children, type ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import type { EngineMessage, EngineMessageParam } from '@litrpg-cyoa/engine';
import { engineMessageParams } from '../i18n/engineMessages';
import { CONTENT_ATTRIBUTES } from './content';

/** Whether a message parameter is a message of its own, such as the roll an unlabeled check shows. */
function isMessage(value: EngineMessageParam): value is EngineMessage {
  return typeof value === 'object' && !Array.isArray(value);
}

/**
 * Shows the book text an engine message marks, such as a check's label, marked as English. A
 * message nested in it is in the reader's language, so it's shown as a message of its own, with
 * only its book text marked. Anything else in the marked text, such as the isolates the
 * pseudo-locales put around a value, stays as it is.
 */
function ContentMark({
  nested,
  children,
}: {
  /** The messages nested in the parameters, by the text they fill in. */
  nested: ReadonlyMap<string, EngineMessage>;
  /** The text the catalog entry marks. */
  children?: ReactNode;
}) {
  const parts = Children.toArray(children);
  const text = parts.every((part) => typeof part === 'string') ? parts.join('') : '';
  const match = [...nested].find(([nestedText]) => nestedText !== '' && text.includes(nestedText));
  if (match) {
    const [value, message] = match;
    const at = text.indexOf(value);
    return (
      <>
        {text.slice(0, at)}
        <EngineMessageText message={message} />
        {text.slice(at + value.length)}
      </>
    );
  }
  return <span {...CONTENT_ATTRIBUTES}>{children}</span>;
}

/**
 * Shows a message from the engine in the reader's language, such as a check's outcome in the
 * journal. Book text in it, such as the check's label, is marked as English.
 */
export function EngineMessageText({
  message,
}: {
  /** The message's key and parameters. */
  message: EngineMessage;
}) {
  const { t } = useTranslation();
  const values = engineMessageParams(t, message);
  const nested = new Map(
    Object.entries(message.params ?? {}).flatMap(([name, value]) =>
      isMessage(value) ? [[String(values[name]), value] as const] : [],
    ),
  );
  // Each key needs its own parameters, which the engine supplies, so they aren't checked here.
  // Book text can contain `<`, so it's escaped for Trans's markup and unescaped after.
  return (
    <Trans
      i18nKey={`engine.${message.key}` as 'engine.journal.checkSucceeded'}
      values={values as never}
      tOptions={{ interpolation: { escapeValue: true } }}
      shouldUnescape
      components={{ content: <ContentMark nested={nested} /> }}
    />
  );
}
