/**
 * GET /api/companies/self-contact/logo-preview?contactId= — **τρέχον λογότυπο ↔ εικόνα της επαφής**, πριν τη
 * σύνδεση με «η εικόνα γίνεται λογότυπο του χώρου» (ADR-951 §4.4).
 *
 * Διαχειριστές (μόνο αυτοί βλέπουν την ερώτηση). `HEAVY`: αποκωδικοποιεί δύο εικόνες για τη σύγκριση όψης. Μόνο
 * ανάγνωση. Αρνήσεις — οι ΙΔΙΕΣ με τη σύνδεση, με την ΙΔΙΑ αντιστοίχιση status (`selfContactRefusalStatus`).
 *
 * @module api/companies/self-contact/logo-preview
 */

import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { withAuth } from '@/lib/auth';
import type { AuthContext, PermissionCache } from '@/lib/auth';
import { WORKSPACE_IDENTITY_WRITE } from '@/lib/auth/workspace-route-policies';
import { withHeavyRateLimit } from '@/lib/middleware/with-rate-limit';
import { readSelfContactLogoPreview } from '@/server/company/self-contact-logo-preview.server';
import { selfContactRefusalStatus } from '@/server/company/self-contact-refusal-status';
import type { SelfContactLogoPreview, SelfContactRefusal } from '@/types/company-self-contact';

type PreviewError =
  | { readonly error: 'NOT_FOUND' | 'INVALID_QUERY' }
  | { readonly error: 'REFUSED'; readonly refusal: SelfContactRefusal };

const QuerySchema = z.object({ contactId: z.string().trim().min(1).max(200) });

async function handleGet(req: NextRequest, ctx: AuthContext, _cache: PermissionCache) {
  const parsed = QuerySchema.safeParse({ contactId: req.nextUrl.searchParams.get('contactId') ?? '' });
  if (!parsed.success) return NextResponse.json<PreviewError>({ error: 'INVALID_QUERY' }, { status: 400 });
  const read = await readSelfContactLogoPreview(ctx.companyId, parsed.data.contactId);
  if (read.kind === 'preview') return NextResponse.json<SelfContactLogoPreview>(read.preview);
  const { outcome } = read;
  if (outcome.kind === 'absent') return NextResponse.json<PreviewError>({ error: 'NOT_FOUND' }, { status: 404 });
  return NextResponse.json<PreviewError>(
    { error: 'REFUSED', refusal: outcome.refusal }, { status: selfContactRefusalStatus(outcome.refusal) },
  );
}

export const GET = withHeavyRateLimit(withAuth(handleGet, WORKSPACE_IDENTITY_WRITE));
