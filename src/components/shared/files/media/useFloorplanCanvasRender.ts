/**
 * =============================================================================
 * ENTERPRISE: Floorplan Canvas Render Hook
 * =============================================================================
 *
 * Renders DXF or PDF content + overlay polygons onto a canvas with shared
 * coordinate transform. Used by FloorplanGallery for both inline and
 * fullscreen-modal viewports.
 *
 * @module components/shared/files/media/useFloorplanCanvasRender
 * @enterprise SPEC-237D
 */

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import type { PanOffset } from '@/hooks/useZoomPan';
import { useElementSize } from '@/hooks/media/useElementSize';
// ADR-370 v2 / ADR-654 — async material-image / procedural decode signals a redraw
// through this SSoT store; the read-only canvas has no frame scheduler of its own, so
// it repaints by treating the asset-ready version as an effect dependency.
import {
  subscribeImageAssetReady,
  getImageAssetReadyVersion,
} from '@/subapps/dxf-viewer/rendering/entities/shared/hatch-image-cache';
import type { DxfSceneData } from '@/types/file-record';
import type { FloorOverlayItem } from '@/hooks/useFloorOverlays';
import type { DxfDrawingMode } from '@/components/shared/files/media/floorplan-gallery-config';
import { renderDxfToCanvas } from '@/components/shared/files/media/floorplan-dxf-renderer';
// ADR-370 Phase 10 — big-players SSoT: drive the read-only DXF scene through the
// editor's OWN engine (DxfRenderer + convertSceneToDxf) so image / hatch / block /
// column / stair render verbatim. `renderDxfToCanvas` stays as the no-bounds fallback.
import { renderFloorplanLayerHighlight, renderFloorplanScene } from '@/components/shared/files/media/floorplan-scene-render';
import { drawLayerOutline, type FloorplanLayerHighlight } from '@/components/shared/files/media/floorplan-layer-highlight';
import { rectBoundsToScene } from '@/components/shared/files/media/overlay-polygon-renderer';
import { drawOverlayPolygons } from '@/components/shared/files/media/floorplan-overlay-system';
import {
  renderPdfWithOverlays, type RasterDetailLayer, type RasterSource,
} from '@/components/shared/files/media/floorplan-pdf-overlay-renderer';
import { renderBimEntitiesToCanvas } from '@/components/shared/files/media/bim-readonly-render';
import type { FloorplanBimSnapshot } from '@/components/shared/files/media/useFloorplanBimEntities';
import type { OverlayLabel } from '@/components/shared/files/media/overlay-polygon-renderer';
// ADR-795: το `SceneBounds` ζητιέται από τη ΡΙΖΑ ΤΟΥ ΣΤΡΩΜΑΤΟΣ (`overlay-renderer`, το
// public barrel του φακέλου — 20 καταναλωτές) αντί να ξαναδηλώνεται τοπικά. Ήταν δομικά
// ΤΑΥΤΟΣΗΜΟ ({ min: {x,y}; max: {x,y} }), δηλαδή διπλότυπο χωρίς διαφορά.
// ⚠️ ΜΗΝ το γυρίσεις σε `@/subapps/dxf-viewer/...`: θα πρόσθετε ακμή στο ratchet
// `not-to-dxf-internals` του `.dependency-cruiser.cjs` (baseline 335, DOWN-only) ⇒ ΜΠΛΟΚ.
import type { SceneBounds } from '@/components/shared/files/media/overlay-renderer';
import type { HiddenLayerKeys } from '@/lib/drawing-layers/drawing-layer-model';

export interface FloorplanCanvasRenderParams {
  canvasRef: RefObject<HTMLCanvasElement>;
  enabled: boolean;
  isDxf: boolean;
  /** True for any raster background (PDF page-1 image OR raster image: PNG/JPEG/WEBP/TIFF). */
  isRaster: boolean;
  loadedScene: DxfSceneData | null;
  /** The raster background — raw image, or the PDF page-1 BASE layer canvas (budgeted, ADR-340). */
  rasterImage: RasterSource | null;
  /** ADR-340 — PDF detail layer for this canvas (visible region only, deep zoom). */
  rasterDetail?: RasterDetailLayer | null;
  /** Bounds of the raster background — width × height in image-pixel space (Y-UP overlay convention). */
  rasterBounds: { width: number; height: number } | null;
  currentBounds: SceneBounds | null;
  zoom: number;
  panOffset: PanOffset;
  drawingMode: DxfDrawingMode;
  /** ADR-340 — entity ink, independent of the dark/light background theme (`drawingMode`). null = colored (layer colours); a hex = force every entity to that single ink. */
  inkColor?: string | null;
  overlays?: ReadonlyArray<FloorOverlayItem>;
  highlightedUnitId?: string | null;
  /** Resolver for in-polygon hover label; returns null/undefined to skip. */
  getOverlayLabel?: (overlay: FloorOverlayItem) => OverlayLabel | null | undefined;
  /** ms delay only on first render after `enabled` flips true (e.g., modal layout) */
  firstRenderDelay?: number;
  /** ADR-370 — read-only BIM entities for the current floorplan; rendered above DXF, below overlays. */
  bimEntities?: FloorplanBimSnapshot | null;
  /** DXF layers the person hid in the gallery panel — `null` = the drawing's own layer state (PDF: applied by the page). */
  hiddenLayers?: HiddenLayerKeys | null;
  /** ADR-340 — the layer hovered in the gallery's «Επίπεδα» panel, highlighted on top of the drawing (`null` = none). */
  layerHighlight?: FloorplanLayerHighlight | null;
}

