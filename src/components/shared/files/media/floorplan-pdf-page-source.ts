/**
 * @fileoverview **Η σελίδα 1 ενός PDF κάτοψης, ανοιχτή για απόδοση στο gallery** — βάση ολόκληρης σελίδας + περιοχές λεπτομέρειας.
 * @related ./floorplan-pdf-renderer (`openFloorplanPdfPage`, ο ΕΝΑΣ τρόπος ανοίγματος) · lib/pdf/pdf-pixel-budget (όρια pixel ·
 *   περιοχή λεπτομέρειας) · components/file-manager/pdf-canvas-config (`loadPdfJs`, ο ΕΝΑΣ φορτωτής, ίδιος worker) ·
 *   lib/drawing-layers/pdf-optional-content-layers (τα OCG ως επίπεδα σχεδίου)
 * @module components/shared/files/media/floorplan-pdf-page-source
 *
 * 🔑 **Κανένα PNG.** Ο καμβάς που ζωγράφισε το pdf.js είναι ήδη πηγή για `drawImage`· η παλιά διαδρομή (`toDataURL` →
 *   νέα αποκωδικοποίηση) κόστιζε 3,1–3,8 s main thread σε τοπογραφικό 31,6 MP (μετρημένο 2026-11-30).
 * 🔑 **Δικό του έγγραφο.** Όχι ο singleton `PdfRenderer` του editor (κλείνει το προηγούμενο έγγραφο σε κάθε φόρτωση)· ο κάτοχος
 *   (`useFloorplanPdfLoader`) καλεί `destroy()` σε αλλαγή αρχείου / unmount.
 * 🔑 **Κόσμος αμετάβλητος.** `worldSize` = η σελίδα σε `PDF_WORLD_SCALE` px/pt — ο ίδιος χώρος στον οποίο ο editor αποθηκεύει
 *   πολύγωνα· η ανάλυση της βάσης/λεπτομέρειας είναι **χωριστή** από αυτόν.
 * 🔑 **ΕΝΑ config ορατότητας επιπέδων (OCG) ανά σελίδα**, δοσμένο σε ΚΑΘΕ απόδοση (βάση · λεπτομέρεια). Το pdf.js φτιάχνει νέο
 *   config σε κάθε `getOptionalContentConfig()`, και το `render()` χωρίς config φτιάχνει δικό του με την προεπιλογή — τότε η
 *   επιλογή του χρήστη θα χανόταν σιωπηλά (μετρημένο στο 4.5.136). Κάθε καμβάς γράφει **με ποια ορατότητα** ζωγραφίστηκε
 *   (`revision` = `getHash()` του pdf.js), ώστε κανείς να μην κρατά καρέ παλιάς ορατότητας ως «ισχύον».
 */

import type { PageViewport } from 'pdfjs-dist';

import {
  loadPdfJs, type PdfDocProxy, type PdfjsLib, type PdfPageProxy,
} from '@/components/file-manager/pdf-canvas-config';
import { scaleWithinPixels, type WorldRect } from '@/lib/pdf/pdf-pixel-budget';
import { PDF_PLAN_PX_PER_PT } from '@/lib/pdf/pdf-world-scale';
import type { DrawingLayerNode, HiddenLayerKeys } from '@/lib/drawing-layers/drawing-layer-model';
import {
  applyPdfHiddenLayers, isPdfContentVisible, pdfDocumentHiddenKeys, pdfLayerTree, type PdfOptionalContentSource,
} from '@/lib/drawing-layers/pdf-optional-content-layers';
import type { PdfOptionalContentTag } from '@/services/pdf/pdf-path-walker';

import { readPdfSnapGeometry, type PdfSnapGeometry } from './floorplan-pdf-snap-geometry';

/** Px κόσμου ανά pt PDF — η σύμβαση συντεταγμένων κάτοψης PDF (editor ≡ gallery), ποτέ η ανάλυση απόδοσης. */
export const PDF_WORLD_SCALE = PDF_PLAN_PX_PER_PT;

