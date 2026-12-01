/**
 * ADR-866 §2.15 Φ1 — **ο καταχωρητής θέσεων μέσων** (`listing-media-slots`).
 *
 *   Σ1  ποιες θέσεις ισχύουν ανά κλάση — με τους ΥΠΑΡΧΟΝΤΕΣ κριτές (`uploadableDrawingsOf` · `ownsItsGround`), και πάνω
 *       στην κανονικοποίηση του είδους (ωμό «Μονοκατοικία» = `detached_house`)
 *   Σ2  κατάσταση από τη ΔΗΜΟΣΙΑ αγγελία: «δεν ξέρω» (`unpublished`) ≠ «λείπει» (`empty`) · τοπογραφικό ≠ κάτοψη
 *   Σ3  κριτής Α7: ανάγλυφο/σχέδιο που μάντεψε μηχανή χωρίς έγκριση ΔΕΝ μετρά ως δημοσιευμένο
 *   Σ4  ολικότητα: κάθε αναγνωριστικό έχει ορισμό, κανένας ορισμός χωρίς αναγνωριστικό
 */

import { listing } from '@/lib/demand/__tests__/demand-fixtures';
import type { PublicListingLookup } from '@/services/realtime/hooks/public-listings-source';
import type { ListingFloorplan, ListingTourPresence, PublicListing } from '@/types/public-listing';

import type { ListingDrawingKind } from '../listing-drawing-kind';
import {
  LISTING_MEDIA_SLOT_IDS,
  LISTING_MEDIA_SLOTS,
  applicableMediaSlots,
  mediaSlotApplies,
  mediaSlotStatus,
} from '../listing-media-slots';

const AT = '2026-12-01T00:00:00.000Z';

const drawing = (kind: ListingDrawingKind | null, provenance = 'declared'): ListingFloorplan => ({
  provenance,
  at: AT,
  ...(provenance === 'inferred' ? { confirmedAt: null } : {}),
  value: { url: `https://shelf/${String(kind)}.webp`, width: 10, height: 10, altKey: 'k', sources: [], drawing: kind },
} as ListingFloorplan);

/** Μόνο το πλήθος μετρά για τη θέση — το σχήμα της φωτογραφίας δεν είναι αντικείμενο αυτής της σουίτας. */
const photos = (count: number): PublicListing['gallery'] =>
  Array.from({ length: count }, (_, i) => ({ url: `https://shelf/p${i}.webp` })) as unknown as PublicListing['gallery'];

const terrain = (provenance: 'declared' | 'inferred'): PublicListing['terrain'] =>
  ({ provenance, value: {}, at: AT, ...(provenance === 'inferred' ? { confirmedAt: null } : {}) }) as unknown as PublicListing['terrain'];

const TOUR: ListingTourPresence = { visibility: 'public' };

const found = (overrides: Partial<PublicListing>): PublicListingLookup => ({ state: 'found', listing: listing(overrides) });

