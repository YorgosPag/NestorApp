/**
 * @fileoverview **Ο καθαρός κριτής του ταβανιού του συνόρου** — ADR-801 §2.12 · §2.14.
 * @module lib/auth/route-policy-ceiling
 *
 * Τα Step 4 (ταβάνι ρόλου) και 4b (MFA) του `withAuth`, **χωρίς** `server-only`: καμία κλήση, κανένα log, καμία
 * εξάρτηση πέρα από τύπους. Ζει χωριστά από το `route-policy.ts` **μόνο** επειδή εκείνο φέρει `server-only` (το
 * `affordanceOf` καλεί τον `checkPermission` του server), ενώ αυτή την ερώτηση τη χρειάζεται **και ο πελάτης**:
 * το `useRoutePrefetch` ρωτά «θα με άφηνε η πόρτα `ROLE_MANAGEMENT_READ`;» για να αποφασίσει τι θα προφορτώσει.
 *
 * 🔑 **Μεταφέρθηκε αυτούσιο** από το `route-policy.ts` (εξαγωγή, όχι περικοπή). Το `route-policy.ts` το
 *    **επανεξάγει**, άρα κάθε υπάρχων εισαγωγέας (`middleware.ts` · routes · tests) μένει ως έχει.
 * ⚠️ **Ένας κριτής, όχι δεύτερος**: όποιος χρειάζεται το «θα με άφηνε το σύνορο;» το ρωτά **εδώ** (ή στο
 *    `affordanceOf` όταν η δήλωση έχει `permissions`) — ποτέ `X.includes(globalRole)` (CHECK 3.68 Κ1/Κ5).
 * ⚠️ Στον πελάτη η απάντηση είναι **ακριβής μόνο για δηλώσεις χωρίς `permissions`** (Step 5 = server). Για τις
 *    υπόλοιπες, ο πόρος στέλνει το affordance έτοιμο (`capabilities`, ADR-801 §2.13.2).
 */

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
