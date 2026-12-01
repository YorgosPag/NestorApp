/**
 * @fileoverview **«ΑΠΟ ΠΟΥ ΤΡΑΒΗΧΤΗΚΕ ΑΥΤΗ Η ΦΩΤΟΓΡΑΦΙΑ, ΚΑΙ ΠΡΟΣ ΤΑ ΠΟΥ ΚΟΙΤΑΖΕΙ;»** — η μία απάντηση (ADR-897).
 * @related ADR-897 · ADR-880 (η αδελφή δήλωση: `photo-focal-point`) · ADR-841 §7 Α17 (οι κατόψεις)
 * @module lib/listings/photo-capture-spot
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔑 ΔΕΥΤΕΡΗ ΔΗΛΩΣΗ ΔΙΠΛΑ ΣΤΟ ΣΗΜΕΙΟ ΕΣΤΙΑΣΗΣ — ΙΔΙΟ ΚΑΝΑΛΙ, ΚΑΝΕΝΑ ΝΕΟ
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Το σημείο εστίασης απαντά *«πού είναι το θέμα **μέσα** στη φωτογραφία;»*· αυτό εδώ απαντά
 * *«πού στεκόταν η **κάμερα** μέσα στο σπίτι;»*. Ίδιο είδος γνώσης *(ανθρώπινη δήλωση ανά
 * φωτογραφία, δεμένη στο `FileRecord.id`, ποτέ στη θέση)* ⇒ ίδιος κύκλος ζωής από άκρη σε άκρη.
 *
 * 🏆 **Μοντέλο Revit** *(σημείο ματιού + κατεύθυνση + οπτικό πεδίο)* και όχι μόνο «πινέζα» όπως
 * Kuula/3DVista: ο κώνος έχει το **πραγματικό** εύρος του φακού όταν το ξέρουμε από το EXIF
 * *(δες {@link horizontalFovFromExif})* — η Zillow δείχνει σταθερό κώνο.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 📐 ΣΥΜΒΑΣΕΙΣ ΧΩΡΟΥ — ΧΩΡΟΣ ΤΗΣ ΕΙΚΟΝΑΣ ΚΑΤΟΨΗΣ, ΟΧΙ ΤΟΥ ΚΟΣΜΟΥ
 * ────────────────────────────────────────────────────────────────────────────
 *
 * - `x`, `y` ∈ [0,1] από **πάνω-αριστερά** της (ήδη προσανατολισμένης) εικόνας κάτοψης — ίδια
 *   σύμβαση με το {@link PhotoFocalPoint}. Τα παράγωγα του ραφιού είναι η **ίδια εικόνα σε άλλο
 *   μέγεθος** ⇒ ένα σημείο ισχύει για όλα.
 * - `headingRad`: `0` = προς τα **πάνω** της εικόνας, **δεξιόστροφα** — η σύμβαση του SVG
 *   `rotate()`, άρα ο αποδότης γράφει την τιμή **αυτούσια**. ⚠️ **Δεν** είναι πυξίδα: μια
 *   raster κάτοψη δεν ξέρει πού είναι ο βορράς.
 * - `fovRad`: **οριζόντιο** οπτικό πεδίο, ∈ [{@link MIN_PHOTO_FOV_RAD}, {@link MAX_PHOTO_FOV_RAD}].
 *
 * 🛰️ **ADR-897 §3.14 — τρία είδη δήλωσης στον ΙΔΙΟ χάρτη**: από το έδαφος (κώνος) · από ψηλά (αποτύπωμα,
 *   `photo-capture-footprint`) · «δεν έχει θέση» (εξαίρεση). Ένας χάρτης ⇒ ένας κύκλος ζωής, και αμοιβαίος αποκλεισμός
 *   από κατασκευή. Δύο αναγνώσεις: {@link readDeclaredCaptures} (όλα — για όποιον ξαναγράφει) · {@link readDeclaredCaptureSpots}
 *   (μόνο τοποθετημένα — για όποιον δημοσιεύει).
 *
 * ⚠️ **Καθαρό module** — καμία εξάρτηση από React, Firestore ή `exifr`.
 */

import { z } from 'zod';

import { degToRad, normalizeAngleRad } from '@/lib/geometry/angle';

