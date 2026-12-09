/**
 * @fileoverview Η επαλήθευση τραπεζικού λογαριασμού — ΜΙΑ ρίζα για server και browser (ADR-963 §4.10)
 * @description Ισομορφική (χωρίς `server-only`): τη ρωτούν ο γραφέας επαλήθευσης, οι αναγνώστες (Λογιστικό · Επαφές)
 *   και η οθόνη. Ό,τι **γράφεται** ζει στο έγγραφο ταυτότητας (`contacts/{cid}/bank_accounts/{bacc}.verification`),
 *   μόνο από τον ΕΝΑ γραφέα (πύλη 3.121). Ό,τι **δείχνεται** (η κατάσταση) **παράγεται** εδώ — ποτέ δεν αποθηκεύεται.
 *
 *   Τι κάνουν οι μεγάλοι και γιατί έτσι:
 *   - **Βεβαίωση τράπεζας = τεκμήριο, όχι απόδειξη** (Adyen: εφεδρεία του αυτόματου ελέγχου). Μια πλαστή βεβαίωση
 *     γράφει τον IBAN του απατεώνα ⇒ το «ταιριάζει» της ανάγνωσης **ΠΟΤΕ** δεν κάνει τον λογαριασμό «επιβεβαιωμένο».
 *   - **Επιβεβαιωμένος = τηλεφωνική επιβεβαίωση σε αριθμό που υπήρχε ήδη στο αρχείο** (FBI/IC3 · JPMorgan · Action Fraud),
 *     από **άλλο** πρόσωπο από αυτό που καταχώρισε τον λογαριασμό (NetSuite · D365 · Odoo «Validate bank accounts»).
 *   - Ο IBAN είναι **αμετάβλητος** (`assertIbanUnchanged`): άλλος IBAN = νέος λογαριασμός ⇒ η επαλήθευση δεν
 *     «μεταφέρεται» ποτέ σε άλλο IBAN — δομικά, όχι με κανόνα.
 *
 * @module config/banking/bank-account-verification
 * @see ADR-963 §4.10
 */

/** Το αποτέλεσμα σύγκρισης ενός στοιχείου που **διαβάστηκε** από τη βεβαίωση με ό,τι είναι καταχωρισμένο. */
export const ATTESTATION_READINGS = ['match', 'mismatch', 'unreadable'] as const;
export type AttestationReading = (typeof ATTESTATION_READINGS)[number];

/** Η βεβαίωση τράπεζας που ισχύει τώρα (οι παλαιότερες μένουν αρχειοθετημένες στο `files`). */
export interface BankAccountAttestation {
  /** Η εγγραφή στο `files` (`entityType: 'bank_account'`, `purpose: 'bank-attestation'`). */
  readonly fileId: string;
  /** Αποτύπωμα SHA-256 των bytes — απόδειξη ότι το αρχείο δεν άλλαξε από το ανέβασμα. */
  readonly sha256: string;
  /** Η ημερομηνία έκδοσης από την τράπεζα (`YYYY-MM-DD`), όπως τη δήλωσε ο άνθρωπος. */
  readonly issuedOn: string;
  readonly uploadedAt: string;
  readonly uploadedBy: string;
  readonly ibanReading: AttestationReading;
  readonly holderReading: AttestationReading;
}

/**
 * Ποιος ενέκρινε: `four-eyes` = άλλο πρόσωπο από αυτό που καταχώρισε τον λογαριασμό · `sole-administrator` = ο χώρος
 * έχει **έναν** διαχειριστή, άρα δεύτερο πρόσωπο δεν υπάρχει — επιτρέπεται, με πρόσφατη σύνδεση, και **λέγεται**.
 */
export const CONFIRMATION_APPROVAL_MODES = ['four-eyes', 'sole-administrator'] as const;
export type ConfirmationApprovalMode = (typeof CONFIRMATION_APPROVAL_MODES)[number];

/** Η τηλεφωνική επιβεβαίωση (callback) — ο αριθμός **μόνο** μασκαρισμένος, ποτέ ολόκληρος. */
export interface BankAccountConfirmation {
  readonly method: 'phone';
  /** Ο αριθμός επιλέχθηκε από όσους **ήδη** είχε η επαφή — ποτέ ελεύθερο πεδίο. */
  readonly phoneSource: 'on-file';
  /** Από το `maskPhone` (`lib/contact/channel-phone`) — ο πλήρης αριθμός δεν αποθηκεύεται. */
  readonly contactedNumberMasked: string;
  /** Με ποιον μίλησε ο άνθρωπος (όνομα / ρόλος στην τράπεζα ή στον δικαιούχο). */
  readonly contactedPerson: string;
  readonly confirmedAt: string;
  readonly confirmedBy: string;
  readonly approvalMode: ConfirmationApprovalMode;
}

