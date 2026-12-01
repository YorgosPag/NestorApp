/**
 * @fileoverview 🛰️ **ΤΟ ΑΠΟΤΥΠΩΜΑ ΜΙΑΣ ΚΑΘΕΤΗΣ ΛΗΨΗΣ** — ορθοφωτογραφία / drone πάνω στην κάτοψη (ADR-897 §3.14).
 * @related lib/listings/photo-capture-spot (η ένωση δηλώσεων) · lib/listings/photo-capture-spot-edit (οι πράξεις) ·
 *   services/listings/photo-capture-facts (η πρόταση από το XMP)
 * @module lib/listings/photo-capture-footprint
 *
 * 🔑 **Μια κάθετη λήψη δεν έχει κατεύθυνση ματιού — έχει ΑΠΟΤΥΠΩΜΑ.** Ο κώνος του Revit περιγράφει κάμερα που κοιτάζει
 *   οριζόντια· η κάμερα που κοιτάζει **κάτω** βλέπει ένα ορθογώνιο εδάφους. Πρότυπο: τα αποτυπώματα εικόνων της
 *   φωτογραμμετρίας (ορθογώνιο με την αναλογία της φωτογραφίας, στραμμένο όπως η πάνω πλευρά της).
 *
 * 📐 **Συμβάσεις** (ίδιος χώρος με το σημείο λήψης — η εικόνα κάτοψης):
 * - `x`, `y` = **κέντρο** του αποτυπώματος, ∈ [0,1] από πάνω-αριστερά.
 * - `headingRad` = πού δείχνει η **πάνω πλευρά της φωτογραφίας** πάνω στην κάτοψη (0 = προς τα πάνω, δεξιόστροφα — ίδια
 *   σύμβαση με τον κώνο, άρα ίδιος αποδότης `rotate()` και ίδιες πράξεις περιστροφής/μετακίνησης).
 * - `extent` = το **πλάτος** του αποτυπώματος ως κλάσμα του **πλάτους** της κάτοψης· `aspect` = ύψος/πλάτος. Το ύψος δεν
 *   είναι δεύτερο κλάσμα της κάτοψης (που θα άλλαζε νόημα σε μη τετράγωνη εικόνα), αλλά λόγος — ανεξάρτητος από την κάτοψη.
 *   Νέο αποτύπωμα γεννιέται με την αναλογία **της φωτογραφίας**· ο άνθρωπος την αλλάζει από τις πλευρές (Giorgio 2026-12-01:
 *   «να αλλάζει μόνο ως προς μία κατεύθυνση» — μια ορθοφωτογραφία κομμένη/στρεβλή δεν καλύπτει πάντα το κάδρο της).
 *
 * ⚠️ **Καθαρό module** — καμία εξάρτηση από React, Firestore ή `exifr`.
 */

import { z } from 'zod';

import { degToRad } from '@/lib/geometry/angle';

import type { SourceFrame } from './capture-spot-frame';

// ============================================================================
// 1. ΤΟ ΜΟΝΤΕΛΟ
// ============================================================================

export interface OverheadCaptureSpot {
  readonly kind: 'overhead';
  readonly floorplanFileId: string;
  readonly x: number;
  readonly y: number;
  readonly headingRad: number;
  readonly extent: number;
  readonly aspect: number;
  /** 📍 ADR-897 §3.7 — όπως στο σημείο: το παράθυρο της πηγής τη στιγμή της δήλωσης. ⛔ Ποτέ στο κοινό. */
  readonly frame?: SourceFrame;
}

/** Το δημόσιο αποτύπωμα — η κάτοψη ως **δείκτης** (`floorplans[]`), καμία εσωτερική ταυτότητα. */
export interface ListingOverheadCaptureSpot {
  readonly kind: 'overhead';
  readonly floorplanIndex: number;
  readonly x: number;
  readonly y: number;
  readonly headingRad: number;
  readonly extent: number;
  readonly aspect: number;
}

