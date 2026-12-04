/**
 * ADR-957 §3 / Μ1 — types of the shared video encoder.
 *
 * Deliberately free of any 3D, scene or timeline concept: a caller supplies a canvas and a
 * `renderFrame(i)` callback that paints frame `i` onto it. The encoder owns codec, muxing,
 * key frames, backpressure, progress and cancellation.
 */

import type { VIDEO_ENCODING } from '@/config/media-constants';

/** Codecs the shared encoder may emit, in Mediabunny's vocabulary (Μ10: H.264 → VP9). */
export type EncodableVideoCodec = (typeof VIDEO_ENCODING.codecPreference)[number];

/** The real output geometry a codec must be able to encode (Μ3: detection per dimension). */
export interface VideoCodecProbe {
  readonly width: number;
  readonly height: number;
  readonly frameRate: number;
  /** Bits per second; defaults to `VIDEO_ENCODING.defaultBitrate`. */
  readonly bitrate?: number;
}

/** Audio codecs the shared encoder may emit (ADR-957 §3.19: AAC only — the platforms' requirement). */
export type EncodableAudioCodec = 'aac';

/** The audio format a codec must be able to encode. */
export interface AudioCodecProbe {
  readonly codec: EncodableAudioCodec;
  readonly sampleRate: number;
  readonly numberOfChannels: number;
  /** Bits per second. */
  readonly bitrate: number;
}

/** A finished mix to mux next to the video (ADR-957 §3.19). Its rate/channels are the buffer's own. */
export interface EncodeAudioTrack {
  readonly buffer: AudioBuffer;
  readonly codec: EncodableAudioCodec;
  /** Bits per second. */
  readonly bitrate: number;
}

/** Source canvas accepted by the encoder (the same surface the caller paints frames on). */
export type VideoFrameCanvas = HTMLCanvasElement | OffscreenCanvas;

export interface EncodeCanvasVideoOptions {
  readonly canvas: VideoFrameCanvas;
  readonly codec: EncodableVideoCodec;
  /** Total frame count of the video (frames `0 … frameCount-1`). */
  readonly frameCount: number;
  readonly fps: number;
  /** Bits per second; defaults to `VIDEO_ENCODING.defaultBitrate`. */
  readonly bitrate?: number;
  /** First frame to encode (resume after an interruption). Defaults to 0. */
  readonly startFrameIndex?: number;
  readonly signal?: AbortSignal;
  /** Called after each encoded frame with the number of completed frames and the total. */
  readonly onProgress?: (completedFrames: number, totalFrames: number) => void;
  /** Paints frame `frameIndex` onto `canvas`. Must be deterministic in `frameIndex` (ADR-957 Μ4). */
  readonly renderFrame: (frameIndex: number) => void | Promise<void>;
  /** Yield between frames so the UI stays responsive. Defaults to `requestAnimationFrame`/`setTimeout`. */
  readonly yieldBetweenFrames?: () => Promise<void>;
  /** Watchdog per encoder step (ADR-957 §3.2). Defaults to `VIDEO_ENCODING.stallTimeoutMs`. */
  readonly stallTimeoutMs?: number;
  /**
   * Frames that must be key frames — scene cuts (ADR-957 §3.13). The interval key frames are planned around
   * them (`planKeyFrames`). Absent ⇒ interval key frames only (the 3D export).
   */
  readonly requiredKeyFrames?: readonly number[];
  /**
   * Longest key-frame gap in seconds. Defaults to `VIDEO_ENCODING.keyFrameIntervalSec` — the product value.
   * Overridden only by the key-frame measurement harness (ADR-957 §3.13), never by a product caller.
   */
  readonly keyFrameIntervalSec?: number;
  /**
   * ADR-957 §3.19 — optional audio track, fed INTERLEAVED with the frames (`audio-track.ts`). The caller has already
   * checked `canEncodeAudioTrack`; absent ⇒ a video without sound (the 3D export).
   */
  readonly audio?: EncodeAudioTrack;
}
