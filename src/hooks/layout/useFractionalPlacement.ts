'use client';

/**
 * @fileoverview **Θέση στοιχείου σε κλάσματα του γονικού κουτιού** — `left/width/top/height` σε %, γραμμένα
 * προστακτικά (CSSOM) σε `useLayoutEffect`. Μια συνεχής θέση (κουτί σε λωρίδα, κεφαλή αναπαραγωγής, πλαίσιο κειμένου
 * πάνω στο καρέ) δεν είναι κλάση· και το inline `style` στο JSX απαγορεύεται (N.3).
 * @module hooks/layout/useFractionalPlacement
 *
 * 🔑 Πεδίο που λείπει ⇒ η ιδιότητα ΔΕΝ γράφεται· αν είχε γραφτεί από προηγούμενη τοποθέτηση, **καθαρίζεται**
 *   (`removeProperty`), ώστε να μη μείνει μπαγιάτικο πλάτος από άλλη χρήση του ίδιου στοιχείου.
 * 🔑 Μη πεπερασμένος αριθμός (NaN · ∞) ⇒ 0: ποτέ `NaN%` στο CSS, που ο browser θα αγνοούσε σιωπηλά.
 * 🔑 Καταναλωτές: οι λωρίδες του επεξεργαστή βίντεο (`lanes/`, ADR-957 §3.21) και το inline κείμενο στο καρέ
 *   (ADR-957 §3.27). Το `LaneSpan` (`{ start, width }`) ταιριάζει δομικά.
 * 🔑 `rotateDeg` (ADR-957 §3.30, προσθετικό): στροφή γύρω από το κέντρο του στοιχείου (`transform: rotate()`,
 *   δεξιόστροφα, σε px οθόνης ⇒ ένα τετράγωνο μένει τετράγωνο). Χωρίς αυτό δεν γράφεται `transform`· αν είχε
 *   γραφτεί, καθαρίζεται — ίδιος κανόνας με τα υπόλοιπα πεδία.
 */
import { useLayoutEffect, type RefObject } from 'react';

/** Κλάσματα 0…1 του γονικού κουτιού (positioned). */
export interface FractionalPlacement {
  /** Αριστερή άκρη. */
  readonly start: number;
  readonly width?: number;
  /** Πάνω άκρη. */
  readonly top?: number;
  readonly height?: number;
  /** Στροφή σε μοίρες γύρω από το κέντρο, δεξιόστροφα· απούσα ⇒ καμία. */
  readonly rotateDeg?: number;
}

/** Ένα κλάσμα ως ποσοστό CSS· μη πεπερασμένο ⇒ 0. */
export function fractionToPercent(value: number): string {
  return `${Number.isFinite(value) ? value * 100 : 0}%`;
}

function place(style: CSSStyleDeclaration, property: 'left' | 'width' | 'top' | 'height', value: number | undefined): void {
  if (value === undefined) style.removeProperty(property);
  else style.setProperty(property, fractionToPercent(value));
}

function turn(style: CSSStyleDeclaration, degrees: number | undefined): void {
  if (degrees === undefined) style.removeProperty('transform');
  else style.setProperty('transform', `rotate(${Number.isFinite(degrees) ? degrees : 0}deg)`);
}

export function useFractionalPlacement(ref: RefObject<HTMLElement | null>, placement: FractionalPlacement): void {
  const { start, width, top, height, rotateDeg } = placement;
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    place(element.style, 'left', start);
    place(element.style, 'width', width);
    place(element.style, 'top', top);
    place(element.style, 'height', height);
    turn(element.style, rotateDeg);
  }, [ref, start, width, top, height, rotateDeg]);
}
