/**
 * parking-general-payload — τα σώματα POST/PATCH του `ParkingGeneralTab`.
 *
 * Μετακόμισαν **αυτούσια** από το component (ADR-588 Φ4α), ώστε να κρίνονται από test χωρίς DOM. Ως ιδιωτικές
 * συναρτήσεις του module δεν τις έβλεπε κανένα test.
 *
 * 🔑 Ζώνη θέσης: στη δημιουργία η αδήλωτη **παραλείπεται** (ποτέ `''`)· στην επεξεργασία ο καθαρισμός πάει ως
 *    **`null`** (`nullableTextChanged`), ποτέ `''`, που το zod του PATCH απορρίπτει με 400. Ο φύλακας «Καμία» του
 *    επιλογέα (`NO_PARKING_ZONE`) **δεν φτάνει ποτέ εδώ**: η φόρμα κρατά `''`.
 *
 * @module components/space-management/ParkingPage/ParkingDetails/tabs/parking-general-payload
 * @see ADR-588 §General tab · ADR-696 (ζώνη θέσης)
 */

import type { ParkingSpot } from '@/hooks/useFirestoreParkingSpots';
import {
  createSpaceDraft,
  createSpacePatch,
  type SpacePayloadBuilder,
} from '@/components/shared/space-info/space-payload-builder';
import { DEFAULT_PARKING_TYPE, type ParkingFormState } from './parking-general-tab-config';

/** POST body: the shared space fields plus parking's own identity and location. */
export function buildParkingDraft(form: ParkingFormState, buildingId: string | null): SpacePayloadBuilder {
  const draft = createSpaceDraft(
    { number: form.name.trim(), type: form.type },
    form,
    buildingId,
  );
  draft.optionalText('location', form.location);
  draft.optionalText('locationZone', form.locationZone);
  return draft;
}

/** PATCH body: only the fields that actually changed. */
export function buildParkingPatch(
  form: ParkingFormState,
  parking: ParkingSpot,
  linkPayload: Record<string, unknown>,
): SpacePayloadBuilder {
  const patch = createSpacePatch(form, parking, linkPayload);
  patch.textChanged('number', form.name, parking.number);
  patch.valueChanged('type', form.type, parking.type || DEFAULT_PARKING_TYPE);
  patch.textChanged('location', form.location, parking.location);
  patch.nullableTextChanged('locationZone', form.locationZone, parking.locationZone);
  return patch;
}
