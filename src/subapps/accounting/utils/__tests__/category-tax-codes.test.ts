/**
 * @fileoverview **Οι φορολογικοί κωδικοί μιας κατηγορίας — ενσωματωμένης ή προσαρμοσμένης** — ADR-ACC-021.
 * @related subapps/accounting/utils/category-tax-codes.ts
 *
 *   Κ1  🔑 Ενσωματωμένη ⇒ οι κωδικοί του ορισμού της (ίδιοι με το `getCategoryByCode`).
 *   Κ2  🔴 Προσαρμοσμένη ⇒ οι κωδικοί που όρισε ο χρήστης — ΟΧΙ οι ψεύτικες προεπιλογές `category1_3` / κενό E3.
 *   Κ3  🔑 Άγνωστη ⇒ `null` (ο καλών αποφασίζει).
 */

import { getCategoryByCode } from '../../config/account-categories';
import type { CustomCategoryDocument } from '../../types/custom-category';
import { categoryTaxCodesOf } from '../category-tax-codes';

const CUSTOM = {
  code: 'custom_ab12cd34', type: 'expense', mydataCode: 'category2_1', e3Code: '102_001', vatDeductible: true,
  isActive: false,
} as unknown as CustomCategoryDocument;

describe('categoryTaxCodesOf', () => {
  it('Κ1: ενσωματωμένη ⇒ ο ορισμός της', () => {
    const def = getCategoryByCode('rent');
    expect(def).toBeDefined();
    expect(categoryTaxCodesOf('rent', [CUSTOM])).toEqual({
      mydataCode: def?.mydataCode, e3Code: def?.e3Code, vatDeductible: def?.vatDeductible,
    });
  });

  it('Κ2: προσαρμοσμένη (και ανενεργή) ⇒ οι δικοί της κωδικοί', () => {
    expect(categoryTaxCodesOf('custom_ab12cd34', [CUSTOM])).toEqual({
      mydataCode: 'category2_1', e3Code: '102_001', vatDeductible: true,
    });
  });

  it('Κ3: άγνωστη ⇒ null', () => {
    expect(categoryTaxCodesOf('custom_unknown', [CUSTOM])).toBeNull();
  });
});
