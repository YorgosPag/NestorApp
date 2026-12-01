/**
 * =============================================================================
 * Ο ΕΝΑΣ ΓΡΑΦΕΑΣ ΤΗΣ ΕΙΚΟΝΑΣ ΔΗΜΟΣΙΕΥΣΗΣ ΕΝΟΣ ΣΧΕΔΙΟΥ — DXF · PDF (ADR-922 · §3.13)
 * =============================================================================
 *
 * Ροή: bytes → **απόδοση ανά είδος** → PNG **δίπλα στο πρωτότυπο** (`fileCompanionPath`, ίδιος κάδος — ADR-895 Α2) →
 *   `publishRaster` στην εγγραφή (`ready` | `failed`). Ό,τι ακολουθεί την απόδοση (αποθήκευση, ταυτότητα, καταγραφή) είναι
 *   **κοινό** — το είδος αλλάζει μόνο το «πώς βγαίνουν τα pixels»:
 *   - **DXF**: αποσυμπίεση gzip αν χρειάζεται → `parseDxfScene` (ο ΕΝΑΣ parser, ADR-033) → `rasterizeDxfForPublication`.
 *   - **PDF**: `rasterizePdfForPublication` (σελίδα 1, κομμένη στο μελάνι, ADR-922 §3.13).
 *
 * 🔑 **Δύο είσοδοι, ένας γραφέας** (Box Representations: «ζήτα ⇒ φτιάχνεται»):
 *   1. `POST /api/files/{fileId}/publish-raster` — ο πελάτης το ζητά μόλις δει DXF χωρίς κατάσταση.
 *   2. Το δίχτυ ασφαλείας της δημοσίευσης (`ensureDossierPublishRasters`) — δηλωμένο DXF χωρίς έτοιμη εικόνα.
 *
 * IDEMPOTENCY: καταγεγραμμένη έκβαση (`ready`/`failed`) της **τρέχουσας** μεθόδου του είδους (`PUBLISH_RASTER_METHOD`) ⇒
 *   επιστρέφεται χωρίς I/O· παλιότερης μεθόδου ⇒ ξαναποδίδεται (ADR-922 §3.6). Το PNG έχει ντετερμινιστικό
 *   όνομα και η μετατροπή είναι καθαρή ⇒ δύο ταυτόχρονες κλήσεις γράφουν **τα ίδια** bytes και την ίδια έκβαση.
 *
 * ⚠️ **`failed` ΜΟΝΟ για τα bytes** (μη αναγνώσιμο · άδειο σχέδιο · αποτυχία απόδοσης). Βλάβη αποθήκευσης/δικτύου
 *   **πετά** και δεν καταγράφεται: θα καταδίκαζε για πάντα ένα σωστό σχέδιο για μια παροδική στιγμή.
 * 🔒 **Ποτέ download token**: το PNG είναι ιδιωτικό όσο και το πρωτότυπο. Στον κόσμο φτάνει μόνο μέσα από το ράφι, που το
 *   ξαναποκωδικοποιεί και του αφαιρεί κάθε μεταδεδομένο (`public-shelf-sanitise`).
 *
 * @module services/floorplans/publish-raster.service
 */

import 'server-only';

import { createHash } from 'node:crypto';
import { gunzipSync } from 'zlib';
import type { Firestore as AdminFirestore } from 'firebase-admin/firestore';

import { COLLECTIONS } from '@/config/firestore-collections';
import { nowISO } from '@/lib/date-local';
import { fileCompanionPath } from '@/lib/files/file-companion-objects';
import { FILE_COLLECTION } from '@/lib/files/file-custody';
import type { PublishRasterPdfFacts } from '@/lib/files/pdf-page-measure-facts';
import type { SourceFrame } from '@/lib/listings/capture-spot-frame';
import { createModuleLogger } from '@/lib/telemetry';
import { countSurveySpotHeights } from '@/lib/terrain/survey-import/survey-spot-evidence';
import type { CustodyKind } from '@/lib/workspace/custody-scope';
import { fileRecordBucket } from '@/server/files/file-record-bucket';
import { parseDxfScene } from '@/app/api/floorplans/process/floorplan-process.service';
import { rasterizeDxfForPublication } from '@/services/dxf-raster/dxf-publish-rasterizer';
import { ensureCadFontsRegistered, sceneNeedsCadFonts } from '@/services/dxf-raster/cad-fonts/cad-font-files';
import { nextCadFontBytesOf } from '@/services/dxf-raster/cad-fonts/next-cad-font-files';
import { planViewOf } from '@/services/dxf-raster/plan-view';
import { readPlanViewSourcesOfFile } from '@/services/dxf-raster/plan-view-sources';
import type { SceneUnits } from '@/subapps/dxf-viewer/utils/scene-units';

