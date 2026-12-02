'use client';

/**
 * @fileoverview **Η ΚΑΡΤΑ ΠΡΟΕΠΙΣΚΟΠΗΣΗΣ ΣΤΟ HOVER** — το γενικό primitive για κάθε σύνδεσμο οντότητας (ακίνητο σήμερα,
 *   επαφή/έργο αύριο). Τυλίγει τον σύνδεσμο **χωρίς να τον αλλάζει**: το κλικ πλοηγεί όπως πριν.
 * @related use-top-layer-floating.ts (θέση + top layer) · components/properties/preview/PropertyHoverPreview.tsx
 * @module components/ui/floating/HoverPreview
 *
 * 🏆 **Πρακτική των μεγάλων, μετρημένη και όχι αντιγραμμένη στα τυφλά**:
 *  - **Καθυστέρηση εμφάνισης ~500 ms** (Wikipedia Page Previews): κάτω από αυτό, το ποντίκι που απλώς διασχίζει τον
 *    πίνακα γεννά κάρτες κατά λάθος — η πιο τεκμηριωμένη ενόχληση του μοτίβου.
 *  - **Αφή ⇒ καμία κάρτα** (`mouseOnly`): σε οθόνη αφής δεν υπάρχει hover· το άγγιγμα ανοίγει τον σύνδεσμο (GitHub,
 *    Wikipedia, Radix HoverCard). Ό,τι δείχνει η κάρτα υπάρχει και στη σελίδα του προορισμού.
 *  - **WCAG 1.4.13 (AA)**: ανοίγει και με **εστίαση πληκτρολογίου** (`useFocus`), κλείνει με **Escape** χωρίς να
 *    μετακινηθεί δείκτης ή εστίαση (`useDismiss`), και **δεν κλείνει όταν ο δείκτης πάει πάνω της**.
 *
 * 🚀 **Πάνω από τους μεγάλους**:
 *  - **Ασφαλής διάδρομος** (`safePolygon`) αντί για σκέτη καθυστέρηση κλεισίματος: το ποντίκι πηγαίνει **διαγώνια**
 *    από τον σύνδεσμο στην κάρτα, περνώντας πάνω από γειτονικές γραμμές, χωρίς να την κλείσει (μοτίβο μενού macOS).
 *  - **Πρόθεση πριν την εμφάνιση** (`onIntent`, στα {@link HOVER_PREVIEW_TIMING.intentMs} ms): ο καταναλωτής ζητά τα
 *    δεδομένα **όσο μετρά η αναμονή**, άρα η κάρτα ανοίγει γεμάτη. Το κατώφλι κόβει τη «σάρωση» της στήλης — ένα
 *    ποντίκι που απλώς περνά δεν στέλνει αιτήματα (το πρόβλημα που κατέγραψε το Wikimedia, T70861).
 *  - **Top layer**: κανένα `overflow` προγόνου (π.χ. ο πίνακας) δεν ψαλιδίζει την κάρτα.
 *
 * ♿ **Η κάρτα είναι ΣΥΜΠΛΗΡΩΜΑΤΙΚΗ** (ίδιο δόγμα με το Radix HoverCard): δεν παίρνει εστίαση και δεν έχει χειριστήρια·
 *   ο αναγνώστης οθόνης φτάνει στην ίδια πληροφορία ακολουθώντας τον σύνδεσμο. Γι' αυτό **κανένας ρόλος διαλόγου**:
 *   ένα `aria-haspopup="dialog"` θα υποσχόταν διάλογο που δεν ανοίγει ποτέ με Enter.
 * ⚠️ Χωρίς `title=` (CHECK 3.23) και χωρίς ωμό `z-index` (CHECK 3.50 — το top layer το κάνει αδιάφορο· η εφεδρεία
 *   ζει στο κοινό `AnchoredPopover.module.css`).
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  FloatingPortal,
  safePolygon,
  useDismiss,
  useFocus,
  useHover,
  useInteractions,
  type Placement,
} from '@floating-ui/react';

import { cn } from '@/lib/utils';

import { useTopLayerFloating } from './use-top-layer-floating';
import styles from './AnchoredPopover.module.css';

/**
 * **Ο ΕΝΑΣ χρονισμός** κάθε κάρτας hover της εφαρμογής (ms).
 *  - `intentMs`: το ποντίκι **έμεινε** — ξεκινά η προφόρτωση δεδομένων.
 *  - `openMs`: η κάρτα εμφανίζεται (Wikipedia Page Previews).
 *  - `closeMs`: περιθώριο πριν κλείσει, πέρα από τον ασφαλή διάδρομο.
 */
