/**
 * =============================================================================
 * GET  /api/accounting/bank-accounts/[id]/removal — Τι θα γινόταν αν διαγραφόταν (προεπισκόπηση)
 * POST /api/accounting/bank-accounts/[id]/removal — Διαγραφή λογαριασμού { confirmationDigits }
 * =============================================================================
 *
 * Ρήμα-ενέργεια (όπως `…/reactivate`): το `DELETE` του `[id]` σημαίνει ήδη **απενεργοποίηση** και μένει ως έχει.
 * Μόνο **ανενεργός** και όχι προεπιλογή. Χωρίς αναφορές (παραστατικά · κινήσεις · εισαγωγές) ⇒ οριστική διαγραφή
 * (ταυτότητα στην επαφή + ρόλος)· με αναφορές ⇒ αρχειοθέτηση (`archivedAt`). Ο server ξαναελέγχει τα 4 ψηφία.
 * Ξένος / ανύπαρκτος / ήδη αρχειοθετημένος ⇒ 404. Ίχνος στο Ιστορικό της επαφής του χώρου.
 *
 * Auth: withAuth + ταβάνι `ADMINISTRATIVE_ROLES` (διαχειριστές εταιρείας) · Rate: sensitive
 *
 * @module api/accounting/bank-accounts/[id]/removal
 * @enterprise ADR-963 §4.5.1 · ADR-603 Route-Handler Factory · ADR-801 §2.11
 */

import 'server-only';

import { z } from 'zod';

import { defineRoute, ok } from '@/lib/api/define-route';
import type { BankAccountRemovalPreview, BankAccountRemovalResult } from '@/config/banking/bank-account-removal';
import { BANK_ACCOUNT_REMOVAL_POLICY } from '@/server/banking/bank-account-removal-policy';
import { previewCompanyBankAccountRemoval, removeCompanyBankAccount } from '@/server/banking/bank-account-removal.server';
import { withBankAccountErrors } from '../../bank-account-schemas';

const RemoveBankAccountSchema = z.object({
  confirmationDigits: z.string().trim().min(1).max(8),
}).strict();

export const GET = defineRoute({
  rateLimit: 'sensitive',
  auth: BANK_ACCOUNT_REMOVAL_POLICY,
  fallbackError: 'Failed to check bank account removal',
  handler: async ({ auth, params }) => {
    const preview = await withBankAccountErrors(() => previewCompanyBankAccountRemoval(auth.companyId, params.id));
    return ok<BankAccountRemovalPreview>(preview);
  },
});

export const POST = defineRoute({
  rateLimit: 'sensitive',
  auth: BANK_ACCOUNT_REMOVAL_POLICY,
  schema: RemoveBankAccountSchema,
  fallbackError: 'Failed to remove bank account',
  handler: async ({ auth, body, params }) => {
    const actor = { companyId: auth.companyId, performedBy: auth.uid, performedByName: null };
    const result = await withBankAccountErrors(() => removeCompanyBankAccount(actor, params.id, body.confirmationDigits));
    return ok<BankAccountRemovalResult>(result);
  },
});
