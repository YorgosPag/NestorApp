/**
 * @fileoverview **Το πλαίσιο του εξωφύλλου της κάρτας φακέλου** — ΜΙΑ τιμή για σκελετό και τελικό, και ο σκελετός του.
 * @related ADR-866 §2.13 · PropertyDossierCardCover.tsx · owner-property/owner-property-stats-pending (ίδιο ιδίωμα)
 * @module components/property-dossier/property-dossier-cover-frame
 *
 * 🔑 **Χωριστό αρχείο, ΧΩΡΙΣ κείμενο** (ADR-744 · CHECK 3.34 Κ2): το εξώφυλλο φορτώνεται πίσω από `next/dynamic`, γιατί
 * ό,τι λέει («Χωρίς εικόνα ακόμη») φτάνει **μόνο** στον πελάτη, μετά την ανάγνωση των αρχείων. Ο σκελετός όμως
 * αποδίδεται στην εκκίνηση — αν ζούσε στο ίδιο αρχείο με το εξώφυλλο, θα έσερνε τα κείμενά του στο route slice.
 *
 * Ίδιο κουτί 3:2 σε **κάθε** κατάσταση (σκελετός · εικόνα · απουσία) ⇒ καμία μετατόπιση διάταξης.
 */

import React from 'react';

import { LISTING_CARD_ASPECT_CLASS } from '@/components/search-results/listing-card-frame';

export const DOSSIER_COVER_FRAME = `${LISTING_CARD_ASPECT_CLASS} w-full overflow-hidden`;

/** Ουδέτερο πλαίσιο: το εξώφυλλο δεν είναι ακόμη γνωστό (φορτώνει ο κώδικας, ή τα αρχεία δεν διαβάστηκαν). */
export function DossierCoverPending(): React.ReactElement {
  return <div aria-hidden="true" className={`${DOSSIER_COVER_FRAME} bg-muted`} />;
}
