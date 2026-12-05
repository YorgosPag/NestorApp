/**
 * ADR-957 §3.18 — the one preflight (ADR-956 Δ17/Δ36).
 * Consumers import from `@/lib/media/video-composer`, never from this folder directly.
 */

export {
  audioFormatViolations,
  audioPreflightIssues,
  type AudioFormatViolation,
  type AudioOutputFacts,
  type AudioPreflightIssue,
} from './audio-preflight';
export {
  judgeTextContrast,
  TEXT_CONTRAST_SAMPLE_EDGE,
  textContrastLimit,
  textContrastTargets,
  videoTextSizeClass,
  type TextContrastMeasurement,
  type TextContrastTarget,
  type TextInk,
  type TextLayerAddress,
  type VideoTextSizeClass,
} from './text-contrast';
export {
  captionPreflightIssues,
  videoPreflight,
  type VideoPreflightInput,
  type VideoPreflightIssue,
  type VideoPreflightIssueKind,
} from './video-preflight';
