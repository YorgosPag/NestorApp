/**
 * GET /api/companies/identity — **η ταυτότητα του χώρου για τις οθόνες επαφών** (ADR-951 §4.8).
 *
 * Κάθε μέλος: ποια επαφή είναι ο χώρος (`selfContactId`), το λογότυπο που ΔΕΙΧΝΕΙ (`brandLogo`) και αν ο αιτών
 * μπορεί να αλλάξει τον δεσμό (`canEdit` = `affordanceOf` πάνω στη ΔΗΛΩΣΗ `WORKSPACE_IDENTITY_WRITE` των εγγραφών του δεσμού και του
 * λογοτύπου — ADR-801 §2.12: η οθόνη ρωτά την ίδια πολιτική με την πόρτα, όχι αντίγραφό της).
 *
 * 🔑 **Γιατί route και όχι ανάγνωση Firestore από τον browser**: ο κανόνας του `companies` κρίνει με το claim
 *    `token.companyId`, ενώ ο χώρος της οθόνης είναι ο **ενεργός** (`ctx.companyId`). Ένας κριτής, ο ίδιος με κάθε
 *    άλλη πόρτα του χώρου.
 * 🔑 Μόνο ανάγνωση — καμία εγγραφή, άρα καμία ιδεμποτία να φυλαχτεί.
 *
 * @module api/companies/identity
 */

import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';

import { withAuth } from '@/lib/auth';
import type { AuthContext, PermissionCache } from '@/lib/auth';
import { affordanceOf } from '@/lib/auth/route-policy';
import { WORKSPACE_IDENTITY_WRITE } from '@/lib/auth/workspace-route-policies';
import { withStandardRateLimit } from '@/lib/middleware/with-rate-limit';
import { readWorkspaceIdentity } from '@/server/company/workspace-identity-read.server';
import type { WorkspaceIdentityResponse } from '@/types/company-self-contact';

async function handleGet(_req: NextRequest, ctx: AuthContext, cache: PermissionCache) {
  const identity = await readWorkspaceIdentity(ctx.companyId);
  return NextResponse.json<WorkspaceIdentityResponse>({
    ...identity,
    canEdit: await affordanceOf(ctx, WORKSPACE_IDENTITY_WRITE, cache),
  });
}

export const GET = withStandardRateLimit(withAuth(handleGet));
