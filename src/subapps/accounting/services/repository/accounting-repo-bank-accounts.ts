/**
 * @fileoverview Οι λογαριασμοί της εταιρείας στο Λογιστικό — ΠΡΟΒΟΛΗ ταυτότητας ⨝ ρόλου τιμολόγησης
 * @description Μετά το ADR-963 ο λογαριασμός **δεν** αποθηκεύεται δύο φορές (Odoo `res.partner.bank` ⨝ `account.journal`):
 *
 *   - **ταυτότητα** (IBAN, τράπεζα, BIC, δικαιούχος, ενεργός) = `contacts/{selfContact}/bank_accounts/{bacc_…}`,
 *     γραμμένη **μόνο** από τα στάδια του ΕΝΟΣ γραφέα ταυτότητας (`server/banking`)·
 *   - **ρόλος** (στα τιμολόγια · προεπιλογή · ετικέτα · σειρά) = `accounting_bank_accounts/{ίδιο id}`, γραμμένος
 *     **μόνο** από τον γραφέα ρόλου (`bank-account-invoice-role`).
 *
 *   Κάθε πράξη εδώ = **μία** συναλλαγή που γράφει ταυτότητα **και** ρόλο (ή τίποτα). Οι αναλλοίωτες: μοναδικός
 *   ενεργός IBAN (κάτοχος + παλιά έγγραφα της μετάβασης) · ακριβώς ένας κύριος (επαφή) · ακριβώς ένας
 *   προεπιλεγμένος για τιμολόγια (εταιρεία) · απενεργοποίηση ⇒ παύει να τυπώνεται · τίποτα δεν διαγράφεται.
 *
 *   Η ανάγνωση επιστρέφει `BankAccountConfig` όπως πριν — οι καταναλωτές (PDF · QR · δημόσια σελίδα · συμφωνία
 *   τράπεζας) δεν αλλάζουν. Κατά τη μετάβαση διαβάζει **και** τα παλιά πλήρη έγγραφα (ADR-963 §6), τα οποία όμως
 *   **δεν** αλλάζουν πριν μεταφερθούν (409).
 *
 * @see ADR-963 §4.1 · §4.2 · §6 · ADR-ACC-008 §2 · ADR-ACC-018 §15
 * @compliance CLAUDE.md Enterprise Standards — zero `any`, enterprise IDs (N.6)
 */

import type { Firestore, Transaction } from 'firebase-admin/firestore';

import { safeFirestoreOperation } from '@/lib/firebaseAdmin';
import {
  BankAccountNotFoundError, LegacyBankAccountPendingMigrationError,
} from '@/server/banking/bank-account-errors';
import { assertIbanNotHeld } from '@/server/banking/bank-account-invariants';
import type { BankAccountOwnerScope } from '@/server/banking/bank-account-identity-tx.server';
import {
  findInvoiceRole, readCompanyBankAccounts, readRoleDocumentsInTx, readSelfContactIdInTx, withdrawnRole,
  writeInvoiceRole, type InvoiceRoleChange,
} from '@/server/banking/bank-account-invoice-role.server';
import { accountingAccountChanges, recordBankAccountHistory } from '@/server/banking/bank-account-history.server';
import {
  composeBankAccount, isLegacyAccountingDocument, isLiveLegacyAccountingDocument,
  type IdentityRecord, type InvoiceRole, type RoleDocument,
} from '@/server/banking/bank-account-projection';
import {
  stageCreateBankAccount, stageUpdateBankAccount, withdrawFromInvoicesIfDeactivated,
} from '@/server/banking/bank-account-writer.server';
import { cleanIBAN, type BankAccountInput, type BankAccountUpdate } from '@/types/contacts/banking';

import type { BankAccountConfig, CreateBankAccountInput, UpdateBankAccountInput } from '../../types/bank';
import type { TenantContext } from '../../types/common';

import { compareBankAccounts } from '../payments/invoice-payment-accounts';
import { isoNow } from './firestore-helpers';

// ============================================================================
// READ
// ============================================================================

/** Οι λογαριασμοί της εταιρείας (ενεργοί, ή όλοι). Σφάλμα βάσης ⇒ **σφάλμα**, ποτέ σιωπηλή κενή λίστα. */
export async function listBankAccounts(tenant: TenantContext, includeInactive = false): Promise<BankAccountConfig[]> {
  return safeFirestoreOperation(async (db) => {
    const accounts = await readCompanyBankAccounts(db, tenant.companyId);
    return accounts.filter((a) => includeInactive || a.isActive).sort(compareBankAccounts);
  });
}

/** Οι ενεργοί λογαριασμοί (ADR-ACC-008 — συμφωνία τράπεζας · snapshot τιμολογίου). */
export function getBankAccounts(tenant: TenantContext): Promise<BankAccountConfig[]> {
  return listBankAccounts(tenant, false);
}

