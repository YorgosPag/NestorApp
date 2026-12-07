'use client';

/**
 * @fileoverview 🛰️ **ΟΙ ΛΑΒΕΣ ΤΟΥ ΑΠΟΤΥΠΩΜΑΤΟΣ** — μετακίνηση · μέγεθος · περιστροφή μιας λήψης «από ψηλά» (ADR-897 §3.14).
 * @related CaptureSpotEditSurface.tsx (`SpotHandles` — οι λαβές του κώνου) · lib/listings/photo-capture-footprint (η γεωμετρία)
 * @module components/listings/capture-spots/CaptureSpotFootprintHandles
 *
 * 🏆 **Ιδίωμα Figma / Revit (crop region)**: το σώμα σύρεται (θέση) · οι **τέσσερις πλευρές** αλλάζουν **μία** διάσταση, με
 *   την απέναντι πλευρά σταθερή · οι **τέσσερις γωνίες** αλλάζουν πλάτος **και** ύψος, με την απέναντι γωνία σταθερή
 *   (⇧ Shift = σταθερή αναλογία) · η λαβή **πάνω** από την πάνω πλευρά περιστρέφει. Ο κέρσορας κάθε λαβής **ακολουθεί την
 *   περιστροφή** (μια «πάνω» λαβή σε αποτύπωμα στραμμένο 90° σέρνεται οριζόντια). Οι θέσεις των λαβών βγαίνουν από τον ΕΝΑ
 *   πίνακα (`footprintPoint`) με τον οποίο ζωγραφίζεται το σχήμα ⇒ λαβή και ορθογώνιο δεν αποκλίνουν.
 * ⚠️ Οι λαβές είναι **μόνο για δείκτη** — η ισοδύναμη πράξη πληκτρολογίου ζει στην επιφάνεια (βέλη · `[` `]` · `-` `+`)
 *   και στους ρυθμιστές του επιθεωρητή (WCAG 2.5.7). Το `<title>` είναι στοιχείο SVG, όχι χαρακτηριστικό HTML (CHECK 3.23).
 */

import { useRef, type PointerEvent } from 'react';

import { useElementCursor } from '@/hooks/layout/useElementCursor';
import { resizeCursorFor } from '@/lib/cursor/resize-cursor';
import { pointAlongHeading, reachInsideBox } from '@/lib/geometry/view-cone';
import { footprintCorners, footprintPoint, footprintSize, type FootprintGeometry } from '@/lib/listings/photo-capture-footprint';
import {
  FOOTPRINT_HANDLE_SIGN,
  FOOTPRINT_HANDLES,
  type FootprintHandle,
  type ImageSize,
} from '@/lib/listings/photo-capture-spot-edit';
import { cn } from '@/lib/utils';
import { SPACE_HANDLE_CLASS } from '@/components/spatial-tour/viewer/tour-plan-overlay-palette';

import type { CaptureSpotMetrics } from './capture-spot-metrics';
import type { DragKind } from './use-capture-spot-gestures';

/** Πόσο πάνω από την πάνω πλευρά κάθεται η λαβή περιστροφής — σε μήκη κώνου, ώστε να μην πέφτει πάνω στις γωνίες. */
const ROTATE_REACH = 0.35;

export interface FootprintHandleLabels {
  /** Λαβή γωνίας — πλάτος και ύψος. */
  readonly scale: string;
  /** Λαβή πλευράς — μία διάσταση. */
  readonly side: string;
  readonly rotate: string;
}

interface FootprintHandlesProps {
  readonly spot: FootprintGeometry;
  readonly image: ImageSize;
  readonly metrics: CaptureSpotMetrics;
  readonly labels: FootprintHandleLabels;
  readonly onHandle: (kind: DragKind) => (event: PointerEvent<SVGElement>) => void;
}

/**
 * 🎯 **Το σώμα μετακίνησης** της επιλεγμένης — ξεχωριστό από τις λαβές επειδή ζωγραφίζεται **κάτω** από τα σημεία
 * (Giorgio 01/12): ένα αποτύπωμα που σκεπάζει όλο το οικόπεδο δεν πρέπει να κρύβει τις άλλες θέσεις λήψης μέσα του.
 * Όπου δεν υπάρχει σημείο, το πάτημα σέρνει το αποτύπωμα· πάνω σε σημείο, επιλέγει εκείνο.
 */
