'use client';

/**
 * @fileoverview **Η ΜΙΑ πλοήγηση των lightbox** — βήμα, πληκτρολόγιο, σάρωση (ADR-897 Φ4 · ADR-899 §9).
 * @related LightboxStepControls.tsx (τα κουμπιά + ο μετρητής) · καλούντες: shared/media/PhotoLightbox ·
 *   listings/media-thumbnail/ListingMediaLightbox
 * @module components/shared/media/lightbox-navigation
 *
 * 🔑 **Εξήχθη από το `PhotoLightbox`** τη μέρα που τη χρειάστηκε και ο θεατής της φόρμας (`ListingMediaLightbox`) — ένα
 *   σημείο απαντά «τι κάνει το → στο τελευταίο;», όχι δύο που αποκλίνουν.
 * ⚠️ **Καμία μετάφραση εδώ, επίτηδες**: το αρχείο εισάγεται **στατικά** από τον θεατή της φόρμας, και ο γεννήτορας του
 *   i18n slice ακολουθεί τη στατική κλειστότητα (CHECK 3.34). Τα κείμενα ζουν στο `LightboxStepControls`, που ο θεατής της
 *   φόρμας φορτώνει πίσω από `next/dynamic`.
 * ⌨️ ← / → πλοηγούν (WCAG 2.1.1). Στάση στο άκρο (`clamp`), όχι λούπα — όπως Google Photos · Zillow.
 * 👆 Στην αφή, σάρωση οριζόντια πάνω από {@link SWIPE_THRESHOLD_PX}· ποντίκι ⇒ τίποτα (έχει κουμπιά και πλήκτρα, 2.5.7).
 */

import { type KeyboardEvent, type PointerEvent, useRef } from 'react';

import { indexWithin } from '@/lib/array-utils';

/** Οριζόντια μετατόπιση (css px) πάνω από την οποία το άγγιγμα είναι σάρωση. */
export const SWIPE_THRESHOLD_PX = 48;

/** Ένα βήμα πίσω ή μπροστά. */
export type LightboxStep = -1 | 1;

export interface LightboxStepper {
  readonly step: (delta: LightboxStep) => void;
  /** Για το `onKeyDown` του διαλόγου: ← / →. */
  readonly onKeyDown: (event: KeyboardEvent) => void;
}

/**
 * **Το βήμα μέσα στη λίστα** — `index === null` (κλειστό) ⇒ τίποτα. Στο άκρο **καμία** κλήση `onNavigate`
 * (το ίδιο index δεν είναι αλλαγή).
 */
export function useLightboxStepper(
  index: number | null,
  total: number,
  onNavigate: (index: number) => void,
): LightboxStepper {
  const step = (delta: LightboxStep) => {
    if (index === null) return;
    const next = indexWithin(index + delta, total, 'clamp');
    if (next !== index) onNavigate(next);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowLeft') step(-1);
    else if (event.key === 'ArrowRight') step(1);
  };
  return { step, onKeyDown };
}

/** Σάρωση: θυμάται πού ξεκίνησε το άγγιγμα, κρίνει στο σήκωμα. Ποντίκι ⇒ τίποτα. */
export function useLightboxSwipe(onStep: (step: LightboxStep) => void) {
  const start = useRef<number | null>(null);
  return {
    onPointerDown: (event: PointerEvent) => { start.current = event.pointerType === 'mouse' ? null : event.clientX; },
    onPointerUp: (event: PointerEvent) => {
      if (start.current === null) return;
      const dx = event.clientX - start.current;
      start.current = null;
      if (Math.abs(dx) >= SWIPE_THRESHOLD_PX) onStep(dx < 0 ? 1 : -1);
    },
  };
}
