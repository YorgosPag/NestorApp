'use client';

/**
 * @fileoverview **Λαβή fade ενός clip μουσικής** (ADR-957 §3.19, Σ3 βήμα 3) — η σκιασμένη ράμπα στην αρχή (fade-in)
 * ή στο τέλος (fade-out) του κουτιού. Η ράμπα ΔΕΝ πιάνει τον δείκτη· σύρεται οριζόντια μόνο το τετράγωνο στο πάνω μέρος.
 * @module components/video-composer/audio/AudioFadeHandle
 *
 * 🔑 Το σύρσιμο = το ΕΝΑ `usePointerDrag` (capture · διαφορά από το πάτημα · `cancel` σε lostpointercapture/Esc).
 *   Κατά το σύρσιμο μόνο τοπική προεπισκόπηση· στο `commit` ΜΙΑ κλήση `onCommit` (μία εγγραφή ιστορίας)· στο
 *   `cancel` επιστροφή στην αρχική τιμή.
 * 🔑 px → δευτερόλεπτα διαβάζεται τη στιγμή του πατήματος από το πλάτος του κουτιού-γονέα (ποτέ στιγμιότυπο).
 * 🔑 `data-lane-ignore`: το κέλυφος της λωρίδας δεν ξεκινά μετακίνηση κουτιού από τη λαβή.
 * 🔑 Pointer-only, `aria-hidden`: το πληκτρολόγιο έχει τα sliders fade του πάνελ ήχου (ίδια ενέργεια `music-fades`).
 */
import { useRef, useState, type PointerEvent } from 'react';
import { usePointerDrag } from '@/hooks/gestures/usePointerDrag';
import { useFractionalPlacement } from '@/hooks/layout/useFractionalPlacement';
import { cn } from '@/lib/utils';

export type AudioFadeEdge = 'in' | 'out';

export interface AudioFadeHandleProps {
  readonly edge: AudioFadeEdge;
  /** Το fade που ΑΚΟΥΓΕΤΑΙ (ήδη μέσα στα όρια), δευτερόλεπτα. */
  readonly fadeSec: number;
  /** Το μεγαλύτερο fade που επιτρέπεται εδώ, δευτερόλεπτα. */
  readonly maxSec: number;
  /** Διάρκεια του clip στη λωρίδα, δευτερόλεπτα. */
  readonly clipDurationSec: number;
  readonly onCommit: (fadeSec: number) => void;
}

interface FadeDrag {
  readonly fade0: number;
  readonly secPerPx: number;
}

const clamp = (value: number, max: number): number => Math.min(Math.max(value, 0), Math.max(max, 0));

/** Πλάτος του κουτιού (γονέας της ράμπας) σε px τη στιγμή του πατήματος· 0 ⇒ κανένα σύρσιμο. */
function boxWidthPx(ramp: HTMLElement | null): number {
  return ramp?.parentElement?.getBoundingClientRect().width ?? 0;
}

export function AudioFadeHandle({ edge, fadeSec, maxSec, clipDurationSec, onCommit }: AudioFadeHandleProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const lastPreview = useRef<number | null>(null);
  const shown = preview ?? fadeSec;
  const width = clipDurationSec > 0 ? shown / clipDurationSec : 0;
  useFractionalPlacement(ref, { start: edge === 'in' ? 0 : 1 - width, width });

  const drag = usePointerDrag<FadeDrag>({
    onStart: (event) => {
      const px = boxWidthPx(ref.current);
      if (!(px > 0) || !(clipDurationSec > 0)) return null;
      event.stopPropagation();
      return { fade0: fadeSec, secPerPx: clipDurationSec / px };
    },
    onMove: (ctx, { dx }) => {
      // Fade-in μεγαλώνει προς τα δεξιά· fade-out προς τα αριστερά.
      const signed = edge === 'in' ? dx : -dx;
      const next = clamp(ctx.fade0 + signed * ctx.secPerPx, maxSec);
      lastPreview.current = next;
      setPreview(next);
    },
    onEnd: (ctx, outcome) => {
      // Ο updater του state μένει καθαρός (StrictMode τον τρέχει δύο φορές) ⇒ η τελευταία τιμή ζει σε ref.
      const last = lastPreview.current;
      lastPreview.current = null;
      setPreview(null);
      if (outcome === 'commit' && last !== null && last !== ctx.fade0) onCommit(last);
    },
  });

  // Η ράμπα δείχνει το fade και ΔΕΝ πιάνει τον δείκτη: από κάτω της οι λαβές κοπής του κουτιού μένουν πατήσιμες σε όλο
  // το ύψος. Σέρνεται μόνο το μικρό τετράγωνο στην εσωτερική άκρη της ράμπας, στο πάνω μισό (Premiere · Audition).
  return (
    <span ref={ref} aria-hidden data-fade-ramp={edge} className="pointer-events-none absolute inset-y-0">
      <span className={cn('absolute inset-0 bg-muted-foreground opacity-30', edge === 'in' ? 'rounded-l-sm' : 'rounded-r-sm')} />
      <span
        data-lane-ignore
        data-fade-edge={edge}
        onPointerDown={(event: PointerEvent<HTMLSpanElement>) => drag.begin(event)}
        {...drag.handlers}
        className={cn(
          'pointer-events-auto absolute top-0 z-10 size-2.5 cursor-ew-resize touch-none rounded-sm border border-background bg-foreground',
          edge === 'in' ? 'right-0 translate-x-1/2' : 'left-0 -translate-x-1/2',
        )}
      />
    </span>
  );
}