/** The hovered layer on top of what was just painted — in the SAME world (and fit) as the drawing. */
function paintLayerHighlight(
  canvas: HTMLCanvasElement, highlight: FloorplanLayerHighlight,
  p: Pick<FloorplanCanvasRenderParams,
    'isDxf' | 'isRaster' | 'loadedScene' | 'currentBounds' | 'rasterBounds' | 'zoom' | 'panOffset'>,
): void {
  if (highlight.kind === 'scene') {
    if (p.isDxf && p.loadedScene && p.currentBounds) {
      renderFloorplanLayerHighlight(canvas, p.loadedScene, p.currentBounds, p.zoom, p.panOffset, highlight.keys);
    }
    return;
  }
  if (p.isRaster && p.rasterBounds) {
    const bounds = rectBoundsToScene(p.rasterBounds.width, p.rasterBounds.height);
    drawLayerOutline(canvas, bounds, p.zoom, p.panOffset, highlight.paths);
  }
}

export function useFloorplanCanvasRender(params: FloorplanCanvasRenderParams): void {
  const {
    canvasRef, enabled, isDxf, isRaster, loadedScene, rasterImage, rasterBounds,
    currentBounds, zoom, panOffset, drawingMode, inkColor = null, overlays, highlightedUnitId,
    getOverlayLabel, firstRenderDelay, bimEntities, rasterDetail = null, hiddenLayers = null, layerHighlight = null,
  } = params;

  // ADR-370 v2 — bumps whenever a hatch material image finishes decoding, so the
  // render effect below re-runs and the now-cached image paints (was invisible on
  // the first synchronous pass).
  const imageAssetVersion = useSyncExternalStore(
    subscribeImageAssetReady,
    getImageAssetReadyVersion,
    getImageAssetReadyVersion,
  );

  const readyRef = useRef(false);
  useEffect(() => { if (!enabled) readyRef.current = false; }, [enabled]);

  // ADR-912 §12.17 — «προσαρμογή στην οθόνη» = προσαρμογή στο κουτί που ΥΠΑΡΧΕΙ ΤΩΡΑ. Οι renderers διαβάζουν το μέγεθος
  // του γονιού τη στιγμή του βαψίματος· χωρίς παρατηρητή, κουτί που άλλαξε μετά (διάταξη που κάθεται, στροφή κινητού,
  // διαχωριστική) έμενε με τον παλιό καμβά τεντωμένο από το CSS. Ο γονιός λύνεται από τον ΙΔΙΟ τον καμβά (μπαίνει στο
  // DOM μόνο όταν υπάρξει περιεχόμενο), άρα ο ΕΝΑΣ παρατηρητής (`useElementSize`) ξαναστήνεται όταν αλλάξει στοιχείο.
  const [viewport, setViewport] = useState<HTMLElement | null>(null);
  const viewportRef = useMemo(() => ({ current: viewport }), [viewport]);
  const viewportSize = useElementSize(viewportRef, 1);

  useEffect(() => {
    if (!enabled) return;
    const hasContent = (isDxf && loadedScene) || (isRaster && rasterImage && rasterBounds);
    if (!hasContent) return;

    const doRender = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      setViewport(canvas.parentElement);
      if (isDxf && loadedScene) {
        if (currentBounds) {
          // Same `currentBounds` (floorplanViewBoundsOf, ADR-955 Δ14) the overlay pass uses → the
          // engine's world→pixel transform stays aligned with the unit polygons.
          renderFloorplanScene(canvas, loadedScene, currentBounds, zoom, panOffset, drawingMode, inkColor, hiddenLayers);
        } else {
          // Empty scene / no derived bounds — primitive fallback.
          renderDxfToCanvas(canvas, loadedScene, zoom, panOffset, drawingMode);
        }
        if (bimEntities && currentBounds && bimEntities.hasAny) {
          renderBimEntitiesToCanvas(canvas, bimEntities, currentBounds, zoom, panOffset);
        }
        if (overlays?.length && currentBounds) {
          drawOverlayPolygons(
            canvas, overlays, currentBounds, zoom, panOffset, highlightedUnitId, getOverlayLabel,
          );
        }
      } else if (isRaster && rasterImage && rasterBounds) {
        // Raster (PDF page-1 or image) + overlays in one pass.
        // Zoom/pan applied via calcFit (mirrors DXF renderer pattern).
        renderPdfWithOverlays(
          canvas, rasterImage, rasterBounds, overlays ?? [], highlightedUnitId, zoom, panOffset,
          getOverlayLabel, rasterDetail,
        );
      }
      if (layerHighlight) {
        paintLayerHighlight(canvas, layerHighlight, {
          isDxf, isRaster, loadedScene, currentBounds, rasterBounds, zoom, panOffset,
        });
      }
      readyRef.current = true;
    };

    if (!readyRef.current && firstRenderDelay && firstRenderDelay > 0) {
      const id = setTimeout(doRender, firstRenderDelay);
      return () => clearTimeout(id);
    }
    doRender();
  }, [
    canvasRef, enabled, isDxf, loadedScene, isRaster, rasterImage, rasterBounds,
    currentBounds, zoom, panOffset, drawingMode, inkColor, overlays, highlightedUnitId,
    getOverlayLabel, firstRenderDelay, bimEntities, imageAssetVersion, viewportSize, rasterDetail, hiddenLayers,
    layerHighlight,
  ]);
}
