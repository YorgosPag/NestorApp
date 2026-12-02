"use client";

import { useEffect, useRef, useSyncExternalStore, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useAuth } from '@/auth/hooks/useAuth';
import { useActiveProjectScope } from '../../systems/levels/hooks/useActiveProjectScope';
import { ThreeJsSceneManager } from '../scene/ThreeJsSceneManager';
// ADR-453 — register the live manager so the print engine can snapshot the 3D view.
import { setActiveSceneManager } from '../scene/active-scene-manager-registry';
import { useViewMode3DStore, selectIs3D } from '../stores/ViewMode3DStore';
import type { ReducedMotionOverride } from '../accessibility/use-reduced-motion';
import { LIGHT_PRESETS } from '../lighting/lighting-presets';
import { useBim3DEntitiesStore, type Bim3DEntities } from '../stores/Bim3DEntitiesStore';
import { useQuickProperties3DStore } from '../stores/QuickProperties3DStore';
import { useSelection3DStore } from '../stores/Selection3DStore';
// ADR-402/532 — cross-mode selection: read the universal 2D selection to hydrate 3D on entry,
// and suppress the 3D→universal push while resetting local 3D state on exit.
import { SelectedEntitiesStore } from '../../systems/selection/SelectedEntitiesStore';
import { withSuppressed3DToUniversalSync } from '../systems/selection/use-3d-selection-universal-bridge';
// ADR-539 — Cinema 4D «Polygon Mode»: per-face χρώμα/υλικό toggle + material library (leaf).
import { PolygonModeToggle3D } from './PolygonModeToggle3D';
import { clearSceneBboxGetter, setSceneBboxGetter } from '../stores/SceneBboxProvider';
import { useBuildingFloors3DSync } from '../../components/dxf-layout/useBuildingFloors3DSync';
import { CutPlaneSlider3DLeaf } from './CutPlaneSlider3DLeaf';
import { Section2DPanel } from '../panels/Section2DPanel';
import { BimViewport3DRenderPanel } from './BimViewport3DRenderPanel';
import { ViewCubeContextMenu } from './view-cube/view-cube-context-menu';
import { Grip3DVertexContextMenu } from './grips/Grip3DVertexContextMenu';
import { FaceContextMenu } from './grips/FaceContextMenu';
// ADR-535/538/542/543/544/545 — cluster of Canvas2D overlays (grips, DXF hover glow, CAD
// crosshair, snap marker, wall HUD, ambient tracking, column placement) drawn with the SAME
// 2D painters projected through the perspective camera. Extracted as a leaf for N.7.1.
import { BimViewport3DCanvasOverlays } from './BimViewport3DCanvasOverlays';
import { useBim3DViewCubePrefs } from './use-bim3d-viewcube-prefs';
import { use3DShortcuts } from '../shortcuts/use3DShortcuts';
import { FocusIndicator3D } from '../accessibility/FocusIndicator3D'; import { AriaLiveRegion } from '../accessibility/AriaLiveRegion';
import { CropRegionOverlay } from '../render/crop-region/CropRegionOverlay';
import { useCropRegionTool } from '../render/crop-region/useCropRegionTool';
import { useBimEntityProxyAccessibility } from '../accessibility/use-bim-entity-proxy-accessibility';
import { useAnimationQueueProcessor } from '../animation/animation-queue-processor'; import { renderFailureI18nKey, renderFailureI18nParams } from '../animation/render-failure'; import { useWaypointDragInteraction } from '../animation/use-waypoint-drag-interaction';
import { useBim3DEditInteraction } from '../animation/use-bim3d-edit-interaction'; import { useBim3DDxfEditInteraction } from '../animation/use-bim3d-dxf-edit-interaction';
import { useBim3DPlacementAndPickHooks } from './use-bim3d-placement-and-pick-hooks';
import { BimViewport3DProjectedOverlays } from './BimViewport3DProjectedOverlays';
import { useNotifications } from '@/providers/NotificationProvider';
import { useBim3DStoreSync } from './use-bim3d-store-sync'; import { useBim3DVgResync } from './use-bim3d-vg-resync'; import { useBim3DMultiFloorSync } from './use-bim3d-multifloor-sync';
import { resyncBimScene } from '../scene/bim3d-resync'; import { resyncDxfOverlay } from '../scene/dxf-overlay-resync';
import type { DxfScene } from '../../canvas-v2/dxf-canvas/dxf-types';
import { useBim3DPointerHandlers } from './use-bim3d-pointer-handlers';
// ADR-692 — window/crossing marquee selection (drag-rectangle) for the 3D viewport.
import { useBim3DMarqueeHandlers } from './use-bim3d-marquee-handlers'; import { Marquee3DOverlay } from './Marquee3DOverlay';
// ADR-539 Φ2 — Cinema 4D «Polygon Mode» HTML5 drag-drop υλικού πάνω σε όψη (drop target).
import { usePolygonDragDrop } from './use-polygon-drag-drop';
// ADR-539 Φ4a — Cinema 4D «Polygon Mode» keyboard copy/paste εμφάνισης όψης (face + entity).
import { usePolygonClipboardShortcuts } from './use-polygon-clipboard-shortcuts';
import { useBim3DRenderControls } from './use-bim3d-render-controls';
import { UnifiedFrameScheduler, RENDER_PRIORITIES } from '../../rendering/core/UnifiedFrameScheduler';
import { subscribeDevicePixelRatio } from '../../systems/cursor/device-pixel-ratio'; // ADR-549 Phase 7
import { useCrosshairCursor } from '../../systems/cursor/useCrosshairCursor'; // ADR-549 Phase 8 (hardware cursor)
import { recordSchedulerFrame } from '../scene/bim3d-perf-diag'; // 🔬 ADR-549 Phase 0 (revertible)
// ADR-400 §3D — persist/restore the 3D camera view (URL deep-link + localStorage) across reload + 2D↔3D toggle.
import { attachCamera3DPersistence } from './camera3d-persistence-wiring';

