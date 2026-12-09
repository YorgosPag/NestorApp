/**
 * =============================================================================
 * POST   /api/accounting/bank-accounts/[id]/attestation — Ανέβασμα βεβαίωσης τράπεζας (multipart: file · issuedOn)
 * DELETE /api/accounting/bank-accounts/[id]/attestation — Απόσυρση βεβαίωσης (το αρχείο αρχειοθετείται)
 * =============================================================================
 *
 * Λογαριασμός του χώρου (κάτοχος = η επαφή του χώρου). Ο τύπος κρίνεται στα **bytes** (PDF/JPG/PNG, ≤ 10 MB)· η
 * βεβαίωση είναι τεκμήριο, ποτέ «επιβεβαιωμένος». Αντικατάσταση ⇒ η παλιά αρχειοθετείται. Ξένος / ανύπαρκτος /
 * αρχειοθετημένος ⇒ 404. Ίχνος στο Ιστορικό της επαφής του χώρου (IBAN μασκαρισμένο). Τα σώματα είναι κοινά με τις
 * Επαφές (`bank-account-attestation-routes.server`)· εδώ δηλώνονται μόνο ρυθμός, πόρτα και κάτοχος.
 *
 * Auth: withAuth + ταβάνι `ADMINISTRATIVE_ROLES` · Rate: heavy (ανέβασμα) / sensitive (απόσυρση)
 *
 * @module api/accounting/bank-accounts/[id]/attestation
 * @enterprise ADR-963 §4.10 · ADR-603 Route-Handler Factory · ADR-801 §2.11
 */

import 'server-only';

import { defineRoute } from '@/lib/api/define-route';
import {
  uploadAttestationResponse, withdrawAttestationResponse,
} from '@/server/banking/bank-account-attestation-routes.server';
import { BANK_ACCOUNT_VERIFICATION_POLICY } from '@/server/banking/bank-account-verification-policy';
import { withBankAccountErrors } from '../../bank-account-schemas';

const COMPANY_OWNER = { kind: 'company' } as const;

export const POST = defineRoute({
  rateLimit: 'heavy',
  auth: BANK_ACCOUNT_VERIFICATION_POLICY,
  fallbackError: 'Failed to upload bank account attestation',
  handler: async ({ auth, req, params }) =>
    withBankAccountErrors(() => uploadAttestationResponse(auth, req, COMPANY_OWNER, params.id)),
});

export const DELETE = defineRoute({
  rateLimit: 'sensitive',
  auth: BANK_ACCOUNT_VERIFICATION_POLICY,
  fallbackError: 'Failed to withdraw bank account attestation',
  handler: async ({ auth, params }) =>
    withBankAccountErrors(() => withdrawAttestationResponse(auth, COMPANY_OWNER, params.id)),
});
