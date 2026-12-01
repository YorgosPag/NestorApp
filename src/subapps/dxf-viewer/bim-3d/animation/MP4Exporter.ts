'use client';

/**
 * ADR-366 Phase 9 / C.1.c — MP4Exporter: the 3D animation as a FRAME SOURCE.
 *
 * ADR-957 Φ1 (Μ2): codec detection, muxing, key frames, backpressure, progress and cancellation
 * live in the shared encoder `@/lib/media/video-encoding` (Mediabunny). This file only owns what
 * is 3D: an offscreen renderer + camera, and painting frame `i` of the waypoint path.
 *
 * C.1.c still uses the **standard rasterizer per frame** (`renderer.render(scene, camera)`), NOT
 * path tracing (240 frames @ 256 samples ≈ 4h — unusable; industry rasterizes animation).
 *
 * Codec strategy (ADR §C.1.Q6 · ADR-957 Μ10): H.264 first, VP9 fallback inside the same `.mp4`,
 * detected for the real export geometry (ADR-957 Μ3), not a fixed 1920×1080 probe.
 *
 * Lifecycle: detectSupportedCodec(probe) → exportAnimationMP4(opts) → Blob.
 * Cancellation: optional AbortSignal aborts between frames (`AbortError`); the caller persists the
 * last completed frame index (RenderQueueStore + render-checkpoint).
 */

import * as THREE from 'three';
import {
  assertWebCodecsAvailable,
  detectEncodableVideoCodec,
  encodeCanvasVideo,
  type EncodableVideoCodec,
} from '@/lib/media/video-encoding';
import { createOffscreenCaptureRenderer } from '../scene/scene-setup';
import type { AnimationCodec, AnimationFps, InterpolatedFrame } from './animation-types';

// ---------------------------------------------------------------------------
// Codec vocabulary: 3D `AnimationCodec` (persisted) ↔ shared encoder codec
// ---------------------------------------------------------------------------

const ENCODER_CODEC: Record<AnimationCodec, EncodableVideoCodec> = { h264: 'avc', vp9: 'vp9' };
const ANIMATION_CODEC: Record<EncodableVideoCodec, AnimationCodec> = { avc: 'h264', vp9: 'vp9' };

/** Geometry the codec must encode. Defaults = the historical 1920×1080 @ 30 probe. */
export interface CodecDetectionProbe {
  readonly width: number;
  readonly height: number;
  readonly fps: number;
}

const DEFAULT_PROBE: CodecDetectionProbe = { width: 1920, height: 1080, fps: 30 };

/**
 * Detect which codec the current browser can encode for `probe`. Tries H.264 first; falls back to
 * VP9. Throws if neither works (WebCodecs absent or both codecs rejected).
 */
export async function detectSupportedCodec(probe: CodecDetectionProbe = DEFAULT_PROBE): Promise<AnimationCodec> {
  const codec = await detectEncodableVideoCodec({
    width: probe.width,
    height: probe.height,
    frameRate: probe.fps,
  });
  return ANIMATION_CODEC[codec];
}

// ---------------------------------------------------------------------------
// Exporter
// ---------------------------------------------------------------------------

export interface MP4ExporterOptions {
  readonly scene: THREE.Scene;
  readonly frames: ReadonlyArray<InterpolatedFrame>;
  readonly fps: AnimationFps;
  readonly width: number;
  readonly height: number;
  readonly codec: AnimationCodec;
  readonly startFrameIndex?: number;
  readonly signal?: AbortSignal;
  readonly onProgress?: (frameIndex: number, total: number) => void;
}

/** Encode the supplied camera frames to an MP4 Blob via the shared encoder. */
export async function exportAnimationMP4(opts: MP4ExporterOptions): Promise<Blob> {
  if (opts.frames.length === 0) {
    throw new Error('exportAnimationMP4: frames array is empty');
  }
  assertWebCodecsAvailable();
  const encoderCodec = ENCODER_CODEC[opts.codec];
  if (!encoderCodec) {
    throw new Error(`Unsupported codec: ${opts.codec}`);
  }

  const { renderer, camera } = createOffscreenRenderTarget(opts.width, opts.height, opts.frames[0]!);
  try {
    return await encodeCanvasVideo({
      canvas: renderer.domElement,
      codec: encoderCodec,
      frameCount: opts.frames.length,
      fps: opts.fps,
      startFrameIndex: opts.startFrameIndex,
      signal: opts.signal,
      onProgress: opts.onProgress,
      renderFrame: (i) => {
        applyFrameToCamera(opts.frames[i]!, camera);
        renderer.render(opts.scene, camera);
      },
    });
  } finally {
    renderer.dispose();
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function applyFrameToCamera(frame: InterpolatedFrame, camera: THREE.PerspectiveCamera): void {
  camera.position.set(frame.position.x, frame.position.y, frame.position.z);
  camera.lookAt(frame.target.x, frame.target.y, frame.target.z);
  if (camera.fov !== frame.fov) {
    camera.fov = frame.fov;
    camera.updateProjectionMatrix();
  }
}

/**
 * Create a detached WebGLRenderer + PerspectiveCamera sized for the export.
 * Keeps the live viewport canvas untouched during the MP4 encode loop.
 */
function createOffscreenRenderTarget(
  width: number,
  height: number,
  firstFrame: InterpolatedFrame,
): { renderer: THREE.WebGLRenderer; camera: THREE.PerspectiveCamera } {
  // ADR-366 §B.5 — shared offscreen-capture renderer SSoT (same config as the print/PDF capture).
  const renderer = createOffscreenCaptureRenderer(width, height);
  const camera = new THREE.PerspectiveCamera(firstFrame.fov, width / height, 0.1, 5000);
  return { renderer, camera };
}
