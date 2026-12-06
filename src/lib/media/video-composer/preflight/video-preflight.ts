/**
 * ADR-957 §3.18 · ADR-956 Δ17/Δ36 — the ONE preflight: «what is wrong with this video, for these platforms?»,
 * asked BEFORE minutes of render, as one list the UI can show and point at.
 *
 * It does not re-implement a single check: platform limits come from `platformConstraintIssues`, safe zones from
 * `safeZoneIssues`, caption timing from the cues (`timelineCaptionCues`) and the caption rules
 * (`VIDEO_CAPTION_RULES`), audio from `audioPreflightIssues` (ADR-957 §3.19: AAC dropped · format · loudness ·
 * true peak), text contrast from the measurements of `text-contrast` (pixels painted by the caller — this stays pure).
 * New checks join HERE as new issue kinds.
 *
 * Every issue is a WARNING (Δ36): the video is still produced — a platform may change its limit before we do, and a
 * caption one character too fast is the author's call, not ours.
 *
 * Caption checks:
 * - `caption-too-fast`: more characters than `readingCharsPerSec` allows in the cue's window (Netflix counts
 *   spaces and punctuation);
 * - `caption-too-brief`: on screen for less than `minEventSec`, whatever its length.
 * A cue LONGER than `maxEventSec` is not reported: the last event of a scene stays until the cut on purpose, and a
 * text that lingers is never unreadable.
 *
 * Fonts (`font-unavailable`, ADR-957 §3.26): a typeface of the text layers that `loadTimelineFonts` could not load —
 * its text is painted in the fallback family.
 *
 * Text contrast (`text-contrast`): a text layer whose worst-5% contrast over what is under it is below its WCAG
 * threshold (3:1 large · 4,5:1 normal — `textContrastLimit`).
 *
 * Recipe (`recipe-stale`, ADR-957 §3.31 Κ5 Φ2): a stored edit that no longer finds what it changed (the photo left
 * the gallery · the text changed · …). It is NOT applied and is kept until the person discards it — never silently
 * moved to another layer. One issue per stale edit, for the whole video (nothing to seek to).
 *
 * Pure.
 *
 * @module lib/media/video-composer/preflight/video-preflight
 */

import { VIDEO_CAPTION_RULES } from '@/config/media-constants';
import type { VideoFontId } from '@/config/video-fonts';
import type { VideoPlatformId } from '@/config/video-platform-specs';
import type { EncodableVideoCodec } from '@/lib/media/video-encoding';
import type { TimelineAudioReport } from '../audio/prepare-timeline-audio';
import { captionCharCount } from '../captions/caption-chunks';
import { timelineCaptionCues, type CaptionCue } from '../captions/caption-cues';
import { platformConstraintIssues, timelineVideoFacts, type PlatformConstraintIssue } from '../platform-constraints';
import { safeZoneIssues, type SafeZoneIssue } from '../safe-zone-check';
import type { VideoTimeline } from '../timeline-types';
import type { StaleRecipeEdit } from '../recipe/bind-recipe';
import type { TimelineFontReport } from '../video-font-loading';
import { audioPreflightIssues, type AudioPreflightIssue } from './audio-preflight';
import type { TextContrastMeasurement } from './text-contrast';

/** Rounding slack: a cue exactly at the limit, give or take float noise, passes. */
const TIMING_EPSILON_SEC = 1e-3;

export type VideoPreflightIssue =
  | ({ readonly kind: 'platform' } & PlatformConstraintIssue)
  | ({ readonly kind: 'safe-zone' } & SafeZoneIssue)
  | {
      readonly kind: 'caption-too-fast';
      readonly cue: CaptionCue;
      /** Characters per second the cue asks of the reader. */
      readonly charsPerSec: number;
      readonly limit: number;
    }
  | {
      readonly kind: 'caption-too-brief';
      readonly cue: CaptionCue;
      readonly durationSec: number;
      readonly limit: number;
    }
  | ({ readonly kind: 'text-contrast' } & TextContrastMeasurement)
  | { readonly kind: 'font-unavailable'; readonly fontId: VideoFontId }
  | { readonly kind: 'recipe-stale'; readonly stale: StaleRecipeEdit }
  | AudioPreflightIssue;

