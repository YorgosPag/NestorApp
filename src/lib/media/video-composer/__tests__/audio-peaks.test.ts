/**
 * ADR-957 §3.19 — the waveform's peak pyramid: built from the SAME samples the mix plays, read per column of a clip
 * (offset · loop · end of source). Absolute values from hand-built signals — never from the function under test.
 */

import {
  buildPeakPyramid,
  levelFor,
  PEAK_BASE_SAMPLES,
  peakPyramidOf,
  peaksForClip,
  type PeakSource,
} from '../audio';

const RATE = PEAK_BASE_SAMPLES; // one base peak per second ⇒ seconds and peak indices coincide

/** `seconds` seconds of a signal whose second `k` swings between -amp(k) and +amp(k). */
function steps(amps: readonly number[]): Float32Array {
  const data = new Float32Array(amps.length * RATE);
  amps.forEach((amp, k) => {
    for (let i = 0; i < RATE; i++) data[k * RATE + i] = i % 2 === 0 ? amp : -amp;
  });
  return data;
}

const rounded = (values: Float32Array) => Array.from(values, (v) => Math.round(v * 100) / 100);

describe('buildPeakPyramid', () => {
  it('keeps min/max of every base block across ALL channels', () => {
    const left = steps([0.1, 0.5, 0.2]);
    const right = steps([0.3, 0.1, 0.9]);
    const [base] = buildPeakPyramid([left, right], RATE, left.length).levels;
    expect(base.samplesPerPeak).toBe(256);
    expect(rounded(base.max)).toEqual([0.3, 0.5, 0.9]);
    expect(rounded(base.min)).toEqual([-0.3, -0.5, -0.9]);
  });

  it('halves each level down to ONE peak, which holds the loudest sample of the track', () => {
    const data = steps([0.1, 0.2, 0.8, 0.3, 0.4]);
    const { levels } = buildPeakPyramid([data], RATE, data.length);
    expect(levels.map((level) => level.min.length)).toEqual([5, 3, 2, 1]);
    expect(levels.map((level) => level.samplesPerPeak)).toEqual([256, 512, 1024, 2048]);
    expect(rounded(levels[1].max)).toEqual([0.2, 0.8, 0.4]);
    expect(rounded(levels[3].max)).toEqual([0.8]);
  });

  it('a partial last block counts only the samples that exist', () => {
    const data = new Float32Array(RATE + 10).fill(0);
    data[RATE + 9] = 0.7;
    const [base] = buildPeakPyramid([data], RATE, data.length).levels;
    expect(rounded(base.max)).toEqual([0, 0.7]);
  });
});

describe('levelFor', () => {
  const data = steps(new Array(16).fill(0.5));
  const pyramid = buildPeakPyramid([data], RATE, data.length);

  it('picks the coarsest level still at least as fine as one column', () => {
    expect(levelFor(pyramid, 100).samplesPerPeak).toBe(256);
    expect(levelFor(pyramid, 600).samplesPerPeak).toBe(512);
    expect(levelFor(pyramid, 1024).samplesPerPeak).toBe(1024);
    expect(levelFor(pyramid, 1e9).samplesPerPeak).toBe(256 * 16);
  });
});

describe('peaksForClip', () => {
  const data = steps([0.1, 0.2, 0.3, 0.4]);
  const pyramid = buildPeakPyramid([data], RATE, data.length);

  it('reads the slice of the source a trimmed clip plays (offsetSec)', () => {
    const peaks = peaksForClip(pyramid, { offsetSec: 1, durationSec: 2, loop: false }, 2);
    expect(rounded(peaks.max)).toEqual([0.2, 0.3]);
  });

  it('a looping clip wraps to the start of its source', () => {
    const peaks = peaksForClip(pyramid, { offsetSec: 2, durationSec: 4, loop: true }, 4);
    expect(rounded(peaks.max)).toEqual([0.3, 0.4, 0.1, 0.2]);
  });

  it('past the end of a non-looping source the column is silent', () => {
    const peaks = peaksForClip(pyramid, { offsetSec: 3, durationSec: 3, loop: false }, 3);
    expect(rounded(peaks.max)).toEqual([0.4, 0, 0]);
  });

  it('a column wider than a block keeps the loudest block it covers — even one it starts in the middle of', () => {
    const peaks = peaksForClip(pyramid, { offsetSec: 0.5, durationSec: 3, loop: false }, 2);
    expect(rounded(peaks.max)).toEqual([0.2, 0.4]);
    // A column exactly one block wide, starting mid-block, straddles TWO blocks — stepping from its start would miss one.
    const straddling = peaksForClip(pyramid, { offsetSec: 0.5, durationSec: 2, loop: false }, 2);
    expect(rounded(straddling.max)).toEqual([0.2, 0.3]);
  });

  it('no columns, no length or an empty source ⇒ nothing (or silence)', () => {
    expect(peaksForClip(pyramid, { offsetSec: 0, durationSec: 1, loop: false }, 0).max.length).toBe(0);
    expect(rounded(peaksForClip(pyramid, { offsetSec: 0, durationSec: 0, loop: false }, 2).max)).toEqual([0, 0]);
    const empty = buildPeakPyramid([new Float32Array(0)], RATE, 0);
    expect(rounded(peaksForClip(empty, { offsetSec: 0, durationSec: 1, loop: true }, 2).max)).toEqual([0, 0]);
  });
});

describe('peakPyramidOf', () => {
  it('builds once per decoded buffer, from the buffer it is given', () => {
    const data = steps([0.6]);
    const getChannelData = jest.fn(() => data);
    const buffer: PeakSource = { numberOfChannels: 1, sampleRate: RATE, length: data.length, getChannelData };
    const first = peakPyramidOf(buffer);
    expect(peakPyramidOf(buffer)).toBe(first);
    expect(getChannelData).toHaveBeenCalledTimes(1);
    expect(rounded(first.levels[0].max)).toEqual([0.6]);
  });
});
