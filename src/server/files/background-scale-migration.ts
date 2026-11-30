/**
 * =============================================================================
 * ΜΕΤΑΒΑΣΗ — η κλίμακα του υποβάθρου ορόφου γίνεται κλίμακα του ΑΡΧΕΙΟΥ (ADR-340 §3.13 Β, Φάση 4) — καθαρή απόφαση
 * =============================================================================
 *
 * Ως τη Φάση 3 η κλίμακα ενός σχεδίου είχε **δύο** αλήθειες στο υπόβαθρο: τη βαθμονόμηση του viewer (`calibration` +
 * `transform`) και τον αριθμό της συλλογής (`scale.unitsPerMeter`, pixel ανά μέτρο). Πλέον ζει **μόνο** στο
 * `FileRecord.measurementScale`. Εδώ αποφασίζεται, ανά αρχείο, τι μεταφέρεται — χωρίς βάση, ώστε να ελέγχεται σε jest·
 * τη γραφή την κάνει ο ΕΝΑΣ γραφέας (`applyDrawingScale`), ποτέ δεύτερος.
 *
 * | πηγή (με αυτή τη σειρά) | απόδειξη | γιατί |
 * |---|---|---|
 * | βαθμονόμηση viewer | `two-point` σε κλάσματα πηγής | αυτή **τοποθετεί** την εικόνα — ό,τι δείχνει η οθόνη |
 * | `scale` συλλογής (`pixel`) | `migrated` (υπόβαθρο + αρχική τιμή) | καμία σημειακή απόδειξη, μόνο ο αριθμός |
 *
 * 🔑 Μετατροπή: `metresPerSourceWidth = naturalBounds.width ÷ unitsPerMeter`. Η συλλογή μετρούσε στο ίδιο πλέγμα με το
 *    υπόβαθρο: εικόνα = φυσικό μέγεθος, PDF = σελίδα 1 × 2 (`floorplan-pdf-renderer` · `PdfPageProvider`).
 * 🔑 **Όριο [Α]**: για PDF, η αναλογία του `naturalBounds` ελέγχεται απέναντι στο μέγεθος σελίδας του manifest
 *    (`pageSizePt`). Χωρίς manifest ή με άλλη αναλογία ⇒ **δεν** μεταφέρεται, αναφέρεται.
 * ⛔ **Καμία μαντεψιά**: υπόβαθρα του ίδιου αρχείου που διαφωνούν ⇒ τίποτα. Αρχείο που έχει ήδη άλλη κλίμακα ⇒ νικά το
 *    αρχείο, η τιμή του υποβάθρου αναφέρεται.
 * 🔒 **Κανένα `transform` δεν αλλάζει**: η κλίμακα που θα γραφτεί περνά από τον ΙΔΙΟ σχεδιαστή ακολουθίας με τον γραφέα
 *    (`planBackgroundFollow`)· αν θα μετακινούσε έστω ένα υπόβαθρο ⇒ δεν γράφεται.
 *
 * @module server/files/background-scale-migration
 * @see scripts/migrations/migrate-background-scale-to-file.ts — ο εκτελεστής
 */

import {
  measurableKindOf,
  pageScaleOf,
  readFileMeasurementScale,
  sameSourceAspect,
  scaleSpaceOfKind,
  SCALE_CHECK_WARN_RATIO,
  type MeasurementScaleCommand,
  type PageMeasurementScale,
  type PageScaleInput,
} from '@/lib/files/measurement-scale';
import { isPayloadOwnedByCompany } from '@/lib/auth/tenant-ownership';
import { pdfMeasureFactsOfPublishRaster, type PdfMeasureFacts } from '@/lib/files/pdf-page-measure-facts';
import {
  BACKGROUND_SCALE_PAGE,
  pageScaleInputOfViewerCalibration,
} from '@/subapps/dxf-viewer/floorplan-background/geometry/background-file-scale';
import { followingBackgroundRowOf, planBackgroundFollow, type FollowingBackgroundRow } from './drawing-scale-follow';

type Data = Readonly<Record<string, unknown>>;

