/**
 * @fileoverview **ΤΟ ΠΑΡΑΘΥΡΟ ΤΗΣ ΠΗΓΗΣ — και πώς ένα σημείο λήψης επιβιώνει μια νέα απόδοση της κάτοψης** (ADR-897 §3.7).
 * @related services/floorplans/publish-raster (το manifest που το καταγράφει) · lib/listings/photo-capture-spot (η δήλωση)
 * @module lib/listings/capture-spot-frame
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔑 Η ΑΛΗΘΕΙΑ ΖΕΙ ΣΤΟΝ ΧΩΡΟ ΤΟΥ ΕΓΓΡΑΦΟΥ, ΟΧΙ ΣΤΑ PIXELS (Figma · Revit)
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Το σημείο δηλώνεται σε κλάσματα **της εικόνας** (`x, y ∈ [0,1]`), γιατί αυτό βλέπουν άνθρωπος και κοινό. Η εικόνα
 * μιας κάτοψης DXF/PDF όμως είναι **παράγωγο** (ADR-922): ξαναβγαίνει με νέα μέθοδο, νέο μελάνι ή νέο σχέδιο, και
 * το κόψιμο στο μελάνι αλλάζει. Χωρίς άλλη πληροφορία, το «σαλόνι» θα μετατοπιζόταν **σιωπηλά** στη δημόσια σελίδα.
 *
 * Κάθε PNG καταγράφει λοιπόν **ποιο ορθογώνιο της πηγής δείχνει ολόκληρο** (`SourceFrame`), και κάθε σημείο θυμάται
 * **σε ποιο** δηλώθηκε. Η αλλαγή ανάμεσα σε δύο αποδόσεις είναι **μετατόπιση + ομοιόμορφη κλίμακα** (οι αποδότες
 * κρατούν την αναλογία), άρα η επαναπροβολή είναι **ακριβής**, και η κατεύθυνση, το πεδίο και ο βορράς **δεν αλλάζουν**.
 * Οι Zillow/Matterport ζητούν ξανατοποθέτηση· εδώ ο άνθρωπος ρωτιέται **μόνο** όταν το σημείο βγήκε έξω από τη νέα εικόνα.
 *
 * | χώρος | μονάδες | φορά y |
 * |---|---|---|
 * | `dxf-world` | μονάδες σχεδίου | **πάνω** (CAD) |
 * | `pdf-page` | κλάσματα της σελίδας 1 (ανεξάρτητα από DPI) | **κάτω** (σελίδα) |
 *
 * ⚠️ **Καθαρό module** — κανένα React, καμία ανάγνωση. Τον ρωτούν **και** ο επεξεργαστής **και** ο παραγωγός του ραφιού,
 * ώστε να μη διαφωνούν ποτέ για το πού είναι ένα σημείο.
 */

import { z } from 'zod';

import { DXF_SCENE_UNITS_PER_METER } from '@/lib/dxf-scene/scene-scale';

import { MAX_FOOTPRINT_EXTENT, MIN_FOOTPRINT_EXTENT } from './photo-capture-footprint';

export const SOURCE_FRAME_SPACES = ['dxf-world', 'pdf-page'] as const;
export type SourceFrameSpace = (typeof SOURCE_FRAME_SPACES)[number];

