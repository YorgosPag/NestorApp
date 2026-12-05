/**
 * ADR-957 §3.19 Σ3 step 3 — the waveform's arithmetic: what the SVG draws for silence, a fade, ducking and a loop.
 * Absolute values from hand-built peaks and curves — never from the function under test.
 */

import { columnGains, duckShades, heardLine, loopSeams, waveformPath } from '../audio/waveform-path';

const peaks = (max: readonly number[], min: readonly number[]) => ({
  max: Float32Array.from(max),
  min: Float32Array.from(min),
});

describe('columnGains', () => {
  const flat = [{ timeSec: 0, gain: 1 }];

  it('reads the clip envelope at each column CENTRE, on the video clock', () => {
    // Fade-in 10 → 14 s; 4 columns of 1 s ⇒ centres 10.5, 11.5, 12.5, 13.5.
    const source = { whenSec: 10, durationSec: 4, envelope: [{ timeSec: 10, gain: 0 }, { timeSec: 14, gain: 1 }] };
    expect(Array.from(columnGains(source, [], 4))).toEqual([0.125, 0.375, 0.625, 0.875]);
  });

  it('multiplies by the music bus (ducking), not adds', () => {
    const source = { whenSec: 0, durationSec: 2, envelope: [{ timeSec: 0, gain: 0.5 }] };
    const bus = [{ timeSec: 0, gain: 1 }, { timeSec: 1, gain: 1 }, { timeSec: 1, gain: 0.25 }];
    expect(Array.from(columnGains(source, bus, 2))).toEqual([0.5, 0.125]);
  });

  it('clamps a level above 0 dB to full scale', () => {
    const source = { whenSec: 0, durationSec: 1, envelope: [{ timeSec: 0, gain: 2 }] };
    expect(Array.from(columnGains(source, flat, 1))).toEqual([1]);
  });

  it('is empty for no columns or an empty clip', () => {
    expect(columnGains({ whenSec: 0, durationSec: 1, envelope: flat }, flat, 0)).toHaveLength(0);
    expect(Array.from(columnGains({ whenSec: 0, durationSec: 0, envelope: flat }, flat, 3))).toEqual([0, 0, 0]);
  });
});

describe('waveformPath', () => {
  it('silence is a flat closed outline on the centre line', () => {
    expect(waveformPath(peaks([0, 0], [0, 0]), Float32Array.from([1, 1]))).toBe('M0.5 1L1.5 1L1.5 1L0.5 1Z');
  });

  it('top edge left→right from max, bottom edge right→left from min, scaled by the gain', () => {
    const path = waveformPath(peaks([1, 0.5], [-0.5, -1]), Float32Array.from([1, 0.5]));
    // top: (0.5, 1−1) (1.5, 1−0.25) · bottom reversed: (1.5, 1+0.5) (0.5, 1+0.5)
    expect(path).toBe('M0.5 0L1.5 0.75L1.5 1.5L0.5 1.5Z');
  });

  it('a fade makes the outline smaller, never larger', () => {
    expect(waveformPath(peaks([1], [-1]), Float32Array.from([0]))).toBe('M0.5 1L0.5 1Z');
  });

  it('keeps 3 decimals', () => {
    expect(waveformPath(peaks([1 / 3], [0]), Float32Array.from([1]))).toBe('M0.5 0.667L0.5 1Z');
  });

  it('is empty for no columns', () => {
    expect(waveformPath(peaks([], []), new Float32Array(0))).toBe('');
  });
});

describe('heardLine', () => {
  it('full gain at the top (y 0), silence at the bottom (y 2)', () => {
    expect(heardLine(Float32Array.from([1, 0.5, 0]))).toBe('0.5,0 1.5,1 2.5,2');
  });
});

describe('duckShades', () => {
  const clip = { whenSec: 10, durationSec: 10 };

  it('clips each voice window to the clip and gives fractions of it', () => {
    const shades = duckShades([{ start: 5, end: 12 }, { start: 15, end: 16 }, { start: 19, end: 30 }], clip);
    expect(shades).toEqual([
      { start: 0, width: 0.2 },
      { start: 0.5, width: 0.1 },
      { start: 0.9, width: 0.1 },
    ]);
  });

  it('drops windows outside the clip and touching its edge', () => {
    expect(duckShades([{ start: 0, end: 10 }, { start: 20, end: 25 }], clip)).toEqual([]);
  });
});

describe('loopSeams', () => {
  it('one seam per wrap, strictly inside the clip, counted from the trimmed start', () => {
    // Source 4 s, clip starts 1 s into it, plays 10 s ⇒ wraps at clip time 3 and 7 (11 would be past the end).
    expect(loopSeams({ offsetSec: 1, durationSec: 10, loop: true }, 4)).toEqual([0.3, 0.7]);
  });

  it('no seam at the very start when the offset is a whole source length', () => {
    expect(loopSeams({ offsetSec: 4, durationSec: 8, loop: true }, 4)).toEqual([0.5]);
  });

  it('none when the clip does not loop', () => {
    expect(loopSeams({ offsetSec: 0, durationSec: 10, loop: false }, 4)).toEqual([]);
  });
});