// ── BimViewport3DInner ─────────────────────────────────────────────────────────────
// ADR-040 micro-leaf compliant: subscribes to ViewMode3DStore (not high-freq),
// renders ≤1 canvas element. Ownership: ThreeJsSceneManager handles Three.js.
//
// ADR-371: optional props let Properties read-only pipeline mount the same
// viewport without ProjectHierarchyProvider and without global entity store.
// Default behavior (no props) = legacy /dxf/viewer path (canvas-layer-stack-3d-leaf).

export interface BimViewport3DProps {
  /** Override projectId — required for render uploads. Falls back to the open document's project (ADR-957 §3.4). */
  projectId?: string | null;
  /** Read-only mode: hides render button, dialog, progress overlay. Floors/Lighting/Quality panel stays visible. */
  readOnly?: boolean;
  /** External BIM entity feed (Properties read-only). When provided, replaces Bim3DEntitiesStore subscription. */
  bimEntities?: Bim3DEntities | null;
  /**
   * ADR-370 Phase 12 — external DXF floor-plan overlay feed (Properties read-only 3D).
   * The read-only page never mounts the editor shell that populates `DxfOverlay3DStore`,
   * so in `externalEntitiesMode` the overlay is fed straight from this prop through the
   * SAME `syncDxfOverlay` → `DxfToThreeConverter` path the editor uses (zero new converter).
   */
  dxfScene?: DxfScene | null;
  /** Controlled visibility — overrides global ViewMode3DStore when provided (ADR-371 read-only). */
  visible?: boolean;
  /** Called when user clicks the ← 2D exit button in readOnly mode. */
  onClose?: () => void;
}

