import 'server-only';

/**
 * @fileoverview Bank Accounts Server Service — λεπτός adapter πάνω στον ΕΝΑ γραφέα ταυτότητας
 * @description Κρατά την υπογραφή `ServiceResult` που περιμένουν οι καλούντες (διαδρομές Επαφών · AI handler ·
 *   resolve/procurement), ενώ **κάθε** εγγραφή γίνεται από το `server/banking/bank-account-writer.server.ts`
 *   (μία συναλλαγή ανά πράξη, ADR-963 §4.2). Εδώ ζει μόνο η μετάφραση «άρνηση τομέα ⇒ `{ error, status }`».
 *
 *   ⚠️ Μην ξαναβάλεις λογική εδώ: οι αναλλοίωτες ζουν στον γραφέα — αλλιώς ξαναγεννιέται ο δεύτερος γραφέας
 *   που το ADR-963 έκλεισε (read-then-write διπλού IBAN, batch «κύριου» χωρίς συναλλαγή).
 *
 * @see ADR-963 §4.2 · ADR-252 · ADR-742 §7octies
 */

import { getErrorMessage } from '@/lib/error-utils';
import { isDomainRefusal, type DomainRefusalStatus } from '@/lib/errors/domain-refusal';
import { createModuleLogger } from '@/lib/telemetry';
import { bankAccountRefusalDetails } from '@/server/banking/bank-account-errors';
import {
  createBankAccount, deactivateBankAccount, setPrimaryBankAccount, updateBankAccount,
  type BankAccountOwnerScope,
} from '@/server/banking/bank-account-writer.server';
import type { BankAccountInput, BankAccountUpdate } from '@/types/contacts/banking';

const logger = createModuleLogger('BankAccountsServerService');

// ============================================================================
// TYPES
// ============================================================================

interface SuccessResult<T = void> {
  success: true;
  data: T;
}

/**
 * Άρνηση τομέα (4xx, με τον κωδικό της) ή βλάβη (500). `code` = το όνομα της άρνησης (`DuplicateBankAccountError` …),
 * ώστε ο browser να τη μεταφράσει — ΙΔΙΟ λεξιλόγιο με το Λογιστικό (ADR-963 §4.8)· απών στη βλάβη.
 */
interface ErrorResult {
  success: false;
  error: string;
  status: DomainRefusalStatus | 500;
  code?: string;
  /** Πεδία της άρνησης για το σώμα (`bankAccountRefusalDetails` — π.χ. `existingAccountId`). */
  details?: Record<string, string>;
}

export type BankAccountServiceResult<T = void> = SuccessResult<T> | ErrorResult;

// ============================================================================
// TRANSLATION
// ============================================================================

async function run<T>(
  operation: string, scope: BankAccountOwnerScope, action: () => Promise<T>,
): Promise<BankAccountServiceResult<T>> {
  try {
    return { success: true, data: await action() };
  } catch (error) {
    if (isDomainRefusal(error)) {
      const details = bankAccountRefusalDetails(error);
      return { success: false, error: error.message, status: error.httpStatus, code: error.name, ...(details && { details }) };
    }
    const message = getErrorMessage(error, `Failed to ${operation} bank account`);
    logger.error(`${operation} bank account failed`, { contactId: scope.contactId, error: message });
    return { success: false, error: message, status: 500 };
  }
}

// ============================================================================
// SERVICE
// ============================================================================

export const BankAccountsServerService = {
  /** Νέος λογαριασμός στην επαφή — `lenientIban` μόνο για ροές εξαγωγής AI. */
  addAccount(
    contactId: string,
    data: BankAccountInput,
    companyId: string,
    createdBy: string,
    options?: { lenientIban?: boolean },
  ): Promise<BankAccountServiceResult<{ accountId: string; isPrimary: boolean }>> {
    const scope = { contactId, companyId };
    return run('create', scope, async () => {
      const { accountId, primaryAccountId } =
        await createBankAccount(scope, data, { createdBy, lenientIban: options?.lenientIban });
      // ADR-963 Βήμα 8: ο κύριος ΟΠΩΣ τον αποφάσισε ο γραφέας (ο πρώτος ενεργός γίνεται κύριος αυτόματα) — ποτέ το
      // αίτημα. Το Ιστορικό έγραφε το αίτημα ⇒ «Κύριος: Όχι» για λογαριασμό που αποθηκεύτηκε κύριος (2026-12-08).
      return { accountId, isPrimary: primaryAccountId === accountId };
    });
  },

  /** Μερική αλλαγή — το IBAN δεν αλλάζει (ADR-963 §4.1). */
  async updateAccount(
    contactId: string, accountId: string, data: BankAccountUpdate, companyId: string,
  ): Promise<BankAccountServiceResult> {
    const scope = { contactId, companyId };
    return run('update', scope, async () => { await updateBankAccount(scope, accountId, data); });
  },

  /** Ορισμός κύριου λογαριασμού της επαφής. */
  async setPrimaryAccount(contactId: string, accountId: string, companyId: string): Promise<BankAccountServiceResult> {
    const scope = { contactId, companyId };
    return run('set primary', scope, async () => { await setPrimaryBankAccount(scope, accountId); });
  },

  /** Απενεργοποίηση (soft delete) — ποτέ οριστική διαγραφή. */
  async deleteAccount(contactId: string, accountId: string, companyId: string): Promise<BankAccountServiceResult> {
    const scope = { contactId, companyId };
    return run('deactivate', scope, async () => { await deactivateBankAccount(scope, accountId); });
  },
};
