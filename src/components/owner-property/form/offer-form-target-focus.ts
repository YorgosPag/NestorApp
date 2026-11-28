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

/** Πόσο το πολύ κρατάμε το σημείο στο κέντρο όσο η φόρμα ακόμη γεμίζει. Μετά, η οθόνη ανήκει στον άνθρωπο. */
const SETTLE_WINDOW_MS = 3000;

/** Ό,τι σημαίνει «ο άνθρωπος πήρε την οθόνη στα χέρια του» — από εκεί και πέρα δεν την ξανακουνάμε. */
const USER_TOOK_OVER = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

function centerOnScreen(field: HTMLElement): void {
  field.scrollIntoView?.({ block: 'center' });
}

/**
 * Κρατά το `field` στο κέντρο **όσο η φόρμα αλλάζει ύψος**, και επιστρέφει το «σταμάτα».
 *
 * 🔴 **Γιατί δεν αρκεί μία κύλιση** (μετρημένο στην παραγωγή, ADR-842 §7.7.7): στο `?edit=media` η κύλιση έγινε με
 * ύψος σελίδας 2037px και σταμάτησε στο **τέλος** της (916)· 190ms αργότερα φόρτωσε η λίστα αρχείων (2555px) και το
 * σημείο έμεινε στο 80% του ύψους της οθόνης. Χρονόμετρο («ξανακύλισε σε 300ms») θα ήταν μαντεψιά για το πότε
 * τελειώνει η φόρτωση — ο `ResizeObserver` **ρωτά τη διάταξη**.
 *
 * ⚠️ Σταματά στην **πρώτη** κίνηση του ανθρώπου: κύλιση που του παίρνει την οθόνη ενώ γράφει είναι χειρότερη από
 * σημείο λίγο εκτός κέντρου.
 */
function keepCenteredWhileSettling(field: HTMLElement, container: HTMLElement): () => void {
  if (typeof ResizeObserver === 'undefined') return () => undefined;
  const observer = new ResizeObserver(() => centerOnScreen(field));
  const stop = (): void => {
    observer.disconnect();
    window.clearTimeout(timer);
    for (const type of USER_TOOK_OVER) window.removeEventListener(type, stop, true);
  };
  const timer = window.setTimeout(stop, SETTLE_WINDOW_MS);
  for (const type of USER_TOOK_OVER) window.addEventListener(type, stop, { capture: true, passive: true });
  // Το δοχείο είναι `display: contents` (χωρίς κουτί ⇒ δεν «αλλάζει μέγεθος» ποτέ)· η φόρμα του πεδίου έχει.
  observer.observe(field.closest('form') ?? container);
  return stop;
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
    let stopSettling: (() => void) | null = null;
    const frame = requestAnimationFrame(() => {
      const form = container.current;
      const field = form
        ?.querySelector(`[${TARGET_ATTRIBUTE}="${request.target}"]`)
        ?.querySelector<HTMLElement>(FOCUSABLE);
      if (!form || !field) return;
      centerOnScreen(field);
      field.focus({ preventScroll: true });
      stopSettling = keepCenteredWhileSettling(field, form);
    });
    return () => {
      cancelAnimationFrame(frame);
      stopSettling?.();
    };
  }, [container, request]);
}
