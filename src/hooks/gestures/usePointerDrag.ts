'use client';

/**
 * @fileoverview **Ένα σύρσιμο δείκτη με capture** — πάτημα → κίνηση (διαφορά από το σημείο πατήματος) → απελευθέρωση ή
 * ακύρωση. Η ΜΙΑ υλοποίηση για ό,τι σέρνεται μέσα σε ένα στοιχείο: κουτιά και λαβές των λωρίδων του επεξεργαστή
 * βίντεο (ADR-957 §3.21), λαβές fade της λωρίδας ήχου (§3.19), πλαίσια στρωμάτων πάνω στο καρέ (§3.27).
 * @module hooks/gestures/usePointerDrag
 *
 * 🔑 Ο καταναλωτής αποφασίζει αν ξεκινά σύρσιμο (`onStart` → context ή `null`): εκεί κρίνει στόχο (λαβή, `[data-…]`),
 *   κουμπί και κατάσταση. Μόνο κύριο κουμπί.
 * 🔑 Η διαφορά μετριέται από το σημείο πατήματος σε client px (κανένα drift από άθροισμα βημάτων)· ξένο `pointerId`
 *   αγνοείται (δεύτερο δάχτυλο).
 * 🔑 Τέλος = `commit` (pointerup) ή `cancel` (pointercancel · `lostpointercapture` χωρίς pointerup — ο browser πήρε
 *   πίσω το capture · αποπροσάρτηση · `cancel()` π.χ. Esc κατά το σύρσιμο, Figma): ο καταναλωτής γράφει ΜΙΑ εγγραφή
 *   ιστορίας στο commit και επαναφέρει στο cancel. Κανένα σύρσιμο δεν μένει ανοιχτό· το capture απελευθερώνεται πάντα.
 * 🔑 Αντιδρά μόνο σε σύρσιμο — ποτέ σε hover, που ζει στα δικά του handlers.
 *
 * Διαφορετικό από το `hooks/useDraggable` (θέση πάνελ στο παράθυρο, με όρια viewport).
 */
import { useCallback, useEffect, useMemo, useRef, type PointerEvent } from 'react';

export interface PointerDragDelta {
  readonly dx: number;
  readonly dy: number;
}

export type PointerDragOutcome = 'commit' | 'cancel';

/**
 * `A` = ό,τι δίνει ο καταναλωτής στο πάτημα για το συγκεκριμένο στοιχείο (π.χ. το κουτί της λωρίδας που πατήθηκε)·
 * `void` όταν ένα στοιχείο έχει ένα μόνο σύρσιμο.
 */
export interface PointerDragSpec<C, A = void> {
  /** Το πάτημα: context του συρσίματος, ή `null` ⇒ κανένα σύρσιμο (ούτε capture). */
  readonly onStart: (event: PointerEvent<HTMLElement>, arg: A) => C | null;
  readonly onMove: (ctx: C, delta: PointerDragDelta, event: PointerEvent<HTMLElement>) => void;
  readonly onEnd?: (ctx: C, outcome: PointerDragOutcome) => void;
}

/** Τα handlers που μπαίνουν (spread) στο στοιχείο που πατήθηκε — μόνο γεγονότα DOM. */
export interface PointerDragElementHandlers {
  readonly onPointerMove: (event: PointerEvent<HTMLElement>) => void;
  readonly onPointerUp: (event: PointerEvent<HTMLElement>) => void;
  readonly onPointerCancel: (event: PointerEvent<HTMLElement>) => void;
  /** Ο browser πήρε πίσω το capture χωρίς pointerup ⇒ `cancel`. */
  readonly onLostPointerCapture: (event: PointerEvent<HTMLElement>) => void;
}

export interface PointerDrag<A = void> {
  /** Καλείται από το `onPointerDown` του στοιχείου, με ό,τι αφορά το συγκεκριμένο πάτημα. */
  readonly begin: (event: PointerEvent<HTMLElement>, arg: A) => void;
  readonly handlers: PointerDragElementHandlers;
  /** Τερματίζει το τρέχον σύρσιμο ως `cancel` (π.χ. Esc). Χωρίς σύρσιμο ⇒ τίποτα. */
  readonly cancel: () => void;
  /** Γίνεται τώρα σύρσιμο; (ανάγνωση τη στιγμή του γεγονότος) */
  readonly isDragging: () => boolean;
}

interface ActiveDrag<C> {
  readonly pointerId: number;
  readonly originX: number;
  readonly originY: number;
  readonly element: HTMLElement;
  readonly ctx: C;
}

function release(element: HTMLElement, pointerId: number): void {
  if (element.hasPointerCapture(pointerId)) element.releasePointerCapture(pointerId);
}

export function usePointerDrag<C, A = void>(spec: PointerDragSpec<C, A>): PointerDrag<A> {
  const active = useRef<ActiveDrag<C> | null>(null);
  // Τα callbacks διαβάζονται τη στιγμή του γεγονότος: τα handlers μένουν σταθερά.
  const latest = useRef(spec);
  latest.current = spec;

  const finish = useCallback((outcome: PointerDragOutcome) => {
    const drag = active.current;
    if (!drag) return;
    active.current = null;
    release(drag.element, drag.pointerId);
    latest.current.onEnd?.(drag.ctx, outcome);
  }, []);

  const begin = useCallback((event: PointerEvent<HTMLElement>, arg: A) => {
    if (event.button !== 0 || active.current) return;
    const ctx = latest.current.onStart(event, arg);
    if (ctx === null) return;
    const element = event.currentTarget;
    active.current = { pointerId: event.pointerId, originX: event.clientX, originY: event.clientY, element, ctx };
    element.setPointerCapture(event.pointerId);
  }, []);

  const onPointerMove = useCallback((event: PointerEvent<HTMLElement>) => {
    const drag = active.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    latest.current.onMove(drag.ctx, { dx: event.clientX - drag.originX, dy: event.clientY - drag.originY }, event);
  }, []);

  const onPointerUp = useCallback((event: PointerEvent<HTMLElement>) => {
    if (active.current?.pointerId === event.pointerId) finish('commit');
    else release(event.currentTarget, event.pointerId);
  }, [finish]);

  const onPointerCancel = useCallback((event: PointerEvent<HTMLElement>) => {
    if (active.current?.pointerId === event.pointerId) finish('cancel');
    else release(event.currentTarget, event.pointerId);
  }, [finish]);

  // Μετά από δικό μας τέλος το `active` είναι ήδη `null` ⇒ το `lostpointercapture` που ακολουθεί δεν κάνει τίποτα.
  const onLostPointerCapture = useCallback((event: PointerEvent<HTMLElement>) => {
    if (active.current?.pointerId === event.pointerId) finish('cancel');
  }, [finish]);

  const cancel = useCallback(() => finish('cancel'), [finish]);
  const isDragging = useCallback(() => active.current !== null, []);

  // Αποπροσάρτηση στη μέση ενός συρσίματος ⇒ `cancel` (το στοιχείο φεύγει πριν έρθει οποιοδήποτε γεγονός).
  useEffect(() => () => finish('cancel'), [finish]);

  const handlers = useMemo(
    () => ({ onPointerMove, onPointerUp, onPointerCancel, onLostPointerCapture }),
    [onPointerMove, onPointerUp, onPointerCancel, onLostPointerCapture],
  );
  return { begin, handlers, cancel, isDragging };
}
