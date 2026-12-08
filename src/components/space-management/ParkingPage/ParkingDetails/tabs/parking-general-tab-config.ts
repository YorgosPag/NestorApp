/**
 * parking-general-tab-config — types, option lists and form seeding for
 * `ParkingGeneralTab`.
 *
 * Config-only counterpart of `storage-general-tab-config.ts` (same archetype,
 * different schema — ADR-588 keeps the two forms separate on purpose).
 *
 * @module components/space-management/ParkingPage/ParkingDetails/tabs/parking-general-tab-config
 * @see ADR-588 §General tab — space tab de-duplication (Phase 2)
 */

import type { ParkingSpot, ParkingSpotType } from '@/hooks/useFirestoreParkingSpots';
import { PARKING_LOCATION_ZONES, PARKING_TYPES, type ParkingLocationZone } from '@/types/parking';
import {
  operationalDraftOf,
  type OperationalStatusDraft,
} from '@/lib/spaces/space-operational-draft';
import type { LabelKeyOption } from '@/lib/forms/select-options';
import { parkingTypeLabelKey, parkingZoneLabelKey } from '@/lib/parking/parking-label-keys';
import type { SpaceGeneralTabProps } from '@/components/shared/space-info/space-general-tab-contracts';

// ============================================================================
// INTERFACES
// ============================================================================

export interface ParkingGeneralTabProps extends SpaceGeneralTabProps {
  parking: ParkingSpot;
}

export interface ParkingFormState {
  /**
   * Canonical form field, shared with the other space forms so they can reuse
   * `useSpaceNameSuggestion`. Persisted as the spot's `number` — the mapping
   * happens where the payload is built, not in the state.
   */
  name: string;
  /** ADR-233: Entity coding system */
  code: string;
  type: ParkingSpotType;
  /** ADR-777 §8.60.20 — λειτουργική κατάσταση (`''` = αδήλωτη). */
  operationalStatus: OperationalStatusDraft;
  /** ADR-903 §6 — ο όροφος-φιλοξενών (`''` = κανένας). */
  floorId: string;
  /** ADR-588 Φ4α — ζώνη θέσης, προαιρετική (`''` = καμία· στέλνεται ως `null` στον καθαρισμό). */
  locationZone: ParkingLocationZone | '';
  location: string;
  area: string;
  description: string;
  notes: string;
}

// ============================================================================
// CONSTANTS
// ============================================================================

export const DEFAULT_PARKING_TYPE: ParkingSpotType = 'standard';

/**
 * ADR-696 Φ4δ — οι τύποι θέσης, **παραγόμενοι** από τη ρίζα `PARKING_TYPES`, όπως οι ζώνες. Εδώ ζούσε ομώνυμο
 * `PARKING_TYPES` που **σκίαζε** τη ρίζα, με χειρόγραφα κλειδιά στο υποσύνολο-διπλότυπο `general.types.*`.
 */
export const PARKING_TYPE_OPTIONS: ReadonlyArray<LabelKeyOption<ParkingSpotType>> =
  PARKING_TYPES.map((value) => ({ value, labelKey: parkingTypeLabelKey(value) }));

/**
 * ADR-588 Φ4α — οι ζώνες θέσης, **παραγόμενες** από τη ρίζα `PARKING_LOCATION_ZONES` (καμία δεύτερη απαρίθμηση,
 * CHECK 3.73). Κλειδί από τον ΕΝΑ βοηθό `parkingZoneLabelKey` (με ns, ADR-588 Φ4γ).
 */
export const PARKING_ZONE_OPTIONS: ReadonlyArray<LabelKeyOption<ParkingLocationZone>> =
  PARKING_LOCATION_ZONES.map((value) => ({ value, labelKey: parkingZoneLabelKey(value) }));

/**
 * «Καμία ζώνη» = **δηλωμένη** τιμή του επιλογέα, ποτέ `''`: το Radix Select δεσμεύει το κενό (CHECK 3.48) και χωρίς
 * ρητή επιλογή μια δηλωμένη ζώνη **δεν αδειάζει** από το UI. Μοτίβο `ImportPriceTarget` (`NO_TARGET`).
 * Ζει **μόνο** στο σύνορο του επιλογέα: η φόρμα κρατά `''`, ο server παίρνει `null`.
 */
export const NO_PARKING_ZONE = 'none';
export type ParkingZoneChoice = ParkingLocationZone | typeof NO_PARKING_ZONE;

export const PARKING_ZONE_CHOICES: ReadonlyArray<LabelKeyOption<ParkingZoneChoice>> = [
  { value: NO_PARKING_ZONE, labelKey: 'parking:locationZone.none' },
  ...PARKING_ZONE_OPTIONS,
];

/** Φόρμα → επιλογέας: η αδήλωτη ζώνη φαίνεται ως «Καμία». */
export function zoneChoiceOf(zone: ParkingLocationZone | ''): ParkingZoneChoice {
  return zone === '' ? NO_PARKING_ZONE : zone;
}

/** Επιλογέας → φόρμα: «Καμία» ⇒ `''` (που το PATCH στέλνει ως `null`). */
export function zoneOfChoice(choice: ParkingZoneChoice): ParkingLocationZone | '' {
  return choice === NO_PARKING_ZONE ? '' : choice;
}

// ============================================================================
// HELPERS
// ============================================================================

export function buildFormState(parking: ParkingSpot): ParkingFormState {
  return {
    name: parking.number || '',
    code: parking.code || '',
    type: parking.type || DEFAULT_PARKING_TYPE,
    operationalStatus: operationalDraftOf(parking),
    floorId: parking.floorId || '',
    // Ο αναγνώστης (mapper) επιστρέφει ήδη μόνο έγκυρη ζώνη ή `null` — καμία δεύτερη επικύρωση εδώ.
    locationZone: parking.locationZone ?? '',
    location: parking.location || '',
    area: parking.area !== undefined ? String(parking.area) : '',
    description: parking.description || '',
    notes: parking.notes || '',
  };
}