import { sameSourceFrame, sourceFrameSchema, type SourceFrame } from './capture-spot-frame';
import {
  captureHeadingSchema,
  captureUnitSchema,
  footprintAspectSchema,
  footprintExtentSchema,
  listingOverheadCaptureSpotSchema,
  type ListingOverheadCaptureSpot,
  type OverheadCaptureSpot,
} from './photo-capture-footprint';
import { readDeclaredFileMap, sameDeclaredFileMap, withDeclaredFileEntry } from './declared-file-map';
import { isPlainRecord } from '@/lib/type-guards';

// ============================================================================
// 1. Η ΔΗΛΩΣΗ ΛΗΨΗΣ — τρία είδη, ΕΝΑΣ χάρτης (ADR-897 §3.14)
// ============================================================================

/**
 * Το σημείο λήψης **από το έδαφος** (κώνος, μοντέλο Revit) — το αρχικό είδος.
 * 🔑 **Χωρίς `kind` στην αποθήκευση**: κάθε σημείο που γράφτηκε πριν το §3.14 **είναι** ήδη αυτό το είδος, byte-προς-byte —
 *   καμία μετάπτωση. Η ανάγνωση αφαιρεί ένα ρητό `'ground'`, ώστε η ισότητα να μη βλέπει δύο γραφές της ίδιας δήλωσης.
 */
export interface GroundCaptureSpot {
  readonly kind?: 'ground';
  /** Ποια κάτοψη (όροφος) — `FileRecord.id` της **δηλωμένης** κάτοψης. */
  readonly floorplanFileId: string;
  readonly x: number;
  readonly y: number;
  readonly headingRad: number;
  readonly fovRad: number;
  /**
   * 📍 ADR-897 §3.7 — το παράθυρο της πηγής της κάτοψης **τη στιγμή της δήλωσης** (μόνο κατόψεις DXF/PDF). Όταν το PNG
   * ξαναβγεί με άλλο κόψιμο, το σημείο **επαναπροβάλλεται** (`reprojectCaptureSpot`). Απόν ⇒ οι συντεταγμένες ισχύουν ως έχουν.
   * ⛔ Δεν φεύγει ποτέ στο κοινό ({@link ListingCaptureSpot}).
   */
  readonly frame?: SourceFrame;
}

/** **Τοποθετημένη** λήψη — από το έδαφος (κώνος) ή από ψηλά (αποτύπωμα). Και οι δύο έχουν κάτοψη, θέση, προσανατολισμό. */
export type PhotoCaptureSpot = GroundCaptureSpot | OverheadCaptureSpot;

/**
 * 🚫 **«Δεν έχει θέση λήψης»** — εικόνα σχεδίου, έγγραφο, γραφικό: ο άνθρωπος **δήλωσε** ότι η ερώτηση «από πού;» δεν
 * έχει νόημα. Ζει στον **ίδιο** χάρτη με τη θέση ⇒ ίδιος κύκλος ζωής (PATCH, φόρμα, διαδοχή), και θέση + εξαίρεση για
 * την ίδια φωτογραφία είναι **αδύνατες από κατασκευή**. ⛔ Ποτέ στο κοινό: δεν είναι γεγονός για τον επισκέπτη.
 */
export interface CaptureExemption {
  readonly kind: 'none';
}

/** Ό,τι μπορεί να δηλώσει ο άνθρωπος για μια φωτογραφία. Απουσία γραμμής = «δεν το έχει δηλώσει ακόμη». */
export type CaptureDeclaration = PhotoCaptureSpot | CaptureExemption;

export type CaptureKind = 'ground' | 'overhead' | 'none';

export const CAPTURE_EXEMPTION: CaptureExemption = Object.freeze({ kind: 'none' });

/** Το είδος μιας δήλωσης — το απόν `kind` είναι «από το έδαφος». */
export function captureKindOf(declaration: CaptureDeclaration): CaptureKind {
  return declaration.kind ?? 'ground';
}

/** Έχει κάτοψη και θέση; — ο φρουρός που ζητά κάθε αναγνώστης θέσης. */
export function isPlacedCapture(declaration: CaptureDeclaration | null | undefined): declaration is PhotoCaptureSpot {
  return declaration != null && declaration.kind !== 'none';
}

export function isOverheadCapture(declaration: CaptureDeclaration | null | undefined): declaration is OverheadCaptureSpot {
  return declaration?.kind === 'overhead';
}

