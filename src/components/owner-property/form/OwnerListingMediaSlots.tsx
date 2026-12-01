'use client';

/**
 * @fileoverview **Οι θέσεις «Ανάγλυφο» και «Περιήγηση 360°» στα «Μέσα αγγελίας»** (ADR-866 §2.15 Φ2 · ADR-920 §14.14).
 * @related lib/listings/listing-media-slots (ποιες θέσεις ισχύουν · κατάσταση) · ./owner-media-slot-surfaces (το σώμα
 *   της θέσης «Ανάγλυφο», τεμπέλικα: ροή + όψη αγοραστή) · OwnerListingSectionEditor (ο γονέας)
 * @module components/owner-property/form/OwnerListingMediaSlots
 *
 * 🔑 **ΕΞΩ από τη φόρμα, επίτηδες**: ανάγλυφο και περιήγηση γράφονται **αμέσως** από τις δικές τους πόρτες, όχι με την
 *   «Αποθήκευση» της ενότητας — και ένα κουμπί χωρίς `type` μέσα σε `<form>` θα έκανε υποβολή. Ο γονέας τις αποδίδει
 *   κάτω από το `DraftFormShell`.
 * 🔑 **Κανένας νέος κριτής, καμία νέα ροή**: «ισχύει;» και «τι βλέπει ο αγοραστής;» από τον καταχωρητή θέσεων· το
 *   ανέβασμα είναι ο **ίδιος** `TerrainImproveSection`· η όψη αγοραστή η **ίδια** δημόσια καρτέλα (`ListingTerrainPanel`).
 * ⚡ **Στατικά ΜΟΝΟ τίτλος + κατάσταση** (λεξιλόγιο της σελίδας): το σώμα της θέσης «Ανάγλυφο» ζει πίσω από την
 *   επιφάνεια `OwnerTerrainMediaSlot` — στατικά έσερνε `objective-value` · `terrain-survey` · `listing-detail` στο slice
 *   της `/offers/[offerId]` (63069 > 49183 bytes, μετρημένο). ⚠️ Μην ξαναεισαγάγεις εδώ τη ροή ή την όψη αγοραστή.
 * 🔑 **Μία ζωντανή ανάγνωση**: η δημόσια αγγελία έρχεται από τη σελίδα (`usePublicListing`, μία φορά) — δύο listeners στο
 *   ίδιο έγγραφο θα ήταν δύο αλήθειες.
 */

import React from 'react';

import { COLOR_BRIDGE } from '@/design-system/color-bridge';
import { holdInViewWhileSettling } from '@/lib/dom/hold-in-view-while-settling';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { mediaSlotApplies, mediaSlotStatus, type ListingMediaSlotStatus } from '@/lib/listings/listing-media-slots';
import { offerTourHref } from '@/lib/owner-property/owner-property-routes';
import { cn } from '@/lib/utils';
import { Link } from '@/lib/workspace/navigation';
import { onTerrainSourceRequest, useTerrainSourceReceiver } from '@/components/terrain/survey-import/terrain-source-request';
import { LazyOwnerTerrainMediaSlot } from './owner-media-slot-surfaces';
// Ένα σχήμα props για πλαίσιο και σώμα — ο ίδιος ιδιοκτήτης, η ίδια ζωντανή ανάγνωση.
import type { OwnerTerrainMediaSlotProps as MediaSlotsProps } from './owner-media-slot-surface-props';

const K = 'property-market:offer.mediaSlots';
const SECONDARY = cn('inline-block rounded-md px-4 py-2 font-medium', COLOR_BRIDGE.action.secondary);

/** Η πρόταση κατάστασης μιας θέσης — «δεν έχει δημοσιευτεί η αγγελία» ≠ «δεν υπάρχει» (Φ1). */
function SlotStatus({ status }: { readonly status: ListingMediaSlotStatus }) {
  const { t } = useTranslation(['property-market']);
  return (
    <p role="status" data-media-slot-status={status.kind} className="m-0 text-sm text-muted-foreground">
      {t(`${K}.status.${status.kind}`)}
    </p>
  );
}

/** Μία θέση: τίτλος · κατάσταση · περιεχόμενο. */
function MediaSlot({ slotId, title, status, anchorRef, children }: {
  readonly slotId: string;
  readonly title: string;
  readonly status: ListingMediaSlotStatus;
  /** Για τη θέση που «έρχεται μπροστά» όταν της στέλνεται αρχείο (Φ3). */
  readonly anchorRef?: React.Ref<HTMLElement>;
  readonly children: React.ReactNode;
}) {
  const headingId = `media-slot-${slotId}-heading`;
  return (
    <section ref={anchorRef} aria-labelledby={headingId} data-media-slot={slotId} className="flex flex-col gap-3 rounded-lg border p-4">
      <header className="flex flex-col gap-1">
        <h4 id={headingId} className="m-0 text-base font-semibold">{title}</h4>
        <SlotStatus status={status} />
      </header>
      {children}
    </section>
  );
}