/** Ένα ζωγραφισμένο κομμάτι της σελίδας: ο καμβάς του και το ορθογώνιο κόσμου που καλύπτει. */
export interface PdfRasterTile {
  readonly canvas: HTMLCanvasElement;
  readonly rect: WorldRect;
  /** Pixel καμβά ανά px κόσμου. */
  readonly resolution: number;
  /** Η ορατότητα επιπέδων με την οποία ζωγραφίστηκε (`FloorplanPdfPage.visibilityRevision()` εκείνη τη στιγμή). */
  readonly revision: string;
}

/** Τα επίπεδα (OCG) της σελίδας, όπως τα δηλώνει το ίδιο το έγγραφο. */
export interface FloorplanPdfLayers {
  /** Το δέντρο του `/Order` — ποτέ κενό (σελίδα χωρίς OCG ⇒ `layers: null`). */
  readonly tree: readonly DrawingLayerNode[];
  /** Ό,τι το έγγραφο ανοίγει κρυφό (`/D /OFF`) — η «κατάσταση εγγράφου» της επαναφοράς (Acrobat). */
  readonly documentHidden: HiddenLayerKeys;
}

export interface FloorplanPdfPage {
  readonly worldSize: { readonly width: number; readonly height: number };
  /** Τα επίπεδα του εγγράφου — `null` όταν δεν έχει (ή όταν το pdf.js δεν διάβασε το config). */
  readonly layers: FloorplanPdfLayers | null;
  /**
   * Ποια επίπεδα κρύβονται από εδώ και πέρα, σε ΚΑΘΕ απόδοση· `null` = όπως τα ανοίγει το έγγραφο (ΟΧΙ «όλα ορατά»: ένα
   * `/D /OFF` μένει κρυφό). `true` ⇔ άλλαξε η ορατότητα (ίδιο hash ⇒ καμία νέα απόδοση).
   */
  setHiddenLayers(hidden: HiddenLayerKeys | null): boolean;
  /** Η τρέχουσα ορατότητα (hash του pdf.js) — `''` όταν η σελίδα δεν έχει config. */
  visibilityRevision(): string;
  /** Φαίνεται με την τρέχουσα ορατότητα ένα κομμάτι με αυτή τη στοίβα `/OC`; (ο ΙΔΙΟΣ κριτής με τον καμβά του pdf.js) */
  isContentVisible(oc: readonly PdfOptionalContentTag[] | null | undefined): boolean;
  /** Ολόκληρη η σελίδα, εντός `maxPixels`· απόρριψη με `AbortError` όταν ακυρωθεί. */
  renderBase(maxPixels: number, signal?: AbortSignal): Promise<PdfRasterTile>;
  /** Μόνο η `rect` σε `resolution` px/px κόσμου· απόρριψη με `AbortError` όταν ακυρωθεί. */
  renderRegion(rect: WorldRect, resolution: number, signal: AbortSignal): Promise<PdfRasterTile>;
  /** Η γεωμετρία έλξεων της σελίδας σε px κόσμου — μία ανάγνωση ανά σελίδα (ADR-340 · ADR-941); `null` όταν δεν διαβάστηκε. */
  readSnapGeometry(): Promise<PdfSnapGeometry | null>;
  destroy(): Promise<void>;
}

function abortError(): DOMException {
  return new DOMException('PDF region render aborted', 'AbortError');
}

/** Αποδέσμευση της μνήμης ενός καμβά αμέσως, όχι στον επόμενο GC. */
export function releaseTile(tile: PdfRasterTile | null): void {
  if (!tile) return;
  tile.canvas.width = 0;
  tile.canvas.height = 0;
}

/** Η ορατότητα επιπέδων της σελίδας: το ΕΝΑ config και η υπόσχεση που δίνεται σε κάθε `render`. */
interface PageVisibility {
  readonly config: PdfOptionalContentSource | null;
  readonly promise: Promise<PdfOptionalContentSource> | undefined;
}

const revisionOf = (visibility: PageVisibility): string => visibility.config?.getHash() ?? '';

