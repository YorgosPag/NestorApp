/**
 * @fileoverview **Η ΚΛΙΜΑΚΑ ΜΕΤΡΗΣΗΣ ΕΝΟΣ ΑΡΧΕΙΟΥ ΚΑΤΟΨΗΣ (PDF · εικόνα)** — σχήμα, ανάγνωση, μαθηματικά, επίλυση (ADR-340 §3.13 ·
 * ADR-897 §3.12).
 * @related lib/geometry/scale-calibration (τα «δύο σημεία + γνωστή απόσταση») · lib/listings/capture-spot-frame (το παράθυρο
 *   της πηγής) · server/files/file-measurement-scale.server (ο ΕΝΑΣ γραφέας)
 * @module lib/files/measurement-scale
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔑 Η ΚΛΙΜΑΚΑ ΖΕΙ ΣΤΟΝ ΧΩΡΟ ΤΗΣ ΠΗΓΗΣ, ΟΧΙ ΣΤΑ PIXEL ΜΙΑΣ ΑΠΟΔΟΣΗΣ (Bluebeam «Store Scale in Page»)
 * ────────────────────────────────────────────────────────────────────────────
 * Ο αριθμός που αποθηκεύεται είναι **μέτρα ανά ολόκληρο πλάτος της πηγής** (`metresPerSourceWidth`): της σελίδας 1 ενός
 * PDF, ή της αρχικής εικόνας. Είναι ανεξάρτητος από DPI, κόψιμο στο μελάνι και μέγεθος παραγώγου — ο θεατής του γραφείου
 * (pdf.js, ολόκληρη σελίδα) και ο επεξεργαστής θέσεων λήψης (PNG δημοσίευσης, κομμένο) ρωτούν τον ΙΔΙΟ αριθμό και βγάζουν
 * τα ΙΔΙΑ μέτρα. Οι αποδότες κρατούν την αναλογία, άρα η εικόνα έχει ομοιόμορφη κλίμακα και ένας αριθμός αρκεί.
 *
 * | χώρος | πηγή | ποιο κομμάτι δείχνει η εικόνα |
 * |---|---|---|
 * | `pdf-page` | σελίδα PDF (κλάσματα, y προς τα κάτω) | το `SourceFrame` του PNG — ή ολόκληρη η σελίδα στον θεατή |
 * | `image` | η αρχική εικόνα | πάντα ολόκληρη |
 *
 * 🧾 **Κρατάμε την ΑΠΟΔΕΙΞΗ, όχι μόνο τον αριθμό**: τα δύο σημεία (σε κλάσματα πηγής) και η πληκτρολογημένη τιμή, ή η
 *   τυποποιημένη κλίμακα, ή η ετικέτα που βρέθηκε μέσα στο PDF. Ο αριθμός ξαναϋπολογίζεται, η μέτρηση ξαναζωγραφίζεται.
 * ⚠️ **Καθαρό module** — κανένα React, καμία ανάγνωση βάσης. Τον ρωτούν οθόνη ΚΑΙ γραφέας, ώστε να μη διαφωνούν ποτέ.
 * ⚠️ DXF **δεν** βαθμονομείται εδώ: οι μονάδες του σχεδίου είναι ήδη μέτρα (`unitsPerMeterOfFrame`).
 */

import { z } from 'zod';

import {
  CALIBRATION_UNITS,
  CALIBRATION_UNIT_METRES,
  pixelDistance,
  pixelsPerMetre,
  type CalibrationUnit,
  type PixelPoint,
  type PixelSize,
} from '@/lib/geometry/scale-calibration';
import { pdfMeasureFactsOfPublishRaster, type PdfMeasureFacts } from '@/lib/files/pdf-page-measure-facts';
import { unitsPerMeterOfFrame, type SourceFrame } from '@/lib/listings/capture-spot-frame';
import type { CustodyKind } from '@/lib/workspace/custody-scope';

// ─── Λεξιλόγιο ───────────────────────────────────────────────────────────────

export const MEASUREMENT_SCALE_SPACES = ['pdf-page', 'image'] as const;
export type MeasurementScaleSpace = (typeof MEASUREMENT_SCALE_SPACES)[number];

