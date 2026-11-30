/**
 * @fileoverview Κλειδιά i18n της επαλήθευσης κατοχής (ADR-900 §3.8) — **ένα** σημείο, εξαντλητικοί πίνακες.
 *
 * `Record<…>` πάνω στα κλειστά λεξιλόγια ⇒ νέος λόγος/κατάσταση/άρνηση **δεν μεταγλωττίζεται** χωρίς κείμενο.
 * Data file — no logic.
 */

import type { AuthorityService } from '@/config/document-validity/document-issuers';
import type { SubmitRefusal } from '@/services/ownership/ownership-verification.service';
import type { RevokeOutcome, WithdrawOutcome } from '@/services/ownership/ownership-verification-revoke.service';
import type {
  OwnershipReviewReason,
  OwnershipRevocationReason,
  OwnershipVerificationStatus,
} from '@/types/ownership-verification';

export const OWNERSHIP_NS = 'property-market';

const P = 'property-market:ownershipVerification';

export const OWNERSHIP_KEYS = {
  heading: `${P}.heading`,
  intro: `${P}.intro`,
  optional: `${P}.optional`,
  upload: `${P}.upload`,
  uploadAgain: `${P}.uploadAgain`,
  submitting: `${P}.submitting`,
  loading: `${P}.loading`,
  unavailable: `${P}.unavailable`,
  noDossier: `${P}.noDossier`,
  privacy: `${P}.privacy`,
  reasonsHeading: `${P}.reasonsHeading`,
  remedyProfile: `${P}.remedyProfile`,
  // ADR-900 §8 #2 Β3 — αποδέσμευση από τον ίδιο (σχήμα Zillow «unclaim»).
  release: `${P}.release`,
  releasing: `${P}.releasing`,
  releaseConfirmTitle: `${P}.releaseConfirmTitle`,
  releaseConfirmBody: `${P}.releaseConfirmBody`,
  revocationReasonLabel: `${P}.revocation.reasonLabel`,
  // ADR-900 §3.8.2 — ποιο ΠΚΑ ελέγχεται · προβολή · απόσυρση (σχήμα Google Business Profile «ακύρωση υποβολής»).
  submittedCertificate: `${P}.evidence.submitted`,
  submittedCertificateUnnamed: `${P}.evidence.submittedUnnamed`,
  viewCertificate: `${P}.evidence.view`,
  viewFailed: `${P}.evidence.viewFailed`,
  withdraw: `${P}.withdraw.action`,
  withdrawing: `${P}.withdraw.pending`,
  withdrawConfirmTitle: `${P}.withdraw.confirmTitle`,
  withdrawConfirmBody: `${P}.withdraw.confirmBody`,
} as const;

/**
 * ADR-900 §3.8.1 — **πού** εκδίδεται το ΠΚΑ: η υπηρεσία του μητρώου επίσημων εισόδων (`AUTHORITY_SERVICE_SPECS`), ποτέ
 * URL εδώ. Ο **ένας** καταναλωτής που δηλώνει τη χρήση της (άγκυρα «κάθε υπηρεσία χρησιμοποιείται», ADR-915 §23).
 */
export const PKA_ISSUANCE_SERVICE = 'ktimatologio-pka' as const satisfies AuthorityService;

/** ADR-900 §3.8.1 — ο οδηγός «τι είναι · πώς το παίρνω»: βήματα με τη σειρά του πολίτη (σχήμα Google Business Profile). */
export const PKA_GUIDE_KEYS = {
  heading: `${P}.guide.heading`,
  whatIs: `${P}.guide.whatIs`,
  stepsHeading: `${P}.guide.stepsHeading`,
} as const;

export const PKA_GUIDE_STEP_KEYS = [
  `${P}.guide.steps.signIn`,
  `${P}.guide.steps.choose`,
  `${P}.guide.steps.pay`,
  `${P}.guide.steps.upload`,
] as const;

/**
 * Τίτλος + λεπτομέρεια ανά κατάσταση. `superseded` = «άλλος επαλήθευσε τον ΚΑΕΚ»· `revoked` λέγεται **με τον λόγο
 * του** ({@link REVOCATION_REASON_KEYS}) — σχήμα Google Business Profile: κάθε απόφαση με λόγο.
 */
