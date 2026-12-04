import 'server-only';

/**
 * 🔐 ADMIN PAGE GATE — the ONE server-side gate for every admin LAYOUT (ADR-957 §3.20).
 *
 * Extracted unchanged from `src/app/(app)/admin/layout.tsx` so that a second route group can guard admin pages
 * without a copy: `(app)/admin` (console with `AdminSidebar`) and `(studio)` (full-window editors, no app shell).
 *
 * 🔑 `requireAdminForPage` runs ONCE per render; its context is handed to `children`, so the caller never verifies
 *   a second time to learn the role.
 * 🔑 On failure the caller's children are NOT rendered: `AIInboxUnauthorized` instead (no redirect) — exactly the
 *   previous behaviour of the admin layout.
 *
 * ⚠️ Four admin PAGES (ai-inbox · audit-log · bim-diagnostics · operator-inbox) still call `requireAdminForPage`
 *   themselves, on top of the layout; left as they are (ADR-957 §3.20, observation).
 *
 * @module server/admin/admin-page-gate
 */

import type { ReactNode } from 'react';

import AIInboxUnauthorized from '@/components/admin/ai-inbox/AIInboxUnauthorized';

import type { AdminContext } from './admin-guards-types';
import { requireAdminForPage } from './admin-guards-page-auth';

export interface AdminPageGateProps {
  /** Audit-trail operation id passed to `requireAdminForPage` (e.g. `ADMIN_SECTION_ACCESS`). */
  readonly operationId: string;
  readonly children: (context: AdminContext) => ReactNode;
}

export async function AdminPageGate({ operationId, children }: AdminPageGateProps) {
  let context: AdminContext;
  try {
    context = await requireAdminForPage(operationId);
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error';
    return <AIInboxUnauthorized error={msg} />;
  }
  return <>{children(context)}</>;
}