/** Πώς προέκυψε η κλίμακα — φαίνεται στον άνθρωπο, ώστε να ξέρει πόσο να την εμπιστευτεί. */
export const MEASUREMENT_SCALE_METHODS = ['two-point', 'preset', 'pdf-embedded', 'migrated', 'inherited'] as const;
export type MeasurementScaleMethod = (typeof MEASUREMENT_SCALE_METHODS)[number];

/** Τι κάνει ο γραφέας — ένα ρήμα ανά πράξη (Google AIP-136: custom methods). */
export const MEASUREMENT_SCALE_OPS = ['set', 'confirm', 'clear'] as const;
export type MeasurementScaleOp = (typeof MEASUREMENT_SCALE_OPS)[number];

/** Η σελίδα που αποδίδουν θεατής και δημοσίευση σήμερα — το σχήμα είναι ήδη ανά σελίδα (Bluebeam). */
export const MEASUREMENT_SCALE_DEFAULT_PAGE = 1;

/** Τυπογραφικό σημείο PDF σε μέτρα (1 pt = 1/72 in). */
export const PDF_POINT_METRES = 0.0254 / 72;

/** Τυποποιημένες αρχιτεκτονικές κλίμακες (ISO 5455) — `1:N`. */
export const STANDARD_SCALE_RATIOS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000] as const;

/** Πάνω από τόση απόκλιση η μέτρηση ελέγχου **προειδοποιεί** (1 % ≈ 5 cm σε τοίχο 5 m). */
export const SCALE_CHECK_WARN_RATIO = 0.01;

/** Μέχρι τόση απόσταση από τυποποιημένη κλίμακα, η βαθμονόμηση **προτείνει** να κουμπώσει σε αυτή. */
export const STANDARD_RATIO_SNAP_TOLERANCE = 0.03;

// ─── Σχήμα ───────────────────────────────────────────────────────────────────

const unitFraction = z.number().finite().min(0).max(1);
const sourcePointSchema = z.object({ x: unitFraction, y: unitFraction }).strict();
const positive = z.number().finite().positive();

const twoPointSchema = z
  .object({ a: sourcePointSchema, b: sourcePointSchema, distance: positive, unit: z.enum(CALIBRATION_UNITS) })
  .strict();

const evidenceSchema = z.discriminatedUnion('kind', [
  twoPointSchema.extend({ kind: z.literal('two-point') }).strict(),
  z.object({ kind: z.literal('preset'), ratio: positive }).strict(),
  z.object({ kind: z.literal('pdf-embedded'), label: z.string().max(120) }).strict(),
  /**
   * ADR-340 §3.13 Β — η κλίμακα **ήρθε από το υπόβαθρο ορόφου** (η παλιά, δεύτερη αλήθεια `floorplan_backgrounds.scale`),
   * χωρίς σημεία που να την αποδεικνύουν. Κρατά ποιο υπόβαθρο και την αρχική τιμή, ώστε η μεταφορά να είναι ελέγξιμη.
   */
  z.object({ kind: z.literal('migrated'), backgroundId: z.string().min(1), unitsPerMeter: positive }).strict(),
]);

/** Ανισοτροπία σαρωτή (Bluebeam «Separate Y scale»): μέτρα/pixel Y ÷ μέτρα/pixel X. Λίγο τέντωμα, ποτέ άλλο σχέδιο. */
export const SCALE_Y_RATIO_BOUNDS = { min: 0.5, max: 2 } as const;

const checkSchema = twoPointSchema.extend({ deviation: z.number().finite() }).strict();

