/**
 * Ο κριτής και ο προσαρμογέας του Reel αγγελίας (ADR-956 Δ54 · Δ55 · ADR-961 Φ2).
 *
 * Η μέτρηση κειμένου είναι ντετερμινιστική (πλάτος ∝ χαρακτήρες × μέγεθος).
 */

import { VIDEO_PLATFORM_IDS } from '@/config/video-platform-specs';
import { safeZoneIssues, type TimelineLayer, type TimelineScene } from '@/lib/media/video-composer';
import { publicListingFixture } from '@/test-utils/public-listing-fixture';
import type { ListingImage, PublicListing } from '@/types/public-listing';
import { DEFAULT_REEL_ASPECT, REEL_ASPECT_CHOICES } from '../../reel-kit/reel-aspect';
import { LISTING_VIDEO_MIN_PHOTOS, listingVideoReadiness } from '../listing-video-readiness';
import {
  buildListingVideoTimeline,
  LISTING_VIDEO_QR_ASSET,
  type ListingReelClosing,
  type ListingVideoBuild,
  type ListingVideoTimelineInput,
} from '../listing-video-timeline';

const PAGE = 'https://nestorconstruct.gr/listing/lst_1';
const measure: ListingVideoTimelineInput['measure'] = (text, fontPx) => text.length * fontPx * 0.55;
const image = (n: number): ListingImage => ({ url: `https://cdn.example/photo_${n}.jpg`, width: 1600, height: 1200 } as unknown as ListingImage);

function listing(fields: Partial<PublicListing> = {}): PublicListing {
  return publicListingFixture('lst_1', {
    title: 'Διαμέρισμα στο Παγκράτι',
    coverImage: image(0),
    gallery: [image(0), image(1), image(2), image(3)],
    areaSqm: 85,
    ...fields,
  });
}

const AGENCY: ListingReelClosing = {
  kind: 'agency', logoUrl: '/brand/logo.png',
  card: { name: 'ΑΛΦΑ Μεσιτική', phone: '2101234567', website: 'alfa.gr' },
};
const PERSONAL: ListingReelClosing = { kind: 'personal', qrImage: 'data:image/png;base64,AAAA', qrLabel: 'Σκανάρετε για την αγγελία' };

function build(overrides: Partial<ListingVideoTimelineInput> = {}): ListingVideoBuild {
  return buildListingVideoTimeline({
    listing: listing(), custody: 'company', publicPageUrl: null, language: 'el',
    texts: { price: '250.000 €', facts: ['85 m²'] }, closing: AGENCY, measure, ...overrides,
  });
}

function scenes(result: ListingVideoBuild): readonly TimelineScene[] {
  if (result.kind !== 'built') throw new Error(`αναμενόταν built, ήρθε ${result.kind}`);
  return result.timeline.chapters[0].scenes;
}

const layerIds = (scene: TimelineScene): string[] => scene.layers.map((layer: TimelineLayer) => layer.id);
const closing = (result: ListingVideoBuild): TimelineScene => scenes(result)[scenes(result).length - 1];

