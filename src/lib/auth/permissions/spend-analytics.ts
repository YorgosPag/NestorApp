import { ADMINISTRATIVE_ROLES } from '@/lib/auth/roles';
import { decideBoundaryCeiling, type RoutePolicy } from '@/lib/auth/route-policy-ceiling';
import { isValidGlobalRole } from '@/lib/auth/types';

/**
 * RBAC for Spend Analytics (ADR-331 D10=D · ADR-801 §2.15).
 * Cross-company financial data: restricted to company admin and super admin.
 * NOTE: accountant project-role support requires per-user Firestore lookup → Phase H.
 *
 * 🔑 **ΜΙΑ δήλωση, δύο αναγνώστες** (ADR-801 §2.12): οι πόρτες `GET /api/procurement/spend-analytics` και
 *    `…/export` τη δηλώνουν στο `withAuth` (Step 4)· η σελίδα ρωτά τον ΙΔΙΟ κριτή (`decideBoundaryCeiling`) πάνω
 *    στην ΙΔΙΑ δήλωση. Ποτέ δεύτερη λίστα ρόλων (CHECK 3.68 Κ1).
 * @see ADR-331 §4 D10
 */
export const SPEND_ANALYTICS_READ = {
  requiredGlobalRoles: ADMINISTRATIVE_ROLES,
} as const satisfies RoutePolicy;

/** Η σελίδα: «θα με άφηνε η πόρτα `SPEND_ANALYTICS_READ`;» — ρόλος εκτός `GLOBAL_ROLES` ⇒ όχι. */
export function canViewSpendAnalytics(globalRole: string, mfaEnrolled = false): boolean {
  if (!isValidGlobalRole(globalRole)) return false;
  return decideBoundaryCeiling({ globalRole, mfaEnrolled }, SPEND_ANALYTICS_READ).verdict === 'granted';
}