/** Το πεδίο `verification` του εγγράφου ταυτότητας. */
export interface BankAccountVerification {
  readonly attestation?: BankAccountAttestation;
  readonly confirmation?: BankAccountConfirmation;
}

/** Το όνομα του πεδίου στο έγγραφο ταυτότητας — ΕΝΑ σημείο. */
export const BANK_ACCOUNT_VERIFICATION_FIELD = 'verification';

/** Ο σκοπός (`FileRecord.purpose`) της βεβαίωσης τράπεζας. */
export const BANK_ATTESTATION_PURPOSE = 'bank-attestation';

/** Μετά από πόσους μήνες η βεβαίωση θεωρείται παλιά (Adyen · Stripe: έγγραφο τράπεζας ≤ 12 μηνών). */
export const ATTESTATION_MAX_AGE_MONTHS = 12;

/** Τα πεδία του multipart ανεβάσματος — ΕΝΑ σημείο για browser και server. */
export const BANK_ATTESTATION_FORM_FIELDS = { file: 'file', issuedOn: 'issuedOn' } as const;

/**
 * Οι οικογένειες bytes που γίνονται δεκτές (`lib/files/content-signature`) — κρίνονται στα **bytes**, ποτέ στη δήλωση
 * του browser. Το όριο μεγέθους ζει στο `FILE_TYPE_CONFIG['bank-attestation']`.
 */
export const BANK_ATTESTATION_SIGNATURES = ['pdf', 'png', 'jpeg'] as const;

/**
 * Η απόδειξη διατήρησης (`FileRecord.preservedFor`) που κρατά **κάθε** βεβαίωση ενός λογαριασμού όσο ζει ο λογαριασμός:
 * καμία πόρτα οριστικής διαγραφής αρχείου δεν τη σβήνει (`isFileHeld`). Αίρεται **μόνο** στην οριστική διαγραφή του
 * λογαριασμού (`bank-account-removal.server`).
 *
 * 🔑 Είναι το **ίδιο** το id του λογαριασμού (`bacc_…`), όπως το `ownv_…` της επαλήθευσης ιδιοκτησίας: ο κριτής κάδου
 *    αναγνωρίζει το είδος απόδειξης **από το πρόθεμα** (`VISIBLE_PROOF_KINDS` στο `lib/files/file-hold.ts`) — ο κάδος
 *    αρνείται με λόγο, η γραμμή του φακέλου δείχνει σήμα. Ένα σύνθετο `bank-account:bacc_…` θα έμενε σιωπηλό.
 */
export function bankAttestationProofId(accountId: string): string {
  return accountId;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Έγκυρη ημερομηνία έκδοσης: `YYYY-MM-DD`, πραγματική ημέρα, **όχι** στο μέλλον. */
export function isValidIssuedOn(issuedOn: string, now: Date): boolean {
  if (!ISO_DATE.test(issuedOn)) return false;
  const issued = new Date(`${issuedOn}T00:00:00Z`);
  if (Number.isNaN(issued.getTime()) || issued.toISOString().slice(0, 10) !== issuedOn) return false;
  return issued.getTime() <= now.getTime();
}

const isReading = (value: unknown): value is AttestationReading =>
  typeof value === 'string' && (ATTESTATION_READINGS as readonly string[]).includes(value);

const isText = (value: unknown): value is string => typeof value === 'string' && value !== '';

function attestationOf(value: unknown): BankAccountAttestation | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const v = value as Record<string, unknown>;
  if (!isText(v.fileId) || !isText(v.sha256) || !isText(v.issuedOn) || !isText(v.uploadedAt) || !isText(v.uploadedBy)) {
    return undefined;
  }
  return {
    fileId: v.fileId, sha256: v.sha256, issuedOn: v.issuedOn, uploadedAt: v.uploadedAt, uploadedBy: v.uploadedBy,
    ibanReading: isReading(v.ibanReading) ? v.ibanReading : 'unreadable',
    holderReading: isReading(v.holderReading) ? v.holderReading : 'unreadable',
  };
}

function confirmationOf(value: unknown): BankAccountConfirmation | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const v = value as Record<string, unknown>;
  const mode = (CONFIRMATION_APPROVAL_MODES as readonly unknown[]).includes(v.approvalMode)
    ? (v.approvalMode as ConfirmationApprovalMode) : null;
  if (v.method !== 'phone' || v.phoneSource !== 'on-file' || mode === null) return undefined;
  if (!isText(v.contactedNumberMasked) || !isText(v.contactedPerson) || !isText(v.confirmedAt) || !isText(v.confirmedBy)) {
    return undefined;
  }
  return {
    method: 'phone', phoneSource: 'on-file', contactedNumberMasked: v.contactedNumberMasked,
    contactedPerson: v.contactedPerson, confirmedAt: v.confirmedAt, confirmedBy: v.confirmedBy, approvalMode: mode,
  };
}

