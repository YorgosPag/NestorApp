/**
 * @jest-environment node
 */

/**
 * ADR-860 §Ε2 · ADR-957 §3.19 — ο handler που αποφασίζει το `Cache-Control` των προθεμάτων του `public/`.
 *
 * 🔑 Η πολιτική είναι η ΠΡΑΓΜΑΤΙΚΗ (`config/static-asset-policy.json`) — μόνο ο δίσκος είναι συνθετικός: ένας φάκελος
 *    `tmp` με το ίδιο σχήμα (`public/audio/music`, `public/fonts`) δίνεται ως `root`. Έτσι κρίνεται η ροή απάντησης
 *    (200 · 206 · 304 · 416 · 404 · HEAD) χωρίς να εξαρτάται από τα αρχεία του repo· τη σύνδεση με τα πραγματικά
 *    αρχεία την κρατά η άγκυρα `scripts/__tests__/static-asset-caching-contract.test.js` (Κ8).
 * 🔑 Τα δύο τελευταία tests περνούν από το ΙΔΙΟ το route (`GET`/`HEAD`), με `process.cwd()` = ρίζα του repo.
 */

import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { NextRequest } from 'next/server';

import { STATIC_ASSET_CACHE_CONTROL } from '@/config/static-asset-policy';
import {
  resolveStaticAsset,
  serveStaticAsset,
  type ResolvedStaticAsset,
} from '@/server/static-assets/static-asset-response';

jest.mock('@/lib/middleware/with-rate-limit', () => ({
  withAssetRateLimit: <T>(handler: T) => handler,
}));

import { GET, HEAD } from '../[...path]/route';

const AUDIO = Buffer.concat([Buffer.from('\x00\x00\x00\x20ftypM4A ', 'latin1'), Buffer.alloc(1000, 5)]);
const AUDIO_HASH = createHash('sha256').update(AUDIO).digest('hex').slice(0, 12);
const AUDIO_NAME = `calm-piano.${AUDIO_HASH}.m4a`;
const FONT = Buffer.alloc(300, 9);
const FONT_NAME = 'Some-Regular.ttf';

let root = '';

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), 'static-asset-'));
  mkdirSync(path.join(root, 'public', 'audio', 'music'), { recursive: true });
  mkdirSync(path.join(root, 'public', 'fonts'), { recursive: true });
  writeFileSync(path.join(root, 'public', 'audio', 'music', AUDIO_NAME), AUDIO);
  writeFileSync(path.join(root, 'public', 'fonts', FONT_NAME), FONT);
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

function request(method: 'GET' | 'HEAD', headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/api/static-asset/x', { method, headers });
}

function resolved(segments: readonly string[]): ResolvedStaticAsset {
  const asset = resolveStaticAsset(segments, root);
  if (asset === null) throw new Error(`δεν επιλύθηκε: ${segments.join('/')}`);
  return asset;
}

async function bodyOf(response: Response): Promise<Buffer> {
  return Buffer.from(await response.arrayBuffer());
}

function expectMiss(response: Response): void {
  expect(response.status).toBe(404);
  expect(response.headers.get('Cache-Control')).toBe(STATIC_ASSET_CACHE_CONTROL.miss);
  expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
}

