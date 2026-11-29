'use client';

/**
 * @fileoverview **Οι κινήσεις πάνω στην κάτοψη** — κλικ = θέση, σύρσιμο λαβών = κατεύθυνση/πεδίο, πληκτρολόγιο (ADR-897 Φ3).
 * @related CaptureSpotEditSurface.tsx · lib/listings/photo-capture-spot-edit (οι καθαρές πράξεις)
 * @module components/listings/capture-spots/use-capture-spot-gestures
 *
 * 📏 **Σε pixel της εικόνας μέσω του αντίστροφου πίνακα οθόνης του SVG** (ιδίωμα `TourPlanEditMap`): καμία δική μας
 *   αριθμητική κλίμακας/μετατόπισης που θα μπορούσε να αποκλίνει από ό,τι ζωγράφισε ο browser.
 * 🖱️ **Pointer Events + `setPointerCapture`** (μοτίβο `usePointerDragRelease`): δουλεύει με ποντίκι, αφή και γραφίδα, και
 *   το σύρσιμο δεν «χάνεται» όταν ο δείκτης βγει από τη λαβή.
 * ⌨️ **WCAG 2.1.1 · 2.5.7** — κάθε κίνηση έχει εναλλακτική **χωρίς σύρσιμο**: βέλη (θέση), `[` `]` (κατεύθυνση),
 *   `-` `+` (πεδίο), Delete (αφαίρεση). Και ο ρυθμιστής του επιθεωρητή δίπλα.
 */

import { type KeyboardEvent, type PointerEvent, type RefObject, useRef } from 'react';

import { degToRad } from '@/lib/geometry/angle';
import type { SourceFrame } from '@/lib/listings/capture-spot-frame';
import type { PhotoCaptureSpot } from '@/lib/listings/photo-capture-spot';
import {
  aimSpot,
  nudgeSpot,
  placeSpot,
  resizeSpotFov,
  rotateSpot,
  widenSpot,
  type ImageSize,
  type UnitPoint,
} from '@/lib/listings/photo-capture-spot-edit';

type DragKind = 'position' | 'aim' | 'fov';

const NUDGE = 0.01;
const NUDGE_FAST = 0.05;
const ROTATE = degToRad(1);
const ROTATE_FAST = degToRad(15);
const FOV_STEP = degToRad(1);
const FOV_STEP_FAST = degToRad(5);

const ARROWS: Readonly<Record<string, UnitPoint>> = {
  ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
};

export interface CaptureSpotGestureInput {
  readonly svgRef: RefObject<SVGSVGElement | null>;
  readonly image: ImageSize;
  readonly floorplanId: string;
  /** 📍 ADR-897 §3.7 — το παράθυρο της πηγής της εικόνας· η τοποθέτηση το σφραγίζει στη θέση. */
  readonly floorplanFrame: SourceFrame | null;
  /** `false` ⇒ καμία φωτογραφία επιλεγμένη: κλικ και πλήκτρα δεν κάνουν τίποτα. */
  readonly hasSelection: boolean;
  readonly selected: PhotoCaptureSpot | null;
  /** Το πεδίο που παίρνει μια **νέα** τοποθέτηση (από το EXIF όταν είναι γνωστό). */
  readonly initialFovRad?: number;
  readonly onChange: (next: PhotoCaptureSpot | null) => void;
}

/** Το σημείο του δείκτη σε κλάσματα της εικόνας — `null` όταν ο browser δεν δίνει πίνακα (δεν ζωγραφίστηκε ακόμη). */
function toUnit(svg: SVGSVGElement | null, event: PointerEvent, image: ImageSize): UnitPoint | null {
  const matrix = svg?.getScreenCTM() ?? null;
  if (matrix === null) return null;
  const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
  return { x: point.x / image.width, y: point.y / image.height };
}

/** Μέσα στην εικόνα; — τα κλάσματα έξω από το `[0, 1]` είναι το περιθώριο του πλαισίου. */
function insideImage(at: UnitPoint): boolean {
  return at.x >= 0 && at.x <= 1 && at.y >= 0 && at.y <= 1;
}

