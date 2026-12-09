/**
 * @fileoverview Οι αναλλοίωτες της ταυτότητας τραπεζικού λογαριασμού — καθαρές, χωρίς βάση
 * @description Ό,τι κρίνει ο γραφέας **μέσα** στη συναλλαγή, πάνω στο σύνολο λογαριασμών του κατόχου που μόλις
 *   διάβασε. Χωριστά από τη συναλλαγή ώστε να ελέγχονται χωρίς emulator (ADR-963 §8 — invariants / tx / adapter).
 *
 *   1. Ένα IBAN εμφανίζεται **μία** φορά ανάμεσα στους λογαριασμούς του κατόχου (Ε4): νέος λογαριασμός συγκρίνεται με
 *      **όλους** τους μη αρχειοθετημένους (ενεργούς **και** ανενεργούς — ανενεργός ⇒ «επανενεργοποίησέ τον»)·
 *      η επανενεργοποίηση συγκρίνεται με τους **ενεργούς** (τα διπλότυπα πριν από τον κανόνα μένουν επανενεργοποιήσιμα, ένα τη φορά).
 *   2. Ο BIC (αν υπάρχει) ανήκει στην τράπεζα του IBAN (`bicAgreementWithIBAN` — άγνωστη τράπεζα ⇒ δεκτό).
 *   3. Το IBAN δεν αλλάζει μετά τη δημιουργία.
 *   4. **Ακριβώς ένας** κύριος όσο υπάρχει ενεργός λογαριασμός· ανενεργός ≠ κύριος.
 *
 * @module server/banking/bank-account-invariants
 * @see ADR-963 §4.2 · ADR-ACC-008 §2
 */

import { bicAgreementWithIBAN } from '@/constants/greek-banks';
import { resolveExclusiveChoice } from '@/lib/selection/resolve-exclusive-choice';
import { cleanIBAN } from '@/types/contacts/banking';

import {
  BicIbanMismatchError, DuplicateBankAccountError, IbanImmutableError, InactiveDuplicateBankAccountError, InactivePrimaryError,
} from './bank-account-errors';

/** Ό,τι χρειάζονται οι αναλλοίωτες από έναν λογαριασμό — κοινό υποσύνολο Επαφών και Λογιστικού. */
export interface IbanHolding {
  readonly id: string;
  readonly iban: string;
  readonly isActive: boolean;
}

/** Ό,τι χρειάζεται ο λύτης του κύριου — με τη σειρά δημιουργίας για ντετερμινισμό. */
export interface PrimaryCandidate {
  readonly id: string;
  readonly isActive: boolean;
  readonly isPrimary: boolean;
  /** ms από epoch· άγνωστο ⇒ 0 (μπαίνει πρώτος, το id σπάει την ισοπαλία). */
  readonly createdAtMs: number;
}

/** (1) Κανένας **άλλος** ενεργός λογαριασμός του κατόχου με το ίδιο κανονικοποιημένο IBAN. */
export function assertUniqueActiveIban(accounts: readonly IbanHolding[], iban: string, selfId: string | null): void {
  const normalized = cleanIBAN(iban);
  if (accounts.some((a) => a.isActive && a.id !== selfId && cleanIBAN(a.iban) === normalized)) {
    throw new DuplicateBankAccountError(normalized);
  }
}

/**
 * (1β) **Νέος** λογαριασμός: κανένας λογαριασμός του κατόχου (μη αρχειοθετημένος — τους αρχειοθετημένους δεν τους
 * φέρνει ο αναγνώστης) με το ίδιο κανονικοποιημένο IBAN. Ενεργός ⇒ `DuplicateBankAccountError`· μόνο ανενεργός ⇒
 * `InactiveDuplicateBankAccountError` με το id του, ώστε η οθόνη να προτείνει επανενεργοποίηση.
 */
export function assertIbanNotHeld(accounts: readonly IbanHolding[], iban: string): void {
  const normalized = cleanIBAN(iban);
  const holders = accounts.filter((a) => cleanIBAN(a.iban) === normalized);
  if (holders.length === 0) return;
  if (holders.some((a) => a.isActive)) throw new DuplicateBankAccountError(normalized);
  throw new InactiveDuplicateBankAccountError(normalized, holders[0].id);
}

/** (2) Ο BIC που γράφεται κρίνεται απέναντι στο IBAN του λογαριασμού. */
export function assertBicAgreesWithIban(iban: string, bic: string | null | undefined): void {
  if (bic === null || bic === undefined || bic.trim() === '') return;
  if (bicAgreementWithIBAN(iban, bic) === 'mismatch') throw new BicIbanMismatchError(cleanIBAN(iban), bic);
}

/** (3) Ίδιο IBAN (μετά την κανονικοποίηση) ⇒ δεκτό ως «καμία αλλαγή»· διαφορετικό ⇒ άρνηση. */
export function assertIbanUnchanged(storedIban: string, requestedIban: string | undefined): void {
  if (requestedIban === undefined) return;
  if (cleanIBAN(requestedIban) !== cleanIBAN(storedIban)) throw new IbanImmutableError();
}

/** (4α) Ρητό αίτημα «κάνε κύριο» σε ανενεργό ⇒ άρνηση (ποτέ σιωπηλή αγνόηση). */
export function assertPrimaryRequestAllowed(isActive: boolean, requestsPrimary: boolean): void {
  if (requestsPrimary && !isActive) throw new InactivePrimaryError();
}

function comparePrimaryCandidates(a: PrimaryCandidate, b: PrimaryCandidate): number {
  const byAge = a.createdAtMs - b.createdAtMs;
  return byAge !== 0 ? byAge : a.id.localeCompare(b.id);
}

/**
 * (4β) Ποιος είναι ο κύριος μετά την αλλαγή — ο ΙΔΙΟΣ λύτης με την προεπιλογή τιμολογίων. Ο ζητούμενος αν είναι
 * ενεργός· αλλιώς ο σημερινός αν μένει ενεργός· αλλιώς ο παλαιότερος ενεργός (προτιμώντας όχι τον `avoidId`).
 */
export function resolvePrimaryAccount(
  accounts: readonly PrimaryCandidate[], requestedId: string | null, avoidId: string | null = null,
): string | null {
  const ordered = [...accounts].sort(comparePrimaryCandidates)
    .map((a) => ({ id: a.id, eligible: a.isActive, chosen: a.isPrimary }));
  return resolveExclusiveChoice(ordered, requestedId, avoidId);
}
