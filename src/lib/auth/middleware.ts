/**
 * @fileoverview API Middleware - RFC v6 Implementation
 * @version 1.0.0
 * @author Nestor Construct Platform
 * @since 2026-01-14
 *
 * Higher-order functions for API route authentication and authorization.
 * Provides `withAuth()` wrapper that handles context building, permission
 * checking, and error responses.
 *
 * @see docs/rfc/authorization-rbac.md
 */

import 'server-only';

import { NextRequest, NextResponse } from 'next/server';

import type { AuthContext, GlobalRole, PermissionId } from './types';
import { isAuthenticated } from './types';
import { decideBoundaryCeiling, listOf, type RoutePolicy } from './route-policy';
import { buildRequestContext } from './auth-context';
import { extractBearerToken } from './token-credentials';
import {
  checkPermission,
  createPermissionCache,
  type PermissionCache,
  type PermissionCheckOptions,
} from './permissions';
// 🔑 ADR-817 §4.2 — Η ΜΙΑ γλώσσα άρνησης, κοινή με το `withPersonalOrOrgAuth`.
//    ⚠️ ΜΗΝ ξαναγράψεις εδώ δικό σου `NextResponse.json({ error: ... })`: η διάκριση
//    401 / 403 / 503 ΕΙΝΑΙ η διάκριση «δεν είσαι» / «όχι» / «δεν ξέρω» (ADR-787 Ε-5).
import {
  createUnauthorizedResponse,
  createForbiddenResponse,
  createRoleRequiredResponse,
  createMfaRequiredResponse,
  type ErrorResponse,
} from './api-denial';
import type { IdempotencyPolicy } from '@/lib/api/idempotency/idempotency-contract';
import { runIdempotently } from '@/lib/api/idempotency/with-idempotency';
import { executeHandler } from './handler-execution';
import { projectGrantOf, recordProjectGrants, type ProjectGrant } from './project-grant-audit';
import { scopeOf, type PermissionResource } from './resource-project';
import { apiErrorHandler } from '@/lib/api/ApiErrorHandler';
import { createModuleLogger } from '@/lib/telemetry';
const logger = createModuleLogger('middleware');

// =============================================================================
// TYPES
// =============================================================================

/**
 * Authenticated API handler type.
 * Receives AuthContext, PermissionCache, and optional Next.js route segment data.
 *
 * The 4th parameter (`routeContext`) is the Next.js route context containing
 * dynamic segment params (e.g., `{ params: Promise<{ contactId: string }> }`).
 * It is forwarded transparently by withAuth from the Next.js runtime.
 */
export type AuthenticatedHandler<T = unknown, R = unknown> = (
  request: NextRequest,
  context: AuthContext,
  cache: PermissionCache,
  routeContext?: R
) => Promise<NextResponse<T | ErrorResponse>>;

/**
 * WithAuth options.
 */
/**
 * Τα `requiredGlobalRoles` (Step 4) · `requireMfa` (Step 4b, ADR-868) · `permissions` (Step 5) ορίζονται **μία** φορά
 * στο `RoutePolicy` (ADR-801 §2.12): η ίδια δήλωση περνά στο σύνορο **και** στο affordance (`affordanceOf`).
 */
export interface WithAuthOptions<R = unknown> extends RoutePolicy {
  /** Permission check options (projectId, propertyId, etc.) */
  permissionOptions?: PermissionCheckOptions | ((request: NextRequest) => PermissionCheckOptions);
  /**
   * 🔑 ADR-926 Κ3 — το έργο του πόρου, από το έγγραφό του. Τρέχει **πριν** την κρίση ρόλου και οφείλει να περνά από τον
   * φράχτη χώρου: ξένος πόρος ρίχνει 404, ίδιο με το ανύπαρκτο. Δες `lib/auth/resource-project`.
   */
  permissionResource?: (request: NextRequest, ctx: AuthContext, routeContext?: R) => Promise<PermissionResource>;
  /** Allow unauthenticated access (handler receives RequestContext) */
  allowUnauthenticated?: boolean;
  /**
   * 🔑 ADR-853 Ε3 Φάση 2 — **η ΜΟΝΗ εξαίρεση από το σύνορο ιδεμποτίας**. Κάθε πράξη με `Idempotency-Key`
   * εκτελείται **μία** φορά εξ ορισμού· `{ mode: 'natural', why }` μόνο για route ιδεμποτικό **εκ κατασκευής**
   * και συχνό (π.χ. `set` boolean), με τον λόγο γραμμένο (CHECK 3.92 Κ1).
   */
  idempotency?: IdempotencyPolicy;
  /** Custom error response for unauthorized */
  unauthorizedResponse?: (reason: string) => NextResponse;
  /** Custom error response for forbidden */
  forbiddenResponse?: (permission: PermissionId) => NextResponse;
  /** Custom error response for role requirement failure */
  roleRequiredResponse?: (requiredRoles: GlobalRole[]) => NextResponse;
}

// =============================================================================
// ΚΡΙΣΗ ΜΕ ΠΟΡΟ (ADR-926)
// =============================================================================

