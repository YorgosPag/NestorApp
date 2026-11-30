'use client';

/**
 * @fileoverview 📏 **Το κουμπί «Ορισμός κλίμακας»** — ΙΔΙΟ στη γραμμή του επεξεργαστή θέσεων λήψης και του θεατή
 * γραφείου (ADR-340 §3.13). Το tooltip λέει **και** την τρέχουσα κατάσταση (σχέδιο · βαθμονομημένη · pixel).
 * @module components/shared/files/media/calibration/ScaleCalibrationButton
 */

import { DraftingCompass } from 'lucide-react';

import { ToggleButton } from '@/components/ui/toggle-button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useIconSizes } from '@/hooks/useIconSizes';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { cn } from '@/lib/utils';

import type { ScaleCalibrationTool } from './use-scale-calibration-tool';

export interface ScaleCalibrationButtonProps {
  readonly tool: ScaleCalibrationTool;
  /** Κλείνει τα άλλα εργαλεία μέτρησης — ένα εργαλείο ενεργό τη φορά (Bluebeam). */
  readonly onActivate?: () => void;
}

export function ScaleCalibrationButton({ tool, onActivate }: ScaleCalibrationButtonProps) {
  const { t } = useTranslation(['files-media']);
  const iconSizes = useIconSizes();
  if (!tool.canCalibrate) return null;
  const label = t('floorplan.scale.toolLabel');
  const status = t(`floorplan.scale.status.${tool.resolved.status}`);
  const attention = tool.resolved.status === 'inherited' || tool.resolved.status === 'mismatch';
  const toggle = () => {
    if (tool.active) tool.stop();
    else { onActivate?.(); tool.start(); }
  };
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <ToggleButton pressed={tool.active} variant="ghost" size="sm" onClick={toggle} aria-label={`${label} — ${status}`}>
          <DraftingCompass className={cn(iconSizes.sm, attention && 'text-destructive')} aria-hidden />
        </ToggleButton>
      </TooltipTrigger>
      <TooltipContent>{label} — {status}</TooltipContent>
    </Tooltip>
  );
}
