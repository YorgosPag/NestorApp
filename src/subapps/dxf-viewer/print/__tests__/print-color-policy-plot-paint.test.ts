/**
 * ADR-922 §3.15 B0 — `plotPaint`: ANY CSS colour as it lands on paper (the ONE rule the canvas print pass and the
 * server raster share). The bug it closes: `applyPlotColor` reads `#hex` only, so an `rgba(…)` body tint came out
 * solid opaque black.
 */
import { applyPlotColor, plotPaint, type PrintColorPolicy } from '../../config/print-color-policy';

const colour: PrintColorPolicy = { style: 'colour', dpi: 96 };
const monochrome: PrintColorPolicy = { style: 'monochrome', dpi: 96 };

describe('plotPaint — translucent body tint (rgba)', () => {
  it('keeps the colour AND the source opacity under `colour` (never opaque black)', () => {
    const paint = plotPaint('rgba(200, 80, 40, 0.2)', colour, 'tint');
    expect(paint).toEqual({ hex: '#c85028', alpha: 0.2 });
  });

  it('is the SAME colour applyPlotColor gives the opaque hex — one rule, not a second palette', () => {
    for (const policy of [colour, monochrome]) {
      const paint = plotPaint('rgba(200, 80, 40, 0.2)', policy, 'tint');
      expect(paint.hex).toBe(applyPlotColor('#c85028', null, policy, 'tint'));
      expect(paint.alpha).toBe(0.2);
    }
  });

  it('greys a tint under `monochrome` instead of blackening it (Revit «Black Lines»)', () => {
    expect(plotPaint('rgba(200, 80, 40, 0.2)', monochrome, 'tint').hex).not.toBe('#000000');
  });

  it('keeps the opacity for the `fill` role too', () => {
    expect(plotPaint('rgba(237, 237, 237, 0.5)', colour, 'fill')).toEqual({ hex: '#ededed', alpha: 0.5 });
  });
});

describe('plotPaint — ink (lines)', () => {
  it('drops the opacity and prints the full colour (ADR-909 Γ2.2)', () => {
    const paint = plotPaint('rgba(139, 94, 52, 0.55)', colour);
    expect(paint).toEqual({ hex: applyPlotColor('#8b5e34', null, colour), alpha: 1 });
  });

  it('turns translucent white ink into black ink', () => {
    expect(plotPaint('rgba(255, 255, 255, 0.4)', colour)).toEqual({ hex: '#000000', alpha: 1 });
  });

  it('passes plain hex through applyPlotColor unchanged', () => {
    expect(plotPaint('#1a73e8', colour)).toEqual({ hex: applyPlotColor('#1a73e8', null, colour), alpha: 1 });
  });
});

describe('plotPaint — neutral / unknown colour', () => {
  it('null ⇒ the neutral ink, opaque', () => {
    expect(plotPaint(null, colour, 'tint')).toEqual({ hex: '#000000', alpha: 1 });
  });

  it('unparseable ⇒ the neutral ink, opaque', () => {
    expect(plotPaint('var(--canvas-ink)', colour, 'tint')).toEqual({ hex: '#000000', alpha: 1 });
  });
});
