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
 * ⚠️ Οι οντότητες είναι **εφήμερες** (μόνο έλξεις, ποτέ αποθήκευση): ids τοπικά της σελίδας.
 * 🔑 **Κάθε οντότητα ξέρει το επίπεδό της (OCG)**: `layerId` = το επίπεδο που την κατέχει, και η πλήρης στοίβα `/OC` στο
 *   `entityOc` (παράλληλα). Το «φαίνεται;» το κρίνει ο ΙΔΙΟΣ κριτής του pdf.js που κρίνει και τον καμβά
 *   (`FloorplanPdfPage.isContentVisible`), πάνω στην ΗΔΗ διαβασμένη γεωμετρία — καμία νέα ανάγνωση ανά διακόπτη. Οι κρυφές
 *   οντότητες **αφαιρούνται** πριν τη μηχανή (όπως στον editor): σημαία `visible: false` δεν αρκεί, γιατί δεν τη ρωτούν όλες
 *   οι μηχανές (π.χ. η Endpoint).
 */

import { createModuleLogger } from '@/lib/telemetry';
import {
  readVectorContent, type PdfVectorPolyline, type PdfVectorText,
} from '@/subapps/dxf-viewer/pdf-background/services/pdf-vector-content';
import { nativeImageScale } from '@/subapps/dxf-viewer/pdf-background/services/pdf-native-resolution';
import type { Entity } from '@/subapps/dxf-viewer/snapping/extended-types';
import { imagePixelToRasterScene } from '@/lib/dxf-scene/scene-fit-transform';
import { paintedMarkChains, type PdfMarkOperators, type PdfOptionalContentTag } from '@/services/pdf/pdf-path-walker';
import { pdfLayerMarkCounts, pdfOwnerLayerKey } from '@/lib/drawing-layers/pdf-optional-content-layers';

import type { LayerOutlinePath } from './floorplan-layer-highlight';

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
export type PdfSnapGeometryOps = Parameters<typeof readVectorContent>[1] & Parameters<typeof nativeImageScale>[1]
  & PdfMarkOperators;

/** Το επίπεδο των εφήμερων οντοτήτων έλξης **χωρίς** OCG — δεν υπάρχει σε κανένα σχέδιο, δεν αποθηκεύεται. */
export const PDF_SNAP_LAYER_ID = 'lyr_pdf-snap-geometry';

/** Πρόθεμα του `layerId` μιας οντότητας έλξης που ανήκει σε OCG (`pdfocg_<ref>`). */
const PDF_SNAP_LAYER_PREFIX = 'pdfocg_';

/** Το `layerId` μιας οντότητας έλξης: το OCG που την κατέχει, αλλιώς το σταθερό επίπεδο. */
export const pdfSnapLayerIdOf = (layerKey: string | null): string =>
  (layerKey === null ? PDF_SNAP_LAYER_ID : `${PDF_SNAP_LAYER_PREFIX}${layerKey}`);

/** Το αντίστροφο του `pdfSnapLayerIdOf`: το κλειδί OCG μιας οντότητας έλξης — `null` όταν δεν ανήκει σε OCG. */
export const pdfSnapLayerKeyOf = (layerId: string | undefined): string | null =>
  (layerId?.startsWith(PDF_SNAP_LAYER_PREFIX) ? layerId.slice(PDF_SNAP_LAYER_PREFIX.length) : null);

type OcChain = readonly PdfOptionalContentTag[] | undefined;

export type PdfSnapGeometry =
  | {
    readonly medium: 'vector';
    /** Οι διαδρομές με πινελιά της σελίδας, ως `polyline` στον κόσμο της επικάλυψης (Y πάνω). */
    readonly entities: readonly Entity[];
    /** Η στοίβα `/OC` κάθε οντότητας (ίδια σειρά με το `entities`). */
    readonly entityOc: readonly OcChain[];
    /** Τα κείμενα της σελίδας στον κόσμο της επικάλυψης (Y πάνω) — υποψήφιες τυπωμένες διαστάσεις για τη βαθμονόμηση. */
    readonly texts: readonly PdfVectorText[];
    /** Πόσα σημάδια (πινελιά · γέμισμα · κείμενο · εικόνα · σκίαση) κατέχει κάθε επίπεδο — η απάντηση στο «κενό;». */
    readonly layerMarks: ReadonlyMap<string, number>;
  }
  /** Σάρωση: τα διανύσματα της σελίδας δεν είναι το σχέδιο (ADR-929 Δ7 Γ) — οι έλξεις έρχονται από την αναγνώριση. */
  | { readonly medium: 'raster'; readonly layerMarks: ReadonlyMap<string, number> };

