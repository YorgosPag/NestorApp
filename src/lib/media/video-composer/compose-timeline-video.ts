/**
 * ADR-957 Φ2 · Μ1 — timeline → MP4, in the browser, on the SHARED encoder (`@/lib/media/video-encoding`, Δ26).
 *
 * The composer adds no encoding logic of its own: it validates the timeline, checks every asset is loaded,
 * creates the canvas at the profile size and hands `renderFrame(i)` = `renderTimelineFrame(t = i / fps)` to
 * `encodeCanvasVideo`. Codec detection runs at the REAL output geometry AND bitrate (Μ3) — the rate is derived
 * from the geometry (`timelineCodecProbe`, ADR-957 §3.12), so the probe asks exactly what the encoder will do.
 *
 * Audio (ADR-957 §3.19): the timeline's audio is mixed offline and normalised (`./audio`), then muxed by the SAME
 * encoder call as the picture. No AAC encoder in this browser ⇒ a silent video and `audio.status === 'dropped'`.
 *
 * Fonts (ADR-957 §3.26): the typefaces of the text layers are loaded (`loadTimelineFonts`, idempotent) BEFORE the
 * first frame — a canvas never waits for a font, so without this a face still downloading would be encoded as the
 * fallback. What did not load is reported in `fonts` (preflight warning), never a failure.
 *
 * @module lib/media/video-composer/compose-timeline-video
 */

import {
  detectEncodableVideoCodec,
  encodeCanvasVideo,
  type EncodableVideoCodec,
} from '@/lib/media/video-encoding';
import {
  collectTimelineAudioIds,
  prepareTimelineAudio,
  type TimelineAudioReport,
} from './audio';
import { createFrameCanvas } from './frame-canvas';
import { timelineCodecProbe } from './output-bitrate';
import { collectTimelineAssetIds, renderTimelineFrame } from './render-timeline-frame';
import { TimelineCompositionError } from './timeline-errors';
import { loadTimelineFonts, type TimelineFontReport } from './video-font-loading';
import { frameTimeSec, sceneCutFrames, timelineFrameCount } from './timeline-timing';
import type { TimelineAssets, TimelineAudioAssets, VideoTimeline } from './timeline-types';

export interface ComposeTimelineVideoOptions {
  readonly timeline: VideoTimeline;
  readonly assets: TimelineAssets;
  /** Decoded audio of `timeline.audio` (`loadTimelineAudio`). Required when the timeline has audio. */
  readonly audioAssets?: TimelineAudioAssets;
  readonly signal?: AbortSignal;
  readonly onProgress?: (completedFrames: number, totalFrames: number) => void;
  /**
   * ⚠️ MEASUREMENT ONLY (ADR-957 §3.13, `/test-harness/keyframe-measurement`) — never set by a product caller.
   * The product always encodes with `VIDEO_ENCODING.keyFrameIntervalSec` AND a key frame at every scene cut.
   */
  readonly measurementOverrides?: KeyFrameMeasurementOverrides;
}

export interface KeyFrameMeasurementOverrides {
  readonly keyFrameIntervalSec?: number;
  /** `false` ⇒ interval key frames only, to measure what the scene-cut key frames cost. Defaults to `true`. */
  readonly sceneCutKeyFrames?: boolean;
}

export interface ComposedVideo {
  readonly blob: Blob;
  readonly codec: EncodableVideoCodec;
  /** Target bitrate the video was encoded at (bits/s, VBR). */
  readonly bitrate: number;
  readonly frameCount: number;
  /** ADR-957 §3.19 — whether the video has sound, and if not, why. */
  readonly audio: TimelineAudioReport;
  /** ADR-957 §3.26 — typefaces that could not be loaded (painted with the fallback). */
  readonly fonts: TimelineFontReport;
}

/** Structural problems that make a timeline unrenderable. Empty list ⇒ renderable. */
export function timelineStructureProblems(timeline: VideoTimeline): readonly TimelineCompositionError[] {
  const problems: TimelineCompositionError[] = [];
  const scenes = timeline.chapters.flatMap((chapter) => chapter.scenes);
  if (scenes.length === 0) problems.push(new TimelineCompositionError('empty-timeline'));
  for (const scene of scenes) {
    if (!(Number.isFinite(scene.durationSec) && scene.durationSec > 0)) {
      problems.push(new TimelineCompositionError('invalid-duration', scene.id));
    }
  }
  return problems;
}

/** Asset ids the timeline paints but the map does not hold. */
export function missingTimelineAssets(timeline: VideoTimeline, assets: TimelineAssets): readonly string[] {
  return collectTimelineAssetIds(timeline).filter((id) => !assets.has(id));
}

/** The frame canvas lives in `frame-canvas` (the renderer needs it too, ADR-957 §3.21); re-exported for callers. */
export { createFrameCanvas } from './frame-canvas';

/** Audio asset ids the timeline's audio uses but the map does not hold. */
export function missingTimelineAudio(timeline: VideoTimeline, audioAssets: TimelineAudioAssets): readonly string[] {
  return collectTimelineAudioIds(timeline.audio).filter((id) => !audioAssets.has(id));
}

const NO_AUDIO_ASSETS: TimelineAudioAssets = new Map();

function assertComposable(opts: ComposeTimelineVideoOptions): void {
  const { timeline, assets } = opts;
  const [problem] = timelineStructureProblems(timeline);
  if (problem) throw problem;
  const [missing] = [
    ...missingTimelineAssets(timeline, assets),
    ...missingTimelineAudio(timeline, opts.audioAssets ?? NO_AUDIO_ASSETS),
  ];
  if (missing) throw new TimelineCompositionError('missing-asset', missing);
}

/** Composes the timeline into an MP4. Fails fast — before any encoding — on a broken timeline or missing asset. */
export async function composeTimelineVideo(opts: ComposeTimelineVideoOptions): Promise<ComposedVideo> {
  const { timeline, assets } = opts;
  assertComposable(opts);
  const fonts = await loadTimelineFonts(timeline, opts.signal);
  const probe = timelineCodecProbe(timeline);
  const { width, height, frameRate: fps, bitrate } = probe;
  const codec = await detectEncodableVideoCodec(probe);
  const { canvas, ctx } = createFrameCanvas(width, height);
  const frameCount = timelineFrameCount(timeline);
  const audio = await prepareTimelineAudio({
    audio: timeline.audio,
    assets: opts.audioAssets ?? NO_AUDIO_ASSETS,
    durationSec: frameCount / fps,
    signal: opts.signal,
  });
  const blob = await encodeCanvasVideo({
    canvas,
    codec,
    frameCount,
    fps,
    bitrate,
    requiredKeyFrames: opts.measurementOverrides?.sceneCutKeyFrames === false ? [] : sceneCutFrames(timeline),
    keyFrameIntervalSec: opts.measurementOverrides?.keyFrameIntervalSec,
    signal: opts.signal,
    onProgress: opts.onProgress,
    renderFrame: (i) => renderTimelineFrame(ctx, timeline, frameTimeSec(timeline, i), { width, height }, assets),
    audio: audio.track,
  });
  return { blob, codec, bitrate, frameCount, audio: audio.report, fonts };
}
