/**
 * ADR-957 Μ4 — στο επίπεδο του ΚΑΤΑΝΑΛΩΤΗ: το Reel αγγελίας δεν δίνει ποτέ στον επεξεργαστή χρονολόγιο με asset
 * που δεν φορτώθηκε, όταν η αγγελία φτάνει ΜΕΤΑ το άνοιγμα.
 *
 * 🔴 Σφάλμα παραγωγής: `TimelineCompositionError: missing-asset: photo-0`. Το `useTimelineAssets` (μέσα στο
 * `useListingReel`) είχε ήδη φορτώσει τις ΚΕΝΕΣ πηγές (αγγελία `null` ⇒ `incomplete`)· η αγγελία φτάνει ⇒ το χρονολόγιο
 * χτίζεται και το `ReelAssetsGate` στήνεται στο ΙΔΙΟ render με το παλιό `ready` ⇒ ο επεξεργαστής ζωγραφίζει `photo-0`.
 *
 * Το test του hook (`useTimelineAssets.test.tsx`) αποδεικνύει το συμβόλαιο· αυτό αποδεικνύει ότι ο ΚΑΤΑΝΑΛΩΤΗΣ το
 * τηρεί: ίδια σύνθεση με το `ListingReelStudio` (αληθινός `useListingReel` + αληθινό `ReelAssetsGate`), και σε κάθε
 * render που φτάνει στον επεξεργαστή ρωτά τον ΙΔΙΟ κριτή της μηχανής (`missingTimelineAssets`).
 */

import { act, render } from '@testing-library/react';

import { ReelAssetsGate } from '@/components/video-studio/ReelStudioOverlay';
import {
  missingTimelineAssets,
  type TimelineAssets,
  type TimelineAssetSources,
  type VideoTimeline,
} from '@/lib/media/video-composer';
import { publicListingFixture } from '@/test-utils/public-listing-fixture';
import type { ListingImage, PublicListing } from '@/types/public-listing';

import { useListingReel, type ListingReelAgency } from '../useListingReel';

interface PendingLoad {
  readonly sources: TimelineAssetSources;
  readonly resolve: () => void;
}

const pending: PendingLoad[] = [];

/**
 * ΕΝΑ στιγμιότυπο, όπως στην εφαρμογή: το `t` είναι σταθερό ανάμεσα στα renders. Νέο `t` ανά render ⇒ νέο `input` ⇒ νέες
 * `sources` ⇒ ο hook ξαναφορτώνει σε κάθε render και ο επεξεργαστής δεν φτάνει ποτέ, άρα δεν ρωτιέται τίποτα.
 */
jest.mock('@/i18n/hooks/useTranslation', () => {
  const stable = jest.requireActual<typeof import('@/test-utils/i18n-mock')>('@/test-utils/i18n-mock').keyEchoTranslation();
  return { useTranslation: () => stable };
});

jest.mock('@/components/video-composer/editor/VideoEditorWorkspace', () => ({ VideoEditorWorkspace: () => null }));

/** Η μηχανή αυτούσια· μόνο η φόρτωση (δίκτυο · ImageBitmap) και η μέτρηση (canvas) αντικαθίστανται. */
jest.mock('@/lib/media/video-composer', () => {
  const actual = jest.requireActual<typeof import('@/lib/media/video-composer')>('@/lib/media/video-composer');
  return {
    ...actual,
    createCanvasTextMeasure: () => (text: string, fontPx: number) => text.length * fontPx * 0.55,
    /** Κάθε φόρτωση δίνει asset για ΚΑΘΕ πηγή της — ό,τι λείπει, λείπει μόνο επειδή ζευγαρώθηκε με άλλο χρονολόγιο. */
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

/** Ό,τι είδε ο επεξεργαστής σε ΚΑΘΕ render: τα asset που έλειπαν από το χρονολόγιο που του δόθηκε. */
const editorRenders: (readonly string[])[] = [];

function EditorProbe({ timeline, assets }: { readonly timeline: VideoTimeline; readonly assets: TimelineAssets }) {
  editorRenders.push(missingTimelineAssets(timeline, assets));
  return null;
}

/** Η σύνθεση του `ListingReelStudio`, χωρίς τις καρτέλες και το πλαίσιο που δεν αγγίζουν τα asset. */
function Studio({ listing }: { readonly listing: PublicListing | null }) {
  const reel = useListingReel({ listingId: 'lst_1', listing, custody: 'company', agency: AGENCY });
  const { build } = reel;
  if (build.kind !== 'built') return null;
  return (
    <ReelAssetsGate prefix="listingReel" exit={{ kind: 'close', onClose: () => undefined }} assets={reel.assets}>
      {(assets) => <EditorProbe timeline={build.timeline} assets={assets} />}
    </ReelAssetsGate>
  );
}

async function settle(): Promise<void> {
  await act(async () => { pending.forEach((load) => load.resolve()); });
}

describe('Reel αγγελίας — η αγγελία φτάνει μετά το άνοιγμα (ADR-957 Μ4)', () => {
  beforeEach(() => { pending.length = 0; editorRenders.length = 0; });

  it('ο επεξεργαστής δεν λαμβάνει ΠΟΤΕ χρονολόγιο με asset που λείπει (missing-asset: photo-0)', async () => {
    const view = render(<Studio listing={null} />);
    await settle();
    expect(editorRenders).toHaveLength(0);

    view.rerender(<Studio listing={LISTING} />);
    await settle();

    expect(editorRenders.length).toBeGreaterThan(0);
    for (const missing of editorRenders) expect(missing).toEqual([]);
  });

  it('η φόρτωση των πηγών της αγγελίας ζητήθηκε και περιέχει την πρώτη φωτογραφία', async () => {
    const view = render(<Studio listing={null} />);
    await settle();
    view.rerender(<Studio listing={LISTING} />);
    await settle();

    expect(pending.some((load) => 'photo-0' in load.sources)).toBe(true);
  });
});
