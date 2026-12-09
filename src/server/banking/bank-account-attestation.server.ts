import 'server-only';

/**
 * @fileoverview Η βεβαίωση τράπεζας ενός λογαριασμού — ανέβασμα · απόσυρση · άνοιγμα (ADR-963 §4.10)
 * @description Ο ΕΝΑΣ πυρήνας που καλούν **και** οι διαδρομές του Λογιστικού (λογαριασμοί του χώρου, κάτοχος = η επαφή
 *   του χώρου) **και** των Επαφών (κάτοχος = η επαφή της διαδρομής). Το `verification.attestation` γράφεται **μόνο** μέσα
 *   από το στάδιο του γραφέα ταυτότητας (`stageVerificationWrite`, πύλη 3.121)· τα bytes τα χειρίζεται το
 *   `bank-account-attestation-file.server`.
 *
 *   - **Ανέβασμα**: έλεγχος ύπαρξης (πριν κοστίσουν bytes) → bytes αποθηκευμένα + κλειδωμένα → **τοπική ανάγνωση** IBAN +
 *     δικαιούχου (`bank-account-attestation-reading.server`, ποτέ σήμα εμπιστοσύνης) → **μία** συναλλαγή: η
 *     εγγραφή αρχείου γεννιέται `ready` σε διατήρηση, η προηγούμενη βεβαίωση **αρχειοθετείται** (ποτέ διαγραφή), το
 *     `verification.attestation` δείχνει τη νέα. Άρνηση ⇒ τα bytes φεύγουν.
 *   - **Απόσυρση**: το `verification.attestation` αφαιρείται, το αρχείο αρχειοθετείται (μένει τεκμήριο). Ιδεμπότητη.
 *   - **Άνοιγμα**: βραχύβιος υπογεγραμμένος σύνδεσμος (15′, ουδέτερο όνομα λήψης) — **μόνο** αφού γραφτεί ίχνος
 *     `document_accessed` στην επαφή-κάτοχο. Ποτέ `getDownloadURL` / `downloadUrl`.
 *
 *   Η βεβαίωση είναι **τεκμήριο, όχι απόδειξη**: δεν κάνει ποτέ τον λογαριασμό «επιβεβαιωμένο» (`verificationStateOf`).
 *   Κανένα IBAN σε log, σε διαδρομή αποθήκευσης ή σε όνομα αρχείου.
 *
 * @module server/banking/bank-account-attestation
 * @see ADR-963 §4.10 · §4.6 (ΕΝΑΣ γραφέας) · §4.7 (Ιστορικό)
 */

import type { DocumentSnapshot, Firestore, Transaction } from 'firebase-admin/firestore';

import { isValidIssuedOn, type BankAccountAttestation } from '@/config/banking/bank-account-verification';
import { ENTITY_TYPES } from '@/config/domain-constants';
import { COLLECTIONS } from '@/config/firestore-collections';
import { nowISO } from '@/lib/date-local';
import { getAdminFirestore } from '@/lib/firebaseAdmin';
import { createModuleLogger } from '@/lib/telemetry';
import { signedUrlOfFileRecord, type FileRecordSignedUrl } from '@/server/files/file-record-signed-url';
import { extractContactDisplayName } from '@/server/lib/contact-doc-fields';

import {
  archiveAttestationRecord, attestationFileRef, createAttestationRecord, discardAttestationBytes,
  recordAttestationFileAudit, storeAttestationBytes, type StoredAttestationFile,
} from './bank-account-attestation-file.server';
import { readBankAttestation, type AttestationExpectation, type AttestationReading } from './bank-account-attestation-reading.server';
import { InvalidBankAccountInputError } from './bank-account-errors';
import {
  attestationChanges, recordBankAccountAttestationAccess, recordBankAccountHistory,
  type BankAccountHistoryActor, type BankAccountHistorySubject,
} from './bank-account-history.server';
import { stageVerificationWrite, type BankAccountOwnerScope, type StagedVerificationWrite } from './bank-account-identity-tx.server';
import { readSelfContactIdInTx } from './bank-account-invoice-role.server';

