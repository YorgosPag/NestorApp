import 'server-only';

/**
 * @fileoverview Οι πράξεις ταυτότητας **μέσα** σε συναλλαγή του καλούντα — «διάβασε, κρίνε, γράψε αργότερα»
 * @description Το Firestore απαιτεί όλες τις αναγνώσεις μιας συναλλαγής **πριν** από κάθε γραφή. Για να γράφει το
 *   Λογιστικό ταυτότητα **και** ρόλο τιμολόγησης στην ίδια συναλλαγή (ADR-963 §4.2) χωρίς δεύτερο γραφέα, κάθε πράξη
 *   εδώ χωρίζεται σε δύο: το **στάδιο** διαβάζει + κρίνει τις αναλλοίωτες και επιστρέφει την επόμενη κατάσταση· το
 *   `commit()` γράφει, όταν ο καλών έχει τελειώσει και τις δικές του αναγνώσεις (μοτίβο `prepareBrandLogoSwap` /
 *   `writeBrandLogoSwap`, ADR-951 §4.4).
 *
 *   Τα στάδια τα καλεί **μόνο** ο γραφέας ταυτότητας (`bank-account-writer.server`) και ο γραφέας του ρόλου του
 *   Λογιστικού — όχι διαδρομές. Κανένα IBAN σε log.
 *
 * @module server/banking/bank-account-identity-tx
 * @see ADR-963 §4.1 · §4.2
 */

import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import type { DocumentData, DocumentReference, Firestore, Transaction } from 'firebase-admin/firestore';

import { isArchivedBankAccount } from '@/config/banking/bank-account-removal';
import {
  BANK_ACCOUNT_VERIFICATION_FIELD, verificationOf,
  type BankAccountAttestation, type BankAccountConfirmation, type BankAccountVerification,
} from '@/config/banking/bank-account-verification';
import { COLLECTIONS, SUBCOLLECTIONS } from '@/config/firestore-collections';
import { nowISO } from '@/lib/date-local';
import { readOwnedContactDocsInTransaction } from '@/server/lib/owned-contact-docs';
import { generateBankAccountId } from '@/services/enterprise-id.service';
import { validateAccountInput, validateAccountUpdate } from '@/services/banking/bank-account-validation';
import { cleanBIC, cleanIBAN, validateIBAN } from '@/types/contacts/banking';
import type { BankAccountInput, BankAccountUpdate } from '@/types/contacts/banking';

import { BankAccountNotFoundError, BankAccountOwnerNotFoundError, InvalidBankAccountInputError } from './bank-account-errors';
import {
  assertBicAgreesWithIban, assertIbanUnchanged, assertPrimaryRequestAllowed, assertUniqueActiveIban,
  resolvePrimaryAccount,
} from './bank-account-invariants';
import type { IdentityRecord } from './bank-account-projection';

// ============================================================================
// TYPES
// ============================================================================

/** Ο κάτοχος και ο μισθωτής του αιτήματος — κάθε πράξη κρίνεται απέναντι σε αυτά. */
export interface BankAccountOwnerScope {
  readonly contactId: string;
  readonly companyId: string;
}

export interface CreateBankAccountOptions {
  /** UID ή απόδοση του δημιουργού (AI: `buildAttribution`). */
  readonly createdBy: string;
  /** Ροές εξαγωγής AI: αποτυχία mod-97/μήκους = προειδοποίηση, όχι άρνηση (`ibanChecksumWarning`). */
  readonly lenientIban?: boolean;
}

/** Ένας λογαριασμός όπως διαβάστηκε μέσα στη συναλλαγή. */
export interface StoredAccount {
  readonly id: string;
  readonly ref: DocumentReference;
  readonly iban: string;
  readonly isActive: boolean;
  readonly isPrimary: boolean;
  readonly createdAtMs: number;
  readonly record: IdentityRecord;
  /** Το έγγραφο ως έχει — για όποιον χρειάζεται πεδία έξω από το `IdentityRecord` (π.χ. μεταφορά ADR-963 §6). */
  readonly raw: Readonly<DocumentData>;
}

