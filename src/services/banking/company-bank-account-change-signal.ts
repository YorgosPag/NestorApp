/**
 * @fileoverview Σήμα «άλλαξαν οι λογαριασμοί της εταιρείας» — ζωντανή ενημέρωση χωρίς δεύτερη σύνθεση (ADR-963 §4.2)
 * @description Ο λογαριασμός της εταιρείας αλλάζει από **δύο** οθόνες (Επαφές · Ρύθμιση Λογιστικού) και από το AI. Η λίστα
 *   του Λογιστικού είναι **προβολή** (ταυτότητα ⨝ ρόλος) που συνθέτει ΜΟΝΟ ο server (`bank-account-projection.ts`).
 *   Αντί να ξαναγραφτεί η σύνθεση στον browser (δεύτερη αλήθεια), ακούμε τις **δύο πηγές** της και στέλνουμε σήμα·
 *   ο καταναλωτής ξαναδιαβάζει την προβολή. Μοτίβο «invalidate-then-refetch» (Figma/Linear sync: ειδοποίηση αλλαγής,
 *   όχι αντιγραφή κατάστασης· TanStack Query `invalidateQueries`).
 *
 *   - Ταυτότητα: `contacts/{selfContact}/bank_accounts` μέσω του δηλωμένου αναγνώστη `BankAccountsService`.
 *   - Ρόλος: `accounting_bank_accounts` του μισθωτή (ο `firestoreQueryService` βάζει το φίλτρο `companyId`).
 *   Το πρώτο στιγμιότυπο κάθε πηγής είναι η τρέχουσα κατάσταση, **όχι** αλλαγή ⇒ δεν στέλνει σήμα.
 *   Χωρίς δικαίωμα ανάγνωσης του Λογιστικού ο κανόνας αρνείται ⇒ απλώς δεν υπάρχει ζωντανό σήμα ρόλου (καμία βλάβη).
 * @module services/banking/company-bank-account-change-signal
 * @see ADR-963 §4.2 · §4.8
 */

import type { Unsubscribe } from 'firebase/firestore';

import { firestoreQueryService } from '@/services/firestore/firestore-query.service';
import { createModuleLogger } from '@/lib/telemetry';
import { BankAccountsService } from './BankAccountsService';

const logger = createModuleLogger('CompanyBankAccountChangeSignal');

/** Καλεί `onChange` σε κάθε στιγμιότυπο **μετά** το πρώτο. */
function afterFirst(onChange: () => void): () => void {
  let seen = false;
  return () => {
    if (seen) onChange();
    seen = true;
  };
}

/**
 * Ακούει τις δύο πηγές της προβολής. `selfContactId === null` (χώρος χωρίς επαφή) ⇒ μόνο οι ρόλοι (παλιά έγγραφα
 * πριν τη μεταφορά). Επιστρέφει την ΜΙΑ απεγγραφή.
 */
export function subscribeToCompanyBankAccountChanges(selfContactId: string | null, onChange: () => void): Unsubscribe {
  const stopRoles = firestoreQueryService.subscribe(
    'ACCOUNTING_BANK_ACCOUNTS',
    afterFirst(onChange),
    (error) => logger.warn('Invoice-role subscription unavailable', { error: error.message }),
  );
  const stopIdentity = selfContactId === null
    ? () => undefined
    : BankAccountsService.subscribeToAccounts(selfContactId, afterFirst(onChange));
  return () => {
    stopRoles();
    stopIdentity();
  };
}
