/**
 * @fileoverview **ΟΙ ΠΡΑΞΕΙΣ ΤΟΥ ΕΠΕΞΕΡΓΑΣΤΗ ΣΗΜΕΙΩΝ ΛΗΨΗΣ** — καθαρές, χωρίς React (ADR-897 Φ3).
 * @related lib/listings/photo-capture-spot (το μοντέλο) · lib/geometry/view-cone (η γεωμετρία) ·
 *   components/listings/capture-spots/* (η οθόνη)
 * @module lib/listings/photo-capture-spot-edit
 *
 * 🔑 **Μοντέλο Revit, όχι «περιστροφή με ρόδα»**: θέση = σημείο ματιού, κατεύθυνση = **στόχος** που σέρνεις, πεδίο = οι
 *   **άκρες** του κώνου που σέρνεις. Κάθε πράξη παίρνει σημείο **της εικόνας** και γυρίζει **νέο** σημείο λήψης.
 * 📐 **Οι γωνίες υπολογίζονται σε pixel, ποτέ σε κανονικοποιημένες μονάδες**: σε κάτοψη 2:1 το `(0,1; 0,1)` δεν είναι 45°.
 * 🛰️ ADR-897 §3.14 — οι ίδιες πράξεις και για το **αποτύπωμα** (από ψηλά): θέση = κέντρο, στόχευση = περιστροφή της πάνω
 *   πλευράς, και αντί για πεδίο το **μέγεθος** — λαβή πλευράς = μία διάσταση, λαβή γωνίας = και οι δύο (Shift: αναλογία).
 * ⚠️ Κάθε έξοδος περνά τα όρια της πόρτας (`captureDeclarationSchema`) — ο επεξεργαστής δεν μπορεί να παράγει σημείο
 *   που ο διακομιστής θα απέρριπτε.
 */

import { normalizeAngleDiff, normalizeAngleRad } from '@/lib/geometry/angle';
import { headingTowards } from '@/lib/geometry/view-cone';

import type { SourceFrame } from './capture-spot-frame';

