'use client';

/**
 * ADR-957 §3.21 Κ1β — the ⧓ control on a scene cut and its popover: the kind of transition (Radix Select, ADR-001), its
 * length, and «apply to all».
 *
 * 🔑 The slider shows the REAL length — `effectiveTransitionSec`, the engine's ONE answer — and cannot ask for more than
 *   the cut allows (`sceneTransitionMaxSec`, the same answer asked with the longest request). What you see is what renders.
 *
 * @module components/video-composer/transitions/SceneTransitionPopover
 */

import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { formatNumberIn } from '@/lib/intl-formatting';
import {
  effectiveTransitionSec,
  isSceneTransitionKind,
  SCENE_TRANSITION_DURATION,
  SCENE_TRANSITION_KINDS,
  sceneTransitionMaxSec,
  sceneTransitionOf,
  type SceneTransition,
  type SceneTransitionKind,
  type TimelineScene,
} from '@/lib/media/video-composer';
import { cn } from '@/lib/utils';

/** Static keys (CHECK 3.8 / 3.13 resolve literals, not templates). */
const KIND_KEY = {
  cut: 'media.transitions.kinds.cut',
  crossfade: 'media.transitions.kinds.crossfade',
  'dip-black': 'media.transitions.kinds.dipBlack',
  'dip-white': 'media.transitions.kinds.dipWhite',
  wipe: 'media.transitions.kinds.wipe',
  slide: 'media.transitions.kinds.slide',
  zoom: 'media.transitions.kinds.zoom',
} as const satisfies Record<SceneTransitionKind, string>;

const SECONDS_FORMAT = { minimumFractionDigits: 1, maximumFractionDigits: 2 } as const satisfies Intl.NumberFormatOptions;

export interface SceneTransitionPopoverProps {
  readonly previous: TimelineScene;
  readonly scene: TimelineScene;
  /** 1-based numbers of the two scenes, for the control's name. */
  readonly fromNumber: number;
  readonly toNumber: number;
  readonly onChange: (transition: SceneTransition) => void;
  readonly onApplyToAll: (transition: SceneTransition) => void;
}

interface DurationFieldProps {
  readonly transition: SceneTransition;
  readonly realSec: number;
  readonly maxSec: number;
  readonly onChange: (transition: SceneTransition) => void;
}

function DurationField({ transition, realSec, maxSec, onChange }: DurationFieldProps) {
  const { t, i18n } = useTranslation('files-media');
  const isCut = transition.kind === 'cut';
  const shown = isCut ? 0 : realSec;
  const valueText = t('media.transitions.seconds', { value: formatNumberIn(i18n.language, shown, SECONDS_FORMAT) });
  const limited = !isCut && realSec < transition.durationSec;
  return (
    <fieldset disabled={isCut} className="flex flex-col gap-2 disabled:opacity-60">
      <legend className="flex w-full items-baseline justify-between text-xs">
        <span>{t('media.transitions.duration')}</span>
        <output className="font-mono tabular-nums">{valueText}</output>
      </legend>
      <Slider
        value={[shown]}
        min={isCut ? 0 : Math.min(SCENE_TRANSITION_DURATION.minSec, maxSec)}
        max={maxSec}
        step={SCENE_TRANSITION_DURATION.stepSec}
        disabled={isCut || maxSec <= 0}
        thumbAriaLabel={t('media.transitions.duration')}
        thumbAriaValueText={valueText}
        onValueChange={([next]) => next !== undefined && onChange({ ...transition, durationSec: next })}
      />
      {limited && (
        <p className="text-xs text-muted-foreground">
          {t('media.transitions.limited', { value: formatNumberIn(i18n.language, maxSec, SECONDS_FORMAT) })}
        </p>
      )}
    </fieldset>
  );
}

export function SceneTransitionPopover({ previous, scene, fromNumber, toNumber, onChange, onApplyToAll }: SceneTransitionPopoverProps) {
  const { t } = useTranslation('files-media');
  const transition = sceneTransitionOf(scene);
  const realSec = effectiveTransitionSec(previous, scene);
  const maxSec = sceneTransitionMaxSec(previous, scene);
  const kindName = t(KIND_KEY[transition.kind]);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t('media.transitions.boundary', { from: fromNumber, to: toNumber, kind: kindName })}
          data-kind={transition.kind}
          className={cn(
            'flex h-5 w-5 items-center justify-center rounded-full border bg-background text-xs leading-none shadow-sm',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            transition.kind === 'cut' ? 'text-muted-foreground' : 'border-primary text-foreground',
          )}
        >
          <span aria-hidden="true">⧓</span>
        </button>
      </PopoverTrigger>
      <PopoverContent aria-label={t('media.transitions.title', { from: fromNumber, to: toNumber })} className="flex w-64 flex-col gap-3">
        <Label className="flex flex-col gap-1 text-xs">
          {t('media.transitions.kind')}
          <Select value={transition.kind} onValueChange={(next) => isSceneTransitionKind(next) && onChange({ ...transition, kind: next })}>
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SCENE_TRANSITION_KINDS.map((kind) => (
                <SelectItem key={kind} value={kind}>{t(KIND_KEY[kind])}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Label>
        <DurationField transition={transition} realSec={realSec} maxSec={maxSec} onChange={onChange} />
        <Button type="button" variant="outline" size="sm" onClick={() => onApplyToAll(transition)}>
          {t('media.transitions.applyToAll')}
        </Button>
      </PopoverContent>
    </Popover>
  );
}
