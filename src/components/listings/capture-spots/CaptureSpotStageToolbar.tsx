'use client';

/**
 * @fileoverview **Η ΓΡΑΜΜΗ ΕΡΓΑΛΕΙΩΝ ΤΗΣ ΚΑΤΟΨΗΣ ΣΤΟΝ ΕΠΕΞΕΡΓΑΣΤΗ** — τα ΙΔΙΑ χειριστήρια με τον θεατή του γραφείου (ADR-897 §3.11).
 * @related use-capture-spot-viewport.ts (η κατάσταση) · shared/files/media/MeasureToolbar · FloorplanGalleryZoomControls
 * @module components/listings/capture-spots/CaptureSpotStageToolbar
 *
 * 🔁 **Κανένα αντίγραφο**: μέτρηση και ζουμ είναι **τα ίδια components** με την κεφαλή αρχείου του γραφείου
 *   (`FloorplanGalleryToolbar`) — ίδια εικονίδια, ίδιες ετικέτες, ίδια όρια ζουμ (`ZOOM_CONFIG`).
 * ✂️ **Χωρίς λήψη/διαγραφή** (Figma · Matterport Workshop · Bluebeam): η διαχείριση αρχείου δεν ζει μέσα στο εργαλείο
 *   σχολιασμού — εδώ η εικόνα είναι το PNG δημοσίευσης, και η διαγραφή θα έσβηνε τη βάση της δουλειάς.
 * 🖥️ **«Πλήρης οθόνη» = εστίαση** (Figma «Hide UI»): ο διάλογος είναι ήδη σε όλη την οθόνη· κρύβεται η πλαϊνή στήλη.
 */

import type { ReactNode } from 'react';
import { LocateFixed, Maximize, Minimize } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { ToggleButton } from '@/components/ui/toggle-button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { FloorplanGalleryZoomControls } from '@/components/shared/files/media/FloorplanGalleryZoomControls';
import { MeasureToolbar, type MeasureMode } from '@/components/shared/files/media/MeasureToolbar';
import { ScaleCalibrationButton } from '@/components/shared/files/media/calibration/ScaleCalibrationButton';
import type { ScaleCalibrationTool } from '@/components/shared/files/media/calibration/use-scale-calibration-tool';
import { useIconSizes } from '@/hooks/useIconSizes';
import { useTranslation } from '@/i18n/hooks/useTranslation';

import type { CaptureSpotViewport } from './use-capture-spot-viewport';

const K = 'property-market:photoCaptureSpots.viewer';

export interface CaptureSpotStageToolbarProps {
  readonly viewport: CaptureSpotViewport;
  readonly measureScopeKey: string;
  /**
   * 📏 ADR-340 §3.13 — η κλίμακα (σχέδιο · δήλωση αρχείου · καμία) και το εργαλείο «Ορισμός κλίμακας». Η κατάσταση
   * λέγεται ρητά — ποτέ ψεύτικα μέτρα.
   */
  readonly calibration: ScaleCalibrationTool;
  readonly canZoomToSelection: boolean;
  readonly focused: boolean;
  readonly onToggleFocus: () => void;
}

interface IconActionProps {
  readonly label: string;
  readonly onClick: () => void;
  readonly disabled?: boolean;
  readonly children: ReactNode;
}

function IconAction({ label, onClick, disabled, children }: IconActionProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button type="button" variant="ghost" size="sm" onClick={onClick} disabled={disabled} aria-label={label}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function CaptureSpotStageToolbar(props: CaptureSpotStageToolbarProps) {
  const { viewport, measureScopeKey, calibration, canZoomToSelection, focused, onToggleFocus } = props;
  const { t } = useTranslation(['property-market', 'files-media']);
  const iconSizes = useIconSizes();
  const focusLabel = t(focused ? `${K}.focusExit` : `${K}.focusEnter`);
  const FocusIcon = focused ? Minimize : Maximize;
  // Ένα εργαλείο τη φορά: η μέτρηση κλείνει τη βαθμονόμηση, και το αντίστροφο (`onActivate`).
  const onMeasureMode = (mode: MeasureMode | null) => {
    if (mode !== null) calibration.stop();
    viewport.setMeasureMode(mode);
  };

  return (
    <nav aria-label={t(`${K}.toolbarAria`)} className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
      <p className="m-0 mr-auto hidden text-xs text-muted-foreground xl:block">
        {viewport.measureMode === null && !calibration.active
          ? t(`${K}.panHint`)
          : t(`files-media:floorplan.scale.status.${calibration.resolved.status}`)}
      </p>
      <MeasureToolbar mode={viewport.measureMode} onModeChange={onMeasureMode} scopeKey={measureScopeKey} />
      <ScaleCalibrationButton tool={calibration} onActivate={() => viewport.setMeasureMode(null)} />
      <span className="h-5 w-px bg-border" aria-hidden />
      <section className="flex items-center gap-1">
        <IconAction label={t(`${K}.zoomToSelection`)} onClick={viewport.zoomToSelection} disabled={!canZoomToSelection}>
          <LocateFixed className={iconSizes.sm} aria-hidden />
        </IconAction>
        <FloorplanGalleryZoomControls zp={viewport.zp} />
        <Tooltip>
          <TooltipTrigger asChild>
            <ToggleButton pressed={focused} variant="ghost" size="sm" onClick={onToggleFocus} aria-label={focusLabel}>
              <FocusIcon className={iconSizes.sm} aria-hidden />
            </ToggleButton>
          </TooltipTrigger>
          <TooltipContent>{focusLabel}</TooltipContent>
        </Tooltip>
      </section>
    </nav>
  );
}
