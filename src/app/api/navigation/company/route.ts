/**
 * =============================================================================
 * NAVIGATION COMPANY MANAGEMENT - PROTECTED (AUTHZ Phase 2 · ADR-801 §2.22)
 * =============================================================================
 *
 * Single-company add/remove for the navigation UI. Λεπτό σύνορο: η απόφαση «σε ποιον κατάλογο» (πλατφόρμα ή ο χώρος),
 * το διπλότυπο και η διαγραφή μέσα στην εμβέλεια ζουν στον ΕΝΑ γραφέα (`server/navigation/navigation-company-writer.ts`,
 * CHECK 3.120). Οι κανόνες (`navigation_companies: write = false`) κλείνουν τον πελάτη.
 *
 * @method POST   - Add one company to navigation
 * @method DELETE - Remove one company from navigation
 *
 * @security withAuth — ΔΗΛΩΤΙΚΟ ταβάνι `NAVIGATION_COMPANY_WRITE` (ADR-801 §2.11 · §2.22).
 *           Ο έλεγχος ΔΕΝ ζει μέσα στους handlers.
 */

import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '@/lib/auth';
import type { AuthContext, PermissionCache } from '@/lib/auth';
import { NAVIGATION_COMPANY_WRITE } from '@/lib/auth/workspace-route-policies';
import { apiSuccess } from '@/lib/api/ApiErrorHandler';
import { withStandardRateLimit } from '@/lib/middleware/with-rate-limit';
import { createModuleLogger } from '@/lib/telemetry';
import { addNavigationCompany, removeNavigationCompany } from '@/server/navigation/navigation-company-writer';

const logger = createModuleLogger('NavigationCompanyRoute');

export const dynamic = 'force-dynamic';

// ============================================================================
// POST - Add company to navigation
// ============================================================================

export async function POST(request: NextRequest) {
  const handler = withStandardRateLimit(withAuth<unknown>(
    async (req: NextRequest, ctx: AuthContext, _cache: PermissionCache) => {
      return handleAddCompany(req, ctx);
    },
    NAVIGATION_COMPANY_WRITE
  ));

  return handler(request);
}

async function handleAddCompany(request: NextRequest, ctx: AuthContext): Promise<NextResponse> {
  const body = await request.json() as { contactId?: string };
  const { contactId } = body;

  if (!contactId || typeof contactId !== 'string') {
    return NextResponse.json({ success: false, error: 'contactId is required (string)' }, { status: 400 });
  }

  const result = await addNavigationCompany(ctx, contactId);
  if (result.status === 'exists') {
    logger.info('[NavCompany] Company already in navigation', { contactId });
    return apiSuccess({ alreadyExists: true }, 'Company already in navigation');
  }

  logger.info('[NavCompany] Company added to navigation', { contactId, docId: result.id, by: ctx.email });
  return apiSuccess({ id: result.id, contactId }, 'Company added to navigation');
}

// ============================================================================
// DELETE - Remove company from navigation
// ============================================================================

export async function DELETE(request: NextRequest) {
  const handler = withStandardRateLimit(withAuth<unknown>(
    async (req: NextRequest, ctx: AuthContext, _cache: PermissionCache) => {
      return handleRemoveCompany(req, ctx);
    },
    NAVIGATION_COMPANY_WRITE
  ));

  return handler(request);
}

async function handleRemoveCompany(request: NextRequest, ctx: AuthContext): Promise<NextResponse> {
  const contactId = request.nextUrl.searchParams.get('contactId');

  if (!contactId) {
    return NextResponse.json({ success: false, error: 'contactId query param is required' }, { status: 400 });
  }

  const { removed } = await removeNavigationCompany(ctx, contactId);
  if (removed === 0) {
    return apiSuccess({ removed: false }, 'Company not found in navigation');
  }

  logger.info('[NavCompany] Company removed from navigation', { contactId, docsRemoved: removed, by: ctx.email });
  return apiSuccess({ removed: true, count: removed }, 'Company removed from navigation');
}
