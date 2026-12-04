/**
 * ADR-957 §3.19 — audio of the video composer: timeline audio → offline mix (music bed + voice, ducking) →
 * loudness normalisation (ITU BS.1770) → one AAC track on the shared encoder. Its constants live in
 * `@/config/media-constants` (`AUDIO_ENCODING` · `AUDIO_MIX`), its types in `../timeline-types`, its warnings in
 * the ONE preflight (`../preflight`).
 *
 * @module lib/media/video-composer/audio
 */

export {
  dbToGain,
  duckIntervals,
  gainAt,
  planAudioMix,
  type AudioMixPlan,
  type AudioMixPlanInput,
  type GainPoint,
  type ScheduledAudioSource,
} from './audio-mix-plan';
export { collectTimelineAudioIds, loadTimelineAudio, type TimelineAudioSources } from './load-timeline-audio';
export {
  integratedLoudness,
  measureLoudness,
  normalizationGainDb,
  truePeak,
  type LoudnessMeasurement,
  type PcmAudio,
} from './loudness';
export {
  prepareTimelineAudio,
  type PreparedTimelineAudio,
  type PrepareTimelineAudioInput,
  type TimelineAudioReport,
} from './prepare-timeline-audio';
export { renderAudioMix, type RenderedAudioMix } from './render-audio-mix';