const logger = createModuleLogger('BankAccountAttestation');

/** Ποιανού είναι ο λογαριασμός: του χώρου (Λογιστικό) ή μιας επαφής (Επαφές). */
export type BankAccountOwnerLocator =
  | { readonly kind: 'company' }
  | { readonly kind: 'contact'; readonly contactId: string };

/** Το ανέβασμα όπως το παρέδωσε η διαδρομή — bytes + η δηλωμένη ημερομηνία έκδοσης. */
export interface AttestationUpload {
  readonly bytes: Uint8Array;
  readonly issuedOn: string;
}

export interface BankAccountAttestationResult {
  readonly accountId: string;
  readonly attestation: BankAccountAttestation;
}

export interface BankAccountAttestationWithdrawal {
  readonly accountId: string;
  /** `false` ⇒ δεν υπήρχε βεβαίωση (ιδεμπότητη απόσυρση). */
  readonly withdrawn: boolean;
}

/** Ό,τι έμαθε η συναλλαγή — για το Ιστορικό και τα ίχνη αρχείου, που γράφονται μετά. */
interface AttestationOutcome {
  readonly contactId: string;
  readonly subject: BankAccountHistorySubject;
  readonly before: BankAccountAttestation | undefined;
  readonly archivedFileId: string | null;
}

// ============================================================================
// ΚΑΤΟΧΟΣ + ΛΟΓΑΡΙΑΣΜΟΣ (μέσα σε συναλλαγή)
// ============================================================================

async function ownerScopeInTx(
  db: Firestore, tx: Transaction, companyId: string, locator: BankAccountOwnerLocator,
): Promise<BankAccountOwnerScope> {
  const contactId = locator.kind === 'company' ? await readSelfContactIdInTx(db, tx, companyId) : locator.contactId;
  return { contactId, companyId };
}

async function stageForOwner(
  db: Firestore, tx: Transaction, companyId: string, locator: BankAccountOwnerLocator, accountId: string,
): Promise<{ readonly scope: BankAccountOwnerScope; readonly stage: StagedVerificationWrite }> {
  const scope = await ownerScopeInTx(db, tx, companyId, locator);
  return { scope, stage: await stageVerificationWrite(db, tx, scope, accountId) };
}

const subjectOf = (stage: StagedVerificationWrite): BankAccountHistorySubject =>
  ({ bankName: stage.account.record.bankName, iban: stage.account.iban });

/** Η τρέχουσα βεβαίωση ως εγγραφή αρχείου — ανάγνωση πριν από κάθε γραφή της συναλλαγής. */
async function readAttestationFile(
  db: Firestore, tx: Transaction, attestation: BankAccountAttestation | undefined,
): Promise<DocumentSnapshot | null> {
  return attestation === undefined ? null : tx.get(attestationFileRef(db, attestation.fileId));
}

function archivePrevious(tx: Transaction, previous: DocumentSnapshot | null, uid: string): string | null {
  if (previous === null) return null;
  return archiveAttestationRecord(tx, previous.ref, previous.data(), uid) ? previous.id : null;
}

// ============================================================================
// ΑΝΕΒΑΣΜΑ
// ============================================================================

function attestationOf(
  stored: StoredAttestationFile, issuedOn: string, uploadedBy: string, reading: AttestationReading,
): BankAccountAttestation {
  return {
    fileId: stored.fileId, sha256: stored.sha256, issuedOn, uploadedAt: nowISO(), uploadedBy,
    ibanReading: reading.ibanReading, holderReading: reading.holderReading,
  };
}

/**
 * Τι πρέπει να γράφει το χαρτί (ADR-963 §4.10 Βήμα 3): ο IBAN του λογαριασμού και ως δικαιούχος **είτε** το `holderName`
 * του λογαριασμού (κοινός/άλλος δικαιούχος) **είτε** το όνομα της επαφής-κατόχου.
 */
