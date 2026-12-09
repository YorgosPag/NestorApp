import 'server-only';

/**
 * @fileoverview Τα σώματα POST/DELETE της βεβαίωσης τράπεζας — ΚΟΙΝΑ στις διαδρομές Λογιστικού και Επαφών
 * @description Οι δύο διαδρομές (`/api/accounting/bank-accounts/[id]/attestation` ·
 *   `/api/contacts/[contactId]/bank-accounts/[accountId]/attestation`) διαφέρουν **μόνο** στον κάτοχο. Η βαθμίδα ρυθμού
 *   και η πόρτα μένουν δηλωμένες στο `route.ts` καθεμιάς (πύλη 3.78)· ο καλών τυλίγει το σώμα στο `withBankAccountErrors`,
 *   ώστε και η άρνηση του multipart να μεταφράζεται στον ίδιο πίνακα αρνήσεων.
 *
 *   Χωριστό αρχείο από το `bank-account-attestation-http.server`: εκείνο μένει ελαφρύ (χωρίς τη μηχανή της βεβαίωσης),
 *   ώστε η άγκυρά του να μη φορτώνει Firestore/OCR.
 *
 * @module server/banking/bank-account-attestation-routes
 * @see ADR-963 §4.10
 */

import type { NextRequest, NextResponse } from 'next/server';

import { ok } from '@/lib/api/define-route';
import type { AuthContext } from '@/lib/auth';

import {
  attachBankAccountAttestation, withdrawBankAccountAttestation,
  type BankAccountAttestationResult, type BankAccountAttestationWithdrawal, type BankAccountOwnerLocator,
} from './bank-account-attestation.server';
import { attestationActorOf, readAttestationUpload } from './bank-account-attestation-http.server';

/** POST — ανέβασμα βεβαίωσης για τον λογαριασμό `accountId` του `owner`. */
export async function uploadAttestationResponse(
  auth: AuthContext, req: NextRequest, owner: BankAccountOwnerLocator, accountId: string,
): Promise<NextResponse> {
  const upload = await readAttestationUpload(req);
  const result = await attachBankAccountAttestation(attestationActorOf(auth), owner, accountId, upload);
  return ok<BankAccountAttestationResult>(result);
}

/** DELETE — απόσυρση βεβαίωσης (το αρχείο αρχειοθετείται). */
export async function withdrawAttestationResponse(
  auth: AuthContext, owner: BankAccountOwnerLocator, accountId: string,
): Promise<NextResponse> {
  const result = await withdrawBankAccountAttestation(attestationActorOf(auth), owner, accountId);
  return ok<BankAccountAttestationWithdrawal>(result);
}
