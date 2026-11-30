/**
 * @jest-environment node
 *
 * ADR-900 §3.8.3 — άγκυρα του **ανεβάσματος με ταυτότητα από το περιεχόμενο**: ίδια bytes στην ίδια οντότητα ⇒ ΕΝΑ
 * αρχείο. Ο πίνακας του `content-addressed-upload.ts`, γραμμή προς γραμμή, πάνω σε ΜΙΑ ανάγνωση κατά ταυτότητα.
 */

const getById = jest.fn();
jest.mock('@/services/firestore/firestore-query.service', () => ({
  firestoreQueryService: { getById: (...args: unknown[]) => getById(...args) },
}));

const SHA = 'a'.repeat(64);
jest.mock('@/lib/hash/sha256', () => ({ sha256Hex: async () => SHA }));

const uploadEntityFile = jest.fn();
const transferAndFinalizeEntityFile = jest.fn();
jest.mock('@/services/filesystem/upload-entity-file', () => ({
  uploadEntityFile: (...args: unknown[]) => uploadEntityFile(...args),
  transferAndFinalizeEntityFile: (...args: unknown[]) => transferAndFinalizeEntityFile(...args),
}));

import { contentAddressedFileId, uploadEntityFileOnce } from '@/services/filesystem/content-addressed-upload';
import type { EntityFileUploadSpec } from '@/services/filesystem/upload-entity-file';

const SPEC = {
  custody: { userId: 'user_a' },
  entityType: 'property_dossier',
  entityId: 'pdos_a',
  domain: 'legal',
  category: 'documents',
  createdBy: 'user_a',
} as EntityFileUploadSpec;

const PKA = new File(['%PDF-synthetic'], 'pka.pdf', { type: 'application/pdf' });
const ADDRESSED = contentAddressedFileId('property_dossier', 'pdos_a', SHA);

function stored(data: Record<string, unknown> | null): void {
  getById.mockResolvedValue(data);
}

beforeEach(() => {
  getById.mockReset();
  uploadEntityFile.mockReset().mockImplementation(async (spec: { fileId?: string }) => ({ fileId: spec.fileId ?? 'file_random', displayName: 'pka' }));
  transferAndFinalizeEntityFile.mockReset().mockResolvedValue(undefined);
});

describe('contentAddressedFileId — η ταυτότητα ΕΙΝΑΙ το αποτύπωμα', () => {
  it('ντετερμινιστική: ίδια είσοδος ⇒ ίδια ταυτότητα', () => {
    expect(contentAddressedFileId('property_dossier', 'pdos_a', SHA)).toBe(ADDRESSED);
  });

  it('🔑 η ίδια φωτογραφία σε ΑΛΛΗ οντότητα είναι ΑΛΛΟ αρχείο', () => {
    expect(contentAddressedFileId('property_dossier', 'pdos_b', SHA)).not.toBe(ADDRESSED);
  });
});

describe('uploadEntityFileOnce', () => {
  it('🔴 ΤΟ ΠΕΡΙΣΤΑΤΙΚΟ: ζωντανό αρχείο ⇒ επαναχρησιμοποίηση, ΜΗΔΕΝ bytes', async () => {
    stored({ status: 'ready', isDeleted: false });
    expect(await uploadEntityFileOnce(SPEC, PKA)).toEqual({ fileId: ADDRESSED, sha256: SHA, reused: true });
    expect(uploadEntityFile).not.toHaveBeenCalled();
    expect(transferAndFinalizeEntityFile).not.toHaveBeenCalled();
  });

  it('η ανάγνωση γίνεται στη συλλογή του ΚΑΤΟΧΟΥ, κατά ταυτότητα, από το SSoT ερωτημάτων', async () => {
    stored(null);
    await uploadEntityFileOnce(SPEC, PKA);
    expect(getById).toHaveBeenCalledWith('FILES_PERSONAL', ADDRESSED);
  });

  it('🔴 ΜΕΤΡΗΜΕΝΟ ΖΩΝΤΑΝΑ: άρνηση κανόνα σε ανύπαρκτο έγγραφο ⇒ απόν ⇒ ανέβασμα στην ταυτότητα του περιεχομένου', async () => {
    getById.mockRejectedValue(Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' }));
    expect(await uploadEntityFileOnce(SPEC, PKA)).toEqual({ fileId: ADDRESSED, sha256: SHA, reused: false });
    expect(uploadEntityFile).toHaveBeenCalledWith({ ...SPEC, fileId: ADDRESSED }, PKA);
  });

  it('άλλο σφάλμα (δίκτυο) ⇒ ΔΕΝ μεταφράζεται σε «απόν» — ρίχνεται', async () => {
    getById.mockRejectedValue(Object.assign(new Error('offline'), { code: 'unavailable' }));
    await expect(uploadEntityFileOnce(SPEC, PKA)).rejects.toThrow('offline');
    expect(uploadEntityFile).not.toHaveBeenCalled();
  });

  it('τίποτα ⇒ ανέβασμα ΣΤΗΝ ταυτότητα του περιεχομένου', async () => {
    stored(null);
    expect(await uploadEntityFileOnce(SPEC, PKA)).toEqual({ fileId: ADDRESSED, sha256: SHA, reused: false });
    expect(uploadEntityFile).toHaveBeenCalledWith({ ...SPEC, fileId: ADDRESSED }, PKA);
  });

  it('κομμένο ανέβασμα (`pending`) ⇒ συνέχιση στην ΙΔΙΑ διαδρομή', async () => {
    stored({ status: 'pending', isDeleted: false, storagePath: 'people/user_a/x/pka.pdf' });
    expect(await uploadEntityFileOnce(SPEC, PKA)).toEqual({ fileId: ADDRESSED, sha256: SHA, reused: false });
    expect(transferAndFinalizeEntityFile).toHaveBeenCalledWith(
      expect.objectContaining({ fileId: ADDRESSED, storagePath: 'people/user_a/x/pka.pdf', custody: SPEC.custody }),
      PKA,
    );
    expect(uploadEntityFile).not.toHaveBeenCalled();
  });

  it.each([
    ['στον κάδο', { status: 'ready', isDeleted: true }],
    ['αποτυχημένο', { status: 'failed', isDeleted: false }],
  ])('🔴 %s ⇒ νέο αρχείο με ΤΥΧΑΙΑ ταυτότητα — ποτέ σιωπηλή επαναφορά', async (_label, data) => {
    stored(data);
    expect(await uploadEntityFileOnce(SPEC, PKA)).toEqual({ fileId: 'file_random', sha256: SHA, reused: false });
    expect(uploadEntityFile).toHaveBeenCalledWith(SPEC, PKA);
  });
});