/** Ό,τι στέλνει ο πελάτης για μία σελίδα — χωρίς σφραγίδες: αυτές τις βάζει ΜΟΝΟ ο γραφέας. */
export const pageScaleInputSchema = z
  .object({
    space: z.enum(MEASUREMENT_SCALE_SPACES),
    metresPerSourceWidth: positive.max(1_000_000),
    /**
     * Πλάτος / ύψος της πηγής τη στιγμή της δήλωσης. Ο αναγνώστης το συγκρίνει με την πηγή που βλέπει: άλλη αναλογία ⇒
     * άλλο σχέδιο (νέα έκδοση, αντικατάσταση) ⇒ η κλίμακα **δεν** εφαρμόζεται σιωπηλά (`mismatch`).
     */
    sourceAspect: positive.max(1000),
    /** Απουσία = ομοιόμορφη κλίμακα (1). Τη χρησιμοποιεί η τοποθέτηση του υποβάθρου· η μέτρηση της συλλογής μετρά στον X. */
    yRatio: positive.min(SCALE_Y_RATIO_BOUNDS.min).max(SCALE_Y_RATIO_BOUNDS.max).optional(),
    evidence: evidenceSchema,
    check: checkSchema.optional(),
  })
  .strict();

export const pageScaleSchema = pageScaleInputSchema
  .extend({
    method: z.enum(MEASUREMENT_SCALE_METHODS),
    calibratedBy: z.string().min(1),
    calibratedAt: z.string().min(1),
    inheritedFromFileId: z.string().min(1).optional(),
    needsConfirmation: z.boolean().optional(),
  })
  .strict();

export const fileMeasurementScaleSchema = z
  .object({ revision: z.number().int().positive(), pages: z.record(z.string().regex(/^[1-9]\d*$/), pageScaleSchema) })
  .strict();

export type SourcePoint = z.infer<typeof sourcePointSchema>;
export type MeasurementScaleEvidence = z.infer<typeof evidenceSchema>;
export type MeasurementScaleCheck = z.infer<typeof checkSchema>;
export type PageScaleInput = z.infer<typeof pageScaleInputSchema>;
export type PageMeasurementScale = z.infer<typeof pageScaleSchema>;
export type FileMeasurementScale = z.infer<typeof fileMeasurementScaleSchema>;

/** **Η μία ανάγνωση** — ποτέ δεν πετά. Άκυρο ⇒ `null` («κανείς δεν τη δήλωσε»). */
export function readFileMeasurementScale(value: unknown): FileMeasurementScale | null {
  const parsed = fileMeasurementScaleSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export const pageKeyOf = (page: number): string => String(page);

export function pageScaleOf(scale: FileMeasurementScale | null, page = MEASUREMENT_SCALE_DEFAULT_PAGE): PageMeasurementScale | null {
  return scale?.pages[pageKeyOf(page)] ?? null;
}

/**
 * **Μια αποθηκευμένη σελίδα ως εντολή ξανά** — για την αναίρεση (ADR-929 §6.24), που επαναφέρει την κλίμακα που ίσχυε.
 * Οι σφραγίδες (`calibratedBy/At`, `method`) πέφτουν: τις ξαναβάζει ΜΟΝΟ ο γραφέας, ποτέ ο πελάτης. ⚠️ Δηλωμένο όριο: μια
 * κληρονομημένη σελίδα (`needsConfirmation`) επανέρχεται ως δηλωμένη — η εντολή `set` δεν μπορεί να πει «προς επιβεβαίωση».
 */
export function pageScaleInputOf(page: PageMeasurementScale): PageScaleInput {
  const { space, metresPerSourceWidth, sourceAspect, yRatio, evidence, check } = page;
  return {
    space, metresPerSourceWidth, sourceAspect, evidence,
    ...(yRatio === undefined ? {} : { yRatio }),
    ...(check === undefined ? {} : { check }),
  };
}

// ─── Η όψη: ποιο κομμάτι της πηγής δείχνει η εικόνα ───────────────────────────

/** Το ορθογώνιο της πηγής (σε κλάσματα) που καλύπτει **ολόκληρη** την εικόνα. */
export interface MeasurementView {
  readonly space: MeasurementScaleSpace;
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

/** Ο θεατής του γραφείου αποδίδει **ολόκληρη** τη σελίδα (pdf.js) — το παράθυρό του είναι ρητό, όχι υπονοούμενο. */
export const FULL_PDF_PAGE_FRAME: SourceFrame = { space: 'pdf-page', minX: 0, minY: 0, maxX: 1, maxY: 1 };

export type MeasurableKind = 'pdf' | 'image';

const RASTER_EXTENSIONS: ReadonlySet<string> = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'tif', 'tiff', 'avif', 'heic']);

