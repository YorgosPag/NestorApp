'use client';

/**
 * @fileoverview 🛰️ **Ο ΕΠΙΘΕΩΡΗΤΗΣ ΤΟΥ ΑΠΟΤΥΠΩΜΑΤΟΣ** — περιστροφή, μέγεθος και η πρόταση «από ψηλά» (ADR-897 §3.14).
 * @related CaptureSpotInspector.tsx (ο ενορχηστρωτής) · CaptureSpotFootprintHandles.tsx (οι ίδιες πράξεις με δείκτη) ·
 *   capture-spot-hints.ts (`OverheadHint`)
 * @module components/listings/capture-spots/CaptureSpotFootprintInspector
 *
 * ⌨️ Η εναλλακτική χωρίς σύρσιμο (WCAG 2.5.7) για ό,τι κάνουν οι λαβές του αποτυπώματος.
 * 💡 Η πρόταση φαίνεται **και πριν** την τοποθέτηση: «Χρήση» τότε σημαίνει «το πρώτο κλικ γεννά αυτό το αποτύπωμα».
 */

import { useTranslation } from '@/i18n/hooks/useTranslation';
import { degToRad, normalizeAngleDeg, normalizeAngleDiff, radToDeg } from '@/lib/geometry/angle';
import {
  clampFootprintAspect,
  clampFootprintExtent,
  MAX_FOOTPRINT_EXTENT,
  MIN_FOOTPRINT_EXTENT,
  type OverheadCaptureSpot,
} from '@/lib/listings/photo-capture-footprint';

import type { OverheadHint } from './capture-spot-hints';
import { CaptureSpotSuggestionCard } from './CaptureSpotSuggestionCard';
import { DegreeSlider } from './DegreeSlider';

const K = 'property-market:photoCaptureSpots';

/** Κάτω από μία μοίρα / ένα τοις εκατό η πρόταση **είναι** ήδη η τιμή — κανένα κουμπί που δεν αλλάζει τίποτα. */
const SAME_ROTATION_RAD = degToRad(1);
const SAME_EXTENT_RATIO = 0.01;

const wholeDegrees = (rad: number) => Math.round(normalizeAngleDeg(radToDeg(rad))) % 360;
const percentOf = (extent: number) => Math.round(extent * 100);

type Suggestion = Extract<OverheadHint, { kind: 'suggest' }>;

/** Λέει η πρόταση κάτι **νέο** για αυτό το αποτύπωμα; (χωρίς αποτύπωμα ⇒ ναι — προτείνει το ίδιο το είδος). */
export function overheadSuggestionApplies(hint: OverheadHint, spot: OverheadCaptureSpot | null): hint is Suggestion {
  if (hint.kind !== 'suggest') return false;
  if (spot === null) return true;
  const rotates = hint.rotationRad !== null && Math.abs(normalizeAngleDiff(hint.rotationRad - spot.headingRad)) >= SAME_ROTATION_RAD;
  const resizes = hint.extent !== null && Math.abs(hint.extent - spot.extent) / spot.extent >= SAME_EXTENT_RATIO;
  return rotates || resizes;
}

/** Η πρόταση πάνω σε αποτύπωμα — ό,τι λέει, και μόνο αυτό. */
export function applyOverheadSuggestion(spot: OverheadCaptureSpot, hint: Suggestion): OverheadCaptureSpot {
  return {
    ...spot,
    headingRad: hint.rotationRad ?? spot.headingRad,
    extent: hint.extent === null ? spot.extent : clampFootprintExtent(hint.extent),
  };
}

export function OverheadSuggestion({ hint, northKnown, onUse }: {
  readonly hint: Suggestion;
  /** Ο βορράς της κάτοψης είναι δηλωμένος — αλλιώς λέμε **γιατί** δεν προτείνεται περιστροφή. */
  readonly northKnown: boolean;
  readonly onUse: () => void;
}) {
  const { t } = useTranslation(['property-market']);
  return (
    <CaptureSpotSuggestionCard onUse={onUse}>
      <p className="m-0">{t(`${K}.overheadSuggestion.title`)}</p>
      {hint.rotationRad !== null && (
        <p className="m-0">{t(`${K}.overheadSuggestion.rotation`, { degrees: wholeDegrees(hint.rotationRad) })}</p>
      )}
      {hint.rotationRad === null && !northKnown && (
        <p className="m-0 text-muted-foreground">{t(`${K}.overheadSuggestion.needsNorth`)}</p>
      )}
      {hint.extent !== null && <p className="m-0">{t(`${K}.overheadSuggestion.size`)}</p>}
    </CaptureSpotSuggestionCard>
  );
}

interface CaptureSpotFootprintInspectorProps {
  readonly spot: OverheadCaptureSpot;
  readonly onChange: (next: OverheadCaptureSpot) => void;
}

/**
 * Πλάτος και ύψος **ανεξάρτητα** (Figma: αλλάζεις το W, το H μένει) — και τα δύο σε % του **πλάτους** της κάτοψης, ώστε
 * να διαβάζονται στην ίδια μονάδα. Το ύψος = `extent · aspect`· η αλλαγή του ενός ξαναϋπολογίζει την αναλογία.
 */
function withWidth(spot: OverheadCaptureSpot, widthFraction: number): OverheadCaptureSpot {
  const extent = clampFootprintExtent(widthFraction);
  return { ...spot, extent, aspect: clampFootprintAspect((spot.extent * spot.aspect) / extent) };
}

function withHeight(spot: OverheadCaptureSpot, heightFraction: number): OverheadCaptureSpot {
  return { ...spot, aspect: clampFootprintAspect(heightFraction / spot.extent) };
}

export function CaptureSpotFootprintInspector({ spot, onChange }: CaptureSpotFootprintInspectorProps) {
  const { t } = useTranslation(['property-market']);
  const width = percentOf(spot.extent);
  const height = percentOf(spot.extent * spot.aspect);
  const range = { min: percentOf(MIN_FOOTPRINT_EXTENT), max: percentOf(MAX_FOOTPRINT_EXTENT) };
  return (
    <>
      <DegreeSlider id="capture-spot-footprint-rotation" label={t(`${K}.footprint.rotation`)} min={0} max={359}
        value={wholeDegrees(spot.headingRad)} onValue={(degrees) => onChange({ ...spot, headingRad: degToRad(degrees) })} />
      <DegreeSlider id="capture-spot-footprint-width" label={t(`${K}.footprint.width`)} {...range} value={width}
        display={t(`${K}.footprint.percent`, { percent: width })} onValue={(next) => onChange(withWidth(spot, next / 100))} />
      <DegreeSlider id="capture-spot-footprint-height" label={t(`${K}.footprint.height`)} {...range}
        value={Math.min(range.max, Math.max(range.min, height))}
        display={t(`${K}.footprint.percent`, { percent: height })} onValue={(next) => onChange(withHeight(spot, next / 100))} />
      <p className="m-0 text-xs text-muted-foreground">{t(`${K}.footprint.sizeHint`)}</p>
    </>
  );
}