export type VideoPreflightIssueKind = VideoPreflightIssue['kind'];

export interface VideoPreflightInput {
  readonly timeline: VideoTimeline;
  /** Destinations chosen by the user; empty ⇒ only the platform-independent checks (captions). */
  readonly platforms: readonly VideoPlatformId[];
  /** Known only once detected at the real geometry; absent ⇒ the codec is not judged yet. */
  readonly codec?: EncodableVideoCodec;
  /**
   * ADR-957 §3.19 — what happened to the sound (`ComposedVideo.audio`, or `prepareTimelineAudio` ahead of the
   * render); absent ⇒ the audio is not judged yet.
   */
  readonly audio?: TimelineAudioReport;
  /**
   * ADR-957 §3.18 — one measurement per text layer (`useTextContrastProbe`); absent ⇒ the contrast is not judged yet.
   */
  readonly contrast?: readonly TextContrastMeasurement[];
  /** ADR-957 §3.26 — what `loadTimelineFonts` could not load; absent ⇒ the fonts are not judged yet. */
  readonly fonts?: TimelineFontReport;
  /** ADR-957 §3.31 — the stored edits that did not bind to this timeline; absent ⇒ none (no recipe). */
  readonly stale?: readonly StaleRecipeEdit[];
}

function captionIssues(cue: CaptionCue): VideoPreflightIssue[] {
  const { readingCharsPerSec, minEventSec } = VIDEO_CAPTION_RULES;
  const durationSec = cue.endSec - cue.startSec;
  const issues: VideoPreflightIssue[] = [];
  if (durationSec + TIMING_EPSILON_SEC < minEventSec) {
    issues.push({ kind: 'caption-too-brief', cue, durationSec, limit: minEventSec });
  }
  const charsPerSec = captionCharCount(cue.text) / Math.max(durationSec, TIMING_EPSILON_SEC);
  if (charsPerSec > readingCharsPerSec + TIMING_EPSILON_SEC) {
    issues.push({ kind: 'caption-too-fast', cue, charsPerSec, limit: readingCharsPerSec });
  }
  return issues;
}

/** Caption issues alone — for a caption editor that does not know the destinations yet. */
export function captionPreflightIssues(timeline: VideoTimeline): readonly VideoPreflightIssue[] {
  return timelineCaptionCues(timeline).flatMap(captionIssues);
}

/** The measured text layers that read below their threshold. */
function textContrastIssues(contrast: readonly TextContrastMeasurement[]): VideoPreflightIssue[] {
  return contrast
    .filter((m) => m.ratio < m.limit)
    .map((m): VideoPreflightIssue => ({ kind: 'text-contrast', ...m }));
}

/**
 * Every warning for this timeline and these destinations, grouped: platform · safe zone · captions · readability
 * (fonts · text contrast) · audio · recipe.
 */
export function videoPreflight(input: VideoPreflightInput): readonly VideoPreflightIssue[] {
  const { timeline, platforms, codec, audio, contrast, fonts, stale = [] } = input;
  const platform = platformConstraintIssues(timelineVideoFacts(timeline, codec), platforms)
    .map((issue): VideoPreflightIssue => ({ kind: 'platform', ...issue }));
  const safeZone = safeZoneIssues(timeline, platforms)
    .map((issue): VideoPreflightIssue => ({ kind: 'safe-zone', ...issue }));
  const sound = audio ? audioPreflightIssues(audio, platforms) : [];
  const fontIssues = (fonts?.unavailable ?? []).map((fontId): VideoPreflightIssue => ({ kind: 'font-unavailable', fontId }));
  const readability = [...fontIssues, ...(contrast ? textContrastIssues(contrast) : [])];
  const recipe = stale.map((entry): VideoPreflightIssue => ({ kind: 'recipe-stale', stale: entry }));
  return [...platform, ...safeZone, ...captionPreflightIssues(timeline), ...readability, ...sound, ...recipe];
}