/** Το δημόσιο σημείο από το έδαφος — η κάτοψη ως **δείκτης** στο `floorplans[]`. */
export interface ListingGroundCaptureSpot {
  readonly kind?: 'ground';
  readonly floorplanIndex: number;
  readonly x: number;
  readonly y: number;
  readonly headingRad: number;
  readonly fovRad: number;
}

/**
 * Το σημείο λήψης **όπως το βλέπει το κοινό** — η κάτοψη ως **δείκτης** στο `floorplans[]` του **ίδιου** εγγράφου.
 *
 * 🔴 **Καμία εσωτερική ταυτότητα αρχείου δεν φεύγει στο κοινό.** Ο δείκτης είναι σταθερός επειδή
 * `gallery` και `floorplans` γράφονται **μαζί**, ατομικά, από τον ένα γραφέα (`withPublishedGallery`).
 */
export type ListingCaptureSpot = ListingGroundCaptureSpot | ListingOverheadCaptureSpot;

/**
 * Πλάτος/ύψος του κάδρου 35 mm — η βάση του `FocalLengthIn35mmFilm`.
 * ⚠️ Δηλώνονται **πριν** το {@link DEFAULT_PHOTO_FOV_RAD}, που τα διαβάζει κατά την αρχικοποίηση του module.
 */
const FILM_35MM_WIDTH_MM = 36;
const FILM_35MM_HEIGHT_MM = 24;

/** Το στενότερο λογικό πεδίο — τηλεφακός ~200 mm ισοδύναμου (≈ 10°). */
export const MIN_PHOTO_FOV_RAD = degToRad(10);
/** Το ευρύτερο **επίπεδο** πεδίο — υπερευρυγώνιος ~10 mm ισοδύναμου (≈ 121°). Τα 360° είναι το spatial-tour. */
export const MAX_PHOTO_FOV_RAD = degToRad(125);
/**
 * Η προεπιλογή όταν το EXIF σιωπά — ο **κύριος φακός κινητού** (~26 mm ισοδύναμου ⇒ ≈ 69°), δηλαδή
 * η συντριπτική πλειονότητα των φωτογραφιών αγγελιών.
 */
export const DEFAULT_PHOTO_FOV_RAD = horizontalFovFromFocal35(26);

const unit = captureUnitSchema;
const heading = captureHeadingSchema;
const fov = z.number().finite().min(MIN_PHOTO_FOV_RAD).max(MAX_PHOTO_FOV_RAD);
const fileId = z.string().trim().min(1).max(128);

const groundCaptureSpotSchema = z
  .object({
    kind: z.literal('ground').optional(), floorplanFileId: fileId, x: unit, y: unit, headingRad: heading, fovRad: fov,
    frame: sourceFrameSchema.optional(),
  })
  .strict();

const overheadCaptureSpotSchema = z
  .object({
    kind: z.literal('overhead'), floorplanFileId: fileId, x: unit, y: unit, headingRad: heading,
    extent: footprintExtentSchema, aspect: footprintAspectSchema, frame: sourceFrameSchema.optional(),
  })
  .strict();

const captureExemptionSchema = z.object({ kind: z.literal('none') }).strict();

/** Το σχήμα της **πόρτας** (PATCH γραφείου, φόρμα κατόχου) για **μία** δήλωση — αυστηρό: σκουπίδι απορρίπτεται. */
export const captureDeclarationSchema = z.union([groundCaptureSpotSchema, overheadCaptureSpotSchema, captureExemptionSchema]);

/** Το σχήμα του **χάρτη** `photoFileId → δήλωση` στην πόρτα. */
export function declaredCaptureSpotsSchema(limit: number) {
  return z
    .record(fileId, captureDeclarationSchema)
    .refine((value) => Object.keys(value).length <= limit, { message: `at most ${limit} capture spots` });
}

const withFrame = <T extends object>(value: T, frame: SourceFrame | undefined): T =>
  frame === undefined ? value : { ...value, frame };

/**
 * **Η μία ανάγνωση αποθηκευμένης δήλωσης** — ποτέ δεν πετά. Άκυρο ⇒ `null` («κανείς δεν δήλωσε»).
 *
 * 🔑 Η κατεύθυνση **κανονικοποιείται** στο [0, 2π) πριν τον έλεγχο: `-π/2` και `3π/2` είναι η
 * **ίδια** δήλωση, και ένα ιστορικό έγγραφο με την πρώτη δεν πρέπει να χάσει το σημείο του.
 */
