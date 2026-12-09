'use client';

/**
 * @fileoverview Η τεμπέλικη **επιφάνεια** «Η επαφή του χώρου» (ADR-951 · ADR-963 §4.8 · ADR-744 §27).
 * @module components/settings/company/self-contact/self-contact-surfaces
 *
 * 🔑 Η Ρύθμιση Λογιστικού → Τραπεζικοί λογαριασμοί δείχνει την κάρτα σύνδεσης **μόνο** όταν ο χώρος δεν έχει επαφή. Με
 *    σκέτο `next/dynamic` ο κώδικας έβγαινε από το slice αλλά τα κείμενα (`org-structure`) όχι — ωμό καρέ και αδήλωτη
 *    αναμονή (CHECK 3.34: χρέος εισδοχής 333 > 332, μετρημένο). Εδώ κώδικας και κείμενα ταξιδεύουν ως **ένα** αίτημα·
 *    τα namespaces τα λέει ο παραγόμενος χάρτης `lazy-route-namespaces.json`.
 * 🔑 Οι Ρυθμίσεις εταιρείας (`CompanyInfoTab`) εισάγουν το σώμα **στατικά** — εκεί η κάρτα είναι πάντα ορατή.
 *
 * Λεπτό μητρώο: εισάγει μόνο το factory και τους τύπους των props.
 * ⚠️ Δηλωμένο στο `lazyRouteRegistries` (`scripts/lib/i18n-shell-slice/config.js`) — αλλιώς ο γεννήτορας αρνείται.
 */

import type { ComponentType } from 'react';

import { defineLazySurfaces } from '@/utils/lazyRouteFactory';

// ⚠️ Οι τύποι από αρχείο ΜΟΝΟ-τύπων, ποτέ από το component: ο γράφος της 3.34 μετρά και το `import type` ως ακμή.
import type { SelfContactSectionProps } from './self-contact-surface-props';

/** Όσο φτάνουν κώδικας και κείμενα: ο χώρος της κάρτας, χωρίς κείμενο — καμία μετατόπιση διάταξης όταν φτάσει. */
function SelfContactSectionPending() {
  return <span aria-hidden="true" className="block h-40 animate-pulse rounded-md bg-muted" />;
}

export const SelfContactSurfaces = defineLazySurfaces({
  /** Η κάρτα σύνδεσης επαφής του χώρου — στη Ρύθμιση Λογιστικού, μόνο όταν ο χώρος δεν έχει επαφή. */
  SelfContactSection: {
    load: () =>
      import('@/components/settings/company/self-contact/SelfContactSection').then((mod) => ({
        default: mod.SelfContactSection,
      })),
    fallback: SelfContactSectionPending,
  },
});

// Το component με τα props του — το εργοστάσιο δέχεται οποιοδήποτε component, εδώ ξαναδένεται ο τύπος.
export const LazySelfContactSection: ComponentType<SelfContactSectionProps> = SelfContactSurfaces.SelfContactSection;
