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
import {
  canExcludeListingReelPhoto,
  EMPTY_LISTING_REEL_PHOTO_SELECTION,
  LISTING_VIDEO_MIN_PHOTOS,
  listingVideoPhotos,
  listingVideoPhotoSet,
  listingVideoReadiness,
  selectListingVideoPhotos,
  withListingReelPhoto,
  type ListingReelPhotoSelection,
} from '../listing-video-readiness';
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
        .toEqual({ kind: 'incomplete', gaps: ['not-published'], photoCount: 0, duplicateCount: 0 });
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
    // Εξώφυλλο που ξαναεμφανίζεται στη συλλογή = ΔΟΜΙΚΟ (listing-images, Φ4), όχι διπλότυπο του ανθρώπου.
    expect(result).toMatchObject({ kind: 'incomplete', gaps: ['photos'], photoCount: 2, duplicateCount: 0 });
  });

  it('ίδια φωτογραφία ΜΕΣΑ στη συλλογή ⇒ μετρά μία φορά ΚΑΙ το λέει (το LV: «3 δημοσιευμένα», «2 από 3»)', () => {
    const result = listingVideoReadiness({
      listing: listing({ coverImage: null, gallery: [image(0), image(1), image(0)] }), custody: 'company', publicPageUrl: null,
    });
    expect(result).toMatchObject({ kind: 'incomplete', gaps: ['photos'], photoCount: 2, duplicateCount: 1 });
  });

  it('χωρίς διπλότυπα ⇒ duplicateCount 0· η εξαίρεση του Reel ΔΕΝ είναι διπλότυπο', () => {
    const result = listingVideoReadiness({
      listing: listing(), custody: 'company', publicPageUrl: null,
      photoSelection: { order: [], excluded: [image(0).url, image(1).url] },
    });
    expect(result).toMatchObject({ kind: 'incomplete', gaps: ['photos'], duplicateCount: 0 });
  });

  it('listingVideoPhotoSet: ίδιο url ⇒ μία φωτογραφία + μετρημένο διπλότυπο, σειρά της αγγελίας', () => {
    const set = listingVideoPhotoSet(listing({ gallery: [image(1), image(0), image(1), image(2)] }));
    expect(set.photos.map((photo) => photo.url)).toEqual([image(0).url, image(1).url, image(2).url]);
    // Μόνο το image(1) ×2 μέσα στη συλλογή· το image(0) = εξώφυλλο + συλλογή ⇒ δομικό, δεν μετρά.
    expect(set.duplicateCount).toBe(1);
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

// ADR-956 Δ59: η επιλογή + σειρά φωτογραφιών του Reel = ΟΨΗ πάνω στις δημόσιες φωτογραφίες (ταυτότητα = url).
describe('επιλογή + σειρά φωτογραφιών του Reel (ADR-956 Δ59) — Τ1 κριτής', () => {
  const url = (n: number) => image(n).url;
  const all = listingVideoPhotos(listing());
  const urls = (photos: readonly ListingImage[]) => photos.map((photo) => photo.url);
  const pick = (selection: ListingReelPhotoSelection) => urls(selectListingVideoPhotos(all, selection));

  it('κενή επιλογή ⇒ όλες, με τη σειρά της αγγελίας· κριτής bit-ίδιος με «καμία επιλογή»', () => {
    expect(pick(EMPTY_LISTING_REEL_PHOTO_SELECTION)).toEqual([url(0), url(1), url(2), url(3)]);
    const base = { listing: listing(), custody: 'company' as const, publicPageUrl: null };
    expect(listingVideoReadiness({ ...base, photoSelection: EMPTY_LISTING_REEL_PHOTO_SELECTION })).toEqual(listingVideoReadiness(base));
  });

  it('αναδιάταξη: δηλωμένες πρώτα, η ουρά με τη σειρά της αγγελίας', () => {
    expect(pick({ order: [url(3), url(1)], excluded: [] })).toEqual([url(3), url(1), url(0), url(2)]);
  });

  it('εξαίρεση: βγαίνει από το βίντεο, η σειρά των άλλων μένει', () => {
    expect(pick({ order: [url(3)], excluded: [url(1)] })).toEqual([url(3), url(0), url(2)]);
  });

  it('url που έφυγε από την αγγελία αγνοείται — καμία τρύπα, κανένα σφάλμα', () => {
    expect(pick({ order: ['https://gone.example/x.jpg', url(2)], excluded: ['https://gone.example/y.jpg'] }))
      .toEqual([url(2), url(0), url(1), url(3)]);
  });

  it('νέα φωτογραφία στην αγγελία ⇒ μπαίνει στην ουρά, με τη σειρά της αγγελίας', () => {
    const grown = listingVideoPhotos(listing({ gallery: [image(0), image(1), image(2), image(3), image(4)] }));
    expect(urls(selectListingVideoPhotos(grown, { order: [url(2)], excluded: [] }))).toEqual([url(2), url(0), url(1), url(3), url(4)]);
  });

  it(`το ελάχιστο (${LISTING_VIDEO_MIN_PHOTOS}) κρίνει την ΕΠΙΛΟΓΗ, όχι την αγγελία`, () => {
    const result = listingVideoReadiness({
      listing: listing(), custody: 'company', publicPageUrl: null, photoSelection: { order: [], excluded: [url(0), url(1)] },
    });
    expect(result).toMatchObject({ kind: 'incomplete', gaps: ['photos'], photoCount: 2 });
  });

  it('φράχτης: στις 4 βγαίνει μία, στις 3 καμία', () => {
    expect(canExcludeListingReelPhoto(all, EMPTY_LISTING_REEL_PHOTO_SELECTION)).toBe(true);
    expect(canExcludeListingReelPhoto(all, { order: [], excluded: [url(2)] })).toBe(false);
  });

  it('μέσα/έξω ιδεμποτικό, και η επαναφορά δεν αγγίζει τη σειρά', () => {
    const selection = { order: [url(3)], excluded: [] };
    const out = withListingReelPhoto(withListingReelPhoto(selection, url(1), false), url(1), false);
    expect(out).toEqual({ order: [url(3)], excluded: [url(1)] });
    expect(withListingReelPhoto(out, url(1), true)).toEqual(selection);
  });
});

describe('επιλογή + σειρά φωτογραφιών του Reel (ADR-956 Δ59) — Τ2 χρονολόγιο', () => {
  const url = (n: number) => image(n).url;
  const built = (result: ListingVideoBuild) => {
    if (result.kind !== 'built') throw new Error(`αναμενόταν built, ήρθε ${result.kind}`);
    return result;
  };
  const shown = (result: ListingVideoBuild): string[] => {
    const { sources, timeline } = built(result);
    return timeline.chapters[0].scenes.flatMap((scene) => (scene.background.kind === 'image' ? [sources[scene.background.assetId]] : []));
  };

  it('κενή επιλογή ⇒ χρονολόγιο ταυτόσημο με «καμία επιλογή» (τα snapshots παραπάνω μένουν φρουρός)', () => {
    expect(build({ photoSelection: EMPTY_LISTING_REEL_PHOTO_SELECTION })).toEqual(build());
  });

  it('οι ΠΗΓΕΣ δεν αλλάζουν με την επιλογή: ίδιο asset id ανά φωτογραφία ⇒ καμία νέα φόρτωση', () => {
    const reordered = built(build({ photoSelection: { order: [url(3), url(2)], excluded: [url(1)] } }));
    expect(reordered.sources).toEqual(built(build()).sources);
  });

  it('κάθε σκηνή δείχνει τη φωτογραφία της επιλογής, με τη σειρά της· η πρώτη = εξώφυλλο (intro)', () => {
    const result = build({ photoSelection: { order: [url(3), url(2)], excluded: [url(1)] } });
    expect(shown(result)).toEqual([url(3), url(2), url(0)]);
    expect(scenes(result).map((scene) => scene.id)).toEqual(['intro', 'photo-1', 'photo-2', 'facts-0', 'closing']);
  });
});
