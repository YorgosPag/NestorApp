/**
 * ADR-956 Δ42β Β5 · ADR-957 §3.33 — ο παρουσιαστής στο Reel αγγελίας πίσω από τον διακόπτη `LISTING_REEL_MASCOT`
 * (dark launch, πρότυπο ADR-947): κλειστός διακόπτης ⇒ το βίντεο είναι ΤΟ ΙΔΙΟ αντικείμενο με τη βάση, ό,τι κι αν
 * επιλέχθηκε — και όταν ο διακόπτης ανοίξει και ξανακλείσει στη μέση της συνεδρίας.
 *
 * Η λίστα χαρακτήρων πελατών είναι σήμερα ΚΕΝΗ (ο εργάτης έρχεται με το 2α) ⇒ test-only χαρακτήρας πελάτη μέσω mock
 * του λεξιλογίου· ο παραγωγικός τύπος δεν αλλάζει.
 */

import { act, render } from '@testing-library/react';

import type { ClientMascotCharacterId, TimelineAssetSources, VideoTimeline } from '@/lib/media/video-composer';
import { publicListingFixture } from '@/test-utils/public-listing-fixture';
import type { ListingImage, PublicListing } from '@/types/public-listing';

import { DEFAULT_LISTING_REEL_MASCOT } from '../../reel-kit/reel-mascot';
import { useListingReel, type ListingReelAgency, type ListingReelState } from '../useListingReel';

let mockFlagOn = false;
const pending: Array<() => void> = [];

jest.mock('@/config/feature-flags', () => ({ isAppFeatureEnabled: () => mockFlagOn }));

jest.mock('@/lib/media/video-composer/mascot/mascot-characters', () => ({
  ...jest.requireActual<typeof import('@/lib/media/video-composer/mascot/mascot-characters')>(
    '@/lib/media/video-composer/mascot/mascot-characters',
  ),
  CLIENT_MASCOT_CHARACTERS: ['test-client'],
}));

jest.mock('@/i18n/hooks/useTranslation', () => {
  const stable = jest.requireActual<typeof import('@/test-utils/i18n-mock')>('@/test-utils/i18n-mock').keyEchoTranslation();
  return { useTranslation: () => stable };
});

jest.mock('@/lib/media/video-composer', () => {
  const actual = jest.requireActual<typeof import('@/lib/media/video-composer')>('@/lib/media/video-composer');
  return {
    ...actual,
    createCanvasTextMeasure: () => (text: string, fontPx: number) => text.length * fontPx * 0.55,
    loadTimelineAssets: (sources: TimelineAssetSources) =>
      new Promise((resolve) => {
        const assets = new Map(Object.keys(sources).map((id) => [id, { width: 1600, height: 1200 }]));
        pending.push(() => resolve(assets));
      }),
    releaseTimelineAssets: () => undefined,
  };
});

/**
 * Test-only χαρακτήρας πελάτη. Στενό cast, ΜΟΝΟ στον `ClientMascotCharacterId`: σήμερα ο τύπος είναι `never` (καμία
 * εγγραφή `audience: 'client'` στο λεξιλόγιο), άρα καμία τιμή δεν τον ικανοποιεί χωρίς cast.
 */
const TEST_CLIENT = 'test-client' as ClientMascotCharacterId;

const image = (n: number): ListingImage =>
  ({ url: `https://cdn.example/photo_${n}.jpg`, width: 1600, height: 1200 }) as unknown as ListingImage;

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

let reel: ListingReelState | null = null;

function Studio() {
  reel = useListingReel({ listingId: 'lst_1', listing: LISTING, custody: 'company', agency: AGENCY });
  return null;
}

function current(): ListingReelState {
  if (reel === null) throw new Error('ο hook δεν αποδόθηκε');
  return reel;
}

function builtTimeline(state: ListingReelState): VideoTimeline {
  if (state.build.kind !== 'built') throw new Error(`build: ${state.build.kind}`);
  return state.build.timeline;
}

/** Οι χαρακτήρες των στρωμάτων μασκότ του χρονολογίου. */
function mascotCharacters(timeline: VideoTimeline): string[] {
  return timeline.chapters.flatMap((chapter) => chapter.scenes)
    .flatMap((scene) => scene.layers.flatMap((layer) => (layer.kind === 'mascot' ? [layer.character] : [])));
}

async function settle(): Promise<void> {
  await act(async () => { pending.forEach((resolve) => resolve()); });
}

describe('Reel αγγελίας — παρουσιαστής πίσω από τον διακόπτη (ADR-956 Δ42β Β5)', () => {
  beforeEach(() => { mockFlagOn = false; pending.length = 0; reel = null; });

  it('κλειστός διακόπτης: ο επιλογέας δεν προσφέρεται και η επιλογή δεν αγγίζει το βίντεο', async () => {
    render(<Studio />);
    await settle();
    const base = current().build;
    expect(current().mascot).toBe(DEFAULT_LISTING_REEL_MASCOT);
    expect(current().mascotOffered).toBe(false);

    act(() => current().setMascot(TEST_CLIENT));
    expect(current().build).toBe(base);
    expect(mascotCharacters(builtTimeline(current()))).toEqual([]);
  });

  it('ο διακόπτης ανοίγει και ξανακλείνει στη μέση της συνεδρίας ⇒ build === base', async () => {
    const { rerender } = render(<Studio />);
    await settle();
    const base = current().build;
    act(() => current().setMascot(TEST_CLIENT));

    mockFlagOn = true;
    rerender(<Studio />);
    expect(current().mascotOffered).toBe(true);
    expect(current().build).not.toBe(base);
    expect(mascotCharacters(builtTimeline(current()))).toContain(TEST_CLIENT);

    mockFlagOn = false;
    rerender(<Studio />);
    expect(current().mascotOffered).toBe(false);
    expect(current().build).toBe(base);
  });
});
