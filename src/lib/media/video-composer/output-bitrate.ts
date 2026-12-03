/**
 * ADR-957 §3.12 — the bitrate of a composed video, DERIVED from its geometry (`VIDEO_BITRATE_LADDER`).
 *
 * Never stored on a profile: change a profile's size or fps and the rate follows. Pure.
 *
 * @module lib/media/video-composer/output-bitrate
 */

import { VIDEO_BITRATE_LADDER } from '@/config/media-constants';

export interface BitrateGeometry {
  readonly width: number;
  readonly height: number;
  readonly fps: number;
}

/** Bits/s for a frame of this size and rate (YouTube's official SDR table, VBR). */
export function outputBitrate(geometry: BitrateGeometry): number {
  const shortSide = Math.min(geometry.width, geometry.height);
  const { rows, highFpsFrom } = VIDEO_BITRATE_LADDER;
  const row = rows.find((r) => r.shortSide >= shortSide) ?? rows[rows.length - 1];
  return geometry.fps >= highFpsFrom ? row.highFps : row.standardFps;
}
