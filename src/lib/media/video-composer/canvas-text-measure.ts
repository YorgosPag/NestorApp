/**
 * ADR-957 Δ20α · ADR-956 Δ13 — text width measured with the SAME font string the painter uses.
 *
 * Adapters that pack text before composing (e.g. the company video captions) must know in advance whether a line
 * fits; the painter drops lines that do not (`paintTextLayer`). Measuring with `timelineCanvasFont` on a 2D context
 * from the ONE canvas factory (`createFrameCanvas`) keeps the two decisions identical.
 *
 * @module lib/media/video-composer/canvas-text-measure
 */

import { createFrameCanvas } from './compose-timeline-video';
import { timelineCanvasFont } from './paint-layers';
import type { TimelineTextLayer } from './timeline-types';

/**
 * Width in pixels of `text` at `fontPx` / `fontWeight`. `fontFamily` absent ⇒ the family the measurer was bound to
 * (the timeline's); present ⇒ that family — what `resolveLayerFontFamily` answers for a layer (ADR-957 §3.26).
 */
export type TimelineTextMeasure = (
  text: string,
  fontPx: number,
  fontWeight: TimelineTextLayer['fontWeight'],
  fontFamily?: string,
) => number;

/** The context is only measured, never painted — one pixel is enough. */
const MEASURE_CANVAS_SIZE = 1;

/**
 * A measurer bound to `fontFamily` (the timeline's `fontFamily`). One context per measurer; the font is set only
 * when it changes. Throws `TimelineCompositionError('canvas-unavailable')` where no canvas exists (server).
 */
export function createCanvasTextMeasure(fontFamily: string): TimelineTextMeasure {
  const { ctx } = createFrameCanvas(MEASURE_CANVAS_SIZE, MEASURE_CANVAS_SIZE);
  let current = '';
  return (text, fontPx, fontWeight, family = fontFamily) => {
    const font = timelineCanvasFont(fontWeight, fontPx, family);
    if (font !== current) {
      ctx.font = font;
      current = font;
    }
    return ctx.measureText(text).width;
  };
}
