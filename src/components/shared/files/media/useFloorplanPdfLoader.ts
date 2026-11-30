/**
 * =============================================================================
 * ENTERPRISE: Floorplan PDF Loader Hook
 * =============================================================================
 *
 * Opens page 1 of a PDF and paints its budgeted BASE layer (whole page, ≤ `BASE_MAX_PIXELS`) for canvas rendering.
 * Owns the document lifecycle: one open page per `fileUrl`, destroyed (and its canvas released) on change/unmount.
 * Deep-zoom sharpness is the detail layer's job (`useFloorplanPdfDetail`), from the SAME open page.
 *
 * 🔑 **Layer visibility (OCG)** — the caller's hidden set is applied to the page's ONE config before the first paint (no
 *   flash of a layer the person hid) and on every change. A change repaints the base **after the input settles**
 *   (`PDF_RENDER_SETTLE_MS`, the same SSoT as the detail layer); the old frame stays on screen until the new one is
 *   ready (never a white frame), and a newer change cancels the repaint in flight. `null` = the document's own state.
 * 🔑 **The first frame waits for the answer, not for the default** — until the person's saved choice for THIS file has
 *   arrived (`hiddenReady`), the page opens but does not paint; a hidden layer never flashes on file switch. Bounded by
 *   `HIDDEN_LAYERS_WAIT_MS` (belt and suspenders): a slow or failed read never holds the drawing hostage — the late answer
 *   then repaints like any other change.
 *
 * @module components/shared/files/media/useFloorplanPdfLoader
 * @enterprise SPEC-237D · ADR-340
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { createModuleLogger } from '@/lib/telemetry';
import type { FileRecord } from '@/types/file-record';
import { fileDisplayUrl } from '@/lib/files/file-display-url';
import { PDF_RENDER_SETTLE_MS } from '@/components/file-manager/pdf-canvas-config';
import { resolveHiddenLayerRefs, type LayerRef } from '@/lib/drawing-layers/layer-visibility-state';
import { layerRefsSignature } from '@/lib/drawing-layers/drawing-layer-views-model';
import { openFloorplanPdfPage } from '@/components/shared/files/media/floorplan-pdf-renderer';
import { releaseTile, type FloorplanPdfPage, type PdfRasterTile } from '@/components/shared/files/media/floorplan-pdf-page-source';
import { FLOORPLAN_PDF_RASTER_BUDGET } from '@/components/shared/files/media/floorplan-gallery-config';

const logger = createModuleLogger('useFloorplanPdfLoader');

export interface FloorplanPdfLoaderResult {
  /** The base layer — the whole page, budgeted. Drawn into `pdfDimensions` (world), whatever its own pixel size. */
  pdfImage: HTMLCanvasElement | null;
  /** World bounds (PDF points × `PDF_WORLD_SCALE`) — editor's bounds; unchanged by the paint resolution. */
  pdfDimensions: { readonly width: number; readonly height: number } | null;
  /** The open page, for the detail layer. */
  pdfPage: FloorplanPdfPage | null;
  /** Pixels of the base layer per world px — the detail layer renders only when the screen needs more. */
  pdfBaseResolution: number;
  /** The layer visibility the page renders with NOW (pdf.js hash) — the detail layer keys on it. `''` without layers. */
  pdfVisibilityRevision: string;
  isPdfLoading: boolean;
  pdfError: string | null;
}

interface LoaderState {
  readonly page: FloorplanPdfPage | null;
  readonly base: PdfRasterTile | null;
  /** The applied visibility — may be ahead of `base.revision` while the repaint settles. */
  readonly revision: string;
  readonly loading: boolean;
  readonly error: string | null;
}

const IDLE: LoaderState = { page: null, base: null, revision: '', loading: false, error: null };

const isAbort = (error: unknown): boolean => error instanceof DOMException && error.name === 'AbortError';

/** The longest the first frame waits for the person's saved layer choice (Firestore latency, not the drawing's). */
const HIDDEN_LAYERS_WAIT_MS = 1500;

type HiddenRefs = readonly LayerRef[] | null;

/** The hidden set as known NOW + a promise of the first real answer (bounded) — read at paint time, never captured early. */
interface HiddenGate {
  readonly current: () => HiddenRefs;
  readonly whenKnown: () => Promise<HiddenRefs>;
}

function useHiddenGate(hidden: HiddenRefs, ready: boolean): HiddenGate {
  const state = useRef({ hidden, ready, waiters: [] as (() => void)[] });
  useEffect(() => {
    state.current.hidden = hidden;
    state.current.ready = ready;
    if (!ready) return;
    const waiters = state.current.waiters.splice(0);
    waiters.forEach((wake) => wake());
  });
  return useMemo<HiddenGate>(() => ({
    current: () => state.current.hidden,
    whenKnown: () => new Promise<HiddenRefs>((resolve) => {
      if (state.current.ready) { resolve(state.current.hidden); return; }
      const wake = () => { clearTimeout(timer); resolve(state.current.hidden); };
      const timer = setTimeout(() => {
        state.current.waiters = state.current.waiters.filter((waiter) => waiter !== wake);
        resolve(state.current.hidden);
      }, HIDDEN_LAYERS_WAIT_MS);
      state.current.waiters.push(wake);
    }),
  }), []);
}