async function expectationOf(db: Firestore, contactId: string, stage: StagedVerificationWrite): Promise<AttestationExpectation> {
  const contact = await db.collection(COLLECTIONS.CONTACTS).doc(contactId).get();
  const contactName = contact.exists ? extractContactDisplayName(contact.data() ?? {}) : '';
  return { iban: stage.account.iban, holderNames: [stage.account.record.holderName ?? '', contactName] };
}

async function bindAttestation(
  db: Firestore, actor: BankAccountHistoryActor, locator: BankAccountOwnerLocator, accountId: string,
  attestation: BankAccountAttestation, stored: StoredAttestationFile,
): Promise<AttestationOutcome> {
  return db.runTransaction(async (tx) => {
    const { scope, stage } = await stageForOwner(db, tx, actor.companyId, locator, accountId);
    const previous = await readAttestationFile(db, tx, stage.before?.attestation);
    createAttestationRecord(db, tx, stored, accountId);
    const archivedFileId = archivePrevious(tx, previous, actor.performedBy);
    stage.commit({ attestation });
    return { contactId: scope.contactId, subject: subjectOf(stage), before: stage.before?.attestation, archivedFileId };
  });
}

async function recordAttestationTrail(
  actor: BankAccountHistoryActor, accountId: string, outcome: AttestationOutcome, after: BankAccountAttestation | null,
): Promise<void> {
  const owner = { companyId: actor.companyId, accountId, uploadedBy: actor.performedBy };
  if (after !== null) await recordAttestationFileAudit(after.fileId, 'upload', owner);
  if (outcome.archivedFileId !== null) await recordAttestationFileAudit(outcome.archivedFileId, 'archive', owner);
  await recordBankAccountHistory(outcome.contactId, actor, attestationChanges(outcome.subject, outcome.before ?? null, after));
}

/**
 * Νέα (ή αντικατάσταση) βεβαίωση τράπεζας. Ξένος · αρχειοθετημένος · ανύπαρκτος λογαριασμός ⇒ 404 **πριν** γραφτούν
 * bytes. Η ημερομηνία έκδοσης: `YYYY-MM-DD`, όχι στο μέλλον (παλαιότερη των 12 μηνών γίνεται δεκτή — δείχνεται «παλιά»).
 */
export async function attachBankAccountAttestation(
  actor: BankAccountHistoryActor, locator: BankAccountOwnerLocator, accountId: string, upload: AttestationUpload,
): Promise<BankAccountAttestationResult> {
  if (!isValidIssuedOn(upload.issuedOn, new Date())) {
    throw new InvalidBankAccountInputError('issuedOn must be a past or present date (YYYY-MM-DD)');
  }
  const db = getAdminFirestore();
  const { scope, stage } = await db.runTransaction((tx) => stageForOwner(db, tx, actor.companyId, locator, accountId));

  const stored = await storeAttestationBytes({ companyId: actor.companyId, accountId, uploadedBy: actor.performedBy }, upload.bytes);
  let attestation: BankAccountAttestation;
  let outcome: AttestationOutcome;
  try {
    // Η ανάγνωση δεν πετά ποτέ (αποτυχία ⇒ `unreadable`)· ο IBAN δεν αλλάζει ποτέ, άρα η κρίση ισχύει και στη συναλλαγή.
    const reading = await readBankAttestation(upload.bytes, stored.signature, await expectationOf(db, scope.contactId, stage));
    attestation = attestationOf(stored, upload.issuedOn, actor.performedBy, reading);
    outcome = await bindAttestation(db, actor, locator, accountId, attestation, stored);
  } catch (error) {
    await discardAttestationBytes(stored);
    throw error;
  }
  await recordAttestationTrail(actor, accountId, outcome, attestation);
  logger.info('Bank account attestation attached', { accountId, fileId: stored.fileId, replaced: outcome.archivedFileId !== null });
  return { accountId, attestation };
}

