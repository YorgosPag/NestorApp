/**
 * @fileoverview 🔢 **ΠΟΥ ΚΑΘΕΤΑΙ ΚΑΘΕ ΑΡΙΘΜΟΣ** — η διάταξη των σημάτων-αριθμών του επεξεργαστή, χωρίς σύγκρουση
 *   (ADR-897 §3.15). Μεταφράζει τα σημεία λήψης στη γλώσσα της γενικής μηχανής `lib/geometry/circle-label-placement`.
 * @related CaptureSpotLayer.tsx (`CaptureSpotMarkers` — ο μόνος καταναλωτής) · CaptureSpotNumberBadge.tsx · capture-spot-metrics.ts
 * @module components/listings/capture-spots/capture-spot-badge-layout
 *
 * 📐 **Προεπιλογή = ό,τι ίσχυε πριν (§3.13)**: πίσω από την κάμερα (`heading + π`), ακριβώς έξω από την τελεία. Μόνο όταν
 *   συγκρούεται μετακινείται — και τότε το σήμα τραβά γραμμή οδηγό προς την τελεία του.
 * 🔑 **Προτεραιότητα**: πρώτα το τρέχον (δεν μετακινείται ποτέ για χάρη άλλου), μετά η σειρά της αγγελίας. Η διάταξη είναι
 *   συνάρτηση **μόνο** των δεδομένων ⇒ ίδια σε κάθε απόδοση, κανένα «χόρεψε» στο πέρασμα του ποντικιού.
 * 🔍 Σε μονάδες **εικόνας**, με τα μεγέθη του `captureSpotMetrics` — που στο ζουμ μένουν σταθερά στην οθόνη, άρα και η
 *   διάταξη ξαναλύνεται σωστά σε κάθε ζουμ (στο μεγάλο ζουμ τα σήματα ξαναγυρίζουν στην προεπιλογή τους).
 */

import { placeCircleLabels, type LabelPlacement } from '@/lib/geometry/circle-label-placement';

import type { CaptureSpotMarker } from './CaptureSpotLayer';
import type { CaptureSpotMetrics } from './capture-spot-metrics';

/** Κενό τελείας–σήματος, ως κλάσμα της ακτίνας του σήματος (το `0,15` του §3.13). */
const BADGE_GAP_FRACTION = 0.15;
/** Ελάχιστο κενό ανάμεσα σε δύο σήματα, ως κλάσμα της ακτίνας τους. */
const BADGE_PADDING_FRACTION = 0.25;

export function spotRadius(current: boolean, metrics: CaptureSpotMetrics): number {
  return current ? metrics.current : metrics.dot;
}

/** Η διάταξη, ανά `key`. Σημεία χωρίς σήμα (ο θεατής) δεν έχουν γραμμή — μένουν όμως εμπόδια για όσα έχουν. */
export function layoutSpotBadges(
  markers: readonly CaptureSpotMarker[],
  currentKey: string | null,
  image: { readonly width: number; readonly height: number },
  metrics: CaptureSpotMetrics,
): ReadonlyMap<string, LabelPlacement> {
  const circleOf = (marker: CaptureSpotMarker) => ({
    x: marker.spot.x * image.width,
    y: marker.spot.y * image.height,
    radius: spotRadius(marker.key === currentKey, metrics),
  });
  const labelled = markers.filter((marker) => marker.badge !== undefined);
  if (labelled.length === 0) return new Map();
  const prioritised = [
    ...labelled.filter((marker) => marker.key === currentKey),
    ...labelled.filter((marker) => marker.key !== currentKey),
  ];
  const placements = placeCircleLabels({
    anchors: prioritised.map((marker) => ({ ...circleOf(marker), preferredAngleRad: marker.spot.headingRad + Math.PI })),
    obstacles: markers.filter((marker) => marker.badge === undefined).map(circleOf),
    labelRadius: metrics.badge,
    gap: metrics.badge * BADGE_GAP_FRACTION,
    padding: metrics.badge * BADGE_PADDING_FRACTION,
    bounds: image,
  });
  return new Map(prioritised.map((marker, index) => [marker.key, placements[index]]));
}