/**
 * The person's hidden layers (saved as id + name) applied to the page — matched against ITS layer tree by the ONE rule
 * (`resolveHiddenLayerRefs`: id first, then name), so a replaced file with new OCG ids keeps the choice. `null` = the
 * document's own state.
 */
function applyHiddenRefs(page: FloorplanPdfPage, refs: readonly LayerRef[] | null): boolean {
  if (refs === null || !page.layers) return page.setHiddenLayers(null);
  return page.setHiddenLayers(resolveHiddenLayerRefs(page.layers.tree, refs).hidden);
}

async function loadPdf(url: string, gate: HiddenGate): Promise<LoaderState | null> {
  // The document opens while the saved choice is on its way — the two latencies overlap, they do not add up.
  const [page, hidden] = await Promise.all([openFloorplanPdfPage(url), gate.whenKnown()]);
  if (!page) return null;
  try {
    applyHiddenRefs(page, hidden); // before the first paint: no frame of a layer the person hid
    const base = await page.renderBase(FLOORPLAN_PDF_RASTER_BUDGET.BASE_MAX_PIXELS);
    return { page, base, revision: base.revision, loading: false, error: null };
  } catch (error) {
    await page.destroy();
    throw error;
  }
}

/** Opens the page of `fileUrl` (and destroys it on change/unmount). */
function useOpenPdf(fileUrl: string | null, gate: HiddenGate, setState: (next: LoaderState) => void): void {
  useEffect(() => {
    if (!fileUrl) {
      setState(IDLE);
      return;
    }
    let cancelled = false;
    let page: FloorplanPdfPage | null = null;
    setState({ ...IDLE, loading: true });
    loadPdf(fileUrl, gate)
      .then((result) => {
        if (cancelled) {
          releaseTile(result?.base ?? null);
          return void result?.page?.destroy();
        }
        page = result?.page ?? null;
        setState(result ?? { ...IDLE, error: 'Failed to load PDF' });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        logger.error('PDF load failed', { error: err });
        setState({ ...IDLE, error: err instanceof Error ? err.message : 'Unknown error' });
      });
    return () => {
      cancelled = true;
      void page?.destroy();
    };
  }, [fileUrl, gate, setState]);
}

/** Repaints the base when the applied visibility moved past the one it was painted with — after the input settles. */
function useRepaintOnVisibility(state: LoaderState, setState: (update: (prev: LoaderState) => LoaderState) => void): void {
  const { page, base, revision } = state;
  const stale = page !== null && base !== null && base.revision !== revision;
  useEffect(() => {
    if (!stale || !page) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      page.renderBase(FLOORPLAN_PDF_RASTER_BUDGET.BASE_MAX_PIXELS, controller.signal)
        .then((tile) => {
          if (controller.signal.aborted) return releaseTile(tile);
          setState((prev) => (prev.page === page ? { ...prev, base: tile } : prev));
        })
        .catch((error: unknown) => {
          if (!isAbort(error)) logger.warn('PDF base repaint failed', { error: String(error) });
        });
    }, PDF_RENDER_SETTLE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [stale, page, revision, setState]);
}

export function useFloorplanPdfLoader(
  currentFile: FileRecord | null, isPdf: boolean, hiddenLayers: HiddenRefs, hiddenReady: boolean,
): FloorplanPdfLoaderResult {
  const [state, setState] = useState<LoaderState>(IDLE);
  // The latest hidden set, read at paint time (declared before the open effect ⇒ synced first).
  const gate = useHiddenGate(hiddenLayers, hiddenReady);

  // ADR-899 §4.1 — τα bytes του PDF από τον ΕΝΑ αναγνώστη (και εγγραφή χωρίς `downloadUrl` φορτώνει).
  const fileUrl = isPdf && currentFile ? fileDisplayUrl(currentFile) : null;
  useOpenPdf(fileUrl, gate, setState);

  // Apply every change of the hidden set to the open page; only a real change of the pdf.js hash moves `revision`.
  const signature = layerRefsSignature(hiddenLayers);
  const { page } = state;
  useEffect(() => {
    if (!page || !applyHiddenRefs(page, gate.current())) return;
    const revision = page.visibilityRevision();
    setState((prev) => (prev.page === page ? { ...prev, revision } : prev));
  }, [page, signature, gate]);

  useRepaintOnVisibility(state, setState);

  // The previous base canvas is released only AFTER the frame that replaces it is committed (never a white frame).
  const { base } = state;
  useEffect(() => () => releaseTile(base), [base]);

  return {
    pdfImage: state.base?.canvas ?? null,
    // The page's own object: stable identity for the whole life of the page (a copy per render would re-run every
    // effect that depends on the raster bounds).
    pdfDimensions: state.page?.worldSize ?? null,
    pdfPage: state.page,
    pdfBaseResolution: state.base?.resolution ?? 0,
    pdfVisibilityRevision: state.revision,
    isPdfLoading: state.loading,
    pdfError: state.error,
  };
}
