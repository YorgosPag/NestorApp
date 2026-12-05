'use client';

/**
 * @fileoverview Οι τεμπέλικες **επιφάνειες** της φωτογραφίας εταιρείας (ADR-957 §3.25 Β3 · ADR-744 §27).
 * @module components/contacts/details/company/company-photo-surfaces
 *
 * 🔑 Ο επιλογέας σημείου εστίασης (`property-market`) και τα σχήματα του Reel (`video-studio`) χρειάζονται **μόνο** όταν
 *    ανοίξει ο διάλογος λεπτομερειών μιας φωτογραφίας. Με στατική εισαγωγή έμπαιναν στην κλειστότητα κάθε σελίδας που
 *    ανοίγει φόρμα επαφής — ως και το DXFViewer μέσω `TabbedAddNewContactDialog` (CHECK 3.34: χρέος εισδοχής 335 > 332,
 *    μετρημένο). Εδώ κώδικας και κείμενα ταξιδεύουν ως **ένα** αίτημα· τα namespaces τα λέει ο παραγόμενος χάρτης
 *    `lazy-route-namespaces.json`.
 *
 * Λεπτό μητρώο: εισάγει μόνο το factory και τους τύπους των props.
 * ⚠️ Δηλωμένο στο `lazyRouteRegistries` (`scripts/lib/i18n-shell-slice/config.js`) — αλλιώς ο γεννήτορας αρνείται.
 */

import type { ComponentType } from 'react';

import { defineLazySurfaces } from '@/utils/lazyRouteFactory';

// ⚠️ Οι τύποι από αρχείο ΜΟΝΟ-τύπων, ποτέ από το component: ο γράφος της 3.34 μετρά και το `import type` ως ακμή.
import type { CompanyPhotoFocalPointFieldProps } from './company-photo-surface-props';

/**
 * Όσο φτάνουν κώδικας και κείμενα: ο χώρος του κουμπιού (ύψος `Button size="sm"`), χωρίς κείμενο — καμία μετατόπιση
 * διάταξης όταν φτάσει το χειριστήριο.
 */
function CompanyPhotoFocalPointPending() {
  return <span aria-hidden="true" className="block h-9" />;
}

export const CompanyPhotoSurfaces = defineLazySurfaces({
  /** Το σημείο εστίασης της φωτογραφίας — μόνο μέσα στον διάλογο λεπτομερειών και μόνο με `fileId`. */
  CompanyPhotoFocalPointField: {
    load: () =>
      import('@/components/contacts/details/company/CompanyPhotoFocalPointField').then((mod) => ({
        default: mod.CompanyPhotoFocalPointField,
      })),
    fallback: CompanyPhotoFocalPointPending,
  },
});

// Το component με τα props του — το εργοστάσιο δέχεται οποιοδήποτε component, εδώ ξαναδένεται ο τύπος.
export const LazyCompanyPhotoFocalPointField: ComponentType<CompanyPhotoFocalPointFieldProps> =
  CompanyPhotoSurfaces.CompanyPhotoFocalPointField;
