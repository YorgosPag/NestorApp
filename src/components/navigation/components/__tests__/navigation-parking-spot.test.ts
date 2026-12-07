/**
 * **ΑΓΚΥΡΑ: ΘΕΣΗ ΧΩΡΙΣ `location` ΔΕΝ ΓΙΝΕΤΑΙ «ground»** (ADR-777 §8.60.20.9 #5)
 *
 * 🔴 Η βλάβη: ο mapper της πλοήγησης έγραφε `(spot.location || 'ground') as …`. Ο μόνος αναγνώστης,
 * ο υπότιτλος του `BuildingSpacesTabs` (`spot.location || spot.type || defaultSubtitle`), δεν έφτανε έτσι
 * **ποτέ** στους εφεδρικούς κλάδους και έδειχνε ωμό αγγλικό «ground». Επιπλέον το cast έντυνε ελεύθερο
 * κείμενο με ένα τρίτο, ανεπίσημο λεξιλόγιο (`ground | basement | pilotis`).
 */

// Ο mapper είναι καθαρός· τα hooks του ίδιου module δεν εκτελούνται εδώ.
jest.mock('@/hooks/useFirestoreStorages', () => ({}));
jest.mock('@/hooks/useFirestoreParkingSpots', () => ({}));
jest.mock('@/services/entity-linking', () => ({}));
jest.mock('@/components/navigation/core/NavigationContext', () => ({}));
jest.mock('@/components/navigation/core/hooks/useSelectionCollections', () => ({}));
jest.mock('@/i18n/hooks/useTranslation', () => ({}));

import { toNavigationParkingSpot } from '../useDesktopNavData';

describe('Τ2 — η θέση πλοήγησης κρατά το `location` όπως είναι', () => {
  it('χωρίς location ⇒ undefined (ο υπότιτλος πέφτει στον τύπο), ΟΧΙ «ground»', () => {
    const spot = toNavigationParkingSpot({ id: 'p1', number: 'Θ1', type: 'electric' });
    expect(spot.location).toBeUndefined();
  });

  it('με location ⇒ το ίδιο ελεύθερο κείμενο, χωρίς μετάφραση σε λεξιλόγιο', () => {
    const spot = toNavigationParkingSpot({ id: 'p2', number: 'Θ2', location: 'Υπόγειο -1, δίπλα στον ανελκυστήρα' });
    expect(spot.location).toBe('Υπόγειο -1, δίπλα στον ανελκυστήρα');
  });
});
