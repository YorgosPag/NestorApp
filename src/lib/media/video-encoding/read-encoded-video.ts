/**
 * ADR-957 §3.13 — reads an MP4 we produced BACK: which packets are key frames, and the decoded pixels of every
 * frame. The evidence side of the encoder — a key-frame plan is a promise; the file is the fact.
 *
 * First consumer: the key-frame measurement harness (`/test-harness/keyframe-measurement`). Lives here because
 * `mediabunny` is imported ONLY inside `src/lib/media/video-encoding/` (ADR-957 §4.1 term 3).
 *
 * @module lib/media/video-encoding/read-encoded-video
 */

import { ALL_FORMATS, BlobSource, EncodedPacketSink, Input, VideoSampleSink, type InputVideoTrack } from 'mediabunny';

/** One decoded frame as RGBA — the same layout `getImageData` returns. */
export interface DecodedVideoFrame {
  /** Frame index on the video's own grid: `round(timestamp × fps)`. */
  readonly frameIndex: number;
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8ClampedArray;
}

async function withVideoTrack<T>(blob: Blob, use: (track: InputVideoTrack) => Promise<T>): Promise<T> {
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (track === null) throw new Error('read-encoded-video: the file has no video track');
    return await use(track);
  } finally {
    input.dispose();
  }
}

/**
 * Frame indices of the key frames actually written in the file, at `fps`. Verified in the BITSTREAM
 * (`verifyKeyPackets`), not just read from the container's sync-sample table — the table is what the muxer
 * claims, the bitstream is what a player decodes.
 */
export function readKeyFrameIndices(blob: Blob, fps: number): Promise<readonly number[]> {
  return withVideoTrack(blob, async (track) => {
    const indices: number[] = [];
    const sink = new EncodedPacketSink(track);
    for await (const packet of sink.packets(undefined, undefined, { verifyKeyPackets: true })) {
      if (packet.type === 'key') indices.push(Math.round(packet.timestamp * fps));
    }
    return indices.sort((a, b) => a - b);
  });
}

function readbackContext(width: number, height: number): OffscreenCanvasRenderingContext2D {
  const ctx = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
  if (ctx === null) throw new Error('read-encoded-video: no 2D context for readback');
  return ctx;
}

/**
 * Decodes every frame in presentation order and hands its RGBA to `onFrame` (awaited — backpressure: one frame
 * of pixels lives at a time, a 1080×1920 video never sits in memory whole).
 */
export function forEachDecodedFrame(
  blob: Blob,
  fps: number,
  onFrame: (frame: DecodedVideoFrame) => void | Promise<void>,
): Promise<void> {
  return withVideoTrack(blob, async (track) => {
    const width = track.displayWidth;
    const height = track.displayHeight;
    const ctx = readbackContext(width, height);
    for await (const sample of new VideoSampleSink(track).samples()) {
      try {
        sample.draw(ctx, 0, 0, width, height);
        const { data } = ctx.getImageData(0, 0, width, height);
        await onFrame({ frameIndex: Math.round(sample.timestamp * fps), width, height, rgba: data });
      } finally {
        sample.close();
      }
    }
  });
}
