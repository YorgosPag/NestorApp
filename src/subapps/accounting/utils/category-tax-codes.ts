/**
 * @fileoverview Φορολογικοί κωδικοί μιας κατηγορίας εγγραφής — ΕΝΑ σημείο για ενσωματωμένες ΚΑΙ προσαρμοσμένες
 * @description Η κατηγορία μιας εγγραφής είναι είτε ενσωματωμένη (`ACCOUNT_CATEGORIES`) είτε προσαρμοσμένη
 *   (`custom_…`, ADR-ACC-021). Ο καλών που ρωτούσε μόνο το `getCategoryByCode` έπαιρνε `undefined` για την
 *   προσαρμοσμένη και έπεφτε σε ψεύτικες προεπιλογές (`category1_3`, κενό E3, «δεν εκπίπτει») — δηλαδή λάθος
 *   χαρακτηρισμό myDATA. Εδώ: ενσωματωμένη ⇒ ο ορισμός της · προσαρμοσμένη ⇒ οι κωδικοί που όρισε ο χρήστης ·
 *   άγνωστη ⇒ `null` (ο καλών αποφασίζει, ποτέ σιωπηλή μαντεψιά εδώ).
 *
 * @see ADR-ACC-021 Custom Categories
 */

import { getCategoryByCode } from '../config/account-categories';
import type { AccountCategory } from '../types/common';
import type { CustomCategoryDocument } from '../types/custom-category';
import type { JournalEntry } from '../types/journal';

/** Τα πεδία που αντιγράφει η εγγραφή από την κατηγορία της τη στιγμή της καταχώρισης. */
export type CategoryTaxCodes = Pick<JournalEntry, 'mydataCode' | 'e3Code' | 'vatDeductible'>;

/** Οι φορολογικοί κωδικοί της κατηγορίας `code` — `null` αν δεν είναι ούτε ενσωματωμένη ούτε γνωστή προσαρμοσμένη. */
export function categoryTaxCodesOf(
  code: AccountCategory,
  customCategories: readonly CustomCategoryDocument[]
): CategoryTaxCodes | null {
  const builtIn = getCategoryByCode(code);
  if (builtIn) {
    return { mydataCode: builtIn.mydataCode, e3Code: builtIn.e3Code, vatDeductible: builtIn.vatDeductible };
  }
  const custom = customCategories.find((candidate) => candidate.code === code);
  if (!custom) return null;
  return { mydataCode: custom.mydataCode, e3Code: custom.e3Code, vatDeductible: custom.vatDeductible };
}
