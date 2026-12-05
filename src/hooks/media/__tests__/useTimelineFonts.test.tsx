/**
 * ADR-957 §3.27 — the fonts of a timeline for the preview: a report belongs to ITS key (never a stale «loaded»), a
 * changed key aborts the old load, `version` grows on every finished load (the painter's repaint key).
 */
import { act, renderHook } from '@testing-library/react';

import type { TimelineFontReport, VideoTimeline } from '@/lib/media/video-composer';

const loads: { signal: AbortSignal; resolve: (report: TimelineFontReport) => void }[] = [];

jest.mock('@/lib/media/video-composer', () => ({
  collectTimelineFontRequests: (timeline: { readonly requests: readonly unknown[] }) => timeline.requests,
  loadTimelineFonts: (_timeline: unknown, signal: AbortSignal) =>
    new Promise<TimelineFontReport>((resolve, reject) => {
      loads.push({ signal, resolve });
      signal.addEventListener('abort', () => reject(new Error('aborted')));
    }),
}));

import { timelineFontsKey, useTimelineFonts } from '../useTimelineFonts';

const REPORT = { missing: [] } as unknown as TimelineFontReport;
const tl = (text: string) =>
  ({ requests: text ? [{ fontId: 'roboto', fontWeight: 400, text }] : [] }) as unknown as VideoTimeline;

beforeEach(() => {
  loads.length = 0;
});

describe('useTimelineFonts', () => {
  it('nothing to load ⇒ empty key, no load, no report', () => {
    expect(timelineFontsKey(tl(''))).toBe('');
    const { result } = renderHook(() => useTimelineFonts(tl('')));
    expect(loads).toHaveLength(0);
    expect(result.current).toEqual({ report: undefined, version: 0 });
  });

  it('a finished load gives the report of its key and bumps version', async () => {
    const { result } = renderHook(() => useTimelineFonts(tl('α')));
    expect(result.current.report).toBeUndefined();
    await act(async () => loads[0].resolve(REPORT));
    expect(result.current).toEqual({ report: REPORT, version: 1 });
  });

  it('a changed key aborts the old load and hides the old report in the SAME render', async () => {
    const { result, rerender } = renderHook(({ text }) => useTimelineFonts(tl(text)), { initialProps: { text: 'α' } });
    await act(async () => loads[0].resolve(REPORT));
    rerender({ text: 'αβ' });
    expect(result.current.report).toBeUndefined();
    expect(loads).toHaveLength(2);
  });

  it('a pending load is aborted when the key changes', () => {
    const { rerender } = renderHook(({ text }) => useTimelineFonts(tl(text)), { initialProps: { text: 'α' } });
    rerender({ text: 'β' });
    expect(loads[0].signal.aborted).toBe(true);
  });

  it('the same requests (a moved box) ⇒ the same key, no reload', () => {
    const { rerender } = renderHook(({ t }) => useTimelineFonts(t), { initialProps: { t: tl('α') } });
    rerender({ t: tl('α') });
    expect(loads).toHaveLength(1);
  });
});