type ImagePoint = readonly [number, number];

/** Σημείο pixel εικόνας → σημείο κόσμου της επικάλυψης, για σελίδα ύψους `height` px κόσμου. */
const toScene = ([x, y]: ImagePoint, height: number) => imagePixelToRasterScene({ x, y }, height);

/** Μία διαδρομή του PDF → μία πολυγραμμή της μηχανής (ή `null` όταν δεν έχει τμήμα). */
function toEntity(polyline: PdfVectorPolyline, index: number, height: number): Entity | null {
  if (polyline.points.length < 2) return null;
  return {
    id: `pdfsnap_${index}`,
    type: 'polyline',
    layerId: pdfSnapLayerIdOf(pdfOwnerLayerKey(polyline.oc)),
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
  const operators = await page.getOperatorList();
  const layerMarks = pdfLayerMarkCounts(paintedMarkChains(pdfjs.OPS, operators.fnArray, operators.argsArray));
  if (nativeImageScale(operators, pdfjs.OPS, unit.width * unit.height) !== null) {
    return { medium: 'raster', layerMarks };
  }
  const content = await readVectorContent(page, pdfjs.OPS, worldScale);
  const height = unit.height * worldScale; // ≡ `worldSize.height` του κατόχου: το `max.y` του `rectBoundsToScene`
  const entities: Entity[] = [];
  const entityOc: OcChain[] = [];
  content.polylines.forEach((polyline, i) => {
    const entity = toEntity(polyline, i, height);
    if (entity) { entities.push(entity); entityOc.push(polyline.oc); }
  });
  const texts = content.texts.map((text) => textToScene(text, height));
  logger.info('PDF snap geometry', {
    polylines: entities.length,
    vertices: entities.reduce((n, e) => n + ('vertices' in e && Array.isArray(e.vertices) ? e.vertices.length : 0), 0),
    texts: texts.length,
    ms: Math.round(performance.now() - started),
  });
  return { medium: 'vector', entities, entityOc, texts, layerMarks };
}

type VectorGeometry = Extract<PdfSnapGeometry, { readonly medium: 'vector' }>;

/** Ό,τι φαίνεται τώρα — οντότητες και κείμενα. Όλα ορατά ⇒ οι ΙΔΙΟΙ πίνακες (σταθερή ταυτότητα: η μηχανή δεν ξαναχτίζεται). */
export function visiblePdfSnapContent(
  geometry: VectorGeometry, isVisible: (oc: readonly PdfOptionalContentTag[] | null | undefined) => boolean,
): { readonly entities: readonly Entity[]; readonly texts: readonly PdfVectorText[] } {
  const entities = geometry.entities.filter((_, i) => isVisible(geometry.entityOc[i]));
  const texts = geometry.texts.filter((text) => isVisible(text.oc));
  return {
    entities: entities.length === geometry.entities.length ? geometry.entities : entities,
    texts: texts.length === geometry.texts.length ? geometry.texts : texts,
  };
}

/** Οι τέσσερις γωνίες του πλαισίου ενός κειμένου (γραμμή βάσης × ύψος χαρακτήρα), στον κόσμο του κειμένου. */
function textQuad(text: PdfVectorText): LayerOutlinePath {
  const [ox, oy] = text.origin;
  const [ex, ey] = text.end;
  const ux = text.up[0] - ox;
  const uy = text.up[1] - oy;
  const points = [{ x: ox, y: oy }, { x: ex, y: ey }, { x: ex + ux, y: ey + uy }, { x: ox + ux, y: oy + uy }];
  return { points, closed: true };
}

/**
 * Το περιεχόμενο των επιπέδων `keys` ως περίγραμμα (διαδρομές + πλαίσια κειμένων), για τον τονισμό του hover — από την
 * ΗΔΗ διαβασμένη γεωμετρία. Ορατά ή κρυφά: ο τονισμός απαντά «τι έχει μέσα;», όχι «τι φαίνεται;».
 */
export function pdfLayerOutline(geometry: VectorGeometry, keys: ReadonlySet<string>): readonly LayerOutlinePath[] {
  const paths: LayerOutlinePath[] = [];
  geometry.entities.forEach((entity, i) => {
    const key = pdfOwnerLayerKey(geometry.entityOc[i]);
    if (key === null || !keys.has(key) || entity.type !== 'polyline') return;
    paths.push({ points: entity.vertices, closed: entity.closed === true });
  });
  for (const text of geometry.texts) {
    const key = pdfOwnerLayerKey(text.oc);
    if (key !== null && keys.has(key)) paths.push(textQuad(text));
  }
  return paths;
}
