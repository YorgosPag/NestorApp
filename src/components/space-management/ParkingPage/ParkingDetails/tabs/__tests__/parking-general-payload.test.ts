/**
 * ADR-588 Φ4α — η ζώνη θέσης στα σώματα POST/PATCH του `ParkingGeneralTab` (καθαρό, χωρίς DOM).
 * Σημεία επαφής με την 44 (zod των routes):
 * - Ε2: το POST δεν στέλνει ΠΟΤΕ `''` (αδήλωτη ⇒ το κλειδί απουσιάζει).
 * - Ε3: ο καθαρισμός στο PATCH πάει ως `null`, ποτέ `''` (που το zod απορρίπτει με 400).
 * - Ο φύλακας «Καμία» (`NO_PARKING_ZONE`) ζει μόνο στον επιλογέα: δεν φτάνει ΠΟΤΕ στον server.
 */

import { readFileSync } from 'fs';
import { join } from 'path';

import type { ParkingSpot } from '@/types/parking';
import { PARKING_LOCATION_ZONES } from '@/types/parking';

import {
  NO_PARKING_ZONE,
  PARKING_ZONE_CHOICES,
  PARKING_ZONE_OPTIONS,
  buildFormState,
  zoneChoiceOf,
  zoneOfChoice,
} from '../parking-general-tab-config';
import { buildParkingDraft, buildParkingPatch } from '../parking-general-payload';

const spot = (extra: Partial<ParkingSpot> = {}): ParkingSpot => ({ id: 'p1', number: 'P-1', type: 'standard', ...extra });

const readLocale = (lang: 'el' | 'en'): { locationZone: Record<string, string> } =>
  JSON.parse(readFileSync(join(process.cwd(), 'src', 'i18n', 'locales', lang, 'parking.json'), 'utf8'));

describe('parking-general — ζώνη θέσης', () => {
  it('Ζ1: buildFormState — έγκυρη ζώνη αυτούσια · null/απούσα ⇒ ""', () => {
    expect(buildFormState(spot({ locationZone: 'underground' })).locationZone).toBe('underground');
    expect(buildFormState(spot({ locationZone: null })).locationZone).toBe('');
    expect(buildFormState(spot()).locationZone).toBe('');
  });

  it('Ζ2: draft με ζώνη ⇒ payload.locationZone', () => {
    const form = { ...buildFormState(spot()), name: 'P-2', locationZone: 'pilotis' as const };
    expect(buildParkingDraft(form, null).payload.locationZone).toBe('pilotis');
  });

  it('Ζ3: draft χωρίς ζώνη ⇒ το κλειδί ΑΠΟΥΣΙΑΖΕΙ (ούτε "", ούτε null)', () => {
    const form = { ...buildFormState(spot()), name: 'P-2' };
    expect(buildParkingDraft(form, null).payload).not.toHaveProperty('locationZone');
  });

  it('Ζ4: patch αλλαγή pilotis → rooftop ⇒ { locationZone: "rooftop" }', () => {
    const parking = spot({ locationZone: 'pilotis' });
    const form = { ...buildFormState(parking), locationZone: 'rooftop' as const };
    expect(buildParkingPatch(form, parking, {}).payload).toEqual({ locationZone: 'rooftop' });
  });

  it('Ζ5: patch καθαρισμός pilotis → "" ⇒ locationZone === null (όχι "")', () => {
    const parking = spot({ locationZone: 'pilotis' });
    const form = { ...buildFormState(parking), locationZone: '' as const };
    expect(buildParkingPatch(form, parking, {}).payload).toEqual({ locationZone: null });
  });

  it('Ζ6: patch αμετάβλητο (και null ↔ "") ⇒ κενό', () => {
    const zoned = spot({ locationZone: 'rooftop' });
    expect(buildParkingPatch(buildFormState(zoned), zoned, {}).isEmpty).toBe(true);
    const cleared = spot({ locationZone: null });
    expect(buildParkingPatch(buildFormState(cleared), cleared, {}).isEmpty).toBe(true);
  });

  it('Ζ7: οι επιλογές = η ρίζα, ίδια σειρά· κάθε κλειδί υπάρχει σε el ΚΑΙ en', () => {
    expect(PARKING_ZONE_OPTIONS.map((o) => o.value)).toEqual([...PARKING_LOCATION_ZONES]);
    expect(PARKING_ZONE_CHOICES.map((o) => o.value)).toEqual([NO_PARKING_ZONE, ...PARKING_LOCATION_ZONES]);
    for (const lang of ['el', 'en'] as const) {
      const zones = readLocale(lang).locationZone;
      for (const { labelKey } of PARKING_ZONE_CHOICES) {
        const leaf = labelKey.replace(/^parking:locationZone\./, '');
        expect(labelKey.startsWith('parking:locationZone.')).toBe(true);
        expect(typeof zones[leaf]).toBe('string');
      }
    }
  });

  it('Ζ8: «Καμία» ⇄ "" στο σύνορο του επιλογέα — ο φύλακας δεν είναι ζώνη', () => {
    expect(zoneChoiceOf('')).toBe(NO_PARKING_ZONE);
    expect(zoneChoiceOf('pilotis')).toBe('pilotis');
    expect(zoneOfChoice(NO_PARKING_ZONE)).toBe('');
    expect(zoneOfChoice('rooftop')).toBe('rooftop');
    expect((PARKING_LOCATION_ZONES as readonly string[]).includes(NO_PARKING_ZONE)).toBe(false);
  });
});
