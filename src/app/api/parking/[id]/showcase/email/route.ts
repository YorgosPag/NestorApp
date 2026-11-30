/**
 * POST /api/parking/[id]/showcase/email (ADR-315 + ADR-321 pattern)
 *
 * Thin forward to `createShowcaseEmailRoute` (showcase-core). Owns only the
 * parking-specific `loadEmail` hook: snapshot build (the ONE tenant gate), email
 * compose via `buildParkingShowcaseEmail`.
 *
 * Auth + rate limit + Mailgun send + audit-trail fire-and-forget all live in
 * the core factory.
 *
 * @module app/api/parking/[id]/showcase/email/route
 */

import { NextRequest } from 'next/server';
import { createShowcaseEmailRoute } from '@/services/showcase-core';
import { ENTITY_TYPES } from '@/config/domain-constants';
import { buildParkingShowcaseSnapshot } from '@/services/parking-showcase/snapshot-builder';
import { loadParkingShowcasePdfLabels } from '@/services/parking-showcase/labels';
import { buildParkingShowcaseEmail } from '@/services/email-templates/parking-showcase-email';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const route = createShowcaseEmailRoute({
  entityType: ENTITY_TYPES.PARKING_SPOT,
  loggerName: 'ParkingShowcaseEmailRoute',
  auditLabel: 'Αποστολή Παρουσίασης Θέσης Στάθμευσης',
  loadEmail: async ({ entityId, ctx, locale, body, adminDb }) => {
    const companyId = ctx.companyId!;

    // ⚓ ADR-742 §3.3 · ADR-951 §4.11.2 — the snapshot builder is the ONE tenant gate: absent and
    // foreign throw the SAME `ShowcaseEntityNotFoundError` ⇒ the same `404`. The pre-check that
    // stood here until 2026-11-29 re-read the doc and answered `403 'Tenant mismatch'` (oracle).
    const snapshot = await buildParkingShowcaseSnapshot(entityId, locale, adminDb, companyId);
    const labels = loadParkingShowcasePdfLabels(locale);

    const built = buildParkingShowcaseEmail({
      snapshot,
      labels,
      shareUrl: body.shareUrl,
      personalMessage: body.personalMessage,
    });

    return {
      built,
      auditEntityName: snapshot.parking.number,
      mediaCounts: { photos: 0, floorplans: 0 },
    };
  },
});

export async function POST(
  request: NextRequest,
  segmentData: { params: Promise<{ id: string }> },
) {
  const { id } = await segmentData.params;
  return route.handle(request, id);
}
