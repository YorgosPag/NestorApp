'use client';

/**
 * DxfViewerDialogs — Suspense-wrapped modal / host portals extracted from
 * DxfViewerContent. ADR-065 SRP split: presentational container for every
 * always-mounted dialog/host + the optional AI chat panel + perf dashboard.
 *
 * Growth sink: new modals/hosts land here, NOT in DxfViewerContent, so the
 * orchestrator stays under the 500-line Google SRP limit (N.7.1 / CHECK 4).
 *
 * Zero subscriptions to high-frequency stores: receives everything via props
 * (CHECK 6B/6C safe — orchestrator does not add useSyncExternalStore here).
 *
 * Related files:
 * - DxfViewerContent.tsx (main orchestrator)
 * - useDxfViewerUiState.ts (owns the toggle state passed in via `ui`)
 * - dxf-viewer-lazy-components.tsx (lazy children rendered here)
 */

import React from 'react';
// 🤖 ADR-185: AI Drawing Assistant feature flag
import { USE_AI_DRAWING_ASSISTANT } from '../config/feature-flags';
import { useLevels } from '../systems/levels';
import { useSelectedEntityIds } from '../systems/selection';
import { useActiveBuildingId } from '../systems/levels/hooks/useActiveBuildingId';
import { resolveActiveProjectScope } from '../systems/levels/level-floor-resolution';
import { EventBus } from '../systems/events/EventBus';
// 🛡️ ADR-714 §2.9 — η ΜΙΑ πόρτα εισαγωγής: επίπεδο του επιλεγμένου ορόφου, ποτέ το ανοιχτό.
import { useViewerImportComplete } from '../ui/components/level-panel-hooks';
// ADR-652 M6 — «Δημιουργία Block» host (always-mounted outer reads the light request store;
// the heavy inner mounts only while a create is requested — gate-at-mount).
import { CreateBlockDialogHost } from '../ui/panels/block-library/CreateBlockDialogHost';
// ADR-736 §6 — «Εικόνα»: κρυφός επιλογέας αρχείου + ανέβασμα + όπλισμα του placement tool.
import { AttachImageHost } from '../ui/attach-image/AttachImageHost';
// ADR-833 §1.3 — ο ξενιστής του επιλογέα `.xlsx` (κρυφό input + οι δύο listeners της κορδέλας).
import { TableXlsxHostLeaf } from '../ui/table-xlsx/TableXlsxHostLeaf';
import type { DxfViewerCallbacksReturn } from './useDxfViewerCallbacks';
import type { DxfViewerUiState } from './useDxfViewerUiState';
import {
  TestsModal, CreditsDialog, FloorplanBackgroundPanel, ReplaceConfirmDialog, CalibrationDialog,
  DxfImportModal, SimpleProjectDialog, FloorplanImportWizard, ConstructionLayerScaffoldDialog,
  DxfFindReplaceHost, DxfSymbolPickerHost, RenumberOpeningsHost, OpeningTagStyleHost,
  OpeningSchedulePdfHost, ThermalEnvelopeHost, BimScheduleHost, TopoRibbonHost, AdminLayerManagerPalette, ExternalReferencesPalette, ExternalReferencesAutoResolveHost, TitleBlockBindingPalette,
  ImportedMeshBoqHost,
  ImportedMeshMaterialMapHost,
  DxfAiChatPanel, ColumnPerimeterConfirmDialog, GapCloseConfirmDialog, ColumnAdoptSizeDialog, ColumnBecomesWallDialog, ShearWallExtentDialog, SectionRelationshipDialog, ColumnBatchFillConfirmDialog, AutoDimensionOptionsDialog, DxfSymbolDetectConfirmDialog, ColumnPromoteConfirmDialog, HatchOverlapConfirmDialog, LevelReplaceConfirmDialog, TableRangeOverwriteConfirmDialog, TableMergeDiscardConfirmDialog, TableXlsxOpenConfirmDialog, TableInsertFunctionDialog, TableFunctionArgumentsDialog, TableFormatCellsDialogHost, AutoFillListsDialogHost, TableSortDialogHost, PrintHost, ExportHost, PublishModelHost, PublishFloorplanHost, StampHost, AiTitleBlockHost, RevisionsHost, TitleBlockLibraryDialogHost, ColumnDetailHost, FoundationDetailHost, BeamDetailHost,
  SlabDetailHost, FloorManagementDialogHost, MatchPropertiesDialogHost,
} from './dxf-viewer-lazy-components';

