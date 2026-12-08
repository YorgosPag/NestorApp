/**
 * Parking PATCH — the parking-only body schema and its field mapper (ADR-696).
 *
 * Lives beside `route.ts` (not inside it) because a Next.js route file may only export
 * handlers/config: kept there, the schema and the mapper could not be tested, and a
 * regression such as `locationZone: z.string()` would have stayed green.
 *
 * @module api/parking/[id]/_update-fields
 * @see ADR-696 space-entity route SSoT
 */

import { z } from 'zod';
import { PARKING_LOCATION_ZONE_FIELD, SPACE_COMMON_UPDATE_FIELDS } from '@/lib/api/space-entity-fields';
import { SPACE_OBJECTIVE_VALUE_POSITION_FIELD } from '@/lib/objective-value/building-space-objective-value';
import { PARKING_POSITIONS } from '@/lib/objective-value/objective-value-types';
import { PARKING_TYPES } from '@/types/parking';

/** Parking-only fields on top of the shared building-space shape. */
export const UpdateParkingSchema = z.object({
  number: z.string().max(50).optional(),
  locationZone: PARKING_LOCATION_ZONE_FIELD.nullable().optional(),
  location: z.string().max(200).nullable().optional(),
  /** ADR-898 §19 — η θέση κατά την ΠΟΛ.1149/1994 (άρθ. 7 §4), όταν τη δηλώνει ο άνθρωπος· `null` = «σβήσε». */
  [SPACE_OBJECTIVE_VALUE_POSITION_FIELD]: z.enum(PARKING_POSITIONS).nullable().optional(),
  ...SPACE_COMMON_UPDATE_FIELDS,
  /** ADR-696 Φ4δ-2 — ο τύπος κρίνεται από τη ΡΙΖΑ (το κοινό σχήμα των αποθηκών δέχεται `z.string()`)· ΜΕΤΑ το spread, για να υπερισχύει. */
  type: z.enum(PARKING_TYPES).optional(),
}).passthrough();

export type UpdateParkingBody = z.infer<typeof UpdateParkingSchema>;

/**
 * Parking-only fields — the shared mapper covers the rest.
 * `undefined` = «not provided» (key omitted) · `null` = «clear» (written as `null`).
 */
export function mapParkingExtraFields(body: UpdateParkingBody): Record<string, unknown> {
  const extra: Record<string, unknown> = {};
  if (body.location !== undefined) extra.location = body.location?.trim() || null;
  if (body.locationZone !== undefined) extra.locationZone = body.locationZone ?? null;
  const position = body[SPACE_OBJECTIVE_VALUE_POSITION_FIELD];
  if (position !== undefined) extra[SPACE_OBJECTIVE_VALUE_POSITION_FIELD] = position;
  return extra;
}