/** Ο δράστης της μετάβασης στο ιστορικό του αρχείου (σύμβαση `system:<εργασία>`). */
export const BACKGROUND_SCALE_MIGRATION_ACTOR = 'system:migrate-background-scale';

export interface BackgroundDoc {
  readonly id: string;
  readonly data: Data;
}

export type BackgroundScaleSourceKind = 'viewer-calibration' | 'legacy-scale';

export interface ScaleCandidate {
  readonly backgroundId: string;
  readonly source: BackgroundScaleSourceKind;
  readonly scale: PageScaleInput;
}

export type BackgroundIssueReason =
  | 'unreadable'
  | 'foreign-tenant'
  | 'invalid-calibration'
  | 'legacy-not-pixel'
  | 'legacy-disagrees-with-calibration'
  | 'pdf-unverified'
  | 'pdf-aspect-mismatch';

export interface BackgroundIssue {
  readonly backgroundId: string;
  readonly reason: BackgroundIssueReason;
}

export type FileScaleMigration =
  | { readonly kind: 'write'; readonly command: Extract<MeasurementScaleCommand, { op: 'set' }>; readonly from: ScaleCandidate }
  | { readonly kind: 'agrees' }
  | { readonly kind: 'kept-file'; readonly candidate: ScaleCandidate; readonly file: PageMeasurementScale }
  | { readonly kind: 'none' }
  | { readonly kind: 'skip'; readonly reason: 'file-missing' | 'not-measurable' | 'candidates-disagree' | 'would-move-backgrounds'; readonly backgroundIds: readonly string[] };

export interface FileScaleMigrationPlan {
  readonly fileId: string;
  readonly decision: FileScaleMigration;
  readonly issues: readonly BackgroundIssue[];
}

const isPositiveFinite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

const relativelyNear = (a: number, b: number, ratio: number): boolean => Math.abs(a - b) <= ratio * Math.max(Math.abs(a), Math.abs(b));

/** Ίδια κλίμακα; — ίδιος χώρος, ίδια πηγή (αναλογία), απόκλιση κάτω από το κατώφλι προειδοποίησης του ελέγχου. */
export function sameDeclaredScale(a: Pick<PageScaleInput, 'space' | 'metresPerSourceWidth' | 'sourceAspect' | 'yRatio'>,
  b: Pick<PageScaleInput, 'space' | 'metresPerSourceWidth' | 'sourceAspect' | 'yRatio'>): boolean {
  return a.space === b.space && sameSourceAspect(a.sourceAspect, b.sourceAspect)
    && relativelyNear(a.metresPerSourceWidth, b.metresPerSourceWidth, SCALE_CHECK_WARN_RATIO)
    && relativelyNear(a.yRatio ?? 1, b.yRatio ?? 1, SCALE_CHECK_WARN_RATIO);
}

/** Η παλιά κλίμακα της συλλογής ως δήλωση του αρχείου — `'not-pixel'` για μονάδα που δεν μετρά την εικόνα. */
function legacyScaleInputOf(row: FollowingBackgroundRow, raw: unknown): PageScaleInput | 'not-pixel' | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { unitsPerMeter, sourceUnit } = raw as Record<string, unknown>;
  if (!isPositiveFinite(unitsPerMeter)) return null;
  if (sourceUnit !== 'pixel') return 'not-pixel';
  const { width, height } = row.naturalBounds;
  if (!isPositiveFinite(width) || !isPositiveFinite(height)) return null;
  return {
    space: row.providerId === 'pdf-page' ? 'pdf-page' : 'image',
    metresPerSourceWidth: width / unitsPerMeter,
    sourceAspect: width / height,
    evidence: { kind: 'migrated', backgroundId: row.id, unitsPerMeter },
  };
}

interface CandidateRead {
  readonly candidate: ScaleCandidate | null;
  readonly issues: readonly BackgroundIssue[];
}