/** Το ορθογώνιο της πηγής που καλύπτει **ολόκληρη** την εικόνα — μαζί με τα περιθώρια. */
export interface SourceFrame {
  readonly space: SourceFrameSpace;
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

/** Το σχήμα — αυστηρό, με θετικό εμβαδόν (μηδενικό πλάτος θα έδινε διαίρεση με το μηδέν στην επαναπροβολή). */
export const sourceFrameSchema = z
  .object({
    space: z.enum(SOURCE_FRAME_SPACES),
    minX: z.number().finite(),
    minY: z.number().finite(),
    maxX: z.number().finite(),
    maxY: z.number().finite(),
  })
  .strict()
  .refine((frame) => frame.maxX > frame.minX && frame.maxY > frame.minY, { message: 'empty source frame' });

/** **Η μία ανάγνωση** — ποτέ δεν πετά. Άκυρο ⇒ `null` («κανείς δεν το κατέγραψε»). */
export function readSourceFrame(value: unknown): SourceFrame | null {
  const parsed = sourceFrameSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Ίδιο παράθυρο; — ακριβής ισότητα: τα παράθυρα γράφονται από τον ίδιο αποδότη, ποτέ από ανθρώπινο χέρι. */
export function sameSourceFrame(a: SourceFrame | null | undefined, b: SourceFrame | null | undefined): boolean {
  if (a == null || b == null) return a == null && b == null;
  return a.space === b.space && a.minX === b.minX && a.minY === b.minY && a.maxX === b.maxX && a.maxY === b.maxY;
}

/** Σημείο της πηγής ⇄ κλάσματα της εικόνας (`v` πάντα προς τα κάτω, όπως στην οθόνη). */
interface ImagePoint {
  readonly x: number;
  readonly y: number;
}

const yUp = (frame: SourceFrame): boolean => frame.space === 'dxf-world';

function toSource(frame: SourceFrame, at: ImagePoint): ImagePoint {
  const width = frame.maxX - frame.minX;
  const height = frame.maxY - frame.minY;
  return {
    x: frame.minX + at.x * width,
    y: yUp(frame) ? frame.maxY - at.y * height : frame.minY + at.y * height,
  };
}

function toImage(frame: SourceFrame, source: ImagePoint): ImagePoint {
  const width = frame.maxX - frame.minX;
  const height = frame.maxY - frame.minY;
  return {
    x: (source.x - frame.minX) / width,
    y: yUp(frame) ? (frame.maxY - source.y) / height : (source.y - frame.minY) / height,
  };
}

/** Ό,τι χρειάζεται ο κριτής από ένα σημείο — δομικό, ώστε να το ικανοποιεί το `PhotoCaptureSpot`. */
export interface FramedPoint extends ImagePoint {
  readonly frame?: SourceFrame;
  /**
   * 🛰️ ADR-897 §3.14 — το πλάτος αποτυπώματος (κλάσμα του **πλάτους** της εικόνας). Ένα νέο κόψιμο αλλάζει το πλάτος του
   * παραθύρου ⇒ το ίδιο φυσικό πλάτος είναι **άλλο** κλάσμα. Χωρίς αυτό, ένα αποτύπωμα θα «φούσκωνε» ή θα «μίκραινε».
   */
  readonly extent?: number;
}

/**
 * Η απάντηση της επαναπροβολής.
 * - `same` — ίδιο παράθυρο, ή κάποιο λείπει (εικόνα, παλιό σημείο): το σημείο μένει **ακριβώς** όπως είναι.
 * - `moved` — νέες συντεταγμένες στο τρέχον παράθυρο, και `frame = current` (η δήλωση ξανασφραγίζεται).
 * - `displaced` — το σημείο **δεν** υπάρχει στη νέα εικόνα (έξω από τα όρια, ή άλλος χώρος): ρωτάμε τον άνθρωπο.
 */
export type Reprojection<T extends FramedPoint> =
  | { readonly kind: 'same'; readonly spot: T }
  | { readonly kind: 'moved'; readonly spot: T }
  | { readonly kind: 'displaced' };

const insideUnit = (value: number): boolean => Number.isFinite(value) && value >= 0 && value <= 1;

/** **Το σημείο στην τρέχουσα εικόνα** — ο ΕΝΑΣ κριτής για επεξεργαστή και ράφι. */
export function reprojectCaptureSpot<T extends FramedPoint>(spot: T, current: SourceFrame | null): Reprojection<T> {
  const declared = spot.frame;
  if (declared === undefined || current === null || sameSourceFrame(declared, current)) return { kind: 'same', spot };
  if (declared.space !== current.space) return { kind: 'displaced' };
  const next = toImage(current, toSource(declared, spot));
  if (!insideUnit(next.x) || !insideUnit(next.y)) return { kind: 'displaced' };
  if (spot.extent === undefined) return { kind: 'moved', spot: { ...spot, x: next.x, y: next.y, frame: current } };
  const extent = spot.extent * ((declared.maxX - declared.minX) / (current.maxX - current.minX));
  // Αποτύπωμα που στη νέα εικόνα πέφτει έξω από τα όρια της πόρτας δεν θα γινόταν δεκτό ⇒ ρωτάμε τον άνθρωπο.
  if (!(extent >= MIN_FOOTPRINT_EXTENT && extent <= MAX_FOOTPRINT_EXTENT)) return { kind: 'displaced' };
  return { kind: 'moved', spot: { ...spot, x: next.x, y: next.y, extent, frame: current } };
}

/** Ό,τι χρειάζεται η επαναπροβολή ενός **χάρτη** δηλώσεων — η κάτοψη του κάθε σημείου. */
export interface FramedFloorplanPoint extends FramedPoint {
  readonly floorplanFileId: string;
}

/** Το **τρέχον** παράθυρο μιας κάτοψης — `null` για εικόνα ή για PNG που δεν το κατέγραψε. */
export type FloorplanFrameOf = (floorplanFileId: string) => SourceFrame | null;

/**
 * 🚫 ADR-897 §3.14 — η δήλωση «δεν έχει θέση» ζει στον ΙΔΙΟ χάρτη. Δομικό σχήμα (όχι εισαγωγή του `CaptureExemption`):
 * το `photo-capture-spot` εισάγει αυτό το module, άρα το αντίστροφο θα ήταν κύκλος (CHECK 3.80).
 */
export interface UnplacedEntry {
  readonly kind: 'none';
}

type DeclaredEntry = FramedFloorplanPoint | UnplacedEntry;

const isPlacedEntry = <V extends DeclaredEntry>(entry: V): entry is Extract<V, FramedFloorplanPoint> =>
  !('kind' in entry && entry.kind === 'none');

/** Ο χάρτης `photoFileId → σημείο` στις τρέχουσες εικόνες. Τα `displaced` **μένουν** ως έχουν: κανένα δεδομένο δεν χάνεται. */
export function reprojectDeclaredCaptureSpots<V extends DeclaredEntry>(
  spots: ReadonlyMap<string, V>,
  frameOf: FloorplanFrameOf,
): ReadonlyMap<string, V> {
  let changed = false;
  const next = new Map<string, V>();
  for (const [photoId, spot] of spots) {
    if (!isPlacedEntry(spot)) {
      next.set(photoId, spot);
      continue;
    }
    const outcome = reprojectCaptureSpot(spot, frameOf(spot.floorplanFileId));
    changed ||= outcome.kind === 'moved';
    next.set(photoId, outcome.kind === 'moved' ? outcome.spot : spot);
  }
  return changed ? next : spots;
}

/** Ποιες φωτογραφίες έχουν θέση που **δεν** υπάρχει στην τρέχουσα εικόνα της κάτοψής τους — ο άνθρωπος πρέπει να το μάθει. */
export function displacedCaptureSpotIds<V extends DeclaredEntry>(
  spots: ReadonlyMap<string, V>,
  frameOf: FloorplanFrameOf,
): ReadonlySet<string> {
  const displaced = new Set<string>();
  for (const [photoId, spot] of spots) {
    if (isPlacedEntry(spot) && reprojectCaptureSpot(spot, frameOf(spot.floorplanFileId)).kind === 'displaced') displaced.add(photoId);
  }
  return displaced;
}

/**
 * **Pixel εικόνας ανά πραγματικό μέτρο** — η κλίμακα της μέτρησης στον επεξεργαστή (ADR-897 §3.11).
 *
 * - `dxf-world`: το παράθυρο είναι σε μονάδες σκηνής = canonical mm (ADR-462), και το PNG το καλύπτει **ολόκληρο** με
 *   ομοιόμορφη κλίμακα ⇒ `px/m = πλάτος_px · 1000 / (maxX − minX)`. Ακριβές, **χωρίς** βαθμονόμηση.
 * - `pdf-page` (κλάσματα σελίδας) ή καθόλου παράθυρο (φωτογραφία/εικόνα): **άγνωστη** κλίμακα ⇒ `null`. Ποτέ επινοημένα
 *   μέτρα — η μέτρηση δείχνει τότε pixel, όπως ο θεατής του γραφείου.
 */
export function unitsPerMeterOfFrame(frame: SourceFrame | null, imageWidthPx: number): number | null {
  if (frame === null || frame.space !== 'dxf-world' || !(imageWidthPx > 0)) return null;
  const span = frame.maxX - frame.minX;
  return span > 0 ? (imageWidthPx * DXF_SCENE_UNITS_PER_METER) / span : null;
}