/**
 * Το `verification` ενός αποθηκευμένου εγγράφου ταυτότητας — ο ΕΝΑΣ αναγνώστης. Αλλοιωμένο σκέλος ⇒ **απόν**: ποτέ δεν
 * δείχνεται «επιβεβαιωμένος» λογαριασμός από μισό ή λάθος γραμμένο στοιχείο.
 */
export function verificationOf(document: Readonly<Record<string, unknown>> | undefined): BankAccountVerification | undefined {
  const raw = document?.[BANK_ACCOUNT_VERIFICATION_FIELD];
  if (typeof raw !== 'object' || raw === null) return undefined;
  const value = raw as Record<string, unknown>;
  const attestation = attestationOf(value.attestation);
  const confirmation = confirmationOf(value.confirmation);
  if (attestation === undefined && confirmation === undefined) return undefined;
  return { ...(attestation !== undefined && { attestation }), ...(confirmation !== undefined && { confirmation }) };
}

/**
 * Η κατάσταση που βλέπει ο άνθρωπος — η ΜΙΑ ιεραρχία:
 * `confirmed` (τηλεφωνική επιβεβαίωση) > `attested` (μόνο βεβαίωση) > `unverified`.
 * Τα **σήματα προσοχής** (`attention`) δεν είναι κατάσταση· συνυπάρχουν με κάθε κατάσταση και δείχνονται χωριστά.
 */
export const BANK_ACCOUNT_VERIFICATION_STATES = ['unverified', 'attested', 'confirmed'] as const;
export type BankAccountVerificationState = (typeof BANK_ACCOUNT_VERIFICATION_STATES)[number];

/** Τι χρειάζεται προσοχή — κάθε σήμα έχει δικό του κείμενο στην οθόνη. */
export const BANK_ACCOUNT_ATTENTION_SIGNALS = [
  'iban-mismatch', 'holder-mismatch', 'attestation-stale', 'iban-shared-with-other-contact',
] as const;
export type BankAccountAttentionSignal = (typeof BANK_ACCOUNT_ATTENTION_SIGNALS)[number];

export interface BankAccountVerificationView {
  readonly state: BankAccountVerificationState;
  readonly attention: readonly BankAccountAttentionSignal[];
}

/** Η κατάσταση — `confirmed` μόνο με τηλεφωνική επιβεβαίωση· η βεβαίωση μόνη της δίνει το πολύ `attested`. */
export function verificationStateOf(verification: BankAccountVerification | undefined): BankAccountVerificationState {
  if (verification?.confirmation !== undefined) return 'confirmed';
  if (verification?.attestation !== undefined) return 'attested';
  return 'unverified';
}

/**
 * Είναι η βεβαίωση παλαιότερη από το όριο; Σύγκριση **ημερομηνιών**, όχι στιγμών: το `issuedOn` είναι ημερολογιακή
 * μέρα, άρα ισχύει **ολόκληρη** την τελευταία μέρα του 12μήνου (έκδοση 2025-12-09 ⇒ καλή όλη τη 2026-12-09, παλιά από
 * τη 2026-12-10). `issuedOn` άκυρο ⇒ θεωρείται παλιά — ποτέ σιωπηλά «καλή».
 */
export function isAttestationStale(issuedOn: string, now: Date): boolean {
  if (!ISO_DATE.test(issuedOn)) return true;
  const issued = new Date(`${issuedOn}T00:00:00Z`);
  if (Number.isNaN(issued.getTime()) || issued.toISOString().slice(0, 10) !== issuedOn) return true;
  const limitDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - ATTESTATION_MAX_AGE_MONTHS, now.getUTCDate()));
  return issuedOn < limitDay.toISOString().slice(0, 10);
}

function attestationSignals(attestation: BankAccountAttestation | undefined, now: Date): BankAccountAttentionSignal[] {
  if (attestation === undefined) return [];
  const signals: BankAccountAttentionSignal[] = [];
  if (attestation.ibanReading === 'mismatch') signals.push('iban-mismatch');
  if (attestation.holderReading === 'mismatch') signals.push('holder-mismatch');
  if (isAttestationStale(attestation.issuedOn, now)) signals.push('attestation-stale');
  return signals;
}

/**
 * Η ΜΙΑ προβολή: κατάσταση + σήματα προσοχής. Το `sharedWithOtherContact` το υπολογίζει ο server (διασταύρωση IBAN σε
 * άλλη επαφή του ίδιου χώρου) — η οθόνη δεν το μαντεύει.
 */
export function verificationViewOf(
  verification: BankAccountVerification | undefined,
  context: { readonly now: Date; readonly sharedWithOtherContact: boolean },
): BankAccountVerificationView {
  const attention = attestationSignals(verification?.attestation, context.now);
  if (context.sharedWithOtherContact) attention.push('iban-shared-with-other-contact');
  return { state: verificationStateOf(verification), attention };
}
