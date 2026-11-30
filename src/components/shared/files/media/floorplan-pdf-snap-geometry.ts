/**
 * @fileoverview **Η γεωμετρία έλξεων μιας ανοιχτής σελίδας PDF του gallery** — τα διανύσματα της σελίδας ως οντότητες της ΙΔΙΑΣ
 *   μηχανής έλξεων με το DXF (`ProSnapEngineV2`), σε px κόσμου.
 * @related ./floorplan-pdf-page-source (`FloorplanPdfPage.readSnapGeometry`, ο κάτοχος) · ./measure-snap-bridge (καταναλωτής) ·
 *   subapps/dxf-viewer/pdf-background/services/pdf-vector-content (ADR-941, ο ΕΝΑΣ αναγνώστης διανυσμάτων) ·
 *   …/pdf-native-resolution (`nativeImageScale`, ο ΕΝΑΣ κανόνας «σάρωση ή CAD», ADR-929 Δ7 Γ)
 * @module components/shared/files/media/floorplan-pdf-snap-geometry
 *
 * 🔑 **Καμία δεύτερη ανάγνωση εντολών.** Τα διανύσματα έρχονται από το `readVectorContent`, η απόφαση «σάρωση» από το
 *   `nativeImageScale` — ο ίδιος κανόνας με το `pdfPageMedium` του editor. Το operator list το κρατά ήδη το pdf.js ανά σελίδα,
 *   άρα η δεύτερη `getOperatorList()` δεν ξαναδιαβάζει το αρχείο.
 * 🔑 **Μονάδες κατά κατασκευή.** Κλίμακα ανάγνωσης = `PDF_WORLD_SCALE` (≡ `lib/pdf/pdf-world-scale`) ⇒ pixel εικόνας του gallery
 *   (με την περιστροφή της σελίδας), και μετά **στον κόσμο της επικάλυψης** (`rectBoundsToScene`: Y πάνω) μέσω του ΕΝΟΣ
 *   `imagePixelToRasterScene` — μηδέν μετατροπή στον καταναλωτή. ⚠️ 2026-11-30: χωρίς αυτό η γεωμετρία ήταν καθρεφτισμένη
 *   κάθετα (μετρημένο ζωντανά: ο κέρσορας ανεβαίνει ⇒ το Y του κόσμου ΜΕΓΑΛΩΝΕΙ) — καμία έλξη πάνω στις γραμμές.
 * 🔑 **Πολυγραμμές, όχι κομμένα τμήματα**: η μηχανή δίνει άκρα / μέσα / τομές / «πάνω στη γραμμή» / κάθετη ανά τμήμα πολυγραμμής,
 *   με ένα αντικείμενο ανά διαδρομή του PDF αντί για ένα ανά τμήμα.
 * ⚠️ Οι οντότητες είναι **εφήμερες** (μόνο έλξεις, ποτέ αποθήκευση): ids τοπικά της σελίδας, ένα σταθερό επίπεδο.
 */

import { createModuleLogger } from '@/lib/telemetry';
import {
  readVectorContent, type PdfVectorPolyline, type PdfVectorText,
} from '@/subapps/dxf-viewer/pdf-background/services/pdf-vector-content';
import { nativeImageScale } from '@/subapps/dxf-viewer/pdf-background/services/pdf-native-resolution';
import type { Entity } from '@/subapps/dxf-viewer/snapping/extended-types';
import { imagePixelToRasterScene } from '@/lib/dxf-scene/scene-fit-transform';

const logger = createModuleLogger('floorplan-pdf-snap-geometry');

type VectorPage = Parameters<typeof readVectorContent>[0];

/**
 * Ό,τι χρειάζεται από μια σελίδα του pdf.js — **μόνο** ό,τι ζητούν οι δύο αναγνώστες + το μέγεθος της σελίδας. Το
 * `PdfPageProxy` το ικανοποιεί δομικά· ένα test το φτιάχνει σε τρεις γραμμές, χωρίς render/streams/casts.
 */
export interface PdfSnapGeometryPage extends VectorPage {
  getViewport(options: { scale: number }): ReturnType<VectorPage['getViewport']> & { readonly width: number; readonly height: number };
}