/** Μια πράξη ταυτότητας που κρίθηκε — η επόμενη κατάσταση + οι γραφές της, που ακόμη δεν έγιναν. */
export interface StagedIdentityWrite {
  readonly accountId: string;
  readonly primaryAccountId: string | null;
  /** Ο στόχος πριν από την πράξη (`null` στη δημιουργία). */
  readonly before: IdentityRecord | null;
  /** Όλοι οι λογαριασμοί του κατόχου **μετά** την πράξη — για τον ρόλο τιμολόγησης στην ίδια συναλλαγή. */
  readonly after: readonly IdentityRecord[];
  /** Οι γραφές — καλείται αφού τελειώσουν ΟΛΕΣ οι αναγνώσεις της συναλλαγής. */
  readonly commit: () => void;
}

/** Η επόμενη κατάσταση του στόχου — ό,τι χρειάζεται ο λύτης του κύριου. */
interface TargetPlan {
  readonly id: string;
  readonly isActive: boolean;
  readonly isPrimary: boolean;
  readonly createdAtMs: number;
  readonly requestPrimary: boolean;
  readonly avoidPrimary: boolean;
}

// ============================================================================
// READ
// ============================================================================

export function ownerAccountsCollection(db: Firestore, contactId: string) {
  return db.collection(COLLECTIONS.CONTACTS).doc(contactId).collection(SUBCOLLECTIONS.BANK_ACCOUNTS);
}

/** Χρόνος εγγράφου (Timestamp · Date · ISO) ⇒ ISO 8601· άγνωστο ⇒ `null`. */
function isoOf(value: unknown): string | null {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (value instanceof Date) return value.toISOString();
  return typeof value === 'string' && value !== '' ? value : null;
}

const textOrNull = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value : null);

/** Ο ΕΝΑΣ μετατροπέας εγγράφου ταυτότητας ⇒ `IdentityRecord` (γραφέας + αναγνώστης Λογιστικού). */
export function identityRecordOf(id: string, data: DocumentData): IdentityRecord {
  return {
    id,
    bankName: typeof data.bankName === 'string' ? data.bankName : '',
    bankCode: textOrNull(data.bankCode),
    iban: typeof data.iban === 'string' ? data.iban : '',
    holderName: textOrNull(data.holderName),
    accountType: typeof data.accountType === 'string' ? data.accountType : 'checking',
    currency: typeof data.currency === 'string' ? data.currency : 'EUR',
    isActive: data.isActive !== false,
    isPrimary: data.isPrimary === true,
    notes: textOrNull(data.notes),
    ibanChecksumWarning: data.ibanChecksumWarning === true,
    createdAt: isoOf(data.createdAt) ?? '',
    updatedAt: isoOf(data.updatedAt),
  };
}

function toStored(ref: DocumentReference, data: DocumentData): StoredAccount {
  const record = identityRecordOf(ref.id, data);
  const createdAt: unknown = data.createdAt;
  return {
    id: ref.id, ref, iban: record.iban, isActive: record.isActive, isPrimary: record.isPrimary, record, raw: data,
    createdAtMs: createdAt instanceof Timestamp ? createdAt.toMillis() : 0,
  };
}

/**
 * Επαφή του μισθωτή (αλλιώς 404 χωρίς μαρτυρία ύπαρξης) + οι λογαριασμοί της. Οι **αρχειοθετημένοι** (διαγραμμένοι
 * με αναφορές, ADR-963 §4.5.1) δεν επιστρέφονται: δεν αλλάζουν, δεν επανενεργοποιούνται, δεν μετρούν σε καμία
 * αναλλοίωτη (είναι πάντα ανενεργοί και όχι κύριοι) — για κάθε πράξη είναι ανύπαρκτοι (404).
 */
