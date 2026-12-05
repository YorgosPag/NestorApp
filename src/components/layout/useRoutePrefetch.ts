'use client';

/**
 * 🚀 ENTERPRISE: Route prefetching κατά την προσάρτηση του κελύφους.
 *
 * Εξήχθη από το `ConditionalAppShell.tsx` (ADR-777 §8.12, N.7.1).
 *
 * 🔑 **ΔΕΝ ΚΡΙΝΕΙ ΡΟΛΟ — ΡΩΤΑ ΤΗΝ ΠΟΡΤΑ** (ADR-801 §2.14 · CHECK 3.68 Κ1). Οι σελίδες διαχείρισης
 *    (`ADMIN_ROUTES`) προφορτώνονται σε όποιον θα άφηνε η πόρτα **`ROLE_MANAGEMENT_READ`** — η ίδια δήλωση που
 *    φυλά την κονσόλα ρόλων — μέσω του **ενός** κριτή `decideBoundaryCeiling`. Αλλάξει το ταβάνι της πόρτας,
 *    αλλάζει μαζί και το τι προφορτώνεται· ποτέ δεύτερη λίστα ρόλων εδώ.
 * ✂️ **Οι νεκροί κλάδοι `agent`/`sales`/`viewer`/`guest` αφαιρέθηκαν** (ADR-703 Π-17): κανένας
 *    `GLOBAL_ROLE` δεν τους έφτανε. Για τους τέσσερις ρόλους η συμπεριφορά είναι **ίδια** (άγκυρα
 *    `__tests__/useRoutePrefetch.test.tsx`).
 * 🔶 **Το legacy `'admin'` κρατά κλάδο συμβατότητας** — μία ισότητα, όχι σύνολο ρόλων: είναι ζωντανό στα
 *    **δεδομένα** (`users/dev-admin`, ADR-801 §2.3). Σβήνεται μαζί με τη Φάση 2β (ADR-801 §2.14).
 *
 * @module components/layout/useRoutePrefetch
 */

import { useEffect, useRef } from 'react';

import { useAuth } from '@/auth';
import { ROLE_MANAGEMENT_READ } from '@/lib/auth/role-management-route-policies';
import { decideBoundaryCeiling } from '@/lib/auth/route-policy-ceiling';
import { isValidGlobalRole } from '@/lib/auth/types';
import { preloadUserRoutes } from '@/utils/preloadRoutes';

type PreloadRole = 'admin' | 'user';

/** «Θα με άφηνε η πόρτα της κονσόλας;» ⇒ `'admin'` (σελίδες διαχείρισης) · αλλιώς `'user'`. */
function preloadRoleOf(globalRole: string | undefined, mfaEnrolled: boolean | undefined): PreloadRole {
  // Συμβατότητα με ΥΠΑΡΚΤΑ δεδομένα (`users/dev-admin`, `legacyRoleNames` του `.authority-registry.json`) — ως τη Φάση 2β.
  if (globalRole === 'admin') return 'admin';
  if (!globalRole || !isValidGlobalRole(globalRole)) return 'user';
  const decision = decideBoundaryCeiling({ globalRole, mfaEnrolled: mfaEnrolled === true }, ROLE_MANAGEMENT_READ);
  return decision.verdict === 'granted' ? 'admin' : 'user';
}

/**
 * Ενεργοποιεί background προμεταγλώττιση διαδρομών μόλις φορτωθεί ο χρήστης.
 * Pattern: SAP Fiori, Salesforce Lightning — περίμενε το auth, μετά prefetch.
 */
export function useRoutePrefetch(): void {
  const { user } = useAuth();
  const prefetchInitialized = useRef(false);

  useEffect(() => {
    // 🛡️ GUARD: χωρίς φορτωμένο χρήστη δεν ξέρουμε ρόλο, άρα δεν ξέρουμε τι να φέρουμε.
    if (!user) return;
    if (prefetchInitialized.current) return;
    prefetchInitialized.current = true;

    preloadUserRoutes(preloadRoleOf(user.globalRole, user.mfaEnrolled), user.companyId);
  }, [user]);
}