/**
 * **Μετριέται με βαθμονόμηση αυτό το αρχείο;** — PDF ή εικόνα pixel. DXF/σκηνή ⇒ `null` (έχει ήδη μονάδες), SVG ⇒ `null`
 * (διανυσματικό χωρίς φυσικά pixel). Ίδια διάκριση με τον θεατή (`ext` πρώτα), με τον τύπο MIME ως δεύτερο τεκμήριο.
 */
export function measurableKindOf(file: { readonly ext?: string | null; readonly contentType?: string | null }): MeasurableKind | null {
  const ext = (file.ext ?? '').toLowerCase().replace(/^\./, '');
  const mime = (file.contentType ?? '').toLowerCase();
  if (ext === 'pdf' || mime === 'application/pdf') return 'pdf';
  if (ext === 'dxf' || ext === 'json' || ext === 'svg' || mime === 'image/svg+xml') return null;
  return RASTER_EXTENSIONS.has(ext) || mime.startsWith('image/') ? 'image' : null;
}

/**
 * **Ποιο αρχείο βαθμονομείται** — ό,τι χρειάζεται η οθόνη, χωρίς να ξέρει τον φιλοξενούμενο (επεξεργαστής θέσεων λήψης ·
 * θεατής γραφείου). Ζει εδώ, στο καθαρό module, ώστε τα αρχεία-τύπων των φιλοξενούμενων να μη σέρνουν οθόνη (CHECK 3.34).
 */
export interface MeasurementScaleSubject {
  readonly fileId: string;
  readonly custody: CustodyKind;
  readonly kind: MeasurableKind;
  /** Το `measurementScale` όπως ήρθε με το έγγραφο — αδιάβαστο ως να κριθεί. */
  readonly persisted: unknown;
  /**
   * 📐 Μέγεθος σελίδας + ενσωματωμένες κλίμακες **από το manifest** της εικόνας δημοσίευσης (ADR-922 §3.13, μέθοδος PDF ≥ 3)
   * — ήρθαν με το έγγραφο, χωρίς δεύτερη ανάλυση του PDF. `null` ⇒ η οθόνη ρωτά την εφεδρεία (GET). Πάντα `null` για εικόνα.
   */
  readonly pageFacts: PdfMeasureFacts | null;
}

/** Το θέμα ενός αρχείου — `null` όταν δεν βαθμονομείται (DXF · SVG · άγνωστος τύπος). */
export function measurementScaleSubjectOf(
  file: {
    readonly id: string;
    readonly ext?: string | null;
    readonly contentType?: string | null;
    readonly measurementScale?: unknown;
    readonly publishRaster?: unknown;
  },
  custody: CustodyKind,
): MeasurementScaleSubject | null {
  const kind = measurableKindOf(file);
  if (kind === null) return null;
  const pageFacts = kind === 'pdf' ? pdfMeasureFactsOfPublishRaster(file.publishRaster) : null;
  return { fileId: file.id, custody, kind, persisted: file.measurementScale, pageFacts };
}

/** Ο χώρος στον οποίο **πρέπει** να δηλωθεί η κλίμακα ενός τέτοιου αρχείου — ο γραφέας απορρίπτει οτιδήποτε άλλο. */
export const scaleSpaceOfKind = (kind: MeasurableKind): MeasurementScaleSpace => (kind === 'pdf' ? 'pdf-page' : 'image');

/**
 * **Η όψη μιας εικόνας** — `null` όταν δεν ξέρουμε ποιο κομμάτι της πηγής δείχνει (PNG χωρίς καταγεγραμμένο παράθυρο):
 * τότε δεν βαθμονομούμε και δεν μετράμε σε μέτρα, γιατί κάθε αριθμός θα ήταν μαντεψιά.
 */
export function measurementViewOf(kind: MeasurableKind, frame: SourceFrame | null): MeasurementView | null {
  if (kind === 'image') return frame === null ? { space: 'image', minX: 0, minY: 0, maxX: 1, maxY: 1 } : null;
  if (frame === null || frame.space !== 'pdf-page') return null;
  return { space: 'pdf-page', minX: frame.minX, minY: frame.minY, maxX: frame.maxX, maxY: frame.maxY };
}