type LevelManager = ReturnType<typeof useLevels>;

export interface DxfViewerDialogsProps {
  readonly ui: DxfViewerUiState;
  readonly levelManager: LevelManager;
  readonly handleFileImportWithEncoding: DxfViewerCallbacksReturn['handleFileImportWithEncoding'];
  readonly showCopyableNotification: DxfViewerCallbacksReturn['showCopyableNotification'];
  // ADR-344/353 text-toolbar hosts (find & replace / symbol picker) — state owned by useDxfViewerState.
  readonly findReplaceOpen: boolean;
  readonly setFindReplaceOpen: (open: boolean) => void;
  readonly symbolPickerOpen: boolean;
  readonly setSymbolPickerOpen: (open: boolean) => void;
}

const hiddenFallback = <div className="hidden" />;

/**
 * ADR-532 Stage B5 — leaf that owns the live-selection subscription for the
 * «Πίνακα BIM» selection-only filter. Isolating `useSelectedEntityIds()` here
 * means a click-selection re-renders THIS wrapper only, not the whole
 * `DxfViewerDialogs` portal tree (28 hosts) nor the orchestrator.
 */
const BimScheduleHostLeaf = React.memo(function BimScheduleHostLeaf() {
  const selectionIds = useSelectedEntityIds();
  return <BimScheduleHost selectionIds={selectionIds} />;
});

/**
 * Renders every always-mounted dialog/host portal for the DXF viewer shell.
 * Each child is independently lazy-loaded; this component only wires open/close
 * state + scope props (projectId / floorplanId) derived from the level manager.
 */
