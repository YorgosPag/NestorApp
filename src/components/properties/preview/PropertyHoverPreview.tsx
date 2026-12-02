'use client';

/**
 * @fileoverview **Προεπισκόπηση ακινήτου στο hover/focus οποιουδήποτε συνδέσμου ακινήτου** — δίνεις `propertyId` και
 *   τον σύνδεσμο· τα υπόλοιπα (χρονισμός, προφόρτωση, κρυφή μνήμη, κάρτα) είναι ΕΝΑ σημείο για όλη την εφαρμογή.
 * @related components/ui/floating/HoverPreview.tsx · hooks/properties/usePropertyPreview.ts · PropertyPreviewCard.tsx
 * @module components/properties/preview/PropertyHoverPreview
 *
 * 🔑 **Η κάρτα είναι ΔΥΝΑΜΙΚΟ ΣΥΝΟΡΟ** (`next/dynamic`), όχι στατική εισαγωγή:
 *  - η σελίδα-ξενιστής **δεν** στέλνει τον κώδικα της κάρτας, του χάρτη θέσης και των λεξιλογίων της μέχρι το πρώτο
 *    hover (μια στήλη πίνακα δεν πληρώνει για κάρτα που ίσως δεν ανοίξει ποτέ)·
 *  - η κάρτα **δεν** μπαίνει στη στατική κλειστότητα της διαδρομής από την οποία παράγεται το i18n route slice (ADR-744
 *    §15 · CHECK 3.34): η ετικέτα τύπου ακινήτου είναι δυναμικό κλειδί και το λεξιλόγιο ακινήτων δεν ανήκει στο slice
 *    κάθε σελίδας που έχει σύνδεσμο ακινήτου.
 * 🚀 **Η πρόθεση ζεσταίνει ΚΑΙ τα δύο** (`onIntent`): τα δεδομένα (`prefetchPropertyPreview`) **και** το chunk της κάρτας
 *   (`loadPanel`) — στα 500 ms του ανοίγματος είναι συνήθως και τα δύο έτοιμα.
 */

import React, { useCallback } from 'react';
import dynamic from 'next/dynamic';

import { HoverPreview } from '@/components/ui/floating/HoverPreview';
import { prefetchPropertyPreview } from '@/hooks/properties/usePropertyPreview';

/** Ο ΕΝΑΣ φορτωτής του chunk — τον καλούν και το `dynamic` και η πρόθεση, άρα ζητιέται μία φορά. */
const loadPanel = () => import('./PropertyPreviewCard').then((module) => module.PropertyPreviewPanel);

const PropertyPreviewPanel = dynamic(loadPanel, { ssr: false });

interface PropertyHoverPreviewProps {
  /** `prop_*` ή `ownp_*` — η πόρτα κρίνει κηδεμονία και για τα δύο. */
  readonly propertyId: string;
  /** Ο σύνδεσμος του ακινήτου — αποδίδεται αυτούσιος. */
  readonly children: React.ReactNode;
}

export function PropertyHoverPreview({ propertyId, children }: PropertyHoverPreviewProps): React.ReactElement {
  const onIntent = useCallback(() => {
    prefetchPropertyPreview(propertyId);
    // Αποτυχία φόρτωσης εδώ δεν είναι σφάλμα: το `dynamic` θα το ξαναζητήσει στο άνοιγμα και θα το αναφέρει εκείνο.
    loadPanel().catch(() => undefined);
  }, [propertyId]);
  return (
    <HoverPreview onIntent={onIntent} content={<PropertyPreviewPanel propertyId={propertyId} />}>
      {children}
    </HoverPreview>
  );
}
