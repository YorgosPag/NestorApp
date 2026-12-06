/**
 * ADR-957 §3 / Μ1 — shared video encoder (SSoT, registry module `video-encoding`).
 *
 * The ONLY door to `mediabunny` (ADR-957 §4.1 term 3). Consumers: the 3D animation export
 * (`dxf-viewer/bim-3d/animation/MP4Exporter.ts`, ADR-366) and, next, the video composer (ADR-957 Φ2).
 */

export { canEncodeAudioTrack } from './audio-track';
export { encodeCanvasVideo } from './encode-canvas-video';
export { estimateEncodedBytes, type EncodedBytesEstimateInput } from './estimate-output-bytes';
export { normalizeVideo, type NormalizedVideo, type NormalizeVideoOptions } from './normalize-video';
export {
  isVideoNormalizationRefusedError,
  NORMALIZATION_REFUSALS,
  VideoNormalizationRefusedError,
  type NormalizationAudioPlan,
  type NormalizationRefusal,
} from './normalize-video-plan';
export { keyFrameIntervalFrames, planKeyFrames, type KeyFramePlanInput } from './key-frame-plan';
export { forEachDecodedFrame, readKeyFrameIndices, type DecodedVideoFrame } from './read-encoded-video';
export {
  assertWebCodecsAvailable,
  detectEncodableVideoCodec,
  isWebCodecsAvailable,
} from './video-codec-detection';
export {
  isVideoEncodingError,
  VIDEO_ENCODING_ERROR_CODES,
  VideoEncodingError,
  type VideoEncodingErrorCode,
} from './video-encoding-errors';
export type {
  AudioCodecProbe,
  EncodableAudioCodec,
  EncodeAudioTrack,
  EncodableVideoCodec,
  EncodeCanvasVideoOptions,
  VideoCodecProbe,
  VideoFrameCanvas,
} from './video-encoding-types';