/** Το μικρότερο αποτύπωμα — 1% του πλάτους: κάτω από αυτό δεν πιάνεται με δείκτη. */
export const MIN_FOOTPRINT_EXTENT = 0.01;
/** Το μεγαλύτερο — 1,5× το πλάτος: μια ορθοφωτογραφία μπορεί να καλύπτει **περισσότερα** από το οικόπεδο της κάτοψης. */
export const MAX_FOOTPRINT_EXTENT = 1.5;
/** Νέο αποτύπωμα χωρίς πρόταση μεγέθους — το ένα τέταρτο της κάτοψης, ορατό χωρίς να τη σκεπάζει. */
export const DEFAULT_FOOTPRINT_EXTENT = 0.25;
export const MIN_FOOTPRINT_ASPECT = 0.2;
export const MAX_FOOTPRINT_ASPECT = 5;
/** Χωρίς διαστάσεις φωτογραφίας — 4:3 οριζόντιο, το κάδρο των αισθητήρων drone. */
export const DEFAULT_FOOTPRINT_ASPECT = 3 / 4;

/**
 * 🔑 **Τα δύο σχήματα κάθε δήλωσης θέσης** — κλάσμα της κάτοψης (0…1) και κατεύθυνση (0…2π). Ένας ορισμός για όλα τα είδη:
 * το `photo-capture-spot` τα εισάγει από εδώ (ήδη εισάγει τα σχήματα του αποτυπώματος, άρα κανένας νέος κύκλος).
 */
export const captureUnitSchema = z.number().finite().min(0).max(1);
export const captureHeadingSchema = z.number().finite().min(0).max(Math.PI * 2);
const unit = captureUnitSchema;
const heading = captureHeadingSchema;
/**
 * Τα δύο πεδία του αποτυπώματος για τα σχήματα της πόρτας. ⚠️ Το πλήρες σχήμα (με `frame`) ζει στο `photo-capture-spot`:
 * εδώ μόνο **τύπος** από το `capture-spot-frame`, ώστε η επαναπροβολή να διαβάζει τα όρια χωρίς κύκλο εισαγωγών (CHECK 3.80).
 */
export const footprintExtentSchema = z.number().finite().min(MIN_FOOTPRINT_EXTENT).max(MAX_FOOTPRINT_EXTENT);
export const footprintAspectSchema = z.number().finite().min(MIN_FOOTPRINT_ASPECT).max(MAX_FOOTPRINT_ASPECT);
const extent = footprintExtentSchema;
const aspect = footprintAspectSchema;

export const listingOverheadCaptureSpotSchema = z
  .object({ kind: z.literal('overhead'), floorplanIndex: z.number().int().min(0), x: unit, y: unit, headingRad: heading, extent, aspect })
  .strict();

export const clampFootprintExtent = (value: number): number =>
  Math.min(MAX_FOOTPRINT_EXTENT, Math.max(MIN_FOOTPRINT_EXTENT, value));
export const clampFootprintAspect = (value: number): number =>
  Math.min(MAX_FOOTPRINT_ASPECT, Math.max(MIN_FOOTPRINT_ASPECT, value));

// ============================================================================
// 2. Η ΓΕΩΜΕΤΡΙΑ — ΕΝΑΣ ορισμός για απόδοση, λαβές και πρόταση
// ============================================================================

interface Point {
  readonly x: number;
  readonly y: number;
}

/** Η γεωμετρία που χρειάζεται η απόδοση — κοινή σε αποθηκευμένη και δημόσια μορφή. */
export interface FootprintGeometry {
  readonly x: number;
  readonly y: number;
  readonly headingRad: number;
  readonly extent: number;
  readonly aspect: number;
}

/** Πλάτος/ύψος του αποτυπώματος σε **pixel της εικόνας κάτοψης** (πριν την περιστροφή). */
export function footprintSize(spot: FootprintGeometry, image: { readonly width: number }): { readonly width: number; readonly height: number } {
  const width = spot.extent * image.width;
  return { width, height: width * spot.aspect };
}

/**
 * Σημείο του **τοπικού** χώρου του αποτυπώματος (κέντρο = 0,0, πάνω = −y) σε pixel της εικόνας — ο ίδιος πίνακας με το
 * SVG `translate(cx cy) rotate(θ)`, ώστε λαβές και σχήμα να μη μπορούν να αποκλίνουν.
 */