/** Οι κωδικοί εντολών που ζητούν ο αναγνώστης διανυσμάτων ΚΑΙ ο κανόνας «σάρωση;» (`pdfjs.OPS` τους έχει όλους). */
export type PdfSnapGeometryOps = Parameters<typeof readVectorContent>[1] & Parameters<typeof nativeImageScale>[1];

/** Το επίπεδο των εφήμερων οντοτήτων έλξης — δεν υπάρχει σε κανένα σχέδιο, δεν αποθηκεύεται. */
export const PDF_SNAP_LAYER_ID = 'lyr_pdf-snap-geometry';

export type PdfSnapGeometry =
  | {
    readonly medium: 'vector';
    /** Οι διαδρομές με πινελιά της σελίδας, ως `polyline` στον κόσμο της επικάλυψης (Y πάνω). */
    readonly entities: readonly Entity[];
    /** Τα κείμενα της σελίδας στον κόσμο της επικάλυψης (Y πάνω) — υποψήφιες τυπωμένες διαστάσεις για τη βαθμονόμηση. */
    readonly texts: readonly PdfVectorText[];
  }
  /** Σάρωση: τα διανύσματα της σελίδας δεν είναι το σχέδιο (ADR-929 Δ7 Γ) — οι έλξεις έρχονται από την αναγνώριση. */
  | { readonly medium: 'raster' };

type ImagePoint = readonly [number, number];

/** Σημείο pixel εικόνας → σημείο κόσμου της επικάλυψης, για σελίδα ύψους `height` px κόσμου. */
const toScene = ([x, y]: ImagePoint, height: number) => imagePixelToRasterScene({ x, y }, height);

/** Μία διαδρομή του PDF → μία πολυγραμμή της μηχανής (ή `null` όταν δεν έχει τμήμα). */
function toEntity(polyline: PdfVectorPolyline, index: number, height: number): Entity | null {
  if (polyline.points.length < 2) return null;
  return {
    id: `pdfsnap_${index}`,
    type: 'polyline',
    layerId: PDF_SNAP_LAYER_ID,
    vertices: polyline.points.map((point) => toScene(point, height)),
    closed: polyline.closed,
  };
}

/** Ένα κείμενο του PDF με όλα του τα σημεία στον κόσμο της επικάλυψης (ίδιο σχήμα `[x, y]`). */
function textToScene(text: PdfVectorText, height: number): PdfVectorText {
  const point = (p: ImagePoint): ImagePoint => { const { x, y } = toScene(p, height); return [x, y]; };
  return { ...text, origin: point(text.origin), along: point(text.along), up: point(text.up), end: point(text.end) };
}

/**
 * Η γεωμετρία έλξεων της `page`, σε κλίμακα `worldScale` px/pt. Απόρριψη μόνο όταν το pdf.js αποτύχει να διαβάσει τη σελίδα —
 * ο καλών τη μεταφράζει σε «χωρίς έλξεις», ποτέ σε σφάλμα οθόνης.
 */
export async function readPdfSnapGeometry(
  page: PdfSnapGeometryPage, pdfjs: { readonly OPS: PdfSnapGeometryOps }, worldScale: number,
): Promise<PdfSnapGeometry> {
  const started = performance.now();
  const unit = page.getViewport({ scale: 1 });
  if (nativeImageScale(await page.getOperatorList(), pdfjs.OPS, unit.width * unit.height) !== null) {
    return { medium: 'raster' };
  }
  const content = await readVectorContent(page, pdfjs.OPS, worldScale);
  const height = unit.height * worldScale; // ≡ `worldSize.height` του κατόχου: το `max.y` του `rectBoundsToScene`
  const entities = content.polylines.flatMap((polyline, i) => toEntity(polyline, i, height) ?? []);
  const texts = content.texts.map((text) => textToScene(text, height));
  logger.info('PDF snap geometry', {
    polylines: entities.length,
    vertices: entities.reduce((n, e) => n + ('vertices' in e && Array.isArray(e.vertices) ? e.vertices.length : 0), 0),
    texts: texts.length,
    ms: Math.round(performance.now() - started),
  });
  return { medium: 'vector', entities, texts };
}