const HOVER_PREVIEW_TIMING = { intentMs: 150, openMs: 500, closeMs: 150 } as const;

interface HoverPreviewProps {
  /** Ο σύνδεσμος — αποδίδεται αυτούσιος. */
  readonly children: React.ReactNode;
  /** Το περιεχόμενο της κάρτας — αποδίδεται **μόνο** όσο είναι ανοιχτή. */
  readonly content: React.ReactNode;
  /** Η πρόθεση: ο δείκτης έμεινε {@link HOVER_PREVIEW_TIMING.intentMs} ms ή ήρθε εστίαση πληκτρολογίου. */
  readonly onIntent?: () => void;
  readonly placement?: Placement;
  /** Το «δέρμα» της κάρτας (πλάτος, φόντο, περίγραμμα, σκιά) — του καταναλωτή, όπως στο `AnchoredPopover`. */
  readonly contentClassName?: string;
}

/** Η πρόθεση: δείκτης ποντικιού που **μένει**, ή εστίαση (το πληκτρολόγιο είναι πάντα σκόπιμο). */
function useIntent(anchor: HTMLElement | null, onIntent: (() => void) | undefined): void {
  const latest = useRef(onIntent);
  useEffect(() => {
    latest.current = onIntent;
  }, [onIntent]);

  useEffect(() => {
    if (anchor === null) return undefined;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const cancel = (): void => {
      if (timer === null) return;
      clearTimeout(timer);
      timer = null;
    };
    const onEnter = (event: PointerEvent): void => {
      if (event.pointerType !== 'mouse') return;
      cancel();
      timer = setTimeout(() => {
        timer = null;
        latest.current?.();
      }, HOVER_PREVIEW_TIMING.intentMs);
    };
    const onFocus = (): void => latest.current?.();
    anchor.addEventListener('pointerenter', onEnter);
    anchor.addEventListener('pointerleave', cancel);
    anchor.addEventListener('focusin', onFocus);
    return () => {
      cancel();
      anchor.removeEventListener('pointerenter', onEnter);
      anchor.removeEventListener('pointerleave', cancel);
      anchor.removeEventListener('focusin', onFocus);
    };
  }, [anchor]);
}

export function HoverPreview({
  children,
  content,
  onIntent,
  placement = 'bottom-start',
  contentClassName,
}: HoverPreviewProps): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<HTMLSpanElement | null>(null);

  const { setFloating, floatingStyles, context, isPositioned } = useTopLayerFloating({
    open,
    onOpenChange: setOpen,
    anchor,
    placement,
    // Θέση με `left`/`top`: το fade δεν πρέπει να διεκδικεί το `transform` (αλλιώς η κάρτα πετά από τη γωνία).
    transform: false,
  });

  const hover = useHover(context, {
    mouseOnly: true,
    delay: { open: HOVER_PREVIEW_TIMING.openMs, close: HOVER_PREVIEW_TIMING.closeMs },
    handleClose: safePolygon(),
  });
  const focus = useFocus(context, { visibleOnly: true });
  const dismiss = useDismiss(context, { escapeKey: true, outsidePressEvent: 'pointerdown' });
  const { getReferenceProps, getFloatingProps } = useInteractions([hover, focus, dismiss]);

  useIntent(anchor, onIntent);

  return (
    <>
      <span ref={setAnchor} {...getReferenceProps()}>
        {children}
      </span>
      {open && anchor !== null ? (
        <FloatingPortal>
          <div
            ref={setFloating}
            className={cn(styles.popover, 'motion-safe:animate-in motion-safe:fade-in-0', contentClassName)}
            style={floatingStyles}
            data-positioned={isPositioned ? 'true' : 'false'}
            {...getFloatingProps()}
          >
            {content}
          </div>
        </FloatingPortal>
      ) : null}
    </>
  );
}
