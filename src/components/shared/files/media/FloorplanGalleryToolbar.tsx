'use client';

/**
 * ADR-912 §12.17 — **Η γραμμή εργαλείων της κάτοψης: ΜΙΑ σειρά στο στενό, όλα στο φαρδύ.**
 *
 * 🔴 Μετρημένο (390×844, στιγμιότυπο Giorgio 2026-10-18): σειρά «‹ Κατόψεις property-fl… (1/2) ›» 49px + 13 κουμπιά σε
 *   2 σειρές 85px — 134px πάνω από μια κάτοψη 280px. Το όνομα αρχείου ήταν τεχνικό και το έκοβε το `truncate`.
 * 🏆 Google Maps · Apple Photos · Drive viewer: στο κινητό μένουν 3–4 ενέργειες και «⋯»· η μεγέθυνση γίνεται με
 *   **pinch** (ήδη στο `useZoomPan`), άρα τα +/−/100% δεν πιάνουν θέση — ζουν στο «⋯» για όποιον δεν έχει δύο δάχτυλα.
 *
 * 🔑 **Αποφασίζει ο χώρος της γραμμής, όχι το παράθυρο** (`useContainerClass`, ADR-912 §2.1): η κάτοψη στενεύει και σε
 *   desktop με ανοιχτό επιθεωρητή. `measuring` (SSR · jsdom) ⇒ η φαρδιά, όπως πριν.
 * 🔑 **Καμία δυνατότητα δεν χάνεται**: ό,τι φεύγει από τη σειρά μπαίνει στο ΕΝΑ «⋯» (`ActionOverflowMenu`) — μέτρηση και
 *   3D ως `menuitemcheckbox`, η διαγραφή τελευταία, κόκκινη, κάτω από διαχωριστικό. Ενεργό εργαλείο μέτρησης μένει
 *   **ορατό** στη σειρά, ώστε να κλείνει με ένα πάτημα.
 * 🔑 **‹ 1/2 ›** = το ΕΝΑ `FileSequenceNav` (§12.16)· στο στενό χωρίς όνομα αρχείου — το λέει ήδη η καρτέλα.
 */

import { useRef } from 'react';
import { Box, Download, DraftingCompass, Eraser, Layers, Maximize2, Moon, PencilRuler, Sun, Trash2, ZoomIn, ZoomOut } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ToggleButton } from '@/components/ui/toggle-button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { FileSequenceNav } from '@/components/file-manager/FileSequenceNav';
import type { FileSequence } from '@/components/file-manager/hooks/useFileSequence';
import { ActionOverflowMenu } from '@/core/entity-headers/EntityHeaderActions';
import type { EntityHeaderAction } from '@/core/entity-headers/UnifiedEntityHeaderSystem';
import { useContainerClass } from '@/hooks/media/useContainerClass';
import { useIconSizes } from '@/hooks/useIconSizes';
import { useSceneFileLevelId } from '@/hooks/useSceneFileLevelId';
import type { useZoomPan } from '@/hooks/useZoomPan';
import type { FileRecord } from '@/types/file-record';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { dxfViewerLevelHref } from '@/lib/dxf-viewer/dxf-viewer-routes';
import { useRouter } from '@/lib/workspace/navigation';
import { useFileItemExtension } from '@/components/shared/files/file-item-actions';
import { Bim3DToggleButton } from '@/components/shared/files/media/Bim3DToggleButton';
import { FloorplanGalleryZoomControls } from '@/components/shared/files/media/FloorplanGalleryZoomControls';
import { FloorplanInkPicker } from '@/components/shared/files/media/FloorplanInkPicker';
import { MEASURE_TOOLS, MeasureToolbar, type MeasureMode } from '@/components/shared/files/media/MeasureToolbar';
import { OpenInDxfViewerButton } from '@/components/shared/files/media/OpenInDxfViewerButton';
import { ScaleCalibrationButton } from '@/components/shared/files/media/calibration/ScaleCalibrationButton';
import type { ScaleCalibrationTool } from '@/components/shared/files/media/calibration/use-scale-calibration-tool';
import { useLocalMeasurements } from '@/components/shared/files/media/useLocalMeasurements';
import type { DxfDrawingMode } from '@/components/shared/files/media/floorplan-gallery-config';
import { getFileIcon } from '@/components/shared/files/media/floorplan-gallery-config';
import { FLOORPLAN_TOOLBAR_COMPACT_BELOW_REM, floorplanToolbarFrameClass } from '@/components/shared/files/media/floorplan-toolbar-frame';


