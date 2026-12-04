/**
 * 🧪 useTimelineExport — η ζωή μιας εξαγωγής MP4 (ADR-957 §3.15)
 *
 * Καλύπτει ό,τι υπόσχεται το hook και δεν φαίνεται αλλού: πρόοδος ανά ακέραιο ποσοστό, λήψη με το σωστό όνομα,
 * ιδεμποτία (ποτέ δύο κωδικοποιητές), ακύρωση = κατάσταση και όχι σφάλμα, unmount ⇒ ακύρωση, κωδικοί σφάλματος.
 * Ο composer και ο κωδικοποιητής αντικαθίστανται — εδώ ελέγχεται η ενορχήστρωση, όχι η κωδικοποίηση.
 */

import { act, renderHook } from '@testing-library/react';

import type { TimelineAssets, VideoTimeline } from '@/lib/media/video-composer';

import { exportErrorCode, useTimelineExport } from '../useTimelineExport';

jest.mock('@/lib/telemetry', () => ({
  createModuleLogger: () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn(), debug: jest.fn() }),
}));

jest.mock('@/lib/exports/trigger-export-download', () => ({ triggerExportDownload: jest.fn() }));

jest.mock('@/lib/media/video-composer', () => {
  class TimelineCompositionError extends Error {
    constructor(readonly code: string) {
      super(code);
    }
  }
  return {
    composeTimelineVideo: jest.fn(),
    TimelineCompositionError,
    isTimelineCompositionError: (e: unknown) => e instanceof TimelineCompositionError,
  };
});

