'use client';

/**
 * ADR-957 §3.19 — the «Ήχος» panel: music from the registry ONLY (Δ49 / CHECK 3.69), level, ducking under the voice,
 * fades, the measured loudness of THE mix, ONE listening element for the track itself, and the creator credit its licence
 * requires (Δ49, `MusicCreditNote`: «required / not required»).
 *
 * Controlled: the host owns the recipe's `TimelineAudio`; every control emits ONE `TimelineAudioEdit` (`onEdit`) that the
 * host applies with the ONE reducer (`applyAudioEdit`), so the player, the meter and the export all read the same
 * timeline and every change joins the editor's ONE undo history. A slider is a GESTURE: every move is a live preview
 * (`onPreview`) and its release (`onValueCommit`) is ONE undo step (`onCommit`) — the same doctrine as
 * `NumericField.onCommit` (ADR-706). The panel edits the SELECTED clip of the music lane; with none selected, picking a
 * track adds it at the playhead. Warnings live in the ONE preflight, not here.
 *
 * @module components/video-composer/AudioPanel
 */

import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { AUDIO_MIX } from '@/config/media-constants';
import { findMusicAsset, MUSIC_ASSETS } from '@/config/music-assets';
import type { TimelineAudioMixState } from '@/hooks/media/useTimelineAudioMix';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import {
  AUDIO_DUCKING_LEVELS,
  AUDIO_FADE_RANGE_SEC,
  dbToVolumePercent,
  type TimelineAudio,
  type TimelineAudioEdit,
  type TimelineDuckingLevel,
  type TimelineMusicClip,
} from '@/lib/media/video-composer';

import { formatAudioReadout } from './audio-readout-format';
import { MusicCreditNote } from './MusicCreditNote';

/** Radix Select reserves `''` (CHECK 3.48) ⇒ «no clip selected» has its own value. */
const NO_CLIP = 'none';
/** Ducking absent in the recipe = `normal` (`AUDIO_MIX.duckDb`), shown as such. */
const DEFAULT_DUCKING: TimelineDuckingLevel = 'normal';
const FADE_STEP_SEC = 0.1;

const DUCKING_KEY = {
  off: 'media.audio.ducking.off',
  gentle: 'media.audio.ducking.gentle',
  normal: 'media.audio.ducking.normal',
  strong: 'media.audio.ducking.strong',
} as const satisfies Record<TimelineDuckingLevel, string>;

const isDuckingLevel = (value: string): value is TimelineDuckingLevel =>
  (AUDIO_DUCKING_LEVELS as readonly string[]).includes(value);

type OnEdit = (edit: TimelineAudioEdit) => void;

/** A continuous gesture: every move previewed live, the release = ONE undo step. */
interface GestureEdits {
  readonly onPreview: OnEdit;
  readonly onCommit: () => void;
}

export interface AudioPanelProps {
  /** The recipe's audio, as the host's reducer holds it. */
  readonly audio: TimelineAudio;
  /** The clip of the music lane the panel edits; `undefined` ⇒ picking a track adds a new clip. */
  readonly selectedClip: TimelineMusicClip | undefined;
  readonly onEdit: OnEdit;
  /** A slider move, previewed live (`onCommit` closes the gesture as ONE undo step). */
  readonly onPreview: OnEdit;
  readonly onCommit: () => void;
  /** Adds the track at the playhead and selects it; `false` ⇒ no room on the lane there (nothing changed). */
  readonly onAddMusic: (assetId: string) => boolean;
  readonly onSelectClip: (clipId: string | null) => void;
  readonly mix: TimelineAudioMixState;
}

export function AudioPanel(props: AudioPanelProps) {
  const { audio, selectedClip, onEdit, onAddMusic, onSelectClip, mix } = props;
  const gesture: GestureEdits = { onPreview: props.onPreview, onCommit: props.onCommit };
  const { t } = useTranslation('files-media');
  const [laneFull, setLaneFull] = useState(false);
  const clips = audio.musicClips ?? [];
  const onPick = (assetId: string) => {
    if (selectedClip) onEdit({ kind: 'replace-track', id: selectedClip.id, assetId });
    else setLaneFull(!onAddMusic(assetId));
  };
  const onSelect = (clipId: string | null) => {
    setLaneFull(false);
    onSelectClip(clipId);
  };
  return (
    <section aria-label={t('media.audio.title')} className="flex flex-col gap-4 text-sm">
      {clips.length > 0 && <ClipSelect clips={clips} value={selectedClip?.id ?? null} onChange={onSelect} />}
      <MusicPicker value={selectedClip?.assetId ?? null} onChange={onPick} />
      {laneFull && <p className="m-0 text-muted-foreground" role="status">{t('media.audio.laneFull')}</p>}
      {selectedClip && <ClipControls clip={selectedClip} onEdit={onEdit} gesture={gesture} />}
      {clips.length > 0 && (
        <>
          <DuckingSelect value={audio.ducking ?? DEFAULT_DUCKING} onChange={(level) => onEdit({ kind: 'ducking', level })} />
          <LoudnessReadout mix={mix} />
        </>
      )}
    </section>
  );
}