export interface FloorplanToolbarDxf {
  readonly drawingMode: DxfDrawingMode;
  readonly onToggleDrawingMode: () => void;
  readonly inkColor: string | null;
  readonly onInkChange: (ink: string | null) => void;
  /** `null` = η σκηνή δεν έχει στοιχεία BIM ⇒ καμία εναλλαγή 3D. */
  readonly bim3D: { readonly active: boolean; readonly onToggle: () => void } | null;
}

/** ADR-340 — ο πίνακας «Επίπεδα» (PDF και DXF)· `null` = το σχέδιο δεν έχει κανένα επίπεδο ⇒ κανένα κουμπί. */
export interface FloorplanToolbarLayers {
  readonly open: boolean;
  readonly onToggle: () => void;
}

export interface FloorplanGalleryToolbarProps {
  readonly sequence: FileSequence | null;
  readonly fileName: string | null;
  readonly fileExt: string;
  /**
   * Το αρχείο που προβάλλεται — για ό,τι πρόσθεσε ο κάτοχος της οθόνης σε αυτό (`file-item-actions`, ADR-866 §2.13.2).
   * Απόν ⇒ καμία προσθήκη.
   */
  readonly file?: FileRecord | null;
  readonly zp: ReturnType<typeof useZoomPan>;
  readonly onOpenFullscreen: () => void;
  /** `null` = η τρέχουσα κάτοψη δεν είναι DXF. */
  readonly dxf: FloorplanToolbarDxf | null;
  readonly layers?: FloorplanToolbarLayers | null;
  readonly measureMode: MeasureMode | null;
  readonly onMeasureModeChange: (mode: MeasureMode | null) => void;
  readonly measureScopeKey: string | null;
  /** Το αρχείο σκηνής που προβάλλεται — για το «Άνοιγμα στο DXF»· `null` εκτός DXF. */
  readonly dxfFileId: string | null;
  /** 📏 ADR-340 §3.13 — «Ορισμός κλίμακας» του ΙΔΙΟΥ του αρχείου (PDF/εικόνα), πάνω στο σχέδιο· `null` εκτός raster. */
  readonly scaleTool?: ScaleCalibrationTool | null;
  readonly onDownload: () => void;
  readonly downloadDisabled: boolean;
  readonly onDelete?: () => void;
}

const DIVIDER = 'w-px h-6 bg-border mx-1';

export function FloorplanGalleryToolbar(props: FloorplanGalleryToolbarProps) {
  const { t } = useTranslation(['files-media']);
  const ref = useRef<HTMLElement>(null);
  const compact = useContainerClass(ref, FLOORPLAN_TOOLBAR_COMPACT_BELOW_REM, { zeroWidth: 'measuring' }) === 'narrow';

  return (
    <header
      ref={ref}
      data-floorplan-toolbar={compact ? 'compact' : 'wide'}
      className={floorplanToolbarFrameClass(compact)}
      aria-label={t('files-media:floorplan.actions')}
    >
      {compact ? <CompactToolbar {...props} /> : <WideToolbar {...props} />}
    </header>
  );
}

// ── ΣΤΕΝΗ: ‹ 1/2 › · [ενεργή μέτρηση] · χρώμα · πλήρης οθόνη · λήψη · ⋯ ─────────────────────────────────────────

function CompactToolbar(props: FloorplanGalleryToolbarProps) {
  const { t } = useTranslation(['files-media']);
  const iconSizes = useIconSizes();
  const { actions, destructive } = useOverflowActions(props);

  return (
    <>
      {props.sequence ? <FileSequenceNav sequence={props.sequence} /> : <span aria-hidden="true" />}
      <nav className="flex min-w-0 items-center gap-0.5" aria-label={t('files-media:floorplan.actions')}>
        <ActiveMeasureToggle mode={props.measureMode} onModeChange={props.onMeasureModeChange} />
        {props.layers?.open && <FloorplanLayersToggle layers={props.layers} />}
        {props.dxf && <FloorplanInkPicker inkColor={props.dxf.inkColor} onChange={props.dxf.onInkChange} />}
        <IconAction label={t('files-media:floorplan.fullscreen')} onClick={props.onOpenFullscreen}>
          <Maximize2 className={iconSizes.sm} aria-hidden="true" />
        </IconAction>
        <IconAction label={t('files-media:floorplan.download')} onClick={props.onDownload} disabled={props.downloadDisabled}>
          <Download className={iconSizes.sm} aria-hidden="true" />
        </IconAction>
        <ActionOverflowMenu actions={actions} destructive={destructive} />
      </nav>
    </>
  );
}