export function footprintPoint(spot: FootprintGeometry, image: { readonly width: number; readonly height: number }, local: Point): Point {
  const cos = Math.cos(spot.headingRad);
  const sin = Math.sin(spot.headingRad);
  return {
    x: spot.x * image.width + local.x * cos - local.y * sin,
    y: spot.y * image.height + local.x * sin + local.y * cos,
  };
}

/** Οι τέσσερις γωνίες (πάνω-αριστερά, πάνω-δεξιά, κάτω-δεξιά, κάτω-αριστερά) σε pixel της εικόνας. */
export function footprintCorners(
  spot: FootprintGeometry,
  image: { readonly width: number; readonly height: number },
): readonly [Point, Point, Point, Point] {
  const { width, height } = footprintSize(spot, image);
  const w = width / 2;
  const h = height / 2;
  return [
    footprintPoint(spot, image, { x: -w, y: -h }),
    footprintPoint(spot, image, { x: w, y: -h }),
    footprintPoint(spot, image, { x: w, y: h }),
    footprintPoint(spot, image, { x: -w, y: h }),
  ];
}

// ============================================================================
// 3. Η ΠΡΟΤΑΣΗ ΑΠΟ ΤΑ ΜΕΤΑΔΕΔΟΜΕΝΑ
// ============================================================================

/**
 * **Ανοχή nadir** — η DJI γράφει `GimbalPitchDegree = -90` για κάθετη λήψη, αλλά η τιμή **δεν είναι πάντα ακριβής**
 * (τεκμηριωμένο στην κοινότητα Pix4D). ±15° πιάνει τις πραγματικές κάθετες χωρίς να πιάνει τις πλάγιες 45°/60°.
 */
export const NADIR_TOLERANCE_RAD = degToRad(15);

/** Κλίση κάμερας (0 = οριζόντια, −90° = κάτω) ⇒ κάθετη λήψη; — `null`/άκυρο ⇒ «δεν ξέρουμε», όχι «όχι». */
export function isNadirPitch(pitchRad: number | null): boolean {
  return pitchRad !== null && Number.isFinite(pitchRad) && Math.abs(pitchRad + Math.PI / 2) <= NADIR_TOLERANCE_RAD;
}

/**
 * **Πλάτος εδάφους της κάθετης λήψης**, σε μέτρα: `2 · ύψος · tan(πεδίο/2)` (μοντέλο οπής, επίπεδο έδαφος).
 * `null` όταν λείπει ή είναι άκυρο ένα από τα δύο — ποτέ μαντεψιά.
 */
export function footprintGroundWidthMeters(altitudeM: number | null, horizontalFovRad: number | null): number | null {
  if (altitudeM === null || horizontalFovRad === null) return null;
  if (!(altitudeM > 0) || !(horizontalFovRad > 0) || horizontalFovRad >= Math.PI) return null;
  return 2 * altitudeM * Math.tan(horizontalFovRad / 2);
}

/**
 * Μέτρα εδάφους ⇒ `extent` της κάτοψης, μέσω της **κλίμακας της κάτοψης** (pixel εικόνας ανά μέτρο — `resolveMeasurementScale`).
 * `null` χωρίς κλίμακα ή όταν το αποτέλεσμα πέφτει έξω από τα όρια της πόρτας (π.χ. λάθος υψόμετρο): καλύτερα καμία
 * πρόταση από πρόταση που δεν θα γινόταν δεκτή.
 */
export function footprintExtentFromMeters(
  widthM: number | null,
  unitsPerMeter: number | null,
  imageWidthPx: number,
): number | null {
  if (widthM === null || unitsPerMeter === null || !(unitsPerMeter > 0) || !(imageWidthPx > 0)) return null;
  const value = (widthM * unitsPerMeter) / imageWidthPx;
  return value >= MIN_FOOTPRINT_EXTENT && value <= MAX_FOOTPRINT_EXTENT ? value : null;
}
