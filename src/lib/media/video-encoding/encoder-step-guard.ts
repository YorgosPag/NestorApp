/**
 * ADR-957 §3.2 — watchdog + immediate cancellation for every encoder step.
 *
 * A stalled `VideoEncoder` never errors: state stays `configured`, `encodeQueueSize` stays
 * constant and `add()` (backpressure) never resolves. Only a deadline catches it. Likewise a
 * cancel checked only BETWEEN frames never fires while a step hangs — so the abort signal is
 * raced with the step itself.
 */

import { TimeoutError, withTimeout } from '@/lib/async-utils';
import { VideoEncodingError } from './video-encoding-errors';

export interface EncoderStepGuardOptions {
  readonly signal?: AbortSignal;
  readonly stallMs: number;
}

export function renderCancelledError(): DOMException {
  return new DOMException('Render cancelled', 'AbortError');
}

function abortRace(signal: AbortSignal | undefined): { promise: Promise<never>; dispose: () => void } {
  if (!signal) return { promise: new Promise<never>(() => {}), dispose: () => {} };
  let onAbort: (() => void) | undefined;
  const promise = new Promise<never>((_, reject) => {
    onAbort = () => reject(renderCancelledError());
    signal.addEventListener('abort', onAbort, { once: true });
  });
  return { promise, dispose: () => onAbort && signal.removeEventListener('abort', onAbort) };
}

/**
 * Resolves with `step`, or rejects with `AbortError` the moment `signal` aborts, or with
 * `VideoEncodingError('encoder-stalled')` after `stallMs` without progress.
 */
export async function guardEncoderStep<T>(step: Promise<T>, opts: EncoderStepGuardOptions): Promise<T> {
  if (opts.signal?.aborted) {
    step.catch(() => {}); // the step is abandoned; never leave an unhandled rejection behind
    throw renderCancelledError();
  }
  const abort = abortRace(opts.signal);
  try {
    return await withTimeout(Promise.race([step, abort.promise]), opts.stallMs);
  } catch (err) {
    step.catch(() => {});
    if (err instanceof TimeoutError) {
      throw new VideoEncodingError('encoder-stalled', { cause: err });
    }
    throw err;
  } finally {
    abort.dispose();
  }
}
