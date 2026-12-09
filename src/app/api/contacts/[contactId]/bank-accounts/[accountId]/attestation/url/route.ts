/**
 * =============================================================================
 * GET /api/contacts/[contactId]/bank-accounts/[accountId]/attestation/url — Βραχύβιος σύνδεσμος της βεβαίωσης
 * =============================================================================
 *
 * 15′, ουδέτερο όνομα λήψης, ίχνος `document_accessed` στην επαφή **πριν** δοθεί ο σύνδεσμος. Ποτέ μόνιμο
 * `downloadUrl`. Ξένη επαφή · καμία βεβαίωση ⇒ 404 · βλάβη υπογραφής ⇒ 503.
 *
 * Auth: withAuth + ταβάνι `ADMINISTRATIVE_ROLES` · Rate: sensitive
 *
 * @module api/contacts/[contactId]/bank-accounts/[accountId]/attestation/url
 * @enterprise ADR-963 §4.10 · ADR-862 Φ0 Β8 (βραχύβιο URL)
 */

import 'server-only';

import { defineRoute } from '@/lib/api/define-route';
import { bankAccountAttestationUrl } from '@/server/banking/bank-account-attestation.server';
import { attestationActorOf, attestationUrlResponse } from '@/server/banking/bank-account-attestation-http.server';
import { BANK_ACCOUNT_VERIFICATION_POLICY } from '@/server/banking/bank-account-verification-policy';
import { withBankAccountErrors } from '@/app/api/accounting/bank-accounts/bank-account-schemas';

export const GET = defineRoute({
  rateLimit: 'sensitive',
  auth: BANK_ACCOUNT_VERIFICATION_POLICY,
  fallbackError: 'Failed to open bank account attestation',
  handler: async ({ auth, params }) => {
    const owner = { kind: 'contact', contactId: params.contactId } as const;
    const signed = await withBankAccountErrors(() => bankAccountAttestationUrl(attestationActorOf(auth), owner, params.accountId));
    return attestationUrlResponse(signed);
  },
});
