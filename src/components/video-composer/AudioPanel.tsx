'use client';

/**
 * ADR-957 §3.19 — the «Ήχος» panel: music from the registry ONLY (Δ49 / CHECK 3.69), level, ducking under the voice,
 * fades, the measured loudness of THE mix, ONE listening element for the track itself, and the creator credit its licence
 * requires (Δ49, `MusicCreditNote`: «required / not required»).
 *
 * Controlled: the host owns `TimelineAudioSettings` and turns them into the recipe (`withAudioSettings`), so the
 * player, the meter and the export all read the same timeline. Warnings live in the ONE preflight, not here.
 *
 * @module components/video-composer/AudioPanel
 */

import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { findMusicAsset, MUSIC_ASSETS } from '@/config/music-assets';
import type { TimelineAudioMixState } from '@/hooks/media/useTimelineAudioMix';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import {
  AUDIO_DUCKING_LEVELS,
  AUDIO_FADE_RANGE_SEC,
  type TimelineAudioSettings,
  type TimelineDuckingLevel,
} from '@/lib/media/video-composer';

import { formatAudioReadout } from './audio-readout-format';
import { MusicCreditNote } from './MusicCreditNote';

/** Radix Select reserves `''` (CHECK 3.48) ⇒ «no music» has its own value. */
const NO_MUSIC = 'none';
const FADE_STEP_SEC = 0.1;

const DUCKING_KEY = {
  off: 'media.audio.ducking.off',
  gentle: 'media.audio.ducking.gentle',
  normal: 'media.audio.ducking.normal',
  strong: 'media.audio.ducking.strong',
} as const satisfies Record<TimelineDuckingLevel, string>;

const isDuckingLevel = (value: string): value is TimelineDuckingLevel =>
  (AUDIO_DUCKING_LEVELS as readonly string[]).includes(value);

export interface AudioPanelProps {
  readonly settings: TimelineAudioSettings;
  readonly onChange: (next: TimelineAudioSettings) => void;
  readonly mix: TimelineAudioMixState;
}

export function AudioPanel({ settings, onChange, mix }: AudioPanelProps) {
  const { t } = useTranslation('files-media');
  const set = (patch: Partial<TimelineAudioSettings>) => onChange({ ...settings, ...patch });
  const track = settings.musicId === null ? undefined : findMusicAsset(settings.musicId);
  return (
    <section aria-label={t('media.audio.title')} className="flex flex-col gap-4 text-sm">
      <MusicPicker value={settings.musicId} onChange={(musicId) => set({ musicId })} />
      {track && (
        <>
          {/* The ONE listening element: the raw track, fetched only when the person presses play. */}
          <audio controls preload="none" src={track.url} aria-label={t('media.audio.listen')} className="w-full" />
          <MusicCreditNote track={track} explainWhenFree />
          <LevelSlider
            label={t('media.audio.volume')}
            value={settings.volumePercent}
            max={100}
            step={1}
            valueText={t('media.audio.percent', { value: settings.volumePercent })}
            onChange={(volumePercent) => set({ volumePercent })}
          />
          <DuckingSelect value={settings.ducking} onChange={(ducking) => set({ ducking })} />
          <FadeSliders settings={settings} onChange={set} />
          <LoudnessReadout mix={mix} />
        </>
      )}
    </section>
  );
}

function MusicPicker({ value, onChange }: { value: string | null; onChange: (id: string | null) => void }) {
  const { t } = useTranslation('files-media');
  return (
    <Label className="flex flex-col gap-1.5">
      {t('media.audio.music')}
      <Select value={value ?? NO_MUSIC} onValueChange={(next) => onChange(next === NO_MUSIC ? null : next)}>
        <SelectTrigger className="h-8 text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_MUSIC}>{t('media.audio.noMusic')}</SelectItem>
          {MUSIC_ASSETS.map((asset) => (
            <SelectItem key={asset.id} value={asset.id}>
              {t('media.audio.trackLabel', { title: asset.title, artist: asset.artist })}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Label>
  );
}

function DuckingSelect({ value, onChange }: { value: TimelineDuckingLevel; onChange: (v: TimelineDuckingLevel) => void }) {
  const { t } = useTranslation('files-media');
  return (
    <Label className="flex flex-col gap-1.5">
      {t('media.audio.ducking.label')}
      <Select value={value} onValueChange={(next) => isDuckingLevel(next) && onChange(next)}>
        <SelectTrigger className="h-8 text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {AUDIO_DUCKING_LEVELS.map((level) => (
            <SelectItem key={level} value={level}>
              {t(DUCKING_KEY[level])}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Label>
  );
}

interface LevelSliderProps {
  readonly label: string;
  readonly value: number;
  readonly max: number;
  readonly step: number;
  readonly valueText: string;
  readonly onChange: (value: number) => void;
}

function LevelSlider({ label, value, max, step, valueText, onChange }: LevelSliderProps) {
  return (
    <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
      <legend className="flex w-full justify-between p-0">
        <span>{label}</span>
        <output className="tabular-nums text-muted-foreground">{valueText}</output>
      </legend>
      <Slider
        value={[value]}
        min={0}
        max={max}
        step={step}
        thumbAriaLabel={label}
        thumbAriaValueText={valueText}
        onValueChange={([next]) => next !== undefined && onChange(next)}
      />
    </fieldset>
  );
}

function FadeSliders({ settings, onChange }: {
  settings: TimelineAudioSettings;
  onChange: (patch: Partial<TimelineAudioSettings>) => void;
}) {
  const { t, i18n } = useTranslation('files-media');
  const seconds = (value: number) => t('media.audio.seconds', { value: formatAudioReadout(i18n.language, value) });
  return (
    <>
      <LevelSlider label={t('media.audio.fadeIn')} value={settings.fadeInSec} max={AUDIO_FADE_RANGE_SEC.max}
        step={FADE_STEP_SEC} valueText={seconds(settings.fadeInSec)} onChange={(fadeInSec) => onChange({ fadeInSec })} />
      <LevelSlider label={t('media.audio.fadeOut')} value={settings.fadeOutSec} max={AUDIO_FADE_RANGE_SEC.max}
        step={FADE_STEP_SEC} valueText={seconds(settings.fadeOutSec)} onChange={(fadeOutSec) => onChange({ fadeOutSec })} />
    </>
  );
}

/** The measured loudness of THE mix (after normalisation) — what the export will carry. */
function LoudnessReadout({ mix }: { mix: TimelineAudioMixState }) {
  const { t, i18n } = useTranslation('files-media');
  if (mix.status === 'loading') return <p className="m-0 text-muted-foreground" role="status">{t('media.audio.measuring')}</p>;
  if (mix.status === 'error') return <p className="m-0 text-destructive" role="alert">{t('media.audio.unavailable')}</p>;
  if (mix.status !== 'ready') return null;
  const { integratedLufs, truePeakDbtp } = mix.mix.loudness;
  return (
    <p className="m-0 tabular-nums text-muted-foreground" role="status">
      {t('media.audio.loudness', {
        lufs: formatAudioReadout(i18n.language, integratedLufs),
        peak: formatAudioReadout(i18n.language, truePeakDbtp),
      })}
    </p>
  );
}
