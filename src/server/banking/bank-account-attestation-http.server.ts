import 'server-only';

/**
 * @fileoverview Το HTTP της βεβαίωσης τράπεζας — ΕΝΑΣ αναγνώστης multipart, ΕΝΑΣ δράστης, ΜΙΑ απάντηση συνδέσμου
 * @description Οι διαδρομές του Λογιστικού (`/api/accounting/bank-accounts/[id]/attestation…`) **και** των Επαφών
 *   (`/api/contacts/[contactId]/bank-accounts/[accountId]/attestation…`) διαφέρουν **μόνο** στον κάτοχο· η βαθμίδα
 *   ρυθμού και η πόρτα δηλώνονται στο `route.ts` καθεμιάς (πύλη 3.78), το σώμα ζει εδώ.
 *
 *   Το όριο μεγέθους κρίνεται **πριν** διαβαστούν τα bytes (`Blob.size`) και ξανά στα bytes (`judgeAttestationBytes`):
 *   ο τύπος κρίνεται **μόνο** στα bytes.
 *
 * @module server/banking/bank-account-attestation-http
 * @see ADR-963 §4.10
 */

import type { NextRequest, NextResponse } from 'next/server';

import { BANK_ATTESTATION_FORM_FIELDS } from '@/config/banking/bank-account-verification';
import { FILE_TYPE_CONFIG } from '@/config/file-upload-config';
import { badRequest, httpError, notFound, ok } from '@/lib/api/define-route';
import type { AuthContext } from '@/lib/auth';
import type { FileRecordSignedUrl } from '@/server/files/file-record-signed-url';

import type { AttestationUpload } from './bank-account-attestation.server';
import { AttestationFileRejectedError } from './bank-account-errors';
import type { BankAccountHistoryActor } from './bank-account-history.server';

/** Ποιος κάνει την πράξη — για το Ιστορικό της επαφής-κατόχου. */
export function attestationActorOf(auth: AuthContext): BankAccountHistoryActor {
  return { companyId: auth.companyId, performedBy: auth.uid, performedByName: auth.email };
}

/** Το multipart του ανεβάσματος: `file` (αρχείο) + `issuedOn` (`YYYY-MM-DD`). Λείπει κάτι ⇒ 400. */
export async function readAttestationUpload(req: NextRequest): Promise<AttestationUpload> {
  const form = await req.formData().catch(() => null);
  const file = form?.get(BANK_ATTESTATION_FORM_FIELDS.file);
  const issuedOn = form?.get(BANK_ATTESTATION_FORM_FIELDS.issuedOn);
  if (!(file instanceof Blob)) badRequest('file is required');
  if (typeof issuedOn !== 'string' || issuedOn.trim() === '') badRequest('issuedOn is required');
  if (file.size > FILE_TYPE_CONFIG['bank-attestation'].maxSize) throw new AttestationFileRejectedError('too-large');
  return { bytes: new Uint8Array(await file.arrayBuffer()), issuedOn: issuedOn.trim() };
}

/** Η απάντηση του συνδέσμου: 200 `{ url }` · 404 (καμία βεβαίωση / ξένη) · 503 («δεν μπόρεσα», ποτέ «δεν υπάρχει»). */
export function attestationUrlResponse(signed: FileRecordSignedUrl): NextResponse {
  if ('url' in signed) return ok<{ readonly url: string }>({ url: signed.url });
  if (signed.error === 'NOT_FOUND') notFound('Bank account attestation not found');
  return httpError(503, 'Bank account attestation is unavailable');
}
