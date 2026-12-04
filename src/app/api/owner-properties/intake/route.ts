/**
 * @fileoverview **Η ΠΟΡΤΑ ΤΗΣ ΠΡΟΣΥΜΠΛΗΡΩΣΗΣ** — «Δώσε μας ό,τι έχεις» (ADR-960 Φ2).
 * @related ADR-960 §4 Α2/Α8 · ADR-817 §5 (κλειστό σύνολο του πολίτη) · ADR-259A (κόστος) ·
 *   `server/listing-intake/*` · `services/listing-intake/listing-intake-contract.ts`
 * @module app/api/owner-properties/intake/route
 *
 * Ο ιδιώτης στέλνει ό,τι έγραψε ή είπε για το ακίνητό του και παίρνει **υποψήφιες** τιμές για τα πεδία της φόρμας.
 * **Τίποτα δεν γράφεται**: ούτε αγγελία, ούτε το κείμενο. Η αποδοχή ανήκει στον άνθρωπο, στη φόρμα (Α2).
 *
 * 🔴 **`withPersonalOrOrgAuth`, ΟΧΙ `withAuth`**: το `withAuth` απαντά 401 στον ιδιώτη χωρίς εταιρεία — δηλαδή ακριβώς
 * στο ακροατήριο της `/offers/new` (ίδιος λόγος με το `/api/owner-properties`, ADR-817).
 * 🔑 **Όριο `HEAVY`** (10/λεπτό, fail-closed): ακριβή πράξη, όχι «ταυτότητα και χρήματα» (`SENSITIVE`).
 * 🔑 **Ιδεμποτία εγγενώς** από το σύνορο: επανάληψη με το ίδιο `Idempotency-Key` **δεν** ξαναπληρώνει μοντέλο.
 * 🔑 **Άρνηση ≠ σφάλμα** (Α8): όριο ή αστοχία ⇒ `200 { ok: false, reason }` και η φόρμα συνεχίζει κανονικά. Μόνο
 *   σώμα που δεν είναι αίτημα παίρνει `400`.
 */

import { NextResponse, type NextRequest } from 'next/server';

import { AI_COST_CONFIG } from '@/config/ai-analysis-config';
import { badRequest } from '@/lib/api/define-route';
import { withPersonalOrOrgAuth, type ApiActor } from '@/lib/auth/personal-scope-middleware';
import { withHeavyRateLimit } from '@/lib/middleware/with-rate-limit';
import { resolveListingIntakeAllowance } from '@/server/listing-intake/listing-intake-allowance.server';
import {
  estimateListingIntakeCostUsd,
  extractListingIntake,
  listingIntakeModel,
} from '@/server/listing-intake/listing-intake-extractor.server';
import {
  listingIntakeRequestSchema,
  type ListingIntakeRequest,
  type ListingIntakeResponse,
} from '@/services/listing-intake/listing-intake-contract';

interface ListingIntakeEnvelope {
  readonly success: true;
  readonly data: ListingIntakeResponse;
}

const respond = (data: ListingIntakeResponse): NextResponse<ListingIntakeEnvelope> =>
  NextResponse.json({ success: true, data });

/** Το σώμα, ή 400. Το μέγιστο μήκος ζει **μία** φορά, στο `AI_COST_CONFIG.LIMITS`. */
async function readIntakeRequest(request: NextRequest): Promise<ListingIntakeRequest> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    badRequest('Invalid JSON');
  }
  const parsed = listingIntakeRequestSchema.safeParse(body);
  if (!parsed.success) badRequest('Invalid listing intake request');
  if (parsed.data.text.length > AI_COST_CONFIG.LIMITS.LISTING_INTAKE_MAX_TEXT_CHARS) {
    badRequest('Text too long', { maxChars: AI_COST_CONFIG.LIMITS.LISTING_INTAKE_MAX_TEXT_CHARS });
  }
  return parsed.data;
}

async function handler(request: NextRequest, actor: ApiActor): Promise<NextResponse<ListingIntakeEnvelope>> {
  const { text, medium } = await readIntakeRequest(request);
  // ⚠️ `actor.ctx.uid` χωρίς διάκριση χώρου: το όριο είναι ανά **άνθρωπο** και το uid υπάρχει και στα δύο σκέλη.
  const uid = actor.ctx.uid;
  const model = listingIntakeModel();

  const allowance = await resolveListingIntakeAllowance(uid, estimateListingIntakeCostUsd(model, text));
  if (!allowance.allowed) return respond({ ok: false, reason: allowance.reason });

  const extraction = await extractListingIntake({ uid, text, medium }, model);
  return respond(
    extraction.kind === 'extracted'
      ? { ok: true, candidates: extraction.candidates }
      : { ok: false, reason: 'unavailable' },
  );
}

export const POST = withHeavyRateLimit(withPersonalOrOrgAuth(handler));