/** Το κουμπί του πίνακα «Επίπεδα» — στη φαρδιά πάντα, στη στενή μόνο όσο είναι ανοιχτός (ό,τι είναι «αναμμένο» φαίνεται). */
export function FloorplanLayersToggle({ layers }: { readonly layers: FloorplanToolbarLayers }) {
  const { t } = useTranslation(['files-media']);
  const iconSizes = useIconSizes();
  const label = t('files-media:floorplan.layers.toolLabel');
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <ToggleButton pressed={layers.open} variant="ghost" size="sm" aria-label={label} onClick={layers.onToggle} className="h-9 w-9 p-0">
          <Layers className={iconSizes.sm} aria-hidden="true" />
        </ToggleButton>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/** Το ενεργό εργαλείο μέτρησης μένει στη σειρά: ό,τι είναι «αναμμένο» δεν κρύβεται σε μενού. */
function ActiveMeasureToggle({ mode, onModeChange }: { mode: MeasureMode | null; onModeChange: (m: MeasureMode | null) => void }) {
  const { t } = useTranslation(['files-media']);
  const iconSizes = useIconSizes();
  const tool = MEASURE_TOOLS.find((candidate) => candidate.mode === mode);
  if (!tool) return null;
  const label = t(tool.labelKey);
  return (
    <ToggleButton pressed variant="ghost" size="sm" aria-label={label} onClick={() => onModeChange(null)} className="h-9 w-9 p-0">
      <tool.Icon className={iconSizes.sm} aria-hidden={true} />
    </ToggleButton>
  );
}

function IconAction({ label, onClick, disabled, children }: {
  label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="sm" onClick={onClick} disabled={disabled} aria-label={label} className="h-9 w-9 p-0">
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/** Ό,τι δεν χωρά στη σειρά, με τη σειρά του φαρδιού: θέαση → μέτρηση → εργασία → (κόκκινο) διαγραφή. */
function useOverflowActions(props: FloorplanGalleryToolbarProps) {
  const { t } = useTranslation(['files-media', 'bim3d']);
  const router = useRouter();
  const { count, clearAll } = useLocalMeasurements(props.measureScopeKey);
  const levelId = useSceneFileLevelId(props.dxfFileId);
  const { zp, dxf } = props;
  const extension = useFileItemExtension(props.file ?? null);

  const actions: EntityHeaderAction[] = [
    ...extension.actions,
    { label: t('files-media:floorplan.zoomIn'), icon: ZoomIn, onClick: zp.zoomIn },
    { label: t('files-media:floorplan.zoomOut'), icon: ZoomOut, onClick: zp.zoomOut },
    { label: t('files-media:floorplan.resetZoom'), icon: Maximize2, onClick: zp.resetAll },
    ...(props.layers ? [{
      label: t('files-media:floorplan.layers.toolLabel'), icon: Layers, onClick: props.layers.onToggle, pressed: props.layers.open,
    }] : []),
    ...(dxf ? [{
      label: dxf.drawingMode === 'dark' ? t('files-media:floorplan.lightMode') : t('files-media:floorplan.darkMode'),
      icon: dxf.drawingMode === 'dark' ? Sun : Moon,
      onClick: dxf.onToggleDrawingMode,
    }] : []),
    ...(dxf?.bim3D ? [{ label: t('bim3d:modeToggle.label'), icon: Box, onClick: dxf.bim3D.onToggle, pressed: dxf.bim3D.active }] : []),
    ...MEASURE_TOOLS.map(({ mode, Icon, labelKey }) => ({
      label: t(labelKey),
      icon: Icon,
      pressed: props.measureMode === mode,
      onClick: () => props.onMeasureModeChange(props.measureMode === mode ? null : mode),
    })),
    ...(count > 0 ? [{ label: t('files-media:floorplan.measure.clearAll'), icon: Eraser, onClick: clearAll }] : []),
    ...scaleToolAction(props, t('files-media:floorplan.scale.toolLabel')),
    ...(levelId ? [{ label: t('files-media:floorplan.openInDxf'), icon: PencilRuler, onClick: () => router.push(dxfViewerLevelHref(levelId)) }] : []),
  ];
  const destructive: EntityHeaderAction[] = props.onDelete
    ? [{ label: t('files-media:floorplan.delete'), icon: Trash2, onClick: props.onDelete }]
    : [];
  return { actions, destructive };
}

/** Το «Ορισμός κλίμακας» στο «⋯» της στενής γραμμής — ίδια πράξη με το κουμπί της φαρδιάς. */
function scaleToolAction(props: FloorplanGalleryToolbarProps, label: string): EntityHeaderAction[] {
  const tool = props.scaleTool;
  if (!tool || !tool.canCalibrate) return [];
  const onClick = () => {
    if (tool.active) { tool.stop(); return; }
    props.onMeasureModeChange(null);
    tool.start();
  };
  return [{ label, icon: DraftingCompass, onClick, pressed: tool.active }];
}

// ── ΦΑΡΔΙΑ: η διάταξη ως τώρα (όνομα + ‹ 1/2 › · όλα τα εργαλεία, με αναδίπλωση) ─────────────────────────────────

function WideToolbar(props: FloorplanGalleryToolbarProps) {
  const { t } = useTranslation(['files-media']);
  const { dxf } = props;

  return (
    <>
      <nav className="flex min-w-0 items-center gap-2" aria-label={t('files-media:floorplan.navigation')}>
        {getFileIcon(props.fileExt)}
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="font-medium truncate max-w-[16rem]">{props.fileName || t('files-media:floorplan.untitled')}</span>
          </TooltipTrigger>
          <TooltipContent>{props.fileName}</TooltipContent>
        </Tooltip>
        {props.sequence && <FileSequenceNav sequence={props.sequence} />}
      </nav>
      {/* ADR-907 §11.14 — αναδιπλώνει: στα 320 / 390 μετρήθηκαν 9 ενέργειες κομμένες εκτός κάδρου, άφταστες. */}
      <nav className="flex flex-wrap items-center gap-1" aria-label={t('files-media:floorplan.actions')}>
        {props.layers && <FloorplanLayersToggle layers={props.layers} />}
        {dxf && <WideDxfControls dxf={dxf} />}
        <MeasureToolbar mode={props.measureMode} onModeChange={props.onMeasureModeChange} scopeKey={props.measureScopeKey} />
        {props.scaleTool && <ScaleCalibrationButton tool={props.scaleTool} onActivate={() => props.onMeasureModeChange(null)} />}
        <span className={DIVIDER} aria-hidden="true" />
        <FloorplanGalleryZoomControls zp={props.zp} showFullscreen onOpenFullscreen={props.onOpenFullscreen} />
        <span className={DIVIDER} aria-hidden="true" />
        <OpenInDxfViewerButton fileId={props.dxfFileId} />
        <WideFileActions {...props} />
      </nav>
    </>
  );
}

function WideDxfControls({ dxf }: { dxf: FloorplanToolbarDxf }) {
  const { t } = useTranslation(['files-media']);
  const iconSizes = useIconSizes();
  const toLight = dxf.drawingMode === 'dark';
  const label = toLight ? t('files-media:floorplan.lightMode') : t('files-media:floorplan.darkMode');
  return (
    <>
      {dxf.bim3D && <Bim3DToggleButton active={dxf.bim3D.active} onToggle={dxf.bim3D.onToggle} />}
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="sm" onClick={dxf.onToggleDrawingMode} aria-label={label} aria-pressed={!toLight}>
            {toLight ? <Sun className={iconSizes.sm} aria-hidden="true" /> : <Moon className={iconSizes.sm} aria-hidden="true" />}
          </Button>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
      <FloorplanInkPicker inkColor={dxf.inkColor} onChange={dxf.onInkChange} />
      <span className={DIVIDER} aria-hidden="true" />
    </>
  );
}

function WideFileActions({ onDownload, downloadDisabled, onDelete, file }: FloorplanGalleryToolbarProps) {
  const { t } = useTranslation(['files-media']);
  const iconSizes = useIconSizes();
  const extension = useFileItemExtension(file ?? null);
  return (
    <>
      {extension.badge !== null && <Badge variant="secondary">{extension.badge}</Badge>}
      {extension.actions.map((action) => (
        <Button key={action.label} variant="ghost" size="sm" onClick={action.onClick} disabled={action.disabled}>
          {action.icon && <action.icon className={iconSizes.sm} aria-hidden="true" />}
          {action.label}
        </Button>
      ))}
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="sm" onClick={onDownload} disabled={downloadDisabled} aria-label={t('files-media:floorplan.download')}>
            <Download className={iconSizes.sm} aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{t('files-media:floorplan.download')}</TooltipContent>
      </Tooltip>
      {onDelete && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="sm" onClick={onDelete} className="text-destructive hover:text-destructive" aria-label={t('files-media:floorplan.delete')}>
              <Trash2 className={iconSizes.sm} aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t('files-media:floorplan.delete')}</TooltipContent>
        </Tooltip>
      )}
    </>
  );
}
