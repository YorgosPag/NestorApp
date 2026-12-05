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
import type { AuthContext, GlobalRole, PermissionId } from './types';

/**
 * Ό,τι δηλώνεται **στο σύνορο** και ρωτιέται **ίδιο** από το affordance. Το `WithAuthOptions` το **επεκτείνει** — τα
 * τρία πεδία ορίζονται εδώ μία φορά. `readonly` λίστες: τα ταβάνια (`ADMINISTRATIVE_ROLES` · `BYPASS_ROLES`) είναι
 * παγωμένα, και η δήλωση δεν τα αλλάζει ποτέ.
 */
export interface RoutePolicy {
  /** Ταβάνι ρόλου — ο χρήστης χρειάζεται **έναν** από αυτούς (Step 4). */
  readonly requiredGlobalRoles?: GlobalRole | readonly GlobalRole[];
  /**
   * Συνεδρία με δεύτερο παράγοντα (Step 4b · claim `mfaEnrolled` · ADR-868).
   *
   * 🔑 **Η δίδυμη πόρτα του `requireAdminForPage`**: η σελίδα της κονσόλας κρίνει ρόλο **και** MFA· μια διαδρομή που
   *    την εξυπηρετεί χωρίς MFA θα ήταν **πιο χαλαρή από την οθόνη της**. Δηλώνεται στο σύνορο, όπως το ταβάνι ρόλου —
   *    ποτέ `if` μέσα στον handler.
   */
  readonly requireMfa?: boolean;
  /** Ικανότητες — **όλες** πρέπει να δοθούν (Step 5). */
  readonly permissions?: PermissionId | readonly PermissionId[];
}

/** Σκέτη τιμή ή λίστα ⇒ λίστα. `typeof` και όχι `Array.isArray`: το δεύτερο δεν στενεύει σωστά τις `readonly` λίστες. */
export function listOf<T extends string>(declared: T | readonly T[] | undefined): readonly T[] | undefined {
  if (declared === undefined) return undefined;
  return typeof declared === 'string' ? [declared] : declared;
}

/** Η ετυμηγορία των Step 4 · 4b — ρητή, ώστε ο καλών να ξέρει **γιατί**. */
export type BoundaryCeilingDecision =
  | { readonly verdict: 'granted' }
  | { readonly verdict: 'denied-role-ceiling'; readonly requiredRoles: GlobalRole[] }
  | { readonly verdict: 'denied-mfa' };

const GRANTED: BoundaryCeilingDecision = { verdict: 'granted' };

/** Step 4 (ταβάνι ρόλου) → Step 4b (MFA). Καθαρή — καμία κλήση, κανένα log· ο καλών επιβάλλει. */
export function decideBoundaryCeiling(
  ctx: Pick<AuthContext, 'globalRole' | 'mfaEnrolled'>,
  policy: RoutePolicy,
): BoundaryCeilingDecision {
  // Αληθοτιμή, όχι `!== undefined`: ΑΚΡΙΒΩΣ η συνθήκη του Step 4 πριν την εξαγωγή (άγκυρα χαρακτηρισμού).
  const requiredRoles = policy.requiredGlobalRoles ? listOf(policy.requiredGlobalRoles) : undefined;
  if (requiredRoles !== undefined && !requiredRoles.includes(ctx.globalRole)) {
    // Αντίγραφο: η απάντηση άρνησης δεν κρατά αναφορά στο παγωμένο ταβάνι.
    return { verdict: 'denied-role-ceiling', requiredRoles: [...requiredRoles] };
  }
  if (policy.requireMfa === true && ctx.mfaEnrolled !== true) return { verdict: 'denied-mfa' };
  return GRANTED;
}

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
