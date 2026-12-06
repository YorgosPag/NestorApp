/**
 * ADR-957 §3.19 — audio of the video composer: timeline audio → offline mix (music bed + voice, ducking) →
 * loudness normalisation (ITU BS.1770) → one AAC track on the shared encoder. Its constants live in
 * `@/config/media-constants` (`AUDIO_ENCODING` · `AUDIO_MIX`), its types in `../timeline-types`, its warnings in
 * the ONE preflight (`../preflight`).
 *
 * @module lib/media/video-composer/audio
 */

export {
  AUDIO_DUCKING_LEVELS,
  AUDIO_FADE_RANGE_SEC,
  clampFadeSec,
  dbToVolumePercent,
  volumePercentToDb,
} from './audio-settings';
export {
  applyAudioEdit,
  EMPTY_TIMELINE_AUDIO,
  nextMusicClipId,
  readTimelineAudio,
  withTimelineAudio,
  type TimelineAudioEdit,
} from './audio-edit';
export {
  dbToGain,
  duckDepthDb,
  duckIntervals,
  effectiveFadesSec,
  gainAt,
  musicClipLoops,
  placedClipSpan,
  planAudioMix,
  type AudioMixPlan,
  type AudioMixPlanInput,
  type AudioPlacementInput,
  type EffectiveFades,
  type GainPoint,
  type PlacedSpan,
  type ScheduledAudioSource,
} from './audio-mix-plan';
export {
  buildPeakPyramid,
  buildPeakPyramidAsync,
  knownPeakPyramid,
  levelFor,
  PEAK_BASE_SAMPLES,
  PEAK_YIELD_DEADLINE_MS,
  peakPyramidOf,
  peakPyramidOfAsync,
  peaksForClip,
  yieldToMain,
  type ClipPeaks,
  type PeakBuildOptions,
  type PeakLevel,
  type PeakPyramid,
  type PeakSource,
  type PeakSpan,
} from './audio-peaks';
export {
  columnGains,
  duckShades,
  heardLine,
  loopSeams,
  waveformPath,
  type ClipFraction,
  type TimeInterval,
} from './waveform-path';
export {
  addMusicClip,
  applyMusicClipEdit,
  musicLaneSpan,
  musicLaneSpans,
  removeMusicClip,
  setMusicClipFades,
  setMusicClipGain,
  type MusicClipEdit,
  type MusicLaneContext,
  type MusicLaneSpan,
  type NewMusicClip,
} from './music-lane-edit';
export {
  collectTimelineAudioIds,
  collectTimelineMusicIds,
  loadTimelineAudio,
  type TimelineAudioSources,
} from './load-timeline-audio';
export {
  integratedLoudness,
  measureLoudness,
  normalizationGainDb,
  truePeak,
  type LoudnessMeasurement,
  type PcmAudio,
} from './loudness';
export {
  mixTimelineAudio,
  prepareTimelineAudio,
  type PreparedTimelineAudio,
  type PrepareTimelineAudioInput,
  type TimelineAudioReport,
} from './prepare-timeline-audio';
export { normalizeLoudness, type LoudnessLimit, type NormalizedLoudness } from './normalize-loudness';
export { renderAudioMix, type RenderedAudioMix } from './render-audio-mix';
export { limitTruePeak, type LimitedAudio, type TruePeakLimiterParams } from './true-peak-limiter';