jest.mock('@/lib/media/video-encoding', () => {
  class VideoEncodingError extends Error {
    constructor(readonly code: string) {
      super(code);
    }
  }
  return { VideoEncodingError, isVideoEncodingError: (e: unknown) => e instanceof VideoEncodingError };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports -- πρόσβαση στα mocks του jest.mock
const composer = require('@/lib/media/video-composer') as {
  composeTimelineVideo: jest.Mock;
  TimelineCompositionError: new (code: string) => Error;
};
// eslint-disable-next-line @typescript-eslint/no-require-imports -- πρόσβαση στα mocks του jest.mock
const encoding = require('@/lib/media/video-encoding') as { VideoEncodingError: new (code: string) => Error };
// eslint-disable-next-line @typescript-eslint/no-require-imports -- πρόσβαση στα mocks του jest.mock
const download = require('@/lib/exports/trigger-export-download') as { triggerExportDownload: jest.Mock };

const TIMELINE = { chapters: [] } as unknown as VideoTimeline;
const ASSETS: TimelineAssets = new Map();
const INPUT = { timeline: TIMELINE, assets: ASSETS, fileName: 'reel.mp4' };

interface ComposeCall {
  readonly signal: AbortSignal;
  readonly onProgress: (completed: number, total: number) => void;
}

/** Ένα `composeTimelineVideo` που το τελειώνει το test· σέβεται το `signal` όπως ο κοινός κωδικοποιητής. */
function controllableCompose() {
  let resolve: (blob: Blob) => void = () => undefined;
  let call: ComposeCall | null = null;
  composer.composeTimelineVideo.mockImplementation((opts: ComposeCall) => {
    call = opts;
    return new Promise((res, rej) => {
      resolve = (blob) => res({ blob, codec: 'avc', bitrate: 1, frameCount: 1 });
      opts.signal.addEventListener('abort', () => rej(new DOMException('Render cancelled', 'AbortError')));
    });
  });
  return {
    get call(): ComposeCall {
      if (!call) throw new Error('compose was not called');
      return call;
    },
    finish: (blob: Blob) => resolve(blob),
  };
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('useTimelineExport', () => {
  it('reports progress by whole percent, downloads with the file name, ends in done', async () => {
    const compose = controllableCompose();
    const { result } = renderHook(() => useTimelineExport(INPUT));

    act(() => result.current.start());
    expect(result.current.state).toEqual({ status: 'exporting', percent: 0 });
    expect(result.current.exporting).toBe(true);

    act(() => compose.call.onProgress(1, 3));
    expect(result.current.state).toEqual({ status: 'exporting', percent: 33 });

    const blob = new Blob([new Uint8Array(42)], { type: 'video/mp4' });
    await act(async () => compose.finish(blob));

    expect(download.triggerExportDownload).toHaveBeenCalledWith({ blob, filename: 'reel.mp4' });
    expect(result.current.state).toEqual({ status: 'done', sizeBytes: 42 });
    expect(result.current.exporting).toBe(false);
  });

  it('ignores a second start while one export runs (never two encoders)', () => {
    controllableCompose();
    const { result } = renderHook(() => useTimelineExport(INPUT));
    act(() => result.current.start());
    act(() => result.current.start());
    expect(composer.composeTimelineVideo).toHaveBeenCalledTimes(1);
  });

  it('cancel ⇒ cancelled, not an error, and nothing is downloaded', async () => {
    const compose = controllableCompose();
    const { result } = renderHook(() => useTimelineExport(INPUT));
    act(() => result.current.start());
    await act(async () => result.current.cancel());

    expect(compose.call.signal.aborted).toBe(true);
    expect(result.current.state).toEqual({ status: 'cancelled' });
    expect(download.triggerExportDownload).not.toHaveBeenCalled();
  });

  it('can start again after a cancel', async () => {
    controllableCompose();
    const { result } = renderHook(() => useTimelineExport(INPUT));
    act(() => result.current.start());
    await act(async () => result.current.cancel());
    act(() => result.current.start());
    expect(composer.composeTimelineVideo).toHaveBeenCalledTimes(2);
    expect(result.current.state).toEqual({ status: 'exporting', percent: 0 });
  });

  it('unmount aborts the running encoder', () => {
    const compose = controllableCompose();
    const { result, unmount } = renderHook(() => useTimelineExport(INPUT));
    act(() => result.current.start());
    unmount();
    expect(compose.call.signal.aborted).toBe(true);
  });

  it('a failure ends in error with the translated code, never the raw message', async () => {
    composer.composeTimelineVideo.mockRejectedValue(new encoding.VideoEncodingError('no-encodable-codec'));
    const { result } = renderHook(() => useTimelineExport(INPUT));
    await act(async () => result.current.start());
    expect(result.current.state).toEqual({ status: 'error', code: 'no-encodable-codec' });
  });

  it('audio still mixing ⇒ audio-pending: no encoder, no silent video, no misleading missing-asset (§3.19)', async () => {
    composer.composeTimelineVideo.mockClear();
    const { result, rerender } = renderHook((pending: boolean) => useTimelineExport({ ...INPUT, audioPending: pending }), {
      initialProps: true,
    });
    await act(async () => result.current.start());
    expect(result.current.state).toEqual({ status: 'error', code: 'audio-pending' });
    expect(composer.composeTimelineVideo).not.toHaveBeenCalled();
    // The mix is ready ⇒ the same hook exports normally.
    controllableCompose();
    rerender(false);
    act(() => result.current.start());
    expect(result.current.state).toEqual({ status: 'exporting', percent: 0 });
    expect(composer.composeTimelineVideo).toHaveBeenCalledTimes(1);
  });
});

describe('exportErrorCode', () => {
  it('maps composer, encoder and unknown failures', () => {
    expect(exportErrorCode(new composer.TimelineCompositionError('missing-asset'))).toBe('missing-asset');
    expect(exportErrorCode(new encoding.VideoEncodingError('encoder-stalled'))).toBe('encoder-stalled');
    expect(exportErrorCode(new Error('Cannot call encode on a closed codec'))).toBe('unknown');
    expect(exportErrorCode('boom')).toBe('unknown');
  });
});
