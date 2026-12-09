import 'server-only';

/**
 * @fileoverview Ο ΕΝΑΣ γραφέας διαγραφής τραπεζικού λογαριασμού της εταιρείας (ADR-963 §4.5.1)
 * @description Μία `runTransaction`, με τη σειρά που απαιτεί το Firestore (όλες οι αναγνώσεις πριν από κάθε γραφή):
 *
 *   1. **στόχος**: η ταυτότητα στην επαφή του χώρου (+ ο ρόλος της), ή — πριν τη μεταφορά (ADR-963 §6) — το παλιό
 *      πλήρες έγγραφο του Λογιστικού. Αρχειοθετημένος, ξένος ή ανύπαρκτος ⇒ 404 (ίδια απάντηση).
 *   2. **ψηφία επιβεβαίωσης**: ξαναελέγχονται εδώ — η οθόνη δεν είναι φράχτης.
 *   3. **χρήση**: τα ΙΔΙΑ ερωτήματα με το deletion-guard (`DELETION_REGISTRY['bank-account']` · `dependencyQuery`),
 *      **μέσα** στη συναλλαγή: ένα παραστατικό που παγώνει ταυτόχρονα διαβάζει τον ίδιο λογαριασμό, άρα η μία από
 *      τις δύο συναλλαγές ξανατρέχει — καμία διαγραφή λογαριασμού που μόλις τυπώθηκε.
 *   4. **κρίση**: `decideBankAccountRemoval` (η ΙΔΙΑ με την προεπισκόπηση).
 *   5. **γραφή**: χωρίς αναφορές ⇒ οριστική διαγραφή ταυτότητας **και** ρόλου (ή του παλιού εγγράφου)· με αναφορές ⇒
 *      σφραγίδα `archivedAt`/`archivedBy` στα ίδια έγγραφα και ο ρόλος παύει να τυπώνεται. Τα παγωμένα παραστατικά
 *      κρατούν το δικό τους αντίγραφο (`issuer.bankAccounts`, ADR-963 §4.4) — δεν διαβάζουν τον λογαριασμό.
 *
 *   Η βεβαίωση τράπεζας (ADR-963 §4.10) ακολουθεί τον λογαριασμό: αρχειοθέτηση ⇒ το αρχείο αρχειοθετείται στην ίδια
 *   συναλλαγή· οριστική διαγραφή ⇒ μετά τη συναλλαγή, ιδεμπότητα, απελευθέρωση διατήρησης + εκκαθάριση αρχείων/bytes.
 *
 *   Μετά τη συναλλαγή: γραμμή Ιστορικού στην επαφή του χώρου (IBAN μασκαρισμένο). Κανένα IBAN σε log.
 *
 * @module server/banking/bank-account-removal
 * @see ADR-963 §4.5 · §4.5.1 · §4.7 · ADR-226 (deletion guard)
 */

import type { DocumentReference, Firestore, Transaction } from 'firebase-admin/firestore';

import {
  BANK_ACCOUNT_ARCHIVE_FIELDS, isArchivedBankAccount, matchesConfirmationDigits,
  type BankAccountRemovalPreview, type BankAccountRemovalResult, type BankAccountUsage,
} from '@/config/banking/bank-account-removal';
import { verificationOf } from '@/config/banking/bank-account-verification';
import { COLLECTIONS } from '@/config/firestore-collections';
import { DELETION_REGISTRY } from '@/config/deletion-registry';
import { selfContactOf } from '@/lib/company/self-contact-ref';
import { nowISO } from '@/lib/date-local';
import { getAdminFirestore } from '@/lib/firebaseAdmin';
import { checkDeletionDependencies, dependencyQuery } from '@/lib/firestore/deletion-guard';
import { createModuleLogger } from '@/lib/telemetry';

import { archiveAttestationRecord, attestationFileRef, purgeAccountAttestations } from './bank-account-attestation-file.server';
import {
  ActiveBankAccountRemovalError, BankAccountNotFoundError, DefaultBankAccountRemovalError,
  RemovalConfirmationMismatchError,
} from './bank-account-errors';
import { recordBankAccountHistory, removedAccountChanges, type BankAccountHistoryActor } from './bank-account-history.server';
import { readOwnerAccounts } from './bank-account-identity-tx.server';
import { findInvoiceRole, invoiceRoleRef, readCompanyBankAccounts, readRoleDocumentsInTx } from './bank-account-invoice-role.server';
import { composeBankAccount, isLegacyAccountingDocument, type RoleDocument } from './bank-account-projection';
import { decideBankAccountRemoval, type RemovalDecision, type RemovalSubject } from './bank-account-removal-policy';

const logger = createModuleLogger('BankAccountRemoval');

const USAGE_DEPENDENCIES = DELETION_REGISTRY['bank-account'].dependencies;