import { rasterizePdfForPublication } from './pdf-publish-rasterizer.server';
import { PublishRasterContentError } from './publish-raster-error';
import {
  PUBLISH_RASTER_METHOD,
  needsPublishRaster,
  publishRasterKindOf,
  type PublishRaster,
  type PublishRasterKind,
} from './publish-raster';

const logger = createModuleLogger('PublishRaster');

/** Η εγγραφή όσο τη χρειάζεται ο γραφέας. */
export interface PublishRasterRecord {
  readonly ext?: string;
  readonly storagePath?: string;
  readonly storagePlacement?: unknown;
  /** Ο μισθωτής — από αυτόν διαβάζεται η όψη (επίπεδο + πένες, ADR-922 §3.15). */
  readonly companyId?: unknown;
  readonly userDrawingUnits?: SceneUnits;
  readonly publishRaster?: PublishRaster;
}

export interface PublishRasterTarget {
  /** Το διαμέρισμα της εγγραφής — αποδεδειγμένο από τον καλούντα (αλυσίδα κατοχής), ποτέ μαντεμένο. */
  readonly custody: CustodyKind;
  readonly fileId: string;
  readonly record: PublishRasterRecord;
}

/** Ό,τι βγάζει η απόδοση **κάθε** είδους — τα προαιρετικά πεδία τα γεμίζει μόνο το είδος που τα έχει. */
interface RenderedPublishRaster {
  readonly png: Buffer;
  readonly width: number;
  readonly height: number;
  readonly excludedOutliers?: number;
  readonly sourcePages?: number;
  /** ADR-897 §3.7 — το ορθογώνιο της πηγής που καλύπτει ολόκληρο το PNG· `null` = ο αποδότης δεν το ξέρει. */
  readonly sourceFrame: SourceFrame | null;
  /** ADR-340 §3.13 — γεγονότα μέτρησης της σελίδας (μόνο PDF)· `null`/απόν = δεν διαβάστηκαν, η εικόνα βγαίνει κανονικά. */
  readonly pdfFacts?: PublishRasterPdfFacts | null;
}

const GZIP_MAGIC_0 = 0x1f;
const GZIP_MAGIC_1 = 0x8b;

/** Κάποιοι γραφείς αποθηκεύουν DXF συμπιεσμένα (`compressed: gzip`) — η υπογραφή των bytes το λέει χωρίς μεταδεδομένα. */
function inflatedDxfBytes(bytes: Buffer): Buffer {
  return bytes.length > 2 && bytes[0] === GZIP_MAGIC_0 && bytes[1] === GZIP_MAGIC_1 ? gunzipSync(bytes) : bytes;
}

