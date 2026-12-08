/**
 * ⚓ Ο τύπος θέσης στάθμευσης στο σύνορο του API — **η ΡΙΖΑ, όχι `z.string()`** (ADR-696 Φ4δ-2).
 *
 * Ως τις 2026-12-08 το POST `/api/parking` και το PATCH `/api/parking/[id]` δέχονταν τον τύπο μέσω του κοινού
 * σχήματος των αποθηκών (`type: z.string().max(50)`) ⇒ **οποιοδήποτε** κείμενο γραφόταν στο Firestore, ενώ ο mapper
 * ανάγνωσης το πετούσε ως `undefined`. Πλέον `z.enum(PARKING_TYPES)` και στα δύο, μετά το spread του κοινού.
 *
 *  1. PATCH: το **πραγματικό** σχήμα (`[id]/_update-fields.ts`).
 *  2. POST: το σχήμα ζει μέσα στο route file (το Next δεν εξάγει άλλα ονόματα) ⇒ καλωδίωση στην πηγή, **και** ότι
 *     η δήλωση έρχεται ΜΕΤΑ το spread (αλλιώς το `z.string()` του κοινού θα υπερίσχυε σιωπηλά).
 *  3. Ανάγνωση: ο mapper κρατά έξω ό,τι δεν είναι τύπος της ρίζας.
 */

import { readFileSync } from 'fs';
import { join } from 'path';

import { UpdateParkingSchema } from '@/app/api/parking/[id]/_update-fields';
import { mapParkingDoc } from '@/lib/firestore-mappers';
import { PARKING_TYPES } from '@/types/parking';

describe('PATCH /api/parking/[id] — ο τύπος κρίνεται από τη ρίζα', () => {
  const parsePatch = (type: unknown) => UpdateParkingSchema.safeParse({ type });

  it.each(PARKING_TYPES)('τύπος της ρίζας «%s» ⇒ περνά', (type) => {
    expect(parsePatch(type).success).toBe(true);
  });

  it.each(['underground', 'vip', 'reserved', '', 'Standard'])('🔴 «%s» ⇒ 400 (ως τις 2026-12-08 γραφόταν σιωπηλά)', (raw) => {
    expect(parsePatch(raw).success).toBe(false);
  });

  it('απουσία ⇒ περνά (το πεδίο δεν αγγίζεται)', () => {
    expect(UpdateParkingSchema.safeParse({}).success).toBe(true);
  });
});

describe('καλωδίωση POST — το route ζητά τη ρίζα, ΜΕΤΑ το κοινό spread', () => {
  const source = readFileSync(join(__dirname, '..', '..', '..', 'app', 'api', 'parking', 'route.ts'), 'utf8');

  it('POST /api/parking ⇒ `type: z.enum(PARKING_TYPES).optional()` μετά το `...SPACE_COMMON_CREATE_FIELDS`', () => {
    const spread = source.search(/^\s*\.\.\.SPACE_COMMON_CREATE_FIELDS,$/m);
    const typeField = source.search(/^\s*type: z\.enum\(PARKING_TYPES\)\.optional\(\),$/m);
    expect(spread).toBeGreaterThan(-1);
    expect(typeField).toBeGreaterThan(spread);
  });
});

describe('mapParkingDoc — ο τύπος στην ανάγνωση', () => {
  const typeOf = (type: unknown) => mapParkingDoc('p1', { type }).type;

  it('τύπος της ρίζας ⇒ αυτούσιος', () => {
    expect(typeOf('electric')).toBe('electric');
  });

  it('🔴 τιμή εκτός ρίζας ⇒ `undefined` (δεν διαρρέει στον τύπο)', () => {
    expect(typeOf('underground')).toBeUndefined();
    expect(typeOf(42)).toBeUndefined();
  });
});
