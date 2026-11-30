/**
 * @fileoverview **PDF → εικόνα δημοσίευσης** (ADR-922 §3.13) — ο κλάδος PDF του ΕΝΟΣ γραφέα (`publish-raster.service`).
 * @module services/floorplans/pdf-publish-rasterizer.server
 *
 * | απόφαση | τι | γιατί |
 * |---|---|---|
 * | σελίδα | **η 1η** + πλήθος σελίδων στο manifest | πρακτική Rightmove· η οθόνη λέει «1 από N», τίποτα σιωπηλό |
 * | πλαίσιο | **κομμένο στο μελάνι** (λευκά περιθώρια έξω) + ουδέτερο περιθώριο | όπως το DXF §3.6: η κάτοψη γεμίζει την αγγελία, όχι το A4 |
 * | χρώμα | **ως έχει** | έγχρωμες κατόψεις/σαρώσεις· το μονόχρωμο μελάνι αφορά μόνο το διανυσματικό DXF |
 * | μέγεθος | μακριά πλευρά {@link DXF_PUBLISH_LONG_EDGE_PX} | ΕΝΑ μέγεθος εικόνας δημοσίευσης για κάθε είδος (§3.3) |
 * | γεγονότα μέτρησης | μέγεθος σελίδας + ενσωματωμένη κλίμακα στο manifest (μέθοδος PDF 3) | ADR-340 §3.13: ο πελάτης τα έχει χωρίς δεύτερη ανάλυση του PDF |
 *
 * 🔑 **Κανένας δεύτερος renderer**: η σελίδα ζωγραφίζεται από το SSoT `pdf-rasterize.service` (pdfjs + @napi-rs/canvas,
 * Apache-2.0 / MIT)· το κόψιμο από το `sharp` (Apache-2.0) — όλα ήδη εξαρτήσεις, καμία νέα άδεια (N.5).
 * ⚠️ `RasterizeUnavailableError` (λείπει το native binding) **πετά** αυτούσιο: είναι βλάβη υποδομής, όχι ετυμηγορία για το αρχείο.
 */

import 'server-only';

import sharp from 'sharp';

import type { SourceFrame } from '@/lib/listings/capture-spot-frame';
import { DXF_PUBLISH_LONG_EDGE_PX } from '@/services/dxf-raster/dxf-publish-rasterizer';
import { publishRasterPdfFactsOf, type PublishRasterPdfFacts } from '@/lib/files/pdf-page-measure-facts';
import { createModuleLogger } from '@/lib/telemetry';
import { countPdfPages, rasterizePdfPageImages, RasterizeUnavailableError } from '@/services/pdf/pdf-rasterize.service';

import { readPdfMeasureFacts } from './pdf-measure-facts.server';

import { PublishRasterContentError } from './publish-raster-error';

const logger = createModuleLogger('PdfPublishRasterizer');

/**
 * Ανάλυση απόδοσης **πριν** το ταβάνι: αρκετά υψηλή ώστε κάθε σελίδα από A4 και πάνω να φτάνει το ταβάνι της μακριάς
 * πλευράς (A4 @ 600dpi ≈ 4960px ⇒ 3000). Ο καμβάς δημιουργείται **ήδη** στο ταβάνι — η τιμή δεν κοστίζει μνήμη.
 */
const PDF_PUBLISH_DPI = 600;

/** Τιμή καναλιού από την οποία και πάνω ένα pixel λογίζεται «χαρτί» (θόρυβος σάρωσης / συμπίεσης κάτω από αυτό είναι μελάνι). */
const PAPER_THRESHOLD = 245;

/** Ουδέτερο περιθώριο γύρω από το μελάνι, ως κλάσμα της μακριάς πλευράς — η κάτοψη δεν «ακουμπά» την άκρη της κάρτας. */
const INK_MARGIN_RATIO = 0.03;

/** Ονόματα σφαλμάτων του pdf.js που λένε κάτι για **τα bytes** — όλα τα άλλα είναι αποτυχία απόδοσης. */
const PASSWORD_ERRORS = new Set(['PasswordException']);
const UNREADABLE_ERRORS = new Set(['InvalidPDFException', 'MissingPDFException', 'FormatError', 'UnknownErrorException']);

function contentErrorOf(cause: unknown): PublishRasterContentError {
  const name = cause instanceof Error ? cause.name : '';
  const message = cause instanceof Error ? cause.message : String(cause);
  if (PASSWORD_ERRORS.has(name)) return new PublishRasterContentError('protected', message);
  if (UNREADABLE_ERRORS.has(name)) return new PublishRasterContentError('unreadable', message);
  return new PublishRasterContentError('render-failed', message);
}

/** Η 1η σελίδα + το πλήθος σελίδων. Πετά {@link PublishRasterContentError} για ό,τι ανήκει στο αρχείο. */
async function renderLeadPage(bytes: Buffer): Promise<{ readonly png: Buffer; readonly pageCount: number }> {
  try {
    const [page] = await rasterizePdfPageImages(bytes, {
      dpi: PDF_PUBLISH_DPI,
      maxPages: 1,
      maxWidthPx: DXF_PUBLISH_LONG_EDGE_PX,
      maxHeightPx: DXF_PUBLISH_LONG_EDGE_PX,
    });
    if (page === undefined) throw new PublishRasterContentError('empty-drawing', 'PDF has no pages');
    return { png: page.png, pageCount: await countPdfPages(bytes) };
  } catch (cause) {
    if (cause instanceof PublishRasterContentError || cause instanceof RasterizeUnavailableError) throw cause;
    throw contentErrorOf(cause);
  }
}