describe('serveStaticAsset — η απάντηση για επιλυμένο αρχείο', () => {
  test('200 immutable: όνομα με hash ⇒ ένα χρόνο, ETag = το hash, σωστός τύπος, ολόκληρα τα bytes', async () => {
    const response = await serveStaticAsset(request('GET'), resolved(['audio', 'music', AUDIO_NAME]));
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe(STATIC_ASSET_CACHE_CONTROL.immutable);
    expect(response.headers.get('ETag')).toBe(`"${AUDIO_HASH}"`);
    expect(response.headers.get('Content-Type')).toBe('audio/mp4');
    expect(response.headers.get('Content-Length')).toBe(String(AUDIO.length));
    expect(response.headers.get('Accept-Ranges')).toBe('bytes');
    expect((await bodyOf(response)).equals(AUDIO)).toBe(true);
  });

  test('200 revalidate: όνομα χωρίς hash ⇒ max-age=0 + must-revalidate, ETag από μέγεθος/χρόνο', async () => {
    const response = await serveStaticAsset(request('GET'), resolved(['fonts', FONT_NAME]));
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe(STATIC_ASSET_CACHE_CONTROL.revalidate);
    expect(response.headers.get('ETag')).toMatch(/^"[0-9a-f]+-[0-9a-f]+"$/);
    expect(response.headers.get('Content-Type')).toBe('font/ttf');
    expect((await bodyOf(response)).equals(FONT)).toBe(true);
  });

  test('304: If-None-Match με το ETag (και ως weak, και ως *) ⇒ χωρίς σώμα, με την ίδια πολιτική', async () => {
    const asset = resolved(['fonts', FONT_NAME]);
    const etag = (await serveStaticAsset(request('HEAD'), asset)).headers.get('ETag') ?? '';
    for (const value of [etag, `W/${etag}`, `"other", ${etag}`, '*']) {
      const response = await serveStaticAsset(request('GET', { 'If-None-Match': value }), asset);
      expect([value, response.status]).toEqual([value, 304]);
      expect(response.headers.get('Cache-Control')).toBe(STATIC_ASSET_CACHE_CONTROL.revalidate);
      expect(response.body).toBeNull();
    }
    const other = await serveStaticAsset(request('GET', { 'If-None-Match': '"other"' }), asset);
    expect(other.status).toBe(200);
  });

  test('206: Range ⇒ ακριβώς τα ζητημένα bytes, Content-Range και Content-Length του εύρους', async () => {
    const response = await serveStaticAsset(request('GET', { Range: 'bytes=4-11' }), resolved(['audio', 'music', AUDIO_NAME]));
    expect(response.status).toBe(206);
    expect(response.headers.get('Content-Range')).toBe(`bytes 4-11/${AUDIO.length}`);
    expect(response.headers.get('Content-Length')).toBe('8');
    expect((await bodyOf(response)).equals(AUDIO.subarray(4, 12))).toBe(true);
  });

  test('416: εύρος πέρα από το τέλος ⇒ Content-Range */μέγεθος, ποτέ κρυφή μνήμη', async () => {
    const response = await serveStaticAsset(
      request('GET', { Range: `bytes=${AUDIO.length}-` }),
      resolved(['audio', 'music', AUDIO_NAME]),
    );
    expect(response.status).toBe(416);
    expect(response.headers.get('Content-Range')).toBe(`bytes */${AUDIO.length}`);
    expect(response.headers.get('Cache-Control')).toBe(STATIC_ASSET_CACHE_CONTROL.miss);
  });

  test('HEAD: ίδιες κεφαλίδες με το GET, χωρίς σώμα', async () => {
    const asset = resolved(['audio', 'music', AUDIO_NAME]);
    const head = await serveStaticAsset(request('HEAD'), asset);
    expect(head.status).toBe(200);
    expect(head.body).toBeNull();
    expect(head.headers.get('Content-Length')).toBe(String(AUDIO.length));
    expect(head.headers.get('Cache-Control')).toBe(STATIC_ASSET_CACHE_CONTROL.immutable);
  });

  test('404 no-store: το όνομα επιλύεται αλλά το αρχείο λείπει — το immutable ΔΕΝ σφραγίζει την αποτυχία', async () => {
    expectMiss(await serveStaticAsset(request('GET'), resolved(['audio', 'music', `gone.${AUDIO_HASH}.m4a`])));
    expectMiss(await serveStaticAsset(request('GET'), resolved(['fonts', 'Missing-Regular.ttf'])));
  });
});

describe('resolveStaticAsset — ό,τι δεν επιλύεται γίνεται 404', () => {
  test.each([
    ['κενή διαδρομή', []],
    ['έξοδος από τον φάκελο (..)', ['fonts', '..', '..', 'package.json']],
    ['τμήμα με .. μέσα', ['fonts', 'a..ttf']],
    ['κρυφό αρχείο', ['fonts', '.env']],
    ['όνομα ΧΩΡΙΣ hash σε φάκελο immutable', ['audio', 'music', 'calm-piano.m4a']],
    ['hash λάθος μήκους σε φάκελο immutable', ['audio', 'music', 'calm-piano.6ac5952d.m4a']],
    ['άγνωστη κατάληξη', ['fonts', 'evil.exe']],
    ['πρόθεμα εκτός πολιτικής', ['images', 'a.png']],
    ['το πρόθεμα μόνο του', ['fonts']],
  ] as const)('%s ⇒ null', (_label, segments) => {
    expect(resolveStaticAsset(segments, root)).toBeNull();
  });

  test('ένθετος φάκελος μέσα στο πρόθεμα επιλύεται κάτω από αυτό', () => {
    const asset = resolveStaticAsset(['fonts', 'roboto', 'Roboto-Regular.ttf'], root);
    expect(asset?.absPath).toBe(path.join(root, 'public', 'fonts', 'roboto', 'Roboto-Regular.ttf'));
    expect(asset?.mode).toBe('revalidate');
  });
});

describe('route /api/static-asset/[...path] — πάνω στα αρχεία του repo', () => {
  const context = (segments: string[]) => ({ params: Promise.resolve({ path: segments }) });
  const url = (segments: string[]) => `http://localhost/api/static-asset/${segments.join('/')}`;

  test('GET για font που δεν υπάρχει ⇒ 404 no-store + nosniff', async () => {
    const segments = ['fonts', 'Does-Not-Exist-Regular.ttf'];
    expectMiss(await GET(new NextRequest(url(segments)), context(segments)));
  });

  test('HEAD για traversal ⇒ 404 no-store, πριν από κάθε ανάγνωση δίσκου', async () => {
    const segments = ['fonts', '..', '..', 'package.json'];
    expectMiss(await HEAD(new NextRequest(url(segments), { method: 'HEAD' }), context(segments)));
  });
});
