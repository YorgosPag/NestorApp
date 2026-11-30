/**
 * ENTERPRISE ID — DETERMINISTIC COMPOSITE KEYS
 *
 * Pure, side-effect-free builders for the deterministic 1:1 (and 1:N) document
 * keys. Extracted from `enterprise-id-class.ts` (2026-07-25) under N.7.1 — same
 * move, same reason as `./enterprise-id-deterministic` (the pure seeded hash):
 * the class file owns *stateful* generation (uniqueness retry loop, cache,
 * stats) and nothing else.
 *
 * These are NOT id generators: they derive a key from data the caller already
 * holds, so calling one twice returns the same string by design (idempotency is
 * the point — it is what keeps `user_preferences/{docId}` a single blob per
 * (user, tenant) instead of an unbounded pile).
 *
 * ⚠️ Deliberately named `*Key`, not `generate*Id`: the `enterprise-id-convenience`
 * registry module reserves the `generate[A-Z]*Id` identifier shape for the sealed
 * SSoT set, and the distinction it draws is exactly the one drawn here (see its
 * description re: `id-generation.ts` — "different purpose"). The public
 * `generate*Id` surface stays on `EnterpriseIdService`, which delegates here, so
 * no consumer import changes.
 *
 * @module services/enterprise-id-composite-keys
 * @see ADR-017, ADR-210, ADR-294 — enterprise ID SSoT
 */

import { ENTERPRISE_ID_PREFIXES } from './enterprise-id-prefixes';

const P = ENTERPRISE_ID_PREFIXES;

export function aiUsageDocKey(channel: string, userId: string, month: string): string {
  return `${P.AI_USAGE}_${channel}_${userId}_${month}`;
}

/**
 * ADR-929 Δ16 — η μηνιαία δαπάνη AI **μιας εταιρείας** σε ένα κανάλι (όριο ασφαλείας ανά εταιρεία). Ίδια συλλογή και
 * ίδιο σχήμα κλειδιού με τον χρήστη: το `companyId` φέρει το πρόθεμα `comp_`, ενώ ένα Firebase uid δεν έχει ποτέ `_`,
 * άρα τα δύο κλειδιά δεν συμπίπτουν. Χωριστή συνάρτηση, ώστε να μη διαβάζεται «userId» εκεί που περνά εταιρεία.
 */
export function companyAiUsageDocKey(channel: string, companyId: string, month: string): string {
  return `${P.AI_USAGE}_${channel}_${companyId}_${month}`;
}

/** Filters are sorted so that the same failing set maps to one key regardless of call order. */
export function queryStrategyDocKey(collection: string, failedFilters: string[]): string {
  const filterKey = [...failedFilters].sort().join('_');
  return `${P.QUERY_STRATEGY}_${collection}_${filterKey}`;
}

export function chatHistoryDocKey(channel: string, senderId: string): string {
  return `${P.AI_CHAT_HISTORY}_${channel}_${senderId}`;
}

/** ADR-235: Deterministic 1:1 key — one ownership table per project */
export function ownershipTableKey(projectId: string): string {
  return `${P.OWNERSHIP_TABLE}_${projectId}`;
}

/** ADR-235: Deterministic revision key — one revision per version */
export function ownershipRevisionKey(version: number): string {
  return `${P.OWNERSHIP_TABLE}_rev_v${version}`;
}

/**
 * ADR-745 Φ3β: deterministic key for `title_block_bindings/{id}` — one document per
 * (file, level, title-block cell, field, proposal slot, resolved target).
 *
 * Assembly only. The *meaning* of the segments — which cell, which slot, which target, and the
 * escaping that keeps them injective — lives in `lib/title-block-binding-id`, next to the domain
 * types it reads. That module is the sole caller; this one owns the prefix, exactly like every
 * sibling above. Splitting it the other way would either drag `BindingTarget` into this low-level
 * module or fork the prefix into a second home.
 *
 * @throws if any segment is empty — a blank segment silently collapses two distinct cells into
 *   one key, which is the failure this whole scheme exists to prevent.
 */
export function titleBlockBindingKey(segments: readonly string[]): string {
  if (segments.length === 0) throw new Error('titleBlockBindingKey: segments are required');
  const blankAt = segments.findIndex((s) => !s);
  if (blankAt !== -1) {
    throw new Error(`titleBlockBindingKey: segment ${blankAt} is empty`);
  }
  return `${P.TITLE_BLOCK_BINDING}_${segments.join('_')}`;
}

