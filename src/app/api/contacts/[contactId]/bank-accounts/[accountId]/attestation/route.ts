/**
 * =============================================================================
 * POST   /api/contacts/[contactId]/bank-accounts/[accountId]/attestation — Ανέβασμα βεβαίωσης τράπεζας (multipart)
 * DELETE /api/contacts/[contactId]/bank-accounts/[accountId]/attestation — Απόσυρση βεβαίωσης (αρχειοθέτηση αρχείου)
 * =============================================================================
 *
 * Ο ΙΔΙΟΣ πυρήνας με το Λογιστικό (`bank-account-attestation-routes.server`) — αλλάζει μόνο ο κάτοχος: η επαφή της
 * διαδρομής, που ελέγχεται ότι ανήκει στον χώρο του καλούντα (ξένη ≡ ανύπαρκτη, 404). Αρνήσεις με `errorCode` = όνομα
 * της άρνησης του τομέα (ίδιος πίνακας μετάφρασης με το Λογιστικό).
 *
 * Auth: withAuth + ταβάνι `ADMINISTRATIVE_ROLES` · Rate: heavy (ανέβασμα) / sensitive (απόσυρση)
 *
 * @module api/contacts/[contactId]/bank-accounts/[accountId]/attestation
 * @enterprise ADR-963 §4.10 · ADR-603 Route-Handler Factory · ADR-742 §7octies
 */

import 'server-only';

import { defineRoute } from '@/lib/api/define-route';
import {
  uploadAttestationResponse, withdrawAttestationResponse,
} from '@/server/banking/bank-account-attestation-routes.server';
import { BANK_ACCOUNT_VERIFICATION_POLICY } from '@/server/banking/bank-account-verification-policy';
import { withBankAccountErrors } from '@/app/api/accounting/bank-accounts/bank-account-schemas';

export const POST = defineRoute({
  rateLimit: 'heavy',
  auth: BANK_ACCOUNT_VERIFICATION_POLICY,
  fallbackError: 'Failed to upload bank account attestation',
  handler: async ({ auth, req, params }) => withBankAccountErrors(() =>
    uploadAttestationResponse(auth, req, { kind: 'contact', contactId: params.contactId }, params.accountId)),
});

export const DELETE = defineRoute({
  rateLimit: 'sensitive',
  auth: BANK_ACCOUNT_VERIFICATION_POLICY,
  fallbackError: 'Failed to withdraw bank account attestation',
  handler: async ({ auth, params }) => withBankAccountErrors(() =>
    withdrawAttestationResponse(auth, { kind: 'contact', contactId: params.contactId }, params.accountId)),
});
