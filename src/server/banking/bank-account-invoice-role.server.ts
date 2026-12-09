import 'server-only';

/**
 * @fileoverview Ο ΕΝΑΣ γραφέας του ρόλου τιμολόγησης — `accounting_bank_accounts/{ίδιο bacc_ id}`
 * @description Ο ρόλος (Odoo `account.journal`) κρατά ΜΟΝΟ `showOnInvoices` · `isDefaultForInvoices` · `label` ·
 *   `sortOrder` · `ownerContactId` · `companyId` (ADR-963 §4.1 Β)· τα στοιχεία του λογαριασμού ζουν στην ταυτότητα.
 *
 *   Αναλλοίωτη: ανάμεσα στους λογαριασμούς που **τυπώνονται** (ενεργή ταυτότητα · `showOnInvoices` · επαληθευμένο
 *   IBAN) υπάρχει **ακριβώς ένας** προεπιλεγμένος — ο ΕΝΑΣ λύτης `resolveInvoiceDefault`, πάνω στην **προβολή**
 *   (ταυτότητα ⨝ ρόλος) της κατάστασης **μετά** την πράξη. Γράφεται μόνο ό,τι αλλάζει.
 *
 *   Καλείται μέσα σε συναλλαγή που **ήδη** διάβασε ταυτότητες και ρόλους: από το Λογιστικό (δημιουργία/αλλαγή) και
 *   από τον γραφέα ταυτότητας (απενεργοποίηση ⇒ ο λογαριασμός παύει να τυπώνεται στην ίδια συναλλαγή, §4.2).
 *
 * @module server/banking/bank-account-invoice-role
 * @see ADR-963 §4.1 · §4.2 · ADR-ACC-018 §15
 */

import type { Firestore, Transaction } from 'firebase-admin/firestore';

import { isArchivedBankAccount } from '@/config/banking/bank-account-removal';
import { COLLECTIONS } from '@/config/firestore-collections';
import { selfContactOf } from '@/lib/company/self-contact-ref';
import { readOwnedContactDocs } from '@/server/lib/owned-contact-docs';
import { resolveInvoiceDefault } from '@/subapps/accounting/services/payments/invoice-payment-accounts';
import type { BankAccountConfig } from '@/subapps/accounting/types/bank';

import { SelfContactRequiredError, UnverifiedIbanOnInvoicesError } from './bank-account-errors';
import { identityRecordOf, ownerAccountsCollection } from './bank-account-identity-tx.server';
import {
  invoiceRoleOf, projectCompanyBankAccounts, type IdentityRecord, type InvoiceRole, type RoleDocument,
} from './bank-account-projection';

// ============================================================================
// READ
// ============================================================================

function rolesQuery(db: Firestore, companyId: string) {
  return db.collection(COLLECTIONS.ACCOUNTING_BANK_ACCOUNTS).where('companyId', '==', companyId);
}

/** Το έγγραφο ρόλου ενός λογαριασμού (ίδιο id με την ταυτότητα) — ΕΝΑ σημείο για γραφέα ρόλου και μεταφορά. */
export const invoiceRoleRef = (db: Firestore, accountId: string) =>
  db.collection(COLLECTIONS.ACCOUNTING_BANK_ACCOUNTS).doc(accountId);
const roleRef = invoiceRoleRef;

/** Τα έγγραφα ρόλου (και τα παλιά πλήρη) του μισθωτή, μέσα στη συναλλαγή. */
export async function readRoleDocumentsInTx(db: Firestore, tx: Transaction, companyId: string): Promise<RoleDocument[]> {
  const snap = await tx.get(rolesQuery(db, companyId));
  return snap.docs.map((doc) => ({ id: doc.id, data: doc.data() }));
}

/** Η επαφή του χώρου μέσα στη συναλλαγή — χωρίς δεσμό δεν υπάρχει κάτοχος ⇒ άρνηση (ADR-963 §4.8). */
export async function readSelfContactIdInTx(db: Firestore, tx: Transaction, companyId: string): Promise<string> {
  const company = await tx.get(db.collection(COLLECTIONS.COMPANIES).doc(companyId));
  const link = selfContactOf(company.data());
  if (link === null) throw new SelfContactRequiredError();
  return link.contactId;
}

/**
 * Η λίστα του Λογιστικού (χωρίς συναλλαγή): επαφή του χώρου ⨝ ρόλος, μαζί με τα παλιά έγγραφα της μετάβασης.
 * Η ταυτότητα διαβάζεται μόνο αν η επαφή ανήκει στον μισθωτή (ADR-742). Σφάλμα βάσης ⇒ σφάλμα, ποτέ κενή λίστα.
 */
