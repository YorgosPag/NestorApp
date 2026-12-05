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
  DEFAULT_AUDIO_SETTINGS,
  dbToVolumePercent,
  timelineAudioOf,
  volumePercentToDb,
  withAudioSettings,
  type TimelineAudioSettings,
} from './audio-settings';
export {
  dbToGain,
  duckDepthDb,
  duckIntervals,
  gainAt,
  planAudioMix,
  type AudioMixPlan,
  type AudioMixPlanInput,
  type GainPoint,
  type ScheduledAudioSource,
} from './audio-mix-plan';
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