/** Ο στόχος όπως διαβάστηκε μέσα στη συναλλαγή — τα έγγραφα που θα γραφτούν + ό,τι χρειάζεται η κρίση. */
interface RemovalTarget extends RemovalSubject {
  readonly accountId: string;
  readonly ownerContactId: string | null;
  readonly bankName: string;
  readonly iban: string;
  /** Η ταυτότητα στην επαφή (`null` ⇒ παλιό έγγραφο του Λογιστικού). */
  readonly identityRef: DocumentReference | null;
  /** Το έγγραφο του `accounting_bank_accounts` με το ίδιο id (ρόλος ή παλιό πλήρες), αν υπάρχει. */
  readonly roleRef: DocumentReference | null;
  /** Η τρέχουσα βεβαίωση τράπεζας (ADR-963 §4.10), αν υπάρχει — αρχειοθετείται μαζί με τον λογαριασμό. */
  readonly attestationFileId: string | null;
}

// ============================================================================
// READ (μέσα στη συναλλαγή)
// ============================================================================

async function readSelfContactIdOrNull(db: Firestore, tx: Transaction, companyId: string): Promise<string | null> {
  const company = await tx.get(db.collection(COLLECTIONS.COMPANIES).doc(companyId));
  return selfContactOf(company.data())?.contactId ?? null;
}

/** Παλιό πλήρες έγγραφο του Λογιστικού που δεν έχει μεταφερθεί ούτε αρχειοθετηθεί. */
function legacyTargetOf(db: Firestore, roles: readonly RoleDocument[], accountId: string): RemovalTarget | null {
  const doc = roles.find((candidate) => candidate.id === accountId);
  if (!doc || !isLegacyAccountingDocument(doc.data) || isArchivedBankAccount(doc.data)) return null;
  if (typeof doc.data.supersededBy === 'string' && doc.data.supersededBy !== '') return null;
  return {
    accountId, ownerContactId: null, bankName: String(doc.data.bankName ?? ''), iban: String(doc.data.iban),
    isActive: doc.data.isActive === true, showOnInvoices: doc.data.showOnInvoices === true,
    isDefaultForInvoices: doc.data.isDefaultForInvoices === true,
    identityRef: null, roleRef: invoiceRoleRef(db, accountId), attestationFileId: null,
  };
}

async function readTargetInTx(db: Firestore, tx: Transaction, companyId: string, accountId: string): Promise<RemovalTarget> {
  const ownerContactId = await readSelfContactIdOrNull(db, tx, companyId);
  const roles = await readRoleDocumentsInTx(db, tx, companyId);
  if (ownerContactId !== null) {
    const identity = (await readOwnerAccounts(db, tx, { contactId: ownerContactId, companyId }))
      .find((account) => account.id === accountId);
    if (identity) {
      // Οι σημαίες τιμολόγησης από την ΙΔΙΑ σύνθεση με την προβολή — προεπισκόπηση και εκτέλεση κρίνουν το ίδιο πράγμα.
      const shown = composeBankAccount(identity.record, findInvoiceRole(roles, accountId, ownerContactId));
      return {
        accountId, ownerContactId, bankName: identity.record.bankName, iban: identity.iban,
        isActive: identity.isActive, showOnInvoices: shown.showOnInvoices === true,
        isDefaultForInvoices: shown.isDefaultForInvoices === true,
        identityRef: identity.ref, roleRef: roles.some((doc) => doc.id === accountId) ? invoiceRoleRef(db, accountId) : null,
        attestationFileId: verificationOf(identity.raw)?.attestation?.fileId ?? null,
      };
    }
  }
  const legacy = legacyTargetOf(db, roles, accountId);
  if (legacy === null) throw new BankAccountNotFoundError();
  return { ...legacy, ownerContactId };
}

/** Η χρήση μέσα στη συναλλαγή — ένα έγγραφο αρκεί για «χρησιμοποιήθηκε». */
async function readUsageInTx(
  db: Firestore, tx: Transaction, companyId: string, accountId: string,
): Promise<BankAccountUsage[]> {
  const usage: BankAccountUsage[] = [];
  for (const dep of USAGE_DEPENDENCIES) {
    const snap = await tx.get(dependencyQuery(db, dep, accountId, companyId).limit(1));
    usage.push({ collection: dep.collection, count: snap.size });
  }
  return usage;
}

// ============================================================================
// WRITE
// ============================================================================

function writeRemoval(tx: Transaction, target: RemovalTarget, outcome: 'deleted' | 'archived', performedBy: string): void {
  const refs = [target.identityRef, target.roleRef].filter((ref): ref is DocumentReference => ref !== null);
  if (outcome === 'deleted') {
    for (const ref of refs) tx.delete(ref);
    return;
  }
  const now = nowISO();
  const stamp = { [BANK_ACCOUNT_ARCHIVE_FIELDS.at]: now, [BANK_ACCOUNT_ARCHIVE_FIELDS.by]: performedBy, updatedAt: now };
  if (target.identityRef !== null) tx.update(target.identityRef, { ...stamp, isPrimary: false });
  if (target.roleRef !== null) tx.update(target.roleRef, { ...stamp, showOnInvoices: false, isDefaultForInvoices: false });
}

