/**
 * ADR-957 Φ2 · §3.3 — typed failures of the video composer. The caller translates the `code`; the user never
 * sees a raw message (same rule as `VideoEncodingError`).
 *
 * @module lib/media/video-composer/timeline-errors
 */

export const TIMELINE_COMPOSITION_ERROR_CODES = [
  'empty-timeline',
  'invalid-duration',
  'missing-asset',
  /** An asset could not be downloaded or decoded (`loadTimelineAssets`); `subject` = the asset id. */
  'asset-unavailable',
  'canvas-unavailable',
] as const;

export type TimelineCompositionErrorCode = (typeof TIMELINE_COMPOSITION_ERROR_CODES)[number];

export class TimelineCompositionError extends Error {
  readonly code: TimelineCompositionErrorCode;
  /** The offending id (asset, scene) when there is one. */
  readonly subject: string | undefined;

  constructor(code: TimelineCompositionErrorCode, subject?: string) {
    super(subject ? `${code}: ${subject}` : code);
    this.name = 'TimelineCompositionError';
    this.code = code;
    this.subject = subject;
  }
}

export function isTimelineCompositionError(value: unknown): value is TimelineCompositionError {
  return value instanceof TimelineCompositionError;
}
