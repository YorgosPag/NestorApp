/**
 * ADR-957 §3.12 — the bitrate of a composed video, DERIVED from its geometry (`VIDEO_BITRATE_LADDER`).
 *
 * Never stored on a profile: change a profile's size or fps and the rate follows. Pure.
 *
 * `timelineCodecProbe` is the ONE definition of «what the encoder will be asked to do» for a timeline: the export
 * (`composeTimelineVideo`) and the editor's preflight (`useEncodableVideoCodec`) both ask the browser with it, so
 * the codec the preflight judges is the codec the export gets.
 *
 * @module lib/media/video-composer/output-bitrate
 */

import { VIDEO_BITRATE_LADDER } from '@/config/media-constants';
import type { VideoCodecProbe } from '@/lib/media/video-encoding';
import { timelineGeometry } from './timeline-timing';
import type { VideoTimeline } from './timeline-types';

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

/** The codec probe of a timeline: its profile's real geometry and the bitrate derived from it (ADR-957 Μ3 · §3.12). */
export function timelineCodecProbe(timeline: VideoTimeline): Required<VideoCodecProbe> {
  const { width, height, fps } = timelineGeometry(timeline);
  return { width, height, frameRate: fps, bitrate: outputBitrate({ width, height, fps }) };
}
