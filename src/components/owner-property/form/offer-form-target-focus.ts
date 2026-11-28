'use client';

/**
 * @fileoverview **Η φόρμα αγγελίας ανοίγει ΣΤΟ ΠΕΔΙΟ που ζητήθηκε** (ADR-842 §7.7.7).
 * @related ADR-842 §7.7.7 · `lib/owner-property/owner-property-routes` (`OFFER_FORM_TARGETS`)
 * @module components/owner-property/form/offer-form-target-focus
 *
 * Μια πρόταση του δείκτη πληρότητας («Υπνοδωμάτια») οδηγεί στο **πεδίο της**, όχι στην κορυφή μιας φόρμας όπου ο
 * άνθρωπος πρέπει να το ξαναβρεί (Airbnb listing checklist · LinkedIn profile strength: κάθε βήμα ανοίγει το δικό
 * του πεδίο).
 *
 * 🔑 **Ένα σημάδι, ένας αναγνώστης.** Το πεδίο δηλώνει ότι είναι στόχος με το {@link offerFormTargetProps}· ο
 * γάντζος βρίσκει το σημάδι και εστιάζει στο **πρώτο εστιάσιμο** στοιχείο μέσα του. Κανείς δεν γράφει επιλογέα με το
 * χέρι — ένα `[name="bedrooms"]` εδώ θα έσπαγε σιωπηλά την πρώτη φορά που το πεδίο άλλαζε υλοποίηση.
 */

import { useEffect, type RefObject } from 'react';

import type { OfferFormTarget } from '@/lib/owner-property/owner-property-routes';

const TARGET_ATTRIBUTE = 'data-offer-form-target';

const FOCUSABLE = [
  'input:not([type="hidden"]):not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'button:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

/**
 * Το σημάδι στόχου, για το περιτύλιγμα ενός πεδίου. `display: contents` ⇒ **καμία** αλλαγή στη διάταξη της φόρμας.
 */
export function offerFormTargetProps(
  target: OfferFormTarget,
): Readonly<Record<typeof TARGET_ATTRIBUTE, OfferFormTarget>> & { readonly className: string } {
  return { [TARGET_ATTRIBUTE]: target, className: 'contents' };
}

/**
 * Ένα αίτημα εστίασης. Το `nonce` ξεχωρίζει δύο διαδοχικά αιτήματα για το **ίδιο** σημείο — ο άνθρωπος που πατά ξανά
 * την ίδια πρόταση αφού έφυγε από το πεδίο πρέπει να ξαναγυρίσει εκεί.
 */
export interface OfferFormFocusRequest {
  readonly target: OfferFormTarget;
  readonly nonce: number;
}

/**
 * Εστιάζει στο σημείο `request.target` μέσα στο `container`, και το φέρνει στο κέντρο της οθόνης.
 *
 * ⚠️ Στόχος που δεν υπάρχει στη φόρμα (π.χ. «Υπνοδωμάτια» σε οικόπεδο) ⇒ **τίποτα**: η φόρμα ανοίγει κανονικά, στην
 * κορυφή της. Δεν εστιάζουμε σε «κάτι κοντινό» — θα ήταν ψέμα προς τον άνθρωπο για το πού τον στείλαμε.
 */
export function useOfferFormTargetFocus(
  container: RefObject<HTMLElement | null>,
  request: OfferFormFocusRequest | null,
): void {
  useEffect(() => {
    if (request === null) return undefined;
    // Ένα καρέ αργότερα: η φόρμα που μόλις άνοιξε έχει ζωγραφιστεί, και η εστίαση δεν χάνεται σε επανασχεδίαση.
    const frame = requestAnimationFrame(() => {
      const field = container.current
        ?.querySelector(`[${TARGET_ATTRIBUTE}="${request.target}"]`)
        ?.querySelector<HTMLElement>(FOCUSABLE);
      if (!field) return;
      field.scrollIntoView?.({ block: 'center' });
      field.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [container, request]);
}
