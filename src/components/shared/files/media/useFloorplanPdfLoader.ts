/**
 * =============================================================================
 * ENTERPRISE: Floorplan PDF Loader Hook
 * =============================================================================
 *
 * Opens page 1 of a PDF and paints its budgeted BASE layer (whole page, ≤ `BASE_MAX_PIXELS`) for canvas rendering.
 * Owns the document lifecycle: one open page per `fileUrl`, destroyed (and its canvas released) on change/unmount.
 * Deep-zoom sharpness is the detail layer's job (`useFloorplanPdfDetail`), from the SAME open page.
 *
 * @module components/shared/files/media/useFloorplanPdfLoader
 * @enterprise SPEC-237D · ADR-340
 */

import { useEffect, useState } from 'react';
import { createModuleLogger } from '@/lib/telemetry';
import type { FileRecord } from '@/types/file-record';
import { fileDisplayUrl } from '@/lib/files/file-display-url';
import { openFloorplanPdfPage } from '@/components/shared/files/media/floorplan-pdf-renderer';
import { releaseTile, type FloorplanPdfPage, type PdfRasterTile } from '@/components/shared/files/media/floorplan-pdf-page-source';
import { FLOORPLAN_PDF_RASTER_BUDGET } from '@/components/shared/files/media/floorplan-gallery-config';

const logger = createModuleLogger('useFloorplanPdfLoader');

export interface FloorplanPdfLoaderResult {
  /** The base layer — the whole page, budgeted. Drawn into `pdfDimensions` (world), whatever its own pixel size. */
  pdfImage: HTMLCanvasElement | null;
  /** World bounds (PDF points × `PDF_WORLD_SCALE`) — editor's bounds; unchanged by the paint resolution. */
  pdfDimensions: { width: number; height: number } | null;
  /** The open page, for the detail layer. */
  pdfPage: FloorplanPdfPage | null;
  /** Pixels of the base layer per world px — the detail layer renders only when the screen needs more. */
  pdfBaseResolution: number;
  isPdfLoading: boolean;
  pdfError: string | null;
}

interface LoadedPdf {
  readonly page: FloorplanPdfPage;
  readonly base: PdfRasterTile;
}

const EMPTY: FloorplanPdfLoaderResult = {
  pdfImage: null, pdfDimensions: null, pdfPage: null, pdfBaseResolution: 0, isPdfLoading: false, pdfError: null,
};

async function loadPdf(url: string): Promise<LoadedPdf | null> {
  const page = await openFloorplanPdfPage(url);
  if (!page) return null;
  try {
    return { page, base: await page.renderBase(FLOORPLAN_PDF_RASTER_BUDGET.BASE_MAX_PIXELS) };
  } catch (error) {
    await page.destroy();
    throw error;
  }
}

function loadedState(loaded: LoadedPdf): FloorplanPdfLoaderResult {
  return {
    pdfImage: loaded.base.canvas, pdfDimensions: { ...loaded.page.worldSize }, pdfPage: loaded.page,
    pdfBaseResolution: loaded.base.resolution, isPdfLoading: false, pdfError: null,
  };
}

function dispose(loaded: LoadedPdf): void {
  releaseTile(loaded.base);
  void loaded.page.destroy();
}

export function useFloorplanPdfLoader(currentFile: FileRecord | null, isPdf: boolean): FloorplanPdfLoaderResult {
  const [state, setState] = useState<FloorplanPdfLoaderResult>(EMPTY);

  // ADR-899 §4.1 — τα bytes του PDF από τον ΕΝΑ αναγνώστη (και εγγραφή χωρίς `downloadUrl` φορτώνει).
  const fileUrl = currentFile ? fileDisplayUrl(currentFile) : null;

  useEffect(() => {
    if (!isPdf || !fileUrl) {
      setState(EMPTY);
      return;
    }
    let cancelled = false;
    let loaded: LoadedPdf | null = null;
    setState({ ...EMPTY, isPdfLoading: true });

    loadPdf(fileUrl)
      .then((result) => {
        if (cancelled) return result ? dispose(result) : undefined;
        loaded = result;
        setState(result ? loadedState(result) : { ...EMPTY, pdfError: 'Failed to load PDF' });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        logger.error('PDF load failed', { error: err });
        setState({ ...EMPTY, pdfError: err instanceof Error ? err.message : 'Unknown error' });
      });

    return () => {
      cancelled = true;
      if (loaded) dispose(loaded);
    };
  }, [isPdf, fileUrl]);

  return state;
}
