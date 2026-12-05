/**
 * ADR-957 Φ2 — the video composer (SSoT): declarative timeline (ADR-956 Δ35) → frames → MP4.
 *
 * Layers: `@/lib/media/video-encoding` (shared encoder, Δ26) ◄── this module ◄── video studio / entity adapters
 * (ADR-956 Δ3). Preview and export call the SAME `renderTimelineFrame` (Δ20α).
 */

export {
  composeTimelineVideo,
  createFrameCanvas,
  missingTimelineAssets,
  timelineStructureProblems,
  type ComposedVideo,
  type ComposeTimelineVideoOptions,
  type KeyFrameMeasurementOverrides,
} from './compose-timeline-video';
export { createCanvasTextMeasure, type TimelineTextMeasure } from './canvas-text-measure';
export * from './captions';
export * from './preflight';
export { coverCandidateFrames, rankCoverCandidates, type ScoredCoverCandidate } from './cover-frame-candidates';
export { filmstripFrames, frameAtRatio } from './filmstrip-frames';
export {
  displayScaleCap,
  effectivePlaybackScale,
  nextAutoScale,
  PLAYBACK_RESOLUTION_SETTINGS,
  PLAYBACK_SCALES,
  smoothPaintMs,
  type PlaybackResolutionSetting,
  type PlaybackScale,
} from './playback-resolution';
export { coverKeptFraction, timelineCanvasFont } from './paint-layers';
export { layerAppearanceAt, layerWindow, type LayerAppearance } from './layer-animation';
export { loadTimelineAssets, releaseTimelineAssets, type TimelineAssetSources } from './load-timeline-assets';
export {
  anchorPlayback,
  clampPlaybackFrame,
  lastPlaybackFrame,
  playbackFrameAt,
  playbackStartFrame,
  playbackTiming,
  shuttleRate,
  type PlaybackAnchor,
  type PlaybackRate,
  type PlaybackTick,
  type PlaybackTiming,
} from './playback-clock';
export { REFERENCE_REEL_SOURCES, referenceReelTimeline, type ReferenceReelTexts } from './reference-reel';
export { outputBitrate, timelineCodecProbe, type BitrateGeometry } from './output-bitrate';
export {
  platformConstraintIssues,
  timelineVideoFacts,
  type PlatformConstraintCode,
  type PlatformConstraintIssue,
  type VideoFacts,
} from './platform-constraints';
export { collectTimelineAssetIds, renderTimelineFrame } from './render-timeline-frame';
export { renderCoverFrame, sampleTimelineFrame, scoreCoverFrame, type TimelineFrameSample } from './render-poster-frame';
export {
  safeZoneApplies,
  safeZoneCoveredBoxes,
  safeZoneIntrusionsAt,
  safeZoneIssues,
  type SafeZoneIssue,
} from './safe-zone-check';
export {
  isTimelineCompositionError,
  TIMELINE_COMPOSITION_ERROR_CODES,
  TimelineCompositionError,
  type TimelineCompositionErrorCode,
} from './timeline-errors';
export {
  chapterDescriptionLines,
  chapterDurationSec,
  formatChapterTimestamp,
  frameTimeSec,
  locateTimelineTime,
  sceneCutFrames,
  timelineChapterMarkers,
  timelineDurationSec,
  timelineFrameCount,
  timelineGeometry,
  timelineSceneSpans,
  type ChapterMarker,
  type TimelinePosition,
  type VideoFrameGeometry,
} from './timeline-timing';
export { effectiveTransitionSec } from './scene-transition';
export {
  isSceneTransitionKind,
  SCENE_TRANSITION_DURATION,
  SCENE_TRANSITION_KINDS,
  sceneTransitionMaxSec,
  sceneTransitionOf,
  transitionForAll,
  withSceneTransitions,
  type SceneTransitionOverrides,
} from './scene-transition-settings';
export * from './timeline-types';
export type { TimelineSpanEdge, TimelineSpanEdit } from './timeline-span-edit';
export * from './audio';
