/**
 * Το ΕΝΑ «τιμή ⇒ κλειδί ετικέτας» για τον τύπο και τη ζώνη θέσης στάθμευσης (ADR-696 · ADR-588 Φ4γ).
 *
 * Το κλειδί επιστρέφεται **με το namespace** (`parking:…`), ώστε να το λύνει σωστά **κάθε** `t`, όποιο κι αν είναι
 * το προεπιλεγμένο του ns (`parking` στις καρτέλες, `COMMON_NAMESPACES` στις πωλήσεις). Ο καλών δεν χρειάζεται να
 * ξέρει πού ζει η ετικέτα. Αντικαθιστά τους χάρτες `PARKING_TYPE_LABELS` / `PARKING_LOCATION_ZONE_LABELS` του
 * `types/parking.ts`: εκείνοι έγραφαν `parking.X.Y` με τελεία, που κανένα `t` δεν λύνει, και τυπώνονταν ωμά.
 *
 * ⚠️ Καθαρό leaf: **καμία** κλήση `t()` εδώ (CHECK 3.34 G). Μόνο κατασκευή κλειδιού.
 *
 * @module lib/parking/parking-label-keys
 */

import { PARKING_TYPES, type ParkingLocationZone, type ParkingSpotType } from '@/types/parking';

/** Το κλειδί ετικέτας ενός τύπου θέσης, π.χ. `parking:types.electric`. */
export function parkingTypeLabelKey(type: ParkingSpotType): `parking:types.${ParkingSpotType}` {
  return `parking:types.${type}`;
}

/** Το κλειδί ετικέτας μιας ζώνης θέσης, π.χ. `parking:locationZone.pilotis`. */
export function parkingZoneLabelKey(zone: ParkingLocationZone): `parking:locationZone.${ParkingLocationZone}` {
  return `parking:locationZone.${zone}`;
}

/**
 * Ο κάδος κατανομής για θέση **χωρίς** τύπο. Ο ΕΝΑΣ ορισμός: τον γράφει το `useParkingStats.getType` και τον
 * διαβάζει εδώ το `parkingTypeLabelKeyOf`, ώστε ο κάδος να λέει «Άγνωστος» και όχι ωμό `unknown`.
 */
export const UNKNOWN_PARKING_TYPE_BUCKET = 'unknown';

/** Κλειδί ετικέτας κάδου τύπου: ένας τύπος θέσης, ή ο κάδος «χωρίς τύπο». */
export type ParkingTypeBucketLabelKey =
  | `parking:types.${ParkingSpotType}`
  | `parking:types.${typeof UNKNOWN_PARKING_TYPE_BUCKET}`;

/**
 * Για τιμή που ΔΕΝ είναι τυπωμένη ως τύπος θέσης (π.χ. κλειδί κάδου κατανομής): το κλειδί ετικέτας, ή `null`
 * όταν η τιμή δεν είναι ούτε τύπος θέσης ούτε ο κάδος `UNKNOWN_PARKING_TYPE_BUCKET`. Τότε ο καλών αποφασίζει τι
 * δείχνει· ποτέ ψεύτικο κλειδί.
 */
export function parkingTypeLabelKeyOf(raw: string): ParkingTypeBucketLabelKey | null {
  if (raw === UNKNOWN_PARKING_TYPE_BUCKET) return `parking:types.${UNKNOWN_PARKING_TYPE_BUCKET}`;
  const type = PARKING_TYPES.find((candidate) => candidate === raw);
  return type ? parkingTypeLabelKey(type) : null;
}