export const STATUS_KEYS: Readonly<Record<OwnershipVerificationStatus, { readonly title: string; readonly detail: string }>> = {
  verified: { title: `${P}.status.verified`, detail: `${P}.status.verifiedDetail` },
  'pending-review': { title: `${P}.status.pendingReview`, detail: `${P}.status.pendingReviewDetail` },
  rejected: { title: `${P}.status.rejected`, detail: `${P}.status.rejectedDetail` },
  superseded: { title: `${P}.status.inactive`, detail: `${P}.status.inactiveDetail` },
  revoked: { title: `${P}.status.revoked`, detail: `${P}.status.revokedDetail` },
  withdrawn: { title: `${P}.status.withdrawn`, detail: `${P}.status.withdrawnDetail` },
};

/** Κωδικός από το σύρμα → κλειστό σύνολο `keys`· ό,τι άγνωστο είναι βλάβη (`UNAVAILABLE`), ποτέ άρνηση. */
function closedCodeOf<K extends string>(keys: Readonly<Record<K | 'UNAVAILABLE', string>>, code: unknown): K | 'UNAVAILABLE' {
  return typeof code === 'string' && Object.prototype.hasOwnProperty.call(keys, code) ? (code as K) : 'UNAVAILABLE';
}

/** Ο λόγος ανάκλησης — **ένα** κείμενο για τον διαχειριστή (επιλογή) **και** τον κάτοχο (εξήγηση). */
export const REVOCATION_REASON_KEYS: Readonly<Record<OwnershipRevocationReason, string>> = {
  'evidence-invalid': `${P}.revocation.reasons.evidenceInvalid`,
  'claimed-in-error': `${P}.revocation.reasons.claimedInError`,
  'ownership-ended': `${P}.revocation.reasons.ownershipEnded`,
  'owner-request': `${P}.revocation.reasons.ownerRequest`,
};

/** Οι αρνήσεις της ανάκλησης (και των δύο πορτών) + η βλάβη. */
export const REVOKE_ERROR_KEYS: Readonly<Record<Extract<RevokeOutcome, { kind: 'refused' }>['reason'] | 'UNAVAILABLE', string>> = {
  'not-found': `${P}.revocation.errors.notFound`,
  'not-revocable': `${P}.revocation.errors.notRevocable`,
  'reason-not-allowed': `${P}.revocation.errors.reasonNotAllowed`,
  UNAVAILABLE: `${P}.errors.unavailable`,
};

export type RevokeErrorCode = keyof typeof REVOKE_ERROR_KEYS;

/** Κωδικός από το σύρμα → κλειστό σύνολο· ό,τι άγνωστο είναι βλάβη. */
export function revokeErrorCodeOf(code: unknown): RevokeErrorCode {
  return closedCodeOf(REVOKE_ERROR_KEYS, code);
}

/** ADR-900 §3.8.2 — οι αρνήσεις της απόσυρσης + η βλάβη. `not-withdrawable` = κρίθηκε ήδη (ο διαχειριστής πρόλαβε). */
export const WITHDRAW_ERROR_KEYS: Readonly<Record<Extract<WithdrawOutcome, { kind: 'refused' }>['reason'] | 'UNAVAILABLE', string>> = {
  'not-found': `${P}.withdraw.errors.notFound`,
  'not-withdrawable': `${P}.withdraw.errors.notWithdrawable`,
  UNAVAILABLE: `${P}.errors.unavailable`,
};

export type WithdrawErrorCode = keyof typeof WITHDRAW_ERROR_KEYS;

export function withdrawErrorCodeOf(code: unknown): WithdrawErrorCode {
  return closedCodeOf(WITHDRAW_ERROR_KEYS, code);
}

/** Η ουρά διαχειριστή — κείμενα στο `property-market` (κοπή ανά κλειδί), **όχι** στο `admin` (ολόκληρο στο κέλυφος). */
const R = `${P}.revocation`;

