/**
 * ADR-957 Μ4 — `useTimelineAssets`: ένα `ready` ανήκει στις πηγές (και στην προσπάθεια) από τις οποίες φορτώθηκε.
 *
 * 🔴 Σφάλμα παραγωγής (`TimelineCompositionError: missing-asset: photo-0`, Reel αγγελίας): οι πηγές αλλάζουν (η αγγελία
 * φτάνει μετά το άνοιγμα του Reel · ο QR φτάνει μετά) ⇒ στο ΙΔΙΟ render ο hook έδινε ακόμη το ΠΑΛΙΟ `ready`, και ο
 * οικοδεσπότης το ζευγάρωνε με το ΝΕΟ χρονολόγιο ⇒ ο ζωγράφος ζητούσε asset που δεν υπάρχει.
 */

import { act, render, renderHook } from '@testing-library/react';
import * as React from 'react';
import type { ComponentType, ReactNode } from 'react';

import type { TimelineAssets, TimelineAssetSources } from '@/lib/media/video-composer';

import { useTimelineAssets, type TimelineAssetsState, type UseTimelineAssets } from '../useTimelineAssets';

interface PendingLoad {
  readonly sources: TimelineAssetSources;
  readonly assets: TimelineAssets;
  readonly resolve: () => void;
}

const pending: PendingLoad[] = [];
const released: TimelineAssets[] = [];

jest.mock('@/lib/media/video-composer', () => ({
  isTimelineCompositionError: () => false,
  loadTimelineAssets: (sources: TimelineAssetSources) =>
    new Promise<TimelineAssets>((resolve) => {
      const assets: TimelineAssets = new Map();
      pending.push({ sources, assets, resolve: () => resolve(assets) });
    }),
  releaseTimelineAssets: (assets: TimelineAssets) => { released.push(assets); },
}));

type ActivityMode = 'hidden' | 'visible';
/**
 * Το `<Activity>` της React 19.2 (runtime `react@19.2.1`) — σβήνει τα effects και ΚΡΑΤΑ το state, δηλαδή ξανατρέχει το
 * effect με ΙΔΙΟ κλειδί, όπως το Fast Refresh. Το `@types/react` του έργου είναι ακόμη 18.3 και δεν το δηλώνει ⇒ στενή
 * τυπωμένη γέφυρα, μόνο εδώ.
 */
const { Activity } = React as unknown as {
  readonly Activity: ComponentType<{ readonly mode: ActivityMode; readonly children: ReactNode }>;
};

const EMPTY: TimelineAssetSources = {};
const LISTING: TimelineAssetSources = { 'photo-0': 'https://x/p0.jpg' };

/** Κάθε render καταγράφεται: το σφάλμα ζει σε ΕΝΑ render, που το `result.current` μετά το `act` δεν βλέπει. */
function renderLogged(initial: TimelineAssetSources) {
  const log: { sources: TimelineAssetSources; state: TimelineAssetsState }[] = [];
  const hook = renderHook(({ sources }) => {
    const value = useTimelineAssets(sources);
    log.push({ sources, state: value.state });
    return value;
  }, { initialProps: { sources: initial } });
  return { ...hook, log };
}

function assetsOf(state: TimelineAssetsState): TimelineAssets | null {
  return state.status === 'ready' ? state.assets : null;
}

describe('useTimelineAssets — ένα `ready` ανήκει στις πηγές του', () => {
  beforeEach(() => { pending.length = 0; released.length = 0; });

  it('αλλαγή πηγών ⇒ `loading` στο ΙΔΙΟ render, ποτέ το παλιό `ready` (missing-asset: photo-0)', async () => {
    const { log, rerender } = renderLogged(EMPTY);
    await act(async () => { pending[0].resolve(); });
    const stale = pending[0].assets;

    const from = log.length;
    rerender({ sources: LISTING });
    const afterChange = log.slice(from).filter((entry) => entry.sources === LISTING);
    expect(afterChange.map((entry) => assetsOf(entry.state))).not.toContain(stale);
    expect(afterChange[0].state.status).toBe('loading');
  });

  it('κάθε render: το `ready` είναι από φόρτωση των ΙΔΙΩΝ πηγών', async () => {
    const { log, rerender } = renderLogged(EMPTY);
    await act(async () => { pending[0].resolve(); });
    rerender({ sources: LISTING });
    await act(async () => { pending[1].resolve(); });

    for (const { sources, state } of log) {
      const assets = assetsOf(state);
      if (assets === null) continue;
      expect(pending.find((load) => load.assets === assets)?.sources).toBe(sources);
    }
    expect(assetsOf(log[log.length - 1].state)).toBe(pending[1].assets);
  });

  it('`reload` ⇒ `loading` στο ΙΔΙΟ render: τα παλιά bitmaps κλείνουν στο commit, κανείς δεν τα ζωγραφίζει', async () => {
    const { result, log } = renderLogged(LISTING);
    await act(async () => { pending[0].resolve(); });
    const first = pending[0].assets;

    const from = log.length;
    act(() => { result.current.reload(); });
    expect(released).toContain(first);
    expect(log.slice(from).map((entry) => assetsOf(entry.state))).not.toContain(first);
  });

  it('παλιά φόρτωση που τελειώνει ΜΕΤΑ την αλλαγή ⇒ απελευθερώνεται, δεν γίνεται ποτέ `ready`', async () => {
    const { result, rerender } = renderLogged(EMPTY);
    rerender({ sources: LISTING });
    await act(async () => { pending[0].resolve(); });
    expect(released).toContain(pending[0].assets);
    expect(result.current.state.status).toBe('loading');
    await act(async () => { pending[1].resolve(); });
    expect(assetsOf(result.current.state)).toBe(pending[1].assets);
  });

  it('το effect ξανατρέχει με ΙΔΙΟ κλειδί (`<Activity>` · Fast Refresh) ⇒ ποτέ `ready` με τα bitmaps που έκλεισε το cleanup (drawImage detached)', async () => {
    // Δικό του component, όχι `renderHook`: το `rerender` του `renderHook` δίνει props στον hook, ΟΧΙ στο wrapper.
    const log: TimelineAssetsState[] = [];
    const result = { current: null as UseTimelineAssets | null };
    function Probe() {
      result.current = useTimelineAssets(LISTING);
      log.push(result.current.state);
      return null;
    }
    const view = (mode: ActivityMode) => <Activity mode={mode}><Probe /></Activity>;
    const { rerender } = render(view('visible'));
    const state = (): TimelineAssetsState => {
      if (result.current === null) throw new Error('Probe δεν αποδόθηκε');
      return result.current.state;
    };
    await act(async () => { pending[0].resolve(); });
    const first = pending[0].assets;
    expect(assetsOf(state())).toBe(first);

    const from = log.length;
    await act(async () => { rerender(view('hidden')); });
    expect(released).toContain(first);
    await act(async () => { rerender(view('visible')); });
    expect(log.slice(from).map(assetsOf)).not.toContain(first);
    expect(state().status).toBe('loading');

    await act(async () => { pending[1].resolve(); });
    expect(assetsOf(state())).toBe(pending[1].assets);
  });

  it('αποπροσάρτηση ⇒ τα φορτωμένα bitmaps απελευθερώνονται', async () => {
    const { unmount } = renderLogged(LISTING);
    await act(async () => { pending[0].resolve(); });
    unmount();
    expect(released).toContain(pending[0].assets);
  });
});