/**
 * 🏔️ ADR-866 §2.15 Φ3 — η θέση **δηλώνει ότι παραλαμβάνει** αρχεία του φακέλου της (μόνο τότε η γραμμή του τοπογραφικού
 * DXF δείχνει «Δημιούργησε ανάγλυφο από αυτό»), και σε κάθε νέο αίτημα **έρχεται μπροστά** — ο άνθρωπος βλέπει πού πήγε
 * το αρχείο. Την παραλαβή την κάνει το σώμα (τεμπέλικο)· εδώ μόνο δήλωση + κύλιση, χωρίς το λεξιλόγιο της ροής.
 */
function useTerrainSlotReceiver(dossierId: string | null): React.RefObject<HTMLElement | null> {
  const anchor = React.useRef<HTMLElement | null>(null);
  useTerrainSourceReceiver(dossierId);
  // Τη στιγμή του πατήματος, όχι σε effect: το σώμα-παιδί παραλαμβάνει (και σβήνει) το αίτημα στο ίδιο καρέ.
  // 🔴 Μία κύλιση ΔΕΝ αρκεί (μετρημένο 2026-12-01): στο κλικ η σελίδα κυλά ως 324px, η θέση είναι στα 1188px, και ψηλώνει
  //    ΜΕΤΑ με την ανάγνωση (~3,7 s) ⇒ η θέση κρατιέται μπροστά όσο μεγαλώνει και όσο κάτι μέσα της φορτώνει, ώσπου να
  //    κινηθεί ο άνθρωπος.
  React.useEffect(() => {
    if (dossierId === null) return undefined;
    let stopHolding: (() => void) | null = null;
    const unsubscribe = onTerrainSourceRequest(dossierId, () => {
      const slot = anchor.current;
      if (slot === null) return;
      stopHolding?.();
      stopHolding = holdInViewWhileSettling(slot, () => slot.scrollIntoView({ behavior: 'smooth', block: 'start' }), {
        // Ανάγνωση αρχείου · προεπισκόπηση: ήδη δηλώνουν `aria-busy` (SurveyFilePicker · TerrainPreview).
        isBusy: () => slot.querySelector('[aria-busy="true"]') !== null,
      });
    });
    return () => {
      unsubscribe();
      stopHolding?.();
    };
  }, [dossierId]);
  return anchor;
}

function TerrainSlot({ property, publicListing }: MediaSlotsProps) {
  const { t } = useTranslation(['property-market']);
  const anchor = useTerrainSlotReceiver(property.dossierId ?? null);
  return (
    <MediaSlot slotId="terrain" title={t(`${K}.terrain.title`)} status={mediaSlotStatus('terrain', publicListing)}
      anchorRef={anchor}>
      <LazyOwnerTerrainMediaSlot property={property} publicListing={publicListing} buyerViewLabel={t(`${K}.buyerView`)} />
    </MediaSlot>
  );
}

function TourSlot({ property, publicListing }: MediaSlotsProps) {
  const { t } = useTranslation(['property-market']);
  return (
    <MediaSlot slotId="tour360" title={t(`${K}.tour.title`)} status={mediaSlotStatus('tour360', publicListing)}>
      <Link href={offerTourHref(property.id)} className={cn(SECONDARY, 'self-start')}>
        {t(`${K}.tour.manage`)}
      </Link>
    </MediaSlot>
  );
}

/** Οι θέσεις που ζουν με δικές τους πόρτες, με τη σειρά του καταχωρητή (ανάγλυφο → περιήγηση). */
export function OwnerListingMediaSlots({ property, publicListing }: MediaSlotsProps): React.ReactElement {
  const { t } = useTranslation(['property-market']);
  return (
    <section aria-labelledby="owner-media-slots-heading" data-owner-media-slots="" className="flex flex-col gap-4">
      <h3 id="owner-media-slots-heading" className="m-0 text-lg font-semibold">{t(`${K}.heading`)}</h3>
      {mediaSlotApplies('terrain', property.type) && <TerrainSlot property={property} publicListing={publicListing} />}
      <TourSlot property={property} publicListing={publicListing} />
    </section>
  );
}
