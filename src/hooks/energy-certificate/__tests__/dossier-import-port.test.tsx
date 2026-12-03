/**
 * ADR-777 §8.94.11 — **η θύρα ΠΕΑ του φακέλου**: ανέβασμα στον φάκελο (που γεννιέται, αν χρειαστεί, ΠΡΙΝ το αρχείο) και
 * ανάγνωση με το ΠΕΑ **της φόρμας** ως «τρέχον».
 *
 * | Μετάλλαξη | Αποτέλεσμα |
 * |---|---|
 * | η γέννηση μετά το ανέβασμα (ή καθόλου) | Θ1 ⇒ 🔴 (αρχείο σε φάκελο που δεν υπάρχει) |
 * | το `subject` διαβάζεται στην απόδοση, όχι στην ανάγνωση | Θ4 ⇒ 🔴 |
 * | η θύρα δείχνει στη διαδρομή της αγγελίας | Θ4 ⇒ 🔴 |
 */

import { act, renderHook } from '@testing-library/react';

import { ENTITY_TYPES } from '@/config/domain-constants';
import { UNDECLARED_ENERGY_CERTIFICATE } from '@/lib/energy-certificate/energy-certificate';
import type { EnergyCertificateImportSubject } from '@/lib/energy-certificate/pea-import-outcome';
import type { FormDossier } from '@/hooks/owner-property/usePropertyDossierBirth';

const calls: string[] = [];
const birth = jest.fn<Promise<{ kind: string }>, unknown[]>();
const upload = jest.fn<Promise<{ fileId: string }>, [Record<string, unknown>, File]>();
const post = jest.fn<Promise<unknown>, [string, Record<string, unknown>]>();

jest.mock('@/services/property-dossier/property-dossier.service', () => ({
  createPropertyDossierRequest: (...args: unknown[]) => {
    calls.push('birth');
    return birth(...args);
  },
}));
jest.mock('@/services/filesystem/file-mutation-gateway', () => ({ validateCustodyUploadAuth: async () => undefined }));
jest.mock('@/services/filesystem/upload-entity-file', () => ({
  uploadEntityFile: (target: Record<string, unknown>, file: File) => {
    calls.push('upload');
    return upload(target, file);
  },
}));
jest.mock('@/config/upload-entry-points/energy-certificate-slot', () => ({
  energyCertificateSlot: () => ({ domain: 'legal', category: 'documents', purpose: 'energy-certificate' }),
}));
jest.mock('@/lib/api/enterprise-api-client', () => ({
  apiClient: { post: (url: string, body: Record<string, unknown>) => post(url, body) },
}));
jest.mock('@/auth/hooks/useAuth', () => ({ useAuth: () => ({ user: null }) }));
jest.mock('@/hooks/useCompanyId', () => ({ useCompanyId: () => null }));

/* eslint-disable @typescript-eslint/no-require-imports */
const { usePropertyDossierImportPort } = require('../useEnergyCertificateImportPorts') as
  typeof import('../useEnergyCertificateImportPorts');
const { useEnergyCertificateImport } = require('../useEnergyCertificateImport') as
  typeof import('../useEnergyCertificateImport');
/* eslint-enable @typescript-eslint/no-require-imports */

const DOSSIER: FormDossier = {
  id: 'pdos_3f1c2d90-4a8b-4c77-9e21-5b6d7a8f0c13',
  userId: 'user-1',
  label: 'Διαμέρισμα στην Καλαμαριά',
  labelSource: 'listing',
  type: 'apartment',
  existsOnServer: false,
};
const PDF = new File(['%PDF'], 'pea.pdf', { type: 'application/pdf' });

function portWith(dossier: FormDossier, subject: () => EnergyCertificateImportSubject) {
  return renderHook(() => usePropertyDossierImportPort(dossier, subject)).result.current;
}

beforeEach(() => {
  calls.length = 0;
  birth.mockReset().mockResolvedValue({ kind: 'saved' });
  upload.mockReset().mockResolvedValue({ fileId: 'file_pea_1' });
  post.mockReset().mockResolvedValue({ proposal: { fileId: 'file_pea_1' } });
});

const SUBJECT = (): EnergyCertificateImportSubject => ({ current: UNDECLARED_ENERGY_CERTIFICATE, areaSqm: null });

describe('Θ — η θύρα του φακέλου', () => {
  it('Θ1 — 🔴 δημιουργία: ο φάκελος γεννιέται ΠΡΙΝ το αρχείο, και το αρχείο πάει ΣΤΟΝ φάκελο', async () => {
    const port = portWith(DOSSIER, SUBJECT);

    await expect(port?.upload(PDF)).resolves.toBe('file_pea_1');

    expect(calls).toEqual(['birth', 'upload']);
    expect(birth).toHaveBeenCalledWith(DOSSIER.id, { label: DOSSIER.label, type: 'apartment' }, 'listing');
    expect(upload.mock.calls[0][0]).toMatchObject({
      custody: { userId: 'user-1' },
      entityType: ENTITY_TYPES.PROPERTY_DOSSIER,
      entityId: DOSSIER.id,
      purpose: 'energy-certificate',
    });
  });

  it('Θ2 — γέννηση που απέτυχε ⇒ καμία μεταφόρτωση, αποτυχία με όνομα', async () => {
    birth.mockResolvedValue({ kind: 'failed' });
    const port = portWith(DOSSIER, SUBJECT);

    await expect(port?.upload(PDF)).rejects.toThrow('DOSSIER_BIRTH_FAILED');
    expect(upload).not.toHaveBeenCalled();
  });

  it('Θ3 — επεξεργασία (φάκελος υπάρχει) ⇒ καμία γέννηση· δεύτερο ανέβασμα ⇒ καμία δεύτερη γέννηση', async () => {
    await portWith({ ...DOSSIER, existsOnServer: true }, SUBJECT)?.upload(PDF);
    expect(birth).not.toHaveBeenCalled();

    const creating = portWith(DOSSIER, SUBJECT);
    await creating?.upload(PDF);
    await creating?.upload(PDF);
    expect(birth).toHaveBeenCalledTimes(1);
  });

  it('Θ4 — 🔴 η ανάγνωση στέλνει το ΠΕΑ ΤΗΣ ΦΟΡΜΑΣ όπως είναι ΤΗ ΣΤΙΓΜΗ της ανάγνωσης, στη διαδρομή του ΦΑΚΕΛΟΥ', async () => {
    let live: EnergyCertificateImportSubject = { current: UNDECLARED_ENERGY_CERTIFICATE, areaSqm: 70 };
    const port = portWith(DOSSIER, () => live);
    const { result } = renderHook(() => useEnergyCertificateImport(port));
    // Ο άνθρωπος αλλάζει τη φόρμα αφού πάτησε — μετρά η κατάσταση της ανάγνωσης.
    upload.mockImplementation(async () => {
      live = { current: { ...UNDECLARED_ENERGY_CERTIFICATE, class: 'D' }, areaSqm: 84 };
      return { fileId: 'file_pea_1' };
    });

    await act(() => result.current.start(PDF));

    expect(post).toHaveBeenCalledWith(
      `/api/property-dossiers/${DOSSIER.id}/energy-certificate-import`,
      { fileId: 'file_pea_1', current: { ...UNDECLARED_ENERGY_CERTIFICATE, class: 'D' }, areaSqm: 84 },
    );
  });
});
