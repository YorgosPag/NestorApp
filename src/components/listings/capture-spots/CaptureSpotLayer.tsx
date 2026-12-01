'use client';

/**
 * @fileoverview 📍 **ΤΑ ΣΗΜΕΙΑ ΛΗΨΗΣ ΠΑΝΩ ΣΤΗΝ ΚΑΤΟΨΗ** — η μία απόδοση, για θεατή και επεξεργαστή (ADR-897 Φ2).
 * @related capture-spot-metrics.ts · lib/geometry/view-cone · components/spatial-tour/viewer/tour-plan-overlay-palette
 * @module components/listings/capture-spots/CaptureSpotLayer
 *
 * 🎨 **Μηδέν inline style (N.3)** — ιδίωμα `FocalPointSurface` / `TourPlanMap`: SVG με `viewBox` = **διαστάσεις της
 *   εικόνας**, θέσεις σε χαρακτηριστικά (`cx`, `transform`). ⚠️ Όχι `0..100`: σε μη τετράγωνη κάτοψη ο κώνος θα
 *   παραμορφωνόταν, και η γωνία που βλέπει ο επισκέπτης δεν θα ήταν αυτή που δήλωσε ο άνθρωπος.
 * 🎨 **Χρώματα της κάτοψης** (`--plan-*`, ίδια στα δύο θέματα — η κάτοψη είναι λευκό χαρτί): ίδια με την περιήγηση 360°,
 *   ώστε ο επισκέπτης να βλέπει **ένα** λεξιλόγιο σε όλη την αγγελία.
 * 🏆 **Πάνω από τη Zillow**: κάθε σημείο έχει μικρή «μύτη» κατεύθυνσης — βλέπεις προς τα πού κοιτάζει **κάθε** φωτογραφία
 *   πριν την ανοίξεις· ο τρέχων κώνος έχει το **πραγματικό** πλάτος του φακού (`fovRad`).
 * 🛰️ ADR-897 §3.14 — λήψη **από ψηλά** ⇒ διακεκομμένο **αποτύπωμα** αντί για κώνο, με την ίδια τελεία και τον ίδιο αριθμό·
 *   όλα τα αποτυπώματα σε κατώτερο στρώμα, και μόνο το περίγραμμά τους πιάνει τον δείκτη (ποτέ δεν σκεπάζουν σημείο).
 * 🏷️ ADR-897 §3.15 — οι αριθμοί του επεξεργαστή **δεν κάθονται ποτέ ο ένας πάνω στον άλλο** (`capture-spot-badge-layout`):
 *   σήμα που συγκρούεται μετακινείται με γραμμή οδηγό, και στη σύμπτωση τα σήματα ανοίγουν σε βεντάλια.
 * ♿ Κάθε σημείο είναι `role="button"` με όνομα, Enter/Space· ο τρέχων έχει `aria-current`. Χωρίς `onActivate` ⇒ διακοσμητικό.
 */

import { useMemo, type KeyboardEvent, type PointerEvent } from 'react';

import type { LabelPlacement } from '@/lib/geometry/circle-label-placement';
import { conePath } from '@/lib/geometry/view-cone';
import { footprintSize } from '@/lib/listings/photo-capture-footprint';
import type { FootprintSpotGeometry, GroundSpotGeometry, PhotoSpotGeometry } from '@/lib/media/photo-floorplan-spots';
import { cn } from '@/lib/utils';
import {
  PLAN_CONE_CLASS,
  PLAN_CONE_OTHER_CLASS,
  PLAN_DOT_CLASS,
  PLAN_FOOTPRINT_CLASS,
} from '@/components/spatial-tour/viewer/tour-plan-overlay-palette';

import { layoutSpotBadges, spotRadius } from './capture-spot-badge-layout';
import { captureSpotMetrics, spotTransform, type CaptureSpotMetrics } from './capture-spot-metrics';
import { CaptureSpotBadgeTooltip, CaptureSpotNumberBadge, type CaptureSpotBadge } from './CaptureSpotNumberBadge';