/** Η υποψήφια κλίμακα ενός υποβάθρου — βαθμονόμηση πρώτα, η παλιά κλίμακα μόνο χωρίς αυτήν. */
function candidateOf(row: FollowingBackgroundRow, rawScale: unknown): CandidateRead {
  const issue = (reason: BackgroundIssueReason): BackgroundIssue => ({ backgroundId: row.id, reason });
  const legacy = legacyScaleInputOf(row, rawScale);
  if (row.calibration !== null) {
    const viewer = pageScaleInputOfViewerCalibration(row);
    if (viewer === null) return { candidate: null, issues: [issue('invalid-calibration')] };
    const disagrees = legacy !== null && (legacy === 'not-pixel' || !sameDeclaredScale(viewer, legacy));
    const candidate: ScaleCandidate = { backgroundId: row.id, source: 'viewer-calibration', scale: viewer };
    return { candidate, issues: disagrees ? [issue('legacy-disagrees-with-calibration')] : [] };
  }
  if (legacy === 'not-pixel') return { candidate: null, issues: [issue('legacy-not-pixel')] };
  if (legacy === null) return { candidate: null, issues: [] };
  return { candidate: { backgroundId: row.id, source: 'legacy-scale', scale: legacy }, issues: [] };
}

/**
 * Το μέγεθος σελίδας για το όριο [Α]: το manifest της εικόνας δημοσίευσης πρώτα (μηδέν κόστος), αλλιώς ό,τι διάβασε ο
 * εκτελεστής από τα ίδια τα bytes (`readPdfMeasureFacts` — ο ΕΝΑΣ αναγνώστης). Κανένα από τα δύο ⇒ ανεπιβεβαίωτο.
 */
export const pageFactsOf = (file: Data, fromBytes: PdfMeasureFacts | null): PdfMeasureFacts | null =>
  pdfMeasureFactsOfPublishRaster(file.publishRaster) ?? fromBytes;

/** Όριο [Α]: το πλέγμα του υποβάθρου PDF είναι ΟΛΗ η σελίδα; — `null` ⇒ ναι (ή δεν είναι PDF). */
function pdfIssueOf(row: FollowingBackgroundRow, facts: PdfMeasureFacts | null): BackgroundIssueReason | null {
  if (row.providerId !== 'pdf-page') return null;
  if (facts === null) return 'pdf-unverified';
  const { width, height } = row.naturalBounds;
  const aspect = width > 0 && height > 0 ? width / height : null;
  return sameSourceAspect(facts.pageWidthPt / facts.pageHeightPt, aspect) ? null : 'pdf-aspect-mismatch';
}

interface Gathered {
  readonly rows: readonly FollowingBackgroundRow[];
  readonly candidates: readonly ScaleCandidate[];
  readonly issues: readonly BackgroundIssue[];
}

/** Ο ενοικιαστής ενός εγγράφου — κενό/άλλος τύπος ⇒ `null` (ποτέ «ταιριάζει»: ο ΕΝΑΣ έλεγχος, `isPayloadOwnedByCompany`). */
function tenantOf(data: Data): string | null {
  return typeof data.companyId === 'string' ? data.companyId : null;
}

/** Όλα τα υπόβαθρα του αρχείου: γραμμές για τον έλεγχο ακολουθίας, υποψήφιες κλίμακες, προβλήματα. */
function gather(backgrounds: readonly BackgroundDoc[], file: Data, facts: PdfMeasureFacts | null): Gathered {
  const rows: FollowingBackgroundRow[] = [];
  const candidates: ScaleCandidate[] = [];
  const issues: BackgroundIssue[] = [];
  for (const bg of backgrounds) {
    const row = followingBackgroundRowOf(bg.id, bg.data);
    if (row === null) { issues.push({ backgroundId: bg.id, reason: 'unreadable' }); continue; }
    if (!isPayloadOwnedByCompany({ companyId: tenantOf(bg.data) }, tenantOf(file) ?? '')) { issues.push({ backgroundId: bg.id, reason: 'foreign-tenant' }); continue; }
    rows.push(row);
    const read = candidateOf(row, bg.data.scale);
    issues.push(...read.issues);
    if (read.candidate === null) continue;
    const pdfIssue = pdfIssueOf(row, facts);
    if (pdfIssue === null) candidates.push(read.candidate);
    else issues.push({ backgroundId: bg.id, reason: pdfIssue });
  }
  return { rows, candidates, issues };
}

