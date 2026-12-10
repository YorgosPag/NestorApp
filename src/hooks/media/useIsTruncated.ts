'use client';
/**
 * @fileoverview **«Κόβεται αυτό το κείμενο;»** — μετρημένο πάνω στο στοιχείο, όχι μαντεμένο από το μήκος της συμβολοσειράς.
 * @related ADR-912 §12.6 (τίτλος της μπάρας του φύλλου κινητού, η πρώτη χρήση) · `useElementSize.ts` (ο ΕΝΑΣ παρατηρητής)
 *   · ADR-963 §4.8 (σημειώσεις λογαριασμού, η πρώτη κάθετη χρήση — `components/shared/ClampedText`)
 * @module hooks/media/useIsTruncated
 *
 * 🔑 **Η ερώτηση είναι του στοιχείου**: το ίδιο όνομα χωρά στα 390px και κόβεται στα 320px, χωρά χωρίς ενέργειες και
 *   κόβεται δίπλα σε δύο κουμπιά. Κανένα όριο χαρακτήρων δεν το απαντά (η HIG λέει «κάτω από 15 χαρακτήρες» ως **στόχο
 *   σύνταξης**, όχι ως κριτήριο απόδοσης).
 * 🔑 **Δύο άξονες, ΕΝΑΣ μετρητής**:
 *   - `inline` (προεπιλογή · `truncate`, μία γραμμή): `scrollWidth` > `clientWidth`.
 *   - `block` (`line-clamp-N`, πολλές γραμμές): `scrollHeight` > `clientHeight` — το `line-clamp` κόβει **κάθετα**, το
 *     πλάτος δεν ξεχειλίζει ποτέ.
 * ⚠️ Χωρίς διάταξη (SSR · jsdom) και τα δύο είναι `0` ⇒ `false`: ό,τι δεν μετρήθηκε δεν δηλώνεται κομμένο.
 */
import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';

import { useSizeObserver } from '@/hooks/media/useElementSize';

/** Κλασματικά μεγέθη (zoom · γραμματοσειρές) στρογγυλεύονται προς τα πάνω στο `scrollWidth`/`scrollHeight`. */
const ROUNDING_TOLERANCE_PX = 1;

/** Σε ποιον άξονα κόβεται το κείμενο: `inline` = `truncate` (μία γραμμή) · `block` = `line-clamp-N`. */
export type TruncationAxis = 'inline' | 'block';

export interface Truncation<E extends HTMLElement> {
  readonly ref: RefObject<E | null>;
  readonly truncated: boolean;
}

function overflows(element: HTMLElement, axis: TruncationAxis): boolean {
  return axis === 'block'
    ? element.scrollHeight > element.clientHeight + ROUNDING_TOLERANCE_PX
    : element.scrollWidth > element.clientWidth + ROUNDING_TOLERANCE_PX;
}

/** Το στοιχείο πρέπει να είναι **στημένο στο πρώτο render** του καλούντα (ο παρατηρητής δένεται μία φορά). */
export function useIsTruncated<E extends HTMLElement = HTMLElement>(axis: TruncationAxis = 'inline'): Truncation<E> {
  const ref = useRef<E | null>(null);
  const [truncated, setTruncated] = useState(false);

  const sync = useCallback(() => {
    const element = ref.current;
    if (!element) return;
    const next = overflows(element, axis);
    setTruncated((prev) => (prev === next ? prev : next));
  }, [axis]);

  useSizeObserver(ref, sync);
  // Κείμενο που αλλάζει μέσα σε κουτί που ΔΕΝ αλλάζει μέγεθος (ήδη κομμένο → άλλο κομμένο, ή κομμένο → χωρά στο ίδιο
  // πλάτος) δεν ξυπνά τον παρατηρητή. Η μέτρηση ξαναγίνεται μετά από κάθε render· κατάσταση αλλάζει μόνο αν αλλάξει η απάντηση.
  useLayoutEffect(sync);

  return { ref, truncated };
}
