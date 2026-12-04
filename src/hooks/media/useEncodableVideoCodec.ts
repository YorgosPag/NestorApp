'use client';

/**
 * ADR-957 §3.18 · ADR-956 Δ36 — the codec THIS browser will encode this timeline with, known before the export, so
 * the editor's preflight can judge it (`codec-not-accepted`).
 *
 * The question is the export's own question: `timelineCodecProbe` (the ONE probe — geometry + derived bitrate) asked
 * of `detectEncodableVideoCodec`. Asked once per probe: an edit that keeps the profile asks nothing again. A probe
 * that changes, or an unmount, before the answer ⇒ the stale answer is dropped. A failed detection ⇒ `undefined`
 * («not judged»), never a false finding: the export reports WebCodecs/codec failures itself.
 *
 * @module hooks/media/useEncodableVideoCodec
 */

import { useEffect, useState } from 'react';

import { timelineCodecProbe, type VideoTimeline } from '@/lib/media/video-composer';
import { detectEncodableVideoCodec, type EncodableVideoCodec } from '@/lib/media/video-encoding';

interface Detected {
  readonly key: string;
  readonly codec: EncodableVideoCodec | undefined;
}

export function useEncodableVideoCodec(timeline: VideoTimeline): EncodableVideoCodec | undefined {
  const { width, height, frameRate, bitrate } = timelineCodecProbe(timeline);
  const key = `${width}x${height}@${frameRate}:${bitrate}`;
  const [detected, setDetected] = useState<Detected | null>(null);

  useEffect(() => {
    let live = true;
    const settle = (codec: EncodableVideoCodec | undefined) => {
      if (live) setDetected({ key, codec });
    };
    detectEncodableVideoCodec({ width, height, frameRate, bitrate }).then(settle, () => settle(undefined));
    return () => {
      live = false;
    };
  }, [key, width, height, frameRate, bitrate]);

  return detected?.key === key ? detected.codec : undefined;
}
