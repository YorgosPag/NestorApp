import { layerAppearanceAt, layerWindow } from '../layer-animation';
import type { TimelineRectLayer } from '../timeline-types';

const base: TimelineRectLayer = { id: 'r', kind: 'rect', fill: '#fff', box: { x: 0, y: 0, w: 1, h: 1 } };

describe('layer animation (ADR-957 Φ2 · Μ4)', () => {
  it('without transitions the layer is at rest for its whole window', () => {
    expect(layerAppearanceAt(base, 0, 4)).toEqual({ opacity: 1, dx: 0, dy: 0, scale: 1 });
    expect(layerAppearanceAt(base, 4, 4)).toEqual({ opacity: 1, dx: 0, dy: 0, scale: 1 });
  });

  it('is hidden outside [startSec, endSec]', () => {
    const layer = { ...base, startSec: 1, endSec: 2 };
    expect(layerWindow(layer, 4)).toEqual({ start: 1, end: 2 });
    expect(layerAppearanceAt(layer, 0.5, 4)).toBeNull();
    expect(layerAppearanceAt(layer, 2.5, 4)).toBeNull();
  });

  it('endSec is clamped to the scene', () => {
    expect(layerWindow({ ...base, endSec: 9 }, 4)).toEqual({ start: 0, end: 4 });
  });

  it('fade in: 0 at start, rest after its duration (linear for exactness)', () => {
    const layer = { ...base, enter: { kind: 'fade' as const, durationSec: 1, easing: 'linear' as const } };
    expect(layerAppearanceAt(layer, 0, 4)?.opacity).toBe(0);
    expect(layerAppearanceAt(layer, 0.5, 4)?.opacity).toBeCloseTo(0.5);
    expect(layerAppearanceAt(layer, 1, 4)).toEqual({ opacity: 1, dx: 0, dy: 0, scale: 1 });
  });

  it('slide-up starts below and arrives; exit mirrors at the end', () => {
    const layer = {
      ...base,
      enter: { kind: 'slide-up' as const, durationSec: 1, easing: 'linear' as const },
      exit: { kind: 'fade' as const, durationSec: 1, easing: 'linear' as const },
    };
    expect(layerAppearanceAt(layer, 0, 4)?.dy).toBeGreaterThan(0);
    expect(layerAppearanceAt(layer, 3.5, 4)?.opacity).toBeCloseTo(0.5);
    expect(layerAppearanceAt(layer, 4, 4)?.opacity).toBe(0);
  });

  it('overlapping entry and exit: the less visible one wins (no jump to fully visible)', () => {
    const layer = {
      ...base,
      enter: { kind: 'fade' as const, durationSec: 2, easing: 'linear' as const },
      exit: { kind: 'fade' as const, durationSec: 2, easing: 'linear' as const },
    };
    expect(layerAppearanceAt(layer, 1, 2)?.opacity).toBeCloseTo(0.5);
    expect(layerAppearanceAt(layer, 1.5, 2)?.opacity).toBeCloseTo(0.25);
  });

  it('zero-length transition ⇒ instantly at rest', () => {
    const layer = { ...base, enter: { kind: 'scale' as const, durationSec: 0 } };
    expect(layerAppearanceAt(layer, 0, 4)).toEqual({ opacity: 1, dx: 0, dy: 0, scale: 1 });
  });
});
