/**
 * ADR-961 Ρ8 · ADR-957 Δ20α — measuring and painting use the ONE font string (`timelineCanvasFont`).
 */

import type { TimelineCanvasContext, TimelineTextLayer } from '../timeline-types';

/** Context whose width depends on the font in effect — a measurer with a different font gives a different number. */
function fontAwareContext(): { ctx: TimelineCanvasContext; fontsSet: string[] } {
  const fontsSet: string[] = [];
  let font = '';
  const target = {
    get font() { return font; },
    set font(value: string) { font = value; fontsSet.push(value); },
    fillStyle: '', textAlign: 'left', textBaseline: 'alphabetic',
    measureText: (text: string) => ({ width: text.length * font.length }),
    fillText: () => undefined,
  };
  return { ctx: target as unknown as TimelineCanvasContext, fontsSet };
}

const mockCanvas: { current: ReturnType<typeof fontAwareContext> | null } = { current: null };

jest.mock('../compose-timeline-video', () => ({
  createFrameCanvas: () => {
    mockCanvas.current = fontAwareContext();
    return { canvas: {}, ctx: mockCanvas.current.ctx };
  },
}));

import { createCanvasTextMeasure } from '../canvas-text-measure';
import { paintTextLayer, timelineCanvasFont } from '../paint-layers';

const FAMILY = 'system-ui, sans-serif';

const layer: TimelineTextLayer = {
  id: 't', kind: 'text', text: 'Καλημέρα', fontSize: 0.05, fontWeight: 700, color: '#fff',
  align: 'start', verticalAlign: 'top', box: { x: 0, y: 0, w: 1, h: 1 },
};

describe('timelineCanvasFont', () => {
  it('is the CSS font shorthand: weight, size in px, family', () => {
    expect(timelineCanvasFont(600, 48, FAMILY)).toBe('600 48px system-ui, sans-serif');
  });

  it('is exactly the font the painter sets on the canvas', () => {
    const { ctx, fontsSet } = fontAwareContext();
    paintTextLayer(ctx, layer, { x: 0, y: 0, w: 1000, h: 1000 }, 2000, FAMILY);
    expect(fontsSet).toEqual([timelineCanvasFont(700, 0.05 * 2000, FAMILY)]);
  });
});

describe('createCanvasTextMeasure', () => {
  it('measures with the painter font for the requested size and weight', () => {
    const measure = createCanvasTextMeasure(FAMILY);
    const font = timelineCanvasFont(400, 30, FAMILY);
    expect(measure('abc', 30, 400)).toBe(3 * font.length);
    expect(mockCanvas.current?.fontsSet).toEqual([font]);
  });

  it('sets the font only when it changes', () => {
    const measure = createCanvasTextMeasure(FAMILY);
    measure('a', 30, 400);
    measure('bb', 30, 400);
    measure('c', 40, 700);
    measure('d', 40, 700);
    expect(mockCanvas.current?.fontsSet).toEqual([
      timelineCanvasFont(400, 30, FAMILY),
      timelineCanvasFont(700, 40, FAMILY),
    ]);
  });
});
