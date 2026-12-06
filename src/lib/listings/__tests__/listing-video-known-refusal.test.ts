/**
 * @jest-environment node
 *
 * @fileoverview **Η ΑΓΚΥΡΑ ΤΗΣ ΓΝΩΣΤΗΣ ΑΡΝΗΣΗΣ CODEC** — *«ξέρει η αγγελία, χωρίς bytes, ότι ο ψήστης θα αρνηθεί;»*
 * @related ADR-957 §3.9 Φ3 Β4 · lib/listings/listing-video-policy · lib/listings/listing-file-deliverability
 *
 * Π = η πολιτική (`knownListingVideoRefusal`): τρεις καταστάσεις του `videoFacts`, «σίγουρα όχι» με όνομα, ποτέ «σίγουρα ναι».
 * Κ = ο κριτής (`isDeliverableListingVideo`) με **και τις δύο** τιμές της `LISTING_VIDEO_KNOWN_REFUSAL` — η τιμή που
 * δεν είναι ενεργή σήμερα εκτελείται κι αυτή, ώστε η αλλαγή της απόφασης να μην είναι ποτέ ανεκτέλεστος κώδικας.
 */

import type { FileRecord } from '@/types/file-record';
import type { VideoFacts } from '@/lib/media/video-facts';

import type { ListingFileCandidate } from '../listing-file-deliverability';
import {
  LISTING_VIDEO_CONTENT_TYPE,
  LISTING_VIDEO_KNOWN_REFUSAL,
  knownListingVideoRefusal,
} from '../listing-video-policy';

type Policy = typeof import('../listing-video-policy');
type Deliverability = typeof import('../listing-file-deliverability');

const ENTITY: FileRecord['entityType'] = 'property';

const facts = (codec: VideoFacts['codec']): VideoFacts => ({
  codec,
  durationSec: 30,
  width: 1920,
  height: 1080,
  fastStart: true,
});

function videoFile(videoFacts: VideoFacts | null | undefined): ListingFileCandidate {
  return {
    id: 'file_b4000000-0000-4000-8000-000000000001',
    entityType: ENTITY,
    storagePath: 'companies/comp_x/entities/property/prop_x/videos/tour.mp4',
    contentType: LISTING_VIDEO_CONTENT_TYPE,
    status: 'ready',
    createdAt: '2026-12-06T10:00:00.000Z',
    lifecycleState: 'active',
    isDeleted: false,
    ...(videoFacts === undefined ? {} : { videoFacts }),
  } as ListingFileCandidate;
}

/** Ο κριτής με **δοσμένη** τιμή πολιτικής — φρέσκο μητρώο modules, η υπόλοιπη πολιτική αυτούσια. */
function deliverabilityWith(policy: Policy['LISTING_VIDEO_KNOWN_REFUSAL']): Deliverability {
  let loaded: Deliverability | undefined;
  jest.isolateModules(() => {
    jest.doMock('../listing-video-policy', () => ({
      ...jest.requireActual<Policy>('../listing-video-policy'),
      LISTING_VIDEO_KNOWN_REFUSAL: policy,
    }));
    loaded = jest.requireActual<Deliverability>('../listing-file-deliverability');
  });
  jest.dontMock('../listing-video-policy');
  if (loaded === undefined) throw new Error('listing-file-deliverability did not load');
  return loaded;
}

describe('knownListingVideoRefusal — Π: «σίγουρα όχι», με όνομα', () => {
  it.each<[VideoFacts['codec'], string | null]>([
    ['h264', null],
    ['hevc', 'hevc-codec'],
    ['vp9', 'unsupported-video-codec'],
    ['av1', 'unsupported-video-codec'],
    ['other', 'unsupported-video-codec'],
  ])('Π1 %s ⇒ %s', (codec, refusal) => {
    expect(knownListingVideoRefusal({ videoFacts: facts(codec) })).toBe(refusal);
  });

  it('Π2 απόν videoFacts (δεν μετρήθηκε) ⇒ null: αποφασίζει ο ψήστης', () => {
    expect(knownListingVideoRefusal({})).toBeNull();
  });

  it('Π3 videoFacts: null (μετρήθηκε, δεν διαβάζεται ως ISO-BMFF) ⇒ null: αποφασίζει ο ψήστης', () => {
    expect(knownListingVideoRefusal({ videoFacts: null })).toBeNull();
  });

  it('Π4 η απόφαση προϊόντος (Giorgio, ADR-957 §3.9 Β4) είναι «exclude»', () => {
    expect(LISTING_VIDEO_KNOWN_REFUSAL).toBe('exclude');
  });
});

describe('isDeliverableListingVideo — Κ: η πολιτική εκτελείται και με τις δύο τιμές', () => {
  it('Κ1 «exclude»: HEVC δεν φεύγει ως βίντεο· H.264 φεύγει', () => {
    const { isDeliverableListingVideo } = deliverabilityWith('exclude');

    expect(isDeliverableListingVideo(videoFile(facts('hevc')), ENTITY)).toBe(false);
    expect(isDeliverableListingVideo(videoFile(facts('h264')), ENTITY)).toBe(true);
  });

  it('Κ2 «exclude»: χωρίς μέτρηση (απόν ή null) ο κριτής δεν μαντεύει — περνά, όπως πριν', () => {
    const { isDeliverableListingVideo } = deliverabilityWith('exclude');

    expect(isDeliverableListingVideo(videoFile(undefined), ENTITY)).toBe(true);
    expect(isDeliverableListingVideo(videoFile(null), ENTITY)).toBe(true);
  });

  it('Κ3 «warn»: HEVC επιλέγεται όπως πριν τον Β4 — η αιτία μένει διαθέσιμη για την οθόνη', () => {
    const { isDeliverableListingVideo } = deliverabilityWith('warn');
    const hevc = videoFile(facts('hevc'));

    expect(isDeliverableListingVideo(hevc, ENTITY)).toBe(true);
    expect(knownListingVideoRefusal(hevc)).toBe('hevc-codec');
  });

  it('Κ4 ο προέλεγχος δεν χαλαρώνει τους άλλους φρουρούς: H.264 με λάθος MIME ή άλλον κάτοχο δεν φεύγει', () => {
    const { isDeliverableListingVideo } = deliverabilityWith('exclude');

    expect(isDeliverableListingVideo({ ...videoFile(facts('h264')), contentType: 'video/quicktime' }, ENTITY)).toBe(false);
    expect(isDeliverableListingVideo(videoFile(facts('h264')), 'property_dossier')).toBe(false);
  });
});
