/**
 * @fileoverview Η κρίση της διαγραφής τραπεζικού λογαριασμού — καθαρή, χωρίς βάση (ADR-963 §4.5.1)
 * @description Η ΜΙΑ απόφαση «τι θα γίνει;» που ρωτούν η προεπισκόπηση (`GET …/removal`) **και** ο γραφέας μέσα στη
 *   συναλλαγή του (`POST …/removal`) — ποτέ δύο εκδοχές του ίδιου κανόνα. Με αυτή τη σειρά:
 *
 *   1. **Ενεργός** ⇒ άρνηση: πρώτα απενεργοποίηση (που αποσύρει και τον ρόλο τιμολόγησης, §4.2).
 *   2. **Προεπιλογή τιμολογίων** (ή τυπώνεται) ⇒ άρνηση: πρώτα άλλος ως προεπιλογή. Μετά την απενεργοποίηση δεν
 *      συμβαίνει ποτέ — φυλάει παλιά έγγραφα της μετάβασης με ασυνεπείς σημαίες.
 *   3. Έλεγχος χρήσης **απέτυχε** ⇒ άρνηση: «δεν ξέρω» δεν είναι «καμία χρήση».
 *   4. Χρησιμοποιήθηκε ⇒ **αρχειοθέτηση** · αλλιώς ⇒ **οριστική διαγραφή**.
 *
 *   Και η πολιτική της πόρτας: μόνο **διοικητικοί** ρόλοι (ταβάνι `ADMINISTRATIVE_ROLES`, ADR-801 §2.11 — δεν
 *   αγοράζεται από extra claim). Ο λογαριασμός που τυπώνεται στα τιμολόγια είναι στόχος απάτης (BEC).
 *
 * @module server/banking/bank-account-removal-policy
 * @see ADR-963 §4.5.1 · §4.6
 */

import type {
  BankAccountRemovalBlock, BankAccountRemovalOutcome, BankAccountUsage,
} from '@/config/banking/bank-account-removal';
import { ADMINISTRATIVE_ROLES } from '@/lib/auth/roles';
import type { RoutePolicy } from '@/lib/auth/route-policy-ceiling';

/** Η πόρτα των `GET`/`POST …/removal` — η ΙΔΙΑ δήλωση για προεπισκόπηση και εκτέλεση. */
export const BANK_ACCOUNT_REMOVAL_POLICY: RoutePolicy = { requiredGlobalRoles: ADMINISTRATIVE_ROLES };

/** Ό,τι χρειάζεται η κρίση από τον λογαριασμό (προβολή ή έγγραφο μέσα στη συναλλαγή). */
export interface RemovalSubject {
  readonly isActive: boolean;
  readonly showOnInvoices: boolean;
  readonly isDefaultForInvoices: boolean;
}

export type RemovalDecision =
  | { readonly kind: 'allowed'; readonly outcome: BankAccountRemovalOutcome }
  | { readonly kind: 'blocked'; readonly by: BankAccountRemovalBlock }
  | { readonly kind: 'usage-unknown' };

/** Η ΜΙΑ κρίση (κανόνες 1–4 της κεφαλίδας). */
export function decideBankAccountRemoval(subject: RemovalSubject, usage: readonly BankAccountUsage[]): RemovalDecision {
  if (subject.isActive) return { kind: 'blocked', by: 'active' };
  if (subject.isDefaultForInvoices || subject.showOnInvoices) return { kind: 'blocked', by: 'default' };
  if (usage.some((entry) => entry.count < 0)) return { kind: 'usage-unknown' };
  return { kind: 'allowed', outcome: usage.some((entry) => entry.count > 0) ? 'archived' : 'deleted' };
}
