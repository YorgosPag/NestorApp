/**
 * =============================================================================
 * SHOWCASE CORE — the ONE «not found» on the wire (ADR-951 §4.11.2)
 * =============================================================================
 *
 * The snapshot builders throw `ShowcaseEntityNotFoundError` for a missing
 * document AND for a foreign one (ADR-742 §3.3 — the caller can never
 * legitimately learn that a foreign id exists). Until 2026-11-29 nothing
 * mapped it, so both surfaced as `500` — our fault, from the caller's view —
 * and the property email route answered `403 'Tenant mismatch'` vs `404`,
 * a live existence oracle.
 *
 * This is the ONE translation to HTTP. Both authenticated route factories
 * (`create-pdf-route`, `create-email-route`) wrap their surface loader with
 * it, so every surface (project · building · property · parking · storage)
 * answers the same `404` with the same body, whether the id is absent or
 * belongs elsewhere.
 *
 * 🔑 The wire message is `${entityLabel} not found` — **without** the id, to
 * match the property PDF path (`generate/helpers.ts` · `'Property not found'`)
 * byte for byte. The id stays in the server log, where it belongs.
 *
 * @module services/showcase-core/api/showcase-not-found
 * @see ADR-742 §3.3 (disclosure rule) · §7.1 (identity is structural)
 */

import { ApiError } from '@/lib/api/api-error-types';
import { ShowcaseEntityNotFoundError } from '../snapshot-builder-factory';

/** `ShowcaseEntityNotFoundError` ⇒ `404`; every other failure passes through untouched. */
export async function withShowcaseNotFound<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (err) {
    if (err instanceof ShowcaseEntityNotFoundError) {
      throw new ApiError(404, `${err.entityLabel} not found`);
    }
    throw err;
  }
}
