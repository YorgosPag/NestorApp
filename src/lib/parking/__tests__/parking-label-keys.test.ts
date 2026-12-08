/**
 * ADR-588 Φ4γ · ADR-696 Φ4δ — το ΕΝΑ «τιμή ⇒ κλειδί ετικέτας» για τύπο και ζώνη θέσης.
 * Κ1: κάθε τιμή της ρίζας δίνει κλειδί με ns που ΥΠΑΡΧΕΙ σε el ΚΑΙ en (όχι το παλιό `parking.X.Y` που τυπωνόταν ωμό).
 * Κ1: και ο κάδος «χωρίς τύπο» (`UNKNOWN_PARKING_TYPE_BUCKET`) έχει κλειδί που υπάρχει σε el ΚΑΙ en.
 * Κ3: `parkingTypeDisplayKey` — τύπος της ρίζας ⇒ το κλειδί του· κενό, κάδος ή τιμή εκτός λεξιλογίου ⇒ `types.unknown`,
 *     ποτέ ωμή τιμή, ποτέ ψεύτικο κλειδί, ποτέ εφευρημένο `standard`.
 * Κ4: ΕΝΑ λεξιλόγιο — τα φύλλα του `parking:types` (el ΚΑΙ en) μείον τον κάδο == η ρίζα `PARKING_TYPES`, και στις δύο
 *     κατευθύνσεις. Εδώ ζούσαν 5 νεκρά φύλλα (underground/covered/open/compact/vip) που κανείς δεν έγραφε.
 * Κ5: οι κάδοι ωμών τιμών (aggregator) — τιμή της ρίζας μένει ίδια, οτιδήποτε άλλο ⇒ ο ΕΝΑΣ κάδος.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';

import { PARKING_LOCATION_ZONES, PARKING_TYPES } from '@/types/parking';

import {
  UNKNOWN_PARKING_TYPE_BUCKET,
  UNKNOWN_PARKING_ZONE_BUCKET,
  parkingTypeBucketOf,
  parkingTypeDisplayKey,
  parkingTypeLabelKey,
  parkingZoneBucketOf,
  parkingZoneLabelKey,
} from '../parking-label-keys';

type ParkingLocale = { types: Record<string, unknown>; locationZone: Record<string, unknown> };

function readLocale(lang: 'el' | 'en'): ParkingLocale {
  const file = path.join(process.cwd(), 'src', 'i18n', 'locales', lang, 'parking.json');
  return JSON.parse(fs.readFileSync(file, 'utf8')) as ParkingLocale;
}

/** `parking:<ομάδα>.<φύλλο>` ⇒ η τιμή του locale, ή `undefined`. */
function resolve(locale: ParkingLocale, key: string): unknown {
  const match = /^parking:(types|locationZone)\.(.+)$/.exec(key);
  if (!match) return undefined;
  const group = match[1] as 'types' | 'locationZone';
  return locale[group][match[2]];
}

describe('parking-label-keys', () => {
  it.each(['el', 'en'] as const)('Κ1 (%s): κάθε τύπος και κάθε ζώνη ⇒ κλειδί με ns που υπάρχει στο locale', (lang) => {
    const locale = readLocale(lang);
    for (const type of PARKING_TYPES) {
      const key = parkingTypeLabelKey(type);
      expect(key).toBe(`parking:types.${type}`);
      expect(typeof resolve(locale, key)).toBe('string');
    }
    for (const zone of PARKING_LOCATION_ZONES) {
      const key = parkingZoneLabelKey(zone);
      expect(key).toBe(`parking:locationZone.${zone}`);
      expect(typeof resolve(locale, key)).toBe('string');
    }
    const unknownKey = parkingTypeDisplayKey(UNKNOWN_PARKING_TYPE_BUCKET);
    expect(unknownKey).toBe('parking:types.unknown');
    expect(typeof resolve(locale, unknownKey)).toBe('string');
  });

  it('Κ3: κλειδί προς εμφάνιση — τύπος της ρίζας ⇒ δικό του· οτιδήποτε άλλο ⇒ types.unknown', () => {
    expect(parkingTypeDisplayKey('electric')).toBe('parking:types.electric');
    for (const raw of [undefined, null, '', UNKNOWN_PARKING_TYPE_BUCKET, 'Unknown', 'underground', 'vip', 'parking.types.electric']) {
      expect(parkingTypeDisplayKey(raw)).toBe('parking:types.unknown');
    }
  });

  it.each(['el', 'en'] as const)('Κ4 (%s): τα φύλλα του parking:types μείον τον κάδο == η ρίζα PARKING_TYPES', (lang) => {
    const leaves = Object.keys(readLocale(lang).types).filter((leaf) => leaf !== UNKNOWN_PARKING_TYPE_BUCKET);
    expect([...leaves].sort()).toEqual([...PARKING_TYPES].sort());
  });

  it('Κ5: κάδοι ωμών τιμών — η ρίζα μένει ίδια, οτιδήποτε άλλο ⇒ ο ΕΝΑΣ κάδος', () => {
    for (const type of PARKING_TYPES) expect(parkingTypeBucketOf(type)).toBe(type);
    for (const zone of PARKING_LOCATION_ZONES) expect(parkingZoneBucketOf(zone)).toBe(zone);
    for (const raw of [undefined, null, '', 'underground_x', 42, 'none']) {
      expect(parkingTypeBucketOf(raw)).toBe(UNKNOWN_PARKING_TYPE_BUCKET);
      expect(parkingZoneBucketOf(raw)).toBe(UNKNOWN_PARKING_ZONE_BUCKET);
    }
  });
});
