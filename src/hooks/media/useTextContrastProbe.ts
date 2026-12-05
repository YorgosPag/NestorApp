'use client';

/**
 * ADR-957 §3.18 — the contrast of every text layer over what is under it, measured for the editor's preflight
 * (`text-contrast`).
 *
 * - **What and where** come from the pure module (`textContrastTargets`: the layer, the frame at rest, the timeline
 *   without it and what is above it, its box, its WCAG threshold); the **pixels** from THE offscreen painter
 *   (`sampleTimelineFrame`, the one the cover score uses) at `TEXT_CONTRAST_SAMPLE_EDGE`. No canvas of its own.
 * - **The text colour** is resolved by the canvas itself: a 1×1 fill read back (`createFrameCanvas`) — the parser that
 *   paints is the parser that judges; no second CSS parser.
 * - Yields to the browser between layers (`sleep(0)`, as the cover suggestions do); a timeline or assets that change,
 *   or an unmount, before the run ends ⇒ the stale run is dropped. A failed run ⇒ `undefined` («not judged»), never a
 *   false finding.
 *
 * @module hooks/media/useTextContrastProbe
 */

import { useEffect, useState } from 'react';

import { sleep } from '@/lib/async-utils';
import {
  createFrameCanvas,
  judgeTextContrast,
  sampleTimelineFrame,
  TEXT_CONTRAST_SAMPLE_EDGE,
  textContrastTargets,
  type TextContrastMeasurement,
  type TextInk,
  type TimelineAssets,
  type VideoTimeline,
} from '@/lib/media/video-composer';
import { createModuleLogger } from '@/lib/telemetry';

const logger = createModuleLogger('TEXT_CONTRAST_PROBE');

const MAX_CHANNEL = 255;

/** CSS colour → the RGBA the canvas paints it as. One 1×1 canvas per run, one answer per distinct colour. */
function inkResolver(): (color: string) => TextInk {
  const { ctx } = createFrameCanvas(1, 1);
  const known = new Map<string, TextInk>();
  return (color) => {
    const cached = known.get(color);
    if (cached) return cached;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    const ink: TextInk = { r, g, b, alpha: a / MAX_CHANNEL };
    known.set(color, ink);
    return ink;
  };
}

async function measureTextContrast(
  timeline: VideoTimeline,
  assets: TimelineAssets,
  isStale: () => boolean,
): Promise<readonly TextContrastMeasurement[] | null> {
  const inkOf = inkResolver();
  const measurements: TextContrastMeasurement[] = [];
  for (const target of textContrastTargets(timeline)) {
    await sleep(0); // παραχώρηση στον browser ανάμεσα στα στρώματα (SSoT `lib/async-utils`)
    if (isStale()) return null;
    const sample = sampleTimelineFrame(target.background, target.frame, assets, TEXT_CONTRAST_SAMPLE_EDGE);
    const ink = inkOf(target.color);
    const ratio = judgeTextContrast(sample.rgba, sample, target.box, { ...ink, alpha: ink.alpha * target.opacity });
    const { chapterIndex, sceneIndex, sceneId, layerId, atSec, limit } = target;
    measurements.push({ chapterIndex, sceneIndex, sceneId, layerId, atSec, ratio, limit });
  }
  return measurements;
}

interface Measured {
  readonly timeline: VideoTimeline;
  readonly assets: TimelineAssets;
  readonly measurements: readonly TextContrastMeasurement[] | undefined;
}

export function useTextContrastProbe(
  timeline: VideoTimeline,
  assets: TimelineAssets,
): readonly TextContrastMeasurement[] | undefined {
  const [measured, setMeasured] = useState<Measured | null>(null);

  useEffect(() => {
    let stale = false;
    const settle = (measurements: readonly TextContrastMeasurement[] | undefined) => {
      if (!stale) setMeasured({ timeline, assets, measurements });
    };
    measureTextContrast(timeline, assets, () => stale)
      .then((result) => {
        if (result !== null) settle(result);
      })
      .catch((error: unknown) => {
        if (stale) return;
        logger.warn('text contrast probe failed', { error });
        settle(undefined);
      });
    return () => {
      stale = true;
    };
  }, [timeline, assets]);

  return measured?.timeline === timeline && measured.assets === assets ? measured.measurements : undefined;
}
