/**
 * @jest-environment node
 *
 * ADR-963 §4.10 — **η εγγραφή που γεννιέται `ready` ΔΕΝ γράφει URL που ο proxy θα αρνιόταν.**
 *
 * Μεταλλάξεις που πρέπει να πιάσει:
 * - Γ1: ο γραφέας ξαναγράφει `downloadUrl` σε διαδρομή `server-only` (βεβαίωση τράπεζας) ⇒ η εγγραφή κουβαλά διεύθυνση
 *   που απαντά πάντα 403 — ψέμα στη βάση, και πρόσκληση σε κάθε αναγνώστη να τη δείξει.
 * - Γ2: ο γραφέας κόβει το `downloadUrl` **παντού** ⇒ κάθε αντίγραφο παράδοσης / αντίτυπο Πρωτοκόλλου χάνει τη διεύθυνσή του.
 * ⚠️ «Ποια διαδρομή είναι `server-only`» φυλάγεται στον κριτή (`storage-path-custody.test`) και στον αναγνώστη
 *    (`file-display-url.test` Σ2) — εδώ μόνο ότι ο γραφέας **τον ρωτά**.
 */

jest.mock('@/lib/firebaseAdmin', () => ({
  FieldValue: { serverTimestamp: () => 'SERVER_TIMESTAMP' },
}));

import { buildPendingFileRecordData } from '@/services/file-record/file-record-core';
import { buildProxyUrl } from '@/lib/storage/storage-object-url';
import { SERVER_FILE_LABELS } from '@/services/upload/utils/file-display-labels.server';

import { readyFileRecordData } from '../ready-file-record.server';

const FACTS = { sizeBytes: 1024, placement: 'eu-originals', hash: 'abc123' } as const;

function builtFor(entityType: string, entityId: string) {
  return buildPendingFileRecordData({
    labels: SERVER_FILE_LABELS,
    companyId: 'comp_1',
    createdBy: 'uid_1',
    entityType,
    entityId,
    domain: 'financial',
    category: 'documents',
    originalFilename: 'bank-attestation.pdf',
    contentType: 'application/pdf',
    storagePlacement: 'eu-originals',
  });
}

describe('readyFileRecordData — URL μόνο όπου ο proxy σερβίρει', () => {
  test('🔴 Γ1 βεβαίωση τράπεζας (`bank_account`) ⇒ ΚΑΝΕΝΑ `downloadUrl`· όλα τα άλλα πεδία του ready κανονικά', () => {
    const built = builtFor('bank_account', 'bacc_1');
    expect(built.storagePath).toContain('/entities/bank_account/');
    const data = readyFileRecordData(built, FACTS);
    expect(data).not.toHaveProperty('downloadUrl');
    expect(data).toMatchObject({ status: 'ready', sizeBytes: 1024, hash: 'abc123', createdAt: 'SERVER_TIMESTAMP' });
  });

  test('🔴 Γ2 κάθε άλλη εταιρική διαδρομή ⇒ το proxy URL του ΕΝΟΣ γραφέα, με τη θέση bytes', () => {
    const built = builtFor('contact', 'cont_1');
    expect(readyFileRecordData(built, FACTS).downloadUrl).toBe(buildProxyUrl(built.storagePath, 'eu-originals'));
  });
});
