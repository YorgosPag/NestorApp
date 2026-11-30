/**
 * =============================================================================
 * ENTERPRISE: FloorplanGallery PDF Renderer
 * =============================================================================
 *
 * Renders PDF page 1 to an HTML canvas, sized to the container with zoom/pan,
 * using the SAME coordinate transform as renderDxfToCanvas + drawOverlayPolygons.
 *
 * Bounds convention: synthetic CAD-style {min:{0,0}, max:{pdfWidth, pdfHeight}}.
 * Image is drawn top-down so that overlay Y-flip aligns visually
 * (high world-Y == top of PDF, matching editor's PdfBackgroundCanvas at default
 * pdfTransform).
 *
 * @module components/shared/files/media/floorplan-pdf-renderer
 * @enterprise SPEC-237D — Overlay support on PDF backgrounds
 */

import type { PanOffset } from '@/hooks/useZoomPan';
import { computeFitTransform, rectBoundsToScene } from '@/lib/dxf-scene/scene-fit-transform';
import { sameOriginFetchUrlOf } from '@/lib/storage/storage-object-url';
import { openPdfPage1, type FloorplanPdfPage } from '@/components/shared/files/media/floorplan-pdf-page-source';

/**
 * Fetch a PDF from a URL and open its first page for rendering — `null` when the bytes cannot be read or opened.
 *
 * `page.worldSize` = page points × `PDF_WORLD_SCALE` — the bounds the DXF Viewer editor uses for fit-to-view, so
 * polygon world coords saved by the editor render at the same PDF position here. The pixels actually painted
 * (base + detail, `floorplan-pdf-page-source`) are a separate, budgeted resolution: no PNG data URL any more
 * (it cost 3.1–3.8 s of main thread on a 31.6 MP topographic sheet, measured 2026-11-30).
 */
export async function openFloorplanPdfPage(url: string): Promise<FloorplanPdfPage | null> {
  const response = await fetch(sameOriginFetchUrlOf(url));
  if (!response.ok) return null;
  return openPdfPage1(await response.arrayBuffer());
}

/**
 * Render a loaded PDF image to a canvas with zoom/pan.
 * Uses the SAME fit-and-center math as renderDxfToCanvas so overlays align.
 */
export function renderPdfImageToCanvas(
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
  pdfDimensions: { width: number; height: number },
  zoom: number,
  panOffset: PanOffset,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const container = canvas.parentElement;
  if (container) {
    const rect = container.getBoundingClientRect();
    canvas.width = rect.width;
    canvas.height = rect.height;
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const drawingWidth = pdfDimensions.width;
  const drawingHeight = pdfDimensions.height;
  if (drawingWidth <= 0 || drawingHeight <= 0) return;

  // Same fit SSoT the DXF geometry pass and the overlay pass use — a raster page is
  // just a scene whose bounds are its own pixel dimensions anchored at world (0,0).
  const bounds = rectBoundsToScene(drawingWidth, drawingHeight);
  const { scale, offsetX, offsetY } = computeFitTransform(
    canvas.width,
    canvas.height,
    bounds,
    zoom,
    panOffset,
  );

  ctx.drawImage(image, offsetX, offsetY, drawingWidth * scale, drawingHeight * scale);
}