/** Ο λογαριασμός όπως τον βλέπει πλέον η οθόνη — ανάγνωση **μετά** τη συναλλαγή (ό,τι αποφάσισε ο διακομιστής). */
async function readSavedAccount(tenant: TenantContext, accountId: string): Promise<BankAccountConfig> {
  const saved = (await listBankAccounts(tenant, true)).find((a) => a.accountId === accountId);
  if (!saved) throw new BankAccountNotFoundError();
  return saved;
}

/** Τι έγραψε η συναλλαγή: ποιον λογαριασμό, σε ποια επαφή, και πώς ήταν πριν (`null` ⇒ νέος). */
interface WrittenAccount {
  readonly accountId: string;
  readonly contactId: string;
  readonly before: BankAccountConfig | null;
}

/**
 * Ιστορικό στην επαφή του χώρου (ADR-963 §4.7) — ΜΕΤΑ τη συναλλαγή, από ό,τι αποφάσισε ο διακομιστής. Το όνομα
 * του χρήστη το λύνει το ίδιο το `EntityAuditService` (`performedByName: null`).
 */
async function recordSaved(tenant: TenantContext, written: WrittenAccount): Promise<BankAccountConfig> {
  const saved = await readSavedAccount(tenant, written.accountId);
  await recordBankAccountHistory(written.contactId,
    { companyId: tenant.companyId, performedBy: tenant.userId, performedByName: null },
    accountingAccountChanges(written.before, saved));
  return saved;
}

/** Ο λογαριασμός όπως ήταν ΠΡΙΝ τη συναλλαγή (ταυτότητα ⨝ ρόλος) — για το Ιστορικό. */
function beforeOf(identity: IdentityRecord | null, role: InvoiceRole | null): BankAccountConfig | null {
  return identity === null ? null : composeBankAccount(identity, role);
}

// ============================================================================
// SCOPE — ο κάτοχος (επαφή του χώρου) + οι ρόλοι, διαβασμένα μέσα στη συναλλαγή
// ============================================================================

interface AccountingScope {
  readonly scope: BankAccountOwnerScope;
  readonly roles: RoleDocument[];
}

async function readAccountingScope(db: Firestore, tx: Transaction, tenant: TenantContext): Promise<AccountingScope> {
  const contactId = await readSelfContactIdInTx(db, tx, tenant.companyId);
  const roles = await readRoleDocumentsInTx(db, tx, tenant.companyId);
  return { scope: { contactId, companyId: tenant.companyId }, roles };
}

/** Παλιό πλήρες έγγραφο ⇒ αλλάζει μόνο μετά τη μεταφορά (ποτέ δεύτερος γραφέας για το παλιό σχήμα). */
function assertMigrated(roles: readonly RoleDocument[], accountId: string): void {
  const doc = roles.find((candidate) => candidate.id === accountId);
  if (doc && isLegacyAccountingDocument(doc.data)) throw new LegacyBankAccountPendingMigrationError();
}

/** Παλιό έγγραφο με το ίδιο IBAN ⇒ διπλός λογαριασμός κατά τη μετάβαση (ίδιος κανόνας, ίδιες αρνήσεις με την επαφή). */
function assertIbanNotHeldByLegacy(roles: readonly RoleDocument[], iban: string): void {
  const legacy = roles.filter((doc) => isLiveLegacyAccountingDocument(doc.data))
    .map((doc) => ({ id: doc.id, iban: String(doc.data.iban), isActive: doc.data.isActive === true }));
  assertIbanNotHeld(legacy, iban);
}

function blankRole(tenant: TenantContext, ownerContactId: string, accountId: string, sortOrder: number): InvoiceRole {
  const now = isoNow();
  return {
    accountId, companyId: tenant.companyId, ownerContactId, showOnInvoices: false, isDefaultForInvoices: false,
    label: '', sortOrder, createdBy: tenant.userId, createdAt: now, updatedAt: now,
  };
}

// ============================================================================
// INPUT MAPPING — Λογιστικό ⇒ ταυτότητα (ένα λεξιλόγιο πεδίων)
// ============================================================================

function identityInputOf(input: CreateBankAccountInput): BankAccountInput {
  return {
    bankName: input.bankName, bankCode: input.bankCode ?? undefined, iban: input.iban, accountType: input.type,
    currency: input.currency, isPrimary: false, holderName: input.holderName, notes: input.notes ?? undefined,
    isActive: true,
  };
}

function identityUpdateOf(updates: UpdateBankAccountInput): BankAccountUpdate {
  return {
    ...(updates.bankName !== undefined && { bankName: updates.bankName }),
    ...(updates.bankCode !== undefined && { bankCode: updates.bankCode ?? '' }),
    ...(updates.holderName !== undefined && { holderName: updates.holderName }),
    ...(updates.type !== undefined && { accountType: updates.type }),
    ...(updates.notes !== undefined && { notes: updates.notes ?? '' }),
  };
}

