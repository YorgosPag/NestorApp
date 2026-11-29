/**
 * ADR-895 Α7 · ADR-922 §3.12 — το έναυσμα της εισαγωγής: φιλτράρει το όνομα, ρωτά «τρέχουσα;» και παραδίδει στο ΕΝΑ
 * σώμα (`renderDxfThumbnail`) τον κάδο ΤΟΥ πρωτοτύπου (`object.bucket`) — ποτέ πάντα τον κανονικό. Αλλιώς ένα
 * πρωτότυπο στην ΕΕ θα γεννούσε μικρογραφία στις ΗΠΑ (Ρ6 της ADR-895 §2.3).
 */

jest.mock('firebase-functions/v1', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
  runWith: () => ({ storage: { object: () => ({ onFinalize: (f: unknown) => f }) } }),
}));

const getSpy = jest.fn();
jest.mock('firebase-admin', () => ({
  firestore: () => ({ collection: () => ({ doc: () => ({ get: () => getSpy() }) }) }),
  storage: () => ({ bucket: () => ({ name: 'default-bucket' }) }),
}));

const renderSpy = jest.fn();
jest.mock('../dxf-thumbnail-render', () => ({
  renderDxfThumbnail: (...args: unknown[]) => renderSpy(...args),
}));

import { generateDxfThumbnailOnFinalize } from '../dxf-thumbnail-onfinalize';

describe('generateDxfThumbnailOnFinalize — το ΚΟΙΝΟ σώμα gen1/gen2 (ADR-895 Φ2)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    renderSpy.mockResolvedValue({ status: 'rendered' });
  });

  const euObject = (name: string) =>
    ({ bucket: 'eu-bucket', placement: 'eu-originals', name, contentType: null, size: null, generation: null, metadata: {} }) as const;

  it('🔴 αντικείμενο ΕΕ ⇒ το σώμα παίρνει τον κάδο ΕΕ ως κάδο του πρωτοτύπου, και την εγγραφή', async () => {
    const record = { storagePath: 'companies/c1/files/file_1.dxf' };
    getSpy.mockResolvedValue({ exists: true, data: () => record });

    await generateDxfThumbnailOnFinalize(euObject('companies/c1/files/file_1.dxf.processed.json'));

    expect(renderSpy).toHaveBeenCalledWith({ fileId: 'file_1', record, originalBucketName: 'eu-bucket' });
  });

  it('όχι `.dxf.processed.json` ⇒ τίποτα', async () => {
    await generateDxfThumbnailOnFinalize(euObject('companies/c1/files/file_1.dxf'));
    expect(getSpy).not.toHaveBeenCalled();
    expect(renderSpy).not.toHaveBeenCalled();
  });

  it('μικρογραφία τρέχουσα (ανέγγιχτο σχέδιο) ⇒ καμία απόδοση (idempotent)', async () => {
    getSpy.mockResolvedValue({ exists: true, data: () => ({ thumbnailUrl: 'https://x' }) });
    await generateDxfThumbnailOnFinalize(euObject('companies/c1/files/file_1.dxf.processed.json'));
    expect(renderSpy).not.toHaveBeenCalled();
  });

  it('σφάλμα απόδοσης ⇒ καταγράφεται, δεν πετά (το finalize δεν ξαναδοκιμάζει)', async () => {
    getSpy.mockResolvedValue({ exists: true, data: () => ({}) });
    renderSpy.mockRejectedValue(new Error('boom'));
    await expect(
      generateDxfThumbnailOnFinalize(euObject('companies/c1/files/file_1.dxf.processed.json')),
    ).resolves.toBeUndefined();
  });
});
