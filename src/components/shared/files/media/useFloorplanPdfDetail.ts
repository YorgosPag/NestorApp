/**
 * @fileoverview **Στρώση λεπτομέρειας της κάτοψης PDF** — στο βαθύ ζουμ, μόνο η ορατή περιοχή, καθαρή (ADR-340).
 * @related ./useFloorplanPdfLoader (η ανοιχτή σελίδα + η βάση) · lib/pdf/pdf-pixel-budget (`detailRegionOf`) ·
 *   ./floorplan-pdf-overlay-renderer (ζωγραφίζει βάση → λεπτομέρεια → πολύγωνα) · file-manager/pdf-canvas-config (`PDF_RENDER_SETTLE_MS`)
 * @module components/shared/files/media/useFloorplanPdfDetail
 *
 * 🔑 **Πρακτική pdf.js viewer (PR #19128, «detail view»)**: η βάση καλύπτει ολόκληρη τη σελίδα σε φραγμένη ανάλυση· όταν η
 *   οθόνη ζητά περισσότερα pixel, **αφού ηρεμήσει** το ζουμ/pan, αποδίδεται μόνο το ορατό (+περιθώριο). Στη διάρκεια της
 *   κίνησης τεντώνεται ό,τι υπάρχει — καμία απόδοση ανά frame.
 * 🔑 **Ένας καμβάς ανά viewport**, αποδεσμεύεται **αφού** δεσμευτεί στην οθόνη αυτό που τον αντικαθιστά (νέα λεπτομέρεια · η βάση
 *   όταν αρκεί ξανά · άλλη σελίδα) και στο unmount — ποτέ πριν, αλλιώς ένα καρέ μένει χωρίς λεπτομέρεια.
 * 🔑 **Ακύρωση**: νέο ζουμ ακυρώνει την απόδοση που τρέχει (`RenderTask.cancel`) — ποτέ δύο ταυτόχρονα ανά καμβά.
 * 🔑 **Ορατότητα επιπέδων**: λεπτομέρεια ζωγραφισμένη με ΑΛΛΗ ορατότητα (`tile.revision`) δεν «εξυπηρετεί» ποτέ — ξαναζωγραφίζεται
 *   μόλις ηρεμήσει η αλλαγή, ενώ μέχρι τότε μένει η παλιά στην οθόνη (ίδιος κανόνας με τη βάση: ποτέ κενό καρέ).
 */

import { useEffect, useRef, useState, type RefObject } from 'react';

import type { PanOffset } from '@/hooks/useZoomPan';
import { createModuleLogger } from '@/lib/telemetry';
import { PDF_RENDER_SETTLE_MS } from '@/components/file-manager/pdf-canvas-config';
import { detailRegionOf, type DetailRegion, type WorldRect } from '@/lib/pdf/pdf-pixel-budget';
import { computeFitTransform, rectBoundsToScene } from '@/components/shared/files/media/overlay-polygon-renderer';
import { FLOORPLAN_PDF_RASTER_BUDGET } from '@/components/shared/files/media/floorplan-gallery-config';
import { releaseTile, type FloorplanPdfPage, type PdfRasterTile } from '@/components/shared/files/media/floorplan-pdf-page-source';
import type { RasterDetailLayer } from '@/components/shared/files/media/floorplan-pdf-overlay-renderer';

const logger = createModuleLogger('useFloorplanPdfDetail');

export interface FloorplanPdfDetailParams {
  readonly canvasRef: RefObject<HTMLCanvasElement>;
  readonly enabled: boolean;
  readonly page: FloorplanPdfPage | null;
  readonly baseResolution: number;
  /** Η ορατότητα επιπέδων που ισχύει τώρα (`FloorplanPdfLoaderResult.pdfVisibilityRevision`). */
  readonly visibilityRevision: string;
  readonly zoom: number;
  readonly panOffset: PanOffset;
}

interface HeldTile {
  readonly page: FloorplanPdfPage;
  readonly tile: PdfRasterTile;
}

/** Η περιοχή που ζητά τώρα ο καμβάς, με περιθώριο (`wanted`) και χωρίς (`visible`) — ή `null` όταν η βάση αρκεί. */
function regionsFor(
  canvas: HTMLCanvasElement, page: FloorplanPdfPage, baseResolution: number, zoom: number, panOffset: PanOffset,
): { readonly wanted: DetailRegion; readonly visible: DetailRegion } | null {
  const { width, height } = page.worldSize;
  const fit = computeFitTransform(canvas.width, canvas.height, rectBoundsToScene(width, height), zoom, panOffset);
  const request = {
    canvasWidth: canvas.width, canvasHeight: canvas.height, fit, world: page.worldSize, baseResolution,
    margin: FLOORPLAN_PDF_RASTER_BUDGET.DETAIL_MARGIN, maxPixels: FLOORPLAN_PDF_RASTER_BUDGET.DETAIL_MAX_PIXELS,
  };
  const wanted = detailRegionOf(request);
  const visible = detailRegionOf({ ...request, margin: 0 });
  return wanted && visible ? { wanted, visible } : null;
}