/**
 * ADR-759 Φ4β: deterministic id for a **list row transcribed from a drawing** — one row per
 * (drawing statement, list).
 *
 * 🔴 Why a row needs a derived id at all. A scalar binding is addressed **by name**
 * (`plotArea`), so approving it twice writes the same field twice and nothing duplicates. A
 * list row has no name: without one, the second click on the same ΦΕΚ appends a **second**
 * act and the engineer is left deleting rows the system invented. The drawing's own
 * statement is the name — same reasoning, and same shape, as `titleBlockBindingKey` above.
 *
 * ⚠️ Rows the engineer types keep a **random** `generateSurveyActId()`-class id, so a typed
 * row and a transcribed one can never collide.
 *
 * @param prefix the row family (`svact` / `svapr` / `svdeed`) — the caller holds it, exactly
 *   as it holds the row type.
 * @throws if any segment is empty — a blank segment merges two distinct statements into one
 *   row, which is the failure this scheme exists to prevent.
 */
export function surveyRowKey(prefix: string, segments: readonly string[]): string {
  if (!prefix) throw new Error('surveyRowKey: prefix is required');
  if (segments.length === 0) throw new Error('surveyRowKey: segments are required');
  const blankAt = segments.findIndex((s) => !s);
  if (blankAt !== -1) throw new Error(`surveyRowKey: segment ${blankAt} is empty`);
  return `${prefix}_${segments.join('_')}`;
}

/** Ένα δεκαεξαδικό digest — ποτέ ωμή διεύθυνση ή ταυτότητα παρόχου σε κλειδί εγγράφου. */
function requireDigest(name: string, digest: string): string {
  if (!/^[0-9a-f]{64}$/.test(digest)) throw new Error(`${name}: sha256 hex digest is required`);
  return digest;
}

/**
 * ADR-841 §7 Α21.20: deterministic key for `email_delivery_events/{id}` — one document per
 * (provider, provider event). The provider retries a webhook for hours; the same event must land on
 * the **same** key so a retry is a no-op, never a second row.
 *
 * ⚠️ The digest is computed by the caller (server ledger): this module stays free of `crypto`
 * because client bundles import it.
 */
export function emailDeliveryEventKey(provider: string, eventDigest: string): string {
  if (!/^[a-z]+$/.test(provider)) throw new Error('emailDeliveryEventKey: provider must be a lowercase word');
  return `${P.EMAIL_DELIVERY_EVENT}_${provider}_${requireDigest('emailDeliveryEventKey', eventDigest)}`;
}

/** ADR-841 §7 Α21.20: deterministic 1:1 key for `email_recipient_standing/{id}` — one per mailbox. */
export function recipientStandingKey(emailDigest: string): string {
  return `${P.EMAIL_RECIPIENT_STANDING}_${requireDigest('recipientStandingKey', emailDigest)}`;
}

/**
 * UserSettings SSoT: deterministic 1:1 key — one preferences blob per
 * (user, tenant). Used by `user_preferences/{docId}` Firestore collection
 * and by `userSettingsRepository.bind(userId, companyId)`.
 */
export function userPreferencesKey(userId: string, companyId: string): string {
  if (!userId) throw new Error('userPreferencesKey: userId is required');
  if (!companyId) throw new Error('userPreferencesKey: companyId is required');
  return `${userId}_${companyId}`;
}

/**
 * ADR-882 Φάση 2: deterministic 1:1 key for `user_place_searches/{id}` — ONE account-synced
 * place-search history per person (no tenant axis: a private person has no company).
 * ⚠️ The rules rebuild the same string (`'uplsrch_' + request.auth.uid`) — change both or neither.
 */
export function userPlaceSearchesKey(userId: string): string {
  if (!userId) throw new Error('userPlaceSearchesKey: userId is required');
  return `${P.USER_PLACE_SEARCHES}_${userId}`;
}

/**
 * ADR-340: deterministic 1:1 key for `drawing_layer_views/{id}` — ONE document per (person, drawing file) holding the
 * last layer visibility + the named views, so they follow the person to every device (no query, no index).
 * ⚠️ The rules rebuild the same string (`'dlview_' + request.auth.uid + '_' + fileId`) — change both or neither.
 */
export function drawingLayerViewsKey(userId: string, fileId: string): string {
  if (!userId) throw new Error('drawingLayerViewsKey: userId is required');
  if (!fileId) throw new Error('drawingLayerViewsKey: fileId is required');
  return `${P.DRAWING_LAYER_VIEWS}_${userId}_${fileId}`;
}

/**
 * ADR-327 §6: Deterministic vendor-logo file key — one logo claim per quote.
 * Replaces the legacy literal `'vendor-logo'` shared-claim id which produced
 * a single mutable Firestore doc serving N quotes (race-prone).
 */
export function vendorLogoFileKey(quoteId: string): string {
  return `${P.VENDOR_LOGO}_${quoteId}`;
}
