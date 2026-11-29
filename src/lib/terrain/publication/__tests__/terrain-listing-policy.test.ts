/**
 * ADR-920 §14.13 — **ο ΕΝΑΣ κριτής προβολής εδάφους** (`terrainMaterialFor`).
 *
 *   Π1  γη ⇒ έδαφος ΜΕ ενδεικτικό όγκο (`shown`)
 *   Π2  αυτοτελές κτίσμα με δικό του οικόπεδο ⇒ έδαφος ΧΩΡΙΣ όγκο (`withheld`) — ήδη υπάρχει κτίσμα, ο «όγκος που χωράει» θα ήταν ψέμα
 *   Π3  ωμή παλαιά τιμή (`'Μονοκατοικία'`) ⇒ ίδια απάντηση με την κανονική (ο κριτής κανονικοποιεί)
 *   Π4  δεν κατέχει το έδαφος (διαμέρισμα — ακόμη και ισόγειο με κήπο) · άγνωστο · κενό ⇒ `null`, καμία μαντεψιά
 *
 * Τον ρωτούν ο αναγνώστης (`terrain.reader`) και ο γραφέας της αγγελίας ιδιώτη (`owner-media-publication`): μια
 * αλλαγή εδώ αλλάζει και τους δύο — γι' αυτό ο πίνακας ζει ΕΔΩ, όχι μόνο στους καταναλωτές.
 */

import { terrainMaterialFor } from '../terrain-listing-policy';

describe('terrainMaterialFor', () => {
  it.each([
    ['plot', 'shown'],
    ['villa', 'withheld'],
    ['detached_house', 'withheld'],
    ['Μονοκατοικία', 'withheld'],
  ] as const)('Π1–Π3 %s ⇒ έδαφος με όγκο %s', (type, envelope) => {
    expect(terrainMaterialFor(type)).toStrictEqual({ kind: 'terrain', envelope });
  });

  it.each(['apartment', 'Διαμέρισμα', 'όχι-είδος', '', null, undefined])('Π4 %p ⇒ null', (type) => {
    expect(terrainMaterialFor(type)).toBeNull();
  });
});