import {
  clampFootprintAspect,
  clampFootprintExtent,
  DEFAULT_FOOTPRINT_ASPECT,
  DEFAULT_FOOTPRINT_EXTENT,
  type OverheadCaptureSpot,
} from './photo-capture-footprint';
import {
  DEFAULT_PHOTO_FOV_RAD,
  MAX_PHOTO_FOV_RAD,
  MIN_PHOTO_FOV_RAD,
  type CaptureDeclaration,
  type GroundCaptureSpot,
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
 * **Με τι γεννιέται μια ΝΕΑ θέση** — το είδος που διάλεξε ο άνθρωπος (ή η πρόταση του XMP) και οι αρχικές του τιμές.
 * Από το έδαφος: το πεδίο του φακού (EXIF). Από ψηλά: μέγεθος (πρόταση από ύψος + κλίμακα) και αναλογία της φωτογραφίας.
 */
export type PlacementSeed =
  | { readonly kind: 'ground'; readonly fovRad?: number }
  | { readonly kind: 'overhead'; readonly extent?: number; readonly aspect?: number; readonly headingRad?: number };

export type OverheadSeed = Extract<PlacementSeed, { readonly kind: 'overhead' }>;

export const GROUND_SEED: PlacementSeed = { kind: 'ground' };

interface SpotBase {
  readonly floorplanFileId: string;
  readonly x: number;
  readonly y: number;
  readonly headingRad: number;
}

/** Ένα σημείο είδους `seed.kind` πάνω στη βάση (κάτοψη, θέση, κατεύθυνση). */
function spotOfSeed(seed: PlacementSeed, base: SpotBase): PhotoCaptureSpot {
  if (seed.kind === 'overhead') {
    return {
      kind: 'overhead', ...base,
      // Περιστροφή **μόνο** από πρόταση που ο άνθρωπος δέχτηκε (κατεύθυνση drone + βορράς)· αλλιώς της βάσης.
      headingRad: seed.headingRad ?? base.headingRad,
      extent: roundUnit(clampFootprintExtent(seed.extent ?? DEFAULT_FOOTPRINT_EXTENT)),
      aspect: roundUnit(clampFootprintAspect(seed.aspect ?? DEFAULT_FOOTPRINT_ASPECT)),
    };
  }
  return { ...base, fovRad: clampFov(seed.fovRad ?? DEFAULT_PHOTO_FOV_RAD) };
}

/** 📍 ADR-897 §3.7 — η θέση σφραγίζεται με το παράθυρο της εικόνας **όπου μπήκε** (ποτέ με το παράθυρο της προηγούμενης). */
function sealFrame(spot: PhotoCaptureSpot, frame: SourceFrame | null): PhotoCaptureSpot {
  if (spot.kind === 'overhead') {
    const { frame: _stale, ...rest } = spot;
    return frame === null ? rest : { ...rest, frame };
  }
  const { frame: _stale, ...rest } = spot;
  return frame === null ? rest : { ...rest, frame };
}

/**
 * **Τοποθέτηση** — η φωτογραφία πάει στο `at` της κάτοψης `floorplanFileId`. Είδος, κατεύθυνση και πεδίο/μέγεθος
 * **κρατιούνται** αν υπήρχαν (μετακίνηση δεν είναι επαναπροσανατολισμός)· νέα φωτογραφία ⇒ προς τα πάνω, με το `seed`
 * (από το EXIF/XMP όταν είναι γνωστό — αλλιώς ο κύριος φακός κινητού / το προεπιλεγμένο αποτύπωμα).
 */
export function placeSpot(
  previous: PhotoCaptureSpot | null,
  floorplanFileId: string,
  at: UnitPoint,
  seed: PlacementSeed = GROUND_SEED,
  frame: SourceFrame | null = null,
): PhotoCaptureSpot {
  const position = { floorplanFileId, x: roundUnit(clampUnit(at.x)), y: roundUnit(clampUnit(at.y)) };
  const next = previous === null ? spotOfSeed(seed, { ...position, headingRad: 0 }) : { ...previous, ...position };
  return sealFrame(next, frame);
}

/**
 * **Αλλαγή είδους** μιας ήδη τοποθετημένης λήψης — θέση, κατεύθυνση, κάτοψη και παράθυρο μένουν (ο άνθρωπος δεν
 * ξαναδουλεύει ό,τι έκανε)· το πεδίο ή το μέγεθος έρχεται από το `seed`. Ίδιο είδος ⇒ ίδιο σημείο.
 */
export function withCaptureKind(spot: PhotoCaptureSpot, seed: PlacementSeed): PhotoCaptureSpot {
  if ((spot.kind ?? 'ground') === seed.kind) return spot;
  const { floorplanFileId, x, y, headingRad, frame } = spot;
  return sealFrame(spotOfSeed(seed, { floorplanFileId, x, y, headingRad }), frame ?? null);
}

/**
 * **Στόχευση** — η κάμερα κοιτάζει προς το `target` (η λαβή-στόχος του Revit)· στο αποτύπωμα η **πάνω πλευρά** στρέφεται
 * προς τα εκεί (λαβή περιστροφής). Στόχος πάνω στο σημείο ⇒ καμία αλλαγή.
 */
export function aimSpot<T extends PhotoCaptureSpot>(spot: T, target: UnitPoint, image: ImageSize): T {
  const origin = toPixel(spot, image);
  const towards = toPixel(target, image);
  if (Math.hypot(towards.x - origin.x, towards.y - origin.y) < 1e-6) return spot;
  return { ...spot, headingRad: headingTowards(origin, towards) };
}

/**
 * **Πλάτος πεδίου** — μια άκρη του κώνου σύρεται στο `edge`: το πεδίο γίνεται **διπλάσιο** της γωνίας από την
 * κατεύθυνση, συμμετρικά (ο κώνος μένει κεντραρισμένος στην κατεύθυνση — αυτό σημαίνει «κέντρο της φωτογραφίας»).
 */
export function widenSpot(spot: GroundCaptureSpot, edge: UnitPoint, image: ImageSize): GroundCaptureSpot {
  const origin = toPixel(spot, image);
  const towards = toPixel(edge, image);
  if (Math.hypot(towards.x - origin.x, towards.y - origin.y) < 1e-6) return spot;
  const half = Math.abs(normalizeAngleDiff(headingTowards(origin, towards) - spot.headingRad));
  return { ...spot, fovRad: clampFov(half * 2) };
}

/**
 * Οι οκτώ λαβές του αποτυπώματος, ως **κατευθύνσεις της φωτογραφίας** (όχι της οθόνης): `n` = η πάνω πλευρά της, όπου κι
 * αν δείχνει μετά την περιστροφή. Πλευρά = **μία** διάσταση · γωνία = και οι δύο.
 */
export const FOOTPRINT_HANDLES = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const;
export type FootprintHandle = (typeof FOOTPRINT_HANDLES)[number];

/** Πρόσημα κάθε λαβής στον τοπικό χώρο (x δεξιά, y κάτω): `0` ⇒ αυτή η διάσταση δεν αλλάζει. */
export const FOOTPRINT_HANDLE_SIGN: Readonly<Record<FootprintHandle, { readonly x: -1 | 0 | 1; readonly y: -1 | 0 | 1 }>> = {
  n: { x: 0, y: -1 }, ne: { x: 1, y: -1 }, e: { x: 1, y: 0 }, se: { x: 1, y: 1 },
  s: { x: 0, y: 1 }, sw: { x: -1, y: 1 }, w: { x: -1, y: 0 }, nw: { x: -1, y: -1 },
};

/** Το μικρότερο αποτύπωμα σε pixel, ώστε μια λαβή που περνά την απέναντι πλευρά να μην «αναποδογυρίσει» το σχήμα. */
const MIN_FOOTPRINT_SIDE_PX = 4;

/** Νέες πλευρές (pixel) από τη θέση του δείκτη στον **τοπικό** χώρο — η απέναντι πλευρά/γωνία μένει εκεί που είναι. */
function draggedSides(
  sign: (typeof FOOTPRINT_HANDLE_SIGN)[FootprintHandle],
  local: UnitPoint,
  size: { readonly width: number; readonly height: number },
  keepRatio: boolean,
): { readonly width: number; readonly height: number } {
  const along = (s: -1 | 0 | 1, value: number, current: number) =>
    s === 0 ? current : Math.max(MIN_FOOTPRINT_SIDE_PX, s * value + current / 2);
  const width = along(sign.x, local.x, size.width);
  const height = along(sign.y, local.y, size.height);
  if (!keepRatio || sign.x === 0 || sign.y === 0) return { width, height };
  // Shift σε γωνία (Figma): ένας συντελεστής και για τις δύο — η μεγαλύτερη μεταβολή κερδίζει.
  const factor = Math.max(width / size.width, height / size.height);
  return { width: size.width * factor, height: size.height * factor };
}

/**
 * **Μέγεθος αποτυπώματος από λαβή** — ιδίωμα Figma/Revit: η λαβή **πλευράς** αλλάζει μόνο τη δική της διάσταση και η
 * απέναντι πλευρά μένει σταθερή· η λαβή **γωνίας** αλλάζει ελεύθερα πλάτος και ύψος, με σταθερή την απέναντι γωνία·
 * `keepRatio` (Shift) την κλειδώνει στην αναλογία. Ο υπολογισμός γίνεται στον **τοπικό** χώρο, άρα δουλεύει σε κάθε
 * περιστροφή. Το κέντρο μετακινείται όσο χρειάζεται ώστε η σταθερή πλευρά να μη φύγει.
 */
export function resizeFootprintFrom(
  spot: OverheadCaptureSpot,
  handle: FootprintHandle,
  pointer: UnitPoint,
  image: ImageSize,
  keepRatio = false,
): OverheadCaptureSpot {
  if (!(image.width > 0) || !(image.height > 0)) return spot;
  const center = toPixel(spot, image);
  const cos = Math.cos(spot.headingRad);
  const sin = Math.sin(spot.headingRad);
  const at = toPixel(pointer, image);
  const local = { x: (at.x - center.x) * cos + (at.y - center.y) * sin, y: -(at.x - center.x) * sin + (at.y - center.y) * cos };
  const width0 = spot.extent * image.width;
  const size = { width: width0, height: width0 * spot.aspect };
  const sign = FOOTPRINT_HANDLE_SIGN[handle];
  const raw = draggedSides(sign, local, size, keepRatio);
  const extent = roundUnit(clampFootprintExtent(raw.width / image.width));
  const width = extent * image.width;
  const aspect = roundUnit(clampFootprintAspect(raw.height / width));
  // Η σταθερή πλευρά/γωνία κάθεται στο −πρόσημο·μισό· το νέο κέντρο απέχει από αυτήν μισό της νέας πλευράς.
  const shift = { x: sign.x * (width - size.width) / 2, y: sign.y * (width * aspect - size.height) / 2 };
  return {
    ...spot,
    x: roundUnit(clampUnit((center.x + shift.x * cos - shift.y * sin) / image.width)),
    y: roundUnit(clampUnit((center.y + shift.x * sin + shift.y * cos) / image.height)),
    extent,
    aspect,
  };
}

/** Μέγεθος πληκτρολογίου — πολλαπλασιαστικό (ίδια αίσθηση σε μικρό και μεγάλο αποτύπωμα), στα όρια της πόρτας. */
export function resizeFootprint(spot: OverheadCaptureSpot, factor: number): OverheadCaptureSpot {
  return { ...spot, extent: roundUnit(clampFootprintExtent(spot.extent * factor)) };
}

/** Μετακίνηση πληκτρολογίου — κλάσματα της εικόνας, σφηνωμένα στα όρια. */
export function nudgeSpot<T extends PhotoCaptureSpot>(spot: T, dx: number, dy: number): T {
  return { ...spot, x: roundUnit(clampUnit(spot.x + dx)), y: roundUnit(clampUnit(spot.y + dy)) };
}

/** Περιστροφή πληκτρολογίου — δεξιόστροφα για θετικό `deltaRad`, στο [0, 2π). */
export function rotateSpot<T extends PhotoCaptureSpot>(spot: T, deltaRad: number): T {
  return { ...spot, headingRad: normalizeAngleRad(spot.headingRad + deltaRad) };
}

/** Αλλαγή πεδίου πληκτρολογίου — σφηνωμένη στα όρια της πόρτας. */
export function resizeSpotFov(spot: GroundCaptureSpot, deltaRad: number): GroundCaptureSpot {
  return { ...spot, fovRad: clampFov(spot.fovRad + deltaRad) };
}

/** Πού κάθεται κάθε φωτογραφία ως προς την **ενεργή** κάτοψη — οι τέσσερις ομάδες της ταινίας του επεξεργαστή. */
export interface CaptureSpotGroups {
  /** Καμία θέση — η δουλειά που μένει. */
  readonly unplaced: readonly string[];
  /** 🚫 ADR-897 §3.14 — «δεν έχει θέση λήψης» (σχέδιο, έγγραφο): **δηλωμένο**, άρα όχι δουλειά που μένει. */
  readonly exempt: readonly string[];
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
export type CaptureSpotPlacement = 'unplaced' | 'exempt' | 'orphaned' | 'displaced' | 'placed';

/**
 * 🔑 **Ο ΕΝΑΣ κριτής** — τον ρωτούν η ταινία του επεξεργαστή ({@link groupCaptureSpots}), η ετικέτα κάθε γραμμής και ο
 * μετρητής του κουμπιού, ώστε τα τρία να μην μπορούν να διαφωνήσουν για το «έχει θέση;».
 */
export function captureSpotPlacementOf(
  spot: CaptureDeclaration | undefined,
  declaredFloorplans: ReadonlySet<string>,
  isDisplaced: boolean,
): CaptureSpotPlacement {
  if (spot === undefined) return 'unplaced';
  if (spot.kind === 'none') return 'exempt';
  if (!declaredFloorplans.has(spot.floorplanFileId)) return 'orphaned';
  return isDisplaced ? 'displaced' : 'placed';
}

/** Η ομαδοποίηση κρατά τη **σειρά των φωτογραφιών** μέσα σε κάθε ομάδα (η σειρά της αγγελίας). */
export function groupCaptureSpots(
  photoIds: readonly string[],
  spots: ReadonlyMap<string, CaptureDeclaration>,
  floorplanIds: readonly string[],
  activeFloorplanId: string | null,
  displaced: ReadonlySet<string> = NO_DISPLACED,
): CaptureSpotGroups {
  const declared = new Set(floorplanIds);
  const groups = { unplaced: [] as string[], exempt: [] as string[], here: [] as string[], elsewhere: [] as string[], orphaned: [] as string[], displaced: [] as string[] };
  for (const id of photoIds) {
    const spot = spots.get(id);
    const placement = captureSpotPlacementOf(spot, declared, displaced.has(id));
    if (placement !== 'placed') groups[placement].push(id);
    else if (spot !== undefined && spot.kind !== 'none' && spot.floorplanFileId === activeFloorplanId) groups.here.push(id);
    else groups.elsewhere.push(id);
  }
  return groups;
}
