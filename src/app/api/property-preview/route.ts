/**
 * @fileoverview **GET /api/property-preview?propertyId=a&propertyId=b…** — οι προεπισκοπήσεις ακινήτων (κάρτα hover σε
 *   σύνδεσμο ακινήτου · μικρογραφία στην κεφαλίδα ομάδας των «Λήξεων εγγράφων»). Ακίνητο γραφείου **και** ιδιώτη υπό
 *   θεματοφυλακή. **Μαζική** (ADR-958 §3.4): ο browser συνενώνει όσα ζητιούνται μαζί σε ΕΝΑ αίτημα (≤ 24 ταυτότητες).
 * @related `services/properties/property-preview.service.ts` · `lib/properties/property-preview-request.ts` ·
 *   `app/api/listings/preview/route.ts` (το ίδιο ιδίωμα συνόρου)
 * @module app/api/property-preview/route
 *
 * 🔑 **Γιατί ΕΚΤΟΣ `api/properties/[id]/`**: εκείνο το δέντρο είναι ακίνητα **γραφείου** (`requirePropertyInTenantScope`)·
 *   αυτή η διαδρομή δέχεται και `ownp_*`, που κρίνονται από τον κριτή κηδεμονίας. Μέσα στο `[id]` θα έμοιαζε με
 *   διαδρομή ακινήτου γραφείου που παρακάμπτει τον φρουρό του.
 * 🔑 **`withAuth` (χώρος οργανισμού), όχι `withPersonalOrOrgAuth`**: ο σημερινός καταναλωτής ζει στο `/o/{companyId}`.
 *   Ελάχιστο δικαίωμα — επέκταση στον προσωπικό χώρο είναι **ρητή** απόφαση (κλειστό σύνολο ADR-817 §5).
 * 🔴 **«Δεν υπάρχει» = «δεν είναι δικό σου» = λείπει από το `previews`** — καμία απογραφή ξένου χαρτοφυλακίου με
 *   μαντεψιά ταυτοτήτων (πριν τη μαζική ανάγνωση: ίδιο 404 και για τα δύο).
 * ⛔ **Ιδιωτική απάντηση** (`private, no-store`): η κρυφή μνήμη ζει στον browser, ανά συνεδρία (`usePropertyPreview`).
 */

import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';

import { withAuth } from '@/lib/auth';
import type { AuthContext, PermissionCache } from '@/lib/auth';
import { getAdminFirestore } from '@/lib/firebaseAdmin';
import { withStandardRateLimit } from '@/lib/middleware/with-rate-limit';
import {
  readPropertyPreviewPropertyIds,
  type PropertyPreviewsResponse,
} from '@/lib/properties/property-preview-request';
import { createModuleLogger } from '@/lib/telemetry';
import { readPropertyPreviews } from '@/services/properties/property-preview.service';

const logger = createModuleLogger('api/property-preview');

export const dynamic = 'force-dynamic';

const PRIVATE = { 'Cache-Control': 'private, no-store' } as const;

type PreviewBody = PropertyPreviewsResponse | { error: string };

async function handleGet(request: NextRequest, ctx: AuthContext): Promise<NextResponse<PreviewBody>> {
  const propertyIds = readPropertyPreviewPropertyIds(request.nextUrl.searchParams);
  if (propertyIds === null) return NextResponse.json({ error: 'INVALID_PROPERTY_IDS' }, { status: 400 });
  if (!ctx.companyId) return NextResponse.json({ error: 'MISSING_COMPANY' }, { status: 403 });

  try {
    const previews = await readPropertyPreviews(getAdminFirestore(), propertyIds, ctx.uid, ctx.companyId);
    return NextResponse.json({ previews }, { headers: PRIVATE });
  } catch (error) {
    logger.error('Οι προεπισκοπήσεις των ακινήτων δεν συντέθηκαν', {
      data: { propertyIds },
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json({ error: 'PREVIEW_FAILED' }, { status: 500, headers: PRIVATE });
  }
}

export const GET = withStandardRateLimit(
  withAuth<PreviewBody>(
    async (request: NextRequest, ctx: AuthContext, _cache: PermissionCache) => handleGet(request, ctx),
    { permissions: 'properties:properties:view' },
  ),
);