export async function readOwnerAccounts(db: Firestore, tx: Transaction, scope: BankAccountOwnerScope): Promise<StoredAccount[]> {
  const owned = await readOwnedContactDocsInTransaction(tx, db, scope.companyId, [scope.contactId]);
  if (!owned.has(scope.contactId)) throw new BankAccountOwnerNotFoundError();
  const snap = await tx.get(ownerAccountsCollection(db, scope.contactId));
  return snap.docs.filter((doc) => !isArchivedBankAccount(doc.data())).map((doc) => toStored(doc.ref, doc.data()));
}

// ============================================================================
// PRIMARY — ακριβώς ένας κύριος όσο υπάρχει ενεργός
// ============================================================================

/** Λύνει τον κύριο με τον στόχο στη νέα του κατάσταση· επιστρέφει ποιοι **άλλοι** αλλάζουν σημαία. */
function planPrimary(accounts: readonly StoredAccount[], target: TargetPlan): { primaryId: string | null; flips: StoredAccount[] } {
  const others = accounts.filter((a) => a.id !== target.id);
  const primaryId = resolvePrimaryAccount(
    [...others, target], target.requestPrimary ? target.id : null, target.avoidPrimary ? target.id : null,
  );
  return { primaryId, flips: others.filter((a) => a.isPrimary !== (a.id === primaryId)) };
}

function commitFlips(tx: Transaction, flips: readonly StoredAccount[], primaryId: string | null): void {
  for (const account of flips) {
    tx.update(account.ref, { isPrimary: account.id === primaryId, updatedAt: FieldValue.serverTimestamp() });
  }
}

/** Οι υπόλοιποι λογαριασμοί μετά τη λύση του κύριου (ο στόχος προστίθεται από τον καλούντα). */
function othersAfter(accounts: readonly StoredAccount[], targetId: string, primaryId: string | null): IdentityRecord[] {
  return accounts.filter((a) => a.id !== targetId).map((a) => ({ ...a.record, isPrimary: a.id === primaryId }));
}

const normalizedBic = (bic: string | null | undefined): string | null =>
  (bic && bic.trim() !== '' ? cleanBIC(bic) : null);

// ============================================================================
// CREATE
// ============================================================================

function validatedCreateInput(input: BankAccountInput, lenientIban: boolean): { iban: string; checksumWarning: boolean } {
  const error = validateAccountInput(input, lenientIban);
  if (error) throw new InvalidBankAccountInputError(error);
  return { iban: cleanIBAN(input.iban), checksumWarning: lenientIban && !validateIBAN(input.iban).valid };
}

function createdRecord(id: string, input: BankAccountInput, iban: string, checksumWarning: boolean, isPrimary: boolean): IdentityRecord {
  const now = nowISO();
  return {
    id, bankName: input.bankName.trim(), bankCode: normalizedBic(input.bankCode), iban,
    holderName: input.holderName?.trim() || null, accountType: input.accountType, currency: input.currency,
    isActive: input.isActive, isPrimary, notes: input.notes ?? null, ibanChecksumWarning: checksumWarning,
    createdAt: now, updatedAt: now,
  };
}

function createdDocument(scope: BankAccountOwnerScope, input: BankAccountInput, record: IdentityRecord, createdBy: string) {
  return {
    bankName: record.bankName, bankCode: record.bankCode, iban: record.iban, ibanNormalized: record.iban,
    accountNumber: input.accountNumber ?? null, branch: input.branch ?? null,
    accountType: record.accountType, currency: record.currency, isPrimary: record.isPrimary,
    holderName: record.holderName, notes: record.notes, ibanChecksumWarning: record.ibanChecksumWarning || null,
    isActive: record.isActive, companyId: scope.companyId, createdBy,
    createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
  };
}