/** Σταθερή επιλογή: σημειακή απόδειξη πρώτα, μετά κατά `id`. `null` ⇒ οι υποψήφιες διαφωνούν. */
function chooseCandidate(candidates: readonly ScaleCandidate[]): ScaleCandidate | null {
  const ordered = [...candidates].sort((a, b) =>
    Number(a.source !== 'viewer-calibration') - Number(b.source !== 'viewer-calibration') || a.backgroundId.localeCompare(b.backgroundId));
  const [first] = ordered;
  return ordered.every((c) => sameDeclaredScale(first.scale, c.scale)) ? first : null;
}

/** Η σελίδα όπως θα την έγραφε ο reducer — για να ρωτηθεί ο σχεδιαστής ακολουθίας ΠΡΙΝ τη γραφή. */
const projectedPage = (scale: PageScaleInput): PageMeasurementScale =>
  ({ ...scale, method: scale.evidence.kind, calibratedBy: BACKGROUND_SCALE_MIGRATION_ACTOR, calibratedAt: '-' });

/** Τα υπόβαθρα που θα μετακινούσε η γραφή — κενό ⇒ κανένα `transform` δεν αλλάζει. */
function backgroundsThatWouldMove(rows: readonly FollowingBackgroundRow[], scale: PageScaleInput): readonly string[] {
  const plan = planBackgroundFollow(rows, { page: BACKGROUND_SCALE_PAGE }, projectedPage(scale));
  return plan.kind === 'blocked' ? plan.backgroundIds : plan.follows.map((f) => f.id);
}

function decide(file: Data, gathered: Gathered): FileScaleMigration {
  const { rows, candidates } = gathered;
  if (candidates.length === 0) return { kind: 'none' };
  const chosen = chooseCandidate(candidates);
  if (chosen === null) return { kind: 'skip', reason: 'candidates-disagree', backgroundIds: candidates.map((c) => c.backgroundId) };
  const current = readFileMeasurementScale(file.measurementScale);
  const page = pageScaleOf(current, BACKGROUND_SCALE_PAGE);
  if (page !== null) return sameDeclaredScale(page, chosen.scale) ? { kind: 'agrees' } : { kind: 'kept-file', candidate: chosen, file: page };
  const moving = backgroundsThatWouldMove(rows, chosen.scale);
  if (moving.length > 0) return { kind: 'skip', reason: 'would-move-backgrounds', backgroundIds: moving };
  const command = { op: 'set', page: BACKGROUND_SCALE_PAGE, expectedRevision: current?.revision ?? 0, scale: chosen.scale } as const;
  return { kind: 'write', command, from: chosen };
}

/**
 * **Τι γίνεται με την κλίμακα αυτού του αρχείου** — `file` = το `FileRecord` (ή `undefined`), `backgrounds` = όλα τα
 * υπόβαθρα με αυτό το `fileId`, `pdfFactsFromBytes` = το μέγεθος σελίδας από τα bytes όταν λείπει από το manifest.
 * Ιδεμποτικό: μετά τη γραφή, η ίδια ερώτηση απαντά `agrees`.
 */
export function planFileScaleMigration(
  fileId: string,
  file: Data | undefined,
  backgrounds: readonly BackgroundDoc[],
  pdfFactsFromBytes: PdfMeasureFacts | null = null,
): FileScaleMigrationPlan {
  const ids = backgrounds.map((bg) => bg.id);
  if (file === undefined || file.isDeleted === true) return { fileId, decision: { kind: 'skip', reason: 'file-missing', backgroundIds: ids }, issues: [] };
  const kind = measurableKindOf({
    ext: typeof file.ext === 'string' ? file.ext : null,
    contentType: typeof file.contentType === 'string' ? file.contentType : null,
  });
  if (kind === null) return { fileId, decision: { kind: 'skip', reason: 'not-measurable', backgroundIds: ids }, issues: [] };
  const gathered = gather(backgrounds, file, pageFactsOf(file, pdfFactsFromBytes));
  const sameSpace = gathered.candidates.every((c) => c.scale.space === scaleSpaceOfKind(kind));
  if (!sameSpace) return { fileId, decision: { kind: 'skip', reason: 'not-measurable', backgroundIds: ids }, issues: gathered.issues };
  return { fileId, decision: decide(file, gathered), issues: gathered.issues };
}
