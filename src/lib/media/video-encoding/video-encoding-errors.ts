/**
 * ADR-957 §3.3 — typed failures of the shared video encoder.
 *
 * The UI must never show a raw browser message (e.g. «Cannot call 'encode' on a closed codec»):
 * callers translate `code`; the original error travels in `cause`, for the log only.
 */

export const VIDEO_ENCODING_ERROR_CODES = [
  'webcodecs-unavailable',
  'no-encodable-codec',
  'encoder-stalled',
  'encoder-failed',
] as const;

export type VideoEncodingErrorCode = (typeof VIDEO_ENCODING_ERROR_CODES)[number];

export class VideoEncodingError extends Error {
  readonly code: VideoEncodingErrorCode;

  constructor(code: VideoEncodingErrorCode, options?: { cause?: unknown }) {
    super(`video-encoding: ${code}`, options);
    this.name = 'VideoEncodingError';
    this.code = code;
  }
}

export function isVideoEncodingError(err: unknown): err is VideoEncodingError {
  return err instanceof VideoEncodingError;
}
