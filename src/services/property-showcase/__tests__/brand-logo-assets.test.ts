/**
 * @jest-environment node
 *
 * ADR-951 §4.11 — **το λογότυπο του χώρου στο PDF βιτρίνας**: bytes αποδεδειγμένα, ποτέ fetch URL.
 *
 * | # | Άγκυρα | Μετάλλαξη που τη ρίχνει |
 * |---|---|---|
 * | Π1 | `logoFileId` ⇒ τα bytes της έκδοσης από τον ΕΝΑ αναγνώστη, κανένα `fetch` | fetch του `logoUrl` |
 * | Π2 | έκδοση που δεν αποδεικνύεται ⇒ πακεταρισμένη προεπιλογή, κανένα `fetch` | εφεδρεία σε fetch |
 * | Π3 | επαφή που δεν είναι ο χώρος (απόλυτο URL) ⇒ η σημερινή συμπεριφορά (fetch) | αλλαγή του κλάδου (β) |
 */

const findVersion = jest.fn();
const readImage = jest.fn();
jest.mock('@/server/company/brand-logo-public-read.server', () => ({
  findPublicBrandLogoVersion: (...args: unknown[]) => findVersion(...args),
  readPublicBrandLogoImage: (...args: unknown[]) => readImage(...args),
}));
jest.mock('@/lib/telemetry/Logger', () => ({ createModuleLogger: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }) }));

import { loadBrandLogoAssets } from '../brand-logo-assets';

const FILE_ID = 'file_f5cb444f-1111-4111-8111-111111111111';
const VERSION = { companyId: 'comp_a', brandLogo: { fileId: FILE_ID } };
const JPEG_BYTES = new Uint8Array([255, 216, 255]);

const fetchMock = jest.fn();

beforeEach(() => {
  findVersion.mockReset();
  readImage.mockReset();
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});

describe('λογότυπο εταιρείας στο PDF', () => {
  it('Π1 logoFileId ⇒ τα bytes της έκδοσης, κανένα fetch', async () => {
    findVersion.mockResolvedValue(VERSION);
    readImage.mockResolvedValue({ bytes: JPEG_BYTES, format: 'JPEG', width: 1, height: 1, sha256: 'a'.repeat(64) });
    const { companyLogo } = await loadBrandLogoAssets({
      name: 'Χώρος', source: 'tenant', logoUrl: `/api/public/brand-logo/${FILE_ID}`, logoFileId: FILE_ID,
    });
    expect(findVersion).toHaveBeenCalledWith(FILE_ID);
    expect(readImage).toHaveBeenCalledWith(VERSION);
    expect(companyLogo).toMatchObject({ bytes: JPEG_BYTES, format: 'JPEG' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('Π2 έκδοση που δεν αποδεικνύεται ⇒ πακεταρισμένη προεπιλογή, κανένα fetch', async () => {
    findVersion.mockResolvedValue(VERSION);
    readImage.mockResolvedValue(null);
    const { companyLogo } = await loadBrandLogoAssets({ name: 'Χώρος', source: 'tenant', logoFileId: FILE_ID });
    expect(companyLogo?.displayName).toBe('pagonis-energo-logo.png');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('Π3 επαφή που δεν είναι ο χώρος ⇒ fetch του απόλυτου URL (αμετάβλητο)', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      arrayBuffer: async () => JPEG_BYTES.buffer,
      headers: new Headers({ 'content-type': 'image/jpeg' }),
    });
    const { companyLogo } = await loadBrandLogoAssets({
      name: 'Πελάτης', source: 'contact', logoUrl: 'https://cdn.example.com/client.jpg',
    });
    expect(fetchMock).toHaveBeenCalledWith('https://cdn.example.com/client.jpg');
    expect(findVersion).not.toHaveBeenCalled();
    expect(companyLogo?.format).toBe('JPEG');
  });
});
