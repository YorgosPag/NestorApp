'use client';

/**
 * @fileoverview 🔢 **ΠΟΙΑΣ ΦΩΤΟΓΡΑΦΙΑΣ ΕΙΝΑΙ ΑΥΤΟΣ Ο ΚΩΝΟΣ;** — σήμα-αριθμός δίπλα σε κάθε σημείο λήψης, και η μικρογραφία
 *   του στο πέρασμα/στην εστίαση (ADR-897 §3.13). Μόνο στον επεξεργαστή.
 * @related CaptureSpotLayer.tsx (`Marker` — ο μόνος καταναλωτής) · CaptureSpotPhotoList.tsx (ο ΙΔΙΟΣ αριθμός στη λίστα) ·
 *   lib/geometry/view-cone (`pointAlongHeading`)
 * @module components/listings/capture-spots/CaptureSpotNumberBadge
 *
 * 🔑 **Αριθμός, όχι όνομα**: τα ονόματα αρχείων είναι συχνά ίδια ή μακριά («Φωτογραφίες dossier-photo - …») — δίπλα στον
 *   κώνο δεν θα ξεχώριζαν τίποτα και θα σκέπαζαν το σχέδιο. Ο αριθμός είναι σύντομος, και **ο ίδιος** φαίνεται στη λίστα
 *   (πρακτική χαρτών φωτογραφιών CubiCasa / Matterport: αριθμημένη καρφίτσα ↔ αριθμημένη λήψη).
 * 📐 **Πίσω από την κάμερα**: το σήμα κάθεται στην αντίθετη πλευρά της κατεύθυνσης, ώστε να μη σκεπάζει ποτέ τον κώνο.
 *   🏷️ ADR-897 §3.15 — **εκτός αν συγκρούεται**: τη θέση την αποφασίζει η διάταξη χωρίς σύγκρουση
 *   (`capture-spot-badge-layout.ts`)· ένα σήμα που μετακινήθηκε τραβά **γραμμή οδηγό** προς την τελεία του.
 * ♿ Ο αριθμός είναι `aria-hidden`: το όνομα του σημείου («Φωτογραφία 3: …») τον λέει ήδη στον αναγνώστη οθόνης.
 */

import type { PointerEvent, ReactNode } from 'react';

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { LabelPlacement } from '@/lib/geometry/circle-label-placement';
import { headingTowards, pointAlongHeading } from '@/lib/geometry/view-cone';
import { cn } from '@/lib/utils';
import {
  PLAN_BADGE_CLASS,
  PLAN_BADGE_LEADER_CLASS,
  PLAN_BADGE_TEXT_CLASS,
} from '@/components/spatial-tour/viewer/tour-plan-overlay-palette';

import type { CaptureSpotMetrics } from './capture-spot-metrics';

/** Η ταυτότητα του σημείου για τον άνθρωπο — αριθμός της λίστας + η μικρογραφία του. */
export interface CaptureSpotBadge {
  readonly number: number;
  readonly name: string;
  readonly thumbnailUrl: string | null;
}

interface CaptureSpotNumberBadgeProps {
  readonly badge: CaptureSpotBadge;
  /** Η τελεία του σημείου (κέντρο + ακτίνα) — η γραμμή οδηγός ξεκινά από το χείλος της. */
  readonly dot: { readonly x: number; readonly y: number; readonly radius: number };
  /** Η θέση του σήματος από τη διάταξη χωρίς σύγκρουση (`capture-spot-badge-layout`, ADR-897 §3.15). */
  readonly placement: LabelPlacement;
  readonly current: boolean;
  readonly metrics: CaptureSpotMetrics;
  /** Πάτημα στο σήμα = πάτημα στο σημείο (επιλογή), και **όχι** «τοποθέτησε εδώ» στην επιφάνεια. */
  readonly pointer?: { readonly onClick: () => void; readonly onPointerDown: (event: PointerEvent) => void };
}

const BADGE_FONT = 1.2;

/**
 * 🧵 **Γραμμή οδηγός** (χαρτογραφία · Revit tag leader): από το χείλος της τελείας ως το χείλος του σήματος, ώστε ένα
 * σήμα που μετακινήθηκε να δείχνει **ποιο** σημείο ονομάζει. Δεν πιάνει τον δείκτη — στόχος μένει το ίδιο το σήμα.
 */
function BadgeLeader({ dot, to, radius, current, stroke }: {
  readonly dot: CaptureSpotNumberBadgeProps['dot'];
  readonly to: LabelPlacement;
  readonly radius: number;
  readonly current: boolean;
  readonly stroke: number;
}) {
  const heading = headingTowards(dot, to);
  const length = Math.hypot(to.x - dot.x, to.y - dot.y);
  if (length <= dot.radius + radius) return null;
  const from = pointAlongHeading(dot, heading, dot.radius);
  const end = pointAlongHeading(dot, heading, length - radius);
  return (
    <line x1={from.x} y1={from.y} x2={end.x} y2={end.y} strokeWidth={stroke} data-badge-leader=""
      className={cn('pointer-events-none', current ? PLAN_BADGE_LEADER_CLASS.here : PLAN_BADGE_LEADER_CLASS.other)} />
  );
}

export function CaptureSpotNumberBadge({
  badge, dot, placement, current, metrics, pointer,
}: CaptureSpotNumberBadgeProps) {
  const at = placement;
  return (
    <g className={cn(pointer !== undefined && 'cursor-pointer')} data-spot-badge=""
      data-displaced={placement.displaced ? '' : undefined} aria-hidden {...pointer}>
      {placement.displaced && (
        <BadgeLeader dot={dot} to={placement} radius={metrics.badge} current={current} stroke={metrics.stroke * 0.5} />
      )}
      <circle cx={at.x} cy={at.y} r={metrics.badge} strokeWidth={metrics.stroke * 0.6}
        className={current ? PLAN_BADGE_CLASS.here : PLAN_BADGE_CLASS.other} />
      <text x={at.x} y={at.y} dy="0.35em" textAnchor="middle" fontSize={metrics.badge * BADGE_FONT}
        className={cn('pointer-events-none select-none', PLAN_BADGE_TEXT_CLASS)}>
        {badge.number}
      </text>
    </g>
  );
}

/**
 * 🖼️ **Η μικρογραφία στο πέρασμα και στην εστίαση** — ολόκληρο το σημείο (τελεία · μύτη · σήμα) είναι ο ενεργοποιητής.
 * Το Radix ανοίγει και στο `focus` (το `onFocus` του React φουσκώνει από το εστιάσιμο σημείο), άρα και το πληκτρολόγιο.
 */
export function CaptureSpotBadgeTooltip({ badge, children }: { readonly badge: CaptureSpotBadge; readonly children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="top" className="flex max-w-xs flex-col gap-1.5 p-2">
        {badge.thumbnailUrl !== null && (
          <img src={badge.thumbnailUrl} alt="" className="h-24 w-36 rounded object-cover" />
        )}
        <span className="break-words text-xs">
          <span className="font-semibold">{badge.number}.</span> {badge.name}
        </span>
      </TooltipContent>
    </Tooltip>
  );
}
