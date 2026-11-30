/**
 * @fileoverview **ΤΑ ΓΕΓΟΝΟΤΑ ΜΕΤΡΗΣΗΣ ΜΙΑΣ ΣΕΛΙΔΑΣ PDF** — φυσικό μέγεθος και κλίμακα δηλωμένη μέσα στο ίδιο το αρχείο
 * (ADR-340 §3.13 · ADR-897 §3.12).
 * @related lib/files/measurement-scale (τι γίνεται με αυτά) · app/api/files/[fileId]/measurement-scale (η πόρτα)
 * @module services/floorplans/pdf-measure-facts.server
 *
 * 📐 **Μέγεθος σελίδας** (`CropBox`, ό,τι αποδίδει το pdf.js, με την περιστροφή): χωρίς αυτό η «1:100» δεν σημαίνει τίποτα.
 * 🏆 **Ενσωματωμένη κλίμακα — πέρα από τη χειροκίνητη βαθμονόμηση**: AutoCAD, Revit, ArchiCAD και Bluebeam γράφουν στη
 *   σελίδα λεξικά `/VP` (viewport) με `/Measure` (ISO 32000-1 §12.9): λεκτική ετικέτα `/R` («1:100») και συντελεστή `/X[0].C`
 *   από μονάδες χρήστη στη μονάδα `/X[0].U`. Τα διαβάζουμε ⇒ ο άνθρωπος **δεν κάνει τίποτα** όταν το σχέδιο τα ξέρει ήδη.
 * ⚠️ Αμιγής ανάγνωση bytes — κανένα I/O· κάθε αλλοιωμένο λεξικό **παραλείπεται**, ποτέ δεν πετά για ένα viewport.
 * ⚠️ **`pdf-lib` (MIT)** — ήδη εξάρτηση του server (`typst-adapter`, `pdf-seal`).
 * 🔑 Το **σχήμα** ζει στο `lib/files/pdf-page-measure-facts` (ΕΝΑ, για διακομιστή και πελάτη)· εδώ ζει μόνο η ανάγνωση.
 *   Δύο καλούντες: το GET της κλίμακας (εφεδρεία) και ο rasterizer δημοσίευσης, που τα γράφει στο manifest (ADR-922 §3.13).
 */

import 'server-only';

import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFString, PDFHexString, type PDFObject } from 'pdf-lib';

import {
  EMBEDDED_SCALE_LABEL_MAX,
  type EmbeddedPdfScale,
  type PdfMeasureFacts,
} from '@/lib/files/pdf-page-measure-facts';

/** Μέτρα ανά μονάδα, για τις ετικέτες `/U` που γράφουν οι παραγωγοί CAD. Άγνωστη μονάδα ⇒ το viewport αγνοείται. */
const UNIT_METRES: Readonly<Record<string, number>> = {
  mm: 0.001, cm: 0.01, dm: 0.1, m: 1, km: 1000,
  in: 0.0254, '"': 0.0254, inch: 0.0254, inches: 0.0254,
  ft: 0.3048, "'": 0.3048, feet: 0.3048, foot: 0.3048,
  yd: 0.9144, mi: 1609.344,
};

function textOf(object: PDFObject | undefined): string | null {
  if (object instanceof PDFString || object instanceof PDFHexString) return object.decodeText();
  return null;
}

function numberOf(object: PDFObject | undefined): number | null {
  return object instanceof PDFNumber && Number.isFinite(object.asNumber()) ? object.asNumber() : null;
}

function unitMetres(label: string | null): number | null {
  if (label === null) return null;
  return UNIT_METRES[label.trim().toLowerCase().replace(/\.$/, '')] ?? null;
}

/** `/Measure` ⇒ μέτρα ανά μονάδα χρήστη, ή `null` (μη ορθογώνιο σύστημα, άγνωστη μονάδα, μη θετικός συντελεστής). */
function metresPerUserUnit(measure: PDFDict): number | null {
  const subtype = measure.lookup(PDFName.of('Subtype'));
  if (subtype !== undefined && subtype !== PDFName.of('RL')) return null;
  const formats = measure.lookup(PDFName.of('X'));
  const first = formats instanceof PDFArray ? formats.lookup(0) : undefined;
  if (!(first instanceof PDFDict)) return null;
  const factor = numberOf(first.lookup(PDFName.of('C')));
  const unit = unitMetres(textOf(first.lookup(PDFName.of('U'))));
  return factor !== null && factor > 0 && unit !== null ? factor * unit : null;
}

function bboxArea(viewport: PDFDict): number {
  const box = viewport.lookup(PDFName.of('BBox'));
  if (!(box instanceof PDFArray) || box.size() !== 4) return 0;
  const [x1, y1, x2, y2] = [0, 1, 2, 3].map((index) => numberOf(box.lookup(index)) ?? 0);
  return Math.abs((x2 - x1) * (y2 - y1));
}

function embeddedScale(viewport: PDFDict, pageAreaPt: number, userUnit: number): EmbeddedPdfScale | null {
  const measure = viewport.lookup(PDFName.of('Measure'));
  if (!(measure instanceof PDFDict)) return null;
  const perUnit = metresPerUserUnit(measure);
  if (perUnit === null) return null;
  const label = textOf(measure.lookup(PDFName.of('R'))) ?? '';
  const areaFraction = pageAreaPt > 0 ? Math.min(1, bboxArea(viewport) / pageAreaPt) : 0;
  return { label: label.slice(0, EMBEDDED_SCALE_LABEL_MAX), metresPerPoint: perUnit / userUnit, areaFraction };
}

/**
 * **Τα γεγονότα της σελίδας `page` (1-based)**. Κρυπτογραφημένο ή χαλασμένο PDF ⇒ πετά: ο καλών απαντά 422, γιατί χωρίς
 * σελίδα δεν υπάρχει τίποτα να μετρηθεί.
 */
export async function readPdfMeasureFacts(bytes: Uint8Array, page = 1): Promise<PdfMeasureFacts> {
  const document = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const target = document.getPage(page - 1);
  const crop = target.getCropBox();
  const quarterTurn = Math.abs(target.getRotation().angle) % 180 === 90;
  const userUnit = numberOf(target.node.lookup(PDFName.of('UserUnit'))) ?? 1;
  // Το μέγεθος σε pt: οι μονάδες χρήστη × UserUnit (PDF 1.6) — σχεδόν πάντα 1.
  const widthPt = (quarterTurn ? crop.height : crop.width) * userUnit;
  const heightPt = (quarterTurn ? crop.width : crop.height) * userUnit;
  const viewports = target.node.lookup(PDFName.of('VP'));
  const embedded: EmbeddedPdfScale[] = [];
  if (viewports instanceof PDFArray) {
    for (let index = 0; index < viewports.size(); index += 1) {
      const viewport = viewports.lookup(index);
      const scale = viewport instanceof PDFDict ? embeddedScale(viewport, crop.width * crop.height, userUnit) : null;
      if (scale !== null) embedded.push(scale);
    }
  }
  embedded.sort((a, b) => b.areaFraction - a.areaFraction);
  return { pageWidthPt: widthPt, pageHeightPt: heightPt, embedded };
}
