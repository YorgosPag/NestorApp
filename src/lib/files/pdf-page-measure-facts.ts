/**
 * @fileoverview 📐 **ΤΑ ΓΕΓΟΝΟΤΑ ΜΕΤΡΗΣΗΣ ΜΙΑΣ ΣΕΛΙΔΑΣ PDF — ΤΟ ΕΝΑ ΣΧΗΜΑ** (ADR-340 §3.13 · ADR-922 §3.13).
 * @module lib/files/pdf-page-measure-facts
 * @related services/floorplans/pdf-measure-facts.server (ο ΕΝΑΣ αναγνώστης των bytes)
 * @related services/floorplans/publish-raster (το manifest που τα κουβαλά) · lib/files/measurement-scale (ο καταναλωτής)
 *
 * Φυσικό μέγεθος σελίδας (χωρίς αυτό η «1:100» δεν σημαίνει τίποτα) + κλίμακες **δηλωμένες μέσα στο αρχείο**
 * (ISO 32000-1 §12.9 `/VP`→`/Measure`). Τα γεγονότα φτάνουν στον πελάτη από **δύο** δρόμους, με **ένα** σχήμα:
 *
 * | δρόμος | πότε | κόστος |
 * |---|---|---|
 * | **manifest** `publishRaster` (`pageSizePt` + `embeddedScales`) | η εικόνα δημοσίευσης βγήκε με μέθοδο PDF ≥ 3 | μηδέν — έρχεται με το έγγραφο |
 * | `GET /api/files/{id}/measurement-scale` | εφεδρεία: manifest παλιότερο ή ανύπαρκτο (θεατής γραφείου) | ανάλυση PDF στον διακομιστή |
 *
 * 🏆 Πρότυπο **derivative manifest** (Autodesk APS · Box Representations): ό,τι ο διακομιστής έμαθε αναλύοντας τα bytes
 *   **μία** φορά, κάθεται δίπλα στο παράγωγο — κανείς δεν ξανανοίγει το PDF για να μάθει το μέγεθος της σελίδας.
 * 🔒 Ό,τι διαβάζεται από σύρμα ή έγγραφο **ξανακρίνεται** εδώ — η εμπιστοσύνη δεν δανείζεται.
 *
 * **Layering**: leaf — κανένα `server-only`, καμία εξάρτηση. Το εισάγουν διακομιστής και πελάτης.
 */

/** Μία κλίμακα που βρέθηκε μέσα στη σελίδα. */
export interface EmbeddedPdfScale {
  /** Η ετικέτα του παραγωγού (`/R`), αυτούσια — π.χ. «1:100», «1/4 in = 1 ft». */
  readonly label: string;
  /** Μέτρα πραγματικού κόσμου ανά τυπογραφικό σημείο της σελίδας. */
  readonly metresPerPoint: number;
  /** Πόσο από τη σελίδα καλύπτει το viewport (0–1) — το μεγαλύτερο είναι σχεδόν πάντα το σχέδιο, όχι η πινακίδα. */
  readonly areaFraction: number;
}

export interface PdfMeasureFacts {
  /** Το πλάτος/ύψος της σελίδας **όπως αποδίδεται** (μετά την περιστροφή), σε pt. */
  readonly pageWidthPt: number;
  readonly pageHeightPt: number;
  /** Ταξινομημένες: η μεγαλύτερη περιοχή πρώτη. Κενό ⇒ το PDF δεν δηλώνει κλίμακα. */
  readonly embedded: readonly EmbeddedPdfScale[];
}

/** Το μέγεθος της σελίδας όπως γράφεται στο manifest της εικόνας δημοσίευσης. */
export interface PdfPageSizePt {
  readonly width: number;
  readonly height: number;
}

/** Τα πεδία που προσθέτει το PDF στο manifest `publishRaster` (ADR-922 §3.13, μέθοδος PDF 3). */
export interface PublishRasterPdfFacts {
  readonly pageSizePt: PdfPageSizePt;
  /** Απόν ⇒ το PDF δεν δηλώνει κλίμακα (το Firestore δεν χρειάζεται κενό πίνακα για να το πει). */
  readonly embeddedScales?: readonly EmbeddedPdfScale[];
}

/** Μέγιστο μήκος ετικέτας — ετικέτα παραγωγού δεν είναι κείμενο· ό,τι περισσεύει είναι θόρυβος. */
export const EMBEDDED_SCALE_LABEL_MAX = 120;

const positive = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

const recordOf = (raw: unknown): Record<string, unknown> | null =>
  raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;

function readEmbeddedScale(raw: unknown): EmbeddedPdfScale | null {
  const item = recordOf(raw);
  if (item === null || !positive(item.metresPerPoint)) return null;
  const area = typeof item.areaFraction === 'number' && Number.isFinite(item.areaFraction) ? item.areaFraction : 0;
  return {
    label: typeof item.label === 'string' ? item.label.slice(0, EMBEDDED_SCALE_LABEL_MAX) : '',
    metresPerPoint: item.metresPerPoint,
    areaFraction: Math.min(1, Math.max(0, area)),
  };
}

function readEmbeddedScales(raw: unknown): readonly EmbeddedPdfScale[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(readEmbeddedScale).filter((item): item is EmbeddedPdfScale => item !== null);
}

/** **Από το σύρμα** (απάντηση του GET) — `null` όταν το σχήμα δεν στέκει. */
export function pdfMeasureFactsFromWire(raw: unknown): PdfMeasureFacts | null {
  const facts = recordOf(raw);
  if (facts === null || !positive(facts.pageWidthPt) || !positive(facts.pageHeightPt)) return null;
  return { pageWidthPt: facts.pageWidthPt, pageHeightPt: facts.pageHeightPt, embedded: readEmbeddedScales(facts.embedded) };
}

/**
 * **Από το manifest μιας ΕΤΟΙΜΗΣ εικόνας δημοσίευσης** — `null` όταν δεν είναι έτοιμη ή βγήκε πριν από τη μέθοδο PDF 3
 * (τότε ο καλών πέφτει στην εφεδρεία του GET).
 */
export function pdfMeasureFactsOfPublishRaster(raw: unknown): PdfMeasureFacts | null {
  const state = recordOf(raw);
  if (state === null || state.status !== 'ready') return null;
  const size = recordOf(state.pageSizePt);
  if (size === null || !positive(size.width) || !positive(size.height)) return null;
  return { pageWidthPt: size.width, pageHeightPt: size.height, embedded: readEmbeddedScales(state.embeddedScales) };
}

/** **Προς το manifest** — ο γραφέας της εικόνας δημοσίευσης· ποτέ `undefined` μέσα στο αντικείμενο (Admin SDK). */
export function publishRasterPdfFactsOf(facts: PdfMeasureFacts): PublishRasterPdfFacts {
  return {
    pageSizePt: { width: facts.pageWidthPt, height: facts.pageHeightPt },
    ...(facts.embedded.length > 0 ? { embeddedScales: facts.embedded } : {}),
  };
}
