import app from './en/app';
import battler from './en/battler';
import campaign from './en/campaign';
import character from './en/character';
import combat from './en/combat';
import credits from './en/credits';
import delve from './en/delve';
import engine from './en/engine';
import library from './en/library';
import reader from './en/reader';
import terms from './en/terms';

/**
 * The English catalog, the source every other language is translated from. Each section lives in
 * its own module under `en/`, named after the screens it covers.
 */
const en = {
  terms,
  app,
  library,
  reader,
  character,
  combat,
  battler,
  delve,
  campaign,
  engine,
  credits,
} as const;

/**
 * The shape another language's catalog must have: the same keys as English, with any text.
 * Plural keys may differ, such as `_few` and `_many`; the catalog check compares them with
 * `Intl.PluralRules`.
 */
export type Translation<T = typeof en> = {
  -readonly [K in keyof T]: T[K] extends string ? string : Translation<T[K]>;
};

export default en;