describe('listingVideoReadiness — ο κριτής', () => {
  it('αδημοσίευτη (καμία PublicListing) ⇒ not-published, και για γραφείο και για ιδιώτη', () => {
    for (const custody of ['company', 'personal'] as const) {
      expect(listingVideoReadiness({ listing: null, custody, publicPageUrl: PAGE }))
        .toEqual({ kind: 'incomplete', gaps: ['not-published'], photoCount: 0 });
    }
  });

  it('ιδιώτης χωρίς δημόσια διεύθυνση ⇒ no-public-origin (το QR είναι το μόνο κανάλι)', () => {
    const result = listingVideoReadiness({ listing: listing(), custody: 'personal', publicPageUrl: null });
    expect(result).toMatchObject({ kind: 'incomplete', gaps: ['no-public-origin'] });
  });

  it('γραφείο χωρίς δημόσια διεύθυνση ⇒ έτοιμο, χωρίς QR', () => {
    const result = listingVideoReadiness({ listing: listing(), custody: 'company', publicPageUrl: null });
    expect(result).toMatchObject({ kind: 'ready', qrUrl: null });
  });

  it(`λιγότερες από ${LISTING_VIDEO_MIN_PHOTOS} φωτογραφίες (μετά την αφαίρεση διπλότυπου εξωφύλλου) ⇒ photos`, () => {
    const result = listingVideoReadiness({
      listing: listing({ gallery: [image(0), image(1)] }), custody: 'company', publicPageUrl: null,
    });
    expect(result).toMatchObject({ kind: 'incomplete', gaps: ['photos'], photoCount: 2 });
  });

  it('χωρίς τιμή ⇒ price', () => {
    const result = listingVideoReadiness({
      listing: listing({ commercial: { askingPrice: null, finalPrice: null, rentPrice: null, nightlyRate: null } }),
      custody: 'company', publicPageUrl: null,
    });
    expect(result).toMatchObject({ kind: 'incomplete', gaps: ['price'] });
  });

  it('κάτοψη που λείπει = συμβουλή, όχι φράχτης', () => {
    expect(listingVideoReadiness({ listing: listing(), custody: 'company', publicPageUrl: null }))
      .toMatchObject({ kind: 'ready', floorplan: null, advice: ['floorplan'] });
  });
});

describe('buildListingVideoTimeline — σκηνές', () => {
  it('εξώφυλλο · συλλογή χωρίς διπλότυπο · στοιχεία · κλείσιμο', () => {
    expect(scenes(build()).map((scene) => scene.id)).toEqual(['intro', 'photo-1', 'photo-2', 'photo-3', 'facts-0', 'closing']);
  });

  it('με κάτοψη ⇒ λευκή κάρτα με το σχέδιο ολόκληρο (contain)', () => {
    const plan = { provenance: 'declared', value: image(9) } as unknown as PublicListing['floorplans'][number];
    const all = scenes(build({ listing: listing({ floorplans: [plan] }) }));
    const figure = all.find((scene) => scene.id === 'floorplan');
    expect(figure?.background).toEqual({ kind: 'color', color: '#ffffff' });
    expect(figure?.layers[0]).toMatchObject({ kind: 'image', fit: 'contain' });
  });

  it('γραφείο ⇒ λογότυπο · όνομα · τηλέφωνο · ιστοσελίδα, ΚΑΝΕΝΑ QR', () => {
    const result = build();
    expect(layerIds(closing(result))).toEqual(['logo', 'name', 'phone', 'website']);
    expect(result.kind === 'built' && result.sources[LISTING_VIDEO_QR_ASSET]).toBeFalsy();
  });

  it('ιδιώτης ⇒ ΚΑΝΕΝΑ λογότυπο, ΚΑΝΕΝΑ τηλέφωνο, μόνο QR + φράση', () => {
    const result = build({ custody: 'personal', publicPageUrl: PAGE, closing: PERSONAL });
    expect(layerIds(closing(result))).toEqual(['qr', 'name', 'qr-label']);
    expect(scenes(result).flatMap(layerIds)).not.toContain('logo');
    expect(scenes(result).flatMap(layerIds)).not.toContain('phone');
    expect(result.kind === 'built' && Object.keys(result.sources)).not.toContain('logo');
  });

  it('ιδιώτης πριν αποδοθεί το QR ⇒ pending, ποτέ βίντεο χωρίς κανάλι', () => {
    expect(build({ custody: 'personal', publicPageUrl: PAGE, closing: null })).toEqual({ kind: 'pending' });
  });

  it('χωρίς γραμμές στοιχείων ⇒ καμία κάρτα στοιχείων', () => {
    expect(scenes(build({ texts: { price: '250.000 €', facts: [] } })).map((scene) => scene.id)).not.toContain('facts-0');
  });
});

