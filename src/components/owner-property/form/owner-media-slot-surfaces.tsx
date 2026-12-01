'use client';

/**
 * @fileoverview Η τεμπέλικη **επιφάνεια** της θέσης «Ανάγλυφο» στα «Μέσα αγγελίας» (ADR-866 §2.15 Φ2 · ADR-744 §27).
 * @module components/owner-property/form/owner-media-slot-surfaces
 *
 * 🔑 **ΟΛΟ το σώμα της θέσης, μία επιφάνεια**: η ροή ανάγλυφου (`TerrainImproveSection`, ίδια με της «Βελτίωσε») και η
 * όψη αγοραστή (η ΙΔΙΑ δημόσια καρτέλα `ListingTerrainPanel`). Αφορά μόνο ακίνητα με δικό τους έδαφος, άρα δεν το
 * πληρώνει κάθε σελίδα αγγελίας: κώδικας και κείμενα ταξιδεύουν ως **ένα** αίτημα· τα namespaces τα λέει ο παραγόμενος
 * χάρτης `lazy-route-namespaces.json`. Στατικά το slice της `/offers/[offerId]` έβγαινε 63069 > 49183 bytes (μετρημένο).
 *
 * Λεπτό μητρώο: εισάγει μόνο το factory, τη μία πρόταση αναμονής και τους τύπους των props.
 * ⚠️ Δηλωμένο στο `lazyRouteRegistries` (`scripts/lib/i18n-shell-slice/config.js`) — αλλιώς ο γεννήτορας αρνείται.
 */

import React, { type ComponentType } from 'react';

import { useTranslation } from '@/i18n/hooks/useTranslation';
import { defineLazySurfaces } from '@/utils/lazyRouteFactory';

// ⚠️ Οι τύποι από αρχείο ΜΟΝΟ-τύπων, ποτέ από το component: ο γράφος της 3.34 μετρά και το `import type` ως ακμή.
import type { OwnerTerrainMediaSlotBodyProps } from './owner-media-slot-surface-props';

/** Όσο φτάνουν κώδικας και κείμενα της θέσης — μία πρόταση κατάστασης (λεξιλόγιο της σελίδας), ποτέ κενό. */
export function OwnerTerrainMediaSlotPending() {
  const { t } = useTranslation(['property-market']);
  return (
    <p role="status" className="m-0 text-sm text-muted-foreground">
      {t('property-market:offer.mediaSlots.terrain.loading')}
    </p>
  );
}

export const OwnerMediaSlotSurfaces = defineLazySurfaces({
  /** Η ροή ανάγλυφου + η όψη αγοραστή, μόνο σε ακίνητο που κατέχει το έδαφός του (καταχωρητής θέσεων). */
  OwnerTerrainMediaSlot: {
    load: () =>
      import('@/components/owner-property/form/OwnerTerrainMediaSlotBody').then((mod) => ({
        default: mod.OwnerTerrainMediaSlotBody,
      })),
    fallback: OwnerTerrainMediaSlotPending,
  },
});

// Το component με τα props του — το εργοστάσιο δέχεται οποιοδήποτε component, εδώ ξαναδένεται ο τύπος.
export const LazyOwnerTerrainMediaSlot: ComponentType<OwnerTerrainMediaSlotBodyProps> =
  OwnerMediaSlotSurfaces.OwnerTerrainMediaSlot;