/** Οι στατικές επιλογές, συν το έργο του πόρου. Το έργο έρχεται ΜΟΝΟ από το `permissionResource`. */
async function resolvePermissionOptions<R>(
  options: WithAuthOptions<R>,
  request: NextRequest,
  ctx: AuthContext,
  routeContext?: R,
): Promise<PermissionCheckOptions> {
  const declared = typeof options.permissionOptions === 'function'
    ? options.permissionOptions(request)
    : options.permissionOptions ?? {};
  if (!options.permissionResource) return declared;

  return { ...declared, ...scopeOf(await options.permissionResource(request, ctx, routeContext)) };
}

/** Ο κεντρικός χειριστής κρατά αυτούσια την απόφαση του φράχτη (404). Ο handler δεν τρέχει. */
function refuseResource(error: unknown, request: NextRequest, ctx: AuthContext): Promise<NextResponse> {
  return apiErrorHandler.handleError(error, request, {
    operation: request.nextUrl.pathname,
    userId: ctx.uid,
    endpoint: request.nextUrl.pathname,
    metadata: { globalRole: ctx.globalRole, companyId: ctx.companyId },
  });
}

// =============================================================================
// MIDDLEWARE
// =============================================================================

/**
 * Wrap an API handler with authentication and authorization.
 *
 * This middleware:
 * 1. Builds request context from Authorization header
 * 2. Checks authentication (returns 401 if invalid)
 * 3. Checks permissions if specified (returns 403 if denied)
 * 4. Calls handler with AuthContext and PermissionCache
 *
 * @param handler - Authenticated API handler
 * @param options - Middleware options
 * @returns Wrapped handler
 *
 * @example
 * ```typescript
 * // Simple authentication only
 * export const GET = withAuth(async (request, ctx, cache) => {
 *   return NextResponse.json({ userId: ctx.uid });
 * });
 *
 * // With permission check
 * export const POST = withAuth(
 *   async (request, ctx, cache) => {
 *     // Permission already verified
 *     return NextResponse.json({ success: true });
 *   },
 *   {
 *     permissions: 'projects:projects:create',
 *   }
 * );
 *
 * // With dynamic permission options
 * export const PUT = withAuth(
 *   async (request, ctx, cache) => {
 *     return NextResponse.json({ success: true });
 *   },
 *   {
 *     permissions: 'projects:projects:update',
 *     permissionOptions: (request) => ({
 *       projectId: request.nextUrl.searchParams.get('projectId') || undefined,
 *     }),
 *   }
 * );
 * ```
 */