export const REVOCATION_ADMIN_KEYS = {
  tabPending: `${R}.tabPending`,
  tabVerified: `${R}.tabVerified`,
  searchLabel: `${R}.searchLabel`,
  searchHint: `${R}.searchHint`,
  search: `${R}.search`,
  searchMalformed: `${R}.searchMalformed`,
  noResults: `${R}.noResults`,
  statusVerified: `${R}.statusVerified`,
  statusSuperseded: `${R}.statusSuperseded`,
  revoke: `${R}.revoke`,
  /** Η ετικέτα του επιλογέα λόγου — ΟΧΙ το `revoke`: εκείνο είναι το όνομα της πράξης (κουμπί). */
  reasonFieldLabel: `${R}.reasonFieldLabel`,
  confirmTitle: `${R}.confirmTitle`,
  confirmBody: `${R}.confirmBody`,
  unitWillRetire: `${R}.unitWillRetire`,
  unitStays: `${R}.unitStays`,
} as const;

export const REASON_KEYS: Readonly<Record<OwnershipReviewReason, string>> = {
  'seal-invalid': `${P}.reasons.sealInvalid`,
  'issuer-unconfirmed': `${P}.reasons.issuerUnconfirmed`,
  'stale-certificate': `${P}.reasons.staleCertificate`,
  'issue-date-unreadable': `${P}.reasons.issueDateUnreadable`,
  'certificate-scanned': `${P}.reasons.certificateScanned`,
  'kaek-unreadable': `${P}.reasons.kaekUnreadable`,
  'beneficiaries-unreadable': `${P}.reasons.beneficiariesUnreadable`,
  'tax-id-absent': `${P}.reasons.taxIdAbsent`,
  'tax-id-mismatch': `${P}.reasons.taxIdMismatch`,
  'name-mismatch': `${P}.reasons.nameMismatch`,
  'kaek-claimed-elsewhere': `${P}.reasons.kaekClaimedElsewhere`,
  'tax-id-claimed-elsewhere': `${P}.reasons.taxIdClaimedElsewhere`,
};

/**
 * §3.8.4 — οι λόγοι που **καλύπτει** η σάρωση: συνέπειες του ότι το έγγραφο είναι εικόνα, όχι χωριστά προβλήματα.
 * Ο ιδιοκτήτης βλέπει **ένα** καθαρό μήνυμα με διέξοδο· η ουρά του διαχειριστή βλέπει **όλους** τους λόγους.
 */
const COVERED_BY_SCAN: ReadonlySet<OwnershipReviewReason> = new Set([
  'seal-invalid', 'kaek-unreadable', 'beneficiaries-unreadable', 'tax-id-absent', 'issue-date-unreadable',
]);

/** Οι λόγοι όπως τους διαβάζει ο **ιδιοκτήτης** (ποτέ η ουρά). Καθαρή, διατηρεί τη σειρά. */
export function ownerFacingReasons(reasons: ReadonlyArray<OwnershipReviewReason>): ReadonlyArray<OwnershipReviewReason> {
  if (!reasons.includes('certificate-scanned')) return reasons;
  return reasons.filter((reason) => !COVERED_BY_SCAN.has(reason));
}

/** Οι αρνήσεις της υποβολής + η βλάβη. Το `identity-incomplete` έχει και **διέξοδο** (προφίλ). */
export const SUBMIT_ERROR_KEYS: Readonly<Record<SubmitRefusal | 'UNAVAILABLE', string>> = {
  'not-your-property': `${P}.errors.notYourProperty`,
  'identity-incomplete': `${P}.errors.identityIncomplete`,
  'certificate-too-large': `${P}.errors.certificateTooLarge`,
  'request-pending': `${P}.errors.requestPending`,
  'evidence-mismatch': `${P}.errors.evidenceMismatch`,
  'certificate-missing': `${P}.errors.certificateMissing`,
  'certificate-not-yours': `${P}.errors.certificateMissing`,
  'certificate-not-ready': `${P}.errors.certificateNotReady`,
  'certificate-not-pdf': `${P}.errors.certificateNotPdf`,
  UNAVAILABLE: `${P}.errors.unavailable`,
};

export type SubmitErrorCode = keyof typeof SUBMIT_ERROR_KEYS;

/** Κωδικός από το σύρμα → κλειστό σύνολο· ό,τι άγνωστο είναι βλάβη («ξαναδοκίμασε»), ποτέ άρνηση. */
export function submitErrorCodeOf(code: unknown): SubmitErrorCode {
  return closedCodeOf(SUBMIT_ERROR_KEYS, code);
}