const spanX = (view: MeasurementView): number => view.maxX - view.minX;
const spanY = (view: MeasurementView): number => view.maxY - view.minY;

/** Πλάτος / ύψος της **πηγής**, όπως φαίνεται από μια εικόνα που καλύπτει την όψη (ομοιόμορφη κλίμακα). */
export function sourceAspectOf(image: PixelSize, view: MeasurementView): number | null {
  if (!(image.width > 0) || !(image.height > 0) || !(spanX(view) > 0) || !(spanY(view) > 0)) return null;
  return image.width / spanX(view) / (image.height / spanY(view));
}

/** Ανοχή αναλογίας: το στρογγύλεμα του αποδότη σε ακέραια pixel, ποτέ «άλλο σχέδιο» (0,5 %). */
export const SOURCE_ASPECT_TOLERANCE = 0.005;

export function sameSourceAspect(declared: number, current: number | null): boolean {
  return current !== null && Math.abs(current / declared - 1) <= SOURCE_ASPECT_TOLERANCE;
}

/** Pixel της εικόνας → κλάσματα της πηγής. */
export function imagePixelToSource(point: PixelPoint, image: PixelSize, view: MeasurementView): SourcePoint {
  return { x: view.minX + (point.x / image.width) * spanX(view), y: view.minY + (point.y / image.height) * spanY(view) };
}

/** Κλάσματα της πηγής → pixel της εικόνας (για να ξαναζωγραφιστεί η απόδειξη). */
export function sourceToImagePixel(point: SourcePoint, image: PixelSize, view: MeasurementView): PixelPoint {
  return { x: ((point.x - view.minX) / spanX(view)) * image.width, y: ((point.y - view.minY) / spanY(view)) * image.height };
}

// ─── Τα μαθηματικά ────────────────────────────────────────────────────────────

/** **Pixel εικόνας ανά μέτρο** για αυτή την όψη — `null` όταν η κλίμακα δηλώθηκε σε άλλο χώρο. */
export function unitsPerMeterOfPageScale(
  page: Pick<PageMeasurementScale, 'space' | 'metresPerSourceWidth'>,
  view: MeasurementView,
  imageWidthPx: number,
): number | null {
  if (page.space !== view.space || !(imageWidthPx > 0) || !(spanX(view) > 0)) return null;
  return imageWidthPx / (spanX(view) * page.metresPerSourceWidth);
}

/** Pixel ανά μέτρο **αυτής** της εικόνας ⇒ μέτρα ανά ολόκληρο πλάτος της πηγής (ο αριθμός που αποθηκεύεται). */
export function metresPerSourceWidthOf(unitsPerMeter: number, view: MeasurementView, imageWidthPx: number): number | null {
  if (!(unitsPerMeter > 0) || !(imageWidthPx > 0) || !(spanX(view) > 0)) return null;
  return imageWidthPx / (spanX(view) * unitsPerMeter);
}

/** Δύο σημεία της εικόνας + γνωστή απόσταση ⇒ μέτρα ανά πλάτος πηγής, ή `null` όταν η μέτρηση δεν στέκει. */
export function metresPerSourceWidthFromTwoPoints(
  a: PixelPoint,
  b: PixelPoint,
  distance: number,
  unit: CalibrationUnit,
  image: PixelSize,
  view: MeasurementView,
): number | null {
  const ppm = pixelsPerMetre(a, b, distance, unit);
  return ppm === null ? null : metresPerSourceWidthOf(ppm, view, image.width);
}

/**
 * **Δύο σημεία της εικόνας + γνωστή απόσταση ⇒ η δήλωση της σελίδας** (με την απόδειξη σε κλάσματα πηγής) — η ΜΙΑ
 * σύνθεση για όποιον μετρά πάνω σε εικόνα (διάλογος βαθμονόμησης · εργαλείο της συλλογής). `null` όταν δεν στέκει.
 */
