'use client';

/**
 * @fileoverview Η τεμπέλικη **επιφάνεια** του εξωφύλλου της κάρτας φακέλου (ADR-866 §2.13 · ADR-744 §27 · ADR-280 §11.8 Β4.1).
 * @module components/property-dossier/dossier-card-surfaces
 *
 * Ό,τι λέει το εξώφυλλο («Χωρίς εικόνα ακόμη» · «Πρόσθεσε φωτογραφίες») φτάνει **μόνο** στον πελάτη, μετά την ανάγνωση
 * των αρχείων — δεν ζωγραφίζεται ποτέ στο πρώτο καρέ. Μετρημένο με τον γεννήτορα (2026-11-30): με **στατική** εισαγωγή
 * το slice της `/dossiers` έβγαινε 6210 bytes (ταβάνι 6192)· με σκέτο `next/dynamic` +2 τριάδες χρέους εισδοχής
 * (332 > 330). Εδώ κώδικας και κείμενα (`property-market`) ταξιδεύουν ως **ένα** αίτημα.
 *
 * 🔑 **Χωριστό μητρώο από το `dossier-surfaces.tsx`**: εκείνο έχει fallback που μιλά `property-market`
 * (`DossierTabLoading`) — αν η λίστα το εισήγαγε, τα κείμενά του θα έμπαιναν στο slice της `/dossiers`.
 * Το fallback εδώ είναι το ουδέτερο πλαίσιο 3:2, **χωρίς** κείμενο.
 *
 * ⚠️ Δηλωμένο στο `lazyRouteRegistries` (`scripts/lib/i18n-shell-slice/config.js`) — αλλιώς ο γεννήτορας αρνείται.
 */

import type { ComponentType } from 'react';

import { defineLazySurfaces } from '@/utils/lazyRouteFactory';
import type { FileRecord } from '@/types/file-record';
import type { PropertyDossier } from '@/types/property-dossier';

// ⚠️ Οι τύποι από καθαρό module, ποτέ από το component: ο γράφος της 3.34 μετρά και το `import type` ως ακμή.
import type { DossierCover } from './property-dossier-cover';
import { DossierCoverPending } from './property-dossier-cover-frame';

/** Τα props του εξωφύλλου — εδώ, ώστε κάρτα και component να συμφωνούν χωρίς η κάρτα να εισάγει το component. */
export interface PropertyDossierCardCoverProps {
  readonly dossier: Pick<PropertyDossier, 'id'>;
  /**
   * Η απάντηση του `dossierCoverCandidatesOf` — οι υποψήφιοι **με σειρά**· κενή λίστα ⇒ δηλωμένη απουσία. Η κάρτα δείχνει
   * τον πρώτο και προχωρά στον επόμενο **μόνο** όταν οι πηγές του εξαντληθούν (ποτέ βουβό πλαίσιο).
   *
   * 🔴 `'unknown'` ⇒ τα αρχεία **δεν διαβάστηκαν** (φορτώνουν ακόμη, ή η ανάγνωση απέτυχε): ουδέτερο πλαίσιο. Το
   * «Χωρίς εικόνα ακόμη» είναι **ισχυρισμός** για τον φάκελο — δεν λέγεται πριν ρωτηθεί, ούτε όταν δεν απάντησε κανείς.
   */
  readonly covers: readonly DossierCover<FileRecord>[] | 'unknown';
  /** Μόνο η **πρώτη** κάρτα της λίστας φορτώνει με υψηλή προτεραιότητα. */
  readonly priority?: boolean;
}

export const DossierCardSurfaces = defineLazySurfaces({
  /** Το εξώφυλλο της κάρτας «Οι φάκελοί μου» — όσο φτάνουν κώδικας + κείμενα, το ίδιο πλαίσιο 3:2. */
  PropertyDossierCardCover: {
    load: () =>
      import('@/components/property-dossier/PropertyDossierCardCover').then((mod) => ({
        default: mod.PropertyDossierCardCover,
      })),
    fallback: DossierCoverPending,
  },
});

// Το component με τα props του — το εργοστάσιο δέχεται οποιοδήποτε component, εδώ ξαναδένεται ο τύπος.
export const LazyPropertyDossierCardCover: ComponentType<PropertyDossierCardCoverProps> =
  DossierCardSurfaces.PropertyDossierCardCover;
