/**
 * ⚓ Φ1-Β Βήμα 5 — οι μικρογραφίες των προτύπων Reel (`useReelTemplatePreviews`).
 * - Ο ΕΝΑΣ ζωγράφος (`renderCoverFrame`) σε `COVER_THUMB_EDGE`, στο υποψήφιο καρέ της 1ης σκηνής.
 * - Πρώτα οι γραμματοσειρές του προτύπου, ΜΕΤΑ ο builder: μέτρηση με γραμματοσειρά που δεν έφτασε = ψεύτικη μικρογραφία.
 * - Αποτυχία ενός προτύπου ⇒ μόνο αυτό `failed`.
 * - Ίδιες είσοδοι ⇒ καμία νέα απόδοση: το επιλεγμένο πρότυπο δεν είναι είσοδος.
 * - Αλλαγή εισόδων / unmount ⇒ ανάκληση URL και ακύρωση· κανένα `setState` μετά το unmount.
 */

import { renderHook, waitFor } from '@testing-library/react';

import { COVER_THUMB_EDGE } from '@/hooks/media/use-object-urls';
import type { TimelineAssets, VideoTimeline } from '@/lib/media/video-composer';
import type { ReelTemplateId } from '../reel-templates';
import { useReelTemplatePreviews, type ReelTemplatePreviewsInput } from '../useReelTemplatePreviews';

const events: string[] = [];
const pendingFonts: Array<() => void> = [];
let holdFonts = false;
let failing: ReelTemplateId | null = null;

const timelineOf = (template: ReelTemplateId) => ({ template }) as unknown as VideoTimeline;
const templateOf = (timeline: VideoTimeline) => (timeline as unknown as { template: ReelTemplateId }).template;

const renderCoverFrame = jest.fn(async (timeline: VideoTimeline, frame: number, _assets: TimelineAssets, edge: number) => {
  const template = templateOf(timeline);
  events.push(`render:${template}:${frame}:${edge}`);
  if (template === failing) throw new Error('paint failed');
  return new Blob([template]);
});

jest.mock('@/lib/media/video-composer', () => ({
  coverCandidateFrames: () => [{ frame: 7 }, { frame: 40 }],
  renderCoverFrame: (...args: Parameters<typeof renderCoverFrame>) => renderCoverFrame(...args),
  loadVideoFont: (fontId: string) => new Promise((resolve) => {
    const done = () => { events.push(`font:${fontId}`); resolve({ unavailable: [] }); };
    if (holdFonts) pendingFonts.push(done); else done();
  }),
}));
jest.mock('@/lib/telemetry', () => ({ createModuleLogger: () => ({ warn: jest.fn(), info: jest.fn(), error: jest.fn() }) }));

const ASSETS = { images: new Map() } as unknown as TimelineAssets;
let counter = 0;
const created: string[] = [];
const revoked: string[] = [];
const realCreate = URL.createObjectURL;
const realRevoke = URL.revokeObjectURL;

beforeEach(() => {
  events.length = 0;
  pendingFonts.length = 0;
  holdFonts = false;
  failing = null;
  renderCoverFrame.mockClear();
  counter = 0;
  created.length = 0;
  revoked.length = 0;
  URL.createObjectURL = () => { const url = `blob:test/${++counter}`; created.push(url); return url; };
  URL.revokeObjectURL = (url: string) => { revoked.push(url); };
});
afterEach(() => {
  URL.createObjectURL = realCreate;
  URL.revokeObjectURL = realRevoke;
});

function makeBuildFor(): ReelTemplatePreviewsInput['buildFor'] {
  return (template) => { events.push(`build:${template}`); return timelineOf(template); };
}