export function withAuth<T = unknown, R = unknown>(
  handler: AuthenticatedHandler<T, R>,
  options: WithAuthOptions<R> = {}
): (request: NextRequest, routeContext?: R) => Promise<NextResponse<T | ErrorResponse>> {
  return async (request: NextRequest, routeContext?: R): Promise<NextResponse<T | ErrorResponse>> => {
    // Step 1: Build request context (δημόσια διαδρομή ⇒ ο ανώνυμος δεν καταγράφεται ως άρνηση — μόνο η καταγραφή)
    const ctx = await buildRequestContext(request, { anonymousAllowed: options.allowUnauthenticated === true });

    // Step 2: Check authentication
    if (!isAuthenticated(ctx)) {
      if (options.allowUnauthenticated) {
        // Handler can receive unauthenticated context
        // This is a type-unsafe escape hatch for public endpoints
        // 🔑 ADR-853 Ε3: και η δημόσια πράξη (κράτηση, πρώτη επαφή) εκτελείται ΜΙΑ φορά ανά κλειδί.
        const anonymous = ctx as unknown as AuthContext;
        return (await runIdempotently(request, 'anon', options.idempotency, () =>
          executeHandler(request, () => handler(request, anonymous, createPermissionCache(), routeContext), {}),
        )) as NextResponse<T | ErrorResponse>;
      }

      const errorResponse = options.unauthorizedResponse
        ? options.unauthorizedResponse(ctx.reason)
        : createUnauthorizedResponse(ctx.reason);

      return errorResponse as NextResponse<ErrorResponse>;
    }

    // Step 3: Create permission cache
    const cache = createPermissionCache();

    // Step 4 (ταβάνι ρόλου) → Step 4b (MFA, ADR-868) — ΕΝΑΣ κριτής, ο ίδιος που ρωτά το affordance
    // (ADR-801 §2.12). ΜΕΤΑ τον ρόλο το MFA: ο χρήστης χωρίς τον ρόλο μαθαίνει «όχι ρόλος», όχι «λείπει MFA»
    // (η πόρτα δεν αποκαλύπτει τι θα χρειαζόταν κάποιος που ούτως ή άλλως δεν δικαιούται).
    const ceiling = decideBoundaryCeiling(ctx, options);
    if (ceiling.verdict === 'denied-role-ceiling') {
      const { requiredRoles } = ceiling;
      logger.warn(
        `[withAuth] Role denied: user ${ctx.uid} (role: ${ctx.globalRole}) ` +
        `tried to access route requiring one of: ${requiredRoles.join(', ')}`
      );
      const errorResponse = options.roleRequiredResponse
        ? options.roleRequiredResponse(requiredRoles)
        : createRoleRequiredResponse(requiredRoles);

      return errorResponse as NextResponse<ErrorResponse>;
    }
    if (ceiling.verdict === 'denied-mfa') {
      logger.warn(`[withAuth] MFA denied: user ${ctx.uid} (role: ${ctx.globalRole}) has no second factor`);
      return createMfaRequiredResponse() as NextResponse<ErrorResponse>;
    }

    // Step 5: Check permissions if specified
    const projectGrants: ProjectGrant[] = [];
    if (options.permissions) {
      const permissions = listOf(options.permissions) ?? [];

      // Resolve permission options — ο πόρος ΠΡΙΝ τον ρόλο: ξένο ⇒ 404, όχι 403 (ADR-926 Κ3)
      let permissionOpts: PermissionCheckOptions;
      try {
        permissionOpts = await resolvePermissionOptions(options, request, ctx, routeContext);
      } catch (error) {
        return (await refuseResource(error, request, ctx)) as NextResponse<ErrorResponse>;
      }

      // Check all required permissions
      for (const permission of permissions) {
        // 🔑 ADR-801 §2.8 — **`checkPermission`, ΟΧΙ `hasPermission`.** Ο PDP
        //    παράγει `reason` + `source`, και μέχρι σήμερα **κάθε** σημείο
        //    επιβολής τα πετούσε: η boolean πόρτα ήταν ο λόγος που η απόκλιση
        //    του §2.6 (`permission_not_in_role` στον `pagonis.oe`) **δεν βγήκε
        //    ποτέ από τη συνάρτηση**. Το OpenID AuthZEN 1.0 κάνει το `context`
        //    των λόγων **προαιρετικό**· εδώ είναι το μόνο που κάνει την άρνηση
        //    λέξιμη — και ο **μόνος** καταναλωτής του `PermissionSource`.
        //    ⚠️ Η ετυμηγορία δεν αλλάζει: κρίνεται το ίδιο `granted`.
        const decision = await checkPermission(ctx, permission, permissionOpts, cache);
        if (!decision.granted) {
          logger.warn('[withAuth] Permission denied', {
            uid: ctx.uid,
            permission,
            reason: decision.reason,
            source: decision.source ?? null,
            globalRole: ctx.globalRole,
          });
          const errorResponse = options.forbiddenResponse
            ? options.forbiddenResponse(permission)
            : createForbiddenResponse(permission);

          return errorResponse as NextResponse<ErrorResponse>;
        }
        const grant = projectGrantOf(decision, permission, permissionOpts.projectId);
        if (grant) projectGrants.push(grant);
      }
    }

    // Step 6: Call handler — ΜΙΑ φορά ανά `Idempotency-Key` (ADR-853 Ε3) — με κεντρικό χειρισμό σφαλμάτων
    return (await runIdempotently(request, ctx.uid, options.idempotency, async () => {
      const execution = await executeHandler(request, () => handler(request, ctx, cache, routeContext), {
        userId: ctx.uid,
        metadata: { globalRole: ctx.globalRole, companyId: ctx.companyId },
      });
      // ADR-926 Κ8 — μέσα στο σύνορο ιδεμποτίας: η επανάληψη με ίδιο κλειδί δεν γράφει δεύτερη γραμμή.
      if (request.method !== 'GET' && execution.response.ok) {
        await recordProjectGrants(projectGrants, request.nextUrl.pathname, ctx);
      }
      return execution;
    })) as NextResponse<T | ErrorResponse>;
  };
}

/**
 * Require specific permissions for an API route.
 *
 * Convenience wrapper for common permission patterns.
 *
 * @param permissions - Required permission(s)
 * @param handler - Authenticated handler
 * @returns Wrapped handler
 *
 * @example
 * ```typescript
 * export const DELETE = requirePermissions(
 *   'projects:projects:delete',
 *   async (request, ctx, cache) => {
 *     // Delete project...
 *     return NextResponse.json({ deleted: true });
 *   }
 * );
 * ```
 */
export function requirePermissions<T = unknown, R = unknown>(
  permissions: PermissionId | PermissionId[],
  handler: AuthenticatedHandler<T, R>
): (request: NextRequest, routeContext?: R) => Promise<NextResponse<T | ErrorResponse>> {
  return withAuth(handler, { permissions });
}

// =============================================================================
// UTILITY FUNCTIONS
// =============================================================================

/**
 * Extract bearer token from request.
 * Useful for manual token validation scenarios.
 *
 * @param request - NextRequest
 * @returns Token string or null
 */
export function extractToken(request: NextRequest): string | null {
  return extractBearerToken(request);
}

/**
 * Get authenticated context from request.
 * Returns null if not authenticated.
 *
 * @param request - NextRequest
 * @returns AuthContext or null
 */
export async function getAuthContext(request: NextRequest): Promise<AuthContext | null> {
  const ctx = await buildRequestContext(request);
  return isAuthenticated(ctx) ? ctx : null;
}