/** Στάδιο δημιουργίας: ο πρώτος ενεργός γίνεται κύριος αυτόματα (ποτέ μηδέν κύριοι). */
export async function stageCreateBankAccount(
  db: Firestore, tx: Transaction, scope: BankAccountOwnerScope, input: BankAccountInput, options: CreateBankAccountOptions,
): Promise<StagedIdentityWrite> {
  const { iban, checksumWarning } = validatedCreateInput(input, options.lenientIban ?? false);
  assertPrimaryRequestAllowed(input.isActive, input.isPrimary);
  const accountId = generateBankAccountId();
  const accounts = await readOwnerAccounts(db, tx, scope);
  if (input.isActive) assertUniqueActiveIban(accounts, iban, null);

  const { primaryId, flips } = planPrimary(accounts, {
    id: accountId, isActive: input.isActive, isPrimary: false, createdAtMs: Number.MAX_SAFE_INTEGER,
    requestPrimary: input.isPrimary, avoidPrimary: false,
  });
  const record = createdRecord(accountId, input, iban, checksumWarning, primaryId === accountId);
  return {
    accountId, primaryAccountId: primaryId, before: null, after: [...othersAfter(accounts, accountId, primaryId), record],
    commit: () => {
      commitFlips(tx, flips, primaryId);
      tx.create(ownerAccountsCollection(db, scope.contactId).doc(accountId), createdDocument(scope, input, record, options.createdBy));
    },
  };
}

// ============================================================================
// UPDATE (και ορισμός κύριου · απενεργοποίηση · επανενεργοποίηση)
// ============================================================================

/** Τα πεδία που αλλάζουν — το IBAN **ποτέ** (κρίθηκε ίδιο), η σημαία κύριου από τον λύτη. */
function updatePayload(scope: BankAccountOwnerScope, updates: BankAccountUpdate, iban: string): Record<string, unknown> {
  const payload: Record<string, unknown> = { companyId: scope.companyId, ibanNormalized: iban, updatedAt: FieldValue.serverTimestamp() };
  if (updates.bankName !== undefined) payload.bankName = updates.bankName.trim();
  if (updates.bankCode !== undefined) payload.bankCode = normalizedBic(updates.bankCode);
  if (updates.accountNumber !== undefined) payload.accountNumber = updates.accountNumber ?? null;
  if (updates.branch !== undefined) payload.branch = updates.branch ?? null;
  if (updates.accountType !== undefined) payload.accountType = updates.accountType;
  if (updates.currency !== undefined) payload.currency = updates.currency;
  if (updates.holderName !== undefined) payload.holderName = updates.holderName?.trim() || null;
  if (updates.notes !== undefined) payload.notes = updates.notes ?? null;
  if (updates.isActive !== undefined) payload.isActive = updates.isActive;
  return payload;
}

/** Η ταυτότητα μετά την αλλαγή — ίδια κανονικοποίηση με το `updatePayload`. */
function recordAfterUpdate(record: IdentityRecord, updates: BankAccountUpdate, isActive: boolean, isPrimary: boolean): IdentityRecord {
  return {
    ...record,
    ...(updates.bankName !== undefined && { bankName: updates.bankName.trim() }),
    ...(updates.bankCode !== undefined && { bankCode: normalizedBic(updates.bankCode) }),
    ...(updates.accountType !== undefined && { accountType: updates.accountType }),
    ...(updates.currency !== undefined && { currency: updates.currency }),
    ...(updates.holderName !== undefined && { holderName: updates.holderName?.trim() || null }),
    ...(updates.notes !== undefined && { notes: updates.notes ?? null }),
    isActive, isPrimary, updatedAt: nowISO(),
  };
}

