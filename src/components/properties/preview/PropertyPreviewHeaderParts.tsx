'use client';

/**
 * @fileoverview **Τα κομμάτια της κεφαλίδας προεπισκόπησης** που χρειάζονται δεδομένα και λεξιλόγιο ακινήτων —
 *   μικρογραφία + γραμμή στοιχείων. Φορτώνονται **ΜΟΝΟ** μέσα από το δυναμικό σύνορο του {@link PropertyPreviewHeader}.
 * @related PropertyPreviewHeader.tsx (το κέλυφος) · PropertyPreviewCard.tsx (τα κοινά `PreviewCover` · `usePropertyPreviewDetails`)
 * @module components/properties/preview/PropertyPreviewHeaderParts
 *
 * 🔑 **ΕΝΑ αίτημα για τα δύο κομμάτια**: και τα δύο καλούν `usePropertyPreview(propertyId)` — κοινή μνήμη συνεδρίας και
 *   κοινή υπόσχεση (`inflight`), και ο batcher συνενώνει τις κεφαλίδες της ίδιας κύλισης σε ΕΝΑ HTTP (ADR-958 §3.4).
 * 🔑 **Σταθερό πλαίσιο σε κάθε κατάσταση** (φόρτωση · φωτογραφία · χάρτης · αποτυχία) — η κεφαλίδα δεν «πηδά».
 */

import React from 'react';

import { usePropertyPreview } from '@/hooks/properties/usePropertyPreview';

import { COVER_FRAME, PreviewCover, usePropertyPreviewDetails } from './PropertyPreviewCard';
import type { PropertyPreview } from '@/lib/properties/property-preview-request';

/**
 * Το πλάτος απόδοσης της μικρογραφίας — **ίδιο** με το `PROPERTY_PREVIEW_THUMB_WIDTH_CLASS` του κελύφους, ώστε ο browser
 * να διαλέξει από το `srcset` το μικρό παράγωγο (όχι αυτό των 20rem της κάρτας).
 */
const THUMB_SIZES = '(min-width: 640px) 7rem, 5rem';

/** Η μικρογραφία: φωτογραφία ή χάρτης θέσης· φόρτωση = παλμός, αποτυχία = ουδέτερο πλαίσιο (το όνομα ήδη φαίνεται). */
export function PreviewThumbnail({ propertyId }: { readonly propertyId: string }): React.ReactElement {
  const state = usePropertyPreview(propertyId);
  if (state.kind === 'ready') return <PreviewCover preview={state.preview} sizes={THUMB_SIZES} />;
  const pulse = state.kind === 'loading' ? 'motion-safe:animate-pulse' : '';
  return <span aria-hidden="true" className={`${COVER_FRAME} block rounded-md bg-muted ${pulse}`} />;
}

function DetailsList({ facts }: { readonly facts: PropertyPreview['facts'] }): React.ReactElement | null {
  const details = usePropertyPreviewDetails(facts);
  if (details.length === 0) return null;
  return (
    <ul className="m-0 flex list-none flex-wrap gap-x-2 p-0 text-xs text-muted-foreground">
      {details.map((text) => <li key={text}>{text}</li>)}
    </ul>
  );
}

/** Τύπος · εμβαδόν · όροφος — μόνο όταν έχουν έρθει (καμία κενή γραμμή που γεμίζει αργότερα). */
export function PreviewDetailsLine({ propertyId }: { readonly propertyId: string }): React.ReactElement | null {
  const state = usePropertyPreview(propertyId);
  return state.kind === 'ready' ? <DetailsList facts={state.preview.facts} /> : null;
}