export function twoPointPageScaleInput(
  a: PixelPoint,
  b: PixelPoint,
  known: { readonly distance: number; readonly unit: CalibrationUnit },
  image: PixelSize,
  view: MeasurementView,
): PageScaleInput | null {
  const metresPerSourceWidth = metresPerSourceWidthFromTwoPoints(a, b, known.distance, known.unit, image, view);
  const sourceAspect = sourceAspectOf(image, view);
  if (metresPerSourceWidth === null || sourceAspect === null) return null;
  const evidence = { kind: 'two-point' as const, a: imagePixelToSource(a, image, view), b: imagePixelToSource(b, image, view), ...known };
  return { space: view.space, metresPerSourceWidth, sourceAspect, evidence };
}

/** Τυποποιημένη κλίμακα `1:N` σε σελίδα γνωστού πλάτους (pt) ⇒ μέτρα ανά πλάτος σελίδας. */
export function metresPerSourceWidthOfRatio(ratio: number, pageWidthPt: number): number | null {
  return ratio > 0 && pageWidthPt > 0 ? pageWidthPt * PDF_POINT_METRES * ratio : null;
}

/** Το αντίστροφο: ποιο `N` του `1:N` αντιστοιχεί — για να δει ο άνθρωπος «≈ 1:98». */
export function ratioOfMetresPerSourceWidth(metresPerSourceWidth: number, pageWidthPt: number): number | null {
  return metresPerSourceWidth > 0 && pageWidthPt > 0 ? metresPerSourceWidth / (pageWidthPt * PDF_POINT_METRES) : null;
}

/**
 * Η πλησιέστερη **τυποποιημένη** κλίμακα, αν απέχει λιγότερο από την ανοχή — αλλιώς `null`. Δύο κλικ με το χέρι δίνουν
 * «1:98,7»· το σχέδιο είναι σχεδόν σίγουρα 1:100, και το κούμπωμα σβήνει το σφάλμα του κλικ (πέρα από το Bluebeam).
 */
export function nearestStandardRatio(ratio: number, tolerance = STANDARD_RATIO_SNAP_TOLERANCE): number | null {
  if (!(ratio > 0)) return null;
  let best: number | null = null;
  for (const standard of STANDARD_SCALE_RATIOS) {
    const off = Math.abs(ratio / standard - 1);
    if (off <= tolerance && (best === null || off < Math.abs(ratio / best - 1))) best = standard;
  }
  return best;
}

/**
 * **Η μέτρηση ελέγχου**: πόσο απέχει η δεύτερη γνωστή απόσταση από ό,τι λέει η κλίμακα (`+0.02` = 2 % μεγαλύτερη).
 * `null` όταν τα σημεία συμπίπτουν. Πιάνει σχέδιο που τυπώθηκε «προσαρμογή στη σελίδα» — το κλασικό σφάλμα PDF.
 */
export function scaleCheckDeviation(
  unitsPerMeter: number,
  a: PixelPoint,
  b: PixelPoint,
  distance: number,
  unit: CalibrationUnit,
): number | null {
  const expected = distance * CALIBRATION_UNIT_METRES[unit];
  const pixels = pixelDistance(a, b);
  if (!(unitsPerMeter > 0) || !(expected > 0) || pixels <= 0) return null;
  return pixels / unitsPerMeter / expected - 1;
}

// ─── Η επίλυση: ΕΝΑΣ αναγνώστης για επεξεργαστή και θεατή ──────────────────────

/**
 * Από πού ήρθε η κλίμακα που ισχύει — η οθόνη το λέει ρητά (ποτέ ψεύτικα μέτρα):
 * - `drawing` — DXF: οι μονάδες του σχεδίου.
 * - `calibrated` — δηλώθηκε σε αυτό το αρχείο.
 * - `inherited` — ήρθε από την προηγούμενη έκδοση και **περιμένει επιβεβαίωση**.
 * - `legacy` — η βαθμονόμηση του υποβάθρου ορόφου (ADR-340 Phase 9), για το ίδιο το αρχείο του υποβάθρου.
 * - `mismatch` — υπάρχει δήλωση, αλλά για πηγή **άλλης αναλογίας**: δεν εφαρμόζεται, ο άνθρωπος ξαναβαθμονομεί.
 * - `none` — άγνωστη: η μέτρηση είναι σε pixel.
 */