export function readCaptureDeclaration(value: unknown): CaptureDeclaration | null {
  const normalised = isPlainRecord(value) && typeof value.headingRad === 'number'
    ? { ...value, headingRad: normalizeAngleRad(value.headingRad) }
    : value;
  const parsed = captureDeclarationSchema.safeParse(normalised);
  if (!parsed.success) return null;
  const data = parsed.data;
  if (data.kind === 'none') return CAPTURE_EXEMPTION;
  if (data.kind === 'overhead') {
    const { floorplanFileId, x, y, headingRad, extent, aspect, frame } = data;
    return withFrame<OverheadCaptureSpot>({ kind: 'overhead', floorplanFileId, x, y, headingRad, extent, aspect }, frame);
  }
  const { floorplanFileId, x, y, headingRad, fovRad, frame } = data;
  return withFrame<GroundCaptureSpot>({ floorplanFileId, x, y, headingRad, fovRad }, frame);
}

/**
 * **Όλες οι δηλώσεις ανά φωτογραφία** (`FileRecord.id` → δήλωση) — για ό,τι **ξαναγράφει** τον χάρτη (πρόχειρο του
 * επεξεργαστή, φόρμα κατόχου). ⚠️ Ο γραφέας ΠΡΕΠΕΙ να διαβάζει από εδώ: η ανάγνωση μόνο θέσεων θα έσβηνε σιωπηλά κάθε
 * «δεν έχει θέση» στην επόμενη αποθήκευση. Άκυρη γραμμή πέφτει **μόνη της**.
 */
export function readDeclaredCaptures(value: unknown): ReadonlyMap<string, CaptureDeclaration> {
  return readDeclaredFileMap(value, readCaptureDeclaration);
}

/** **Μόνο οι τοποθετημένες** λήψεις — για όποιον **δημοσιεύει** (ράφι, φάκελος): η εξαίρεση δεν είναι γεγονός για το κοινό. */
export function readDeclaredCaptureSpots(value: unknown): ReadonlyMap<string, PhotoCaptureSpot> {
  return readDeclaredFileMap(value, (raw) => {
    const declaration = readCaptureDeclaration(raw);
    return isPlacedCapture(declaration) ? declaration : null;
  });
}

/** Ίδια δήλωση; — για ισότητα δηλώσεων (αισιόδοξη ενημέρωση), όχι για απόδοση. */
export function sameCaptureSpot(a: CaptureDeclaration | null, b: CaptureDeclaration | null): boolean {
  if (a === null || b === null) return a === b;
  if (a.kind === 'none' || b.kind === 'none') return a.kind === b.kind;
  if (captureKindOf(a) !== captureKindOf(b)) return false;
  if (a.floorplanFileId !== b.floorplanFileId || a.x !== b.x || a.y !== b.y || a.headingRad !== b.headingRad) return false;
  if (!sameSourceFrame(a.frame, b.frame)) return false;
  if (a.kind === 'overhead' && b.kind === 'overhead') return a.extent === b.extent && a.aspect === b.aspect;
  return a.kind !== 'overhead' && b.kind !== 'overhead' && a.fovRad === b.fovRad;
}

/** Ίδιες δηλώσεις; — ίδιο σύνολο φωτογραφιών, ίδια δήλωση η καθεμιά (η σειρά αδιάφορη). */
export function sameDeclaredCaptureSpots(
  a: ReadonlyMap<string, CaptureDeclaration>,
  b: ReadonlyMap<string, CaptureDeclaration>,
): boolean {
  return sameDeclaredFileMap(a, b, sameCaptureSpot);
}

/** Μία δήλωση αλλαγμένη μέσα στον χάρτη — νέος χάρτης, ποτέ μετάλλαξη. `null` ⇒ η γραμμή **φεύγει**. */
export function withDeclaredCaptureSpot(
  declared: ReadonlyMap<string, CaptureDeclaration>,
  photoFileId: string,
  spot: CaptureDeclaration | null,
): ReadonlyMap<string, CaptureDeclaration> {
  return withDeclaredFileEntry(declared, photoFileId, spot);
}

/**
 * **Η δημόσια μορφή** — η κάτοψη από ταυτότητα αρχείου σε δείκτη. `null` όταν η κάτοψη **δεν
 * δημοσιεύτηκε** *(αποσύρθηκε ή απορρίφθηκε από το ράφι)*: ποτέ κρεμασμένος δείκτης.
 */