export interface CaptureSpotMarker {
  /** Σταθερή ταυτότητα στη λίστα (δείκτης φωτογραφίας ή `FileRecord.id`). */
  readonly key: string;
  /** Ο ΕΝΑΣ τύπος γεωμετρίας (`lib/media/photo-floorplan-spots`) — κώνος ή αποτύπωμα. */
  readonly spot: PhotoSpotGeometry;
  /** Το όνομα για τεχνολογίες υποβοήθησης — **ήδη μεταφρασμένο** από τον καλούντα. */
  readonly label: string;
  /** 🔢 ADR-897 §3.13 — αριθμός της λίστας + μικρογραφία (μόνο ο επεξεργαστής). Χωρίς ⇒ ο θεατής, όπως πριν. */
  readonly badge?: CaptureSpotBadge;
}

export interface CaptureSpotLayerProps {
  readonly image: { readonly width: number; readonly height: number };
  readonly markers: readonly CaptureSpotMarker[];
  readonly currentKey: string | null;
  readonly onActivate?: (key: string) => void;
  /** Το όνομα της ομάδας σημείων (π.χ. «Κάτοψη ισογείου») — απαιτείται όταν τα σημεία είναι διαδραστικά. */
  readonly ariaLabel?: string;
  readonly className?: string;
}

const NOTCH_HALF_ANGLE_RAD = Math.PI / 7;
const FOCUS_CLASS = 'cursor-pointer outline-none focus-visible:stroke-ring';
/**
 * 👆 **Δακτύλιος αφής σε pixel ΟΘΟΝΗΣ** γύρω από κάθε διαδραστικό σημείο. Το σημείο κλιμακώνεται με την εικόνα (σωστό
 * για το σχέδιο)· ο **στόχος** όμως όχι: μετρημένο 01/10, σε κινητό 390 px το σημείο ήταν **8×8 px** και στην κάρτα
 * υπολογιστή ~5 px — κάτω από το 24×24 της WCAG 2.5.8. Το `vector-effect="non-scaling-stroke"` κρατά το πάχος σε pixel
 * οθόνης χωρίς καμία μέτρηση (κανένα `ResizeObserver`): στόχος = σημείο + 2×10 px (κάρτα ~25, κινητό 28, επεξεργαστής 46).
 * ⚠️ Η «μύτη» κατεύθυνσης ζωγραφίζεται **πάνω** από τον δακτύλιο ⇒ `pointer-events-none`, αλλιώς έτρωγε την αφή χωρίς
 *   να κάνει τίποτα (μετρημένο: σημείο που κοιτά ανατολικά, πάτημα 11 px δεξιά = νεκρό).
 */
const TAP_RING_SCREEN_PX = 20;

interface MarkerProps {
  readonly marker: CaptureSpotMarker;
  readonly current: boolean;
  readonly image: CaptureSpotLayerProps['image'];
  readonly metrics: CaptureSpotMetrics;
  readonly onActivate?: (key: string) => void;
  /** 🏷️ ADR-897 §3.15 — η θέση του σήματος από τη διάταξη χωρίς σύγκρουση (μόνο όταν υπάρχει `badge`). */
  readonly badgePlacement?: LabelPlacement;
}

interface PointerHandlers {
  readonly onClick: () => void;
  readonly onPointerDown: (event: PointerEvent) => void;
}

/** Η μικρή «μύτη» κατεύθυνσης μιας λήψης από το έδαφος — προς τα πού κοιτάζει, πριν την ανοίξεις. */
function GroundNotch({ x, y, spot, current, metrics }: {
  readonly x: number;
  readonly y: number;
  readonly spot: PhotoSpotGeometry;
  readonly current: boolean;
  readonly metrics: CaptureSpotMetrics;
}) {
  return (
    <path d={conePath(NOTCH_HALF_ANGLE_RAD, current ? metrics.current * 1.9 : metrics.notch)}
      transform={spotTransform(x, y, spot.headingRad)}
      className={cn('pointer-events-none', current ? PLAN_DOT_CLASS.here : PLAN_DOT_CLASS.other)} strokeWidth={metrics.stroke * 0.5}
      aria-hidden />
  );
}

