'use client';

/**
 * @fileoverview **Ο ΕΝΑΣ πυρήνας κάθε αγκυρωμένου αναδυόμενου**: θέση με `@floating-ui/react` και προαγωγή στο
 *   **top layer** (Popover API). Εξήχθη από το `AnchoredPopover` (ADR-750 §21.10) όταν απέκτησε δεύτερο καταναλωτή,
 *   την κάρτα προεπισκόπησης στο hover (`HoverPreview`).
 * @related AnchoredPopover.tsx (κλικ · light dismiss) · HoverPreview.tsx (hover · focus)
 * @module components/ui/floating/use-top-layer-floating
 *
 * 🔑 **Γιατί hook και όχι component**: οι δύο καταναλωτές θέλουν **διαφορετικές αλληλεπιδράσεις** πάνω στο ΙΔΙΟ
 *   `context` του floating-ui (`useDismiss` μόνο / `useHover` + `useFocus` + `useDismiss`). Οι αλληλεπιδράσεις
 *   δένονται στο context που γέννησε το `useFloating` — άρα το κοινό κομμάτι είναι το `useFloating` και η
 *   προαγωγή, όχι το `<div>`. Ένα component θα έκρυβε το context και θα ανάγκαζε δεύτερο `useFloating`.
 *
 * ⚠️ Η συμπεριφορά είναι **αυτούσια** η πριν της εξαγωγής: ίδιο κενό, ίδιο περιθώριο παραθύρου, ίδιο κάτω όριο ύψους,
 *   ίδια σειρά middleware. Οι λόγοι κάθε επιλογής ζουν στην κεφαλίδα του `AnchoredPopover`.
 */

import { useCallback, useLayoutEffect, useState } from 'react';
import {
  autoUpdate,
  flip,
  offset,
  shift,
  size,
  useFloating,
  type Placement,
  type UseFloatingReturn,
} from '@floating-ui/react';

/** Το κενό ανάμεσα στην άγκυρα και το popup — ίδιο με το «ξεκομμένο» της mini μπάρας. */
const ANCHOR_GAP_PX = 4;

/** Ελάχιστη απόσταση από κάθε χείλος του παραθύρου, για `flip` / `shift` / `size`. */
const VIEWPORT_PADDING_PX = 8;

/**
 * Κάτω όριο ύψους πριν το `size()` παραδοθεί — σε πολύ χαμηλό παράθυρο προτιμάμε μικρή επικάλυψη της άγκυρας από
 * popup μιας γραμμής με scrollbar.
 */
const MIN_USABLE_HEIGHT_PX = 120;

interface TopLayerFloatingOptions {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** Στοιχείο και όχι `ref`: το floating-ui πρέπει να **αντιδράσει** στην προσάρτηση. */
  readonly anchor: HTMLElement | null;
  readonly placement: Placement;
  /**
   * Θέση με `transform` (προεπιλογή του floating-ui) ή με `left`/`top` (`false`).
   * 🔴 **Όποιος κινεί το αναδυόμενο με CSS animation ΠΡΕΠΕΙ να δώσει `false`**: τα keyframes του `animate-in` γράφουν
   *    `transform` και έτσι παίρνουν τη θέση. Η κίνηση ξεκινά από το (0,0), και η κάρτα «πετά» από την πάνω αριστερή
   *    γωνία της οθόνης (μετρημένο ζωντανά 2026-12-02, ADR-958 §3.1).
   */
  readonly transform?: boolean;
}

interface TopLayerFloating extends UseFloatingReturn<HTMLElement> {
  /** Ο ref του αναδυόμενου — δένει το floating-ui **και** την προαγωγή στο top layer. */
  readonly setFloating: (node: HTMLDivElement | null) => void;
}

/**
 * Υποστηρίζει αυτός ο browser το Popover API; Ελέγχεται στο **ίδιο το στοιχείο**, η μόνη μορφή σωστή και σε jsdom.
 */
function supportsTopLayer(element: HTMLElement): boolean {
  return typeof (element as HTMLElement & { showPopover?: unknown }).showPopover === 'function';
}

export function useTopLayerFloating({
  open,
  onOpenChange,
  anchor,
  placement,
  transform = true,
}: TopLayerFloatingOptions): TopLayerFloating {
  const [floatingEl, setFloatingEl] = useState<HTMLDivElement | null>(null);

  const floating = useFloating<HTMLElement>({
    open,
    onOpenChange,
    placement,
    // `fixed`: το popup ζει στο top layer / στο `body`, χωρίς πρόγονο με θέση για να μετρηθεί σχετικά.
    strategy: 'fixed',
    transform,
    elements: { reference: anchor },
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(ANCHOR_GAP_PX),
      flip({ padding: VIEWPORT_PADDING_PX }),
      shift({ padding: VIEWPORT_PADDING_PX }),
      size({
        padding: VIEWPORT_PADDING_PX,
        apply({ availableHeight, elements }) {
          // Γεωμετρία από το παράθυρο — η μοναδική νόμιμη εγγραφή στυλ, που δεν εκφράζεται με κλάση.
          elements.floating.style.maxHeight = `${Math.max(MIN_USABLE_HEIGHT_PX, availableHeight)}px`;
        },
      }),
    ],
  });

  const { refs } = floating;
  const setFloating = useCallback(
    (node: HTMLDivElement | null) => {
      refs.setFloating(node);
      setFloatingEl(node);
    },
    [refs],
  );

  /**
   * Η προαγωγή στο **top layer**: από εδώ και πέρα κανένα `overflow`, `z-index` ή stacking context προγόνου δεν
   * αγγίζει το στοιχείο. `useLayoutEffect` ώστε να γίνει **πριν** το βάψιμο — αλλιώς ένα καρέ ψαλιδίζεται.
   */
  useLayoutEffect(() => {
    if (floatingEl === null || !supportsTopLayer(floatingEl)) return;
    floatingEl.setAttribute('popover', 'manual');
    floatingEl.showPopover();
    return () => {
      // Το `hidePopover` πετά αν το στοιχείο έχει ήδη αποσυνδεθεί από το document.
      if (floatingEl.isConnected) floatingEl.hidePopover();
    };
  }, [floatingEl]);

  return { ...floating, setFloating };
}
