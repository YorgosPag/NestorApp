/**
 * ADR-588 Φ4γ · ADR-696 — το ΕΝΑ «τιμή ⇒ κλειδί ετικέτας» για τύπο και ζώνη θέσης.
 * Κ1: κάθε τιμή της ρίζας δίνει κλειδί με ns που ΥΠΑΡΧΕΙ σε el ΚΑΙ en (όχι το παλιό `parking.X.Y` που τυπωνόταν ωμό).
 * Κ1: και ο κάδος «χωρίς τύπο» (`UNKNOWN_PARKING_TYPE_BUCKET`) έχει κλειδί που υπάρχει σε el ΚΑΙ en.
 * Κ3: ο κάδος «χωρίς τύπο» ⇒ `parking:types.unknown`· τιμή που δεν είναι ούτε τύπος ούτε ο κάδος ⇒ `null`, ποτέ ψεύτικο κλειδί.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';

import { PARKING_LOCATION_ZONES, PARKING_TYPES } from '@/types/parking';

import {
  UNKNOWN_PARKING_TYPE_BUCKET,
  parkingTypeLabelKey,
  parkingTypeLabelKeyOf,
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
    const unknownKey = parkingTypeLabelKeyOf(UNKNOWN_PARKING_TYPE_BUCKET);
    expect(unknownKey).toBe('parking:types.unknown');
    expect(typeof resolve(locale, unknownKey ?? '')).toBe('string');
  });

  it('Κ3: τιμή-κάδος ⇒ κλειδί μόνο αν είναι τύπος θέσης ή ο κάδος «χωρίς τύπο»· αλλιώς null', () => {
    expect(parkingTypeLabelKeyOf('electric')).toBe('parking:types.electric');
    expect(parkingTypeLabelKeyOf(UNKNOWN_PARKING_TYPE_BUCKET)).toBe('parking:types.unknown');
    expect(parkingTypeLabelKeyOf('')).toBeNull();
    expect(parkingTypeLabelKeyOf('Unknown')).toBeNull();
    expect(parkingTypeLabelKeyOf('parking.types.electric')).toBeNull();
  });
});