/**
 * 🛰️ ADR-897 §3.14 — **το αποτύπωμα**: διακεκομμένο ορθογώνιο στραμμένο όπως η πάνω πλευρά της φωτογραφίας, με μικρό
 * τρίγωνο **πάνω** από αυτήν — αλλιώς ένα τετράγωνο αποτύπωμα θα ήταν ίδιο σε τέσσερις περιστροφές. Κανένας κώνος.
 *
 * 🎯 **Το ΕΣΩΤΕΡΙΚΟ δεν πιάνει τον δείκτη — μόνο το περίγραμμα** (ιδίωμα GIS/Figma για περιοχές πάνω από σημεία).
 * Μετρημένο 01/12 (Giorgio): μια ορθοφωτογραφία καλύπτει όλο το οικόπεδο, άρα ένα γεμάτο ορθογώνιο-στόχος «έτρωγε» το
 * hover και το κλικ κάθε άλλης θέσης λήψης μέσα του. Το αόρατο περίγραμμα αφής είναι σε pixel **οθόνης** (όπως ο δακτύλιος
 * της τελείας), και η τελεία του κέντρου μένει ο κύριος στόχος.
 */
function FootprintShape({ spot, current, image, metrics, pointer }: {
  readonly spot: FootprintSpotGeometry;
  readonly current: boolean;
  readonly image: CaptureSpotLayerProps['image'];
  readonly metrics: CaptureSpotMetrics;
  readonly pointer?: PointerHandlers;
}) {
  const { width, height } = footprintSize(spot, image);
  const tick = Math.min(metrics.notch * 0.6, width / 4);
  const tone = current ? PLAN_FOOTPRINT_CLASS.here : PLAN_FOOTPRINT_CLASS.other;
  const box = { x: -width / 2, y: -height / 2, width, height };
  return (
    <g transform={spotTransform(spot.x * image.width, spot.y * image.height, spot.headingRad)} data-footprint="">
      <rect {...box} strokeWidth={metrics.stroke} strokeDasharray={`${metrics.stroke * 4} ${metrics.stroke * 2.5}`}
        className={cn(tone, 'pointer-events-none')} aria-hidden />
      {pointer !== undefined && (
        <rect {...box} fill="none" stroke="transparent" strokeWidth={TAP_RING_SCREEN_PX} vectorEffect="non-scaling-stroke"
          pointerEvents="stroke" className="cursor-pointer" data-footprint-edge="" aria-hidden {...pointer} />
      )}
      <path d={`M ${-tick} ${-height / 2} L 0 ${-height / 2 - tick} L ${tick} ${-height / 2} Z`}
        className={cn('pointer-events-none', current ? PLAN_DOT_CLASS.here : PLAN_DOT_CLASS.other)} strokeWidth={metrics.stroke * 0.5}
        aria-hidden />
    </g>
  );
}

/** Τα χειριστήρια κλικ ενός σημείου — κοινά σε τελεία, σήμα και περίγραμμα αποτυπώματος. */
function pointerOf(key: string, onActivate?: (key: string) => void): PointerHandlers {
  return {
    onClick: () => onActivate?.(key),
    onPointerDown: (event: PointerEvent) => event.stopPropagation(),
  };
}

/**
 * 🛰️ Όλα τα αποτυπώματα σε **ένα κατώτερο στρώμα**, κάτω από κάθε τελεία και σήμα: στο SVG η σειρά είναι ο άξονας z, και
 * μια περιοχή δεν πρέπει ποτέ να σκεπάζει ένα σημείο. Το τρέχον ζωγραφίζεται τελευταίο μέσα στο στρώμα.
 */
