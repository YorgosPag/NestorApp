'use client';

/**
 * ADR-358 Phase 8 size-extract — top-bar wrapper estratto da `DxfViewerContent`
 * per rispettare N.7.1 (max 500 righe / file). Raggruppa il `RibbonRoot` con
 * gli always-on BIM persistence hosts (Wall/Opening/Slab/Column/Beam/SlabOpening/
 * Stair) + ausiliari (SlabOpeningStack/PsetEditor/IfcExport). Deriva qui i campi
 * di scope `projectId` / `floorplanId` dal `levelManager` (Phase 8 reactive
 * mirrors).
 *
 * 2026-05-27 — `StairAdvancedPanelHost` rimosso (era gated `{false && ...}`
 * dal sidebar dock 2026-05-17); il suo `useStairPersistence` lifecycle è
 * stato spostato dentro `StairPersistenceHost` always-on per parità con gli
 * altri sei BIM hosts e per chiudere il bug "stair drawn ma non saved in
 * `floorplan_stairs`".
 *
 * Zero subscriptions a high-frequency stores: questo wrapper riceve tutto via
 * props e rispetta CHECK 6B/6C (orchestrator non aggiunge `useSyncExternalStore`).
 */

import React from 'react';
import type { SceneModel } from '../types/scene';
import type { ToolType } from '../ui/toolbar/types';
import type { useLevels } from '../systems/levels';
import type { DxfViewerCallbacksReturn } from './useDxfViewerCallbacks';
// ADR-532 Stage B5 — top-bar self-subscribes to the selection set + owns the
// ribbon assembly (moved here from DxfViewerContent so the orchestrator no
// longer re-renders on click-selection).
import { useUniversalSelectionStable, usePrimarySelectedId } from '../systems/selection';
import { useDxfViewerRibbon } from './useDxfViewerRibbon';
import { resolveActiveProjectScope } from '../systems/levels/level-floor-resolution';
import { RibbonRoot } from '../ui/ribbon/components/RibbonRoot';
import { RibbonContextualTabScope } from './RibbonContextualTabScope';
import { WallPersistenceHost } from './WallPersistenceHost';
import { OpeningPersistenceHost } from './OpeningPersistenceHost';
import { DxfSymbolDetectHost } from './DxfSymbolDetectHost';
import { ModelFromDrawingHost } from './ModelFromDrawingHost';
import { SlabPersistenceHost } from './SlabPersistenceHost';
import { ColumnPersistenceHost } from './ColumnPersistenceHost';
import { FoundationPersistenceHost } from './FoundationPersistenceHost';
import { GridGuidePersistenceHost } from './GridGuidePersistenceHost';
import { TopoPersistenceHost } from './TopoPersistenceHost';
import { GeoReferenceHost } from './GeoReferenceHost';
import { ProjectAnchorHost } from './ProjectAnchorHost';
import { BasemapPlacementHost } from './BasemapPlacementHost';
import { HostingReconcilerHost } from './HostingReconcilerHost';
import { MepFixturePersistenceHost } from './MepFixturePersistenceHost';
import { FurniturePersistenceHost } from './FurniturePersistenceHost';
import { ImportedMeshPersistenceHost } from './ImportedMeshPersistenceHost';
import { GenericSolidPersistenceHost } from './GenericSolidPersistenceHost';
import { FloorplanSymbolPersistenceHost } from './FloorplanSymbolPersistenceHost';
import { ElectricalPanelPersistenceHost } from './ElectricalPanelPersistenceHost';
import { MepManifoldPersistenceHost } from './MepManifoldPersistenceHost';
import { MepRadiatorPersistenceHost } from './MepRadiatorPersistenceHost';
import { MepBoilerPersistenceHost } from './MepBoilerPersistenceHost';
import { MepWaterHeaterPersistenceHost } from './MepWaterHeaterPersistenceHost';
import { MepUnderfloorPersistenceHost } from './MepUnderfloorPersistenceHost';
import { MepSegmentPersistenceHost } from './MepSegmentPersistenceHost';
import { MepFittingPersistenceHost } from './MepFittingPersistenceHost';
import { MepSystemPersistenceHost } from './MepSystemPersistenceHost';
import { RailingPersistenceHost } from './RailingPersistenceHost';
import { RoofPersistenceHost } from './RoofPersistenceHost';
import { FloorFinishPersistenceHost } from './FloorFinishPersistenceHost';
import { WallCoveringPersistenceHost } from './WallCoveringPersistenceHost';
import { HatchPersistenceHost } from './HatchPersistenceHost';
import { ThermalSpacePersistenceHost } from './ThermalSpacePersistenceHost';
import { SpaceSeparatorPersistenceHost } from './SpaceSeparatorPersistenceHost';
import { BeamPersistenceHost } from './BeamPersistenceHost';
import { SlabOpeningPersistenceHost } from './SlabOpeningPersistenceHost';
import { StairPersistenceHost } from './StairPersistenceHost';
import { SlabOpeningStackHost } from './SlabOpeningStackHost';
import { UserMaterialRegistryHost } from './UserMaterialRegistryHost';
import { BlockLibraryRegistryHost } from './BlockLibraryRegistryHost';
import { TitleBlockLibraryHost } from './TitleBlockLibraryHost';
import { PsetEditorHost } from './PsetEditorHost';
import { IfcExportHost } from './IfcExportHost';
import { useFloorMetadata } from '../hooks/data/useFloorMetadata';