describe('Σ1 ποιες θέσεις ισχύουν', () => {
  it.each([
    ['apartment', ['photos', 'floorPlan', 'tour360']],
    ['plot', ['photos', 'plotPlan', 'terrain', 'tour360']],
    ['Οικόπεδο', ['photos', 'plotPlan', 'terrain', 'tour360']],
    ['villa', ['photos', 'floorPlan', 'plotPlan', 'terrain', 'tour360']],
    ['detached_house', ['photos', 'floorPlan', 'plotPlan', 'terrain', 'tour360']],
    ['Μονοκατοικία', ['photos', 'floorPlan', 'plotPlan', 'terrain', 'tour360']],
    [undefined, ['photos', 'floorPlan', 'tour360']],
  ] as const)('%p ⇒ %p', (type, slots) => {
    expect(applicableMediaSlots(type)).toEqual(slots);
  });

  it('η σειρά ακολουθεί το λεξιλόγιο (= σειρά οθόνης), ποτέ τη σειρά του κριτή', () => {
    const order = applicableMediaSlots('villa').map((id) => LISTING_MEDIA_SLOT_IDS.indexOf(id));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('διαμέρισμα: ούτε ανάγλυφο ούτε τοπογραφικό', () => {
    expect(mediaSlotApplies('terrain', 'apartment')).toBe(false);
    expect(mediaSlotApplies('plotPlan', 'apartment')).toBe(false);
  });
});

describe('Σ2 κατάσταση από τη δημόσια αγγελία', () => {
  it('φορτώνει ⇒ loading', () => {
    expect(mediaSlotStatus('photos', { state: 'loading' })).toStrictEqual({ kind: 'loading' });
  });

  it.each([{ state: 'absent' }, { state: 'error', message: 'x' }] as const)(
    '%p ⇒ unpublished — «δεν ξέρω», ΠΟΤΕ «λείπει»',
    (lookup) => {
      for (const id of LISTING_MEDIA_SLOT_IDS) expect(mediaSlotStatus(id, lookup)).toStrictEqual({ kind: 'unpublished' });
    },
  );

  it('δημοσιευμένη χωρίς τίποτα ⇒ κάθε θέση empty', () => {
    const lookup = found({ gallery: [], floorplans: [], terrain: null, tour: null });
    for (const id of LISTING_MEDIA_SLOT_IDS) expect(mediaSlotStatus(id, lookup)).toStrictEqual({ kind: 'empty' });
  });

  it('μετρά ό,τι φτάνει στον αγοραστή', () => {
    const lookup = found({
      gallery: photos(3),
      floorplans: [drawing('floor-plan'), drawing(null), drawing('plot-plan')],
      terrain: terrain('declared'),
      tour: TOUR,
    });
    expect(mediaSlotStatus('photos', lookup)).toStrictEqual({ kind: 'published', count: 3 });
    // `null` («δεν ρωτήθηκε») πάει στις κατόψεις όπως πάντα· το τοπογραφικό ΔΕΝ μετρά ως κάτοψη.
    expect(mediaSlotStatus('floorPlan', lookup)).toStrictEqual({ kind: 'published', count: 2 });
    expect(mediaSlotStatus('plotPlan', lookup)).toStrictEqual({ kind: 'published', count: 1 });
    expect(mediaSlotStatus('terrain', lookup)).toStrictEqual({ kind: 'published', count: 1 });
    expect(mediaSlotStatus('tour360', lookup)).toStrictEqual({ kind: 'published', count: 1 });
  });
});

describe('Σ3 κριτής Α7 — η μαντεψιά μηχανής δεν είναι δημοσίευση', () => {
  it('ανάγλυφο χωρίς έγκριση ⇒ empty', () => {
    expect(mediaSlotStatus('terrain', found({ terrain: terrain('inferred') }))).toStrictEqual({ kind: 'empty' });
  });

  it('κάτοψη χωρίς έγκριση ⇒ δεν μετρά', () => {
    expect(mediaSlotStatus('floorPlan', found({ floorplans: [drawing('floor-plan', 'inferred')] })))
      .toStrictEqual({ kind: 'empty' });
  });
});

describe('Σ4 ολικότητα', () => {
  it('αναγνωριστικά ≡ ορισμοί', () => {
    expect(Object.keys(LISTING_MEDIA_SLOTS).sort()).toEqual([...LISTING_MEDIA_SLOT_IDS].sort());
  });

  it('κάθε θέση σχεδίου δηλώνει το ΔΙΚΟ της είδος σχεδίου', () => {
    expect(LISTING_MEDIA_SLOTS.floorPlan.input).toStrictEqual({ kind: 'drawing', drawing: 'floor-plan' });
    expect(LISTING_MEDIA_SLOTS.plotPlan.input).toStrictEqual({ kind: 'drawing', drawing: 'plot-plan' });
  });
});
