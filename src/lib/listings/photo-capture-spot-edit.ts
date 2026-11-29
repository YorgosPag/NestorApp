/**
 * @fileoverview **ΟΙ ΠΡΑΞΕΙΣ ΤΟΥ ΕΠΕΞΕΡΓΑΣΤΗ ΣΗΜΕΙΩΝ ΛΗΨΗΣ** — καθαρές, χωρίς React (ADR-897 Φ3).
 * @related lib/listings/photo-capture-spot (το μοντέλο) · lib/geometry/view-cone (η γεωμετρία) ·
 *   components/listings/capture-spots/* (η οθόνη)
 * @module lib/listings/photo-capture-spot-edit
 *
 * 🔑 **Μοντέλο Revit, όχι «περιστροφή με ρόδα»**: θέση = σημείο ματιού, κατεύθυνση = **στόχος** που σέρνεις, πεδίο = οι
 *   **άκρες** του κώνου που σέρνεις. Κάθε πράξη παίρνει σημείο **της εικόνας** και γυρίζει **νέο** σημείο λήψης.
 * 📐 **Οι γωνίες υπολογίζονται σε pixel, ποτέ σε κανονικοποιημένες μονάδες**: σε κάτοψη 2:1 το `(0,1; 0,1)` δεν είναι 45°.
 * ⚠️ Κάθε έξοδος περνά τα όρια της πόρτας (`photoCaptureSpotSchema`) — ο επεξεργαστής δεν μπορεί να παράγει σημείο
 *   που ο διακομιστής θα απέρριπτε.
 */

import { normalizeAngleDiff, normalizeAngleRad } from '@/lib/geometry/angle';
import { headingTowards } from '@/lib/geometry/view-cone';

import type { SourceFrame } from './capture-spot-frame';

import {
  DEFAULT_PHOTO_FOV_RAD,
  MAX_PHOTO_FOV_RAD,
  MIN_PHOTO_FOV_RAD,
  type PhotoCaptureSpot,
} from './photo-capture-spot';

export interface ImageSize {
  readonly width: number;
  readonly height: number;
}

/** Σημείο κανονικοποιημένο [0,1] πάνω στην εικόνα. */
export interface UnitPoint {
  readonly x: number;
  readonly y: number;
}

const clampUnit = (value: number): number => Math.min(1, Math.max(0, value));
const clampFov = (value: number): number => Math.min(MAX_PHOTO_FOV_RAD, Math.max(MIN_PHOTO_FOV_RAD, value));
/**
 * **Έξι δεκαδικά στη θέση** (ADR-897 §3.11) — κάτω από το pixel για κάθε ρεαλιστική κάτοψη (1/1.000.000 της πλευράς), άρα
 * το ζουμ του επεξεργαστή **δίνει** ακρίβεια αντί να τη χάνει στο στρογγύλεμα (Figma · Revit: συντεταγμένες χωρίς χοντρό
 * πλέγμα). Ήταν 3 (≈ 5 px βήμα σε τοπογραφικό 5.000 px — ορατό «πήδημα» στο 800%). Στρογγυλεμένο ακόμη, ώστε το σύρμα να
 * μένει σταθερό και συγκρίσιμο (κανένα `0.30000000000000004` στη δήλωση).
 */
const UNIT_PRECISION = 1_000_000;
const roundUnit = (value: number): number => Math.round(value * UNIT_PRECISION) / UNIT_PRECISION;
const toPixel = (point: UnitPoint, image: ImageSize) => ({ x: point.x * image.width, y: point.y * image.height });

/**
 * **Τοποθέτηση** — η φωτογραφία πάει στο `at` της κάτοψης `floorplanFileId`. Κατεύθυνση και πεδίο **κρατιούνται** αν
 * υπήρχαν (μετακίνηση δεν είναι επαναπροσανατολισμός)· νέα φωτογραφία ⇒ προς τα πάνω, με το `fovRad` που δίνεται
 * (από το EXIF, όταν είναι γνωστό — αλλιώς ο κύριος φακός κινητού).
 */
export function placeSpot(
  previous: PhotoCaptureSpot | null,
  floorplanFileId: string,
  at: UnitPoint,
  fovRad: number = DEFAULT_PHOTO_FOV_RAD,
  frame: SourceFrame | null = null,
): PhotoCaptureSpot {
  return {
    floorplanFileId,
    x: roundUnit(clampUnit(at.x)),
    y: roundUnit(clampUnit(at.y)),
    headingRad: previous?.headingRad ?? 0,
    fovRad: previous?.fovRad ?? clampFov(fovRad),
    // 📍 ADR-897 §3.7 — η θέση σφραγίζεται με το παράθυρο της εικόνας **όπου μπήκε** (ποτέ με το παράθυρο της προηγούμενης).
    ...(frame === null ? {} : { frame }),
  };
}

/** **Στόχευση** — η κάμερα κοιτάζει προς το `target` (η λαβή-στόχος του Revit). Στόχος πάνω στο σημείο ⇒ καμία αλλαγή. */
export function aimSpot(spot: PhotoCaptureSpot, target: UnitPoint, image: ImageSize): PhotoCaptureSpot {
  const origin = toPixel(spot, image);
  const towards = toPixel(target, image);
  if (Math.hypot(towards.x - origin.x, towards.y - origin.y) < 1e-6) return spot;
  return { ...spot, headingRad: headingTowards(origin, towards) };
}

