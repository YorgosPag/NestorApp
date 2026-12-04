/**
 * ADR-957 §3.17 — playback resolution: full when paused, measured Automatic with hysteresis, never more pixels than
 * the screen shows.
 */

import {
  displayScaleCap,
  effectivePlaybackScale,
  nextAutoScale,
  PAINT_BUDGET_SHARE,
  smoothPaintMs,
} from '../playback-resolution';

const FPS = 30;
const FRAME_MS = 1000 / FPS;

describe('effectivePlaybackScale', () => {
  it('paused is ALWAYS full, whatever the setting', () => {
    for (const setting of ['auto', 'full', 'half', 'quarter'] as const) {
      expect(effectivePlaybackScale({ setting, playing: false, autoScale: 0.25, displayCap: 0.25 })).toBe(1);
    }
  });

  it('manual settings while playing', () => {
    const base = { playing: true, autoScale: 1, displayCap: 1 } as const;
    expect(effectivePlaybackScale({ ...base, setting: 'full' })).toBe(1);
    expect(effectivePlaybackScale({ ...base, setting: 'half' })).toBe(0.5);
    expect(effectivePlaybackScale({ ...base, setting: 'quarter' })).toBe(0.25);
  });

  it('automatic takes the coarser of the measured step and the screen cap', () => {
    expect(effectivePlaybackScale({ setting: 'auto', playing: true, autoScale: 1, displayCap: 0.5 })).toBe(0.5);
    expect(effectivePlaybackScale({ setting: 'auto', playing: true, autoScale: 0.25, displayCap: 1 })).toBe(0.25);
  });
});

describe('nextAutoScale', () => {
  it('steps down one step when painting exceeds its budget, never below ¼', () => {
    const slow = FRAME_MS * PAINT_BUDGET_SHARE + 1;
    expect(nextAutoScale(1, slow, FPS)).toBe(0.5);
    expect(nextAutoScale(0.5, slow, FPS)).toBe(0.25);
    expect(nextAutoScale(0.25, slow, FPS)).toBe(0.25);
  });

  it('hysteresis: steps up only when the finer step is predicted well under budget', () => {
    // At ½, 3 ms ⇒ predicted 12 ms at full: over 30% of 33.3 ms (10 ms) ⇒ stays.
    expect(nextAutoScale(0.5, 3, FPS)).toBe(0.5);
    // At ½, 2 ms ⇒ predicted 8 ms at full: under 10 ms ⇒ up.
    expect(nextAutoScale(0.5, 2, FPS)).toBe(1);
    // Between the bands it never flips: at full, 12 ms is under the 16.7 ms budget ⇒ stays full.
    expect(nextAutoScale(1, 12, FPS)).toBe(1);
  });
});

describe('displayScaleCap', () => {
  it('the coarsest step that still fills every screen pixel', () => {
    expect(displayScaleCap(1920, 1920)).toBe(1);
    expect(displayScaleCap(1920, 1400)).toBe(1);
    expect(displayScaleCap(1920, 900)).toBe(0.5);
    expect(displayScaleCap(1920, 400)).toBe(0.25);
  });

  it('unknown size ⇒ full', () => {
    expect(displayScaleCap(1920, 0)).toBe(1);
    expect(displayScaleCap(0, 500)).toBe(1);
  });
});

describe('smoothPaintMs', () => {
  it('takes the first sample as is, then blends', () => {
    expect(smoothPaintMs(null, 10)).toBe(10);
    expect(smoothPaintMs(10, 20)).toBeCloseTo(12);
  });
});