export function DxfViewerDialogs(props: DxfViewerDialogsProps): React.JSX.Element {
  const {
    ui, levelManager,
    handleFileImportWithEncoding, showCopyableNotification,
    findReplaceOpen, setFindReplaceOpen, symbolPickerOpen, setSymbolPickerOpen,
  } = props;

  const projectId = resolveActiveProjectScope(levelManager).projectId ?? undefined; // ADR-957 §3.4
  const floorplanId = levelManager.fileRecordId ?? undefined;
  // Ενεργό buildingId (SSoT hook, ίδια πηγή με το LevelPanel) — για το Floor
  // Management modal που ανοίγει την καρτέλα «Όροφοι» μέσα στον viewer.
  // 🛡️ ADR-845 §7.15 (Ο-32): το modal άνοιγε τους ορόφους ενός **αυθαίρετου**
  // κτηρίου — εκείνου του πρώτου επιπέδου — ανεξαρτήτως του τι ήταν ανοιχτό.
  const buildingId = useActiveBuildingId(levelManager.levels, levelManager.currentLevelId);
  // 🛡️ ADR-714 §2.9 — ο οδηγός και το «Enhanced Import» περνούν από την ΙΔΙΑ πόρτα με το πάνελ
  // επιπέδων. Πριν έστελναν το αρχείο στο ΑΝΟΙΧΤΟ επίπεδο: ο οδηγός μπλοκαριζόταν ως cross-floor
  // και το Enhanced υπεργράφε το σχέδιο του ανοιχτού επιπέδου (περιστατικό 2026-11-29).
  const importIntoTargetLevel = useViewerImportComplete(handleFileImportWithEncoding);

  // ADR-526 — Tekton .tek import: ribbon action emits the event; we open a native
  // file picker and route the file through the SAME import path as DXF (level
  // resolution + scene-load + stair persist live in useSceneState.handleFileImport).
  const tekInputRef = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => EventBus.on('dxf:import-tek-requested', () => tekInputRef.current?.click()), []);

  // ADR-726 §13.1 — external File delivery into the SAME import path. Callers outside
  // the provider tree (the perf harness route, which mounts `DxfViewerApp` and thus
  // cannot reach `handleFileImportWithEncoding`) hand over an already-picked File.
  // Deliberately NOT a second import implementation: it forwards to the one callback.
  React.useEffect(
    () => EventBus.on('dxf:import-file', ({ file }) => { void handleFileImportWithEncoding(file); }),
    [handleFileImportWithEncoding],
  );

  return (
    <>
      <input
        ref={tekInputRef}
        type="file"
        accept=".tek,.txt"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = ''; // allow re-picking the same file
          if (file) await handleFileImportWithEncoding(file);
        }}
      />
      <AttachImageHost />
      {/* ADR-833 §1.3 — ο επιλογέας των δύο εντολών `.xlsx` της καρτέλας «Ιδιότητες Πίνακα».
          Φύλλο με δικές του εξαρτήσεις: η επιλογή αλλάζει σε κάθε κλικ και δεν επιτρέπεται να
          ξανα-αποδώσει τους 28 hosts αυτού του δέντρου (ίδιος λόγος με το BimScheduleHostLeaf). */}
      <TableXlsxHostLeaf levelManager={levelManager} />
      <React.Suspense fallback={hiddenFallback}>
        <TestsModal
          isOpen={ui.testsModalOpen}
          onClose={() => ui.setTestsModalOpen(false)}
          showCopyableNotification={showCopyableNotification}
        />
      </React.Suspense>
      {/* Gate-at-mount: closed dialogs must NOT re-render on every selection
          commit (Root B amplifier). CreditsDialog filters its credit list on
          every render (un-memoized) — unmount it while closed. */}
      {ui.creditsModalOpen && (
        <React.Suspense fallback={hiddenFallback}>
          <CreditsDialog
            isOpen={ui.creditsModalOpen}
            onClose={() => ui.setCreditsModalOpen(false)}
          />
        </React.Suspense>
      )}
      <React.Suspense fallback={hiddenFallback}>
        <FloorplanBackgroundPanel
          isOpen={ui.pdfPanelOpen}
          onClose={() => ui.setPdfPanelOpen(false)}
        />
      </React.Suspense>
      <React.Suspense fallback={hiddenFallback}>
        <ReplaceConfirmDialog />
      </React.Suspense>
      {/* ADR-363 Φ3c — «Κολώνα από περίγραμμα» ενημερωτικό confirm (self-subscribing). */}
      <React.Suspense fallback={hiddenFallback}>
        <ColumnPerimeterConfirmDialog />
      </React.Suspense>
      {/* ADR-419 §gap-close — «Να κλείσω το κενό;» confirm (self-subscribing). */}
      <React.Suspense fallback={hiddenFallback}>
        <GapCloseConfirmDialog />
      </React.Suspense>
      {/* ADR-398 §3.17 — «Υιοθέτηση μεγέθους ορθογωνίου» confirm (self-subscribing). */}
      <React.Suspense fallback={hiddenFallback}>
        <ColumnAdoptSizeDialog />
      </React.Suspense>
      {/* ADR-363 §5.6 — «Οι διαστάσεις δημιουργούν τοιχίο» edit-time warn (self-subscribing). */}
      <React.Suspense fallback={hiddenFallback}>
        <ColumnBecomesWallDialog />
      </React.Suspense>
      {/* ADR-363 §5.6b — «Ασυνήθιστες διαστάσεις τοιχίου» (πάχος/μήκος) edit-time warn (self-subscribing). */}
      <React.Suspense fallback={hiddenFallback}>
        <ShearWallExtentDialog />
      </React.Suspense>
      {/* ADR-363 §5.6c — «Σχέσεις διατομής εκτός εύρους» ΓΕΝΙΚΟ edit-time warn (όλοι οι τύποι, self-subscribing). */}
      <React.Suspense fallback={hiddenFallback}>
        <SectionRelationshipDialog />
      </React.Suspense>
      {/* ADR-524 — «Πολλαπλή πλήρωση όμοιων πλαισίων» confirm (self-subscribing). */}
      <React.Suspense fallback={hiddenFallback}>
        <ColumnBatchFillConfirmDialog />
      </React.Suspense>
      {/* ADR-563 — «Αυτόματη Διαστασιολόγηση» options dialog (self-subscribing). */}
      <React.Suspense fallback={hiddenFallback}>
        <AutoDimensionOptionsDialog />
      </React.Suspense>
      {/* ADR-533 — «Ανίχνευση συμβόλου κουφώματος σε τοίχο» confirm (self-subscribing). */}
      <React.Suspense fallback={hiddenFallback}>
        <DxfSymbolDetectConfirmDialog />
      </React.Suspense>
      {/* ADR-529 — «Προαγωγή γωνιακής κολόνας σε Γ (boundary element)» confirm (self-subscribing). */}
      <React.Suspense fallback={hiddenFallback}>
        <ColumnPromoteConfirmDialog />
      </React.Suspense>
      {/* ADR-507 Φ3 — «η περιοχή έχει ήδη γραμμοσκίαση» confirm (warn+allow, self-subscribing). */}
      <React.Suspense fallback={hiddenFallback}>
        <HatchOverlapConfirmDialog />
        {/* ADR-714 §2.9 — ρώτα πριν το «άνοιξε εδώ» αλλάξει επίπεδο που έχει σχέδιο. */}
        <LevelReplaceConfirmDialog />
        {/* ADR-739 §36.22 — ρώτα πριν σβήσεις: μεταφορά περιοχής πάνω σε κελιά με περιεχόμενο. */}
        <TableRangeOverwriteConfirmDialog />
        {/* ADR-755 — ρώτα πριν χάσεις: συγχώνευση κρατά μόνο την επάνω αριστερή τιμή. */}
        <TableMergeDiscardConfirmDialog />
        {/* ADR-833 §1.4 — «Άνοιγμα» αρχείου Excel: αντικατάσταση περιεχομένου ή νέος πίνακας; */}
        <TableXlsxOpenConfirmDialog />
        {/* ADR-763 — «Εισαγωγή συνάρτησης»: ο κατάλογος πίσω από το `fx` της γραμμής τύπων. */}
        <TableInsertFunctionDialog />
        {/* 🔴 ADR-739 §61 — «Μορφοποίηση κελιών»: ο ΕΝΑΣ ξενιστής. Χωρίς props επίτηδες — και ο
            στόχος και η καρτέλα ταξιδεύουν στο αίτημα του store, γιατί ο κανόνας Α22 επιτρέπει
            στόχο ΕΞΩ από την επιλογή (δεξί κλικ στο E5 με μαρκαρισμένο το B2:D4) και ο ξενιστής
            δεν έχει τρόπο να το μαντέψει. Δες την κεφαλίδα του host. */}
        <TableFormatCellsDialogHost />
        {/* 🔴 ADR-828 Φ4β — ο διαχειριστής λιστών, όταν τον ζητά το «Σειρά…» του μενού συμπλήρωσης. */}
        <AutoFillListsDialogHost />
        {/* 🔴 ADR-828 Φ4β — η «Προσαρμοσμένη ταξινόμηση…» του μενού περιοχής. */}
        <TableSortDialogHost />
        {/* ADR-763 Φ2 — «Ορίσματα συνάρτησης»: το «OK» του προηγούμενου ανοίγει αυτόν.
            Το `levelManager` είναι για τη **ζωντανή αποτίμηση** (Φ2.3): το `= 20` δίπλα σε
            κάθε όρισμα θέλει το μοντέλο του πίνακα, δηλαδή τη σκηνή. */}
        <TableFunctionArgumentsDialog levelManager={levelManager} />
      </React.Suspense>
      <React.Suspense fallback={hiddenFallback}>
        <CalibrationDialog levelManager={levelManager} />
      </React.Suspense>
      {/* ADR-345 Fase 6: Import dialogs — SSOT owner (migrated from EnhancedDXFToolbar).
          🚀 PERF (2026-06-28): gate-at-mount (same pattern as CreditsDialog/FindReplace above) —
          these are purely controlled (open flag owned by `ui`), and the import modal/wizard are
          heavy trees that otherwise re-rendered on every scene/level commit while closed. */}
      {ui.showLegacyImport && (
        <React.Suspense fallback={hiddenFallback}>
          <DxfImportModal
            isOpen={ui.showLegacyImport}
            onClose={() => ui.setShowLegacyImport(false)}
            /* ADR-716 Φ5 — η ρητή επιλογή μονάδων ταξιδεύει ως `DxfSaveContext.userDrawingUnits`,
               το ΙΔΙΟ πεδίο που χρησιμοποιεί ο wizard: ΕΝΑ λεξιλόγιο, ένας δρόμος. Χωρίς ρητή
               επιλογή μένει `undefined` ⇒ ακριβώς η προηγούμενη συμπεριφορά (setSaveContext(null)). */
            onImport={async (file, encoding, userDrawingUnits) => {
              await handleFileImportWithEncoding(
                file,
                encoding,
                userDrawingUnits ? { userDrawingUnits } : undefined,
              );
            }}
          />
        </React.Suspense>
      )}
      {ui.showEnhancedImport && (
        <React.Suspense fallback={hiddenFallback}>
          <SimpleProjectDialog
            isOpen={ui.showEnhancedImport}
            onClose={() => ui.setShowEnhancedImport(false)}
            onFloorImported={(file, meta) => { void importIntoTargetLevel(file, meta); }}
          />
        </React.Suspense>
      )}
      {ui.showImportWizard && (
        <React.Suspense fallback={hiddenFallback}>
          <FloorplanImportWizard
            isOpen={ui.showImportWizard}
            onClose={() => ui.setShowImportWizard(false)}
            onComplete={(file, meta) => {
              ui.setShowImportWizard(false);
              void importIntoTargetLevel(file, meta);
            }}
          />
        </React.Suspense>
      )}
      <React.Suspense fallback={hiddenFallback}><ConstructionLayerScaffoldDialog /></React.Suspense>
      {/* Gate-at-mount: both are purely controlled (open flag owned by parent,
          no internal EventBus listener). DxfFindReplaceHost scans the whole
          scene for text entities — unmount it while closed so it stays out of
          the per-selection re-render tree. */}
      {findReplaceOpen && <React.Suspense fallback={hiddenFallback}><DxfFindReplaceHost open={findReplaceOpen} onOpenChange={setFindReplaceOpen} /></React.Suspense>}
      {symbolPickerOpen && <React.Suspense fallback={hiddenFallback}><DxfSymbolPickerHost open={symbolPickerOpen} onOpenChange={setSymbolPickerOpen} /></React.Suspense>}
      <React.Suspense fallback={hiddenFallback}><RenumberOpeningsHost projectId={projectId} floorplanId={floorplanId} /></React.Suspense>
      <React.Suspense fallback={hiddenFallback}><OpeningTagStyleHost projectId={projectId} /></React.Suspense>
      <React.Suspense fallback={hiddenFallback}><OpeningSchedulePdfHost getEntities={() => (levelManager.getLevelScene(levelManager.currentLevelId ?? '')?.entities ?? []) as unknown as ReadonlyArray<Record<string, unknown>>} levels={levelManager.levels} /></React.Suspense>
      {/* ADR-396 P6 — Thermal Envelope (ETICS) authoring dialog (opened via Analyze tab). */}
      <React.Suspense fallback={hiddenFallback}><ThermalEnvelopeHost currentLevelId={levelManager.currentLevelId} levels={levelManager.levels} getLevelScene={levelManager.getLevelScene} setLevelScene={levelManager.setLevelScene} projectId={projectId} /></React.Suspense>
      {/* ADR-363 §6 Phase 8 — BIM Schedule («Πίνακας BIM») dialog (opened via Analyze tab). */}
      <React.Suspense fallback={hiddenFallback}><BimScheduleHostLeaf /></React.Suspense>
      {/* ADR-453 — Print/Export («Εκτύπωση») dialog (opened via Analyze → Εκτύπωση). */}
      <React.Suspense fallback={hiddenFallback}><PrintHost /></React.Suspense>
      {/* ADR-662 Φάση 1 — «Τοπογραφικό» ribbon bridge (mounts topo hooks + section-in-dialog). */}
      <React.Suspense fallback={hiddenFallback}><TopoRibbonHost /></React.Suspense>
      {/* ADR-505 — Export («Εξαγωγή») dialog (opened via Analyze → Εξαγωγή). */}
      <React.Suspense fallback={hiddenFallback}><ExportHost projectId={projectId} buildingId={buildingId ?? undefined} /></React.Suspense>
      {/* ADR-845 Φ4.2β/Βήμα Γ — δημοσίευση 3D μοντέλου (opened via Analyze → «Δημοσίευση 3D»). */}
      <React.Suspense fallback={hiddenFallback}><PublishModelHost buildingId={buildingId ?? undefined} /></React.Suspense>
      {/* ADR-909 Β2.5 — δημοσίευση κάτοψης (opened via Analyze → «Δημοσίευση κάτοψης»). */}
      <React.Suspense fallback={hiddenFallback}><PublishFloorplanHost buildingId={buildingId ?? undefined} /></React.Suspense>
      {/* ADR-651 Φάση Ε — engineer-stamp dialog (opened via «Πινακίδα Σχεδίου» → «Σφραγίδα…»). */}
      <React.Suspense fallback={hiddenFallback}><StampHost /></React.Suspense>

      <React.Suspense fallback={hiddenFallback}><AiTitleBlockHost projectId={projectId} /></React.Suspense>
      {/* ADR-651 Φάση Η — revisions dialog (opened via «Πινακίδα Σχεδίου» → «Αναθεωρήσεις…»). */}
      <React.Suspense fallback={hiddenFallback}><RevisionsHost projectId={projectId} /></React.Suspense>
      {/* ADR-651 Φάση Θ — βιβλιοθήκη προτύπων πινακίδας (αποθήκευση/δημοσίευση/απόσπαση/pull). */}
      <React.Suspense fallback={hiddenFallback}><TitleBlockLibraryDialogHost projectId={projectId} /></React.Suspense>
      {/* ADR-457 — Column Reinforcement Detail Sheet (opened via column contextual tab). */}
      <React.Suspense fallback={hiddenFallback}><ColumnDetailHost levelManager={levelManager} /></React.Suspense>
      {/* ADR-463 — Footing Reinforcement Detail Sheet (opened via foundation contextual tab). */}
      <React.Suspense fallback={hiddenFallback}><FoundationDetailHost levelManager={levelManager} /></React.Suspense>
      {/* ADR-471 — Beam Reinforcement Detail Sheet (opened via beam contextual tab). */}
      <React.Suspense fallback={hiddenFallback}><BeamDetailHost levelManager={levelManager} /></React.Suspense>
      {/* ADR-476 — Slab Reinforcement Detail Sheet (opened via slab contextual tab). */}
      <React.Suspense fallback={hiddenFallback}><SlabDetailHost levelManager={levelManager} /></React.Suspense>
      {/* ADR-723 — «Διαχειριστής Στρώσεων» ως modeless palette (View tab ή Ctrl+L).
          Μένει ανοιχτή ΕΝΩ ο χρήστης δουλεύει στον καμβά — δεν είναι dialog. */}
      <React.Suspense fallback={hiddenFallback}><AdminLayerManagerPalette projectId={projectId ?? null} /></React.Suspense>
      {/* ADR-736 Φ4 — μητρώο συνημμένων· modeless, ανοίγει από Insert > Εξωτερικές Αναφορές. */}
      <React.Suspense fallback={hiddenFallback}><ExternalReferencesPalette /></React.Suspense>
      {/* ADR-745 Φ3β — η πινακίδα του τοπογράφου ως πρόταση σύνδεσης. Modeless: η βάση αλλάζει
          ενόσω το σχέδιο είναι ανοιχτό, οπότε η ίδια ερώτηση αξίζει να ξαναγίνει. */}
      <React.Suspense fallback={hiddenFallback}>
        <TitleBlockBindingPalette
          levelId={levelManager.currentLevelId ?? null}
          projectId={projectId}
          // 🔴 `?? null`, ΠΟΤΕ `?? ''` (ADR-745 §Γ2): μηδενίσιμο εκ σχεδιασμού και φτάνει
          // ΑΡΓΟΤΕΡΑ από την πρώτη απόδοση. Είναι μέρος του ντετερμινιστικού κλειδιού, οπότε
          // κενή συμβολοσειρά θα γεννούσε δεύτερο έγγραφο στο δεύτερο κλικ. Το `floorplanId`
          // από πάνω κάνει `?? undefined` γιατί εκεί η απουσία είναι αδιάφορη· εδώ όχι.
          fileRecordId={levelManager.fileRecordId ?? null}
        />
      </React.Suspense>
      {/* ADR-736 §5 — η ΑΥΤΟΜΑΤΗ επίλυση συνημμένων. Ξεχωριστό host γιατί η παλέτα από πάνω
          αποδίδει `null` όσο είναι κλειστή: μέσα της, το «αυτόματα» σήμαινε στην πράξη «μόλις
          ο χρήστης ανοίξει το μητρώο». Ζωγραφίζει τίποτα· υπάρχει μόνο για να είναι mounted. */}
      <React.Suspense fallback={hiddenFallback}><ExternalReferencesAutoResolveHost /></React.Suspense>
      {/* ADR-683 Φ3.1β — «Ανάθεση προμέτρησης» modal (opened from the imported-mesh contextual tab). */}
      <React.Suspense fallback={hiddenFallback}><ImportedMeshBoqHost levelManager={levelManager} projectId={projectId} /></React.Suspense>
      {/* ADR-686 Φ5 — «Αντιστοίχιση Υλικών» modal (opened from the imported-mesh contextual tab). */}
      <React.Suspense fallback={hiddenFallback}><ImportedMeshMaterialMapHost levelManager={levelManager} projectId={projectId} /></React.Suspense>
      {/* «Όροφοι Κτιρίου» modal (opened from Levels panel ⚙️ or floor-tab right-click). */}
      <React.Suspense fallback={hiddenFallback}><FloorManagementDialogHost buildingId={buildingId} /></React.Suspense>
      {/* ADR-581 — «Αντιγραφή Ιδιοτήτων» modal (opened from multi-selection contextual tab). */}
      <React.Suspense fallback={hiddenFallback}><MatchPropertiesDialogHost levelManager={levelManager} /></React.Suspense>
      {/* ADR-652 M6 — «Δημιουργία Block» dialog (opened από Home→Modify με ενεργή επιλογή). */}
      <CreateBlockDialogHost levelManager={levelManager} projectId={projectId} />
      {USE_AI_DRAWING_ASSISTANT && (
        <React.Suspense fallback={hiddenFallback}>
          <DxfAiChatPanel
            isOpen={ui.aiChatOpen}
            onClose={() => ui.setAiChatOpen(false)}
            getScene={levelManager.getLevelScene}
            setScene={levelManager.setLevelScene}
            levelId={levelManager.currentLevelId || '0'}
          />
        </React.Suspense>
      )}
    </>
  );
}