export function CaptureSpotFootprintBody({ spot, image, onHandle }: Pick<FootprintHandlesProps, 'spot' | 'image' | 'onHandle'>) {
  const corners = footprintCorners(spot, image);
  return (
    <polygon points={corners.map((corner) => `${corner.x},${corner.y}`).join(' ')} data-footprint-body=""
      className="cursor-move fill-transparent stroke-transparent" onPointerDown={onHandle('position')} aria-hidden />
  );
}

interface FootprintResizeHandleProps {
  readonly handle: FootprintHandle;
  readonly spot: FootprintGeometry;
  readonly image: ImageSize;
  readonly metrics: CaptureSpotMetrics;
  readonly label: string;
  readonly onPointerDown: (event: PointerEvent<SVGElement>) => void;
}

/**
 * Μία λαβή μεγέθους. Ο κέρσορας **ακολουθεί την περιστροφή σε ΣΥΝΕΧΗ γωνία** (ADR-957 §3.30): η κατεύθυνση της λαβής
 * (n = 0°) + η περιστροφή του αποτυπώματος, από το ΕΝΑ SSoT `resizeCursorFor` — PNG μέσω ref (`useElementCursor`),
 * με τον πλησιέστερο εγγενή κέρσορα πάντα ως εφεδρεία.
 */
function FootprintResizeHandle({ handle, spot, image, metrics, label, onPointerDown }: FootprintResizeHandleProps) {
  const ref = useRef<SVGRectElement>(null);
  useElementCursor(ref, resizeCursorFor(handle, { rotationRad: spot.headingRad }));
  const { width, height } = footprintSize(spot, image);
  const sign = FOOTPRINT_HANDLE_SIGN[handle];
  const corner = sign.x !== 0 && sign.y !== 0;
  const at = footprintPoint(spot, image, { x: (sign.x * width) / 2, y: (sign.y * height) / 2 });
  const half = metrics.handle * (corner ? 0.7 : 0.55);
  return (
    <rect ref={ref} x={at.x - half} y={at.y - half} width={half * 2} height={half * 2} strokeWidth={metrics.stroke}
      className={SPACE_HANDLE_CLASS} data-footprint-handle={handle} onPointerDown={onPointerDown}>
      <title>{label}</title>
    </rect>
  );
}

export function CaptureSpotFootprintHandles({ spot, image, metrics, labels, onHandle }: FootprintHandlesProps) {
  const center = { x: spot.x * image.width, y: spot.y * image.height };
  const { height } = footprintSize(spot, image);
  // ⚠️ Η λαβή κοντεύει, ποτέ δεν βγαίνει από την εικόνα: εκεί το SVG την κόβει ⇒ απρόσιτη στο ποντίκι (ADR-897 §6).
  const wanted = height / 2 + metrics.cone * ROTATE_REACH;
  const rotate = pointAlongHeading(center, spot.headingRad,
    Math.min(wanted, reachInsideBox(center, spot.headingRad, image, metrics.handle)));
  const topMiddle = pointAlongHeading(center, spot.headingRad, height / 2);
  return (
    <g aria-hidden>
      <line x1={topMiddle.x} y1={topMiddle.y} x2={rotate.x} y2={rotate.y} strokeWidth={metrics.stroke}
        className="pointer-events-none stroke-chart-1" />
      {FOOTPRINT_HANDLES.map((handle) => {
        const sign = FOOTPRINT_HANDLE_SIGN[handle];
        return (
          <FootprintResizeHandle key={handle} handle={handle} spot={spot} image={image} metrics={metrics}
            label={sign.x !== 0 && sign.y !== 0 ? labels.scale : labels.side} onPointerDown={onHandle(`resize-${handle}`)} />
        );
      })}
      <circle cx={rotate.x} cy={rotate.y} r={metrics.handle} strokeWidth={metrics.stroke}
        className={cn(SPACE_HANDLE_CLASS, 'cursor-grab')} onPointerDown={onHandle('aim')}>
        <title>{labels.rotate}</title>
      </circle>
    </g>
  );
}