function contains(outer: WorldRect, inner: WorldRect): boolean {
  return outer.x <= inner.x && outer.y <= inner.y
    && outer.x + outer.width >= inner.x + inner.width && outer.y + outer.height >= inner.y + inner.height;
}

/** Η λεπτομέρεια που κρατάμε ήδη καλύπτει το ορατό σε (σχεδόν) την ίδια ανάλυση, με την ΙΔΙΑ ορατότητα ⇒ καμία νέα απόδοση. */
function stillServes(held: HeldTile | null, page: FloorplanPdfPage, visible: DetailRegion, revision: string): boolean {
  if (!held || held.page !== page || held.tile.revision !== revision) return false;
  const ratio = held.tile.resolution / visible.resolution;
  return ratio >= 0.95 && ratio <= 1.5 && contains(held.tile.rect, visible.rect);
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

interface RefreshContext {
  readonly canvas: HTMLCanvasElement;
  readonly page: FloorplanPdfPage;
  readonly baseResolution: number;
  readonly revision: string;
  readonly zoom: number;
  readonly panOffset: PanOffset;
  readonly heldRef: { current: HeldTile | null };
  readonly replace: (next: HeldTile | null) => void;
  readonly signal: AbortSignal;
}

/** Ένας κύκλος «ηρέμησε η κίνηση»: η βάση αρκεί ⇒ αποδέσμευση · η λεπτομέρεια ήδη καλύπτει ⇒ τίποτα · αλλιώς νέα απόδοση. */
function refreshDetail(c: RefreshContext): void {
  const regions = regionsFor(c.canvas, c.page, c.baseResolution, c.zoom, c.panOffset);
  if (!regions) {
    if (c.heldRef.current) c.replace(null);
    return;
  }
  if (stillServes(c.heldRef.current, c.page, regions.visible, c.revision)) return;
  c.page.renderRegion(regions.wanted.rect, regions.wanted.resolution, c.signal)
    .then((tile) => {
      // Τελείωσε τη στιγμή της ακύρωσης (νέο ζουμ · άλλη σελίδα · unmount) ⇒ δεν κρατιέται.
      if (c.signal.aborted) releaseTile(tile);
      else c.replace({ page: c.page, tile });
    })
    .catch((error: unknown) => {
      if (!isAbort(error)) logger.warn('PDF detail render failed', { error: String(error) });
    });
}

export function useFloorplanPdfDetail(params: FloorplanPdfDetailParams): RasterDetailLayer | null {
  const { canvasRef, enabled, page, baseResolution, visibilityRevision, zoom, panOffset } = params;
  const [held, setHeld] = useState<HeldTile | null>(null);
  const heldRef = useRef<HeldTile | null>(null);

  // Μόνο αντικατάσταση· ο παλιός καμβάς ΔΕΝ αποδεσμεύεται εδώ — ζει ως το commit του νέου καρέ (παρακάτω).
  const replace = (next: HeldTile | null) => {
    heldRef.current = next;
    setHeld(next);
  };

  // Η λεπτομέρεια που αντικαταστάθηκε αποδεσμεύεται ΜΕΤΑ το commit αυτής που την αντικαθιστά — ποτέ καρέ χωρίς λεπτομέρεια
  // ανάμεσα (ίδιος κανόνας με τη βάση του `useFloorplanPdfLoader`). Και στο unmount.
  useEffect(() => () => releaseTile(held?.tile ?? null), [held]);

  // Αλλαγή σελίδας ⇒ η λεπτομέρεια της παλιάς σελίδας φεύγει (και αποδεσμεύεται από το effect του `held`).
  useEffect(() => () => replace(null), [page]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!enabled || !page || !(baseResolution > 0)) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      refreshDetail({
        canvas, page, baseResolution, revision: visibilityRevision, zoom, panOffset, heldRef, replace, signal: controller.signal,
      });
    }, PDF_RENDER_SETTLE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // `replace` γράφει μόνο σε ref + setter (σταθερά) — δεν είναι εξάρτηση.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasRef, enabled, page, baseResolution, visibilityRevision, zoom, panOffset]);

  return held && held.page === page ? held.tile : null;
}
