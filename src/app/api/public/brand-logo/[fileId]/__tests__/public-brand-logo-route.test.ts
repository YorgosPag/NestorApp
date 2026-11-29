/**
 * @jest-environment node
 *
 * ADR-951 §4.11 — **`GET /api/public/brand-logo/{fileId}`**: η δημόσια, αμετάβλητη πόρτα του λογοτύπου.
 *
 * | # | Άγκυρα | Μετάλλαξη που τη ρίχνει |
 * |---|---|---|
 * | Δ1 | άκυρο id ⇒ 404 χωρίς ανάγνωση βάσης | αφαίρεση του ελέγχου σχήματος |
 * | Δ2 | ανύπαρκτη έκδοση ⇒ 404 + `no-store` | cacheable άρνηση |
 * | Δ3 | bytes που δεν αποδεικνύονται ⇒ ΙΔΙΟ 404 | 500 / μισή απάντηση |
 * | Δ4 | 200: bytes + τύπος + `immutable` + ETag = sha256 + `nosniff` | λάθος headers |
 * | Δ5 | `If-None-Match` ⇒ 304 ΧΩΡΙΣ ανάγνωση Storage | ανάγνωση bytes πριν τη σύγκριση |
 * | Δ6 | άλλο ETag ⇒ 200 | «οποιοδήποτε If-None-Match ⇒ 304» |
 */

import { NextRequest } from 'next/server';

jest.mock('@/lib/middleware/with-rate-limit', () => ({
  withAssetRateLimit: <T>(handler: T): T => handler,
}));

const findVersion = jest.fn();
const readImage = jest.fn();
jest.mock('@/server/company/brand-logo-public-read.server', () => ({
  findPublicBrandLogoVersion: (...args: unknown[]) => findVersion(...args),
  readPublicBrandLogoImage: (...args: unknown[]) => readImage(...args),
}));

import { GET } from '../route';

const FILE_ID = 'file_f5cb444f-1111-4111-8111-111111111111';
const SHA = 'a'.repeat(64);
const VERSION = { companyId: 'comp_a', brandLogo: { fileId: FILE_ID, sha256: SHA, contentType: 'image/png' } };
const IMAGE = { bytes: new Uint8Array([137, 80, 78, 71]), format: 'PNG', width: 1, height: 1, sha256: SHA };

function call(fileId: string, headers: Record<string, string> = {}) {
  const request = new NextRequest(`http://localhost/api/public/brand-logo/${fileId}`, { headers });
  return GET(request, { params: Promise.resolve({ fileId }) });
}

beforeEach(() => {
  findVersion.mockReset();
  readImage.mockReset();
});

describe('αρνήσεις — όλες το ίδιο 404', () => {
  it.each(['nope', 'comp_f5cb444f-1111-4111-8111-111111111111', 'file_not-a-uuid'])('Δ1 «%s» ⇒ 404, καμία ανάγνωση', async (id) => {
    const response = await call(id);
    expect(response.status).toBe(404);
    expect(findVersion).not.toHaveBeenCalled();
  });

  it('Δ2 ανύπαρκτη έκδοση ⇒ 404 + no-store', async () => {
    findVersion.mockResolvedValue(null);
    const response = await call(FILE_ID);
    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('Δ3 bytes που δεν αποδεικνύονται ⇒ 404', async () => {
    findVersion.mockResolvedValue(VERSION);
    readImage.mockResolvedValue(null);
    const response = await call(FILE_ID);
    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toBe('no-store');
  });
});

describe('απάντηση', () => {
  it('Δ4 200 με τα bytes και τα headers του αμετάβλητου asset', async () => {
    findVersion.mockResolvedValue(VERSION);
    readImage.mockResolvedValue(IMAGE);
    const response = await call(FILE_ID);
    expect(response.status).toBe(200);
    expect(findVersion).toHaveBeenCalledWith(FILE_ID);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(response.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(response.headers.get('etag')).toBe(`"${SHA}"`);
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(IMAGE.bytes);
  });

  it('Δ5 If-None-Match ⇒ 304 χωρίς ανάγνωση Storage', async () => {
    findVersion.mockResolvedValue(VERSION);
    const response = await call(FILE_ID, { 'if-none-match': `W/"${SHA}"` });
    expect(response.status).toBe(304);
    expect(response.headers.get('etag')).toBe(`"${SHA}"`);
    expect(readImage).not.toHaveBeenCalled();
  });

  it('Δ6 άλλο ETag ⇒ 200', async () => {
    findVersion.mockResolvedValue(VERSION);
    readImage.mockResolvedValue(IMAGE);
    const response = await call(FILE_ID, { 'if-none-match': `"${'b'.repeat(64)}"` });
    expect(response.status).toBe(200);
  });
});
