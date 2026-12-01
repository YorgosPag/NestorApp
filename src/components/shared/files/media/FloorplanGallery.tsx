/* eslint-disable design-system/no-hardcoded-colors */
/**
 * ENTERPRISE: FloorplanGallery — Full-width floorplan viewer for DXF/PDF/Image files.
 * @module components/shared/files/media/FloorplanGallery
 * @enterprise ADR-033 - Floorplan Processing Pipeline
 */

'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Map } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useIconSizes } from '@/hooks/useIconSizes';
import { useFullscreen } from '@/hooks/useFullscreen';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { useSemanticColors } from '@/ui-adapters/react/useSemanticColors';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { useZoomPan } from '@/hooks/useZoomPan';
import { canvasUtilities } from '@/styles/design-tokens';
import { Spinner as AnimatedSpinner } from '@/components/ui/spinner';
import type { DxfDrawingMode } from '@/components/shared/files/media/floorplan-gallery-config';
import type { FloorplanGalleryProps } from '@/components/shared/files/media/floorplan-gallery-props';
import { ZOOM_CONFIG, filterFloorplanFiles, getFileIcon } from '@/components/shared/files/media/floorplan-gallery-config';
import { floorplanViewBoundsOf } from '@/components/shared/files/media/floorplan-view-framing';
import { computeOverlayAABBs } from '@/components/shared/files/media/floorplan-overlay-system';
import { useFloorplanOverlayHitTest } from '@/components/shared/files/media/useFloorplanOverlayHitTest';
import { useFloorplanSceneLoader } from '@/components/shared/files/media/useFloorplanSceneLoader';
import { useFloorplanPdfLoader } from '@/components/shared/files/media/useFloorplanPdfLoader';
import { useFloorplanPdfDetail } from '@/components/shared/files/media/useFloorplanPdfDetail';
import { useFloorplanImageLoader } from '@/components/shared/files/media/useFloorplanImageLoader';
import { useFloorplanCanvasRender } from '@/components/shared/files/media/useFloorplanCanvasRender';
import { useFloorplanBimEntities } from '@/components/shared/files/media/useFloorplanBimEntities';
import { buildSceneBimSnapshot } from '@/components/shared/files/media/floorplan-scene-bim';
// ADR-370 Phase 12 — SAME WeakMap-cached DxfScene the 2D read-only render uses, fed to the 3D overlay.
import { getFloorplanDxfScene } from '@/components/shared/files/media/floorplan-scene-render';
import type { Entity } from '@/subapps/dxf-viewer/types/entities';
import { useFileDownload } from '@/components/shared/files/hooks/useFileDownload';
import { FloorplanGalleryZoomControls } from '@/components/shared/files/media/FloorplanGalleryZoomControls';
import type { MeasureMode } from '@/components/shared/files/media/MeasureToolbar';
import {
  FloorplanGalleryToolbar, FloorplanLayersToggle, type FloorplanToolbarDxf, type FloorplanToolbarLayers,
} from '@/components/shared/files/media/FloorplanGalleryToolbar';
import { floorplanSequenceOf } from '@/components/shared/files/media/floorplan-sequence';
import { MeasureToolOverlay } from '@/components/shared/files/media/MeasureToolOverlay';
import { useMeasureSnapFinder } from '@/components/shared/files/media/measure-snap-bridge';
import { useFloorplanLayers } from '@/components/shared/files/media/useFloorplanLayers';
import { FloorplanLayersDock } from '@/components/shared/files/media/FloorplanLayersPanel';
import { rectBoundsToScene } from '@/components/shared/files/media/overlay-polygon-renderer';
import { useDrawingLayerViews } from '@/hooks/drawing-layers/useDrawingLayerViews';
import { Bim3DReadOnlyOverlay } from '@/components/shared/files/media/Bim3DReadOnlyOverlay';
import { fileDisplayUrl } from '@/lib/files/file-display-url';
import { fileCustodyKindOf } from '@/lib/files/file-custody';
import { FULL_PDF_PAGE_FRAME, measurementScaleSubjectOf } from '@/lib/files/measurement-scale';
import { ScaleCalibrationPanel } from '@/components/shared/files/media/calibration/ScaleCalibrationPanel';
import { useScaleCalibrationTool } from '@/components/shared/files/media/calibration/use-scale-calibration-tool';

