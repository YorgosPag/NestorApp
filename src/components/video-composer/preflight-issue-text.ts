/**
 * ADR-957 §3.18 · §3.19 · §3.31 — how ONE preflight issue reads in the panel: its group, its sentence, and the moment of the
 * video it points at (if it has one). An exhaustive switch over `VideoPreflightIssue['kind']` with NO default: a new
 * kind added to the preflight does not compile until it has a sentence here.
 *
 * Pure (the translator and the formatters come in), so the wording is testable without a DOM.
 *
 * @module components/video-composer/preflight-issue-text
 */

import { VIDEO_FONTS } from '@/config/video-fonts';
import type { VideoPlatformId } from '@/config/video-platform-specs';
import { formatNumberIn } from '@/lib/intl-formatting';
import { formatMediaClock } from '@/lib/media/media-clock';
import {
  readBasis,
  type PlatformConstraintCode,
  type StaleRecipeEdit,
  type StaleReason,
  type TimelineLayer,
  type VideoPreflightIssue,
  type VideoTimeline,
} from '@/lib/media/video-composer';
import { formatFileSize } from '@/utils/file-validation';
import { timelineLayerName } from './timeline-layer-name';

export type PreflightGroup = 'platform' | 'safeZone' | 'captions' | 'readability' | 'audio' | 'recipe';

/** Display order of the groups — the order `videoPreflight` builds its list in. */
export const PREFLIGHT_GROUPS: readonly PreflightGroup[] = ['platform', 'safeZone', 'captions', 'readability', 'audio', 'recipe'];

export interface PreflightIssueView {
  readonly group: PreflightGroup;
  readonly text: string;
  /** Seconds from the start of the video the issue points at; `null` ⇒ the whole video (nothing to seek to). */
  readonly atSec: number | null;
  /** §3.31 — a stale recipe edit: the panel offers «Discard» for it (one undoable step). */
  readonly stale?: StaleRecipeEdit;
}

type Translate = (key: string, params?: Record<string, string | number>) => string;

export interface PreflightTextContext {
  readonly t: Translate;
  readonly language: string;
  readonly timeline: VideoTimeline;
}

const BITS_PER_MEGABIT = 1_000_000;

/** Characters of a text basis quoted in the sentence (the whole text may be a paragraph). */
const STALE_TEXT_QUOTE = 40;

const STALE_REASON_KEY: Readonly<Record<StaleReason, string>> = {
  'no-basis': 'noBasis',
  'scene-missing': 'sceneMissing',
  'scene-ambiguous': 'sceneAmbiguous',
  'source-changed': 'sourceChanged',
  conflict: 'conflict',
};

/** What the stale edit changed, as the person knows it: a transition · a text (quoted) · a picture · a layer. */
function staleTarget(t: Translate, stale: StaleRecipeEdit): string {
  const base = 'media.preflight.issues.recipeStale.targets';
  if (stale.kind === 'transition') return t(`${base}.transition`);
  if (stale.kind === 'poster') return t(`${base}.poster`);
  const shown = stale.basis ? readBasis(stale.basis.layer) : null;
  if (shown?.kind === 'text') {
    const text = shown.value;
    return t(`${base}.text`, { text: text.length > STALE_TEXT_QUOTE ? `${text.slice(0, STALE_TEXT_QUOTE)}…` : text });
  }
  return t(shown?.kind === 'image' ? `${base}.picture` : `${base}.layer`);
}

/** §3.31 — a stored edit that did not bind: what it changed and why it is not applied; the whole video. */
function recipeStaleView(t: Translate, stale: StaleRecipeEdit): PreflightIssueView {
  const text = t(`media.preflight.issues.recipeStale.${STALE_REASON_KEY[stale.reason]}`, { target: staleTarget(t, stale) });
  return { group: 'recipe', atSec: null, text, stale };
}

const platformName = (t: Translate, id: VideoPlatformId) => t(`media.safeZones.platforms.${id}`);

/** A platform bound in its own unit: seconds · bytes · bits/s · fps · codec list. */
function platformValue(code: PlatformConstraintCode, value: number | string, language: string): string {
  if (typeof value === 'string') return value;
  switch (code) {
    case 'too-short':
    case 'too-long':
      return formatMediaClock(value);
    case 'too-large':
      return formatFileSize(value, language);
    case 'bitrate-too-high':
      return `${formatNumberIn(language, value / BITS_PER_MEGABIT, { maximumFractionDigits: 1 })} Mbps`;
    case 'fps-out-of-range':
    case 'codec-not-accepted':
      return formatNumberIn(language, value, { maximumFractionDigits: 2 });
  }
}

function audioDroppedText(t: Translate, platforms: readonly VideoPlatformId[], language: string): string {
  if (platforms.length === 0) return t('media.preflight.issues.audioDropped');
  const names = new Intl.ListFormat(language, { type: 'conjunction' }).format(platforms.map((id) => platformName(t, id)));
  return t('media.preflight.issues.audioDroppedPlatforms', { platforms: names });
}