export type MeasurementScaleStatus = 'drawing' | 'calibrated' | 'inherited' | 'legacy' | 'mismatch' | 'none';

export interface ResolvedMeasurementScale {
  readonly unitsPerMeter: number | null;
  readonly status: MeasurementScaleStatus;
  readonly page: PageMeasurementScale | null;
}

export interface MeasurementScaleQuery {
  readonly frame: SourceFrame | null;
  /** `null` για DXF ή για τύπο που δεν μετριέται. */
  readonly view: MeasurementView | null;
  /** Οι φυσικές διαστάσεις της εικόνας που μετριέται — `null` ως να φορτωθεί. */
  readonly image: PixelSize | null;
  readonly fileScale: FileMeasurementScale | null;
  readonly page?: number;
  /** Η κλίμακα του υποβάθρου ορόφου — **μόνο** όταν το αρχείο ΕΙΝΑΙ το υπόβαθρο. */
  readonly legacyUnitsPerMeter?: number | null;
}

const NONE: ResolvedMeasurementScale = { unitsPerMeter: null, status: 'none', page: null };

function fromFileScale(page: PageMeasurementScale, view: MeasurementView, image: PixelSize): ResolvedMeasurementScale {
  if (!sameSourceAspect(page.sourceAspect, sourceAspectOf(image, view))) return { unitsPerMeter: null, status: 'mismatch', page };
  const unitsPerMeter = unitsPerMeterOfPageScale(page, view, image.width);
  if (unitsPerMeter === null) return { unitsPerMeter: null, status: 'mismatch', page };
  return { unitsPerMeter, status: page.needsConfirmation === true ? 'inherited' : 'calibrated', page };
}

/**
 * **Η ΜΙΑ απάντηση «σε τι μονάδες μετράω εδώ;»** — τη ρωτούν ο επεξεργαστής θέσεων λήψης ΚΑΙ ο θεατής του γραφείου.
 * Σειρά: σχέδιο (DXF) → δήλωση του αρχείου → υπόβαθρο ορόφου (κληρονομιά) → pixel.
 */
export function resolveMeasurementScale(query: MeasurementScaleQuery): ResolvedMeasurementScale {
  const { frame, view, image } = query;
  if (image === null || !(image.width > 0) || !(image.height > 0)) return NONE;
  const fromDrawing = unitsPerMeterOfFrame(frame, image.width);
  if (fromDrawing !== null) return { unitsPerMeter: fromDrawing, status: 'drawing', page: null };
  const page = pageScaleOf(query.fileScale, query.page);
  if (page !== null && view !== null && page.space === view.space) return fromFileScale(page, view, image);
  const legacy = query.legacyUnitsPerMeter ?? null;
  return legacy !== null && legacy > 0 ? { unitsPerMeter: legacy, status: 'legacy', page: null } : NONE;
}

// ─── Οι εντολές του γραφέα — αμιγής μείωση, ώστε το route να μην αποφασίζει τίποτα ──────────────────

const pageNumber = z.number().int().min(1).max(10_000);
const expectedRevision = z.number().int().min(0);

export const measurementScaleCommandSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('set'), page: pageNumber, expectedRevision, scale: pageScaleInputSchema }).strict(),
  z.object({ op: z.literal('confirm'), page: pageNumber, expectedRevision }).strict(),
  z.object({ op: z.literal('clear'), page: pageNumber, expectedRevision }).strict(),
]);
export type MeasurementScaleCommand = z.infer<typeof measurementScaleCommandSchema>;

export interface MeasurementScaleStamp {
  readonly by: string;
  /** ISO-8601 — η ώρα του γραφέα, ποτέ του πελάτη. */
  readonly at: string;
}

export type MeasurementScaleReduction =
  | { readonly outcome: 'next'; readonly next: FileMeasurementScale | null }
  | { readonly outcome: 'conflict'; readonly current: FileMeasurementScale | null }
  | { readonly outcome: 'rejected'; readonly reason: 'space-mismatch' | 'nothing-to-confirm' };

