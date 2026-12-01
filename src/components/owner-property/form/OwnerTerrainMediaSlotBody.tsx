'use client';

/**
 * @fileoverview **Το σώμα της θέσης «Ανάγλυφο»** στα «Μέσα αγγελίας» (ADR-866 §2.15 Φ2 · ADR-920 §14.14) — φορτώνεται
 * ΜΟΝΟ μέσα από την επιφάνεια `OwnerTerrainMediaSlot` (`./owner-media-slot-surfaces`), ποτέ στατικά.
 * @related improve/TerrainImproveSection (η ροή ανάγλυφου, ίδια με της «Βελτίωσε») ·
 *   components/listing-detail/terrain/ListingTerrainPanel (η δημόσια καρτέλα — όψη αγοραστή) ·
 *   ./OwnerListingMediaSlots (το στατικό πλαίσιο: τίτλος + κατάσταση)
 * @module components/owner-property/form/OwnerTerrainMediaSlotBody
 *
 * ⚡ **Γιατί όλο το σώμα πίσω από ΕΝΑ όριο**: η ροή κουβαλά `objective-value` + `TerrainSurveyImportPanel`
 *   (`terrain-survey` · `listing-detail`) και η όψη αγοραστή `listing-detail` — αφορούν μόνο ακίνητα με δικό τους έδαφος.
 *   Στατικά το slice της `/offers/[offerId]` έβγαινε 63069 > 49183 bytes (μετρημένο). Μία επιφάνεια ⇒ κώδικας και
 *   κείμενα σε **ένα** αίτημα, και ένα ζεύγος απογραφής αντί για δύο (ροή + όψη χωριστά).
 * 🔑 **Χωρίς το λεξιλόγιο της σελίδας**: η ετικέτα «Όπως το βλέπει ο αγοραστής» έρχεται έτοιμη από το πλαίσιο — αλλιώς η
 *   επιφάνεια θα περίμενε το `property-market` ως δικό της ζεύγος απογραφής (μετρημένο: 3 → 2 ζεύγη).
 * 🔑 **Κανένας νέος κριτής**: «τι φτάνει στον αγοραστή» = `presentableTerrain` (Α7), ο ίδιος με τη δημόσια καρτέλα.
 */

import React from 'react';

import { ListingTerrainPanel } from '@/components/listing-detail/terrain/ListingTerrainPanel';
import { presentableTerrain } from '@/lib/listings/listing-spatial-media';

import { useOwnerTerrainSubject } from '../improve/owner-improve-subject';
import { TerrainImproveSection } from '../improve/TerrainImproveSection';
import type { OwnerTerrainMediaSlotBodyProps } from './owner-media-slot-surface-props';

export function OwnerTerrainMediaSlotBody({
  property,
  publicListing,
  buyerViewLabel,
}: OwnerTerrainMediaSlotBodyProps): React.ReactElement {
  const subject = useOwnerTerrainSubject(property);
  const shown = publicListing.state === 'found' ? presentableTerrain(publicListing.listing) : null;
  return (
    <>
      {/* 🏔️ Φ3 — δέχεται «Δημιούργησε ανάγλυφο από αυτό» από τις γραμμές του ΙΔΙΟΥ φακέλου. */}
      <TerrainImproveSection subject={subject} lookup={publicListing} sourceRequestKey={property.dossierId ?? null} />
      {shown !== null && (
        <details className="flex flex-col gap-2">
          <summary className="cursor-pointer text-sm font-medium">{buyerViewLabel}</summary>
          <ListingTerrainPanel terrain={shown} />
        </details>
      )}
    </>
  );
}