function FootprintLayer({ image, ordered, current, metrics, onActivate }: {
  readonly image: CaptureSpotLayerProps['image'];
  readonly ordered: readonly CaptureSpotMarker[];
  readonly current: CaptureSpotMarker | null;
  readonly metrics: CaptureSpotMetrics;
  readonly onActivate?: (key: string) => void;
}) {
  return (
    <>
      {ordered.flatMap((marker) => (marker.spot.kind === 'overhead' ? [(
        <FootprintShape key={marker.key} spot={marker.spot} current={marker === current} image={image} metrics={metrics}
          pointer={onActivate === undefined ? undefined : pointerOf(marker.key, onActivate)} />
      )] : []))}
    </>
  );
}

function Marker({ marker, current, image, metrics, onActivate, badgePlacement }: MarkerProps) {
  const x = marker.spot.x * image.width;
  const y = marker.spot.y * image.height;
  const interactive = onActivate !== undefined;
  const activate = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onActivate?.(marker.key);
  };
  const radius = spotRadius(current, metrics);
  const pointer = pointerOf(marker.key, onActivate);
  const spot = (
    <g>
      {interactive && (
        <circle cx={x} cy={y} r={radius} fill="transparent" stroke="transparent" strokeWidth={TAP_RING_SCREEN_PX}
          vectorEffect="non-scaling-stroke" className="cursor-pointer" data-tap-ring="" aria-hidden {...pointer} />
      )}
      {marker.spot.kind !== 'overhead' && <GroundNotch x={x} y={y} spot={marker.spot} current={current} metrics={metrics} />}
      <circle cx={x} cy={y} r={radius} strokeWidth={metrics.stroke}
        className={cn(interactive && FOCUS_CLASS, current ? PLAN_DOT_CLASS.here : PLAN_DOT_CLASS.other)}
        {...(interactive
          ? { role: 'button', tabIndex: 0, 'aria-label': marker.label, 'aria-current': current ? 'true' : undefined, ...pointer, onKeyDown: activate }
          : { 'aria-hidden': true })} />
      {marker.badge !== undefined && badgePlacement !== undefined && (
        <CaptureSpotNumberBadge badge={marker.badge} dot={{ x, y, radius }} placement={badgePlacement}
          current={current} metrics={metrics} pointer={interactive ? pointer : undefined} />
      )}
    </g>
  );
  return marker.badge === undefined ? spot : <CaptureSpotBadgeTooltip badge={marker.badge}>{spot}</CaptureSpotBadgeTooltip>;
}

export interface CaptureSpotMarkersProps
  extends Pick<CaptureSpotLayerProps, 'image' | 'markers' | 'currentKey' | 'onActivate'> {
  readonly metrics: CaptureSpotMetrics;
  /**
   * 🔭 ADR-897 §3.13 — αχνός κώνος και στα **μη τρέχοντα** σημεία (μόνο ο επεξεργαστής): ο άνθρωπος βλέπει με μια ματιά
   * τι καλύπτει κάθε φωτογραφία και πού λείπει λήψη. Ο θεατής της αγγελίας μένει στο ιδίωμα Zillow (κώνος μόνο στον τρέχοντα).
   */
  readonly otherCones?: boolean;
}

/** Οι αχνοί κώνοι των άλλων σημείων — ζωγραφίζονται **πρώτοι**, κάτω από κάθε τελεία και κάτω από τον τρέχοντα κώνο. */
function OtherCones({ image, markers, current, metrics }: {
  readonly image: CaptureSpotMarkersProps['image'];
  readonly markers: readonly CaptureSpotMarker[];
  readonly current: CaptureSpotMarker | null;
  readonly metrics: CaptureSpotMetrics;
}) {
  return (
    <>
      {markers.filter((marker) => marker !== current).flatMap((marker) => {
        const spot = groundOf(marker);
        return spot === null ? [] : [(
          <path key={marker.key} d={conePath(spot.fovRad / 2, metrics.cone)}
            transform={spotTransform(spot.x * image.width, spot.y * image.height, spot.headingRad)}
            className={cn('pointer-events-none', PLAN_CONE_OTHER_CLASS)} strokeWidth={metrics.stroke * 0.5}
            data-other-cone="" aria-hidden />
        )];
      })}
    </>
  );
}

