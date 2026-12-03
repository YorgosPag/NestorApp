/**
 * ADR-957 §3.13 — which frames of a video are key frames. ONE pure answer, planned for the whole video BEFORE
 * encoding starts.
 *
 * Why the encoder plans instead of Mediabunny (measured in `mediabunny/dist/.../media-source.js`, v1.66.5):
 *  - Mediabunny places interval key frames on a FIXED grid (`floor(timestamp / interval)`) that a forced key
 *    frame never resets: a scene cut at 4.9″ followed by the grid key at 5.0″ = two key frames 3 frames apart.
 *  - Mediabunny's interval logic runs ONLY when `keyFrame` is absent: an explicit `keyFrame: false` silently
 *    removes the interval key frame too. A per-frame «true/false» hook on top of it would drop every key frame.
 *  ⇒ the encoder passes an explicit decision for EVERY frame, taken from this plan.
 *
 * Rules (x264 `keyint` + `scenecut`, improved by knowing the cuts in advance — a live encoder cannot):
 *  1. the first encoded frame is a key frame (a decoder cannot start anywhere else);
 *  2. every requested frame (a scene cut) is a key frame — a cut costs an intra-like frame anyway, and a key
 *     frame there makes every scene seekable and every chapter splittable without re-encoding (ADR-957 §4.5);
 *  3. no gap between two key frames exceeds `intervalFrames`. Between two FIXED key frames the extra key
 *     frames are spread EVENLY (never a key frame a few frames before a cut); after the last fixed key frame
 *     they follow the plain interval.
 *
 * @module lib/media/video-encoding/key-frame-plan
 */

export interface KeyFramePlanInput {
  /** Total frame count of the video (frames `0 … frameCount-1`). */
  readonly frameCount: number;
  readonly fps: number;
  /** Longest allowed distance between two key frames, in seconds. */
  readonly intervalSec: number;
  /** First frame that will be encoded (resume). Defaults to 0. */
  readonly startFrameIndex?: number;
  /** Frames that must be key frames (scene cuts). Out-of-range and duplicate indices are ignored. */
  readonly requiredKeyFrames?: readonly number[];
}

/** Longest allowed key-frame gap in whole frames (at least 1 ⇒ an «all key frames» video at worst). */
export function keyFrameIntervalFrames(fps: number, intervalSec: number): number {
  return Math.max(1, Math.round(fps * intervalSec));
}

function fixedKeyFrames(input: KeyFramePlanInput, start: number): number[] {
  const fixed = new Set<number>([start]);
  for (const index of input.requiredKeyFrames ?? []) {
    if (Number.isInteger(index) && index > start && index < input.frameCount) fixed.add(index);
  }
  return [...fixed].sort((a, b) => a - b);
}

/** Key frames strictly between `from` and `to`, evenly spaced, so that no gap exceeds `maxGap`. */
function evenlySpacedBetween(from: number, to: number, maxGap: number): number[] {
  const span = to - from;
  const segments = Math.ceil(span / maxGap);
  const inner: number[] = [];
  for (let k = 1; k < segments; k++) inner.push(from + Math.round((k * span) / segments));
  return inner;
}

function intervalAfter(from: number, frameCount: number, maxGap: number): number[] {
  const tail: number[] = [];
  for (let index = from + maxGap; index < frameCount; index += maxGap) tail.push(index);
  return tail;
}

/** The sorted key-frame indices of the video. */
export function planKeyFrames(input: KeyFramePlanInput): readonly number[] {
  const start = Math.max(0, input.startFrameIndex ?? 0);
  if (input.frameCount <= start) return [];
  const maxGap = keyFrameIntervalFrames(input.fps, input.intervalSec);
  const fixed = fixedKeyFrames(input, start);
  const plan: number[] = [];
  for (let i = 0; i < fixed.length; i++) {
    plan.push(fixed[i]);
    const next = fixed[i + 1];
    plan.push(
      ...(next === undefined
        ? intervalAfter(fixed[i], input.frameCount, maxGap)
        : evenlySpacedBetween(fixed[i], next, maxGap)),
    );
  }
  return plan;
}