/**
 * **Πλάτος πεδίου** — μια άκρη του κώνου σύρεται στο `edge`: το πεδίο γίνεται **διπλάσιο** της γωνίας από την
 * κατεύθυνση, συμμετρικά (ο κώνος μένει κεντραρισμένος στην κατεύθυνση — αυτό σημαίνει «κέντρο της φωτογραφίας»).
 */
export function widenSpot(spot: PhotoCaptureSpot, edge: UnitPoint, image: ImageSize): PhotoCaptureSpot {
  const origin = toPixel(spot, image);
  const towards = toPixel(edge, image);
  if (Math.hypot(towards.x - origin.x, towards.y - origin.y) < 1e-6) return spot;
  const half = Math.abs(normalizeAngleDiff(headingTowards(origin, towards) - spot.headingRad));
  return { ...spot, fovRad: clampFov(half * 2) };
}

/** Μετακίνηση πληκτρολογίου — κλάσματα της εικόνας, σφηνωμένα στα όρια. */
export function nudgeSpot(spot: PhotoCaptureSpot, dx: number, dy: number): PhotoCaptureSpot {
  return { ...spot, x: roundUnit(clampUnit(spot.x + dx)), y: roundUnit(clampUnit(spot.y + dy)) };
}

/** Περιστροφή πληκτρολογίου — δεξιόστροφα για θετικό `deltaRad`, στο [0, 2π). */
export function rotateSpot(spot: PhotoCaptureSpot, deltaRad: number): PhotoCaptureSpot {
  return { ...spot, headingRad: normalizeAngleRad(spot.headingRad + deltaRad) };
}

/** Αλλαγή πεδίου πληκτρολογίου — σφηνωμένη στα όρια της πόρτας. */
export function resizeSpotFov(spot: PhotoCaptureSpot, deltaRad: number): PhotoCaptureSpot {
  return { ...spot, fovRad: clampFov(spot.fovRad + deltaRad) };
}

/** Πού κάθεται κάθε φωτογραφία ως προς την **ενεργή** κάτοψη — οι τέσσερις ομάδες της ταινίας του επεξεργαστή. */
export interface CaptureSpotGroups {
  /** Καμία θέση — η δουλειά που μένει. */
  readonly unplaced: readonly string[];
  /** Θέση **σε αυτή** την κάτοψη. */
  readonly here: readonly string[];
  /** Θέση σε **άλλη** δηλωμένη κάτοψη (άλλος όροφος). */
  readonly elsewhere: readonly string[];
  /** Θέση σε κάτοψη που **δεν** είναι πια δηλωμένη — δεν φαίνεται στο κοινό, ο άνθρωπος πρέπει να το μάθει. */
  readonly orphaned: readonly string[];
  /**
   * 📍 ADR-897 §3.7 — η κάτοψη **ξαναβγήκε** και η θέση **δεν υπάρχει** στη νέα εικόνα. Δεν φαίνεται στο κοινό· ο άνθρωπος
   * την ξανατοποθετεί. (Όσες απλώς μετακινήθηκαν τις επαναπροβάλλει ο `reprojectCaptureSpot` χωρίς να ρωτήσει κανέναν.)
   */
  readonly displaced: readonly string[];
}

const NO_DISPLACED: ReadonlySet<string> = new Set();

/**
 * **Πού στέκεται η θέση λήψης μιας φωτογραφίας** — ανεξάρτητα από ενεργή καρτέλα (ADR-897 §3.9). `placed` = φαίνεται
 * στο κοινό· οι άλλες τρεις **δεν** φαίνονται, και ο άνθρωπος πρέπει να μάθει γιατί.
 */
export type CaptureSpotPlacement = 'unplaced' | 'orphaned' | 'displaced' | 'placed';

/**
 * 🔑 **Ο ΕΝΑΣ κριτής** — τον ρωτούν η ταινία του επεξεργαστή ({@link groupCaptureSpots}), η ετικέτα κάθε γραμμής και ο
 * μετρητής του κουμπιού, ώστε τα τρία να μην μπορούν να διαφωνήσουν για το «έχει θέση;».
 */
export function captureSpotPlacementOf(
  spot: PhotoCaptureSpot | undefined,
  declaredFloorplans: ReadonlySet<string>,
  isDisplaced: boolean,
): CaptureSpotPlacement {
  if (spot === undefined) return 'unplaced';
  if (!declaredFloorplans.has(spot.floorplanFileId)) return 'orphaned';
  return isDisplaced ? 'displaced' : 'placed';
}

/** Η ομαδοποίηση κρατά τη **σειρά των φωτογραφιών** μέσα σε κάθε ομάδα (η σειρά της αγγελίας). */
export function groupCaptureSpots(
  photoIds: readonly string[],
  spots: ReadonlyMap<string, PhotoCaptureSpot>,
  floorplanIds: readonly string[],
  activeFloorplanId: string | null,
  displaced: ReadonlySet<string> = NO_DISPLACED,
): CaptureSpotGroups {
  const declared = new Set(floorplanIds);
  const groups = { unplaced: [] as string[], here: [] as string[], elsewhere: [] as string[], orphaned: [] as string[], displaced: [] as string[] };
  for (const id of photoIds) {
    const spot = spots.get(id);
    const placement = captureSpotPlacementOf(spot, declared, displaced.has(id));
    if (placement !== 'placed') groups[placement].push(id);
    else if (spot?.floorplanFileId === activeFloorplanId) groups.here.push(id);
    else groups.elsewhere.push(id);
  }
  return groups;
}