export function BimViewport3DInner({ projectId: projectIdProp, readOnly = false, bimEntities, dxfScene, visible, onClose }: BimViewport3DProps = {}) {
  const { t, i18n } = useTranslation('bim3d');
  const containerRef = useRef<HTMLDivElement>(null);
  const managerRef = useRef<ThreeJsSceneManager | null>(null);
  const errorRef = useRef<string | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** ADR-040 Phase XXIII — handle to unregister BIM 3D scene from UnifiedFrameScheduler. */
  const unregisterSchedulerRef = useRef<(() => void) | null>(null);
  const [canvasEl, setCanvasEl] = useState<HTMLCanvasElement | null>(null);
  const [renderDialogOpen, setRenderDialogOpen] = useState(false);
  const { user } = useAuth();
  const activeProject = useActiveProjectScope(); // ADR-957 §3.4 — το έργο του ΑΝΟΙΧΤΟΥ εγγράφου, όχι του διαλόγου
  const projectId = projectIdProp ?? activeProject.projectId;
  const externalEntitiesMode = bimEntities !== undefined;

  // ADR-369 Q2.2 — feed buildings + floors to store whenever project changes.
  useBuildingFloors3DSync(projectId);

  // ADR-549 Phase 8 — HARDWARE-CURSOR crosshair: draw the crosshair as the OS cursor on the
  // viewport container (overrides the `cursor-none` class) → perfect 1:1 tracking like the ViewCube
  // «hand», with zero compositor-present latency. Colour/width/pickbox from cursor settings.
  useCrosshairCursor(containerRef);

  // Low-frequency store subscriptions (user-triggered entity changes — not 60fps)
  const is3DFromStore = useSyncExternalStore(
    useViewMode3DStore.subscribe,
    () => selectIs3D(useViewMode3DStore.getState()),
    () => false,
  );
  // ADR-371: `visible` prop overrides global store (read-only Properties pipeline).
  const effectiveVisible = visible !== undefined ? visible : is3DFromStore;

  // ADR-366 Phase 4.3 / C.5 — ViewCube compass + accessibility prefs (extracted hook, N.7.1).
  const { compassVisible, contextMenuPos, setContextMenuPos, handleToggleCompass } =
    useBim3DViewCubePrefs(managerRef, user?.uid, effectiveVisible);

  const isRendering = useSyncExternalStore(
    useViewMode3DStore.subscribe,
    () => useViewMode3DStore.getState().mode === '3d-final',
    () => false,
  );

  // Mount / unmount Three.js scene.
  // Initial data sync happens HERE, immediately after manager creation — the only
  // safe moment where managerRef.current is guaranteed non-null. The [] subscription
  // effects below run on component mount (is3D still false → manager null) so their
  // getState() calls would be no-ops; correct sync must live in this [is3D] effect.
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !effectiveVisible) return;

    try {
      managerRef.current = new ThreeJsSceneManager(container);
    } catch (err) {
      errorRef.current = err instanceof Error ? err.message : String(err);
      return;
    }

    // ADR-040 Phase XXIII / ADR-366 Phase 4.2 — BIM 3D scene driven by the master rAF.
    // Industry-standard pattern (Forge Viewer SDK / Three.js Editor / iModel.js /
    // AutoCAD Web): single master rAF + per-subsystem dirty-check + on-demand render.
    unregisterSchedulerRef.current = UnifiedFrameScheduler.register(
      'bim-3d-scene',
      'BIM 3D Scene',
      RENDER_PRIORITIES.NORMAL,
      (deltaTime) => managerRef.current?.tick(performance.now(), deltaTime),
      () => managerRef.current?.isSceneDirty() ?? false,
    );
    // 🔬 ADR-549 Phase 0 (REVERTIBLE) — push per-frame scheduler metrics into the diag from THIS
    // (the running) instance. A diag-side onFrame can land on a dev/HMR-duplicated dead module.
    UnifiedFrameScheduler.configure({ collectMetrics: true });
    const schedDiagUnsub = UnifiedFrameScheduler.onFrame((m) => recordSchedulerFrame(m));

    setCanvasEl(managerRef.current.getRendererCanvas());
    // ADR-453 — expose this manager to the print engine (cleared on unmount).
    setActiveSceneManager(managerRef.current);

    // ADR-366 §C.1.b — bridge real scene bbox σε `useDxfViewerCallbacks` animation actions.
    setSceneBboxGetter(() => managerRef.current?.getSceneFramingBounds() ?? null);

    // ADR-400 §3D — persist/restore the 3D camera view (URL deep-link + per-level localStorage)
    // across reload + 2D↔3D toggle. Restores BEFORE the initial DXF auto-fit (extracted, N.7.1).
    const camera3dPersistence = attachCamera3DPersistence(managerRef.current);

    // Initial entity sync — ADR-399 scope-aware SSoT (single active level OR the
    // stacked building). External prop overrides global store when provided (ADR-371).
    const initialFloorModes = useViewMode3DStore.getState().floorVisibilityModes;
    resyncBimScene(managerRef.current, { externalEntitiesMode, bimEntities });
    // ADR-399 Phase B — scope-aware (single active overlay OR stacked per-floor plans).
    // ADR-370 Phase 12 — the read-only Properties pipeline never populates
    // `DxfOverlay3DStore` (no editor shell), so feed the overlay straight from the
    // `dxfScene` prop through the SAME converter path. The store branch stays for
    // the live /dxf/viewer pipeline (external prop absent).
    if (externalEntitiesMode) managerRef.current.syncDxfOverlay(dxfScene ?? null);
    else resyncDxfOverlay(managerRef.current);

    // ADR-382 Phase C — post-hoc apply preserves ghost styling + defense-in-depth
    // for floor-mode toggles between rebuilds. Hide is handled pre-mesh in sync().
    if (initialFloorModes.size > 0) managerRef.current.applyFloorVisibility(initialFloorModes);

    // ADR-402/532 — cross-mode selection persistence: mirror the universal 2D selection into 3D
    // now that the meshes exist, so entities picked in 2D stay selected (and outlined) in 3D.
    // Skipped for the read-only Properties pipeline (its own isolated context, ADR-371).
    if (!externalEntitiesMode) {
      managerRef.current.hydrateSelectionFromUniversal(SelectedEntitiesStore.getSelectedEntityIds());
    }

    // Apply current lighting preset immediately.
    const { sunPreset } = useViewMode3DStore.getState();
    managerRef.current.applyLightPreset(LIGHT_PRESETS[sunPreset]);

    // ResizeObserver: propagate container size changes
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry || !managerRef.current) return;
      const { width, height } = entry.contentRect;
      managerRef.current.resize(width, height);
    });
    observer.observe(container);

    // ADR-549 Phase 7 — DPR change (monitor/scaling switch) fires no ResizeObserver; re-apply the
    // renderer pixel ratio so the WebGL drawing buffer never stays sized for the old dpr.
    const unsubDpr = subscribeDevicePixelRatio(() => managerRef.current?.syncDevicePixelRatio());

    return () => {
      observer.disconnect();
      unsubDpr();
      // ADR-400 §3D — flush any pending camera persist BEFORE the manager is disposed (a 2D toggle
      // or unmount is itself the "save moment"), then detach the settle callback.
      camera3dPersistence.dispose();
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      setCanvasEl(null);
      useQuickProperties3DStore.getState().clearHover();
      // ADR-402/532 — reset the LOCAL 3D selection state on leaving 3D, but NEVER let it propagate
      // to the universal truth: wrapped in the suppress guard so the 3D→universal bridge does not
      // fire `replaceEntitySelection([])` and wipe the 2D selection (raw DXF/BIM) on the round-trip.
      // Timing-independent (does not rely on the bridge's mode-guard reading mode==='2d' in time).
      withSuppressed3DToUniversalSync(() => useSelection3DStore.getState().clearSelection());
      clearSceneBboxGetter();
      setActiveSceneManager(null); // ADR-453 — print engine can no longer snapshot 3D.
      // ADR-040 Phase XXIII — unregister from scheduler BEFORE disposing the manager
      // so no in-flight tick can race a disposed Three.js renderer.
      unregisterSchedulerRef.current?.();
      unregisterSchedulerRef.current = null;
      schedDiagUnsub(); // 🔬 ADR-549 Phase 0 (revertible)
      managerRef.current?.dispose();
      managerRef.current = null;
      errorRef.current = null;
    };
  }, [effectiveVisible]);

  // Ongoing subscriptions: fire when store data changes AFTER 3D mode is active.
  // ADR-371: skipped when external bimEntities prop drives the scene.
  useEffect(() => {
    if (externalEntitiesMode) return;
    // ADR-399 — scope-aware: 'single' rebuilds the active level; 'all' rebuilds
    // the stacked building from the current multi-floor source snapshot.
    return useBim3DEntitiesStore.subscribe(() => {
      resyncBimScene(managerRef.current, { externalEntitiesMode: false });
    });
  }, [externalEntitiesMode]);

  // Building visibility: re-apply whenever modes change (no full rebuild needed).
  useEffect(() => {
    if (externalEntitiesMode) return;
    return useBim3DEntitiesStore.subscribe(
      (s) => s.buildingVisibilityModes,
      (modes) => { managerRef.current?.applyBuildingVisibility(modes); },
    );
  }, [externalEntitiesMode]);

  useBim3DVgResync(managerRef, externalEntitiesMode, bimEntities);

  // ADR-371: external entity feed — push prop changes into the scene.
  useEffect(() => {
    if (!externalEntitiesMode) return;
    resyncBimScene(managerRef.current, { externalEntitiesMode: true, bimEntities });
  }, [externalEntitiesMode, bimEntities]);

  // ADR-370 Phase 12 — external DXF overlay feed — push prop changes into the scene
  // (mirrors the BIM external-feed effect above; no-op on the live /dxf/viewer path).
  useEffect(() => {
    if (!externalEntitiesMode) return;
    managerRef.current?.syncDxfOverlay(dxfScene ?? null);
  }, [externalEntitiesMode, dxfScene]);

  useBim3DStoreSync(managerRef);
  // ADR-399 Phase B — multi-floor ("Όλοι οι όροφοι") aggregation + sync wiring.
  useBim3DMultiFloorSync(managerRef, externalEntitiesMode, bimEntities);

  // ADR-366 §B.4/§B.6 — final-render control callbacks (extracted hook, N.7.1).
  const { handleRenderConfirm, handleRenderCancel, handleCalibrateSample } =
    useBim3DRenderControls({ managerRef, user, projectId });

  // Phase 9 / C.5: entity DOM proxy + keyboard navigator (accessibility for AT).
  useBimEntityProxyAccessibility({
    containerRef,
    managerRef,
    effectiveVisible,
    externalEntitiesMode,
  });

  // Phase 9 / C.1.b — Waypoint 3D drag interaction. Wires pointer events on
  // the renderer canvas to the WaypointDragController; only active when
  // AnimationStore.toolActive === true (controller listeners attach/detach).
  useWaypointDragInteraction({ managerRef, canvasEl });

  // ADR-402 §Sub-Phase 2 — BIM move gizmo (G). Mounts the floor-plane move
  // handle + pointer drag → view-agnostic MoveEntityCommand (auto-resync,
  // openings cascade). Disabled when there is no levels context (ADR-371).
  useBim3DEditInteraction({ managerRef, canvasEl });

  // ADR-537 — RAW DXF (line/polyline/circle/arc) selection + grip editing in 3D with
  // the SAME grips + commit as 2D. Mutually exclusive with the BIM edit path above
  // (grips seated only when there is no BIM selection + a single dxf entity is selected).
  useBim3DDxfEditInteraction({ managerRef, canvasEl });

  // ADR-403/406/410/408/401/363 — all 3D placement and pick hooks (aggregated,
  // N.7.1): column, MEP fixtures, furniture, electrical panel, manifold, segment,
  // radiator, boiler, attach-pick, beam-from-wall, wire waypoint editing.
  useBim3DPlacementAndPickHooks({ managerRef, canvasEl });

  // Phase 9 / C.1.c — Animation render queue driver. Mounted once; subscribes
  // to RenderQueueStore and drives the MP4 encode pipeline when a job is queued.
  const notifications = useNotifications();
  useAnimationQueueProcessor({
    managerRef,
    companyId: user?.companyId ?? null,
    projectId: projectId ?? null,
    userId: user?.uid ?? null, userName: user?.displayName ?? undefined, // ADR-957 §3.7 — δημιουργός του αρχείου έργου
    callbacks: {
      onRenderStarted: (name) =>
        notifications.info(t('animation.notification.renderStarted', { name })),
      onRenderCompleted: (name) =>
        notifications.success(t('animation.notification.renderCompleted', { name })),
      onRenderFailed: (name, code) =>
        notifications.error(t('animation.notification.renderFailed', { name, reason: t(renderFailureI18nKey(code), renderFailureI18nParams(i18n.language)) })),
      onRenderCancelled: (name) =>
        notifications.info(t('animation.notification.renderCancelled', { name })),
    },
  });

  // Phase 9 / C.5.Q5: sync reduced-motion override from store → ThreeJsSceneManager.
  useEffect(() => {
    return useViewMode3DStore.subscribe(
      (s) => s.accessibilityReducedMotion,
      (override) => { managerRef.current?.setReducedMotionOverride(override as ReducedMotionOverride); },
    );
  }, []);

  const onCropRegionToggle = useCropRegionTool({ managerRef, active: effectiveVisible });
  use3DShortcuts({
    getManager: () => managerRef.current,
    active: effectiveVisible,
    onCropRegionToggle,
  });

  // Pointer interaction (hover-raycast + click-select + Alt+click pivot) — ADR-366 §A.6.Q5.
  const { handleMouseMove, handleClick, handleContextMenu, handleMouseLeave } = useBim3DPointerHandlers(
    managerRef,
    debounceTimerRef,
  );
  // ADR-692 — the drag-rectangle FSM (owns mousedown/up + threshold); hover/click stay above.
  const marquee = useBim3DMarqueeHandlers(managerRef);
  // ADR-539 Φ2 — drop-target handlers for dragging a material onto a face (no-op outside Polygon Mode).
  const { onDragOver: handlePolygonDragOver, onDrop: handlePolygonDrop } = usePolygonDragDrop(managerRef);
  // ADR-539 Φ4a — keyboard copy/paste face appearance (Ctrl+C/V face, Ctrl+Shift+C/V entity).
  usePolygonClipboardShortcuts();

  if (!effectiveVisible) return null;

  if (errorRef.current) {
    return (
      <div className="absolute inset-0 flex items-center justify-center bg-background text-destructive text-sm">
        {t('viewport.webglError')}
      </div>
    );
  }

  // z-50: float above all 2D canvas layers (z-[0..30]).
  // stopPropagation on React synthetic events: prevents 2D drawing handlers
  // (containerHandlers.onMouseDown etc.) from firing while in 3D mode.
  // Three.js camera DOM listeners still fire — DOM bubbling is unaffected by
  // React stopPropagation, so OrbitControls receives events normally.
  return (
    <>
      {/* Skip link — allows keyboard/AT users to bypass 3D content. */}
      <a
        href="#bim-3d-canvas-skip"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-[200] focus:rounded focus:bg-background focus:px-3 focus:py-1 focus:text-sm focus:shadow"
      >
        {t('aria.canvas.skipLink')}
      </a>
    <div
      className="absolute inset-0 z-50 cursor-default"
      role="application"
      aria-label={t('aria.canvas.rootLabel')}
      onMouseMove={(e) => { if (!marquee.handleMouseMove(e)) handleMouseMove(e); }}
      onMouseLeave={() => { marquee.handleMouseLeave(); handleMouseLeave(); }}
      onClick={(e) => { if (marquee.shouldSuppressClick()) return; handleClick(e); }}
      onDragOver={handlePolygonDragOver}
      onDrop={handlePolygonDrop}
      onMouseDown={marquee.handleMouseDown}
      onMouseUp={marquee.handleMouseUp}
      onContextMenu={(e) => { handleContextMenu(e); e.stopPropagation(); }}
      onDoubleClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      {/* Three.js appends renderer canvas + ViewCube canvas directly into this div.
          ADR-549 Phase 8: the hardware-cursor crosshair is set inline here by `useCrosshairCursor`
          (the three.js canvas child inherits it). The class is `cursor-crosshair` (NOT `cursor-none`)
          as a safety net: if the inline PNG cursor is ever dropped (e.g. rejected image, cleanup,
          pre-mount), the element falls back to a NATIVE crosshair instead of an invisible cursor.
          Sibling buttons/overlays keep the root's cursor-default. */}
      <div
        ref={containerRef}
        className="absolute inset-0 cursor-crosshair"
        role="presentation"
      />
      <CropRegionOverlay />
      {/* ADR-692 Φ1 — window/crossing rubber-band rectangle (thin leaf; subscribes to Marquee3DStore). */}
      <Marquee3DOverlay />
      {/* ADR-535/538/542/543/544/545 — Canvas2D overlay cluster (grips, DXF hover glow, CAD crosshair,
          snap marker, wall HUD, ambient tracking, column placement), each drawn with the SAME 2D
          painter projected through the perspective camera. */}
      <BimViewport3DCanvasOverlays managerRef={managerRef} />
      {/* Exit button top-left — clear of ViewCube at top-right (ADR-366 §9 Q1). */}
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            onClick={readOnly && onClose ? onClose : () => useViewMode3DStore.getState().toggle2D3D()}
            aria-label={t('modeToggle.aria')}
            className="absolute left-3 top-3 z-30 flex select-none items-center gap-1 rounded border border-white/20 bg-black/40 px-2 py-1 text-xs font-medium text-white/80 backdrop-blur-sm transition-colors hover:bg-black/60 hover:text-white"
          >
            <span aria-hidden="true">←</span>
            {' 2D'}
          </button>
        </TooltipTrigger>
        <TooltipContent>{t('modeToggle.tooltip3d')}</TooltipContent>
      </Tooltip>

      {/* ADR-539 — Cinema 4D «Polygon Mode»: toggle button + per-face material library (leaf). */}
      <PolygonModeToggle3D managerRef={managerRef} externalEntitiesMode={externalEntitiesMode} bimEntities={bimEntities} />
      {/* ADR-366 B.2.Q1 follow-up (Giorgio 2026-06-29) — the floating hover card was removed;
          the hovered BIM entity info now reads inline in the status bar (StatusBarBim3DHoverLeaf),
          right of the cursor coordinates. The hover store is still written here (pointer handler). */}

      {/* ADR-452 — cut-plane slider (3D mount); drives the horizontal section clip. */}
      <CutPlaneSlider3DLeaf />

      {/* ADR-435/483/344 — camera-projected DOM overlays (clash + ghost + M/V/N + text editor). */}
      <BimViewport3DProjectedOverlays managerRef={managerRef} canvasEl={canvasEl} />

      {/* ADR-366 §A.3 Q3 Phase 7.0B — 2D Live Section Panel (bottom strip, toggle from Section tab) */}
      <Section2DPanel />

      {/* Phase 4.3: ViewCube right-click context menu (compass toggle) */}
      <ViewCubeContextMenu
        anchor={contextMenuPos}
        compassVisible={compassVisible}
        onToggleCompass={handleToggleCompass}
        onClose={() => setContextMenuPos(null)}
      />

      {/* ADR-535 Φ4 — per-vertex reshape-grip context menu (delete / insert vertex). */}
      <Grip3DVertexContextMenu />
      {/* ADR-539 Φ3f — per-face context menu (Polygon Mode: clear / copy / paste appearance). */}
      <FaceContextMenu />

      {/* Phase 4.5 / A.7.Q1 — keyboard focus floating label (renders only when focused) */}
      {canvasEl && managerRef.current && (
        <FocusIndicator3D
          focusManager={managerRef.current.getKeyboardFocusManager()}
          getEntityData={(id) => managerRef.current?.getFocusedEntityData(id) ?? null}
          getCamera={() => managerRef.current?.getCamera() ?? null}
          getCanvas={() => canvasEl}
        />
      )}

      {/* ADR-366 §B.4/§B.6 — render trigger button, progress overlay, DXF-stream progress,
          and final-render dialog (extracted leaf, N.7.1). Suppressed pieces per readOnly. */}
      <BimViewport3DRenderPanel
        isRendering={isRendering}
        readOnly={readOnly}
        renderDialogOpen={renderDialogOpen}
        setRenderDialogOpen={setRenderDialogOpen}
        handleRenderConfirm={handleRenderConfirm}
        handleRenderCancel={handleRenderCancel}
        handleCalibrateSample={handleCalibrateSample}
        canvasEl={canvasEl}
      />

      {/* Performance HUD — ADR-366 §B.5.U: now mounted ONCE by UnifiedPerformanceHudLeaf
          (sibling of CanvasLayerStack3dLeaf) so the SAME HUD serves 2D and 3D. */}
      {/* Phase 8.0+8.1 / A.7.Q2 — ARIA live regions + entity descriptions on Tab focus */}
      <AriaLiveRegion
        focusManager={managerRef.current?.getKeyboardFocusManager() ?? null}
        getEntityData={managerRef.current ? (id) => managerRef.current!.getFocusedEntityData(id) : null}
      />
    </div>

    {/* Skip-link target — placed after the 3D viewport div. */}
    <span id="bim-3d-canvas-skip" tabIndex={-1} className="sr-only" aria-hidden="true" />
    </>
  );
}
