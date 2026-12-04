/**
 * ADR-957 §3.18 — the editor knows the codec of the export BEFORE the export: the same probe, asked once per
 * geometry, a stale or failed answer never reaching the preflight.
 */

import { act, renderHook } from '@testing-library/react';

import { timelineCodecProbe, type VideoTimeline } from '@/lib/media/video-composer';
import { detectEncodableVideoCodec, type EncodableVideoCodec } from '@/lib/media/video-encoding';
import { chapter, scene, timeline } from '@/lib/media/video-composer/__tests__/timeline-fixtures';

import { useEncodableVideoCodec } from '../useEncodableVideoCodec';

jest.mock('@/lib/media/video-encoding', () => ({
  ...jest.requireActual('@/lib/media/video-encoding'),
  detectEncodableVideoCodec: jest.fn(),
}));

const detect = jest.mocked(detectEncodableVideoCodec);

function deferred() {
  let resolve: (codec: EncodableVideoCodec) => void = () => undefined;
  let reject: (error: Error) => void = () => undefined;
  const promise = new Promise<EncodableVideoCodec>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const reel = timeline([chapter('a', [scene('s', 2, [])])]);
const reelEdited = timeline([chapter('a', [scene('s', 3, [])])]);
const long = timeline([chapter('a', [scene('s', 2, [])])], 'long');

beforeEach(() => detect.mockReset());

describe('useEncodableVideoCodec', () => {
  it('asks with the export probe and returns the codec once detected', async () => {
    const answer = deferred();
    detect.mockReturnValue(answer.promise);
    const { result } = renderHook(() => useEncodableVideoCodec(reel));
    expect(result.current).toBeUndefined();
    expect(detect).toHaveBeenCalledWith(timelineCodecProbe(reel));
    await act(async () => answer.resolve('vp9'));
    expect(result.current).toBe('vp9');
  });

  it('an edit that keeps the geometry asks nothing again', async () => {
    detect.mockResolvedValue('avc');
    const { result, rerender } = renderHook(({ tl }: { tl: VideoTimeline }) => useEncodableVideoCodec(tl), {
      initialProps: { tl: reel },
    });
    await act(async () => undefined);
    rerender({ tl: reelEdited });
    await act(async () => undefined);
    expect(detect).toHaveBeenCalledTimes(1);
    expect(result.current).toBe('avc');
  });

  it('a failed detection is «not judged» (undefined), never a codec', async () => {
    detect.mockRejectedValue(new Error('webcodecs-unavailable'));
    const { result } = renderHook(() => useEncodableVideoCodec(reel));
    await act(async () => undefined);
    expect(result.current).toBeUndefined();
  });

  it('drops the answer of a geometry that changed before it arrived', async () => {
    const first = deferred();
    const second = deferred();
    detect.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const { result, rerender } = renderHook(({ tl }: { tl: VideoTimeline }) => useEncodableVideoCodec(tl), {
      initialProps: { tl: reel },
    });
    rerender({ tl: long });
    await act(async () => first.resolve('vp9'));
    expect(result.current).toBeUndefined();
    await act(async () => second.resolve('avc'));
    expect(result.current).toBe('avc');
  });

  it('after a geometry change, the previous geometry\'s codec is not shown while the new one is asked', async () => {
    const second = deferred();
    detect.mockResolvedValueOnce('vp9').mockReturnValueOnce(second.promise);
    const { result, rerender } = renderHook(({ tl }: { tl: VideoTimeline }) => useEncodableVideoCodec(tl), {
      initialProps: { tl: reel },
    });
    await act(async () => undefined);
    expect(result.current).toBe('vp9');
    rerender({ tl: long });
    expect(result.current).toBeUndefined();
    await act(async () => second.resolve('avc'));
    expect(result.current).toBe('avc');
  });

  it('an unmount before the answer leaves nothing behind', async () => {
    const answer = deferred();
    detect.mockReturnValue(answer.promise);
    const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const { unmount } = renderHook(() => useEncodableVideoCodec(reel));
    unmount();
    await act(async () => answer.resolve('avc'));
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });
});
