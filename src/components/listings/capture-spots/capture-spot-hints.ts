/**
 * @fileoverview 💡 **ΤΙ ΠΡΟΤΕΙΝΟΥΝ ΤΑ ΜΕΤΑΔΕΔΟΜΕΝΑ** για την επιλεγμένη φωτογραφία — πυξίδα (Φ5.2) και «από ψηλά» (§3.14).
 * @related CaptureSpotInspector.tsx (η κάρτα «Χρήση») · services/filesystem/capture-facts.client (τα γεγονότα) ·
 *   lib/listings/photo-capture-footprint (η αριθμητική του αποτυπώματος) · lib/listings/floorplan-north
 * @module components/listings/capture-spots/capture-spot-hints
 *
 * 🔑 **Τα μεταδεδομένα ΠΡΟΤΕΙΝΟΥΝ, δεν αποφασίζουν**: η πυξίδα ξεφεύγει μέσα σε κτίριο, και η κλίση του gimbal της DJI
 *   δεν είναι πάντα ακριβής. Κάθε πρόταση φαίνεται με την τιμή της και εφαρμόζεται **μόνο** με «Χρήση».
 * 🏆 **Πάνω από τα εργαλεία φωτογραμμετρίας για ακίνητα**: ένα drone που γράφει κλίση, κατεύθυνση **και** σχετικό ύψος
 *   δίνει εδώ **ολόκληρο** το αποτύπωμα — είδος, περιστροφή (κατεύθυνση + βορράς της κάτοψης) και μέγεθος
 *   (`2·ύψος·tan(πεδίο/2)` × κλίμακα της κάτοψης). Ό,τι λείπει, απλώς δεν προτείνεται — ποτέ μαντεψιά.
 * ⚠️ Καθαρές συναρτήσεις — κανένα React.
 */

import type { CaptureSurvey } from '@/lib/listings/capture-survey';
import { headingFromCompass } from '@/lib/listings/floorplan-north';
import { footprintExtentFromMeters, footprintGroundWidthMeters } from '@/lib/listings/photo-capture-footprint';
import type { PhotoCaptureSpot } from '@/lib/listings/photo-capture-spot';
import type { OverheadSeed, PlacementSeed } from '@/lib/listings/photo-capture-spot-edit';
import type { CaptureFactsSuggestion } from '@/services/filesystem/capture-facts.client';

/** Τι λέει η πυξίδα για την επιλεγμένη φωτογραφία. */
export type CompassHint =
  | { readonly kind: 'none' }
  | { readonly kind: 'needsNorth' }
  | { readonly kind: 'suggest'; readonly headingRad: number };

/**
 * 🧭 **Τι λέει η πυξίδα για λήψη από το έδαφος** (Φ5.2) — πρόταση **μόνο** όταν ξέρουμε και την πυξίδα **και** τον βορρά
 * της κάτοψης όπου στέκεται η φωτογραφία (όχι της ενεργής καρτέλας: ο βορράς είναι ανά κάτοψη).
 */
export function compassHintOf(facts: CaptureFactsSuggestion | null, spot: PhotoCaptureSpot | null, survey: CaptureSurvey): CompassHint {
  const compassRad = facts?.compassRad ?? null;
  if (compassRad === null || spot === null || spot.kind === 'overhead') return { kind: 'none' };
  const north = survey.north.get(spot.floorplanFileId);
  return north === undefined ? { kind: 'needsNorth' } : { kind: 'suggest', headingRad: headingFromCompass(north, compassRad) };
}

/** Η κλίμακα της κάτοψης που φαίνεται — pixel εικόνας ανά μέτρο + πλάτος εικόνας (για το μέγεθος του αποτυπώματος). */
export interface FloorplanScaleFacts {
  readonly floorplanId: string;
  readonly unitsPerMeter: number | null;
  readonly imageWidth: number;
}

/**
 * 🛰️ **Η πρόταση «από ψηλά»** — υπάρχει μόνο όταν η φωτογραφία **λέει** κάθετη λήψη. `rotationRad`/`extent` = `null`
 * όταν λείπει κάτι (κατεύθυνση ή βορράς · ύψος, φακός ή κλίμακα): η πρόταση του **είδους** στέκει και μόνη της.
 */
export type OverheadHint =
  | { readonly kind: 'none' }
  | { readonly kind: 'suggest'; readonly rotationRad: number | null; readonly extent: number | null };

const NO_OVERHEAD: OverheadHint = { kind: 'none' };

/** Η κάτοψη στην οποία μιλάμε: της θέσης, αν υπάρχει· αλλιώς η ενεργή (εκεί θα πάει το πρώτο κλικ). */
const floorplanOfHint = (spot: PhotoCaptureSpot | null, activeFloorplanId: string | null): string | null =>
  spot?.floorplanFileId ?? activeFloorplanId;

export function overheadHintOf(
  facts: CaptureFactsSuggestion | null,
  spot: PhotoCaptureSpot | null,
  survey: CaptureSurvey,
  activeFloorplanId: string | null,
  scale: FloorplanScaleFacts | null,
): OverheadHint {
  const overhead = facts?.overhead ?? null;
  if (overhead === null) return NO_OVERHEAD;
  const floorplanId = floorplanOfHint(spot, activeFloorplanId);
  const north = floorplanId === null ? undefined : survey.north.get(floorplanId);
  const rotationRad = overhead.yawRad === null || north === undefined ? null : headingFromCompass(north, overhead.yawRad);
  // Η κλίμακα ισχύει μόνο για την κάτοψη που **μέτρησε** — άλλη κάτοψη, άλλα pixel ανά μέτρο.
  const sameFloorplan = scale !== null && scale.floorplanId === floorplanId;
  const extent = sameFloorplan
    ? footprintExtentFromMeters(footprintGroundWidthMeters(overhead.altitudeM, facts?.fovRad ?? null), scale.unitsPerMeter, scale.imageWidth)
    : null;
  return { kind: 'suggest', rotationRad, extent };
}

/**
 * **Με τι γεννιέται η επόμενη τοποθέτηση** — ό,τι διάλεξε ο άνθρωπος (`pending`), συμπληρωμένο με τα **γεγονότα** της
 * φωτογραφίας που δεν είναι κρίση: πεδίο φακού για τον κώνο, αναλογία πλευρών για το αποτύπωμα. Μέγεθος και περιστροφή
 * μπαίνουν **μόνο** αν τα έβαλε ήδη το `pending` (δηλαδή ο άνθρωπος πάτησε «Χρήση»).
 */
export function placementSeedOf(pending: PlacementSeed, facts: CaptureFactsSuggestion | null): PlacementSeed {
  if (pending.kind === 'ground') return { ...pending, fovRad: pending.fovRad ?? facts?.fovRad ?? undefined };
  return { ...pending, aspect: pending.aspect ?? facts?.aspect ?? undefined };
}

/** Η πρόταση «από ψηλά» ως σπόρος — ό,τι ξέρει (μέγεθος, περιστροφή) και τίποτε άλλο. */
export function seedOfOverheadHint(hint: Extract<OverheadHint, { kind: 'suggest' }>): OverheadSeed {
  return { kind: 'overhead', extent: hint.extent ?? undefined, headingRad: hint.rotationRad ?? undefined };
}