// Re-exports for backward compatibility
export type { FloorplanGalleryProps, DxfDrawingMode };
export { ZOOM_CONFIG, filterFloorplanFiles, getFileIcon };

export function FloorplanGallery({
  files,
  onDelete,
  onDownload,
  onRefresh: _onRefresh,
  emptyMessage,
  className,
  initialIndex = 0,
  overlays,
  highlightedOverlayUnitId,
  onHoverOverlay,
  onClickOverlay,
  propertyLabels,
  floorplanId,
  projectId = null,
  layout = 'flow',
}: FloorplanGalleryProps) {
  const { t } = useTranslation('files');
  const iconSizes = useIconSizes();
  const colors = useSemanticColors();
  // Canvas refs for DXF/PDF rendering (inline + fullscreen)
  const inlineCanvasRef = useRef<HTMLCanvasElement>(null);
  const modalCanvasRef = useRef<HTMLCanvasElement>(null);
  // Filter to only floorplan files
  const floorplanFiles = useMemo(() => filterFloorplanFiles(files), [files]);
  // Navigation state
  const [currentIndex, setCurrentIndex] = useState(
    Math.min(initialIndex, Math.max(0, floorplanFiles.length - 1)),
  );
  // Current file
  const currentFile = floorplanFiles[currentIndex] || null;
  const fileExt = currentFile?.ext?.toLowerCase() || '';
  // JSON scene files (saved by FloorplanSaveOrchestrator) are treated as DXF scenes
  const isDxf = fileExt === 'dxf' || fileExt === 'json';
  const isPdf = fileExt === 'pdf';
  const isImage = currentFile && !isDxf && !isPdf;
  // ADR-340 — τα κρυφά επίπεδα του ανθρώπου για αυτό το αρχείο (μνήμη ανά χρήστη+αρχείο, κάθε συσκευή).
  const layerViews = useDrawingLayerViews(currentFile?.id ?? null);
  // DXF scene loading (extracted hook)
  const { loadedScene, isLoading, sceneError, isEmpty } = useFloorplanSceneLoader(currentFile, isDxf, fileExt);
  // PDF loading — for SPEC-237D overlay support on PDF backgrounds
  const {
    pdfImage, pdfDimensions, pdfPage, pdfBaseResolution, pdfVisibilityRevision, isPdfLoading, pdfError,
  } = useFloorplanPdfLoader(currentFile, isPdf, layerViews.current, layerViews.ready);
  // Raw image loading (PNG/JPEG/WEBP/TIFF) — same canvas+overlay path as PDF.
  const { imageElement, imageDimensions, isImageLoading, imageError } = useFloorplanImageLoader(currentFile, !!isImage);
  // Unified raster source — PDF page-1 image OR raw image. Renderer is format-agnostic.
  const isRaster = isPdf || !!isImage;
  const rasterImage = pdfImage ?? imageElement;
  const rasterBounds = pdfDimensions ?? imageDimensions;
  // ADR-955 Δ14 — το κάδρο = το ΜΕΛΑΝΙ (ο κριτής της εικόνας δημοσίευσης + το Zoom Extents του editor ως εφεδρεία):
  // μηδενικές γραμμές, layers OFF/FROZEN και απομονωμένα ελάχιστα δεν τεντώνουν την προβολή. ΜΙΑ τιμή για καμβά ·
  // επικαλύψεις · κλικ · μέτρηση, ώστε να μένουν ευθυγραμμισμένα· κατάσταση layers του ΕΓΓΡΑΦΟΥ (το κρύψιμο δεν μετακινεί).
  const currentBounds = useMemo(() => {
    if (isDxf && loadedScene?.entities?.length) {
      return floorplanViewBoundsOf(loadedScene);
    }
    return null;
  }, [isDxf, loadedScene]);
  // Fullscreen modal state (ADR-241 centralized)
  const fullscreen = useFullscreen();
  // DXF drawing mode — dark or light BACKGROUND theme (☀/🌙 button).
  const [drawingMode, setDrawingMode] = useState<DxfDrawingMode>('dark');
  // ADR-340 — entity ink axis, independent from `drawingMode` (background only), per
  // Giorgio Q (2026-07-19): null = «Έγχρωμο» (layer colours); a hex = force that single
  // ink (e.g. white lines on dark background). Applied via `applyMonochromeInk`.
  const [inkColor, setInkColor] = useState<string | null>(null);
  // Zoom + Pan — inline view. `contentKey`: άλλο αρχείο ⇒ ουδέτερη όψη (ADR-899 §9 θέμα 7· ήταν effect στο `currentIndex`).
  const viewedFileId = currentFile?.id ?? null;
  const inlineZP = useZoomPan({ ...ZOOM_CONFIG, contentKey: viewedFileId });
  // Zoom + Pan — fullscreen modal (independent instance)· κλειστό ⇒ `null`: κάθε άνοιγμα και κάθε αρχείο ξεκινά ουδέτερο.
  const modalZP = useZoomPan({ ...ZOOM_CONFIG, contentKey: fullscreen.isFullscreen ? viewedFileId : null });
  // SPEC-237C: AABB cache for DXF hit-testing (PDF uses dedicated hitTestPdfOverlays)
  const overlayAABBs = useMemo(
    () => isDxf && overlays ? computeOverlayAABBs(overlays) : [],
    [isDxf, overlays],
  );
  // ADR-340 Phase 9 STEP H: transient measure tool mode (distance/area/angle/off)
  const [measureMode, setMeasureMode] = useState<MeasureMode | null>(null);
  // ADR-340 — ΕΝΑΣ κάτοχος της ορατότητας επιπέδων: καμβάς · έλξεις · τονισμός · πίνακας λένε το ίδιο.
  const sceneBounds = useMemo(
    () => (isDxf ? currentBounds : rasterBounds ? rectBoundsToScene(rasterBounds.width, rasterBounds.height) : null),
    [isDxf, currentBounds, rasterBounds],
  );
  const layers = useFloorplanLayers({
    kind: isPdf ? 'pdf' : isDxf ? 'dxf' : null, views: layerViews, loadedScene, pdfPage, pdfVisibilityRevision, sceneBounds,
  });
  const [layersOpen, setLayersOpen] = useState(false);
  const layerPick = layers.panel?.pick ?? null;
  const toolbarLayers: FloorplanToolbarLayers | null = layers.panel
    ? { open: layersOpen, onToggle: () => setLayersOpen((open) => !open) } : null;
  const snapFinder = useMeasureSnapFinder(layers.snap.entities);
  // ADR-371: local 3D toggle (independent from global ViewMode3DStore — Q1 decision)
  const [show3D, setShow3D] = useState(false);
  // ADR-899 §4.1 — το URL του αρχείου από τον ΕΝΑ αναγνώστη· ⚠️ πρωτότυπο, ποτέ preview (βαθμονόμηση = pixel πρωτοτύπου).
  const currentFileUrl = currentFile ? fileDisplayUrl(currentFile) : null;
  // 📏 ADR-340 §3.13 — η κλίμακα του ΙΔΙΟΥ του αρχείου (PDF/εικόνα), η ΙΔΙΑ με τον επεξεργαστή θέσεων λήψης. Ο θεατής
  //    αποδίδει ΟΛΟΚΛΗΡΗ τη σελίδα (pdf.js) ⇒ ρητό παράθυρο πλήρους σελίδας. Καμία κλίμακα ορόφου (ADR-340 §3.13 Β Φάση 5):
  //    κάθε αρχείο μετρά με τη ΔΙΚΗ του δήλωση.
  const scaleSubject = useMemo(
    () => (isRaster && currentFile ? measurementScaleSubjectOf(currentFile, fileCustodyKindOf(currentFile) ?? 'company') : null),
    [isRaster, currentFile],
  );
  const scaleTool = useScaleCalibrationTool({
    subject: scaleSubject, frame: isPdf ? FULL_PDF_PAGE_FRAME : null, image: isRaster ? rasterBounds : null,
  });
  // DXF: καμία ξένη κλίμακα — οι μονάδες του σχεδίου (εφεδρεία του `MeasureToolOverlay`).
  const measureUnitsPerMeter = isRaster ? scaleTool.resolved.unitsPerMeter : null;
  const { stop: stopScaleTool } = scaleTool;
  // Άλλο αρχείο ⇒ η βαθμονόμηση του προηγούμενου κλείνει (τα σημεία της ανήκαν σε άλλη εικόνα).
  useEffect(() => { stopScaleTool(); }, [viewedFileId, stopScaleTool]);
  // Ένα εργαλείο τη φορά: η μέτρηση κλείνει τη βαθμονόμηση (το αντίστροφο το κάνει το κουμπί της).
  const cancelLayerPick = layers.panel?.pick.cancel;
  const changeMeasureMode = useCallback((mode: MeasureMode | null) => {
    if (mode !== null) { stopScaleTool(); cancelLayerPick?.(); }
    setMeasureMode(mode);
  }, [stopScaleTool, cancelLayerPick]);
  // …και η «Επιλογή από το σχέδιο» κλείνει μέτρηση και βαθμονόμηση (το κλικ της ανήκει σε ΕΝΑ εργαλείο).
  const layerPickActive = layers.panel?.pick.active === true;
  useEffect(() => { if (layerPickActive) { setMeasureMode(null); stopScaleTool(); } }, [layerPickActive, stopScaleTool]);
  useEffect(() => { if (scaleTool.active) cancelLayerPick?.(); }, [scaleTool.active, cancelLayerPick]);
  // SPEC-237C: Canvas hover/click hit-testing (extracted hook — SRP + file-size SSoT)
  const {
    hoveredOverlayUnitId,
    handleCanvasMouseMove,
    handleCanvasClick,
    handleCanvasMouseLeave,
  } = useFloorplanOverlayHitTest({
    canvasRef: inlineCanvasRef, overlays, isDxf, isRaster, currentBounds, rasterBounds,
    overlayAABBs, zoom: inlineZP.zoom, panOffset: inlineZP.panOffset, onHoverOverlay, onClickOverlay,
  });
  // SPEC-237C: Effective highlight = external (list hover) OR local (canvas hover)
  const effectiveHighlightId = highlightedOverlayUnitId || hoveredOverlayUnitId;
  // NAVIGATION — ‹ 1/2 › + ←/→ ανήκουν στο ΕΝΑ `FileSequenceNav` (ADR-912 §12.17)· η σειρά = ο πίνακας που δείχνεται.
  // ⚠️ ADR-241 (2026-09-11): ΚΑΝΕΝΑΣ κλάδος Escape εδώ — την πλήρη οθόνη την κατέχει ο Radix `<Dialog>`.
  const sequence = useMemo(
    () => floorplanSequenceOf(floorplanFiles, currentIndex, setCurrentIndex),
    [floorplanFiles, currentIndex],
  );
  // FULLSCREEN
  const handleOpenFullscreen = useCallback(() => {
    fullscreen.enter();
  }, [fullscreen]);
  const handleCloseFullscreen = useCallback(() => {
    fullscreen.exit();
  }, [fullscreen]);
  // CANVAS RENDERING — inline + modal (DXF or PDF, overlays unified)
  // Resolver: propertyLabels Map → OverlayLabel for the highlighted polygon.
  const getOverlayLabel = useCallback(
    (overlay: { linked?: { propertyId?: string } }) => {
      const pid = overlay.linked?.propertyId;
      if (!pid || !propertyLabels) return null;
      return propertyLabels.get(pid) ?? null;
    },
    [propertyLabels],
  );

  // ADR-420 — BIM entities are scoped by the durable building-storey `floorId`
  // (a floor-scoped file's `entityId`), not the volatile file id. Query with the
  // SAME scope the editor's persistence services use, else imported entities
  // (whose `floorplanId` mirrors `floorId`) are silently missed. File id stays as
  // provenance/fallback for project/building-level canvases with no floor bound.
  const bimScope = isDxf && currentFile
    ? {
        projectId: currentFile.projectId ?? null,
        floorId: currentFile.entityType === 'floor' ? (currentFile.entityId ?? null) : null,
        floorplanId: floorplanId ?? currentFile.id ?? null,
      }
    : null;
  const bimEntities = useFloorplanBimEntities(bimScope);
  // ADR-370 Phase 11 — the read-only 3D toggle + overlay source their BIM entities
  // from the loaded scene (SSoT), NOT the projectId-scoped Firestore feed: that feed
  // is structurally empty on the public page (no projectId, and an unauthenticated
  // visitor cannot query Firestore). Geometry is rehydrated from params.
  const sceneBim = useMemo(
    () => buildSceneBimSnapshot(loadedScene?.entities as unknown as readonly Entity[] | undefined),
    [loadedScene],
  );
  // ADR-370 Phase 12 — the DXF linework for the read-only 3D overlay. Reuses the SAME
  // WeakMap-cached DxfScene the 2D pass built (`getFloorplanDxfScene`), so BIM + DXF stack
  // in 3D with one conversion and the cut-plane has geometry to clip.
  const dxf3DScene = useMemo(
    () => (isDxf && loadedScene?.entities?.length ? getFloorplanDxfScene(loadedScene) : null),
    [isDxf, loadedScene],
  );
  // ADR-912 §12.17 — ό,τι χρειάζεται η γραμμή εργαλείων για το DXF, σε ΕΝΑ αντικείμενο (στενή ⇄ φαρδιά το διαβάζουν ίδια).
  const toolbarDxf = useMemo<FloorplanToolbarDxf | null>(() => (isDxf ? {
    drawingMode,
    onToggleDrawingMode: () => setDrawingMode((prev) => (prev === 'dark' ? 'light' : 'dark')),
    inkColor,
    onInkChange: setInkColor,
    bim3D: sceneBim.hasAny ? { active: show3D, onToggle: () => setShow3D((v) => !v) } : null,
  } : null), [isDxf, drawingMode, inkColor, sceneBim.hasAny, show3D]);
  // ADR-340 — στρώση λεπτομέρειας PDF ανά viewport (βαθύ ζουμ: μόνο το ορατό, αφού ηρεμήσει η κίνηση).
  const inlineDetail = useFloorplanPdfDetail({
    canvasRef: inlineCanvasRef, enabled: true, page: pdfPage, baseResolution: pdfBaseResolution,
    visibilityRevision: pdfVisibilityRevision, zoom: inlineZP.zoom, panOffset: inlineZP.panOffset,
  });
  const modalDetail = useFloorplanPdfDetail({
    canvasRef: modalCanvasRef, enabled: fullscreen.isFullscreen, page: pdfPage, baseResolution: pdfBaseResolution,
    visibilityRevision: pdfVisibilityRevision, zoom: modalZP.zoom, panOffset: modalZP.panOffset,
  });
  useFloorplanCanvasRender({
    canvasRef: inlineCanvasRef, enabled: true, isDxf, isRaster, loadedScene, rasterImage, rasterBounds,
    currentBounds, zoom: inlineZP.zoom, panOffset: inlineZP.panOffset, drawingMode, inkColor,
    overlays, highlightedUnitId: effectiveHighlightId, getOverlayLabel,
    bimEntities, rasterDetail: inlineDetail, hiddenLayers: layers.dxfHidden, layerHighlight: layers.highlight,
  });
  useFloorplanCanvasRender({
    canvasRef: modalCanvasRef, enabled: fullscreen.isFullscreen, isDxf, isRaster, loadedScene,
    rasterImage, rasterBounds, currentBounds, zoom: modalZP.zoom, panOffset: modalZP.panOffset,
    drawingMode, inkColor, overlays, highlightedUnitId: effectiveHighlightId, getOverlayLabel,
    firstRenderDelay: 280, bimEntities, rasterDetail: modalDetail, hiddenLayers: layers.dxfHidden,
    layerHighlight: layers.highlight,
  });
  // ACTIONS
  const { handleDownload: enterpriseDownload } = useFileDownload();
  const handleDownload = useCallback(() => {
    if (!currentFile) return;
    if (onDownload) {
      onDownload(currentFile);
    } else {
      enterpriseDownload(currentFile);
    }
  }, [currentFile, onDownload, enterpriseDownload]);

  const handleDelete = useCallback(async () => {
    if (!currentFile || !onDelete) return;
    await onDelete(currentFile);
    if (currentIndex >= floorplanFiles.length - 1) {
      setCurrentIndex(Math.max(0, currentIndex - 1));
    }
  }, [currentFile, onDelete, currentIndex, floorplanFiles.length]);

  // EMPTY STATE

  if (floorplanFiles.length === 0) {
    return (
      <section
        className={cn('flex flex-col items-center justify-center h-64', className)}
        role="status"
        aria-label={emptyMessage || t('floorplan.noFloorplans')}
      >
        <Map className={cn(iconSizes.xl, colors.text.muted, 'mb-2')} aria-hidden="true" />
        <p className={cn('text-sm', colors.text.muted)}>
          {emptyMessage || t('floorplan.noFloorplans')}
        </p>
      </section>
    );
  }

  // VIEWER CONTENT — reusable for inline + fullscreen

  const anyLoading = isLoading || isPdfLoading || isImageLoading;
  const anyError = sceneError || pdfError || imageError;
  const showCanvas = (isDxf && loadedScene && !isEmpty) || (isRaster && rasterImage && rasterBounds);
  const picking = layerPickActive;
  const layersPanel = layersOpen ? layers.panel : null;
  const closeLayers = () => setLayersOpen(false);

  function renderViewerContent(
    zp: ReturnType<typeof useZoomPan>,
    canvasRef: React.Ref<HTMLCanvasElement>,
    viewClassName?: string,
    enableHitTesting?: boolean,
    overlayContent?: React.ReactNode,
  ) {
    return (
      <figure
        ref={zp.containerRef}
        {...zp.handlers}
        className={cn('flex-1 min-h-0 relative overflow-hidden bg-muted/30 select-none', zp.cursorClass, zp.touchClass, viewClassName)}
      >
        {anyLoading && (
          <section className="absolute inset-0 flex flex-col items-center justify-center bg-background/80 z-10">
            <AnimatedSpinner size="large" />
            <span className="mt-2 text-sm">{t('floorplan.loading')}</span>
          </section>
        )}
        {anyError && !anyLoading && (
          <section className="absolute inset-0 flex flex-col items-center justify-center">
            <Map className={cn(iconSizes.xl, 'text-destructive mb-2')} aria-hidden="true" />
            <span className="text-sm text-destructive">{anyError}</span>
          </section>
        )}
        {showCanvas && !anyLoading && !anyError && (
          <canvas
            ref={canvasRef}
            className={cn('w-full h-full', picking ? 'cursor-crosshair' : enableHitTesting && effectiveHighlightId ? 'cursor-pointer' : '')}
            style={canvasUtilities.geoInteractive.canvasFullDisplay()}
            aria-label={t('floorplan.canvasAlt', { fileName: currentFile?.displayName })}
            onMouseMove={enableHitTesting && !measureMode && !picking ? handleCanvasMouseMove : undefined}
            onClick={picking ? (event) => layerPick?.pickAtCanvas(event, zp.zoom, zp.panOffset)
              : enableHitTesting && !measureMode ? handleCanvasClick : undefined}
            onMouseLeave={enableHitTesting && !measureMode && !picking ? handleCanvasMouseLeave : undefined}
          />
        )}
        {showCanvas && !anyLoading && !anyError && (measureMode || (enableHitTesting && scaleTool.active)) && (
          <MeasureToolOverlay
            mode={measureMode ?? 'distance'}
            onCapture={enableHitTesting && scaleTool.active ? scaleTool.capture : undefined}
            sceneBounds={isDxf ? currentBounds : null}
            rasterSize={isRaster ? rasterBounds : null}
            zoom={zp.zoom}
            panOffset={zp.panOffset}
            unitsPerMeter={measureUnitsPerMeter} scopeKey={floorplanId ?? currentFile?.id ?? null}
            findSnapPoint={(worldPt, screenScale) => snapFinder(worldPt, screenScale)}
          />
        )}
        {showCanvas && !anyLoading && !anyError && enableHitTesting && scaleTool.active && (
          <ScaleCalibrationPanel tool={scaleTool} className="absolute left-2 top-2" />
        )}
        {isDxf && isEmpty && !anyLoading && !anyError && (
          <section className="absolute inset-0 flex flex-col items-center justify-center">
            <Map className={cn(iconSizes.xl, 'mb-2', colors.text.muted)} aria-hidden="true" />
            <span className={cn("text-sm", colors.text.muted)}>{t('preview.dxfEmpty')}</span>
          </section>
        )}
        {isDxf && !anyLoading && !anyError && !loadedScene && currentFile?.processedData && (
          <section className="absolute inset-0 flex flex-col items-center justify-center">
            <Map className={cn(iconSizes.xl, 'text-warning mb-2')} aria-hidden="true" />
            <span className={cn("text-sm", colors.text.muted)}>{t('floorplan.noSceneData')}</span>
          </section>
        )}
        {isDxf && !currentFile?.processedData && !loadedScene && !anyLoading && !anyError && (
          <section className="flex flex-col items-center justify-center h-full">
            <AnimatedSpinner size="large" />
            <span className="mt-2 text-sm">{t('floorplan.processing')}</span>
          </section>
        )}
        {overlayContent}
      </figure>
    );
  }

  // RENDER

  return (
    <>
      <article className={cn('flex flex-col h-full', className)} role="region" aria-label={t('floorplan.galleryLabel')}>
        <FloorplanGalleryToolbar
          sequence={sequence}
          fileName={currentFile?.displayName ?? null}
          fileExt={currentFile?.ext || ''}
          file={currentFile}
          zp={inlineZP}
          onOpenFullscreen={handleOpenFullscreen}
          dxf={toolbarDxf}
          layers={toolbarLayers}
          measureMode={measureMode}
          onMeasureModeChange={changeMeasureMode}
          measureScopeKey={floorplanId ?? currentFile?.id ?? null}
          dxfFileId={isDxf ? viewedFileId : null}
          scaleTool={isRaster ? scaleTool : null}
          onDownload={handleDownload}
          downloadDisabled={!currentFileUrl}
          onDelete={onDelete ? handleDelete : undefined}
        />
        <FloorplanLayersDock model={fullscreen.isFullscreen ? null : layersPanel} onClose={closeLayers}>
          {renderViewerContent(inlineZP, inlineCanvasRef, layout === 'fill' ? 'min-h-0' : 'min-h-[500px]', true,
            show3D && isDxf ? (
              <Bim3DReadOnlyOverlay
                bimSnapshot={sceneBim}
                dxfScene={dxf3DScene}
                projectId={projectId}
                onClose={() => setShow3D(false)}
              />
            ) : undefined,
          )}
        </FloorplanLayersDock>
      </article>

      {/* FULLSCREEN MODAL (ADR-241 — direct Dialog composition) */}
      <Dialog open={fullscreen.isFullscreen} onOpenChange={(open) => { if (!open) fullscreen.exit(); }}>
        <DialogContent size="fullscreen" hideCloseButton className="flex flex-col p-0 gap-0">
          <DialogTitle className="sr-only">{t('floorplan.gallery')}</DialogTitle>
          <header className="flex items-center justify-between shrink-0 border-b px-4 py-2">
            <span className="flex items-center gap-2 px-2">
              {getFileIcon(currentFile?.ext || '')}
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="font-medium truncate max-w-[300px]">{currentFile?.displayName || t('floorplan.untitled')}</span>
                </TooltipTrigger>
                <TooltipContent>{currentFile?.displayName}</TooltipContent>
              </Tooltip>
            </span>
            <nav className="flex items-center gap-1 ml-auto" aria-label={t('floorplan.actions')}>
              {toolbarLayers && <FloorplanLayersToggle layers={toolbarLayers} />}
              <FloorplanGalleryZoomControls zp={modalZP} showClose onCloseFullscreen={handleCloseFullscreen} />
            </nav>
          </header>
          <section className="flex-1 min-h-0 flex flex-col overflow-auto">
            <FloorplanLayersDock model={layersPanel} onClose={closeLayers}>
              {renderViewerContent(modalZP, modalCanvasRef)}
            </FloorplanLayersDock>
          </section>
        </DialogContent>
      </Dialog>

    </>
  );
}

export default FloorplanGallery;
