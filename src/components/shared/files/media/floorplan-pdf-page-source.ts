/**
 * @fileoverview **Η σελίδα 1 ενός PDF κάτοψης, ανοιχτή για απόδοση στο gallery** — βάση ολόκληρης σελίδας + περιοχές λεπτομέρειας.
 * @related ./floorplan-pdf-renderer (`openFloorplanPdfPage`, ο ΕΝΑΣ τρόπος ανοίγματος) · lib/pdf/pdf-pixel-budget (όρια pixel ·
 *   περιοχή λεπτομέρειας) · components/file-manager/pdf-canvas-config (`loadPdfJs`, ο ΕΝΑΣ φορτωτής, ίδιος worker)
 * @module components/shared/files/media/floorplan-pdf-page-source
 *
 * 🔑 **Κανένα PNG.** Ο καμβάς που ζωγράφισε το pdf.js είναι ήδη πηγή για `drawImage`· η παλιά διαδρομή (`toDataURL` →
 *   νέα αποκωδικοποίηση) κόστιζε 3,1–3,8 s main thread σε τοπογραφικό 31,6 MP (μετρημένο 2026-11-30).
 * 🔑 **Δικό του έγγραφο.** Όχι ο singleton `PdfRenderer` του editor (κλείνει το προηγούμενο έγγραφο σε κάθε φόρτωση)· ο κάτοχος
 *   (`useFloorplanPdfLoader`) καλεί `destroy()` σε αλλαγή αρχείου / unmount.
 * 🔑 **Κόσμος αμετάβλητος.** `worldSize` = η σελίδα σε `PDF_WORLD_SCALE` px/pt — ο ίδιος χώρος στον οποίο ο editor αποθηκεύει
 *   πολύγωνα· η ανάλυση της βάσης/λεπτομέρειας είναι **χωριστή** από αυτόν.
 */

import type { PageViewport } from 'pdfjs-dist';

import {
  loadPdfJs, type PdfDocProxy, type PdfjsLib, type PdfPageProxy,
} from '@/components/file-manager/pdf-canvas-config';
import { scaleWithinPixels, type WorldRect } from '@/lib/pdf/pdf-pixel-budget';
import { PDF_PLAN_PX_PER_PT } from '@/lib/pdf/pdf-world-scale';

import { readPdfSnapGeometry, type PdfSnapGeometry } from './floorplan-pdf-snap-geometry';

/** Px κόσμου ανά pt PDF — η σύμβαση συντεταγμένων κάτοψης PDF (editor ≡ gallery), ποτέ η ανάλυση απόδοσης. */
export const PDF_WORLD_SCALE = PDF_PLAN_PX_PER_PT;

/** Ένα ζωγραφισμένο κομμάτι της σελίδας: ο καμβάς του και το ορθογώνιο κόσμου που καλύπτει. */
export interface PdfRasterTile {
  readonly canvas: HTMLCanvasElement;
  readonly rect: WorldRect;
  /** Pixel καμβά ανά px κόσμου. */
  readonly resolution: number;
}

export interface FloorplanPdfPage {
  readonly worldSize: { readonly width: number; readonly height: number };
  /** Ολόκληρη η σελίδα, εντός `maxPixels`. */
  renderBase(maxPixels: number): Promise<PdfRasterTile>;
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

async function paint(
  page: PdfPageProxy, rect: WorldRect, resolution: number, signal: AbortSignal | null,
): Promise<PdfRasterTile> {
  if (signal?.aborted) throw abortError();
  const viewport: PageViewport = page.getViewport({ scale: resolution * PDF_WORLD_SCALE });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(rect.width * resolution));
  canvas.height = Math.max(1, Math.ceil(rect.height * resolution));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  const task = page.render({
    canvasContext: ctx, viewport, transform: [1, 0, 0, 1, -rect.x * resolution, -rect.y * resolution],
  });
  const onAbort = () => task.cancel();
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    await task.promise;
  } catch (error) {
    releaseTile({ canvas, rect, resolution });
    throw signal?.aborted ? abortError() : error;
  } finally {
    signal?.removeEventListener('abort', onAbort);
  }
  return { canvas, rect, resolution };
}

/** Μία ανάγνωση γεωμετρίας ανά σελίδα· αποτυχία ⇒ `null` (χωρίς έλξεις), ποτέ σφάλμα οθόνης. */
function snapGeometryOnce(page: PdfPageProxy, pdfjs: PdfjsLib): () => Promise<PdfSnapGeometry | null> {
  let pending: Promise<PdfSnapGeometry | null> | null = null;
  return () => {
    pending ??= readPdfSnapGeometry(page, pdfjs, PDF_WORLD_SCALE).catch(() => null);
    return pending;
  };
}

function pageOf(doc: PdfDocProxy, page: PdfPageProxy, pdfjs: PdfjsLib): FloorplanPdfPage {
  const unit = page.getViewport({ scale: 1 });
  const worldSize = { width: unit.width * PDF_WORLD_SCALE, height: unit.height * PDF_WORLD_SCALE };
  const whole: WorldRect = { x: 0, y: 0, ...worldSize };
  return {
    worldSize,
    renderBase: (maxPixels) => {
      const ptScale = scaleWithinPixels(PDF_WORLD_SCALE, unit.width, unit.height, maxPixels);
      return paint(page, whole, ptScale / PDF_WORLD_SCALE, null);
    },
    renderRegion: (rect, resolution, signal) => paint(page, rect, resolution, signal),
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
    return pageOf(doc, await doc.getPage(1), pdfjs);
  } catch {
    await doc.destroy();
    return null;
  }
}