const revisionOf = (scale: FileMeasurementScale | null): number => scale?.revision ?? 0;

function withPage(current: FileMeasurementScale | null, key: string, page: PageMeasurementScale | null): FileMeasurementScale | null {
  const pages = { ...(current?.pages ?? {}) };
  if (page === null) delete pages[key];
  else pages[key] = page;
  return Object.keys(pages).length === 0 ? null : { revision: revisionOf(current) + 1, pages };
}

/**
 * **Τι γίνεται με την εντολή** — CAS στο `revision` (δύο καρτέλες δεν σβήνουν η μία την άλλη), έλεγχος χώρου, σφραγίδα.
 * `clear` της τελευταίας σελίδας ⇒ `null` (το πεδίο αφαιρείται, όχι κενό αντικείμενο).
 */
export function reduceMeasurementScale(
  current: FileMeasurementScale | null,
  command: MeasurementScaleCommand,
  kind: MeasurableKind,
  stamp: MeasurementScaleStamp,
): MeasurementScaleReduction {
  if (command.expectedRevision !== revisionOf(current)) return { outcome: 'conflict', current };
  const key = pageKeyOf(command.page);
  if (command.op === 'clear') return { outcome: 'next', next: withPage(current, key, null) };
  if (command.op === 'confirm') {
    const page = current?.pages[key];
    if (page?.needsConfirmation !== true) return { outcome: 'rejected', reason: 'nothing-to-confirm' };
    const { needsConfirmation: _pending, ...confirmed } = page;
    return { outcome: 'next', next: withPage(current, key, { ...confirmed, calibratedBy: stamp.by, calibratedAt: stamp.at }) };
  }
  if (command.scale.space !== scaleSpaceOfKind(kind)) return { outcome: 'rejected', reason: 'space-mismatch' };
  const method: MeasurementScaleMethod = command.scale.evidence.kind;
  return { outcome: 'next', next: withPage(current, key, { ...command.scale, method, calibratedBy: stamp.by, calibratedAt: stamp.at }) };
}

/**
 * **Η κλίμακα της νέας έκδοσης** (Bluebeam Slip Sheet): περνά **κληρονομημένη, προς επιβεβαίωση**, ποτέ σιωπηλά ως
 * δική της. Αν το νέο σχέδιο έχει άλλη αναλογία, ο αναγνώστης θα το πει `mismatch` — η μεταφορά δεν κρίνει γεωμετρία
 * που δεν έχει ακόμη στο χέρι.
 */
/**
 * **Τι παίρνει ο διάδοχος** — `null` όταν ο διάδοχος δηλώνει **ήδη** δική του κλίμακα (η δήλωσή του νικά) ή όταν δεν
 * είναι το ίδιο είδος πηγής (PDF → εικόνα: άλλος χώρος, καμία μεταφορά).
 */
export function successorMeasurementScale(
  predecessor: Readonly<Record<string, unknown>>,
  successor: Readonly<Record<string, unknown>> | null,
  predecessorFileId: string,
): FileMeasurementScale | null {
  if (successor === null || readFileMeasurementScale(successor.measurementScale) !== null) return null;
  const kindOf = (record: Readonly<Record<string, unknown>>) =>
    measurableKindOf({ ext: typeof record.ext === 'string' ? record.ext : null,
      contentType: typeof record.contentType === 'string' ? record.contentType : null });
  const kind = kindOf(predecessor);
  if (kind === null || kind !== kindOf(successor)) return null;
  return inheritMeasurementScale(predecessor.measurementScale, predecessorFileId);
}

export function inheritMeasurementScale(predecessor: unknown, predecessorFileId: string): FileMeasurementScale | null {
  const scale = readFileMeasurementScale(predecessor);
  if (scale === null) return null;
  const pages: Record<string, PageMeasurementScale> = {};
  for (const [key, page] of Object.entries(scale.pages)) {
    pages[key] = { ...page, method: 'inherited', needsConfirmation: true, inheritedFromFileId: predecessorFileId };
  }
  return { revision: 1, pages };
}
