/**
 * @fileoverview **Οι δηλώσεις πολιτικής των πράξεων της κονσόλας ρόλων** — ADR-801 §2.13 · ADR-244.
 * @module lib/auth/role-management-route-policies
 *
 * Μία δήλωση **ανά πράξη**, με δύο αναγνώστες: το σύνορο (`withAuth(h, X)`) και το affordance
 * (`affordanceOf(ctx, X)`) που λέει στην οθόνη αν να δείξει την ενέργεια (ADR-801 §2.12, πρότυπο
 * `workspace-route-policies.ts`). Όποιος αλλάξει το ταβάνι μιας πράξης αλλάζει **μαζί** και το κουμπί της.
 *
 * ⚠️ **ΤΑΒΑΝΙ, ΟΧΙ ΙΚΑΝΟΤΗΤΑ** (ADR-801 §2.11): τα `ADMINISTRATIVE_ROLES` · `BYPASS_ROLES` κρίνονται στο Step 4,
 *    **πριν** τις ικανότητες, άρα **δεν αγοράζονται** από extra permission στο claim.
 * ⚠️ **ΧΩΡΙΣ `server-only`**: το διαβάζει και ο client (C-γ). Το `RoutePolicy` μπαίνει μόνο ως τύπος.
 */

import { ADMINISTRATIVE_ROLES, BYPASS_ROLES } from './roles';
import type { RoutePolicy } from './route-policy';
import { MEMBER_MANAGEMENT_PERMISSION } from '@/lib/workspace/member-exit-policy';

/**
 * **Ανάγνωση της κονσόλας**: λίστα χρηστών · ιστορικό ρόλων · μέλη έργου (GET). Ο χώρος του αιτούντα
 * κρίνεται **μέσα** στον handler· εδώ μόνο το ταβάνι.
 */
export const ROLE_MANAGEMENT_READ = {
  requiredGlobalRoles: ADMINISTRATIVE_ROLES,
} as const satisfies RoutePolicy;

/**
 * **Εγγραφή στον λογαριασμό πλατφόρμας** ενός χρήστη: καθολικός ρόλος · κατάσταση · σύνολα δικαιωμάτων.
 * Μόνο η πλατφόρμα (ADR-801 §2.13: ο διαχειριστής χώρου δεν αναθέτει πάνω από το ταβάνι του).
 */
export const PLATFORM_ACCOUNT_WRITE = {
  requiredGlobalRoles: BYPASS_ROLES,
} as const satisfies RoutePolicy;

/** **Εξαγωγή του ιστορικού ρόλων** (CSV). Αναγνώστης affordance: `capabilities.canExport` (C-γ). */
export const AUDIT_LOG_EXPORT = {
  requiredGlobalRoles: BYPASS_ROLES,
} as const satisfies RoutePolicy;

/** **Εγγραφή μελών έργου** (POST). Αναγνώστης affordance: `capabilities.canWrite` (C-γ). */
export const PROJECT_MEMBERS_WRITE = {
  requiredGlobalRoles: BYPASS_ROLES,
} as const satisfies RoutePolicy;

/**
 * **Έγκριση / απόρριψη μέλους** του χώρου: `set-user-claims` · `workspace-access-requests/deny`. Ικανότητα, όχι
 * ταβάνι: το **τι** ανατίθεται το κρίνει ο κριτής `decideRoleGrant` (ADR-801 §2.13). Η ικανότητα έρχεται από το SSoT
 * της διαχείρισης μελών — ποτέ δεύτερο literal.
 */
export const MEMBER_APPROVAL = {
  permissions: MEMBER_MANAGEMENT_PERMISSION,
} as const satisfies RoutePolicy;
