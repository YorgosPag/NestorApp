/**
 * ADR-957 §3.17 — the preview's PLAYBACK RESOLUTION: how many pixels a frame is painted with while the video plays.
 *
 * The pattern of the big editors:
 * - **Premiere** — Playback Resolution Full / ½ / ¼, and a separate Paused Resolution.
 * - **DaVinci Resolve** — Timeline Proxy Resolution ½ / ¼ (on the fly, no media files), and Performance Mode
 *   **Automatic by default**.
 *
 * Here: a setting `auto | full | half | quarter` (Resolve's default + Premiere's choice). Paused, seeking or stepping
 * ⇒ ALWAYS full: that is where a frame is judged, and it is the frame that will be exported. The reduction is
 * lossless in COMPOSITION — `renderTimelineFrame` lays out in fractions of the frame, so a ½ frame is the same picture
 * with fewer pixels (Premiere's known ½-res mask/effect drift cannot happen).
 *
 * **Automatic** (beyond Resolve): (1) never paint more pixels than the screen shows — the canvas's CSS height ×
 * `devicePixelRatio`; (2) measured, not guessed — the painter's time per frame is smoothed and the resolution drops
 * one step when it exceeds its share of the frame interval, and rises again only when the higher step is predicted
 * (cost ∝ pixels = scale²) to fit well under it — hysteresis, so it never flickers between two steps.
 *
 * @module lib/media/video-composer/playback-resolution
 */

/** The painting scales, finest first. */
export const PLAYBACK_SCALES = [1, 0.5, 0.25] as const;
export type PlaybackScale = (typeof PLAYBACK_SCALES)[number];

export const PLAYBACK_RESOLUTION_SETTINGS = ['auto', 'full', 'half', 'quarter'] as const;
export type PlaybackResolutionSetting = (typeof PLAYBACK_RESOLUTION_SETTINGS)[number];

const MANUAL_SCALE: Record<Exclude<PlaybackResolutionSetting, 'auto'>, PlaybackScale> = {
  full: 1,
  half: 0.5,
  quarter: 0.25,
};

/** Share of the frame interval painting may take before Automatic steps down (the rest: React, compositor, GC). */
export const PAINT_BUDGET_SHARE = 0.5;
/** Automatic steps back up only when the finer step is predicted under this share — the hysteresis band. */
export const PAINT_RECOVER_SHARE = 0.3;
/** Weight of a new paint-time sample in the smoothed average (exponential moving average). */
export const PAINT_SAMPLE_WEIGHT = 0.2;

/** Smoothed paint time: the first sample is taken as is, later ones blend in. */
export function smoothPaintMs(previous: number | null, sampleMs: number): number {
  return previous === null ? sampleMs : previous + PAINT_SAMPLE_WEIGHT * (sampleMs - previous);
}

/**
 * Automatic's next scale, from the smoothed paint time MEASURED at `scale`. Down one step when over budget; up one
 * step when the finer scale (cost ∝ scale²) is predicted under the recovery share; else unchanged.
 */
export function nextAutoScale(scale: PlaybackScale, paintMs: number, fps: number): PlaybackScale {
  const frameMs = 1000 / fps;
  const index = PLAYBACK_SCALES.indexOf(scale);
  if (paintMs > frameMs * PAINT_BUDGET_SHARE) return PLAYBACK_SCALES[Math.min(index + 1, PLAYBACK_SCALES.length - 1)];
  if (index === 0) return scale;
  const finer = PLAYBACK_SCALES[index - 1];
  const predictedMs = paintMs * (finer / scale) ** 2;
  return predictedMs < frameMs * PAINT_RECOVER_SHARE ? finer : scale;
}

/**
 * The coarsest scale that still gives the screen every pixel it can show: the canvas is shown `displayPx` device
 * pixels tall and holds `frameHeight` pixels. Unknown size (`0`) ⇒ full.
 */
export function displayScaleCap(frameHeight: number, displayPx: number): PlaybackScale {
  if (!(displayPx > 0) || !(frameHeight > 0)) return 1;
  const needed = displayPx / frameHeight;
  for (let i = PLAYBACK_SCALES.length - 1; i >= 0; i--) {
    if (PLAYBACK_SCALES[i] >= needed) return PLAYBACK_SCALES[i];
  }
  return 1;
}

export interface PlaybackScaleInput {
  readonly setting: PlaybackResolutionSetting;
  readonly playing: boolean;
  /** Automatic's measured step (`nextAutoScale`). */
  readonly autoScale: PlaybackScale;
  /** The screen's ceiling (`displayScaleCap`). */
  readonly displayCap: PlaybackScale;
}

/** The scale to paint the current frame with. Paused ⇒ always full. */
export function effectivePlaybackScale(input: PlaybackScaleInput): PlaybackScale {
  if (!input.playing) return 1;
  if (input.setting !== 'auto') return MANUAL_SCALE[input.setting];
  return Math.min(input.autoScale, input.displayCap) as PlaybackScale;
}
