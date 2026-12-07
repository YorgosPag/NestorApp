/**
 * @fileoverview **«Τι λείπει — ποιος το διορθώνει, και ΠΟΥ»** (ADR-956 Δ61).
 *
 * Μεταλλάξεις που πρέπει να πιάσει:
 * - Γ1: το κενό της εγκατάστασης (`no-public-origin`) μπαίνει στα «στην αγγελία σας» — ζητά από τον άνθρωπο ό,τι δεν μπορεί.
 * - Γ2: η σειρά του κριτή χάνεται μέσα σε μια ομάδα.
 * - Γ3: σύνδεσμος σε λάθος σημείο της φόρμας (τιμή ⇒ φωτογραφίες κ.λπ.) ή σύνδεσμος για κενό χωρίς οθόνη.
 * - Γ4: αγγελία γραφείου παίρνει σύνδεσμο προς τη σελίδα ιδιώτη (`/offers/…`) — μαντεμένη πόρτα.
 */

import { OFFER_FORM_TARGETS } from '@/lib/owner-property/owner-property-routes';

import {
  listingVideoGapHref,
  listingVideoGapOwner,
  partitionListingVideoGaps,
} from '../listing-video-gap-guidance';
import type { ListingVideoGap } from '../listing-video-readiness';

const ALL: readonly ListingVideoGap[] = ['not-published', 'photos', 'price', 'no-public-origin'];
const ID = 'ownp_01164974-0dfe-4f3e-9793-aad2a31fc5b7';

describe('listingVideoGapOwner / partitionListingVideoGaps', () => {
  it('Γ1: μόνο η δημόσια διεύθυνση είναι της εγκατάστασης', () => {
    expect(ALL.filter((gap) => listingVideoGapOwner(gap) === 'platform')).toEqual(['no-public-origin']);
  });

  it('Γ2: χωρίζει κρατώντας τη σειρά του κριτή', () => {
    expect(partitionListingVideoGaps(['photos', 'no-public-origin', 'price'])).toEqual({
      listing: ['photos', 'price'],
      platform: ['no-public-origin'],
    });
    expect(partitionListingVideoGaps([])).toEqual({ listing: [], platform: [] });
  });
});

describe('listingVideoGapHref', () => {
  it('Γ3: προσωπική αγγελία ⇒ το σωστό σημείο της σελίδας', () => {
    expect(listingVideoGapHref('photos', ID, 'personal')).toBe(`/offers/${ID}?edit=media`);
    expect(listingVideoGapHref('price', ID, 'personal')).toBe(`/offers/${ID}?edit=offers`);
    expect(listingVideoGapHref('not-published', ID, 'personal')).toBe(`/offers/${ID}?section=overview`);
    expect(listingVideoGapHref('no-public-origin', ID, 'personal')).toBeNull();
  });

  it('Γ3: ο στόχος «offers» είναι δηλωμένος στη φόρμα (αλλιώς ο σύνδεσμος δεν ανοίγει τίποτα)', () => {
    expect(OFFER_FORM_TARGETS).toContain('offers');
  });

  it('Γ4: αγγελία γραφείου ⇒ κανένας σύνδεσμος', () => {
    for (const gap of ALL) expect(listingVideoGapHref(gap, ID, 'company')).toBeNull();
  });
});
