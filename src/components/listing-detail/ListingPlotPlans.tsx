'use client';

/**
 * @fileoverview **Το τοπογραφικό διάγραμμα της αγγελίας** — χωριστά από τις κατόψεις (ADR-920 §14.13 Φ3).
 * @module components/listing-detail/ListingPlotPlans
 *
 * 🔑 **Όπως ξεχωρίζει η αγορά**: RESO `Media.ImageOf` `Plat Map` ≠ `Floor Plan` · Rightmove: κατόψεις σε δική τους θέση,
 * site plan χωριστά. Πριν, το τοπογραφικό τυπωνόταν «Κάτοψη 2» — και σε οικόπεδο, «Κάτοψη».
 * 🔍 **Μέσα σε καρτέλα, με μεγέθυνση**: ένα τοπογραφικό έχει όρια, διαστάσεις και όμορους που δεν διαβάζονται σε μικρογραφία.
 * ⛔ **Καμία αρίθμηση, κανένα σημείο λήψης**: τα σημεία λήψης ανήκουν στις κατόψεις (`listing-capture-spots`).
 */

import React from 'react';

import { useTranslation } from '@/i18n/hooks/useTranslation';
import { presentedDrawingsOf } from '@/lib/listings/listing-drawing-kind';
import { LISTING_PLOT_PLAN_PROVENANCE_KEYS } from '@/lib/listings/listing-material';
import { LISTING_PLOT_PLAN_KEYS } from '@/lib/listings/listing-plot-plan-keys';

import { ListingFloorplanFigure } from './ListingFloorplanFigure';
import { ListingZoomStage, ZOOM_STAGE_IMAGE } from './media/ListingZoomStage';
import type { ListingPlotPlansProps } from './plot-plan-surface-props';

const PLOT_PLAN_SIZES = '(min-width: 1024px) 60vw, 100vw';

/**
 * ⚠️ Φορτώνεται ΜΟΝΟ μέσω `plot-plan-surfaces` (`defineLazySurfaces`): κώδικας και `listing-detail` ως ένα αίτημα (CHECK 3.34).
 */
export default function ListingPlotPlans({ listing, embedded = false }: ListingPlotPlansProps) {
  // 🔑 Το εργοστάσιο ήδη περιμένει το `listing-detail` πριν από το mount — και η φιγούρα από κάτω λύνει το `alt` του
  //    τοπογραφικού από αυτό. Ο φρουρός μένει ως δεύτερη ζώνη: ποτέ ωμό κλειδί στην οθόνη (άλλη γλώσσα, αποτυχία λήψης).
  const { t, isNamespaceReady } = useTranslation(['listing-detail']);
  const shown = presentedDrawingsOf(listing, 'plot-plan');
  if (!isNamespaceReady || shown.length === 0) return null;
  const heading = t('listing-detail:plotPlan.heading', { count: shown.length });

  return (
    <section aria-label={heading} className="flex flex-col gap-2">
      {!embedded && <h2 className="text-sm font-medium text-foreground">{heading}</h2>}
      <ul className="m-0 flex list-none flex-col gap-4 p-0">
        {shown.map((plan) => (
          <li key={plan.value.url} className="flex flex-col gap-1">
            {embedded ? (
              <ListingZoomStage contentKey={plan.value.url}>
                {(sizes) => <ListingFloorplanFigure floorplan={plan} sizes={sizes} imageClassName={ZOOM_STAGE_IMAGE} />}
              </ListingZoomStage>
            ) : (
              <ListingFloorplanFigure floorplan={plan} sizes={PLOT_PLAN_SIZES} />
            )}
            <p className="m-0 text-xs text-muted-foreground">{t(LISTING_PLOT_PLAN_PROVENANCE_KEYS[plan.provenance])}</p>
          </li>
        ))}
      </ul>
      <p className="m-0 text-xs text-muted-foreground">{t(LISTING_PLOT_PLAN_KEYS[listing.authorship].note)}</p>
    </section>
  );
}
