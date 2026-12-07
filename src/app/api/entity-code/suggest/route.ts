/**
 * =============================================================================
 * 🏢 ENTERPRISE: Entity Code Suggestion API (ADR-233)
 * =============================================================================
 *
 * GET /api/entity-code/suggest?entityType=unit&buildingId=xxx&floorLevel=1&propertyType=apartment
 *
 * Returns the next suggested entity code based on existing entities
 * in the same building, floor, and type combination.
 *
 * @see ADR-233 — Entity Coding System
 */

import { NextRequest } from 'next/server';
import { requireAdminFirestore } from '@/lib/api/admin-db';
import { COLLECTIONS } from '@/config/firestore-collections';
import { FIELDS } from '@/config/firestore-field-constants';
import { withAuth } from '@/lib/auth';
import type { AuthContext, PermissionCache } from '@/lib/auth';
import { requireBuildingInTenant } from '@/lib/auth/tenant-isolation';
import { ApiError, apiSuccess, type ApiSuccessResponse } from '@/lib/api/ApiErrorHandler';
import { withStandardRateLimit } from '@/lib/middleware/with-rate-limit';
import {
  formatFloorCode,
  resolveTypeCode,
  formatEntityCode,
  parseEntityCode,
} from '@/services/entity-code.service';
import { extractBuildingLetter } from '@/config/entity-code-config';
import { normalizePropertyType } from '@/constants/property-type-aliases';
import { isParkingLocationZone } from '@/types/parking';
import { createModuleLogger } from '@/lib/telemetry';

const logger = createModuleLogger('EntityCodeSuggest');

// =============================================================================
// TYPES
// =============================================================================

interface SuggestResponse {
  suggestedCode: string;
  sequence: number;
  buildingLetter: string;
  typeCode: string;
  floorCode: string;
}

// =============================================================================
// GET — Suggest entity code
// =============================================================================

export const GET = withStandardRateLimit(
  withAuth<ApiSuccessResponse<SuggestResponse>>(
    async (request: NextRequest, ctx: AuthContext, _cache: PermissionCache) => {
      const adminDb = requireAdminFirestore();

      const { searchParams } = new URL(request.url);
      const entityType = searchParams.get('entityType') as 'property' | 'parking' | 'storage';
      const buildingId = searchParams.get('buildingId');
      const floorLevelStr = searchParams.get('floorLevel');
      // 🔴 **ΚΑΝΟΝΙΚΟΠΟΙΗΣΗ, ΟΧΙ ΙΣΧΥΡΙΣΜΟΣ** (ADR-842 §7.6.12 / §8 #11): παράμετρος
      //    **URL** — ό,τι πληκτρολογήσει οποιοσδήποτε. Ένα `as` εδώ ήταν κυριολεκτικά
      //    «πίστεψε τον πελάτη», και έστελνε αυθαίρετο κείμενο στη γεννήτρια κωδικών.
      const propertyType = normalizePropertyType(searchParams.get('propertyType'));
      //    Ίδιο για τη ζώνη parking: άγνωστη τιμή ⇒ αγνοείται (⇒ προεπιλογή `PK`), όπως η απουσία της.
      const rawZone = searchParams.get('locationZone');
      const locationZone = isParkingLocationZone(rawZone) ? rawZone : null;

      // Validation
      if (!entityType || !['property', 'parking', 'storage'].includes(entityType)) {
        throw new ApiError(400, 'entityType must be property, parking, or storage');
      }
      if (!buildingId) {
        throw new ApiError(400, 'buildingId is required');
      }

      const floorLevel = floorLevelStr !== null ? parseInt(floorLevelStr, 10) : 0;

      // Resolve type code
      const typeCode = resolveTypeCode(
        entityType,
        propertyType ?? undefined,
        locationZone ?? undefined
      );
      if (!typeCode) {
        throw new ApiError(400, 'Cannot resolve type code for the given parameters');
      }

      // 🔒 ADR-829 §7.1 — το κτίριο έρχεται από το URL: ξένο = ανύπαρκτο. Χωρίς φράχτη, κάθε ρόλος με το δικαίωμα μάθαινε
      // ύπαρξη, γράμμα και πλήθος ξένου κτιρίου, και το παρακάτω ερώτημα κρίνει μόνο με το `buildingId`.
      const building = await requireBuildingInTenant({ ctx, buildingId, path: '/api/entity-code/suggest' });
      const buildingName = building.name || '?';
      const buildingCode = building.code || undefined;
      // ADR-233 §3.4: prefer locked `code` field, fall back to free-text `name`
      const buildingLetter = extractBuildingLetter({ code: buildingCode, name: buildingName });

      // Floor code
      const floorCode = formatFloorCode(floorLevel);

      // Find next sequence by counting existing entities
      const nextSequence = await findNextSequence(
        adminDb,
        entityType,
        buildingId,
        typeCode,
        floorCode,
        floorLevel
      );

      const suggestedCode = formatEntityCode(buildingLetter, typeCode, floorCode, nextSequence);

      logger.info('Suggested entity code', {
        entityType,
        buildingId,
        floorLevel,
        typeCode,
        suggestedCode,
      });

      return apiSuccess<SuggestResponse>({
        suggestedCode,
        sequence: nextSequence,
        buildingLetter,
        typeCode,
        floorCode,
      });
    },
    { permissions: 'units:units:view' }
  )
);

// =============================================================================
// SEQUENCE FINDER — Scans existing entities to determine next number
// =============================================================================

/**
 * Finds the next available sequence number by scanning existing entities.
 *
 * Strategy: Query all entities in the same building+floor, extract their codes,
 * and find the maximum sequence for the given type code.
 */
async function findNextSequence(
  adminDb: FirebaseFirestore.Firestore,
  entityType: 'property' | 'parking' | 'storage',
  buildingId: string,
  typeCode: string,
  floorCode: string,
  floorLevel: number
): Promise<number> {
  // Determine collection and code field based on entity type
  let collectionName: string;
  let codeField: string;

  switch (entityType) {
    case 'property':
      collectionName = COLLECTIONS.PROPERTIES;
      codeField = 'code';
      break;
    case 'parking':
      collectionName = COLLECTIONS.PARKING_SPACES;
      codeField = 'code';
      break;
    case 'storage':
      collectionName = COLLECTIONS.STORAGE;
      codeField = 'code';
      break;
  }

  // Query all entities in this building + floor
  let queryRef = adminDb.collection(collectionName)
    .where(FIELDS.BUILDING_ID, '==', buildingId);

  // For properties, we can also filter by floor
  if (entityType === 'property') {
    queryRef = queryRef.where('floor', '==', floorLevel);
  }

  const snapshot = await queryRef.get();

  let maxSequence = 0;

  // Scan each entity's code to find max sequence for this type+floor
  for (const doc of snapshot.docs) {
    const data = doc.data();
    // ADR-233: Check dedicated code field first, fall back to legacy fields for backward compat
    const code = (data[codeField] as string | undefined)
      || (entityType === 'parking' ? data['number'] as string | undefined : undefined)
      || (entityType === 'storage' ? data['name'] as string | undefined : undefined);
    if (!code) continue;

    const parsed = parseEntityCode(code);
    if (!parsed) continue;

    // Match type code and floor code
    if (parsed.typeCode === typeCode && parsed.floorCode === floorCode) {
      if (parsed.sequence > maxSequence) {
        maxSequence = parsed.sequence;
      }
    }
  }

  return maxSequence + 1;
}