/** Listening, credit, level, fades and removal of ONE clip. */
interface ClipControlsProps {
  readonly clip: TimelineMusicClip;
  readonly onEdit: OnEdit;
  readonly gesture: GestureEdits;
}

function ClipControls({ clip, onEdit, gesture }: ClipControlsProps) {
  const { t } = useTranslation('files-media');
  const track = findMusicAsset(clip.assetId);
  const volumePercent = dbToVolumePercent(clip.gainDb ?? AUDIO_MIX.musicGainDb);
  return (
    <>
      {track && (
        <>
          {/* The ONE listening element: the raw track, fetched only when the person presses play. */}
          <audio controls preload="none" src={track.url} aria-label={t('media.audio.listen')} className="w-full" />
          <MusicCreditNote track={track} explainWhenFree />
        </>
      )}
      <LevelSlider
        label={t('media.audio.volume')}
        value={volumePercent}
        max={100}
        step={1}
        valueText={t('media.audio.percent', { value: volumePercent })}
        onChange={(next) => gesture.onPreview({ kind: 'music-volume', id: clip.id, volumePercent: next })}
        onCommit={gesture.onCommit}
      />
      <FadeSliders clip={clip} gesture={gesture} />
      <Button type="button" variant="outline" size="sm" className="self-start"
        onClick={() => onEdit({ kind: 'remove-music', id: clip.id })}>
        {t('media.audio.removeClip')}
      </Button>
    </>
  );
}

interface ClipSelectProps {
  readonly clips: readonly TimelineMusicClip[];
  readonly value: string | null;
  readonly onChange: (clipId: string | null) => void;
}

/** Which clip of the lane the panel edits, or none (⇒ the picker adds) — until the lane itself selects (§3.19 Σ3). */
function ClipSelect({ clips, value, onChange }: ClipSelectProps) {
  const { t } = useTranslation('files-media');
  return (
    <Label className="flex flex-col gap-1.5">
      {t('media.audio.clip')}
      <Select value={value ?? NO_CLIP} onValueChange={(next) => onChange(next === NO_CLIP ? null : next)}>
        <SelectTrigger className="h-8 text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_CLIP}>{t('media.audio.addMusic')}</SelectItem>
          {clips.map((clip, index) => (
            <SelectItem key={clip.id} value={clip.id}>
              {t('media.audio.clipOf', { index: index + 1, title: findMusicAsset(clip.assetId)?.title ?? clip.assetId })}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Label>
  );
}

/** The track of the selected clip, or — with none selected — a track to ADD (placeholder «add music»). */
function MusicPicker({ value, onChange }: { value: string | null; onChange: (assetId: string) => void }) {
  const { t } = useTranslation('files-media');
  return (
    <Label className="flex flex-col gap-1.5">
      {t('media.audio.music')}
      {/* `key`: a clip → none must show the placeholder again, which Radix does not do for `value={undefined}` alone. */}
      <Select key={value ?? NO_CLIP} value={value ?? undefined} onValueChange={onChange}>
        <SelectTrigger className="h-8 text-xs">
          <SelectValue placeholder={t('media.audio.addMusic')} />
        </SelectTrigger>
        <SelectContent>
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
  /** Every move — a live preview. */
  readonly onChange: (value: number) => void;
  /** The release (pointer up · each key press) — ONE undo step. */
  readonly onCommit: () => void;
}

function LevelSlider({ label, value, max, step, valueText, onChange, onCommit }: LevelSliderProps) {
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
        onValueCommit={onCommit}
      />
    </fieldset>
  );
}

/** A clip's fades; absent on the clip ⇒ the mix's defaults (`AUDIO_MIX`), shown as such. */
function FadeSliders({ clip, gesture }: { clip: TimelineMusicClip; gesture: GestureEdits }) {
  const { onPreview, onCommit } = gesture;
  const { t, i18n } = useTranslation('files-media');
  const seconds = (value: number) => t('media.audio.seconds', { value: formatAudioReadout(i18n.language, value) });
  const fadeInSec = clip.fadeInSec ?? AUDIO_MIX.musicFadeInSec;
  const fadeOutSec = clip.fadeOutSec ?? AUDIO_MIX.musicFadeOutSec;
  return (
    <>
      <LevelSlider label={t('media.audio.fadeIn')} value={fadeInSec} max={AUDIO_FADE_RANGE_SEC.max} step={FADE_STEP_SEC}
        valueText={seconds(fadeInSec)} onChange={(next) => onPreview({ kind: 'music-fades', id: clip.id, fadeInSec: next })} onCommit={onCommit} />
      <LevelSlider label={t('media.audio.fadeOut')} value={fadeOutSec} max={AUDIO_FADE_RANGE_SEC.max} step={FADE_STEP_SEC}
        valueText={seconds(fadeOutSec)} onChange={(next) => onPreview({ kind: 'music-fades', id: clip.id, fadeOutSec: next })} onCommit={onCommit} />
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