/** Είναι όλη η σελίδα χαρτί; — κανένα κανάλι κάτω από το κατώφλι ⇒ τίποτα να δημοσιευτεί. */
async function isBlankPage(png: Buffer): Promise<boolean> {
  const { channels } = await sharp(png).removeAlpha().stats();
  return channels.every((channel) => channel.min >= PAPER_THRESHOLD);
}

/**
 * 📍 ADR-897 §3.7 — **ποιο κομμάτι της σελίδας δείχνει το PNG**, σε κλάσματα της σελίδας (y προς τα κάτω).
 *
 * Το `sharp.trim` λέει πού έκοψε (`trimOffsetLeft/Top`, αρνητικά), και το περιθώριο προστίθεται συμμετρικά. Το τελικό
 * `resize` κλιμακώνει **ομοιόμορφα**, άρα τα κλάσματα δεν αλλάζουν. Ανεξάρτητο από DPI: ίδιο σχέδιο ⇒ ίδιο παράθυρο.
 */
function pageFrameOf(
  page: { readonly width: number; readonly height: number },
  trimmed: { readonly width: number; readonly height: number; readonly trimOffsetLeft?: number; readonly trimOffsetTop?: number },
  margin: number,
): SourceFrame {
  const left = -(trimmed.trimOffsetLeft ?? 0) - margin;
  const top = -(trimmed.trimOffsetTop ?? 0) - margin;
  return {
    space: 'pdf-page',
    minX: left / page.width,
    minY: top / page.height,
    maxX: (left + trimmed.width + 2 * margin) / page.width,
    maxY: (top + trimmed.height + 2 * margin) / page.height,
  };
}

interface FramedPng {
  readonly png: Buffer;
  readonly width: number;
  readonly height: number;
  readonly sourceFrame: SourceFrame;
}

/** Κόβει στο μελάνι και ξαναβάζει ουδέτερο λευκό περιθώριο· η μακριά πλευρά δεν ξεπερνά ποτέ το ταβάνι. */
async function frameToInk(png: Buffer): Promise<FramedPng> {
  const page = await sharp(png).metadata();
  const trimmed = await sharp(png)
    .removeAlpha()
    .trim({ background: '#ffffff', threshold: 255 - PAPER_THRESHOLD })
    .toBuffer({ resolveWithObject: true });
  const longEdge = Math.max(trimmed.info.width, trimmed.info.height);
  const margin = Math.round(longEdge * INK_MARGIN_RATIO);
  const sourceFrame = pageFrameOf({ width: page.width ?? trimmed.info.width, height: page.height ?? trimmed.info.height }, trimmed.info, margin);
  // ⚠️ ΔΥΟ αγωγοί, όχι ένας: το sharp εκτελεί το `resize` ΠΡΙΝ από το `extend` όποια κι αν είναι η σειρά των κλήσεων —
  // σε έναν αγωγό το περιθώριο προστίθεται ΠΑΝΩ από το ταβάνι (μετρημένο ζωντανά 2026-11-29: 3129 και 3109 px).
  const framed = await sharp(trimmed.data)
    .extend({ top: margin, bottom: margin, left: margin, right: margin, background: '#ffffff' })
    .png()
    .toBuffer();
  const { data, info } = await sharp(framed)
    .resize({ width: DXF_PUBLISH_LONG_EDGE_PX, height: DXF_PUBLISH_LONG_EDGE_PX, fit: 'inside', withoutEnlargement: true })
    .png()
    .toBuffer({ resolveWithObject: true });
  return { png: data, width: info.width, height: info.height, sourceFrame };
}

/**
 * 📐 ADR-340 §3.13 — **τα γεγονότα μέτρησης της σελίδας 1** για το manifest, από τον ΕΝΑ αναγνώστη (`readPdfMeasureFacts`).
 * ⚠️ **Απομονωμένη βλάβη**: το pdf-lib μπορεί να μη διαβάζει ένα PDF που το pdf.js αποδίδει μια χαρά. Τότε η εικόνα
 * δημοσίευσης **βγαίνει κανονικά** χωρίς γεγονότα, και ο πελάτης πέφτει στην εφεδρεία του GET — ποτέ «απέτυχε» για ένα
 * σωστό σχέδιο εξαιτίας μεταδεδομένων.
 */
async function measureFactsOf(bytes: Buffer): Promise<PublishRasterPdfFacts | null> {
  try {
    return publishRasterPdfFactsOf(await readPdfMeasureFacts(new Uint8Array(bytes)));
  } catch (cause) {
    logger.warn('PDF measure facts unavailable — publishing without them', { error: cause instanceof Error ? cause.message : String(cause) });
    return null;
  }
}

/**
 * **Bytes PDF → PNG δημοσίευσης + διαστάσεις + πλήθος σελίδων + γεγονότα μέτρησης.**
 * Πετά {@link PublishRasterContentError} για ό,τι ανήκει στο αρχείο· κάθε άλλη βλάβη πετά όπως είναι (δεν καταγράφεται).
 * Η απόδοση και η ανάγνωση των γεγονότων τρέχουν **παράλληλα** — δύο ανεξάρτητες αναλύσεις των ίδιων bytes.
 */
export async function rasterizePdfForPublication(
  bytes: Buffer,
): Promise<FramedPng & { readonly sourcePages: number; readonly pdfFacts: PublishRasterPdfFacts | null }> {
  const [{ png, pageCount }, pdfFacts] = await Promise.all([renderLeadPage(bytes), measureFactsOf(bytes)]);
  if (await isBlankPage(png)) throw new PublishRasterContentError('empty-drawing', 'PDF page 1 has no ink');
  const framed = await frameToInk(png);
  return { ...framed, sourcePages: pageCount, pdfFacts };
}
