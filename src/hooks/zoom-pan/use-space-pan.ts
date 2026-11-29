/**
 * @fileoverview **Space κρατημένο = προσωρινό «χέρι»** (Figma · Photoshop · Illustrator) — για τη χειρονομία `auxiliary`
 *   του `useZoomPan` (ADR-897 §3.11).
 * @module hooks/zoom-pan/use-space-pan
 *
 * - Ο listener ζει στο `window` όσο ο θεατής είναι ενεργός: το Space πρέπει να «οπλίζει» το χέρι **πριν** πατηθεί το
 *   ποντίκι, όπου κι αν είναι η εστίαση μέσα στο παράθυρο.
 * - ⚠️ Πεδίο κειμένου / κουμπί / επιλογή με εστίαση ⇒ το Space **τους ανήκει** (γράφεις κενό · πατάς κουμπί): δεν οπλίζει.
 * - Επανάληψη πλήκτρου (`repeat`) δεν ξαναγράφει κατάσταση· `blur` του παραθύρου αφοπλίζει (αλλιώς το χέρι «κολλά»
 *   όταν το keyup έπεσε σε άλλη εφαρμογή).
 */

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { consumesTypedCharacters } from '@/lib/a11y/keyboard-scope';

/**
 * Στοιχεία που **ενεργοποιούνται** με Space (WAI-ARIA APG) — συμπλήρωμα του `consumesTypedCharacters` (ADR-711 §5.6),
 * που απαντά μόνο για πεδία κειμένου / type-ahead.
 */
const SPACE_ACTIVATED = 'button, a[href], [role="button"], [role="checkbox"], [role="switch"], [role="tab"], [role="radio"], [role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"]';

/**
 * Το Space ανήκει στο στοιχείο με την εστίαση; — γράφει κενό, ή πατά κουμπί.
 * 🔑 Κουμπί που πήρε εστίαση **με το ποντίκι** (π.χ. μόλις πάτησες «μεγέθυνση») δεν είναι `:focus-visible` ⇒ το Space
 * οπλίζει το χέρι, όπως στη Figma. Με εστίαση **πληκτρολογίου** το Space πατά το κουμπί (WCAG 2.1.1) — δεν το κλέβουμε.
 */
function spaceBelongsTo(target: EventTarget | null): boolean {
  if (consumesTypedCharacters(target)) return true;
  if (!(target instanceof Element)) return false;
  const activated = target.closest(SPACE_ACTIVATED);
  if (activated === null) return false;
  try {
    return activated.matches(':focus-visible');
  } catch {
    return true; // μηχανή χωρίς `:focus-visible` ⇒ η ασφαλής πλευρά: το Space μένει στο κουμπί
  }
}

export interface SpacePan {
  /** Για το render (κέρσορας «χέρι», σβήσιμο των εργαλείων όσο κρατιέται). */
  readonly held: boolean;
  /** Για τα γεγονότα — ανάγνωση τη στιγμή του πατήματος. */
  readonly isHeld: () => boolean;
}

export function useSpacePan(enabled: boolean): SpacePan {
  const [held, setHeld] = useState(false);
  const heldRef = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    const set = (next: boolean) => {
      if (heldRef.current === next) return;
      heldRef.current = next;
      setHeld(next);
    };
    const onDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || spaceBelongsTo(e.target)) return;
      e.preventDefault(); // όχι κύλιση σελίδας / «κλικ» στο SVG με εστίαση
      if (!e.repeat) set(true);
    };
    const onUp = (e: KeyboardEvent) => { if (e.code === 'Space') set(false); };
    const onBlur = () => set(false);
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
      set(false);
    };
  }, [enabled]);

  const isHeld = useCallback(() => heldRef.current, []);
  return { held: enabled && held, isHeld };
}
