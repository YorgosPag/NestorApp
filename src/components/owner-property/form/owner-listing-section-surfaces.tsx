'use client';

/**
 * @fileoverview Οι τεμπέλικες **ενότητες** της φόρμας αγγελίας (ADR-777 §8.94.11 · ADR-744 §27).
 * @module components/owner-property/form/owner-listing-section-surfaces
 *
 * 🔑 **Ενότητα υπό όρο ⇒ όριο κώδικα, όχι νέα σφράγιση.** Η ενότητα ΠΕΑ (πεδία + «Συμπλήρωση από ΠΕΑ» από τον φάκελο)
 * αποδίδεται μόνο όπου τίθεται η ερώτηση (`ownerListingSectionApplies` — όχι στο οικόπεδο) και μόνο στο δικό της βήμα.
 * Με στατική εισαγωγή έμπαινε στο slice της πρώτης φόρτωσης **κάθε** διαδρομής της φόρμας (`/offers/new` ·
 * `/listings/mandates/new` · `/offers/[offerId]`) και ξεπερνούσε το ταβάνι τους (CHECK 3.34 Κ2, μετρημένο). Με σκέτο
 * `next/dynamic` ο κώδικας έφευγε, αλλά τα κείμενα όχι: αδήλωτη αναμονή, αρνήθηκε η πύλη. Εδώ κώδικας και κείμενα
 * ταξιδεύουν ως **ένα** αίτημα· τα namespaces τα λέει ο παραγόμενος χάρτης `lazy-route-namespaces.json`.
 *
 * Λεπτό μητρώο: εισάγει μόνο το factory, την πρόταση αναμονής και τους τύπους των props.
 * ⚠️ Δηλωμένο στο `lazyRouteRegistries` (`scripts/lib/i18n-shell-slice/config.js`) — αλλιώς ο γεννήτορας αρνείται.
 */

import React, { type ComponentType } from 'react';

import { FormFieldset } from '@/components/shared/forms/form-field-primitives';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { defineLazySurfaces } from '@/utils/lazyRouteFactory';

import { offerFormTargetProps } from './offer-form-target-focus';
// ⚠️ Οι τύποι από αρχείο ΜΟΝΟ-τύπων, ποτέ από το component: ο γράφος της 3.34 μετρά και το `import type` ως ακμή.
import type { OwnerPropertyEnergyFieldProps } from './owner-listing-section-surface-props';

const K = 'property-market:offer.energy';

/**
 * Όσο φτάνουν κώδικας και κείμενα: **το ίδιο πλαίσιο** της ενότητας (τίτλος + οδηγία, λεξιλόγιο της σελίδας) και μία
 * πρόταση κατάστασης — καμία μετατόπιση διάταξης όταν φτάσει το σώμα. Ο στόχος βαθέος συνδέσμου (`?edit=energy`)
 * υπάρχει **ήδη** εδώ, ώστε η κύλιση/εστίαση να μη χάνει τον στόχο της όσο φορτώνει.
 */
export function OwnerListingEnergySectionPending() {
  const { t } = useTranslation(['property-market']);
  return (
    <div {...offerFormTargetProps('energy')}>
      <FormFieldset legend={t(`${K}.legend`)} help={t(`${K}.help`)}>
        <p role="status" className="m-0 text-sm text-muted-foreground">
          {t(`${K}.loading`)}
        </p>
      </FormFieldset>
    </div>
  );
}

export const OwnerListingSectionSurfaces = defineLazySurfaces({
  /** Η ενότητα ΠΕΑ της φόρμας αγγελίας — μόνο όπου τίθεται η ερώτηση και μόνο στο βήμα της. */
  OwnerListingEnergySection: {
    load: () =>
      import('@/components/owner-property/form/OwnerPropertyEnergyField').then((mod) => ({
        default: mod.OwnerPropertyEnergyField,
      })),
    fallback: OwnerListingEnergySectionPending,
  },
});

// Το component με τα props του — το εργοστάσιο δέχεται οποιοδήποτε component, εδώ ξαναδένεται ο τύπος.
export const LazyOwnerPropertyEnergyField: ComponentType<OwnerPropertyEnergyFieldProps> =
  OwnerListingSectionSurfaces.OwnerListingEnergySection;
