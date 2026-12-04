'use client';

/**
 * @fileoverview Οι τεμπέλικες **επιφάνειες** του στούντιο βίντεο οντοτήτων (ADR-956 Δ58(1) · ADR-744 §27).
 * @module components/video-studio/video-studio-surfaces
 * @related ./company/CompanyReelDialog (το στούντιο «Reel εταιρείας»)
 *
 * 🔑 **Οθόνη από ενέργεια χρήστη ⇒ όριο κώδικα.** Το στούντιο κουβαλά τη μηχανή σύνθεσης, τον player, την εξαγωγή MP4 και
 *    το namespace `video-studio`/`files-media`· με στατική εισαγωγή θα έμπαιναν στο slice **κάθε** σελίδας επαφών
 *    (CHECK 3.34), ενώ χρειάζονται μόνο όταν πατηθεί «Δημιουργία Reel». Κώδικας και κείμενα ταξιδεύουν ως **ένα** αίτημα.
 * 🔑 Χωρίς fallback: ο καλών προσαρτά την επιφάνεια μόνο μετά το πρώτο κλικ, και το παράθυρο εμφανίζεται όταν φτάσει
 *    — καμία προσωρινή όψη μέσα στην κεφαλίδα (μετατόπιση διάταξης).
 *
 * ⚠️ Δηλωμένο στο `lazyRouteRegistries` (`scripts/lib/i18n-shell-slice/config.js`) — αλλιώς ο γεννήτορας αρνείται.
 */

import type { ComponentType } from 'react';

import { defineLazySurfaces } from '@/utils/lazyRouteFactory';

import type { CompanyReelDialogProps } from './company/company-reel-surface-props';
import type { ListingReelDialogProps } from './listing/listing-reel-surface-props';

export const VideoStudioSurfaces = defineLazySurfaces({
  /** Το στούντιο «Reel εταιρείας» — μόνο από το κουμπί της κεφαλίδας της εταιρείας του χώρου. */
  CompanyReelDialog: {
    load: () => import('@/components/video-studio/company/CompanyReelDialog').then((mod) => ({ default: mod.CompanyReelDialog })),
  },
  /** Το στούντιο «Reel αγγελίας» (ADR-961 Φ2) — μόνο από το κουμπί όποιου διαχειρίζεται την αγγελία. */
  ListingReelDialog: {
    load: () => import('@/components/video-studio/listing/ListingReelDialog').then((mod) => ({ default: mod.ListingReelDialog })),
  },
});

// Το component με τα props του — το εργοστάσιο δέχεται οποιοδήποτε component, εδώ ξαναδένεται ο τύπος.
export const LazyCompanyReelDialog: ComponentType<CompanyReelDialogProps> = VideoStudioSurfaces.CompanyReelDialog;
export const LazyListingReelDialog: ComponentType<ListingReelDialogProps> = VideoStudioSurfaces.ListingReelDialog;
