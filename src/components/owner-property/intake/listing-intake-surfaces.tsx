'use client';

/**
 * @fileoverview Η τεμπέλικη **πρόταση «Τι βρήκαμε»** της AI καταχώρησης (ADR-960 Φ3 · ADR-744 §27).
 * @module components/owner-property/intake/listing-intake-surfaces
 * @related ./ListingIntakePanel (ο καλών) · ./ListingIntakeReview (το σώμα) · ./listing-intake-surface-props (οι τύποι)
 *
 * 🔑 **Οθόνη υπό όρο ⇒ όριο κώδικα, όχι νέα σφράγιση.** Η πρόταση αποδίδεται **μόνο** αφού απαντήσει η AI — ποτέ στην
 * πρώτη βαφή της φόρμας. Με στατική εισαγωγή έμπαινε στο slice της πρώτης φόρτωσης του `/offers/new` και ξεπερνούσε το
 * ταβάνι του (CHECK 3.34 Κ2: 28499 > 27545 bytes, μετρημένο 2026-12-04). Η στρώση «Έχετε ήδη στοιχεία;» μένει στατική:
 * είναι ορατή με το άνοιγμα της σελίδας, και ένα όριο εκεί θα έδειχνε κενό στην πρώτη βαφή.
 * Κώδικας και κείμενα ταξιδεύουν ως **ένα** αίτημα· τα namespaces τα λέει ο παραγόμενος `lazy-route-namespaces.json`.
 *
 * ⚠️ Δηλωμένο στο `lazyRouteRegistries` (`scripts/lib/i18n-shell-slice/config.js`) — αλλιώς ο γεννήτορας αρνείται.
 */

import React, { type ComponentType } from 'react';

import { useTranslation } from '@/i18n/hooks/useTranslation';
import { defineLazySurfaces } from '@/utils/lazyRouteFactory';

import type { ListingIntakeReviewProps } from './listing-intake-surface-props';

const K = 'property-market:offer.intake';

/** Όσο φτάνουν κώδικας και κείμενα: η ίδια πρόταση κατάστασης με το κουμπί που μόλις πατήθηκε. */
export function ListingIntakeReviewPending() {
  const { t } = useTranslation(['property-market']);
  return (
    <p role="status" className="m-0 text-sm text-muted-foreground">
      {t(`${K}.proposing`)}
    </p>
  );
}

export const ListingIntakeSurfaces = defineLazySurfaces({
  /** Η πρόταση ανά πεδίο — μόνο αφού απαντήσει η AI. */
  ListingIntakeReview: {
    load: () =>
      import('@/components/owner-property/intake/ListingIntakeReview').then((mod) => ({
        default: mod.ListingIntakeReview,
      })),
    fallback: ListingIntakeReviewPending,
  },
});

// Το component με τα props του — το εργοστάσιο δέχεται οποιοδήποτε component, εδώ ξαναδένεται ο τύπος.
export const LazyListingIntakeReview: ComponentType<ListingIntakeReviewProps> = ListingIntakeSurfaces.ListingIntakeReview;