/** Μόνο οι λήψεις από το έδαφος έχουν κώνο — το αποτύπωμα **είναι** το σχήμα του. */
function groundOf(marker: CaptureSpotMarker | null): GroundSpotGeometry | null {
  return marker === null || marker.spot.kind === 'overhead' ? null : marker.spot;
}

/**
 * **Τα σημεία και ο κώνος, ΧΩΡΙΣ το `<svg>`** — για όποιον έχει ήδη δική του επιφάνεια (ο επεξεργαστής, που ζωγραφίζει
 * από πάνω τις λαβές του). Ένας τόπος απόδοσης σημείων: ο θεατής και ο επεξεργαστής δεν μπορούν να δείχνουν άλλο σχήμα.
 *
 * ⚠️ Τα διαδραστικά σημεία **σταματούν** το `pointerdown`: αλλιώς θα έφτανε στην επιφάνεια του επεξεργαστή, που το
 * διαβάζει ως «τοποθέτησε εδώ» — δηλαδή κλικ σε άλλη φωτογραφία θα μετακινούσε την επιλεγμένη πάνω της.
 */
export function CaptureSpotMarkers({ image, markers, currentKey, onActivate, metrics, otherCones = false }: CaptureSpotMarkersProps) {
  const current = markers.find((marker) => marker.key === currentKey) ?? null;
  const currentCone = groundOf(current);
  // 🔑 Ο τρέχων ζωγραφίζεται **τελευταίος**: στο SVG η σειρά είναι ο άξονας z, και ο τονισμένος δεν κρύβεται ποτέ.
  const ordered = current === null ? markers : [...markers.filter((marker) => marker !== current), current];
  // 🏷️ ADR-897 §3.15 — οι αριθμοί δεν κάθονται ποτέ ο ένας πάνω στον άλλο: μία διάταξη για όλα τα σήματα, καθαρή.
  const badges = useMemo(() => layoutSpotBadges(markers, currentKey, image, metrics), [markers, currentKey, image, metrics]);
  return (
    <g>
      {otherCones && <OtherCones image={image} markers={markers} current={current} metrics={metrics} />}
      {currentCone !== null && (
        <path d={conePath(currentCone.fovRad / 2, metrics.cone)}
          transform={spotTransform(currentCone.x * image.width, currentCone.y * image.height, currentCone.headingRad)}
          className={cn('pointer-events-none', PLAN_CONE_CLASS)} strokeWidth={metrics.stroke} aria-hidden />
      )}
      <FootprintLayer image={image} ordered={ordered} current={current} metrics={metrics} onActivate={onActivate} />
      {ordered.map((marker) => (
        <Marker key={marker.key} marker={marker} current={marker === current} image={image} metrics={metrics}
          onActivate={onActivate} badgePlacement={badges.get(marker.key)} />
      ))}
    </g>
  );
}

export function CaptureSpotLayer({ image, markers, currentKey, onActivate, ariaLabel, className }: CaptureSpotLayerProps) {
  return (
    <svg viewBox={`0 0 ${image.width} ${image.height}`} className={cn('absolute inset-0 h-full w-full', className)}
      role={onActivate === undefined ? 'presentation' : 'group'} aria-label={onActivate === undefined ? undefined : ariaLabel}>
      <CaptureSpotMarkers image={image} markers={markers} currentKey={currentKey} onActivate={onActivate}
        metrics={captureSpotMetrics(image)} />
    </svg>
  );
}