export async function readCompanyBankAccounts(db: Firestore, companyId: string): Promise<BankAccountConfig[]> {
  const [company, rolesSnap] = await Promise.all([
    db.collection(COLLECTIONS.COMPANIES).doc(companyId).get(),
    rolesQuery(db, companyId).get(),
  ]);
  const roles = rolesSnap.docs.map((doc) => ({ id: doc.id, data: doc.data() }));
  const ownerContactId = selfContactOf(company.data())?.contactId ?? null;
  const identities = ownerContactId === null ? [] : await readOwnedIdentities(db, companyId, ownerContactId);
  return projectCompanyBankAccounts({ ownerContactId, identities, roles });
}

async function readOwnedIdentities(db: Firestore, companyId: string, contactId: string): Promise<IdentityRecord[]> {
  const owned = await readOwnedContactDocs(db, companyId, [contactId]);
  if (!owned.has(contactId)) return [];
  const snap = await ownerAccountsCollection(db, contactId).get();
  return snap.docs.filter((doc) => !isArchivedBankAccount(doc.data())).map((doc) => identityRecordOf(doc.id, doc.data()));
}

// ============================================================================
// WRITE
// ============================================================================

/** Η αλλαγή του ρόλου του στόχου: ο ρόλος του **μετά** (γράφεται ολόκληρος) + τι ζητήθηκε για την προεπιλογή. */
export interface InvoiceRoleChange {
  readonly next: InvoiceRole;
  readonly requestDefault: boolean;
  readonly avoidDefault: boolean;
}

export interface InvoiceRoleContext {
  readonly ownerContactId: string;
  /** Οι ταυτότητες του κατόχου **μετά** την πράξη ταυτότητας (ή όπως διαβάστηκαν, αν δεν υπάρχει). */
  readonly identities: readonly IdentityRecord[];
  /** Τα έγγραφα του `accounting_bank_accounts` όπως διαβάστηκαν. */
  readonly roles: readonly RoleDocument[];
}

/** §4.3: IBAN που δεν πέρασε mod-97 (AI, lenient) δεν τυπώνεται ποτέ. */
function assertPrintable(context: InvoiceRoleContext, next: InvoiceRole): void {
  if (!next.showOnInvoices) return;
  const identity = context.identities.find((candidate) => candidate.id === next.accountId);
  if (identity?.ibanChecksumWarning === true) throw new UnverifiedIbanOnInvoicesError();
}

/**
 * Γράφει τον ρόλο του στόχου και ξαναλύνει την ΜΙΑ προεπιλογή. Επιστρέφει τον προεπιλεγμένο μετά την πράξη.
 * Καλείται **μετά** από όλες τις αναγνώσεις της συναλλαγής.
 */
export function writeInvoiceRole(
  db: Firestore, tx: Transaction, context: InvoiceRoleContext, change: InvoiceRoleChange, now: string,
): string | null {
  assertPrintable(context, change.next);
  const targetId = change.next.accountId;
  const roles = [...context.roles.filter((doc) => doc.id !== targetId), { id: targetId, data: { ...change.next } }];
  const projected = projectCompanyBankAccounts({ ownerContactId: context.ownerContactId, identities: context.identities, roles });
  const defaultId = resolveInvoiceDefault(projected, change.requestDefault ? targetId : null, change.avoidDefault ? targetId : null);

  tx.set(roleRef(db, targetId), { ...change.next, isDefaultForInvoices: defaultId === targetId, updatedAt: now });
  for (const doc of context.roles) {
    if (doc.id === targetId) continue;
    if ((doc.data.isDefaultForInvoices === true) !== (doc.id === defaultId)) {
      tx.update(roleRef(db, doc.id), { isDefaultForInvoices: doc.id === defaultId, updatedAt: now });
    }
  }
  return defaultId;
}

/** Ο ρόλος του λογαριασμού, αν ανήκει στον κάτοχο (νέο σχήμα) — αλλιώς `null`. */
export function findInvoiceRole(roles: readonly RoleDocument[], accountId: string, ownerContactId: string): InvoiceRole | null {
  const doc = roles.find((candidate) => candidate.id === accountId);
  return doc ? invoiceRoleOf(doc, ownerContactId) : null;
}

/** Ο ρόλος που χρειάζεται απόσυρση όταν η ταυτότητα απενεργοποιείται (τυπώνεται ή είναι προεπιλογή). */
export function roleNeedingWithdrawal(roles: readonly RoleDocument[], accountId: string, ownerContactId: string): InvoiceRole | null {
  const role = findInvoiceRole(roles, accountId, ownerContactId);
  return role !== null && (role.showOnInvoices || role.isDefaultForInvoices) ? role : null;
}

/** Απόσυρση από τα τιμολόγια — ο λογαριασμός επιστρέφει (αν επανενεργοποιηθεί) **χωρίς** να τυπώνεται (αντι-BEC). */
export function withdrawnRole(role: InvoiceRole): InvoiceRoleChange {
  return { next: { ...role, showOnInvoices: false, isDefaultForInvoices: false }, requestDefault: false, avoidDefault: true };
}
