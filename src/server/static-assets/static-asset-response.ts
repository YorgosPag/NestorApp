import 'server-only';

/**
 * @fileoverview **Ένα αρχείο του `public/` με τη ΣΩΣΤΗ πολιτική κρυφής μνήμης** — ADR-860 §Ε2 · ADR-957 §3.19.
 * @module server/static-assets/static-asset-response
 *
 * 🔴 **Γιατί υπάρχει**: ένας κανόνας `headers()` του config ταιριάζει με **διαδρομή**, πριν και ανεξάρτητα από το
 *    αν το αρχείο υπάρχει ⇒ ένα `immutable` στο `/fonts/(.*)` σφράγιζε για ένα χρόνο και την **αποτυχία**. Η απόφαση
 *    «πόσο κρατιέται» ανήκει σε όποιον **ξέρει** αν το αρχείο υπάρχει — δηλαδή εδώ, μετά το `stat`.
 * 🔑 **Μία πολιτική** (`config/static-asset-policy`): `immutable` μόνο για όνομα με hash · `revalidate` + ETag/304 ·
 *    κάθε άλλη έκβαση ⇒ `404` `no-store` + `nosniff` (ίδιο με το `/api/static-asset-miss`).
 * 🔑 **Ένας parser `Range`** (`lib/http/byte-range`, κοινός με τον κάδο): `206` / `416` — ο ήχος του Reel ζητά εύρη.
 * ⚠️ **Καμία έξοδος από τον φάκελο**: κάθε τμήμα περνά κλειστό αλφάβητο **και** η τελική διαδρομή ελέγχεται ότι
 *    μένει κάτω από τον φάκελο του προθέματος (άμυνα σε βάθος — το ένα δεν εμπιστεύεται το άλλο).
 */

import { createReadStream, promises as fs } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';

import {
  contentTypeOfAsset,
  hashOfAssetName,
  STATIC_ASSET_CACHE_CONTROL,
  STATIC_ASSET_PREFIXES,
  type StaticAssetMode,
} from '@/config/static-asset-policy';
import { contentRangeHeader, parseByteRange, unsatisfiedRangeHeader } from '@/lib/http/byte-range';

/** Ένα τμήμα διαδρομής: γράμμα/ψηφίο πρώτα, μετά μόνο `. _ -` — άρα ποτέ `..`, ποτέ κρυφό αρχείο. */
const SAFE_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export interface ResolvedStaticAsset {
  readonly absPath: string;
  readonly mode: StaticAssetMode;
  readonly contentType: string;
  /** Το hash του ονόματος (μόνο για `immutable`). */
  readonly nameHash: string | null;
}

/**
 * Από τα τμήματα του URL (`['fonts', 'LiberationSans-Regular.ttf']`) στο αρχείο του δίσκου — ή `null` (⇒ 404).
 * `root` = ο φάκελος της εφαρμογής (`process.cwd()` στην παραγωγή· ο φάκελος δοκιμής στο jest).
 */
export function resolveStaticAsset(segments: readonly string[], root: string): ResolvedStaticAsset | null {
  if (segments.length === 0 || !segments.every((segment) => SAFE_SEGMENT.test(segment) && !segment.includes('..'))) return null;
  const requested = `/${segments.join('/')}`;
  const policy = STATIC_ASSET_PREFIXES.find((row) => requested.startsWith(`${row.prefix}/`));
  if (policy === undefined) return null;
  const relative = requested.slice(policy.prefix.length + 1).split('/');
  const fileName = relative[relative.length - 1];
  const contentType = contentTypeOfAsset(path.extname(fileName));
  if (contentType === null) return null;
  const nameHash = policy.mode === 'immutable' ? hashOfAssetName(fileName) : null;
  if (policy.mode === 'immutable' && nameHash === null) return null;
  const base = path.resolve(root, policy.dir);
  const absPath = path.resolve(base, ...relative);
  if (!absPath.startsWith(`${base}${path.sep}`)) return null;
  return { absPath, mode: policy.mode, contentType, nameHash };
}

/** `404` που δεν κρατιέται ποτέ και δεν εκτελείται ποτέ. */
export function staticAssetMiss(): Response {
  return new Response(null, {
    status: 404,
    headers: { 'Cache-Control': STATIC_ASSET_CACHE_CONTROL.miss, 'X-Content-Type-Options': 'nosniff' },
  });
}

/** Ισχυρό ETag: το hash του ονόματος (immutable) ή μέγεθος + ώρα τροποποίησης (revalidate). */
function etagOf(asset: ResolvedStaticAsset, size: number, mtimeMs: number): string {
  return asset.nameHash !== null ? `"${asset.nameHash}"` : `"${size.toString(16)}-${Math.floor(mtimeMs).toString(16)}"`;
}

/** RFC 9110 §13.1.2 — σύγκριση «weak» για το `If-None-Match`, με `*`. */
function matchesIfNoneMatch(header: string | null, etag: string): boolean {
  if (header === null) return false;
  const bare = (tag: string) => tag.trim().replace(/^W\//, '');
  return header.split(',').some((tag) => tag.trim() === '*' || bare(tag) === bare(etag));
}

function bodyOf(absPath: string, range: { readonly start: number; readonly end: number } | null): ReadableStream<Uint8Array> {
  const stream = range === null ? createReadStream(absPath) : createReadStream(absPath, range);
  return Readable.toWeb(stream) as ReadableStream<Uint8Array>;
}

/**
 * **Η απάντηση για ένα επιλυμένο αρχείο**: `200` · `206` · `304` · `416` · `404`. Το `HEAD` παίρνει τις ίδιες
 * κεφαλίδες χωρίς σώμα.
 */
export async function serveStaticAsset(request: Request, asset: ResolvedStaticAsset): Promise<Response> {
  const stat = await fs.stat(asset.absPath).catch(() => null);
  if (stat === null || !stat.isFile()) return staticAssetMiss();
  const etag = etagOf(asset, stat.size, stat.mtimeMs);
  const headers = new Headers({
    'Cache-Control': STATIC_ASSET_CACHE_CONTROL[asset.mode],
    ETag: etag,
    'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff',
  });
  if (matchesIfNoneMatch(request.headers.get('if-none-match'), etag)) return new Response(null, { status: 304, headers });
  const range = parseByteRange(request.headers.get('range'), stat.size);
  if (range === 'unsatisfiable') {
    return new Response(null, {
      status: 416,
      headers: { 'Content-Range': unsatisfiedRangeHeader(stat.size), 'Cache-Control': STATIC_ASSET_CACHE_CONTROL.miss },
    });
  }
  headers.set('Content-Type', asset.contentType);
  headers.set('Content-Length', String(range === null ? stat.size : range.end - range.start + 1));
  if (range !== null) headers.set('Content-Range', contentRangeHeader(range, stat.size));
  const body = request.method === 'HEAD' ? null : bodyOf(asset.absPath, range);
  return new Response(body, { status: range === null ? 200 : 206, headers });
}
