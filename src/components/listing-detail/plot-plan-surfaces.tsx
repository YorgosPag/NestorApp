'use client';

/**
 * @fileoverview Η τεμπέλικη **επιφάνεια** του τοπογραφικού διαγράμματος (ADR-920 §14.13 Φ3 · ADR-744 §27 · ADR-280 §11.8 Β4.1).
 * @module components/listing-detail/plot-plan-surfaces
 *
 * Το τοπογραφικό το έχουν λίγες αγγελίες, άρα δεν το πληρώνει κάθε σελίδα: ούτε η `/listing/[id]/floorplan` ούτε ο
 * προβολέας της `/listing/[id]` (καρτέλα «Τοπογραφικό»). Με σκέτο `next/dynamic` chunk και κείμενα (`listing-detail`) ήταν
 * δύο ανεξάρτητα αιτήματα που η σελίδα δεν περιμένει — μετρημένο: +2 τριάδες χρέους εισδοχής (332 > 330). Εδώ κώδικας και
 * κείμενα ταξιδεύουν ως **ένα** αίτημα· τα namespaces τα λέει ο παραγόμενος χάρτης `lazy-route-namespaces.json`.
 *
 * Λεπτό μητρώο: εισάγει μόνο το factory και τους τύπους των props.
 * ⚠️ Δηλωμένο στο `lazyRouteRegistries` (`scripts/lib/i18n-shell-slice/config.js`) — αλλιώς ο γεννήτορας αρνείται.
 */

import type { ComponentType } from 'react';

import { defineLazySurfaces } from '@/utils/lazyRouteFactory';

// ⚠️ Οι τύποι από αρχείο ΜΟΝΟ-τύπων, ποτέ από το component: ο γράφος της 3.34 μετρά και το `import type` ως ακμή.
import type { ListingPlotPlansProps } from './plot-plan-surface-props';

export const PlotPlanSurfaces = defineLazySurfaces({
  /** Τα τοπογραφικά της αγγελίας — χωρίς fallback: μια ενότητα που απλώς αργεί ένα καρέ (ποτέ «φορτώνει» για σχέδιο). */
  ListingPlotPlans: {
    load: () => import('@/components/listing-detail/ListingPlotPlans'),
  },
});

// Το component με τα props του — το εργοστάσιο δέχεται οποιοδήποτε component, εδώ ξαναδένεται ο τύπος.
export const LazyListingPlotPlans: ComponentType<ListingPlotPlansProps> = PlotPlanSurfaces.ListingPlotPlans;
