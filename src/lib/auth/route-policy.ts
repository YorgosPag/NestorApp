import 'server-only';

/**
 * @fileoverview **Ο ΕΝΑΣ κριτής του «θα με άφηνε το σύνορο;»** — ADR-801 §2.12.
 * @module lib/auth/route-policy
 *
 * Μια διαδρομή που λέει στον browser `canEdit` ρωτά **ακριβώς** ό,τι θα ρωτούσε η πόρτα της εγγραφής — με την
 * **ΙΔΙΑ δήλωση πολιτικής** (`RoutePolicy`) που περνά στο `withAuth`. Πρότυπο Odoo `groups` (μία δήλωση ⇒ ορατότητα
 * **και** επιβολή) · Google Drive `capabilities.canEdit` (ο server απαντά, ο πελάτης διαβάζει) · AuthZEN 1.0
 * Evaluations / Cedar `isAuthorized` (ΕΝΑΣ PDP).
 *
 * 🔑 **Ο `withAuth` ΚΑΛΕΙ τον `decideBoundaryCeiling`** για τα Step 4 (ταβάνι ρόλου) και 4b (MFA) ⇒ η κρίση υπάρχει
 *    **μία** φορά· το affordance δεν είναι αντίγραφο της πόρτας, είναι η πόρτα ρωτημένη χωρίς να ανοίξει.
 * 🔑 **Σειρά = συμβόλαιο**: πρώτα το ταβάνι ρόλου, μετά ο δεύτερος παράγοντας — ο χρήστης χωρίς τον ρόλο μαθαίνει
 *    «όχι ρόλος», ποτέ «λείπει MFA» (ADR-868).
 * 🔑 **Ετυμηγορία, ποτέ `boolean`** (ADR-801 §4.1) — εκτός από το `affordanceOf`, που είναι **προβολή** για το UI.
 * ⛔ `permissionOptions` / `permissionResource` **δεν** χωρούν στον τύπο: το affordance κρίνει σε εμβέλεια
 *    **εταιρείας**, ποτέ ανά πόρο (ADR-801 §2.8). Πολιτική ανά πόρο δεν έχει νόημα πριν υπάρξει ο πόρος.
 * ⚠️ Εισάγεται **με διαδρομή** (`@/lib/auth/route-policy`), όχι από το barrel: τα route tests κάνουν
 *    `jest.mock('@/lib/auth', …)` και θα το έβλεπαν `undefined` (CHECK 3.30).
 */

import { checkPermission, createPermissionCache, type PermissionCache } from './permissions';
import { decideBoundaryCeiling, listOf, type RoutePolicy } from './route-policy-ceiling';
import type { AuthContext } from './types';

// 🔑 Ο καθαρός κριτής (Step 4 · 4b) ζει στο `route-policy-ceiling.ts`, χωρίς `server-only`, ώστε να τον ρωτά και ο
//    πελάτης (ADR-801 §2.14 · `useRoutePrefetch`). Επανεξάγεται εδώ: κάθε υπάρχων εισαγωγέας μένει ως έχει.
export { decideBoundaryCeiling, listOf };
export type { BoundaryCeilingDecision, RoutePolicy } from './route-policy-ceiling';

/**
 * **Θα άφηνε η πόρτα αυτόν τον άνθρωπο;** — η ίδια κρίση με το `withAuth` (4 · 4b · 5) πάνω στην ίδια δήλωση, χωρίς να
 * ανοίξει. Για τα πεδία `canEdit` των απαντήσεων: η οθόνη δεν δείχνει ενέργεια που ο server θα αρνηθεί.
 */
export async function affordanceOf(
  ctx: AuthContext,
  policy: RoutePolicy,
  cache: PermissionCache = createPermissionCache(),
): Promise<boolean> {
  if (decideBoundaryCeiling(ctx, policy).verdict !== 'granted') return false;
  for (const permission of listOf(policy.permissions) ?? []) {
    if (!(await checkPermission(ctx, permission, {}, cache)).granted) return false;
  }
  return true;
}