// ============================================================================
// ΑΠΟΣΥΡΣΗ
// ============================================================================

/** Αφαιρεί τη βεβαίωση από τον λογαριασμό· το αρχείο αρχειοθετείται (τεκμήριο ιστορικού). Χωρίς βεβαίωση ⇒ τίποτα. */
export async function withdrawBankAccountAttestation(
  actor: BankAccountHistoryActor, locator: BankAccountOwnerLocator, accountId: string,
): Promise<BankAccountAttestationWithdrawal> {
  const db = getAdminFirestore();
  const outcome = await db.runTransaction(async (tx): Promise<AttestationOutcome | null> => {
    const { scope, stage } = await stageForOwner(db, tx, actor.companyId, locator, accountId);
    const current = stage.before?.attestation;
    if (current === undefined) return null;
    const file = await readAttestationFile(db, tx, current);
    const archivedFileId = archivePrevious(tx, file, actor.performedBy);
    stage.commit({ attestation: null });
    return { contactId: scope.contactId, subject: subjectOf(stage), before: current, archivedFileId };
  });
  if (outcome === null) return { accountId, withdrawn: false };
  await recordAttestationTrail(actor, accountId, outcome, null);
  logger.info('Bank account attestation withdrawn', { accountId, fileId: outcome.before?.fileId ?? null });
  return { accountId, withdrawn: true };
}

// ============================================================================
// ΑΝΟΙΓΜΑ
// ============================================================================

/** Η εγγραφή αρχείου ανήκει **πράγματι** σε αυτόν τον χώρο και αυτόν τον λογαριασμό; (ποτέ εμπιστοσύνη στον δείκτη) */
function belongsTo(fileSnap: DocumentSnapshot, companyId: string, accountId: string): boolean {
  return fileSnap.exists && fileSnap.get('companyId') === companyId
    && fileSnap.get('entityType') === ENTITY_TYPES.BANK_ACCOUNT && fileSnap.get('entityId') === accountId;
}

/** Ουδέτερο όνομα λήψης — ποτέ το όνομα του ανθρώπου (μπορεί να κρατά IBAN). */
const downloadNameOf = (attestation: BankAccountAttestation, fileSnap: DocumentSnapshot): string => {
  const ext = fileSnap.get('ext');
  return `bank-attestation-${attestation.issuedOn}${typeof ext === 'string' && ext !== '' ? `.${ext}` : ''}`;
};

/**
 * Βραχύβιος υπογεγραμμένος σύνδεσμος της τρέχουσας βεβαίωσης. Χωρίς βεβαίωση · ξένη εγγραφή ⇒ `NOT_FOUND`. Το ίχνος
 * ανοίγματος γράφεται **πριν υπογραφεί** ο σύνδεσμος (Google Cloud Data Access logs: καταγράφεται το αίτημα, όχι μόνο
 * η επιτυχία) — αποτυχία ίχνους ⇒ ο σύνδεσμος **δεν υπογράφεται ποτέ**, άρα δεν υπάρχει ούτε στιγμιαία χωρίς ίχνος.
 */
export async function bankAccountAttestationUrl(
  actor: BankAccountHistoryActor, locator: BankAccountOwnerLocator, accountId: string,
): Promise<FileRecordSignedUrl> {
  const db = getAdminFirestore();
  const { scope, stage } = await db.runTransaction((tx) => stageForOwner(db, tx, actor.companyId, locator, accountId));
  const attestation = stage.before?.attestation;
  if (attestation === undefined) return { error: 'NOT_FOUND' };
  const fileSnap = await attestationFileRef(db, attestation.fileId).get();
  if (!belongsTo(fileSnap, actor.companyId, accountId)) return { error: 'NOT_FOUND' };
  await recordBankAccountAttestationAccess(scope.contactId, actor, subjectOf(stage), attestation.fileId);
  return signedUrlOfFileRecord(fileSnap, { downloadFileName: downloadNameOf(attestation, fileSnap) });
}
