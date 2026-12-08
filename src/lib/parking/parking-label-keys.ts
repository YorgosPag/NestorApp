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

import {
  isParkingLocationZone,
  isParkingSpotType,
  type ParkingLocationZone,
  type ParkingSpotType,
} from '@/types/parking';

/** Το κλειδί ετικέτας ενός τύπου θέσης, π.χ. `parking:types.electric`. */
export function parkingTypeLabelKey(type: ParkingSpotType): `parking:types.${ParkingSpotType}` {
  return `parking:types.${type}`;
}

/** Το κλειδί ετικέτας μιας ζώνης θέσης, π.χ. `parking:locationZone.pilotis`. */
export function parkingZoneLabelKey(zone: ParkingLocationZone): `parking:locationZone.${ParkingLocationZone}` {
  return `parking:locationZone.${zone}`;
}

/**
 * Ο κάδος κατανομής για θέση **χωρίς** τύπο. Ο ΕΝΑΣ ορισμός: τον γράφουν το `useParkingStats.getType` και ο
 * `report-data-aggregator`, και τον διαβάζει εδώ το `parkingTypeDisplayKey`, ώστε ο κάδος να λέει «Άγνωστος».
 */
export const UNKNOWN_PARKING_TYPE_BUCKET = 'unknown';

/**
 * Ο κάδος κατανομής για θέση **χωρίς** ζώνη (ADR-696 Φ4δ). ⚠️ ΔΕΝ είναι το `locationZone.none`: εκείνο είναι
 * **δηλωμένη** τιμή του επιλογέα («Καμία»)· ο κάδος είναι η **απουσία** τιμής.
 */
export const UNKNOWN_PARKING_ZONE_BUCKET = 'unknown';

/**
 * Ο κάδος κατανομής τύπου μιας **ωμής** τιμής (έγγραφο Firestore χωρίς mapper): τύπος της ρίζας ⇒ ο ίδιος· κενό ή
 * τιμή εκτός λεξιλογίου ⇒ ο ΕΝΑΣ κάδος `UNKNOWN_PARKING_TYPE_BUCKET`, ποτέ δικό της κομμάτι στην πίτα.
 */
export function parkingTypeBucketOf(raw: unknown): ParkingSpotType | typeof UNKNOWN_PARKING_TYPE_BUCKET {
  return isParkingSpotType(raw) ? raw : UNKNOWN_PARKING_TYPE_BUCKET;
}

/** Ο κάδος κατανομής ζώνης μιας ωμής τιμής: ζώνη της ρίζας ⇒ η ίδια· κενό ή άγνωστο ⇒ `UNKNOWN_PARKING_ZONE_BUCKET`. */
export function parkingZoneBucketOf(raw: unknown): ParkingLocationZone | typeof UNKNOWN_PARKING_ZONE_BUCKET {
  return isParkingLocationZone(raw) ? raw : UNKNOWN_PARKING_ZONE_BUCKET;
}

/** Κλειδί ετικέτας τύπου προς εμφάνιση: ένας τύπος θέσης, ή ο κάδος «χωρίς τύπο». */
export type ParkingTypeBucketLabelKey =
  | `parking:types.${ParkingSpotType}`
  | `parking:types.${typeof UNKNOWN_PARKING_TYPE_BUCKET}`;

/**
 * Το ΕΝΑ κλειδί ετικέτας τύπου για **κάθε** όψη (κάρτες, κατανομές, αναφορές). Τύπος της ρίζας ⇒ το κλειδί του·
 * οτιδήποτε άλλο (κενό, ο κάδος, ή τιμή εκτός λεξιλογίου) ⇒ `parking:types.unknown` — **ποτέ** ωμή τιμή
 * δεδομένων και **ποτέ** εφευρημένη προεπιλογή (μια τιμή που λείπει δεν γίνεται «Κανονική» στην προβολή).
 */
export function parkingTypeDisplayKey(raw: string | null | undefined): ParkingTypeBucketLabelKey {
  return isParkingSpotType(raw) ? parkingTypeLabelKey(raw) : `parking:types.${UNKNOWN_PARKING_TYPE_BUCKET}`;
}
