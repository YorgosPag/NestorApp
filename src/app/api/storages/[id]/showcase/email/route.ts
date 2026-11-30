/**
 * POST /api/storages/[id]/showcase/email (ADR-315 + ADR-321 pattern)
 *
 * Thin forward to `createShowcaseEmailRoute` (showcase-core). Owns only the
 * storage-specific `loadEmail` hook: snapshot build (the ONE tenant gate), email
 * compose via `buildStorageShowcaseEmail`.
 *
 * Auth + rate limit + Mailgun send + audit-trail fire-and-forget all live in
 * the core factory.
 *
 * @module app/api/storages/[id]/showcase/email/route
 */

import { NextRequest } from 'next/server';
import { createShowcaseEmailRoute } from '@/services/showcase-core';
import { ENTITY_TYPES } from '@/config/domain-constants';
import { buildStorageShowcaseSnapshot } from '@/services/storage-showcase/snapshot-builder';
import { loadStorageShowcasePdfLabels } from '@/services/storage-showcase/labels';
import { buildStorageShowcaseEmail } from '@/services/email-templates/storage-showcase-email';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const route = createShowcaseEmailRoute({
  entityType: ENTITY_TYPES.STORAGE,
  loggerName: 'StorageShowcaseEmailRoute',
  auditLabel: 'Αποστολή Παρουσίασης Αποθήκης',
  loadEmail: async ({ entityId, ctx, locale, body, adminDb }) => {
    const companyId = ctx.companyId!;

    // ⚓ ADR-742 §3.3 · ADR-951 §4.11.2 — the snapshot builder is the ONE tenant gate: absent and
    // foreign throw the SAME `ShowcaseEntityNotFoundError` ⇒ the same `404`. The pre-check that
    // stood here until 2026-11-29 re-read the doc and answered `403 'Tenant mismatch'` (oracle).
    const snapshot = await buildStorageShowcaseSnapshot(entityId, locale, adminDb, companyId);
    const labels = loadStorageShowcasePdfLabels(locale);

    const built = buildStorageShowcaseEmail({
      snapshot,
      labels,
      shareUrl: body.shareUrl,
      personalMessage: body.personalMessage,
    });

    return {
      built,
      auditEntityName: snapshot.storage.name,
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
