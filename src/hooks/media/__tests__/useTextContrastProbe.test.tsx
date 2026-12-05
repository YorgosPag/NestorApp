/**
 * ADR-957 §3.18 — the editor measures the contrast of every text layer with THE offscreen painter: one measurement per
 * layer, the text colour resolved by the canvas itself, a stale or failed run never reaching the preflight.
 */

import { act, renderHook } from '@testing-library/react';

import {
  createFrameCanvas,
  sampleTimelineFrame,
  type TimelineAssets,
  type TimelineTextLayer,
  type VideoTimeline,
} from '@/lib/media/video-composer';
import { chapter, scene, timeline } from '@/lib/media/video-composer/__tests__/timeline-fixtures';

import { useTextContrastProbe } from '../useTextContrastProbe';

jest.mock('@/lib/async-utils', () => ({ ...jest.requireActual('@/lib/async-utils'), sleep: () => Promise.resolve() }));
jest.mock('@/lib/media/video-composer', () => ({
  ...jest.requireActual('@/lib/media/video-composer'),
  createFrameCanvas: jest.fn(),
  sampleTimelineFrame: jest.fn(),
}));

const sample = jest.mocked(sampleTimelineFrame);
const frameCanvas = jest.mocked(createFrameCanvas);

/** A 4×4 sample of one grey level. */
function grey(level: number) {
  return { rgba: new Uint8ClampedArray(Array.from({ length: 16 }, () => [level, level, level, 255]).flat()), width: 4, height: 4 };
}

/** The 1×1 canvas that resolves a CSS colour: answers `rgba` whatever was filled. */
function inkCanvas(rgba: readonly number[]) {
  const ctx = { fillStyle: '', clearRect: jest.fn(), fillRect: jest.fn(), getImageData: () => ({ data: Uint8ClampedArray.from(rgba) }) };
  return { canvas: {}, ctx } as unknown as ReturnType<typeof createFrameCanvas>;
}

const text = (id: string): TimelineTextLayer => ({
  id, kind: 'text', text: 'Θέα', box: { x: 0, y: 0, w: 1, h: 1 }, fontSize: 0.03, fontWeight: 400, color: '#fff',
  align: 'center', verticalAlign: 'middle',
});

const assets: TimelineAssets = new Map();
const one = timeline([chapter('a', [scene('s', 2, [text('a')])])]);
const other = timeline([chapter('a', [scene('s', 2, [text('b')])])]);

beforeEach(() => {
  sample.mockReset();
  frameCanvas.mockReset();
  frameCanvas.mockReturnValue(inkCanvas([255, 255, 255, 255]));
});

describe('useTextContrastProbe', () => {
  it('one measurement per text layer, judged on the background the painter returns', async () => {
    sample.mockReturnValue(grey(250));
    const { result } = renderHook(() => useTextContrastProbe(one, assets));
    expect(result.current).toBeUndefined();
    await act(async () => undefined);
    expect(result.current).toEqual([
      expect.objectContaining({ sceneId: 's', layerId: 'a', atSec: 1, limit: 4.5, ratio: expect.any(Number) }),
    ]);
    expect(result.current?.[0].ratio).toBeLessThan(1.1);
  });

  it('the text alpha the canvas resolves counts: 0,82 white reads worse than opaque white', async () => {
    sample.mockReturnValue(grey(110));
    const { result: opaque } = renderHook(() => useTextContrastProbe(one, assets));
    await act(async () => undefined);
    frameCanvas.mockReturnValue(inkCanvas([255, 255, 255, 209]));
    const { result: translucent } = renderHook(() => useTextContrastProbe(one, assets));
    await act(async () => undefined);
    expect(translucent.current?.[0].ratio).toBeLessThan(opaque.current?.[0].ratio ?? 0);
  });

  it('drops the run of a timeline that changed before it finished', async () => {
    sample.mockReturnValue(grey(30));
    const { result, rerender } = renderHook(({ tl }: { tl: VideoTimeline }) => useTextContrastProbe(tl, assets), {
      initialProps: { tl: one },
    });
    rerender({ tl: other });
    await act(async () => undefined);
    expect(result.current?.map((m) => m.layerId)).toEqual(['b']);
  });

  it('a failed run is «not judged» (undefined), never a finding', async () => {
    sample.mockImplementation(() => {
      throw new Error('canvas-unavailable');
    });
    const { result } = renderHook(() => useTextContrastProbe(one, assets));
    await act(async () => undefined);
    expect(result.current).toBeUndefined();
  });
});