/** DXF bytes → PNG + διαστάσεις + αδέσποτα. Πετά {@link PublishRasterContentError} για ό,τι ανήκει στο ίδιο το σχέδιο. */
async function renderDxfPublishRaster(bytes: Buffer, units: SceneUnits | undefined): Promise<RenderedPublishRaster> {
  let parsed: Awaited<ReturnType<typeof parseDxfScene>>;
  try {
    parsed = await parseDxfScene(inflatedDxfBytes(bytes), units);
  } catch (cause) {
    throw new PublishRasterContentError('unreadable', cause instanceof Error ? cause.message : String(cause));
  }
  if (parsed.scene.entities.length === 0) throw new PublishRasterContentError('empty-drawing', 'DXF has no entities');

  let raster: ReturnType<typeof rasterizeDxfForPublication>;
  try {
    // ADR-922 §5.1 — οι όψεις του καμβά ΠΡΙΝ το πλαίσιο και τα pixels: τα κείμενα είναι μελάνι (αληθινά περιγράμματα).
    if (sceneNeedsCadFonts(parsed.scene.entities)) await ensureCadFontsRegistered(nextCadFontBytesOf);
    raster = rasterizeDxfForPublication(parsed.scene);
  } catch (cause) {
    throw new PublishRasterContentError('render-failed', cause instanceof Error ? cause.message : String(cause));
  }
  // ADR-922 §3.6 — «τίποτα δεν αφήνει μελάνι» (π.χ. όλα σε κρυμμένα layers, ή μόνο κείμενα χωρίς γραμματοσειρά):
  // ονομασμένη αιτία, ποτέ λευκό PNG που η αγγελία θα έδειχνε ως «κάτοψη».
  if (raster.svgStats.renderedEntities === 0 || raster.framing.inkedEntities === 0) {
    throw new PublishRasterContentError('empty-drawing', 'DXF has no drawable entities');
  }
  return {
    png: Buffer.from(raster.png),
    width: raster.width,
    height: raster.height,
    excludedOutliers: raster.framing.excludedOutliers,
    sourceFrame: raster.worldFrame ? { space: 'dxf-world', ...raster.worldFrame } : null,
  };
}

/** Το ΕΝΑ σημείο όπου το είδος αποφασίζει **πώς** βγαίνουν τα pixels — όλα τα υπόλοιπα είναι κοινά. */
function renderPublishRaster(kind: PublishRasterKind, bytes: Buffer, units: SceneUnits | undefined): Promise<RenderedPublishRaster> {
  return kind === 'pdf' ? rasterizePdfForPublication(bytes) : renderDxfPublishRaster(bytes, units);
}

async function recordOutcome(adminDb: AdminFirestore, target: PublishRasterTarget, state: PublishRaster) {
  await adminDb
    .collection(COLLECTIONS[FILE_COLLECTION[target.custody]])
    .doc(target.fileId)
    .update({ publishRaster: state });
}

/**
 * **Εξασφαλίζει την εικόνα δημοσίευσης** — επιστρέφει την καταγεγραμμένη έκβαση, ή `null` όταν το αρχείο δεν είναι
 * πηγή του καταλόγου (DXF · PDF) / δεν έχει bytes. Πετά **μόνο** σε βλάβη υποδομής (δεν καταγράφεται τίποτα — η επόμενη
 * κλήση ξαναδοκιμάζει).
 *
 * @param sourceBytes — τα bytes, όταν ο καλών τα έχει ήδη (η αλυσίδα κατοχής τα κατέβασε)· αλλιώς κατεβαίνουν εδώ.
 */
export async function ensurePublishRaster(
  adminDb: AdminFirestore,
  target: PublishRasterTarget,
  sourceBytes?: Buffer,
): Promise<PublishRaster | null> {
  const { record, fileId } = target;
  const kind = publishRasterKindOf(record);
  if (kind === null) return null;
  // Ο ΙΔΙΟΣ κριτής με τη φόρμα: καταγεγραμμένη έκβαση της τρέχουσας μεθόδου ⇒ χωρίς I/O· παλιότερης ⇒ ξανά.
  if (!needsPublishRaster(record)) return record.publishRaster ?? null;
  const storagePath = record.storagePath?.trim() ?? '';
  if (storagePath === '') return null;

  // ADR-895 Α2 — ο κάδος αποφασίζεται από την εγγραφή· το PNG ζει ΔΙΠΛΑ στο πρωτότυπο, στον ίδιο κάδο.
  const bucket = fileRecordBucket(record);
  const bytes = sourceBytes ?? (await bucket.file(storagePath).download())[0];

  // ADR-922 §3.15 — η όψη του DXF τη στιγμή της δημοσίευσης, καταγεγραμμένη για ιχνηλασιμότητα (όχι κριτήριο ανανέωσης).
  const viewDigest = kind === 'dxf' ? planViewOf(await readPlanViewSourcesOfFile(adminDb, fileId, record)).digest : undefined;
  const state = await renderAndStore(bucket, { kind, storagePath, fileId, bytes, units: record.userDrawingUnits, viewDigest });
  await recordOutcome(adminDb, target, state);
  logger.info('Publish raster recorded', { fileId, kind, status: state.status });
  return state;
}

