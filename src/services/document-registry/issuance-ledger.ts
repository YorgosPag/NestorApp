/**
 * @fileoverview ADR-945 Δ1 — **σε ποιο βιβλίο ζει μια ανάθεση έκδοσης**, και άρα σε ποια διεύθυνση.
 * @related issuance-assignments.server.ts (ο γραφέας) · issuance-assignment-audit.server.ts (το ιστορικό) ·
 *   issuance-assignment-schema.ts (`issuanceAssignmentIdOf`)
 * @module services/document-registry/issuance-ledger
 *
 * 🔑 Η απευθείας ανάθεση γραφείου (§27) βρίσκεται από το **αμετάβλητο** seed· κάθε άλλη ταυτότητα (π.χ. προσφορά
 *    αιτήματος) τη φέρνει ο καλών **ρητά** — ποτέ δεύτερος υπολογισμός ταυτότητας στον γραφέα.
 *
 * **Layering**: καθαρό (χωρίς `server-only`) — το εισάγουν γραφέας, ιστορικό και τεστ.
 */

import type { DocumentKind } from '@/config/document-validity/document-validity';
import type { CustodyScope } from '@/lib/workspace/custody-scope';
import { issuanceAssignmentIdOf } from './issuance-assignment-schema';

/** Ο ιδιώτης ως κάτοχος — το προσωπικό σκέλος του {@link CustodyScope}. */
export type PersonalLedgerOwner = Extract<CustodyScope, { readonly userId: string }>;

export type IssuanceLedger =
  | { readonly kind: 'office'; readonly companyId: string }
  /** ADR-945 §7.2 — προσφορά αιτήματος: το id (`bidIdOf`) και ο κύκλος του αιτήματος τα φέρνει ο καλών. */
  | { readonly kind: 'owned'; readonly owner: CustodyScope; readonly assignmentId: string; readonly requestId: string; readonly cycle: number }
  /**
   * ADR-945 §8 Δ4β — η **απευθείας** ανάθεση του ιδιώτη στον δικό του επαγγελματία: χωρίς αίτημα, μία ανά (ακίνητο, είδος),
   * με το **ίδιο** αμετάβλητο seed του §27 πάνω στον κάτοχο `user:<uid>` (κανένα `companyId` δεν αρχίζει έτσι ⇒ καμία σύγκρουση).
   */
  | { readonly kind: 'owned-direct'; readonly owner: PersonalLedgerOwner };

/** Σε ποιο αίτημα ανήκει η ανάθεση — `null` = απευθείας ανάθεση (γραφείου §27 ή ιδιώτη Δ4β). */
export function ledgerRequestOf(ledger: IssuanceLedger): { readonly requestId: string | null; readonly cycle: number | null } {
  return ledger.kind === 'owned' ? { requestId: ledger.requestId, cycle: ledger.cycle } : { requestId: null, cycle: null };
}

/** Η απευθείας ανάθεση ενός γραφείου — ό,τι ίσχυε πάντα. */
export function officeLedger(companyId: string): IssuanceLedger {
  return { kind: 'office', companyId };
}

/** ADR-945 §8 Δ4β — η απευθείας ανάθεση ενός ιδιώτη. */
export function ownedDirectLedger(uid: string): IssuanceLedger {
  return { kind: 'owned-direct', owner: { userId: uid } };
}

/**
 * ADR-945 §8.4 Φ2α — η **απευθείας** ανάθεση ενός κατόχου, όποιος κι αν είναι: γραφείο ⇒ §27· ιδιώτης ⇒ `owned-direct`.
 * Ο ΕΝΑΣ κανόνας για τον σύνδεσμο (`invitationLedgerOf`) και για το αποθηκευμένο έγγραφο (`assignmentLedgerOf`).
 */
export function directLedgerOf(owner: CustodyScope): IssuanceLedger {
  return owner.companyId !== undefined ? officeLedger(owner.companyId) : ownedDirectLedger(owner.userId);
}

/**
 * ADR-945 §8.4 Φ2α — **σε ποιο βιβλίο ζει** μια αποθηκευμένη ανάθεση: η αντίστροφη του γραφέα (`storedOf`). Τη χρειάζεται
 * η σάρωση του συστήματος, που δεν έχει καλούντα να της πει το βιβλίο. Αίτημα ⇒ `owned` (το id του είναι το `bidIdOf`,
 * άρα το φέρνει το ίδιο το έγγραφο)· αλλιώς η απευθείας ανάθεση του κατόχου. Αίτημα χωρίς κύκλο (ή το αντίστροφο) ⇒
 * `null`: ποτέ μαντεψιά βιβλίου, γιατί λάθος βιβλίο = λάθος διεύθυνση.
 */
export function assignmentLedgerOf(assignment: {
  readonly id: string;
  readonly owner: CustodyScope;
  readonly requestId: string | null;
  readonly cycle: number | null;
}): IssuanceLedger | null {
  const { owner, requestId, cycle } = assignment;
  if (requestId === null && cycle === null) return directLedgerOf(owner);
  if (requestId === null || cycle === null) return null;
  return { kind: 'owned', owner, assignmentId: assignment.id, requestId, cycle };
}

/** Ο κάτοχος του βιβλίου — εκεί γράφονται η ανάθεση **και** το ιστορικό της. */
export function ledgerOwnerOf(ledger: IssuanceLedger): CustodyScope {
  return ledger.kind === 'office' ? { companyId: ledger.companyId } : ledger.owner;
}

/** Το seed του §27 ανά κάτοχο απευθείας ανάθεσης — ο ΕΝΑΣ τόπος του προθέματος `user:`. */
function directSeedOwnerOf(ledger: Exclude<IssuanceLedger, { kind: 'owned' }>): string {
  return ledger.kind === 'office' ? ledger.companyId : `user:${ledger.owner.userId}`;
}

/** Η διεύθυνση της ανάθεσης στο βιβλίο. */
export function ledgerAssignmentIdOf(ledger: IssuanceLedger, propertyId: string, kind: DocumentKind): string {
  return ledger.kind === 'owned' ? ledger.assignmentId : issuanceAssignmentIdOf(directSeedOwnerOf(ledger), propertyId, kind);
}