function captionView(t: Translate, key: string, text: string, startSec: number, params: Record<string, string>): PreflightIssueView {
  const firstLine = text.split('\n')[0];
  return { group: 'captions', atSec: startSec, text: t(key, { text: firstLine, at: formatMediaClock(startSec), ...params }) };
}

type IssueOf<K extends VideoPreflightIssue['kind']> = Extract<VideoPreflightIssue, { readonly kind: K }>;

function platformView(issue: IssueOf<'platform'>, { t, language }: PreflightTextContext): PreflightIssueView {
  const text = t(`media.preflight.issues.platform.${issue.code}`, {
    platform: platformName(t, issue.platform),
    actual: platformValue(issue.code, issue.actual, language),
    limit: platformValue(issue.code, issue.limit, language),
  });
  return { group: 'platform', atSec: null, text };
}

function safeZoneView(issue: IssueOf<'safe-zone'>, { t, timeline }: PreflightTextContext): PreflightIssueView {
  const kindName = (kind: TimelineLayer['kind']) => t(`media.safeZones.layerKinds.${kind}`);
  const text = t('media.preflight.issues.safeZone', {
    platform: platformName(t, issue.platform),
    layer: timelineLayerName(timeline, issue, kindName),
    from: formatMediaClock(issue.fromSec),
    to: formatMediaClock(issue.toSec),
  });
  return { group: 'safeZone', atSec: issue.fromSec, text };
}

/** §3.18 — a text layer that reads below its WCAG threshold: named as the safe-zone list names it, seeks to its frame. */
function textContrastView(issue: IssueOf<'text-contrast'>, { t, language, timeline }: PreflightTextContext): PreflightIssueView {
  const kindName = (kind: TimelineLayer['kind']) => t(`media.safeZones.layerKinds.${kind}`);
  const ratio = (value: number) => formatNumberIn(language, value, { maximumFractionDigits: 1 });
  const text = t('media.preflight.issues.textContrast', {
    layer: timelineLayerName(timeline, issue, kindName),
    at: formatMediaClock(issue.atSec),
    ratio: ratio(issue.ratio),
    limit: ratio(issue.limit),
  });
  return { group: 'readability', atSec: issue.atSec, text };
}

/** The four audio kinds of ADR-957 §3.19 — whole-video findings, nothing to seek to. */
function audioText(issue: IssueOf<'audio-dropped' | 'audio-format' | 'loudness-off-target' | 'true-peak-over'>,
  { t, language }: PreflightTextContext): string {
  const n = (value: number) => formatNumberIn(language, value, { maximumFractionDigits: 1 });
  switch (issue.kind) {
    case 'audio-dropped':
      return audioDroppedText(t, issue.platforms, language);
    case 'audio-format': {
      const violations = issue.violations.map((v) => t(`media.preflight.audioViolations.${v}`)).join(', ');
      return t('media.preflight.issues.audioFormat', { platform: platformName(t, issue.platform), violations });
    }
    case 'loudness-off-target': {
      // §3.19 — quieter ON PURPOSE (the peaks capped the limiter): information, not a fault.
      const key = issue.limitedBy ? 'media.preflight.issues.loudnessLimited' : 'media.preflight.issues.loudness';
      return t(key, { lufs: n(issue.integratedLufs), target: n(issue.targetLufs) });
    }
    case 'true-peak-over':
      return t('media.preflight.issues.truePeak', { peak: n(issue.truePeakDbtp), ceiling: n(issue.ceilingDbtp) });
  }
}

export function preflightIssueView(issue: VideoPreflightIssue, ctx: PreflightTextContext): PreflightIssueView {
  const n = (value: number, digits: number) => formatNumberIn(ctx.language, value, { maximumFractionDigits: digits });
  switch (issue.kind) {
    case 'platform':
      return platformView(issue, ctx);
    case 'safe-zone':
      return safeZoneView(issue, ctx);
    case 'caption-too-fast':
      return captionView(ctx.t, 'media.preflight.issues.captionTooFast', issue.cue.text, issue.cue.startSec,
        { rate: n(issue.charsPerSec, 1), limit: n(issue.limit, 1) });
    case 'caption-too-brief':
      return captionView(ctx.t, 'media.preflight.issues.captionTooBrief', issue.cue.text, issue.cue.startSec,
        { duration: n(issue.durationSec, 2), limit: n(issue.limit, 2) });
    case 'text-contrast':
      return textContrastView(issue, ctx);
    case 'font-unavailable':
      // §3.26 — a typeface that did not load: the whole video, nothing to seek to.
      return {
        group: 'readability',
        atSec: null,
        text: ctx.t('media.preflight.issues.fontUnavailable', { font: VIDEO_FONTS[issue.fontId].displayName }),
      };
    case 'audio-dropped':
    case 'audio-format':
    case 'loudness-off-target':
    case 'true-peak-over':
      return { group: 'audio', atSec: null, text: audioText(issue, ctx) };
    case 'recipe-stale':
      return recipeStaleView(ctx.t, issue.stale);
  }
}
