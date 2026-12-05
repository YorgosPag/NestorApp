/**
 * @fileoverview **Σερβίρισμα των προθεμάτων του `public/` που έχουν πολιτική κρυφής μνήμης** — ADR-860 §Ε2 · ADR-957 §3.19.
 * @module app/api/static-asset/[...path]
 *
 * 🔑 Φτάνουν εδώ **μόνο** μέσω του `beforeFiles` rewrite του `next.config.js` (ένα ανά πρόθεμα του
 *    `config/static-asset-policy.json`): `/fonts/x.ttf` → `/api/static-asset/fonts/x.ttf`. Το `beforeFiles` τρέχει
 *    **πριν** τον έλεγχο αρχείων, αλλιώς το Next θα σέρβιρε το αρχείο του `public/` μόνο του.
 * 🔑 Το `Cache-Control` το αποφασίζει ο handler **μετά** το `stat` (`server/static-assets`) — κανένας κανόνας
 *    `headers()` δεν ταιριάζει σε αυτά τα προθέματα (άγκυρα: `static-asset-caching-contract.test.js`).
 * ⚠️ **`ASSET` και όχι `STANDARD`** (ίδιος λόγος με το `static-asset-miss`): μια σελίδα ζητά πολλά αρχεία μαζί, και
 *    η κατηγορία είναι fail-open — βλάβη του μετρητή δεν μετατρέπει ένα font σε `5xx`.
 * 🔓 Δημόσιο, χωρίς ταυτότητα: σερβίρει ό,τι ήδη σερβίρει ο φάκελος `public/`, τίποτα παραπάνω.
 */

import type { NextRequest } from 'next/server';

import { withAssetRateLimit } from '@/lib/middleware/with-rate-limit';
import { resolveStaticAsset, serveStaticAsset, staticAssetMiss } from '@/server/static-assets/static-asset-response';

// Κάθε αίτημα είναι άλλο αρχείο, με δικές του κεφαλίδες υπό όρους — ποτέ προ-αποδιδόμενο.
export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ path: string[] }> };

async function handler(request: NextRequest, context?: RouteContext): Promise<Response> {
  const segments = context === undefined ? [] : (await context.params).path;
  const asset = resolveStaticAsset(segments, process.cwd());
  return asset === null ? staticAssetMiss() : serveStaticAsset(request, asset);
}

export const GET = withAssetRateLimit<RouteContext>(handler);
export const HEAD = withAssetRateLimit<RouteContext>(handler);