// ADR-957 §3.25 Β2: κάθε φωτογραφία της αγγελίας = `adaptive` + το σημείο εστίασης της ΙΔΙΑΣ φωτογραφίας, μέσω του
// ΕΝΟΣ αναγνώστη του ADR-880 (`readPhotoFocalPoint`) — άκυρο σημείο ⇒ κέντρο, ποτέ ωμό πεδίο.
describe('σημείο εστίασης + adaptive (ADR-957 §3.25 Β2)', () => {
  const focused = (n: number, focalPoint: unknown): ListingImage => ({ ...image(n), focalPoint } as unknown as ListingImage);
  const withFocal = listing({
    coverImage: focused(0, { x: 0.2, y: 0.8 }),
    gallery: [focused(0, { x: 0.2, y: 0.8 }), image(1), focused(2, { x: 0.9, y: 0.1 }), focused(3, { x: 7, y: 0.5 })],
  });

  it('το εξώφυλλο και κάθε φωτογραφία κρατούν το ΔΙΚΟ τους σημείο', () => {
    const byId = new Map(scenes(build({ listing: withFocal })).map((scene) => [scene.id, scene.background]));
    expect(byId.get('intro')).toEqual({ kind: 'image', assetId: 'photo-0', fit: 'adaptive', focalPoint: { x: 0.2, y: 0.8 } });
    expect(byId.get('photo-2')).toEqual({ kind: 'image', assetId: 'photo-2', fit: 'adaptive', focalPoint: { x: 0.9, y: 0.1 } });
  });

  it('χωρίς σημείο, ή με άκυρο σημείο ⇒ adaptive χωρίς κλειδί focalPoint (κέντρο)', () => {
    const byId = new Map(scenes(build({ listing: withFocal })).map((scene) => [scene.id, scene.background]));
    expect(byId.get('photo-1')).toEqual({ kind: 'image', assetId: 'photo-1', fit: 'adaptive' });
    expect(byId.get('photo-3')).toEqual({ kind: 'image', assetId: 'photo-3', fit: 'adaptive' });
  });
});

// ADR-957 §3.24: ο άνθρωπος διαλέγει σχήμα. Η αγγελία δεν είχε snapshot — αποκτά ένα ανά σχήμα και κλείσιμο, ώστε
// κάθε μελλοντική αλλαγή διάταξης (σειρά φωτογραφιών, μεταβάσεις, σημείο εστίασης) να φαίνεται σε ΟΛΑ τα σχήματα.
describe('σχήμα βίντεο — REEL_ASPECT_CHOICES (ADR-957 §3.24)', () => {
  const builtTimeline = (result: ListingVideoBuild) => {
    if (result.kind !== 'built') throw new Error(`αναμενόταν built, ήρθε ${result.kind}`);
    return result;
  };

  it('χωρίς σχήμα ⇒ η προεπιλογή, ίδια με το ρητό `reel`', () => {
    expect(build()).toEqual(build({ profile: DEFAULT_REEL_ASPECT }));
  });

  it.each(REEL_ASPECT_CHOICES)('%s: το χρονολόγιο φέρει το σχήμα, οι εικόνες είναι οι ΙΔΙΕΣ', (aspect) => {
    const result = builtTimeline(build({ profile: aspect }));
    expect(result.timeline.profile).toBe(aspect);
    expect(result.sources).toEqual(builtTimeline(build()).sources);
  });

  it.each(REEL_ASPECT_CHOICES)('%s: κανένα κείμενο μέσα σε ζώνη πλατφόρμας (γραφείο και ιδιώτης)', (aspect) => {
    const agency = builtTimeline(build({ profile: aspect }));
    const personal = builtTimeline(build({ profile: aspect, custody: 'personal', publicPageUrl: PAGE, closing: PERSONAL }));
    expect(safeZoneIssues(agency.timeline, VIDEO_PLATFORM_IDS)).toEqual([]);
    expect(safeZoneIssues(personal.timeline, VIDEO_PLATFORM_IDS)).toEqual([]);
  });

  it.each(REEL_ASPECT_CHOICES)('%s: snapshot σκηνών και στρώσεων (γραφείο · ιδιώτης)', (aspect) => {
    expect(build({ profile: aspect })).toMatchSnapshot();
    expect(build({ profile: aspect, custody: 'personal', publicPageUrl: PAGE, closing: PERSONAL })).toMatchSnapshot();
  });
});