async function paint(
  page: PdfPageProxy, visibility: PageVisibility, rect: WorldRect, resolution: number, signal: AbortSignal | null,
): Promise<PdfRasterTile> {
  if (signal?.aborted) throw abortError();
  const revision = revisionOf(visibility);
  const viewport: PageViewport = page.getViewport({ scale: resolution * PDF_WORLD_SCALE });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(rect.width * resolution));
  canvas.height = Math.max(1, Math.ceil(rect.height * resolution));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  const task = page.render({
    canvasContext: ctx, viewport, transform: [1, 0, 0, 1, -rect.x * resolution, -rect.y * resolution],
    optionalContentConfigPromise: visibility.promise,
  });
  const onAbort = () => task.cancel();
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    await task.promise;
  } catch (error) {
    releaseTile({ canvas, rect, resolution, revision });
    throw signal?.aborted ? abortError() : error;
  } finally {
    signal?.removeEventListener('abort', onAbort);
  }
  return { canvas, rect, resolution, revision };
}

/** Μία ανάγνωση γεωμετρίας ανά σελίδα· αποτυχία ⇒ `null` (χωρίς έλξεις), ποτέ σφάλμα οθόνης. */
function snapGeometryOnce(page: PdfPageProxy, pdfjs: PdfjsLib): () => Promise<PdfSnapGeometry | null> {
  let pending: Promise<PdfSnapGeometry | null> | null = null;
  return () => {
    pending ??= readPdfSnapGeometry(page, pdfjs, PDF_WORLD_SCALE).catch(() => null);
    return pending;
  };
}

/**
 * Τα επίπεδα όπως τα δηλώνει το έγγραφο. ⚠️ Διαβάζεται ΠΡΙΝ από οποιοδήποτε `setVisibility`: το `getGroups()[id].visible`
 * δίνει την **τρέχουσα** ορατότητα, όχι του εγγράφου.
 */
function documentLayers(config: PdfOptionalContentSource | null): FloorplanPdfLayers | null {
  const tree = config ? pdfLayerTree(config) : [];
  return config && tree.length > 0 ? { tree, documentHidden: pdfDocumentHiddenKeys(config) } : null;
}

/** Το config του εγγράφου — `null` όταν το pdf.js αποτύχει να το διαβάσει (τότε η σελίδα ζωγραφίζεται με την προεπιλογή). */
async function optionalContentOf(doc: PdfDocProxy): Promise<PdfOptionalContentSource | null> {
  try {
    return await doc.getOptionalContentConfig();
  } catch {
    return null;
  }
}

function pageOf(
  doc: PdfDocProxy, page: PdfPageProxy, pdfjs: PdfjsLib, config: PdfOptionalContentSource | null,
): FloorplanPdfPage {
  const unit = page.getViewport({ scale: 1 });
  const worldSize = { width: unit.width * PDF_WORLD_SCALE, height: unit.height * PDF_WORLD_SCALE };
  const whole: WorldRect = { x: 0, y: 0, ...worldSize };
  const visibility: PageVisibility = { config, promise: config ? Promise.resolve(config) : undefined };
  const layers = documentLayers(config);
  return {
    worldSize,
    layers,
    setHiddenLayers: (hidden) => (config && layers ? applyPdfHiddenLayers(config, hidden ?? layers.documentHidden) : false),
    visibilityRevision: () => revisionOf(visibility),
    isContentVisible: (oc) => !config || isPdfContentVisible(config, oc),
    renderBase: (maxPixels, signal) => {
      const ptScale = scaleWithinPixels(PDF_WORLD_SCALE, unit.width, unit.height, maxPixels);
      return paint(page, visibility, whole, ptScale / PDF_WORLD_SCALE, signal ?? null);
    },
    renderRegion: (rect, resolution, signal) => paint(page, visibility, rect, resolution, signal),
    readSnapGeometry: snapGeometryOnce(page, pdfjs),
    destroy: () => doc.destroy(),
  };
}

/** Η σελίδα 1 των `bytes`, ανοιχτή — ή `null` όταν το pdf.js δεν ανοίγει το αρχείο (χαλασμένο · κρυπτογραφημένο · όχι PDF). */
export async function openPdfPage1(bytes: ArrayBuffer): Promise<FloorplanPdfPage | null> {
  const pdfjs = await loadPdfJs();
  let doc: PdfDocProxy;
  try {
    doc = await pdfjs.getDocument({ data: new Uint8Array(bytes) }).promise;
  } catch {
    return null;
  }
  try {
    return pageOf(doc, await doc.getPage(1), pdfjs, await optionalContentOf(doc));
  } catch {
    await doc.destroy();
    return null;
  }
}
