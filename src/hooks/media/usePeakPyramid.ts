'use client';

/**
 * ADR-957 §3.19 — the peak pyramid of ONE decoded track, for the music lane's waveform.
 *
 * - Built from the SAME `AudioBuffer` the mix plays (`useTimelineAudioMix().decoded`): what is seen is what is heard.
 * - Built sliced (`peakPyramidOfAsync`, 16 ms deadline) so a long track never blocks the playing preview.
 * - Memoised per buffer object in the lib: a buffer already built (by any lane, any render) returns at once.
 * - A new buffer or unmount aborts the running build; only the pyramid of the CURRENT buffer is ever returned.
 *
 * @module hooks/media/usePeakPyramid
 */

import { useEffect, useState } from 'react';

import { knownPeakPyramid, peakPyramidOfAsync, type PeakPyramid, type PeakSource } from '@/lib/media/video-composer';
import { createModuleLogger } from '@/lib/telemetry';

const logger = createModuleLogger('PEAK_PYRAMID');

interface BuiltPyramid {
  readonly source: PeakSource;
  readonly pyramid: PeakPyramid;
}

/** `null` while there is no buffer or its pyramid is still being built. */
export function usePeakPyramid(buffer: PeakSource | null | undefined): PeakPyramid | null {
  const [built, setBuilt] = useState<BuiltPyramid | null>(null);

  useEffect(() => {
    if (!buffer || knownPeakPyramid(buffer)) return undefined;
    const controller = new AbortController();
    peakPyramidOfAsync(buffer, { signal: controller.signal }).then(
      (pyramid) => { if (!controller.signal.aborted) setBuilt({ source: buffer, pyramid }); },
      (error: unknown) => { if (!controller.signal.aborted) logger.warn('peak pyramid failed', { error }); },
    );
    return () => controller.abort();
  }, [buffer]);

  if (!buffer) return null;
  return knownPeakPyramid(buffer) ?? (built?.source === buffer ? built.pyramid : null);
}
