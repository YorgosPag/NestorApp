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
export { coverKeptFraction, textLayerMetrics, timelineCanvasFont } from './paint-layers';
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
export { NESTOR_MASCOT_PALETTE } from './mascot/characters/nestor-owl';
export { CLIENT_MASCOT_CHARACTERS, type ClientMascotCharacterId } from './mascot/mascot-characters';
export type { MascotRig, MascotShape } from './mascot/mascot-rig';
export { renderCoverFrame, sampleTimelineFrame, scoreCoverFrame, type TimelineFrameSample } from './render-poster-frame';
export {
  boxesOverlap,
  isBackdropLayer,
  OVERLAP_EPSILON,
  safeZoneApplies,
  safeZoneCoveredBoxes,
  safeZoneIntrusionsAt,
  safeZoneIssues,
  type FrameSize,
  type SafeZoneIssue,
} from './safe-zone-check';
export { pointsBounds, turnedBoxCorners } from './rotated-box';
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
export { effectiveTransitionSec, isInSceneTransition } from './scene-transition';
export {
  isSceneTransitionKind,
  readSceneTransitionOverrides,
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
// ADR-957 §3.26 · §3.27 — fonts of the preview, and editing the layers on the frame (Φ2α).
export {
  collectTimelineFontRequests,
  loadTimelineFonts,
  loadVideoFont,
  resolveLayerFontFamily,
  type TimelineFontReport,
} from './video-font-loading';
export type { LayerOnScreen } from './layers-on-screen';
export {
  appliedLayer,
  applyLayerEdit,
  applyVisibleLayerEdit,
  EMPTY_LAYER_EDITS,
  LAYER_EDIT_LIMITS,
  layerByKey,
  layerEditKey,
  removeLayerEdit,
  withLayerEdits,
  withLayerTextHidden,
  type LayerEdit,
  type LayerEditsDocument,
  type LayerEditView,
} from './layer-edits';
// ADR-957 §3.28 — the layer properties panel (Φ2β).
export {
  boxFromOutputPixels,
  boxToOutputPixels,
  fontChangePatch,
  fontSizeFromOutputPixels,
  fontSizeToOutputPixels,
  toHexColour,
  videoFontWeights,
  type BoxInPixels,
} from './layer-properties';
export {
  BOX_HANDLES,
  handlePoint,
  hitTestLayer,
  layersOnScreenAt,
  snapLinesAt,
  type BoxHandle,
  type FramePoint,
  type SnapGuide,
  type SnapLines,
} from './frame-box-edit';
export {
  cycleLayerOnScreen,
  frameAspect,
  framePointAt,
  gestureFrameAt,
  nudgeLayerEdit,
  turnLayerEdit,
  type FrameEditGesture,
  type GestureFrame,
} from './frame-edit-session';
export { ROTATION_SNAP } from './rotation-snap';
export {
  applyEditorStep,
  audioStep,
  layerEditsStep,
  recipeStaleStep,
  transitionsStep,
  type VideoEditorHistoryEntry,
  type VideoEditorHistoryKind,
  type VideoEditorHistoryState,
  type VideoEditorStepHandlers,
} from './editor-history';
export * from './audio';
// ADR-957 Κ5 — the recipe: the person's edits stored apart from the generated timeline (bound by source, never by position).
export * from './recipe';