describe('useReelTemplatePreviews', () => {
  it('τρία καρέ από τον ΕΝΑ ζωγράφο, στο 1ο υποψήφιο, σε COVER_THUMB_EDGE', async () => {
    const buildFor = makeBuildFor();
    const { result } = renderHook(() => useReelTemplatePreviews({ buildFor, assets: ASSETS, text: 'ΩΜΕΓΑ' }));
    expect(result.current.classic).toEqual({ status: 'loading' });
    await waitFor(() => expect(Object.values(result.current).every((p) => p.status === 'ready')).toBe(true));
    expect(renderCoverFrame).toHaveBeenCalledTimes(3);
    for (const call of renderCoverFrame.mock.calls) {
      expect(call[1]).toBe(7);
      expect(call[2]).toBe(ASSETS);
      expect(call[3]).toBe(COVER_THUMB_EDGE);
    }
  });

  it('πρώτα οι γραμματοσειρές του προτύπου, ΜΕΤΑ ο builder του', async () => {
    holdFonts = true;
    const buildFor = makeBuildFor();
    const { result } = renderHook(() => useReelTemplatePreviews({ buildFor, assets: ASSETS, text: 'ΩΜΕΓΑ' }));
    await waitFor(() => expect(result.current.classic.status).toBe('ready'));
    expect(events).not.toContain('build:minimal');
    expect(events).not.toContain('build:modern');
    pendingFonts.forEach((resolve) => resolve());
    await waitFor(() => expect(result.current.minimal.status).toBe('ready'));
    await waitFor(() => expect(result.current.modern.status).toBe('ready'));
    expect(events.indexOf('build:minimal')).toBeGreaterThan(events.indexOf('font:noto-serif'));
    expect(events.indexOf('build:modern')).toBeGreaterThan(events.lastIndexOf('font:roboto'));
  });

  it('αποτυχία ενός προτύπου ⇒ μόνο αυτό failed', async () => {
    failing = 'minimal';
    const buildFor = makeBuildFor();
    const { result } = renderHook(() => useReelTemplatePreviews({ buildFor, assets: ASSETS, text: '' }));
    await waitFor(() => expect(result.current.minimal).toEqual({ status: 'failed' }));
    await waitFor(() => expect(result.current.modern.status).toBe('ready'));
    expect(result.current.classic.status).toBe('ready');
  });

  it('χωρίς χρονολόγιο (builder → null) ⇒ failed, καμία απόδοση', async () => {
    const { result } = renderHook(() => useReelTemplatePreviews({ buildFor: () => null, assets: ASSETS, text: '' }));
    await waitFor(() => expect(Object.values(result.current).every((p) => p.status === 'failed')).toBe(true));
    expect(renderCoverFrame).not.toHaveBeenCalled();
  });

  it('assets ακόμη null ⇒ loading, καμία απόδοση', async () => {
    const buildFor = makeBuildFor();
    const { result } = renderHook(() => useReelTemplatePreviews({ buildFor, assets: null, text: '' }));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(Object.values(result.current).every((p) => p.status === 'loading')).toBe(true);
    expect(renderCoverFrame).not.toHaveBeenCalled();
  });

  it('ίδιες είσοδοι (άλλαξε μόνο το επιλεγμένο πρότυπο στον καλούντα) ⇒ καμία νέα απόδοση', async () => {
    const buildFor = makeBuildFor();
    const { result, rerender } = renderHook(
      ({ chosen }: { chosen: ReelTemplateId }) => {
        void chosen; // ο καλών ξαναποδίδει με άλλο επιλεγμένο — το `buildFor` του μένει σταθερό
        return useReelTemplatePreviews({ buildFor, assets: ASSETS, text: '' });
      },
      { initialProps: { chosen: 'classic' as ReelTemplateId } },
    );
    await waitFor(() => expect(Object.values(result.current).every((p) => p.status === 'ready')).toBe(true));
    rerender({ chosen: 'modern' });
    rerender({ chosen: 'minimal' });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(renderCoverFrame).toHaveBeenCalledTimes(3);
    expect(revoked).toEqual([]);
  });

  it('αλλαγή εισόδων ⇒ ανακαλούνται τα παλιά URL και ζωγραφίζονται νέα', async () => {
    const first = makeBuildFor();
    const { result, rerender } = renderHook(
      ({ buildFor }: { buildFor: ReelTemplatePreviewsInput['buildFor'] }) =>
        useReelTemplatePreviews({ buildFor, assets: ASSETS, text: '' }),
      { initialProps: { buildFor: first } },
    );
    await waitFor(() => expect(Object.values(result.current).every((p) => p.status === 'ready')).toBe(true));
    const old = [...created];
    rerender({ buildFor: makeBuildFor() });
    expect([...revoked].sort()).toEqual([...old].sort());
    await waitFor(() => expect(Object.values(result.current).every((p) => p.status === 'ready')).toBe(true));
    expect(renderCoverFrame).toHaveBeenCalledTimes(6);
  });

  it('unmount ενώ φορτώνουν ⇒ ακύρωση: κανένα URL, κανένα setState', async () => {
    holdFonts = true;
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const buildFor = makeBuildFor();
    const { unmount } = renderHook(() => useReelTemplatePreviews({ buildFor, assets: ASSETS, text: '' }));
    unmount();
    pendingFonts.forEach((resolve) => resolve());
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(events.filter((event) => event.startsWith('build:minimal') || event.startsWith('build:modern'))).toEqual([]);
    expect(created).toEqual([]);
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('unmount μετά την απόδοση ⇒ ανακαλούνται όλα τα URL', async () => {
    const buildFor = makeBuildFor();
    const { result, unmount } = renderHook(() => useReelTemplatePreviews({ buildFor, assets: ASSETS, text: '' }));
    await waitFor(() => expect(Object.values(result.current).every((p) => p.status === 'ready')).toBe(true));
    unmount();
    expect([...revoked].sort()).toEqual([...created].sort());
    expect(created).toHaveLength(3);
  });
});
