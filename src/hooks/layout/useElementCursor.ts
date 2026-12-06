'use client';

/**
 * useElementCursor — βάζει τιμή CSS `cursor` σε στοιχείο μέσω ref, χωρίς inline `style={{…}}` (N.3) (ADR-957 §3.30).
 *
 * Για τιμές που ΔΕΝ μπορούν να είναι κλάση: ένας κέρσορας PNG που γυρίζει σε συνεχή γωνία
 * (`@/lib/cursor/resize-cursor`) είναι data-URL, όχι λέξη του Tailwind. Ίδιο μοτίβο με το `useFractionalPlacement`:
 * `style.setProperty` σε layout effect (πριν το πρώτο paint ⇒ ποτέ ένα καρέ με λάθος κέρσορα), και καθάρισμα όταν η τιμή
 * γίνει `null` ή το στοιχείο φύγει.
 *
 * @module hooks/layout/useElementCursor
 */

import { useLayoutEffect, type RefObject } from 'react';

export function useElementCursor(ref: RefObject<HTMLElement | SVGElement | null>, cursor: string | null): void {
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    if (cursor === null) {
      element.style.removeProperty('cursor');
      return undefined;
    }
    element.style.setProperty('cursor', cursor);
    return () => element.style.removeProperty('cursor');
  }, [ref, cursor]);
}