interface RenderJob {
  readonly kind: PublishRasterKind;
  readonly storagePath: string;
  readonly fileId: string;
  readonly bytes: Buffer;
  readonly units: SceneUnits | undefined;
  /** Μόνο DXF — το αποτύπωμα της όψης της απόδοσης (ιχνηλασιμότητα). */
  readonly viewDigest?: string;
}

/**
 * 🏔️ ADR-866 §2.15 Φ3 — **τα υψόμετρα του ΙΔΙΟΥ DXF**, με τον ΕΝΑ αναγνώστη τοπογραφικού (ίδιο με τη θέση «Ανάγλυφο»).
 * Μόνο DXF· γράφεται και στην επιτυχία και στην αποτυχία (DXF μόνο με σημεία δεν αφήνει μελάνι). Ο αναγνώστης δεν πετά.
 */
async function surveyEvidenceOf(job: RenderJob, bytes: Buffer): Promise<{ readonly surveySpotHeights?: number }> {
  if (job.kind !== 'dxf') return {};
  const fileName = job.storagePath.split('/').pop() ?? job.storagePath;
  return { surveySpotHeights: await countSurveySpotHeights(fileName, new Uint8Array(bytes)) };
}

/** Απόδοση → PNG δίπλα στο πρωτότυπο → έκβαση. `failed` ΜΟΝΟ για τα bytes· κάθε άλλη βλάβη πετά. */
async function renderAndStore(bucket: ReturnType<typeof fileRecordBucket>, job: RenderJob): Promise<PublishRaster> {
  const method = PUBLISH_RASTER_METHOD[job.kind];
  // Μία αποσυμπίεση για απόδοση ΚΑΙ μέτρηση (`inflatedDxfBytes` σε ήδη ανοιγμένα bytes = καμία πράξη).
  const bytes = job.kind === 'dxf' ? inflatedDxfBytes(job.bytes) : job.bytes;
  const evidence = await surveyEvidenceOf(job, bytes);
  try {
    const { png, width, height, excludedOutliers, sourcePages, sourceFrame, pdfFacts } = await renderPublishRaster(job.kind, bytes, job.units);
    await bucket.file(fileCompanionPath(job.storagePath, 'dxfPublishRaster')).save(png, {
      contentType: 'image/png',
      resumable: false,
      metadata: {
        cacheControl: 'private, max-age=0',
        metadata: { derivedFrom: job.fileId, source: `${job.kind}-publish-raster` },
      },
    });
    const renderedAt = nowISO();
    // ADR-922 §3.8 — η ταυτότητα του παραγώγου από το ΠΕΡΙΕΧΟΜΕΝΟ: ίδια pixels ⇒ ίδια ταυτότητα ⇒ καμία επαναπροβολή.
    const contentHash = createHash('sha256').update(png).digest('hex');
    return {
      status: 'ready', width, height, renderedAt, method, contentHash,
      ...(excludedOutliers !== undefined ? { excludedOutliers } : {}),
      ...(sourcePages !== undefined ? { sourcePages } : {}),
      // 📍 ADR-897 §3.7 — το ορθογώνιο της πηγής που δείχνει το PNG: τα σημεία λήψης επιβιώνουν την επόμενη απόδοση.
      // ⚠️ Μόνο όταν υπάρχει: το Admin SDK απορρίπτει `undefined`, και μισό παράθυρο θα ήταν ψέμα.
      ...(sourceFrame ? { sourceFrame } : {}),
      // 📐 ADR-340 §3.13 — μέγεθος σελίδας + ενσωματωμένες κλίμακες: ο πελάτης βαθμονομεί χωρίς δεύτερη ανάλυση του PDF.
      ...(pdfFacts ? pdfFacts : {}),
      ...(job.viewDigest !== undefined ? { viewDigest: job.viewDigest } : {}),
      ...evidence,
    };
  } catch (cause) {
    if (!(cause instanceof PublishRasterContentError)) throw cause;
    logger.warn('Publish raster: the drawing does not render', { fileId: job.fileId, kind: job.kind, failure: cause.failure, error: cause.message });
    return { status: 'failed', failure: cause.failure, failedAt: nowISO(), method, ...evidence };
  }
}