/** Τι κάνει ένα πλήκτρο στο επιλεγμένο σημείο — `undefined` ⇒ το πλήκτρο δεν είναι δικό μας. */
function keyEdit(spot: PhotoCaptureSpot, event: KeyboardEvent): PhotoCaptureSpot | null | undefined {
  const fast = event.shiftKey;
  const arrow = ARROWS[event.key];
  if (arrow !== undefined) return nudgeSpot(spot, arrow.x * (fast ? NUDGE_FAST : NUDGE), arrow.y * (fast ? NUDGE_FAST : NUDGE));
  switch (event.key) {
    case '[': case '{': return rotateSpot(spot, -(fast ? ROTATE_FAST : ROTATE));
    case ']': case '}': return rotateSpot(spot, fast ? ROTATE_FAST : ROTATE);
    case '-': case '_': return resizeSpotFov(spot, -(fast ? FOV_STEP_FAST : FOV_STEP));
    case '+': case '=': return resizeSpotFov(spot, fast ? FOV_STEP_FAST : FOV_STEP);
    case 'Delete': case 'Backspace': return null;
    default: return undefined;
  }
}

/**
 * Η κίνηση σε εξέλιξη: ποιο είδος, **ποιος δείκτης** την κατέχει, και η θέση **πριν** ξεκινήσει — για να αναιρεθεί αν
 * αποδειχθεί pinch (βλ. `begin`).
 */
interface ActiveGesture {
  readonly kind: DragKind;
  readonly pointerId: number;
  readonly before: PhotoCaptureSpot | null;
}

export function useCaptureSpotGestures(input: CaptureSpotGestureInput) {
  const drag = useRef<ActiveGesture | null>(null);

  /** Ακύρωση της κίνησης σε εξέλιξη: η θέση γυρίζει ακριβώς όπως ήταν, ο δείκτης αφήνεται. */
  const cancel = (gesture: ActiveGesture) => {
    drag.current = null;
    const svg = input.svgRef.current;
    if (svg?.hasPointerCapture(gesture.pointerId)) svg.releasePointerCapture(gesture.pointerId);
    input.onChange(gesture.before);
  };

  const apply = (kind: DragKind, at: UnitPoint) => {
    const { selected, floorplanId, floorplanFrame, image, initialFovRad, onChange } = input;
    if (kind === 'position') onChange(placeSpot(selected, floorplanId, at, initialFovRad, floorplanFrame));
    else if (selected !== null) onChange(kind === 'aim' ? aimSpot(selected, at, image) : widenSpot(selected, at, image));
  };

  const begin = (kind: DragKind) => (event: PointerEvent<SVGElement>) => {
    // ✌️ ADR-897 §3.11 — **δεύτερο δάχτυλο ⇒ ήταν pinch, όχι τοποθέτηση** (Procreate · Figma): η τοποθέτηση του πρώτου
    //   αναιρείται και το ζουμ το αναλαμβάνει το `useZoomPan` (γεγονότα αφής — ανεξάρτητα από το `stopPropagation`
    //   των pointer events). Η απόκριση μένει ΑΜΕΣΗ στο ένα δάχτυλο· τίποτα δεν περιμένει χρονόμετρο.
    const active = drag.current;
    if (active !== null && event.pointerType === 'touch' && event.pointerId !== active.pointerId) {
      cancel(active);
      return;
    }
    if (!input.hasSelection || event.button !== 0) return;
    const at = toUnit(input.svgRef.current, event, input.image);
    // 🔍 ADR-897 §3.11 — με ζουμ η επιφάνεια γεμίζει το πλαίσιο: πάτημα στο περιθώριο γύρω από την εικόνα δεν
    //   «κολλά» τη θέση στην άκρη της. (Το σύρσιμο που ΞΕΚΙΝΗΣΕ μέσα συνεχίζει να κόβεται στα όρια — `placeSpot`.)
    if (kind === 'position' && (at === null || !insideImage(at))) return;
    event.stopPropagation();
    drag.current = { kind, pointerId: event.pointerId, before: input.selected };
    input.svgRef.current?.setPointerCapture(event.pointerId);
    if (at !== null && kind === 'position') apply(kind, at);
  };

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const active = drag.current;
    if (active === null || event.pointerId !== active.pointerId) return;
    const at = toUnit(input.svgRef.current, event, input.image);
    if (at !== null) apply(active.kind, at);
  };

  const end = (event: PointerEvent<SVGSVGElement>) => {
    if (drag.current === null || event.pointerId !== drag.current.pointerId) return;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    if (input.selected === null) return;
    const next = keyEdit(input.selected, event);
    if (next === undefined) return;
    event.preventDefault();
    input.onChange(next);
  };

  return {
    /** Η επιφάνεια: πάτημα ⇒ η επιλεγμένη φωτογραφία πάει εκεί, και συνεχίζει να σύρεται. */
    onSurfacePointerDown: begin('position'),
    onHandlePointerDown: begin,
    onPointerMove,
    onPointerUp: end,
    onPointerCancel: end,
    onKeyDown,
  };
}