/**
 * Αρχειοθέτηση λογαριασμού ⇒ η βεβαίωσή του αρχειοθετείται **στην ίδια συναλλαγή** (ADR-963 §4.10): διαβάζεται εδώ, πριν
 * από κάθε γραφή, και επιστρέφει τη γραφή της. Η διατήρηση μένει — τα παραστατικά κρατούν τον λογαριασμό, άρα και το
 * τεκμήριό του. Οριστική διαγραφή ⇒ τίποτα εδώ: οι βεβαιώσεις εκκαθαρίζονται **μετά** τη συναλλαγή.
 */
async function stageAttestationArchival(
  db: Firestore, tx: Transaction, target: RemovalTarget, outcome: 'deleted' | 'archived', performedBy: string,
): Promise<(() => void) | null> {
  if (outcome !== 'archived' || target.attestationFileId === null) return null;
  const file = await tx.get(attestationFileRef(db, target.attestationFileId));
  return () => { archiveAttestationRecord(tx, file.ref, file.data(), performedBy); };
}

function assertAllowed(decision: RemovalDecision): 'deleted' | 'archived' {
  if (decision.kind === 'allowed') return decision.outcome;
  if (decision.kind === 'blocked') {
    throw decision.by === 'active' ? new ActiveBankAccountRemovalError() : new DefaultBankAccountRemovalError();
  }
  // Ένα ερώτημα μέσα σε συναλλαγή δεν «αποτυγχάνει σιωπηλά» — θα είχε πετάξει. Φρουρός για τον τύπο.
  throw new Error('Bank account usage is unknown');
}

/** Διαγραφή λογαριασμού της εταιρείας: οριστική αν δεν χρησιμοποιήθηκε, αλλιώς αρχειοθέτηση. */
export async function removeCompanyBankAccount(
  actor: BankAccountHistoryActor, accountId: string, confirmationDigits: string,
): Promise<BankAccountRemovalResult> {
  const db = getAdminFirestore();
  const { target, outcome } = await db.runTransaction(async (tx) => {
    const found = await readTargetInTx(db, tx, actor.companyId, accountId);
    if (!matchesConfirmationDigits(found.iban, confirmationDigits)) throw new RemovalConfirmationMismatchError();
    const usage = await readUsageInTx(db, tx, actor.companyId, accountId);
    const decided = assertAllowed(decideBankAccountRemoval(found, usage));
    const archiveAttestation = await stageAttestationArchival(db, tx, found, decided, actor.performedBy);
    writeRemoval(tx, found, decided, actor.performedBy);
    archiveAttestation?.();
    return { target: found, outcome: decided };
  });
  if (outcome === 'deleted' && target.identityRef !== null) {
    await purgeAccountAttestations(db, actor.companyId, accountId, actor.performedBy);
  }
  await recordBankAccountHistory(target.ownerContactId, actor, removedAccountChanges(target, outcome));
  logger.info('Bank account removed', { accountId, outcome, legacy: target.identityRef === null, companyId: actor.companyId });
  return { accountId, outcome };
}

// ============================================================================
// PREVIEW (χωρίς συναλλαγή — η εκτέλεση ξανακρίνει τα πάντα)
// ============================================================================

/** Τι θα γινόταν τώρα — η ΙΔΙΑ κρίση, πάνω στη λίστα που βλέπει η οθόνη. Ανύπαρκτος/ξένος ⇒ 404. */
export async function previewCompanyBankAccountRemoval(companyId: string, accountId: string): Promise<BankAccountRemovalPreview> {
  const db = getAdminFirestore();
  const account = (await readCompanyBankAccounts(db, companyId)).find((candidate) => candidate.accountId === accountId);
  if (!account) throw new BankAccountNotFoundError();
  const check = await checkDeletionDependencies(db, 'bank-account', accountId, companyId);
  const usage = check.dependencies.map((dep) => ({ collection: dep.collection, count: dep.count }));
  const decision = decideBankAccountRemoval(
    { isActive: account.isActive, showOnInvoices: account.showOnInvoices === true, isDefaultForInvoices: account.isDefaultForInvoices === true },
    usage,
  );
  return {
    outcome: decision.kind === 'allowed' ? decision.outcome : null,
    blockedBy: decision.kind === 'blocked' ? decision.by : null,
    usageUnknown: decision.kind === 'usage-unknown',
    usage: usage.filter((entry) => entry.count !== 0),
  };
}
