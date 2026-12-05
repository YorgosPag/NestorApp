/**
 * GET / POST /api/companies/brand-logo/versions — **το ιστορικό εκδόσεων του λογοτύπου** (ADR-951 §4.4).
 *
 * - `GET`: κάθε μέλος — οι εκδόσεις (νεότερες πρώτες), ποια είναι τρέχουσα, **και** `canEdit`.
 * - `POST` `{ fileId }`: διαχειριστές — επαναφορά μιας έκδοσης ως τρέχον λογότυπο. Το ΙΔΙΟ αμετάβλητο asset· κανένα
 *   νέο ανέβασμα. Ήδη τρέχον ⇒ καμία εγγραφή (ιδεμποτία στον γραφέα, πάνω από το σύνορο `withAuth`, ADR-872).
 *
 * Κάθε πράξη απαντά με την όψη του `GET` — ο browser δεν συνθέτει κατάσταση μόνος του. Αρνήσεις: **404** `NOT_FOUND`
 * (καμία τέτοια έκδοση) · **409** `UNAVAILABLE_BYTES` (τα bytes δεν αποδεικνύονται πια) · **400** `INVALID_BODY`.
 *
 * @module api/companies/brand-logo/versions
 */

import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { withAuth } from '@/lib/auth';
import type { AuthContext, PermissionCache } from '@/lib/auth';
import { affordanceOf } from '@/lib/auth/route-policy';
import { WORKSPACE_IDENTITY_WRITE } from '@/lib/auth/workspace-route-policies';
import { userPerformer } from '@/lib/audit/audit-performer';
import { withSensitiveRateLimit, withStandardRateLimit } from '@/lib/middleware/with-rate-limit';
import { listBrandLogoVersions, restoreBrandLogoVersion } from '@/server/company/brand-logo-versions.server';
import type { CompanyBrandLogoVersionsResponse } from '@/types/company-brand';

type VersionsError = { readonly error: 'NOT_FOUND' | 'INVALID_BODY' | 'UNAVAILABLE_BYTES' };

const RestoreBodySchema = z.object({ fileId: z.string().trim().min(1).max(200) }).strict();

const errorOf = (error: VersionsError['error'], status: number) => NextResponse.json<VersionsError>({ error }, { status });

/** Το `canEdit` ρωτά την ΙΔΙΑ δήλωση με την επαναφορά (ADR-801 §2.12): η οθόνη δεν δείχνει κουμπί που ο server θα αρνηθεί. */
async function viewResponse(ctx: AuthContext, cache: PermissionCache) {
  const read = await listBrandLogoVersions(ctx.companyId);
  if (read.kind === 'absent') return errorOf('NOT_FOUND', 404);
  return NextResponse.json<CompanyBrandLogoVersionsResponse>({
    currentFileId: read.currentFileId,
    versions: read.versions,
    canEdit: await affordanceOf(ctx, WORKSPACE_IDENTITY_WRITE, cache),
  });
}

async function handleGet(_req: NextRequest, ctx: AuthContext, cache: PermissionCache) {
  return viewResponse(ctx, cache);
}

async function handlePost(req: NextRequest, ctx: AuthContext, cache: PermissionCache) {
  const parsed = RestoreBodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorOf('INVALID_BODY', 400);
  const outcome = await restoreBrandLogoVersion(ctx.companyId, parsed.data.fileId, userPerformer(ctx.uid, ctx.email));
  if (outcome.kind === 'not-found' || outcome.kind === 'absent') return errorOf('NOT_FOUND', 404);
  if (outcome.kind === 'unavailable') return errorOf('UNAVAILABLE_BYTES', 409);
  return viewResponse(ctx, cache);
}

export const GET = withStandardRateLimit(withAuth(handleGet));
export const POST = withSensitiveRateLimit(withAuth(handlePost, WORKSPACE_IDENTITY_WRITE));