export function toListingCaptureSpot(
  spot: PhotoCaptureSpot | null,
  floorplanIndexOf: ReadonlyMap<string, number>,
): ListingCaptureSpot | null {
  if (spot === null) return null;
  const floorplanIndex = floorplanIndexOf.get(spot.floorplanFileId);
  if (floorplanIndex === undefined) return null;
  const { x, y, headingRad } = spot;
  if (spot.kind === 'overhead') return { kind: 'overhead', floorplanIndex, x, y, headingRad, extent: spot.extent, aspect: spot.aspect };
  return { floorplanIndex, x, y, headingRad, fovRad: spot.fovRad };
}

const listingGroundCaptureSpotSchema = z
  .object({ kind: z.literal('ground').optional(), floorplanIndex: z.number().int().min(0), x: unit, y: unit, headingRad: heading, fovRad: fov })
  .strict();
const listingCaptureSpotSchema = z.union([listingGroundCaptureSpotSchema, listingOverheadCaptureSpotSchema]);

/**
 * **Η μία ανάγνωση του δημόσιου σημείου** (πλευρά επισκέπτη) — ποτέ δεν πετά.
 *
 * 🔑 Ελέγχει **και** τον δείκτη: σημείο που δείχνει σε κάτοψη πέρα από το `floorplans.length` ⇒ `null`.
 * Ο γραφέας δεν το παράγει ποτέ, αλλά το δημόσιο έγγραφο διαβάζεται **ρηχά** (`public-listing-schema`),
 * άρα ο αναγνώστης δεν δανείζεται την εμπιστοσύνη του γραφέα.
 */
export function readListingCaptureSpot(value: unknown, floorplanCount: number): ListingCaptureSpot | null {
  const parsed = listingCaptureSpotSchema.safeParse(value);
  if (!parsed.success || parsed.data.floorplanIndex >= floorplanCount) return null;
  const data = parsed.data;
  const { floorplanIndex, x, y, headingRad } = data;
  if (data.kind === 'overhead') return { kind: 'overhead', floorplanIndex, x, y, headingRad, extent: data.extent, aspect: data.aspect };
  return { floorplanIndex, x, y, headingRad, fovRad: data.fovRad };
}

// ============================================================================
// 2. ΤΟ ΟΠΤΙΚΟ ΠΕΔΙΟ ΑΠΟ ΤΟ EXIF
// ============================================================================

/** `2·atan(διάσταση / 2f)` για εστιακή απόσταση **ισοδύναμη 35 mm**, σφηνωμένο στα όρια. */
function horizontalFovFromFocal35(focal35mm: number, frameMm = FILM_35MM_WIDTH_MM): number {
  const raw = 2 * Math.atan(frameMm / (2 * focal35mm));
  return Math.min(MAX_PHOTO_FOV_RAD, Math.max(MIN_PHOTO_FOV_RAD, raw));
}

/**
 * **Το οριζόντιο πεδίο της φωτογραφίας όπως την ΒΛΕΠΕΙ ο θεατής**, από το EXIF.
 *
 * - `focal35mm`: `FocalLengthIn35mmFormat` — ήδη κανονικοποιημένο ανά αισθητήρα, άρα **χωρίς**
 *   πίνακα συσκευών. Απόν/άκυρο ⇒ `null` («δεν ξέρουμε» — **όχι** προεπιλογή: η προεπιλογή είναι
 *   απόφαση του καλούντα).
 * - `portrait`: η φωτογραφία, **μετά** τον προσανατολισμό EXIF, είναι όρθια ⇒ η οριζόντια
 *   διάσταση είναι η **μικρή** πλευρά του κάδρου (24 mm). Χωρίς αυτή τη διάκριση ο κώνος μιας
 *   όρθιας φωτογραφίας θα ήταν ~1,5× πιο φαρδύς απ' ό,τι είδε ο φακός.
 */
export function horizontalFovFromExif(focal35mm: unknown, portrait: boolean): number | null {
  if (typeof focal35mm !== 'number' || !Number.isFinite(focal35mm) || focal35mm <= 0) return null;
  return horizontalFovFromFocal35(focal35mm, portrait ? FILM_35MM_HEIGHT_MM : FILM_35MM_WIDTH_MM);
}
