/**
 * ADR-957 §3.13 — ONE measurement: encode the test reel with one key-frame setting through the PRODUCT path
 * (`composeTimelineVideo`), then read the file back and compare every decoded frame with the frame the renderer
 * paints. Nothing here is an estimate: size is the Blob, key frames are verified in the bitstream, quality is
 * PSNR/SSIM of every frame.
 */

import { lumaPlane, psnr, ssim } from '@/lib/media/image-quality-metrics';
import {
  composeTimelineVideo,
  createFrameCanvas,
  frameTimeSec,
  renderTimelineFrame,
  sceneCutFrames,
  timelineGeometry,
  type KeyFrameMeasurementOverrides,
  type TimelineAssets,
  type VideoTimeline,
} from '@/lib/media/video-composer';
import { forEachDecodedFrame, planKeyFrames, readKeyFrameIndices } from '@/lib/media/video-encoding';

export interface KeyFrameVariant {
  readonly id: string;
  readonly keyFrameIntervalSec: number;
  readonly sceneCutKeyFrames: boolean;
}

/** Stable shape — read by a future Playwright gate. */
export interface KeyFrameVariantResult {
  readonly id: string;
  readonly keyFrameIntervalSec: number;
  readonly sceneCutKeyFrames: boolean;
  readonly codec: string;
  readonly targetBitrate: number;
  readonly bytes: number;
  readonly actualMbps: number;
  readonly encodeMs: number;
  readonly frameCount: number;
  readonly decodedFrames: number;
  readonly keyFrames: readonly number[];
  /** The file's key frames are EXACTLY the plan — the encoder obeyed. */
  readonly keyFramesMatchPlan: boolean;
  readonly psnrMean: number;
  readonly psnrMin: number;
  readonly ssimMean: number;
  readonly ssimMin: number;
  readonly worstFrame: number;
}

interface QualityTotals {
  frames: number;
  psnrSum: number;
  psnrMin: number;
  ssimSum: number;
  ssimMin: number;
  worstFrame: number;
}

function expectedPlan(timeline: VideoTimeline, frameCount: number, variant: KeyFrameVariant): readonly number[] {
  return planKeyFrames({
    frameCount,
    fps: timelineGeometry(timeline).fps,
    intervalSec: variant.keyFrameIntervalSec,
    requiredKeyFrames: variant.sceneCutKeyFrames ? sceneCutFrames(timeline) : [],
  });
}

async function measureQuality(blob: Blob, timeline: VideoTimeline, assets: TimelineAssets): Promise<QualityTotals> {
  const { width, height, fps } = timelineGeometry(timeline);
  const { ctx } = createFrameCanvas(width, height);
  const totals: QualityTotals = { frames: 0, psnrSum: 0, psnrMin: Infinity, ssimSum: 0, ssimMin: Infinity, worstFrame: -1 };
  await forEachDecodedFrame(blob, fps, (frame) => {
    renderTimelineFrame(ctx, timeline, frameTimeSec(timeline, frame.frameIndex), { width, height }, assets);
    const reference = lumaPlane(ctx.getImageData(0, 0, width, height).data, width, height);
    const decoded = lumaPlane(frame.rgba, frame.width, frame.height);
    const framePsnr = Math.min(psnr(reference, decoded), 100);
    const frameSsim = ssim(reference, decoded, width, height);
    totals.frames++;
    totals.psnrSum += framePsnr;
    totals.ssimSum += frameSsim;
    if (frameSsim < totals.ssimMin) totals.worstFrame = frame.frameIndex;
    totals.psnrMin = Math.min(totals.psnrMin, framePsnr);
    totals.ssimMin = Math.min(totals.ssimMin, frameSsim);
  });
  return totals;
}

const round = (value: number, digits: number): number => Number(value.toFixed(digits));

export async function measureKeyFrameVariant(
  timeline: VideoTimeline,
  assets: TimelineAssets,
  variant: KeyFrameVariant,
): Promise<KeyFrameVariantResult> {
  const overrides: KeyFrameMeasurementOverrides = {
    keyFrameIntervalSec: variant.keyFrameIntervalSec,
    sceneCutKeyFrames: variant.sceneCutKeyFrames,
  };
  const started = performance.now();
  const video = await composeTimelineVideo({ timeline, assets, measurementOverrides: overrides });
  const encodeMs = Math.round(performance.now() - started);
  const { fps } = timelineGeometry(timeline);
  const keyFrames = await readKeyFrameIndices(video.blob, fps);
  const plan = expectedPlan(timeline, video.frameCount, variant);
  const quality = await measureQuality(video.blob, timeline, assets);
  return {
    ...variant,
    codec: video.codec,
    targetBitrate: video.bitrate,
    bytes: video.blob.size,
    actualMbps: round((video.blob.size * 8) / (video.frameCount / fps) / 1e6, 3),
    encodeMs,
    frameCount: video.frameCount,
    decodedFrames: quality.frames,
    keyFrames,
    keyFramesMatchPlan: keyFrames.length === plan.length && keyFrames.every((k, i) => k === plan[i]),
    psnrMean: round(quality.psnrSum / Math.max(1, quality.frames), 3),
    psnrMin: round(quality.psnrMin, 3),
    ssimMean: round(quality.ssimSum / Math.max(1, quality.frames), 5),
    ssimMin: round(quality.ssimMin, 5),
    worstFrame: quality.worstFrame,
  };
}
