/**
 * @jest-environment node
 *
 * @fileoverview **Η ΑΓΚΥΡΑ ΤΗΣ ΘΕΣΗΣ ΒΙΝΤΕΟ** — *«πιάνει τη μία θέση βίντεο ένα βίντεο που ΞΕΡΟΥΜΕ ότι ο ψήστης θα αρνηθεί;»*
 * @related ADR-957 §3.9 Φ3 Β4 · ADR-907 §10 · services/listings/agency-media-selection (`withinVideoLimit`)
 *
 * 🔴 Ως τον Β4 ο κριτής κοίταζε **μόνο** το δηλωμένο MIME: ένα HEVC `.mp4` πρώτο στη σειρά του ανθρώπου έπιανε τη
 * **μία** θέση (`LISTING_VIDEO_MAX_COUNT`), ο ψήστης το αρνιόταν, και η αγγελία δημοσιευόταν **χωρίς** βίντεο — ενώ
 * δεύτερο, έγκυρο H.264 υπήρχε. Με τη `LISTING_VIDEO_KNOWN_REFUSAL = 'exclude'` η θέση πάει στο επόμενο έγκυρο.
 *
 * ⚠️ Οι υποψήφιοι φτιάχνονται σε **συναρτήσεις**: σταθερή στο σώμα του `describe` που πετά ρίχνει όλο το αρχείο.
 */

import { FILE_CATEGORIES } from '@/config/domain-constants';
import { LISTING_VIDEO_CONTENT_TYPE } from '@/lib/listings/listing-video-policy';
import type { VideoFacts } from '@/lib/media/video-facts';

import type { AgencyMediaCandidate } from '../agency-media-publication';
import { orderedPublishableAgencyMedia } from '../agency-media-selection';

const LISTING = 'prop_a0000009-7777-4aaa-8aaa-000000000009';
const COMPANY = 'comp_9c7c1a50-f370-466d-bdf7-aa7b2b2d7757';

const facts = (codec: VideoFacts['codec']): VideoFacts => ({
  codec,
  durationSec: 30,
  width: 1920,
  height: 1080,
  fastStart: true,
});

function video(id: string, videoFacts: VideoFacts | null | undefined): AgencyMediaCandidate {
  return {
    id,
    entityType: 'property',
    storagePath: `companies/${COMPANY}/entities/property/${LISTING}/videos/${id}.mp4`,
    category: FILE_CATEGORIES.VIDEOS,
    classification: 'public',
    contentType: LISTING_VIDEO_CONTENT_TYPE,
    status: 'ready',
    createdAt: '2026-12-06T10:00:00.000Z',
    lifecycleState: 'active',
    isDeleted: false,
    ...(videoFacts === undefined ? {} : { videoFacts }),
  } as AgencyMediaCandidate;
}

const HEVC_ID = 'file_hevc0000-0000-4000-8000-000000000001';
const H264_ID = 'file_h2640000-0000-4000-8000-000000000002';

function idsFor(first: AgencyMediaCandidate, second: AgencyMediaCandidate): readonly string[] {
  return orderedPublishableAgencyMedia([first, second], { order: [first.id, second.id], floorplans: [] }).map(
    (file) => file.id,
  );
}

describe('ADR-957 §3.9 Β4 — η θέση βίντεο πάει στο πρώτο ΕΓΚΥΡΟ, όχι στο πρώτο δηλωμένο', () => {
  it('Θ1 — HEVC πρώτο στη σειρά, H.264 δεύτερο ⇒ φεύγει το H.264', () => {
    expect(idsFor(video(HEVC_ID, facts('hevc')), video(H264_ID, facts('h264')))).toEqual([H264_ID]);
  });

  it.each<VideoFacts['codec']>(['vp9', 'av1', 'other'])('Θ2 — %s πρώτο ⇒ δεν πιάνει τη θέση', (codec) => {
    expect(idsFor(video(HEVC_ID, facts(codec)), video(H264_ID, facts('h264')))).toEqual([H264_ID]);
  });

  it('Θ3 — απόν videoFacts (δεν μετρήθηκε ακόμη) ⇒ ο προέλεγχος σιωπά, αποφασίζει ο ψήστης όπως πριν', () => {
    expect(idsFor(video(HEVC_ID, undefined), video(H264_ID, facts('h264')))).toEqual([HEVC_ID]);
  });

  it('Θ4 — videoFacts: null (δεν διαβάζεται ως ISO-BMFF) ⇒ ο προέλεγχος σιωπά', () => {
    expect(idsFor(video(HEVC_ID, null), video(H264_ID, facts('h264')))).toEqual([HEVC_ID]);
  });

  it('Θ5 — δύο έγκυρα H.264 ⇒ το όριο του ενός ισχύει ακόμη (φεύγει το πρώτο στη σειρά)', () => {
    expect(idsFor(video(HEVC_ID, facts('h264')), video(H264_ID, facts('h264')))).toEqual([HEVC_ID]);
  });
});
