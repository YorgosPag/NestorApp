/**
 * @fileoverview **Η ΜΙΑ ΜΕΤΑΦΡΑΣΗ ΕΠΙΛΟΓΩΝ** — `LabelKeyOption[]` (κλειδιά) → `SelectOption[]` (ετικέτες), με τη σειρά και τις
 *   τιμές αυτούσιες.
 * @related ADR-588 (Φ3 της ενοποίησης «Select με ετικέτα») · CHECK 3.34 G
 * @module lib/forms/translate-options
 *
 * 🔑 Χωριστά από τους τύπους (`./select-options`) **επίτηδες**: η πύλη 3.34 ακολουθεί το module, και μια διαδρομή που
 *    χρειάζεται μόνο τον τύπο **δεν** πρέπει να φτάνει στη δυναμική `t(option.labelKey)`. Τη συνάρτηση την εισάγει μόνο
 *    η οθόνη που μεταφράζει.
 *
 * **Layering**: leaf — μόνο `import type`, καμία εξάρτηση από React ή από `components/`.
 */

import type { LabelKeyOption, SelectOption } from './select-options';

/** Κλειδιά → ετικέτες, με τη σειρά και τις τιμές αυτούσιες. */
export function translateOptions<T extends string>(
  options: ReadonlyArray<LabelKeyOption<T>>,
  t: (key: string) => string,
): SelectOption<T>[] {
  return options.map((option) => ({ value: option.value, label: t(option.labelKey) }));
}