type LevelManager = ReturnType<typeof useLevels>;

export interface DxfViewerTopBarProps {
  readonly levelManager: LevelManager;
  readonly activeTool: ToolType;
  readonly handleToolChange: (tool: ToolType) => void;
  readonly handleRibbonComingSoon: (label: string) => void;
  readonly wrappedHandleAction: DxfViewerCallbacksReturn['wrappedHandleAction'];
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly currentScene: SceneModel | null;
}

export function DxfViewerTopBar({
  levelManager,
  activeTool,
  handleToolChange,
  handleRibbonComingSoon,
  wrappedHandleAction,
  canUndo,
  canRedo,
  currentScene,
}: DxfViewerTopBarProps) {
  // ADR-532 Stage B6/Stage 2 (perf) — split the selection access so a click does
  // NOT rebuild the ribbon command tree:
  //  • `useUniversalSelectionStable()` = REFERENCE-STABLE facade (no version
  //    subscription). Its query methods read SelectedEntitiesStore live at event
  //    time, so the 30+ BIM bridges keep stable `useCallback` deps → `ribbonCommands`
  //    memo holds → RibbonRoot's `React.memo` is NOT defeated → the ribbon command
  //    tree stops re-rendering on every selection (the ~1s commit in the trace).
  //  • `usePrimarySelectedId()` (and ONLY this) re-renders this top-bar so the BIM
  //    persistence hosts still follow selection. The contextual-tab trigger moved
  //    OUT of here into `RibbonContextualTabScope` (Stage 2), which self-subscribes
  //    to the selection set and feeds `RibbonRoot` via context — so the trigger no
  //    longer flows through a RibbonRoot prop that would defeat its `React.memo`.
  const universalSelection = useUniversalSelectionStable();
  const primarySelectedId = usePrimarySelectedId();

  // ADR-345/353/358/363 — ribbon command assembly (BIM/array/text bridges).
  // Moved here from DxfViewerContent; the bridges read the stable selection
  // facade, so this assembly is selection-reference-stable.
  const { ribbonCommands, ribbonContextualTabs } = useDxfViewerRibbon({
    levelManager, universalSelection, activeTool,
    handleToolChange, handleRibbonComingSoon, wrappedHandleAction,
    canUndo, canRedo,
  });

  // ADR-395 Phase 1 (G3+G7) — resolve buildingId + floorId once for all BIM
  // persistence hosts. Import-σε-όροφο δίνει `saveContext.floorId` αλλά ΟΧΙ
  // `buildingId` → χωρίς resolution ο BimToBoqBridge έκανε σιωπηρό skip και η
  // καρτέλα «Επιμετρήσεις» έμενε κενή. 3-tier fallback (saveContext → linked
  // Level → FLOORS doc μέσω useFloorMetadata) + floorId για per-floor grouping.
  const currentLevel = levelManager.levels?.find((l) => l.id === levelManager.currentLevelId);
  // 🛡️ ADR-420 (cross-floor scope leak, incident 2026-06-17) — derive the BIM
  // persistence `floorId` from the DURABLE `Level.floorId`, which TRACKS floor
  // navigation, NOT the volatile `saveContext.floorId` (the DXF save-target of
  // the last import/save, sticky across level switches). Preferring saveContext
  // pinned every floor's BIM scope to the last-imported floor → columns/footings
  // drawn on floor B were queried/written under floor A's `floorId` → they
  // appeared on ALL floors as the same doc (shared delete/undo). Import-σε-όροφο
  // stays correct: `findOrCreateLevelForFloor` links+switches the Level, so
  // `currentLevel.floorId === saveContext.floorId` at import time. A level with
  // no linked floor (manual/project-level) falls back to `saveContext`. Mirrors
  // the durable-first precedence already used for `projectId` below.
  const floorId = currentLevel?.floorId ?? levelManager.saveContext?.floorId ?? undefined;
  // 🛡️ ADR-420 / ADR-399 (incident 2026-06-16) — derive `projectId` from the DURABLE
  // Level identity, not only the volatile DXF save target. The cross-floor guard
  // (`useLevelSceneLoader.resetDxfAutoSaveTarget`) nulls `saveContext`, which used to
  // drop `projectId` → every BIM persistence service de-instantiated → entities drawn
  // on that floor were never saved. The `Level` doc carries a durable `projectId`
  // (wizard-set, ADR-309), so a floor whose own DXF file is missing/cross-linked keeps
  // a valid persistence scope. Pairs with the SSoT gate `resolveBimPersistenceScope`.
  // 🛡️ ADR-650 M10 (Εύρημα #2) — 3rd fallback: a SIBLING level's durable projectId.
  // Special storeys (Θεμελίωση) are created without their own `projectId` (they skip
  // the import wizard) → the first two sources are undefined there, so the SITE-scope
  // topo persistence never instantiated on the foundation (`hasScope:FALSE`) and the
  // survey was never saved. Any linked sibling level (e.g. the ground floor) carries
  // the same wizard-set projectId (ADR-309), available from load — a stable scope on
  // EVERY storey with no `null→value` flip (which used to trigger a per-project reset).
  // ADR-957 §3.4 — η αλυσίδα ζει ΜΙΑ φορά στο `resolveActiveProjectScope` (ήταν αντιγραμμένη εδώ).
  const projectId = resolveActiveProjectScope(levelManager).projectId ?? undefined;
  const floorMeta = useFloorMetadata(floorId ?? null);
  const buildingId =
    levelManager.saveContext?.buildingId
    ?? currentLevel?.buildingId
    ?? (floorMeta?.buildingId || undefined);

  return (
    <>
      {/* ADR-532 Stage 2 — the scope owns the contextual-trigger subscription and
          feeds RibbonRoot via context, keeping RibbonRoot's props (and `React.memo`)
          stable across click-selection. */}
      <RibbonContextualTabScope currentScene={currentScene} activeTool={activeTool}>
        <RibbonRoot
          commands={ribbonCommands}
          contextualTabs={ribbonContextualTabs}
        />
      </RibbonContextualTabScope>
      {/*
        ADR-358 Phase 8 sidebar dock (2026-05-17) — Stair properties moved
        from a right-floating overlay into the left sidebar as the third
        "Properties" tab (industry pattern: VS Code Side Bar / ArchiCAD
        Tray / Revit dockable palettes). The right-floating host is
        disabled to free the canvas right side; flip the conditional back
        on if a future option wants both surfaces.
      */}
      {/* ADR-547 Stage 2 — no `currentScene` prop: the host subscribes to its
          own scene slices (wall list + selected entity) via leaf selectors, so a
          non-wall edit no longer re-renders it. */}
      <WallPersistenceHost
        primarySelectedId={primarySelectedId}
        levelManager={levelManager}
        projectId={projectId}
        floorplanId={levelManager.fileRecordId ?? undefined}
        buildingId={buildingId}
        floorId={floorId}
      />
      <OpeningPersistenceHost
        primarySelectedId={primarySelectedId}
        levelManager={levelManager}
        projectId={projectId}
        floorplanId={levelManager.fileRecordId ?? undefined}
        buildingId={buildingId}
        floorId={floorId}
      />
      {/* ADR-533 — ανίχνευση συμβόλου κουφώματος (DXF) μετά την τοποθέτηση τοίχου. */}
      <DxfSymbolDetectHost levelManager={levelManager} />
      {/* ADR-911 Φ3β — βοηθός «Μοντέλο από το σχέδιο»: δείγμα → προεπισκόπηση → ΜΙΑ έγκριση. */}
      <ModelFromDrawingHost levelManager={levelManager} />
      <SlabPersistenceHost
        primarySelectedId={primarySelectedId}
        levelManager={levelManager}
        projectId={projectId}
        floorplanId={levelManager.fileRecordId ?? undefined}
        buildingId={buildingId}
        floorId={floorId}
      />
      <ColumnPersistenceHost
        primarySelectedId={primarySelectedId}
        levelManager={levelManager}
        projectId={projectId}
        floorplanId={levelManager.fileRecordId ?? undefined}
        buildingId={buildingId}
        floorId={floorId}
      />
      <FoundationPersistenceHost
        primarySelectedId={primarySelectedId}
        levelManager={levelManager}
        projectId={projectId}
        floorplanId={levelManager.fileRecordId ?? undefined}
        floorId={floorId}
      />
      <GridGuidePersistenceHost
        projectId={projectId}
        floorplanId={levelManager.fileRecordId ?? undefined}
        floorId={floorId}
      />
      {/* ADR-650 — τοπογραφικός ορισμός (survey + ρυθμίσεις) per-floor· οι ισοϋψείς regenerate στο load. */}
      <TopoPersistenceHost
        projectId={projectId}
        floorplanId={levelManager.fileRecordId ?? undefined}
        floorId={floorId}
      />
      {/* ADR-650 M10 — geo-referencing: υδατώνει το project transform (ΕΓΣΑ↔local) από το Project doc. */}
      <GeoReferenceHost projectId={projectId} />
      {/* ADR-782 §21 — κατά προσέγγιση θέση από τη ΔΗΛΩΜΕΝΗ διεύθυνση (ποτέ στο geo-reference). */}
      <ProjectAnchorHost projectId={projectId} />
      {/* ADR-782 §24 — μονιμότητα της χειροκίνητης τοποθέτησης υποβάθρου (ποτέ στο basePoint). */}
      <BasemapPlacementHost projectId={projectId} />
      <HostingReconcilerHost levelManager={levelManager} />
      <BeamPersistenceHost
        primarySelectedId={primarySelectedId}
        levelManager={levelManager}
        projectId={projectId}
        floorplanId={levelManager.fileRecordId ?? undefined}
        buildingId={buildingId}
        floorId={floorId}
      />
      <MepFixturePersistenceHost
        primarySelectedId={primarySelectedId}
        levelManager={levelManager}
        projectId={projectId}
        floorplanId={levelManager.fileRecordId ?? undefined}
        floorId={floorId}
      />
      <FurniturePersistenceHost
        primarySelectedId={primarySelectedId}
        levelManager={levelManager}
        projectId={projectId}
        floorplanId={levelManager.fileRecordId ?? undefined}
        floorId={floorId}
      />
      <ImportedMeshPersistenceHost
        primarySelectedId={primarySelectedId}
        levelManager={levelManager}
        projectId={projectId}
        floorplanId={levelManager.fileRecordId ?? undefined}
        floorId={floorId}
      />
      <GenericSolidPersistenceHost
        primarySelectedId={primarySelectedId}
        levelManager={levelManager}
        projectId={projectId}
        floorplanId={levelManager.fileRecordId ?? undefined}
        floorId={floorId}
      />
      <FloorplanSymbolPersistenceHost
        primarySelectedId={primarySelectedId}
        levelManager={levelManager}
        projectId={projectId}
        floorplanId={levelManager.fileRecordId ?? undefined}
        floorId={floorId}
      />
      <ElectricalPanelPersistenceHost
        primarySelectedId={primarySelectedId}
        levelManager={levelManager}
        projectId={projectId}
        floorplanId={levelManager.fileRecordId ?? undefined}
        floorId={floorId}
      />
      <MepManifoldPersistenceHost
        primarySelectedId={primarySelectedId}
        levelManager={levelManager}
        projectId={projectId}
        floorplanId={levelManager.fileRecordId ?? undefined}
        floorId={floorId}
        buildingId={buildingId}
      />
      <MepRadiatorPersistenceHost
        primarySelectedId={primarySelectedId}
        levelManager={levelManager}
        projectId={projectId}
        floorplanId={levelManager.fileRecordId ?? undefined}
        floorId={floorId}
        buildingId={buildingId}
      />
      <MepBoilerPersistenceHost
        primarySelectedId={primarySelectedId}
        levelManager={levelManager}
        projectId={projectId}
        floorplanId={levelManager.fileRecordId ?? undefined}
        floorId={floorId}
        buildingId={buildingId}
      />
      <MepWaterHeaterPersistenceHost
        primarySelectedId={primarySelectedId}
        levelManager={levelManager}
        projectId={projectId}
        floorplanId={levelManager.fileRecordId ?? undefined}
        floorId={floorId}
        buildingId={buildingId}
      />
      <MepUnderfloorPersistenceHost
        primarySelectedId={primarySelectedId}
        levelManager={levelManager}
        projectId={projectId}
        floorplanId={levelManager.fileRecordId ?? undefined}
        floorId={floorId}
        buildingId={buildingId}
      />
      <MepSegmentPersistenceHost
        primarySelectedId={primarySelectedId}
        levelManager={levelManager}
        projectId={projectId}
        floorplanId={levelManager.fileRecordId ?? undefined}
        floorId={floorId}
        buildingId={buildingId}
      />
      <MepFittingPersistenceHost
        primarySelectedId={primarySelectedId}
        levelManager={levelManager}
        projectId={projectId}
        floorplanId={levelManager.fileRecordId ?? undefined}
        floorId={floorId}
      />
      {/* ADR-547 Stage 2 — OUTLIER: still takes `currentScene` because it
          forwards it reactively to useMepConnectorReconciliation +
          useMepCircuitEditorSync (effect/memo triggers). React.memo on the host
          therefore cannot bail yet; it will once those two hooks self-subscribe
          to SceneStore (follow-up). All other hosts are scene-free. */}
      <MepSystemPersistenceHost
        projectId={projectId}
        floorplanId={levelManager.fileRecordId ?? undefined}
        floorId={floorId}
        currentScene={currentScene}
        levelManager={levelManager}
        primarySelectedId={primarySelectedId}
      />
      <RailingPersistenceHost
        primarySelectedId={primarySelectedId}
        levelManager={levelManager}
        projectId={projectId}
        floorplanId={levelManager.fileRecordId ?? undefined}
        buildingId={buildingId}
        floorId={floorId}
      />
      <RoofPersistenceHost
        primarySelectedId={primarySelectedId}
        levelManager={levelManager}
        projectId={projectId}
        floorplanId={levelManager.fileRecordId ?? undefined}
        buildingId={buildingId}
        floorId={floorId}
      />
      <FloorFinishPersistenceHost
        primarySelectedId={primarySelectedId}
        levelManager={levelManager}
        projectId={projectId}
        floorplanId={levelManager.fileRecordId ?? undefined}
        buildingId={buildingId}
        floorId={floorId}
      />
      <WallCoveringPersistenceHost
        primarySelectedId={primarySelectedId}
        levelManager={levelManager}
        projectId={projectId}
        floorplanId={levelManager.fileRecordId ?? undefined}
        buildingId={buildingId}
        floorId={floorId}
      />
      <HatchPersistenceHost
        primarySelectedId={primarySelectedId}
        levelManager={levelManager}
        projectId={projectId}
        floorplanId={levelManager.fileRecordId ?? undefined}
        buildingId={buildingId}
        floorId={floorId}
      />
      <ThermalSpacePersistenceHost
        primarySelectedId={primarySelectedId}
        levelManager={levelManager}
        projectId={projectId}
        floorplanId={levelManager.fileRecordId ?? undefined}
        buildingId={buildingId}
        floorId={floorId}
      />
      <SpaceSeparatorPersistenceHost
        primarySelectedId={primarySelectedId}
        levelManager={levelManager}
        projectId={projectId}
        floorplanId={levelManager.fileRecordId ?? undefined}
        buildingId={buildingId}
        floorId={floorId}
      />
      <SlabOpeningPersistenceHost
        primarySelectedId={primarySelectedId}
        levelManager={levelManager}
        projectId={projectId}
        floorplanId={levelManager.fileRecordId ?? undefined}
        buildingId={buildingId}
        floorId={floorId}
      />
      <SlabOpeningStackHost levelManager={levelManager} />
      <StairPersistenceHost
        primarySelectedId={primarySelectedId}
        levelManager={levelManager}
        projectId={projectId}
        floorplanId={levelManager.fileRecordId ?? undefined}
        buildingId={buildingId}
        floorId={floorId}
      />
      <UserMaterialRegistryHost
        projectId={projectId}
      />
      {/* ADR-652 M2 — τροφοδοτεί το palette «Τα Blocks μου» με τη μόνιμη βιβλιοθήκη. */}
      <BlockLibraryRegistryHost
        projectId={projectId}
      />
      {/* ADR-651 Φάση Θ — ζωντανή σύνδεση με τα πρότυπα πινακίδας του γραφείου: αλλαγή στο
          master φτάνει σε ΚΑΘΕ ανοιχτό έργο, χωρίς refresh (ArchiCAD Master Layout). */}
      <TitleBlockLibraryHost
        projectId={projectId}
      />
      <PsetEditorHost levelManager={levelManager} />
      <IfcExportHost />
    </>
  );
}
