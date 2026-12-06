/**
 * ADR-957 §3.3 · §3.9 Β6.1 — what the shared encoders do when a run FAILS: release the output without hanging, and
 * name the failure. Shared by `encode-canvas-video` (canvas → MP4) and `normalize-video` (file → H.264 MP4), so the
 * two pipelines can never disagree on what a cancellation or an opaque browser error becomes.
 *
 * Only the encoding domain lives here; generic timeout/abort helpers belong to `@/lib/async-utils`.
 */

import { VIDEO_ENCODING } from '@/config/media-constants';
import { withTimeout } from '@/lib/async-utils';
import { VideoEncodingError } from './video-encoding-errors';

/** Anything that can be cancelled — a mediabunny `Output` or `Conversion`. */
export interface Cancellable {
  cancel(): Promise<void>;
}

/**
 * Releases `target` after a failure. A stalled encoder may never acknowledge the cancel — the caller must not hang
 * on it (`VIDEO_ENCODING.cancelTimeoutMs`) — and releasing resources must never mask the original error.
 */
export async function cancelQuietly(target: Cancellable): Promise<void> {
  try {
    await withTimeout(target.cancel(), VIDEO_ENCODING.cancelTimeoutMs);
  } catch {
    // Swallowed on purpose: the error that caused the cancel is the one the caller reports.
  }
}

/** Cancellation and typed failures pass through; anything else is an opaque encoder failure (raw error in `cause`). */
export function toEncodingFailure(err: unknown): unknown {
  if (err instanceof VideoEncodingError) return err;
  if (err instanceof DOMException && err.name === 'AbortError') return err;
  return new VideoEncodingError('encoder-failed', { cause: err });
}
