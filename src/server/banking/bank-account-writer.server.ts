import 'server-only';

/**
 * @fileoverview Ο ΕΝΑΣ γραφέας της ταυτότητας τραπεζικού λογαριασμού — `contacts/{id}/bank_accounts/{bacc_…}`
 * @description Κάθε πράξη (δημιουργία · αλλαγή · ορισμός κύριου · απενεργοποίηση · επανενεργοποίηση) = **μία**
 *   `runTransaction` που διαβάζει την επαφή (έλεγχος μισθωτή) **και** όλους τους λογαριασμούς του κατόχου, κρίνει
 *   τις αναλλοίωτες (`bank-account-invariants`) πάνω σε αυτό που μόλις διάβασε, και γράφει μόνο τις διαφορές.
 *   Το μοντέλο του Odoo `res.partner.bank`: η ταυτότητα ζει στον κάτοχο· ο λογιστικός ρόλος αλλού (ADR-963 §4.1).
 *
 *   Γιατί συναλλαγή (και όχι read-then-write): δύο ταυτόχρονα «νέος λογαριασμός με το ίδιο IBAN» ή «κάνε κύριο»
 *   περνούσαν και τα δύο τον έλεγχο — η συναλλαγή του Firestore ξανατρέχει όποιον διάβασε κάτι που άλλαξε.
 *
 *   Απενεργοποίηση ⇒ **στην ίδια συναλλαγή** ο λογαριασμός παύει να τυπώνεται στα τιμολόγια και η προεπιλογή
 *   ξαναλύνεται (ADR-963 §4.2) — από όποια οθόνη κι αν ήρθε η πράξη.
 *
 *   Τα στάδια (`bank-account-identity-tx`) τα μοιράζεται με τον γραφέα του ρόλου του Λογιστικού· δεύτερος γραφέας
 *   ταυτότητας δεν υπάρχει. Αρνήσεις = `DomainRefusal` (`bank-account-errors`). Κανένα IBAN σε log.
 *
 * @module server/banking/bank-account-writer
 * @see ADR-963 §4.2 · ADR-742 §7octies (ξένη ≡ ανύπαρκτη)
 */

import type { Firestore, Transaction } from 'firebase-admin/firestore';

import { getAdminFirestore } from '@/lib/firebaseAdmin';
import { nowISO } from '@/lib/date-local';
import { createModuleLogger } from '@/lib/telemetry';
import type { BankAccountInput, BankAccountUpdate } from '@/types/contacts/banking';

import {
  stageCreateBankAccount, stageUpdateBankAccount,
  type BankAccountOwnerScope, type CreateBankAccountOptions, type StagedIdentityWrite,
} from './bank-account-identity-tx.server';
import { readRoleDocumentsInTx, roleNeedingWithdrawal, withdrawnRole, writeInvoiceRole } from './bank-account-invoice-role.server';

export type { BankAccountOwnerScope, CreateBankAccountOptions } from './bank-account-identity-tx.server';

const logger = createModuleLogger('BankAccountWriter');

/** Το αποτέλεσμα κάθε πράξης — ο λογαριασμός και ποιος είναι ο κύριος του κατόχου μετά από αυτήν. */
export interface BankAccountWriteResult {
  readonly accountId: string;
  readonly primaryAccountId: string | null;
}

/** Νέος λογαριασμός στον κάτοχο. Ο πρώτος ενεργός γίνεται κύριος αυτόματα (ποτέ μηδέν κύριοι). */
export async function createBankAccount(
  scope: BankAccountOwnerScope, input: BankAccountInput, options: CreateBankAccountOptions,
): Promise<BankAccountWriteResult> {
  const db = getAdminFirestore();
  const staged = await db.runTransaction(async (tx) => {
    const stage = await stageCreateBankAccount(db, tx, scope, input, options);
    stage.commit();
    return stage;
  });
  logger.info('Bank account created', { contactId: scope.contactId, accountId: staged.accountId, primaryAccountId: staged.primaryAccountId });
  return { accountId: staged.accountId, primaryAccountId: staged.primaryAccountId };
}

/**
 * Απενεργοποίηση ⇒ ο ρόλος τιμολόγησης του λογαριασμού (αν τυπώνεται) αποσύρεται **στην ίδια συναλλαγή**. Οι
 * αναγνώσεις του ρόλου γίνονται πριν από κάθε γραφή· χωρίς απενεργοποίηση, καμία ανάγνωση.
 */
async function withdrawFromInvoicesIfDeactivated(
  db: Firestore, tx: Transaction, scope: BankAccountOwnerScope, stage: StagedIdentityWrite,
): Promise<(() => void) | null> {
  const after = stage.after.find((record) => record.id === stage.accountId);
  if (stage.before === null || !stage.before.isActive || after?.isActive !== false) return null;
  const roles = await readRoleDocumentsInTx(db, tx, scope.companyId);
  const role = roleNeedingWithdrawal(roles, stage.accountId, scope.contactId);
  if (role === null) return null;
  const context = { ownerContactId: scope.contactId, identities: stage.after, roles };
  return () => { writeInvoiceRole(db, tx, context, withdrawnRole(role), nowISO()); };
}

/** Μερική αλλαγή λογαριασμού. Το IBAN δεν αλλάζει· ίδιο IBAN στο σώμα ⇒ δεκτό ως «καμία αλλαγή». */
export async function updateBankAccount(
  scope: BankAccountOwnerScope, accountId: string, updates: BankAccountUpdate,
): Promise<BankAccountWriteResult> {
  const db = getAdminFirestore();
  const primaryAccountId = await db.runTransaction(async (tx) => {
    const stage = await stageUpdateBankAccount(db, tx, scope, accountId, updates);
    const withdraw = await withdrawFromInvoicesIfDeactivated(db, tx, scope, stage);
    stage.commit();
    withdraw?.();
    return stage.primaryAccountId;
  });
  logger.info('Bank account updated', { contactId: scope.contactId, accountId, primaryAccountId });
  return { accountId, primaryAccountId };
}

/** Ορισμός κύριου — ενεργός μόνο· οι υπόλοιποι χάνουν τη σημαία στην ίδια συναλλαγή. */
export function setPrimaryBankAccount(scope: BankAccountOwnerScope, accountId: string): Promise<BankAccountWriteResult> {
  return updateBankAccount(scope, accountId, { isPrimary: true });
}

/** Απενεργοποίηση — ποτέ οριστική διαγραφή (τιμολόγια/κινήσεις κρατούν το id· ADR-963 §4.5). */
export function deactivateBankAccount(scope: BankAccountOwnerScope, accountId: string): Promise<BankAccountWriteResult> {
  return updateBankAccount(scope, accountId, { isActive: false });
}

/** Επανενεργοποίηση — ο λογαριασμός επιστρέφει **χωρίς** να τυπώνεται (ο ρόλος αποσύρθηκε στην απενεργοποίηση). */
export function reactivateBankAccount(scope: BankAccountOwnerScope, accountId: string): Promise<BankAccountWriteResult> {
  return updateBankAccount(scope, accountId, { isActive: true });
}

/** Για τον γραφέα του ρόλου του Λογιστικού: ίδια στάδια, ίδια απόσυρση, μέσα στη δική του συναλλαγή. */
export { stageCreateBankAccount, stageUpdateBankAccount, withdrawFromInvoicesIfDeactivated };
