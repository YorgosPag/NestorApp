'use client';

/**
 * ADR-957 §3.17 — the playback-resolution menu of the preview player: Automatic (DaVinci Resolve's default) · Full ·
 * ½ · ¼ (Premiere's Playback Resolution). Paused is always full — there is no paused setting to get wrong.
 *
 * On Automatic the trigger also shows the step it has chosen («Automatic · ½»): the human sees WHY the moving picture
 * is softer, instead of guessing (Resolve hides it).
 *
 * @module components/video-composer/PlaybackResolutionSelect
 */

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { PlaybackResolution } from '@/hooks/media/usePlaybackResolution';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import {
  PLAYBACK_RESOLUTION_SETTINGS,
  type PlaybackResolutionSetting,
  type PlaybackScale,
} from '@/lib/media/video-composer';

const SETTING_KEY = {
  auto: 'media.playback.auto',
  full: 'media.playback.full',
  half: 'media.playback.half',
  quarter: 'media.playback.quarter',
} as const satisfies Record<PlaybackResolutionSetting, string>;

const SCALE_KEY = {
  1: 'media.playback.full',
  0.5: 'media.playback.half',
  0.25: 'media.playback.quarter',
} as const satisfies Record<PlaybackScale, string>;

function isPlaybackResolutionSetting(value: string): value is PlaybackResolutionSetting {
  return (PLAYBACK_RESOLUTION_SETTINGS as readonly string[]).includes(value);
}

export interface PlaybackResolutionSelectProps {
  readonly resolution: PlaybackResolution;
}

export function PlaybackResolutionSelect({ resolution }: PlaybackResolutionSelectProps) {
  const { t } = useTranslation('files-media');
  const { setting, setSetting, autoScale } = resolution;
  const shown =
    setting === 'auto' && autoScale !== 1
      ? t('media.playback.autoAt', { scale: t(SCALE_KEY[autoScale]) })
      : t(SETTING_KEY[setting]);
  return (
    <Select value={setting} onValueChange={(next) => isPlaybackResolutionSetting(next) && setSetting(next)}>
      <SelectTrigger aria-label={t('media.playback.resolution')} className="h-8 w-auto min-w-32 text-xs">
        <SelectValue>{shown}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {PLAYBACK_RESOLUTION_SETTINGS.map((option) => (
          <SelectItem key={option} value={option}>
            {t(SETTING_KEY[option])}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
