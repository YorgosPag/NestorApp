/**
 * ⚓ Η ζώνη θέσης στάθμευσης — **ΜΙΑ ρίζα, ΕΝΑ σχήμα πεδίου, ΕΝΑΣ guard** (ADR-696).
 *
 * Ως τις 2026-12-07 το POST `/api/parking` είχε χειρόγραφο αντίγραφο των πέντε τιμών, το PATCH
 * `/api/parking/[id]` δεχόταν **οποιοδήποτε** κείμενο ≤100 χαρ., και ο mapper ανάγνωσης, ο report
 * builder, το γράφημα αναφορών και ο πίνακας αντικειμενικής είχαν ο καθένας το δικό του αντίγραφο.
 *
 * Τρία επίπεδα απόδειξης:
 *  1. **Συμπεριφορά** του σχήματος πεδίου· το PATCH με το **πραγματικό** σχήμα και τον **πραγματικό**
 *     mapper του (`[id]/_update-fields.ts`) — `null` ⇒ καθαρίζει.
 *  2. **Καλωδίωση POST** στην πηγή: το σχήμα του ζει μέσα στο route file (το Next δεν εξάγει άλλα
 *     ονόματα), άρα αλλιώς ένα `z.string()` εκεί θα περνούσε πράσινο.
 *  3. **Ανάγνωση**: ο guard και ο mapper κρατούν έξω ό,τι δεν είναι ζώνη.
 */

import { readFileSync } from 'fs';
import { join } from 'path';

import { PARKING_LOCATION_ZONE_FIELD } from '../space-entity-fields';
import { UpdateParkingSchema, mapParkingExtraFields } from '@/app/api/parking/[id]/_update-fields';
import { mapParkingDoc } from '@/lib/firestore-mappers';
import { PARKING_LOCATION_ZONES, isParkingLocationZone } from '@/types/parking';

const POST_FIELD = PARKING_LOCATION_ZONE_FIELD.optional();

describe('PARKING_LOCATION_ZONE_FIELD — το ΕΝΑ σχήμα πεδίου', () => {
  it.each(PARKING_LOCATION_ZONES)('έγκυρη ζώνη «%s» ⇒ περνά', (zone) => {
    expect(PARKING_LOCATION_ZONE_FIELD.safeParse(zone).success).toBe(true);
  });

  it('🔴 άγνωστη ζώνη ⇒ απορρίπτεται', () => {
    expect(PARKING_LOCATION_ZONE_FIELD.safeParse('basement').success).toBe(false);
  });

  it("🔴 κενή συμβολοσειρά ⇒ απορρίπτεται (κανένας καλών δεν στέλνει '')", () => {
    expect(PARKING_LOCATION_ZONE_FIELD.safeParse('').success).toBe(false);
  });

  it('οι τιμές του σχήματος ΕΙΝΑΙ η ρίζα — όχι αντίγραφο', () => {
    expect(PARKING_LOCATION_ZONE_FIELD.options).toEqual([...PARKING_LOCATION_ZONES]);
  });
});

describe('οι τροποποιητές των δύο routes', () => {
  it('POST: απουσία ⇒ περνά · άγνωστη ⇒ 400 · null ⇒ 400', () => {
    expect(POST_FIELD.safeParse(undefined).success).toBe(true);
    expect(POST_FIELD.safeParse('underground').success).toBe(true);
    expect(POST_FIELD.safeParse('basement').success).toBe(false);
    expect(POST_FIELD.safeParse(null).success).toBe(false);
  });

});

describe('PATCH /api/parking/[id] — το ΠΡΑΓΜΑΤΙΚΟ σχήμα και ο ΠΡΑΓΜΑΤΙΚΟΣ mapper', () => {
  const parsePatch = (locationZone: unknown) => UpdateParkingSchema.safeParse({ locationZone });

  it('έγκυρη ζώνη ⇒ περνά και γράφεται', () => {
    const parsed = parsePatch('pilotis');
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(mapParkingExtraFields(parsed.data)).toEqual({ locationZone: 'pilotis' });
  });

  it('🔴 άγνωστη ζώνη ⇒ 400 (ως τις 2026-12-07 γραφόταν σιωπηλά)', () => {
    expect(parsePatch('basement').success).toBe(false);
  });

  it("🔴 '' ⇒ 400", () => {
    expect(parsePatch('').success).toBe(false);
  });

  it('`null` ⇒ περνά ΚΑΙ καθαρίζει: γράφεται `locationZone: null`', () => {
    const parsed = parsePatch(null);
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(mapParkingExtraFields(parsed.data)).toEqual({ locationZone: null });
  });

  it('απουσία ⇒ το πεδίο ΔΕΝ αγγίζεται (κανένα κλειδί στην εγγραφή)', () => {
    const parsed = UpdateParkingSchema.safeParse({});
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(mapParkingExtraFields(parsed.data)).not.toHaveProperty('locationZone');
  });
});

describe('καλωδίωση POST — το route ζητά το ΕΝΑ σχήμα', () => {
  // Το POST σχήμα ζει ακόμη μέσα στο route file (το Next δεν επιτρέπει έξτρα exports) ⇒ η καλωδίωση ελέγχεται στην πηγή.
  it('POST /api/parking ⇒ `PARKING_LOCATION_ZONE_FIELD.optional()`', () => {
    const source = readFileSync(join(__dirname, '..', '..', '..', 'app', 'api', 'parking', 'route.ts'), 'utf8');
    expect(source).toMatch(/^\s*locationZone: PARKING_LOCATION_ZONE_FIELD\.optional\(\),$/m);
  });
});

describe('isParkingLocationZone — ο ΕΝΑΣ guard', () => {
  it.each(PARKING_LOCATION_ZONES)('«%s» ⇒ true', (zone) => {
    expect(isParkingLocationZone(zone)).toBe(true);
  });

  it.each(['', 'basement', 'Pilotis', null, undefined, 3, {}])('🔴 %p ⇒ false', (raw) => {
    expect(isParkingLocationZone(raw)).toBe(false);
  });
});

describe('mapParkingDoc — η ζώνη στην ανάγνωση', () => {
  const zoneOf = (locationZone: unknown) => mapParkingDoc('p1', { locationZone }).locationZone;

  it('έγκυρη ζώνη ⇒ περνά αυτούσια', () => {
    expect(zoneOf('rooftop')).toBe('rooftop');
  });

  it('🔴 άγνωστη ζώνη στο έγγραφο ⇒ `undefined` (δεν διαρρέει στον τύπο)', () => {
    expect(zoneOf('basement')).toBeUndefined();
  });

  it('`null` ⇒ `null` · απουσία ⇒ `undefined`', () => {
    expect(zoneOf(null)).toBeNull();
    expect(zoneOf(undefined)).toBeUndefined();
  });
});
