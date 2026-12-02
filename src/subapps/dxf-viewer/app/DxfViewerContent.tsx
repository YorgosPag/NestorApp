'use client';
import { useNotifications } from '../../../providers/NotificationProvider';
import { PANEL_LAYOUT } from '../config/panel-tokens';
import { useCopyToClipboard } from '@/hooks/useCopyToClipboard';
import { useFullscreen } from '@/hooks/useFullscreen';
import { FullscreenOverlay } from '@/core/containers/FullscreenOverlay';
import React from 'react';
import type { DxfViewerAppProps } from '../types';
import type { ToolType } from '../ui/toolbar/types';
import { useDxfViewerState } from '../hooks/useDxfViewerState';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { useLayerCommandShortcuts } from '../hooks/useLayerCommandShortcuts';
import { useCommandHistory } from '../core/commands/useCommandHistory';
import { useOverlayDrawing } from '../hooks/useOverlayDrawing';
import { useEventBus, EventBus } from '../systems/events/EventBus';
import { useEntityCreationManager } from '../systems/entity-creation';
import { useOverlayState } from '../hooks/state/useOverlayState';
import { useCanvasTransformState } from '../hooks/state/useCanvasTransformState';
import { useColorMenuState } from '../hooks/state/useColorMenuState';
import { useOverlayStore } from '../overlays/overlay-store';
// ADR-532 Stage B5 — orchestrator no longer subscribes to the selection set. It
// reads/mutates the SSoT store imperatively at event time; the reactive consumers
// moved to leaf hosts (DxfViewerTopBar / SelectionSideEffectsHost / SidebarSection
// / DxfViewerDialogs) that subscribe themselves.
import { SelectedEntitiesStore, useSelectionLevelReset } from '../systems/selection';
import { useLevelManager } from '../systems/levels/useLevels';
import { useActiveProjectScope } from '../systems/levels/hooks/useActiveProjectScope';
import { useBimRenderSettingsSync } from '../state/hooks/useBimRenderSettingsSync'; // ADR-375 B.2 — per-level BIM render settings
import { useStructuralSettingsSync } from '../state/hooks/useStructuralSettingsSync'; // ADR-456 2b — building-level structural code
// ADR-396 P7 — sync per-level thermal envelope spec into the store
import { useThermalEnvelopeSync } from '../state/hooks/useThermalEnvelopeSync';
// ADR-375 Phase C.1 — sync per-company pen table overrides into the resolver
import { useBimPenTableSync } from '../state/hooks/useBimPenTableSync';
import { useDimAssociationObserver } from '../hooks/dimensions/useDimAssociationObserver';
import { useGripContext } from '../providers/GripProvider';
import { useSemanticColors } from '@/ui-adapters/react/useSemanticColors';
import { type FloatingPanelHandle } from '../ui/FloatingPanelContainer';
import { MainContentSection, FloatingPanelsSection } from './dxf-viewer-lazy-components';
// Layout Components - Canvas V2
import { WorkspaceSidebarSlot } from '../layout/WorkspaceSidebarSlot'; // ADR-724 Φ3
import { WorkspaceSplitLayout } from '../layout/WorkspaceSplitLayout'; // ADR-724 Φ1
import { useResponsiveLayout } from '@/components/contacts/dynamic/hooks/useResponsiveLayout';
// ADR-040 Phase XXII.C: TransformContext duplicate SSoT removed. ImmediateTransformStore
// (Phase XIII) is the sole transform SSoT. Legacy React Context Provider deleted to kill
// per-notch useState cascade + duplicate EventBus.emit on wheel zoom.
// ✅ ADR-065 SRP: Extracted hooks
import { useDxfViewerCallbacks } from './useDxfViewerCallbacks';
import { useDxfViewerEffects } from './useDxfViewerEffects';
import { useToolAvailabilityNotifications } from './useToolAvailabilityNotifications';
import { installMepProposalAvailability } from '../ui/ribbon/hooks/bridge/mep-proposal-availability';
import { useDxfViewerNotifications } from '../hooks/useDxfViewerNotifications';
import { useStructuralAutoAttach } from '../hooks/useStructuralAutoAttach';
import { useColumnBeamPromote } from '../hooks/useColumnBeamPromote';
import { useStructuralAutoReinforce } from '../hooks/useStructuralAutoReinforce';
import { useStructuralAutoStudy } from '../hooks/useStructuralAutoStudy';
import { useProactiveOrganismReinforce } from '../hooks/useProactiveOrganismReinforce';
import { useProactiveMemberSizing } from '../hooks/useProactiveMemberSizing';
import { useStructuralLoadTakedown } from '../hooks/useStructuralLoadTakedown';
import { useProactiveStructuralLoads } from '../hooks/useProactiveStructuralLoads';
import { useProactiveTieBeamTieForce } from '../hooks/useProactiveTieBeamTieForce';
import { useProactiveStructuralAnalysis } from '../hooks/useProactiveStructuralAnalysis';
import { useStructuralAnalysisNotification } from '../hooks/useStructuralAnalysisNotification';
import { useStructuralSettingsRecompute } from '../hooks/useStructuralSettingsRecompute';
import { useStructuralFootingConnect } from '../hooks/useStructuralFootingConnect';
import { useDimensionModify } from '../hooks/useDimensionModify';
import { useStructuralComponentOverride } from '../hooks/useStructuralComponentOverride';
import { useStructuralOrganism } from '../hooks/useStructuralOrganism';
import { useStructuralRelevanceRouter } from '../hooks/useStructuralRelevanceRouter';
import { useFoundationLevelSync } from '../hooks/useFoundationLevelSync';
import { useCrossLevelStairwellOpenings } from '../hooks/data/useCrossLevelStairwellOpenings';
import { useColumnAdjacencyNotification } from '../hooks/useColumnAdjacencyNotification';
import { useAutoFoundationDesign } from '../hooks/useAutoFoundationDesign';
import { useStructuralOrganismNotification } from '../hooks/useStructuralOrganismNotification';
import { useViewportUrlSync } from '../hooks/canvas/useViewportUrlSync';
// 🏢 ADR-004 — restore the saved canvas background theme (CSS side) on a cold load, so it
// survives a hard refresh WITHOUT opening the lazy BackgroundCategory settings panel.
import { applySavedCanvasThemeCss } from '../config/canvas-theme';
// 📐 ADR-345 Fase 4: i18n for the "Coming Soon" toast on unwired ribbon buttons.
import { useTranslation } from '@/i18n/hooks/useTranslation';
// 📐 ADR-358 Phase 8: top-bar wrapper (RibbonRoot + persistence hosts) — N.7.1 size split
import { DxfViewerTopBar } from './DxfViewerTopBar';
// ADR-344 Phase 6.E: toolbar→CommandHistory always-on bridge. The selection→toolbar
// bridge (useTextToolbarSelectionSync) moved to SelectionSideEffectsHost (ADR-532
// Stage 5) — it was selection-reactive and re-rendered this orchestrator on click.
import { useTextToolbarCommandBridge } from '../ui/text-toolbar/hooks/useTextToolbarCommandBridge';
// ADR-658 M1 — «Μολύβι» freehand commit host (event → RDP-simplify → PolylineEntity, undoable).
import { useSketchFreehandCommit } from '../hooks/drawing/useSketchFreehandCommit';
import { use3DSelectionUniversalBridge } from '../bim-3d/systems/selection/use-3d-selection-universal-bridge';
// ✅ N.7.1 size split — extracted UI-state + ribbon assembly + dialogs modules
import { useDxfViewerUiState } from './useDxfViewerUiState';
// ADR-532 Stage B5 — selection-driven side-effects leaf (subscribes to the store).
import { SelectionSideEffectsHost } from './SelectionSideEffectsHost';
import { DxfViewerDialogs } from './DxfViewerDialogs';
export const DxfViewerContent = React.memo<DxfViewerAppProps>((props) => {
  // ADR-345 — mark the document root while the DXF viewer route is mounted
  // so route-scoped CSS (e.g. hiding the global header border-bottom) only
  // applies here. Cleanup restores the previous value when leaving the route.
  React.useEffect(() => {
    const root = document.documentElement;
    const previous = root.dataset.appRoute;
    root.dataset.appRoute = 'dxf-viewer';
    return () => {
      if (previous === undefined) {
        delete root.dataset.appRoute;
      } else {
        root.dataset.appRoute = previous;
      }
    };
  }, []);
  // ADR-004 — apply the saved canvas background theme (CSS side) once on cold mount. The
  // value was always persisted; only its application used to be coupled to the lazy
  // BackgroundCategory mount, so a hard refresh fell back to the default until that tab
  // was reopened. CSS-only write to `:root` → no store subscription (ADR-040 safe).
  React.useEffect(() => {
    applySavedCanvasThemeCss();
  }, []);
  const floatingRef = React.useRef<FloatingPanelHandle>(null);
  const state = useDxfViewerState();
  const notifications = useNotifications();
  const { t: tShell } = useTranslation('dxf-viewer-shell');
  const handleRibbonComingSoon = React.useCallback(
    (label: string) => {
      notifications.info(tShell('ribbon.commands.comingSoon', { label }));
    },
    [notifications, tShell],
  );
  // ADR-344 Phase 6.E — toolbar→CommandHistory (L2); always-on orchestrator.
  // L1 (selection→toolbar) moved to SelectionSideEffectsHost (ADR-532 Stage 5).
  useTextToolbarCommandBridge();
  // ADR-658 M1 — always-on host: commits finished «Μολύβι» freehand strokes.
  useSketchFreehandCommit();
  useDxfViewerNotifications(); // ADR-401 Phase C — decoupled host-missing warning toast bridge
  const eventBus = useEventBus();
  const colors = useSemanticColors();
  const { copy: copyToClipboard } = useCopyToClipboard();
  // 🏢 ADR-241: Centralized fullscreen
  const fullscreen = useFullscreen();
  // ADR-176: Responsive layout + sidebar drawer state
  const { layoutMode } = useResponsiveLayout();
  // ✅ N.7.1 size split — ephemeral UI/dialog/canvas-visibility toggle state (SSoT).
  const ui = useDxfViewerUiState();
  // ✅ ENTERPRISE: State Management Hooks (PHASE 4)
  const { overlayMode, overlayStatus, overlayKind, setOverlayMode, setOverlayStatus, setOverlayKind } = useOverlayState();
  // ADR-040 Phase XIII: setCanvasTransform writes through to TransformStore.
  // DxfViewerContent does NOT subscribe to the transform value → no re-render
  // on pan/zoom. Leaf consumers subscribe via useTransformValue / useTransformScale.
  const { setCanvasTransform } = useCanvasTransformState({ currentScene: state.currentScene, activeTool: state.activeTool });
  const { colorMenu, openColorMenu, closeColorMenu, colorMenuRef } = useColorMenuState();
  // Destructure state
  const {
    activeTool, handleToolChange, handleAction, showGrid, toggleGrid,
    canUndo, canRedo, snapEnabled, showLayers, showCalibration,
    showCursorSettings, showGuidePanel, showGuideAnalysisPanel, showBlockLibraryPanel,
    showFurniturePlanPanel,
    showPeoplePlanPanel,
    showVehiclesPlanPanel,
    showPlantsPlanPanel,
    handleFileImport, currentScene,
    handleSceneChange, handleCalibrationToggle,
    drawingState, onMeasurementPoint, onMeasurementHover, onMeasurementCancel,
    onDrawingPoint, onDrawingHover, onDrawingCancel, onDrawingDoubleClick,
    onEntityCreated, gripSettings
  } = state;
  // Stores and managers
  const overlayStore = useOverlayStore();
  const levelManager = useLevelManager();
  const { projectId: activeProjectId } = useActiveProjectScope(); // ADR-957 §3.4 — έργο του ανοιχτού εγγράφου
  // ADR-442 / ADR-345 §5.4 — Revit-grade: ξεκινώντας εργαλείο οδηγών αποεπιλέγει την
  // τρέχουσα οντότητα, ώστε το priority cascade του useActiveContextualTrigger να μη
  // μένει κλειδωμένο στο tab της επιλογής (fromSelection > tool) και να αναδυθεί το tab
  // «Οδηγοί». Reuse του ίδιου SSoT (universalSelection.clearAll()) που καλούν ήδη τα MEP
  // ribbon bridges στην ενεργοποίηση εργαλείου. Mutation σε event (tool activation), ΟΧΙ
  // σε effect → ADR-040-safe (μηδέν race με το render path).
  const wrappedHandleToolChange = React.useCallback((tool: ToolType) => {
    if (tool.startsWith('guide-')) {
      // ADR-532 Stage B5 — imperative store mutation (same SSoT `clearAll()`).
      SelectedEntitiesStore.clearAll();
    }
    handleToolChange(tool);
  }, [handleToolChange]);
  // ADR-375 Phase B.2 — load BimRenderSettings for active level on every switch / Firestore push
  useBimRenderSettingsSync({
    currentLevelId: levelManager.currentLevelId,
    levels: levelManager.levels,
  });
  // ADR-456 Slice 2b — load building-level structural settings (κανονισμός)
  useStructuralSettingsSync({
    currentLevelId: levelManager.currentLevelId,
    levels: levelManager.levels,
    saveContext: levelManager.saveContext,
  });
  // ADR-396 P7 — load per-level ThermalEnvelopeSpec on every switch / Firestore push
  useThermalEnvelopeSync({
    currentLevelId: levelManager.currentLevelId,
    levels: levelManager.levels,
  });
  // ADR-375 Phase C.1 — subscribe to per-company pen table overrides
  useBimPenTableSync();
  // ADR-402 — unified selection: mirror 3D BIM selection into the universal
  // selection so 3D gizmo edits engage the existing per-type persistence
  // auto-save (otherwise the optimistic 3D edit reverts on the next snapshot).
  use3DSelectionUniversalBridge();
  // ADR-420 — clear the 2D selection on floor navigation. Without this, a
  // selection (e.g. Ctrl+A) made on one floor carried over to the next as
  // stale "selected" entities — the UI mirror of the cross-floor scope leak.
  useSelectionLevelReset(levelManager.currentLevelId);
  const { updateGripSettings } = useGripContext();
  // 🏢 ADR-055: Entity Creation Manager
  useEntityCreationManager({
    getLevelScene: levelManager.getLevelScene,
    setLevelScene: levelManager.setLevelScene,
    defaultLevelId: levelManager.currentLevelId || '0',
    debug: false,
  });
  // Refs for effects hook
  const prevGripStateRef = React.useRef<{ shouldEnableGrips: boolean } | null>(null);
  const levelManagerRef = React.useRef(levelManager);
  const handleSceneChangeRef = React.useRef(handleSceneChange);
  // ADR-532 Stage B5 — the orchestrator no longer derives reactive
  // selectedEntityIds / primarySelectedId. Event-time consumers read the SSoT
  // store directly; reactive consumers (top-bar / sidebar / dialogs / side-effects
  // host) subscribe themselves as leaves.
  // Viewport auto-fit (initial restore/fit, re-import, level-stable navigation) is
  // owned by the SINGLE `useViewportAutoFit` SSoT controller in CanvasSection (ADR-399).
  // ✅ ADR-065 SRP: Extracted callbacks
  const {
    showCopyableNotification, wrappedHandleAction,
    wrappedHandleTransformChange, panToWorldOrigin, handleFileImportWithEncoding,
    handleRegionClick, nudgeSelection,
  } = useDxfViewerCallbacks({
    notifications, copyToClipboard, handleAction,
    fullscreen,
    setTestsModalOpen: ui.setTestsModalOpen, setCreditsModalOpen: ui.setCreditsModalOpen, setPdfPanelOpen: ui.setPdfPanelOpen, setAiChatOpen: ui.setAiChatOpen,
    setShowEnhancedImport: ui.setShowEnhancedImport, setShowImportWizard: ui.setShowImportWizard, setShowLegacyImport: ui.setShowLegacyImport,
    setCanvasTransform,
    currentScene, handleSceneChange,
    handleFileImport, levelManager, overlayStore,
    setOverlayStatus, setOverlayKind,
    showLayers, floatingRef,
  });
  useToolAvailabilityNotifications(notifications, wrappedHandleAction); // ADR-921 «γιατί δεν μπορώ;» + διόρθωση
  React.useEffect(() => installMepProposalAvailability(), []); // ADR-444 §7.6 Αποδοχή/Απόρριψη μόνο με πρόταση
  // ✅ ADR-065 SRP: Extracted effects
  useDxfViewerEffects({
    activeTool, overlayMode, currentScene,
    showLayers,
    setOverlayMode,
    handleToolChange, handleAction, handleSceneChange,
    updateGripSettings, showCopyableNotification,
    eventBus, notifications,
    levelManager, overlayStore,
    floatingRef,
    prevGripStateRef,
    levelManagerRef, handleSceneChangeRef,
  });
  // ✅ PERFORMANCE: Memoize wrappedState
  const wrappedState = React.useMemo(() => ({
    ...state,
    // ADR-532 Stage B5 — non-reactive store snapshot. No downstream reactive
    // consumer exists (DXFViewerLayout hardcodes selectedEntityIds={[]}; the canvas
    // reads its own CanvasSection subscription), so a render-time read is safe.
    selectedEntityIds: SelectedEntitiesStore.getSelectedEntityIds(),
    handleAction: wrappedHandleAction,
    onAction: wrappedHandleAction,
    // ADR-442 / ADR-345 §5.4 — override BOTH handleToolChange + onToolChange alias με το
    // wrapped (deselect-on-guides). Το keyboard-chord path (useDxfToolbarShortcuts μέσω
    // NormalView.onToolChange) διαβάζει το onToolChange από εδώ· χωρίς αυτό, το «X» chord
    // θα παρέκαμπτε το deselect → ίδιο bug από το πληκτρολόγιο. Ένα wrapped entry point.
    handleToolChange: wrappedHandleToolChange,
    onToolChange: wrappedHandleToolChange,
  }), [state, wrappedHandleAction, wrappedHandleToolChange]);
  // Overlay drawing hook — retained for its registration side-effects (outputs unused here).
  useOverlayDrawing({
    overlayMode, activeTool, overlayKind, overlayStatus, overlayStore,
    levelManager: {
      getCurrentLevel: () => levelManager.currentLevelId ? { id: levelManager.currentLevelId } : null,
      setLevelScene: levelManager.setLevelScene,
      getLevelScene: levelManager.getLevelScene
    },
    // ADR-532 Stage B5 — overlay select/deselect via the SSoT store (replicates
    // the old universalSelection.handleOverlaySelect: id → select overlay, null →
    // clear overlay-type selection only).
    onOverlaySelect: (id: string | null) =>
      id ? SelectedEntitiesStore.selectEntity({ id, type: 'overlay' }) : SelectedEntitiesStore.clearByType('overlay')
  });
  // Ctrl+A → select all entities via EventBus so CanvasSection updates its own state
  const handleSelectAll = React.useCallback(() => {
    EventBus.emit('canvas:select-all', undefined as unknown as void);
  }, []);
  // Keyboard shortcuts hook
  const { handleCanvasMouseMove } = useKeyboardShortcuts({
    // ADR-532 Stage B5 — the hook reads the live set from the store at keydown
    // time (B1); this snapshot is an unused compat prop until Stage C.
    selectedEntityIds: SelectedEntitiesStore.getSelectedEntityIds(), currentScene,
    onNudgeSelection: nudgeSelection,
    onColorMenuClose: closeColorMenu,
    // ADR-364 §10.12 — gate του τελευταίου ESC slot (COLOR_MENU 100).
    isColorMenuOpen: colorMenu.open,
    onDrawingCancel: state.onDrawingCancel,
    onSelectAll: handleSelectAll,
    activeTool, overlayMode, overlayStore
  });
  // ADR-358 §5.6.bis Phase 10 — wire Ctrl+Shift+I/U/T/O + Ctrl+Alt+I to layer commands.
  const { history: layerCommandHistory } = useCommandHistory();
  useLayerCommandShortcuts({
    currentScene,
    commandHistory: layerCommandHistory,
  });
  // Pointer events class for desktop layering mode
  const rootPointerEventsClass =
    layoutMode === 'desktop' && activeTool === 'layering'
      ? PANEL_LAYOUT.POINTER_EVENTS.NONE
      : PANEL_LAYOUT.POINTER_EVENTS.AUTO;
  // ADR-400: persist + restore pan/zoom + active floor via URL (+localStorage, ADR-040 safe).
  useViewportUrlSync({
    fileRecordId: levelManager.fileRecordId ?? null,
    levelId: levelManager.currentLevelId,
  });

  // ADR-362 Phase J2 — Dimension associativity observer (auto-follow geometry).
  useDimAssociationObserver(levelManager.getLevelScene, levelManager.setLevelScene, () => levelManager.currentLevelId);
  useStructuralAutoAttach({ levelManager }); // ADR-401 Phase D — auto-attach walls under new beam/slab
  useColumnBeamPromote({ levelManager }); // ADR-529 — δοκάρι ΠΡΟΑΓΕΙ γωνιακή Ι-κολόνα σε Γ (boundary element)
  useStructuralAutoReinforce({ levelManager }); // ADR-459 Φ4d — «Αυτόματος Οπλισμός» (ribbon manual trigger)
  useStructuralAutoStudy({ levelManager }); // ADR-500 (ADR-487 §7) — «Αυτόματη Μελέτη» (ντετερμινιστικός βρόχος σύγκλισης)
  useProactiveMemberSizing({ levelManager }); // ADR-475 — PROACTIVE auto-size διατομής (ΠΡΙΝ τον οπλισμό ⇒ οπλίζεται στη νέα διατομή)
  useProactiveOrganismReinforce({ levelManager }); // ADR-459 Φ8 — PROACTIVE auto-reinforce (organism grows → οπλίζεται μόνο του)
  useStructuralLoadTakedown({ levelManager }); // ADR-464 Φ4 — «Υπολογισμός Φορτίων» (ribbon manual trigger)
  useStructuralSettingsRecompute(); // ADR-479 Slice 2b — building-level settings change (preset/ribbon) → άμεσος επανυπολογισμός φορτίων→οπλισμού→σχεδίων
  // ADR-459 v19 — SINGLE-PATH relevance router (ΜΙΑ πηγή αλήθειας): κρίνει ΜΙΑ φορά αν ένα
  // generic geometry change αγγίζει δομικό μέλος → εκπέμπει `bim:structural-geometry-changed`.
  // ΟΛΟΙ οι παρακάτω structural reactors ακούν ΑΥΤΟ (μηδέν per-subscriber gate).
  useStructuralRelevanceRouter();
  // ADR-459 Φ9 — PROACTIVE φορτία (το ΠΡΩΤΟ σκαλί της αλυσίδας). ΣΕΙΡΑ: mounted ΠΡΙΝ
  // από organism/auto-foundation ⇒ ο load handler τρέχει+emit-άρει πρώτος στο microtask
  // flush, ώστε το foundation re-sizing να διαβάσει το φρέσκο appliedLoad (ΕΝΑ pass).
  useProactiveStructuralLoads({ levelManager });
  useProactiveTieBeamTieForce({ levelManager }); // ADR-477 Slice 3 — PROACTIVE σεισμική δύναμη σύνδεσης (μετά τα φορτία κολονών → N_tie συνδετήριας)
  useStructuralFootingConnect({ levelManager }); // ADR-459 Φ4f — manual κολόνα↔πέδιλο connectivity (Ανάλυση)
  useDimensionModify({ levelManager }); // ADR-362 Phase K — DIMBREAK / DIMSPACE (selection-driven, undoable)
  useStructuralComponentOverride({ levelManager }); // ADR-470 — per-element σώμα/σοβάς/οπλισμός visibility override
  useFoundationLevelSync({ levelManager }); // ADR-459 Phase 0 — foundation-level SSoT (cross-level organism)
  useCrossLevelStairwellOpenings({ levelManager }); // ADR-632 CL-3 — cross-level stairwell «well» opening (σκάλα ορόφου Ν ↔ πλάκα ορόφου Ν+1)
  useStructuralOrganism({ levelManager }); // ADR-459 Phase 1 — cross-entity structural diagnostics («λείπει το πέδιλο»)
  useProactiveStructuralAnalysis({ levelManager }); // ADR-481 (T3) — on-demand στατικός FEM solver (K·u=F → M/V/N), explicit «Ανάλυση» trigger
  useStructuralAnalysisNotification(); // ADR-482 (T3-UI) — toast στο `bim:analysis-solved` (πλήθος συνδυασμών / μηχανισμός)
  useColumnAdjacencyNotification({ levelManager }); // ADR-363 — post-creation adjacent-columns→shear-wall merge toast
  useAutoFoundationDesign({ levelManager }); // ADR-459 Φ7 — Αυτόματος Σχεδιασμός Θεμελίωσης (level-wide auto + info)
  useStructuralOrganismNotification({ levelManager }); // ADR-459 Φ7 — αυτόματος ενιαίος οπλισμός οργανισμού (no prompt)
  // ADR-345/353/358/363 — ribbon command assembly moved INTO DxfViewerTopBar
  // (ADR-532 Stage B5): the top-bar self-subscribes to the selection set and owns
  // the contextual trigger + bridges, so the orchestrator no longer re-renders on
  // click-selection.
  return (
      <div className="flex flex-col h-full min-h-0">
        {/* ADR-532 Stage B5 — selection-driven side-effects run in this leaf host
            (own store subscription) instead of in the orchestrator. */}
        <SelectionSideEffectsHost
          floatingRef={floatingRef}
          currentScene={currentScene}
          activeTool={activeTool}
          handleToolChange={wrappedHandleToolChange}
        />
        <DxfViewerTopBar
          levelManager={levelManager}
          activeTool={activeTool}
          handleToolChange={wrappedHandleToolChange}
          handleRibbonComingSoon={handleRibbonComingSoon}
          wrappedHandleAction={wrappedHandleAction}
          canUndo={canUndo}
          canRedo={canRedo}
          currentScene={currentScene}
        />
      <section
        className={`flex flex-1 min-h-0 ${PANEL_LAYOUT.SPACING.SM} ${PANEL_LAYOUT.GAP.SM} ${colors.bg.primary} ${rootPointerEventsClass}`}
      >
      {/* 🏢 ADR-724 Φ1: desktop ⇒ παλέτα+καμβάδες = τα δύο panel ενός splitter· tablet/mobile
          (`split={false}`) ⇒ η διάταξη μένει γράμμα προς γράμμα η σημερινή (§4.5).
          ⚠️ §4.7: παιδιά του Group = Panel·Separator·Panel ⇒ τα Dialogs μένουν ΕΞΩ.
          ✅ ADR-176 responsive · ADR-309 Φ2 wizard import */}
      <WorkspaceSplitLayout
        split={layoutMode === 'desktop'}
        /* ADR-724 Φ3 — render prop: η **κατάσταση** αγκύρωσης δεν φτάνει ποτέ εδώ (θα απαιτούσε
           συνδρομή στον κορυφαίο orchestrator, ADR-040). Η αντιστοίχιση μορφή→δοχείο ζει στο
           `WorkspaceSidebarSlot`· εδώ μένει μόνο η τροφοδοσία με δεδομένα. */
        sidebar={(variant) => (
          <WorkspaceSidebarSlot
            variant={variant}
            floatingRef={floatingRef}
            currentScene={currentScene}
            activeTool={activeTool}
            onSceneImported={handleFileImportWithEncoding}
            projectId={activeProjectId ?? undefined}
            floorplanId={levelManager.fileRecordId ?? undefined}
            drawerOpen={ui.sidebarOpen}
            onDrawerOpenChange={ui.setSidebarOpen}
          />
        )}
      >
      {/* 🏢 ADR-241: FullscreenOverlay */}
      <FullscreenOverlay
        isFullscreen={fullscreen.isFullscreen}
        onToggle={fullscreen.toggle}
        ariaLabel="DXF Viewer"
        className="flex flex-1 min-w-0"
        fullscreenClassName="flex flex-row"
      >
        <React.Suspense fallback={<div className={`flex-1 ${colors.bg.skeleton} ${PANEL_LAYOUT.ANIMATE.PULSE}`} />}>
          <MainContentSection
          state={wrappedState}
          currentScene={currentScene}
          handleFileImportWithEncoding={handleFileImportWithEncoding}
          wrappedHandleTransformChange={wrappedHandleTransformChange}
          handleRegionClick={handleRegionClick}
          handleCanvasMouseMove={handleCanvasMouseMove}
          overlayMode={overlayMode}
          overlayStatus={overlayStatus}
          overlayKind={overlayKind}
          setOverlayMode={setOverlayMode}
          setOverlayStatus={setOverlayStatus}
          setOverlayKind={setOverlayKind}
          dxfCanvasVisible={ui.dxfCanvasVisible}
          layerCanvasVisible={ui.layerCanvasVisible}
          setDxfCanvasVisible={ui.setDxfCanvasVisible}
          setLayerCanvasVisible={ui.setLayerCanvasVisible}
          showCopyableNotification={showCopyableNotification}
          showGrid={showGrid}
          activeTool={activeTool}
          handleToolChange={wrappedHandleToolChange}
          testModalOpen={ui.testModalOpen}
          setTestModalOpen={ui.setTestModalOpen}
          testReport={ui.testReport}
          setTestReport={ui.setTestReport}
          formattedTestReport={ui.formattedTestReport}
          setFormattedTestReport={ui.setFormattedTestReport}
          panToWorldOrigin={panToWorldOrigin}
          showCalibration={showCalibration}
          handleCalibrationToggle={handleCalibrationToggle}
          onSidebarToggle={() => ui.setSidebarOpen(prev => !prev)}
          isFullscreen={fullscreen.isFullscreen}
          />
        </React.Suspense>
        <React.Suspense fallback={<div className={`${PANEL_LAYOUT.WIDTH.PANEL_SM} ${colors.bg.skeleton} ${PANEL_LAYOUT.ANIMATE.PULSE}`} />}>
          <FloatingPanelsSection
          colorMenu={colorMenu}
          currentScene={currentScene}
          handleSceneChange={handleSceneChange}
          closeColorMenu={closeColorMenu}
          floatingRef={floatingRef}
          showCursorSettings={showCursorSettings}
          showCalibration={showCalibration}
          showGuidePanel={showGuidePanel}
          showGuideAnalysisPanel={showGuideAnalysisPanel}
          showBlockLibraryPanel={showBlockLibraryPanel}
          showFurniturePlanPanel={showFurniturePlanPanel}
          showPeoplePlanPanel={showPeoplePlanPanel}
          showVehiclesPlanPanel={showVehiclesPlanPanel}
          showPlantsPlanPanel={showPlantsPlanPanel}
          projectId={activeProjectId ?? undefined}
          handleAction={wrappedHandleAction}
          activeTool={activeTool}
          overlayMode={overlayMode}
          overlayStatus={overlayStatus}
          overlayKind={overlayKind}
          setOverlayMode={setOverlayMode}
          setOverlayStatus={setOverlayStatus}
          setOverlayKind={setOverlayKind}
          snapEnabled={snapEnabled}
          handleToolChange={wrappedHandleToolChange}
          canUndo={canUndo}
          canRedo={canRedo}
          overlayStore={overlayStore}
          isFullscreen={fullscreen.isFullscreen}
          testModalOpen={ui.testModalOpen}
          setTestModalOpen={ui.setTestModalOpen}
          testReport={ui.testReport}
          formattedTestReport={ui.formattedTestReport}
          />
        </React.Suspense>
      </FullscreenOverlay>
      </WorkspaceSplitLayout>
      <DxfViewerDialogs
        ui={ui}
        levelManager={levelManager}
        handleFileImportWithEncoding={handleFileImportWithEncoding}
        showCopyableNotification={showCopyableNotification}
        findReplaceOpen={state.findReplaceOpen}
        setFindReplaceOpen={state.setFindReplaceOpen}
        symbolPickerOpen={state.symbolPickerOpen}
        setSymbolPickerOpen={state.setSymbolPickerOpen}
      />
      </section>
      </div>
  );
});
export default DxfViewerContent;