/** Κρίνει την αλλαγή πάνω στο διαβασμένο σύνολο και επιστρέφει την επόμενη κατάσταση του στόχου. */
function planUpdate(accounts: readonly StoredAccount[], current: StoredAccount, updates: BankAccountUpdate): TargetPlan {
  assertIbanUnchanged(current.iban, updates.iban);
  if (updates.bankCode !== undefined) assertBicAgreesWithIban(current.iban, updates.bankCode);
  const isActive = updates.isActive ?? current.isActive;
  if (isActive && !current.isActive) assertUniqueActiveIban(accounts, current.iban, current.id);
  assertPrimaryRequestAllowed(isActive, updates.isPrimary === true);
  return {
    id: current.id, isActive, isPrimary: current.isPrimary && isActive, createdAtMs: current.createdAtMs,
    requestPrimary: updates.isPrimary === true, avoidPrimary: updates.isPrimary === false || !isActive,
  };
}

/** Στάδιο μερικής αλλαγής. Το IBAN δεν αλλάζει· ίδιο IBAN στο σώμα ⇒ δεκτό ως «καμία αλλαγή». */
export async function stageUpdateBankAccount(
  db: Firestore, tx: Transaction, scope: BankAccountOwnerScope, accountId: string, updates: BankAccountUpdate,
): Promise<StagedIdentityWrite> {
  const error = validateAccountUpdate(updates);
  if (error) throw new InvalidBankAccountInputError(error);
  const accounts = await readOwnerAccounts(db, tx, scope);
  const current = accounts.find((a) => a.id === accountId);
  if (!current) throw new BankAccountNotFoundError();

  const target = planUpdate(accounts, current, updates);
  const { primaryId, flips } = planPrimary(accounts, target);
  const next = recordAfterUpdate(current.record, updates, target.isActive, primaryId === accountId);
  return {
    accountId, primaryAccountId: primaryId, before: current.record,
    after: [...othersAfter(accounts, accountId, primaryId), next],
    commit: () => {
      commitFlips(tx, flips, primaryId);
      tx.update(current.ref, { ...updatePayload(scope, updates, cleanIBAN(current.iban)), isPrimary: primaryId === accountId });
    },
  };
}

// ============================================================================
// VERIFICATION (βεβαίωση τράπεζας · τηλεφωνική επιβεβαίωση — ADR-963 §4.10)
// ============================================================================

/** Τι αλλάζει στο `verification`: `undefined` ⇒ μένει ως έχει · `null` ⇒ αφαιρείται. */
export interface VerificationPatch {
  readonly attestation?: BankAccountAttestation | null;
  readonly confirmation?: BankAccountConfirmation | null;
}

/** Ο λογαριασμός και η επαλήθευσή του όπως διαβάστηκαν — η γραφή περιμένει τις αναγνώσεις του καλούντα. */
export interface StagedVerificationWrite {
  readonly account: StoredAccount;
  readonly before: BankAccountVerification | undefined;
  readonly commit: (patch: VerificationPatch) => void;
}

function verificationPayload(patch: VerificationPatch): Record<string, unknown> {
  const payload: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp() };
  for (const key of ['attestation', 'confirmation'] as const) {
    const value = patch[key];
    if (value !== undefined) payload[`${BANK_ACCOUNT_VERIFICATION_FIELD}.${key}`] = value ?? FieldValue.delete();
  }
  return payload;
}

/**
 * Στάδιο επαλήθευσης: ο λογαριασμός του κατόχου (ξένος · αρχειοθετημένος · ανύπαρκτος ⇒ 404) και η τρέχουσα επαλήθευσή
 * του. Το IBAN δεν αγγίζεται — η επαλήθευση δένεται στον λογαριασμό, που δεν αλλάζει ποτέ IBAN (`assertIbanUnchanged`).
 */
export async function stageVerificationWrite(
  db: Firestore, tx: Transaction, scope: BankAccountOwnerScope, accountId: string,
): Promise<StagedVerificationWrite> {
  const account = (await readOwnerAccounts(db, tx, scope)).find((candidate) => candidate.id === accountId);
  if (!account) throw new BankAccountNotFoundError();
  return {
    account,
    before: verificationOf(account.raw),
    commit: (patch) => { tx.update(account.ref, verificationPayload(patch)); },
  };
}