/** Η αλλαγή του ρόλου — `null` όταν το αίτημα δεν αγγίζει ρόλο. */
function roleChangeOf(role: InvoiceRole, updates: UpdateBankAccountInput): InvoiceRoleChange | null {
  const touches = [updates.label, updates.showOnInvoices, updates.isDefaultForInvoices, updates.sortOrder]
    .some((value) => value !== undefined);
  if (!touches) return null;
  return {
    next: {
      ...role,
      ...(updates.label !== undefined && { label: updates.label.trim() }),
      ...(updates.showOnInvoices !== undefined && { showOnInvoices: updates.showOnInvoices }),
      ...(updates.sortOrder !== undefined && { sortOrder: updates.sortOrder }),
      // Ζητούμενη αποεπιλογή ⇒ ο λύτης διαλέγει άλλον· ποτέ μηδέν προεπιλεγμένοι όσο κάποιος τυπώνεται.
      isDefaultForInvoices: updates.isDefaultForInvoices === false ? false : role.isDefaultForInvoices,
    },
    requestDefault: updates.isDefaultForInvoices === true,
    avoidDefault: updates.isDefaultForInvoices === false,
  };
}

// ============================================================================
// WRITE — μία συναλλαγή ανά πράξη: ταυτότητα + ρόλος, ή τίποτα
// ============================================================================

export async function createBankAccount(tenant: TenantContext, input: CreateBankAccountInput): Promise<BankAccountConfig> {
  const written = await safeFirestoreOperation((db) => db.runTransaction(async (tx): Promise<WrittenAccount> => {
    const { scope, roles } = await readAccountingScope(db, tx, tenant);
    assertIbanNotHeldByLegacy(roles, cleanIBAN(input.iban));
    const stage = await stageCreateBankAccount(db, tx, scope, identityInputOf(input), { createdBy: tenant.userId });
    const role = { ...blankRole(tenant, scope.contactId, stage.accountId, roles.length), label: input.label.trim(), showOnInvoices: input.showOnInvoices };
    stage.commit();
    writeInvoiceRole(db, tx, { ownerContactId: scope.contactId, identities: stage.after, roles },
      { next: role, requestDefault: input.isDefaultForInvoices, avoidDefault: false }, isoNow());
    return { accountId: stage.accountId, contactId: scope.contactId, before: null };
  }));
  return recordSaved(tenant, written);
}

/** Η επόμενη κατάσταση του ρόλου από τον τρέχοντα ρόλο (ή κενό ρόλο, για ταυτότητα που δεν είχε). */
type RolePlanner = (current: InvoiceRole) => InvoiceRoleChange | null;

/** Αλλαγή ταυτότητας + (προαιρετικά) ρόλου στην ίδια συναλλαγή· η απενεργοποίηση αποσύρει τον ρόλο. */
async function changeBankAccount(
  tenant: TenantContext, accountId: string, identityUpdates: BankAccountUpdate, planRole: RolePlanner,
): Promise<BankAccountConfig> {
  const written = await safeFirestoreOperation((db) => db.runTransaction(async (tx): Promise<WrittenAccount> => {
    const { scope, roles } = await readAccountingScope(db, tx, tenant);
    assertMigrated(roles, accountId);
    const stage = await stageUpdateBankAccount(db, tx, scope, accountId, identityUpdates);
    const withdraw = await withdrawFromInvoicesIfDeactivated(db, tx, scope, stage);
    const existing = findInvoiceRole(roles, accountId, scope.contactId);
    const current = existing ?? blankRole(tenant, scope.contactId, accountId, roles.length);
    const change = withdraw === null ? planRole(current) : null;
    stage.commit();
    withdraw?.();
    if (change !== null) {
      writeInvoiceRole(db, tx, { ownerContactId: scope.contactId, identities: stage.after, roles }, change, isoNow());
    }
    return { accountId, contactId: scope.contactId, before: beforeOf(stage.before, existing) };
  }));
  return recordSaved(tenant, written);
}

export function updateBankAccount(
  tenant: TenantContext, accountId: string, updates: UpdateBankAccountInput,
): Promise<BankAccountConfig> {
  return changeBankAccount(tenant, accountId, identityUpdateOf(updates), (role) => roleChangeOf(role, updates));
}

/**
 * Επανενεργοποίηση — ο λογαριασμός επιστρέφει **χωρίς** να τυπώνεται και χωρίς προεπιλογή: το IBAN που βλέπει ο
 * πελάτης αλλάζει μόνο με **ρητή** απόφαση (αντι-BEC). Η μοναδικότητα ενεργού IBAN ξανακρίνεται στη συναλλαγή.
 */
export function reactivateBankAccount(tenant: TenantContext, accountId: string): Promise<BankAccountConfig> {
  return changeBankAccount(tenant, accountId, { isActive: true }, (role) =>
    (role.showOnInvoices || role.isDefaultForInvoices ? withdrawnRole(role) : null));
}

/** Απενεργοποίηση — ποτέ διαγραφή (οι κινήσεις κρατούν `accountId`)· ο ρόλος αποσύρεται στην ίδια συναλλαγή. */
export function deactivateBankAccount(tenant: TenantContext, accountId: string): Promise<BankAccountConfig> {
  return changeBankAccount(tenant, accountId, { isActive: false }, () => null);
}
