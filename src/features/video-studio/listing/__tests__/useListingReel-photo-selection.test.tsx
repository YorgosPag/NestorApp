/**
 * ADR-956 Δ59 — Τ3, στο επίπεδο του ΚΑΤΑΝΑΛΩΤΗ: η αλλαγή επιλογής/σειράς φωτογραφιών του Reel αγγελίας ΔΕΝ ξαναφορτώνει
 * εικόνες και ΔΕΝ αποπροσαρτά τον επεξεργαστή (αλλιώς χάνονται όλα τα edits και το undo της συνεδρίας).
 *
 * Ίδια σύνθεση με το `ListingReelStudio` (αληθινός `useListingReel` + αληθινό `ReelAssetsGate`), όπως το
 * `useListingReel-late-listing.test.tsx`: μόνο η φόρτωση (δίκτυο · ImageBitmap) και η μέτρηση (canvas) αντικαθίστανται.
 */

import { act, render } from '@testing-library/react';
import { useEffect } from 'react';

import { ReelAssetsGate } from '@/components/video-studio/ReelStudioOverlay';
import type { TimelineAssetSources, VideoTimeline } from '@/lib/media/video-composer';
import { publicListingFixture } from '@/test-utils/public-listing-fixture';
import type { ListingImage, PublicListing } from '@/types/public-listing';

import { useListingReel, type ListingReelAgency, type ListingReelState } from '../useListingReel';

interface PendingLoad {
  readonly sources: TimelineAssetSources;
  readonly resolve: () => void;
}

const pending: PendingLoad[] = [];

jest.mock('@/i18n/hooks/useTranslation', () => {
  const stable = jest.requireActual<typeof import('@/test-utils/i18n-mock')>('@/test-utils/i18n-mock').keyEchoTranslation();
  return { useTranslation: () => stable };
});

jest.mock('@/components/video-composer/editor/VideoEditorWorkspace', () => ({ VideoEditorWorkspace: () => null }));

jest.mock('@/lib/media/video-composer', () => {
  const actual = jest.requireActual<typeof import('@/lib/media/video-composer')>('@/lib/media/video-composer');
  return {
    ...actual,
    createCanvasTextMeasure: () => (text: string, fontPx: number) => text.length * fontPx * 0.55,
    loadTimelineAssets: (sources: TimelineAssetSources) =>
      new Promise((resolve) => {
        const assets = new Map(Object.keys(sources).map((id) => [id, { width: 1600, height: 1200 }]));
        pending.push({ sources, resolve: () => resolve(assets) });
      }),
    releaseTimelineAssets: () => undefined,
  };
});

const image = (n: number): ListingImage =>
  ({ url: `https://cdn.example/photo_${n}.jpg`, width: 1600, height: 1200 }) as unknown as ListingImage;
const url = (n: number) => image(n).url;

const LISTING: PublicListing = publicListingFixture('lst_1', {
  title: 'Διαμέρισμα στο Παγκράτι',
  coverImage: image(0),
  gallery: [image(0), image(1), image(2), image(3)],
  areaSqm: 85,
});

const AGENCY: ListingReelAgency = {
  card: { name: 'ΑΛΦΑ Μεσιτική', phone: '2101234567', website: 'alfa.gr' },
  logoUrl: '/brand/logo.png',
};

/** Πόσες φορές προσαρτήθηκε ο «επεξεργαστής» και ποιο χρονολόγιο είδε τελευταίο. */
const editor = { mounts: 0, timeline: null as VideoTimeline | null };
let reel: ListingReelState | null = null;

function EditorProbe({ timeline }: { readonly timeline: VideoTimeline }) {
  editor.timeline = timeline;
  useEffect(() => { editor.mounts += 1; }, []);
  return null;
}

function Studio() {
  reel = useListingReel({ listingId: 'lst_1', listing: LISTING, custody: 'company', agency: AGENCY });
  const { build, assets } = reel;
  if (build.kind !== 'built') return null;
  return (
    <ReelAssetsGate prefix="listingReel" exit={{ kind: 'close', onClose: () => undefined }} assets={assets}>
      {() => <EditorProbe timeline={build.timeline} />}
    </ReelAssetsGate>
  );
}

async function settle(): Promise<void> {
  await act(async () => { pending.forEach((load) => load.resolve()); });
}

function current(): ListingReelState {
  if (reel === null) throw new Error('ο hook δεν αποδόθηκε');
  return reel;
}

/** Τα url που δείχνουν οι σκηνές με φωτογραφία, με τη σειρά τους. */
function shownUrls(): string[] {
  const { sources } = current();
  return (editor.timeline?.chapters[0].scenes ?? [])
    .flatMap((scene) => (scene.background.kind === 'image' ? [sources[scene.background.assetId]] : []));
}

describe('Reel αγγελίας — επιλογή + σειρά φωτογραφιών χωρίς νέα φόρτωση (ADR-956 Δ59 · Τ3)', () => {
  beforeEach(() => { pending.length = 0; editor.mounts = 0; editor.timeline = null; reel = null; });

  it('αναδιάταξη + εξαίρεση: ίδιες πηγές (ταυτότητα), καμία νέα φόρτωση, ο επεξεργαστής μένει προσαρτημένος', async () => {
    render(<Studio />);
    await settle();
    const loads = pending.length;
    const sources = current().sources;
    expect(editor.mounts).toBe(1);
    expect(current().photos.map((photo) => photo.url)).toEqual([url(0), url(1), url(2), url(3)]);

    act(() => current().setPhotoSelection({ order: [url(3), url(2)], excluded: [url(1)] }));
    await settle();

    expect(pending.length).toBe(loads);
    expect(current().sources).toBe(sources);
    expect(editor.mounts).toBe(1);
    expect(shownUrls()).toEqual([url(3), url(2), url(0)]);
  });

  it('η αλλαγή σχήματος μετά την επιλογή κρατά την επιλογή και τις ίδιες πηγές', async () => {
    render(<Studio />);
    await settle();
    const sources = current().sources;
    act(() => current().setPhotoSelection({ order: [url(2)], excluded: [] }));
    act(() => current().setAspect('long'));
    await settle();

    expect(current().sources).toBe(sources);
    expect(shownUrls()[0]).toBe(url(2));
  });
});
