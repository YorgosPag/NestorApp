/**
 * @fileoverview **Ο πελάτης της προσυμπλήρωσης** (ADR-960 Φ2) — η μία κλήση από τη φόρμα προς την πόρτα.
 * @related ADR-960 §4 Α2/Α8 · `app/api/owner-properties/intake/route.ts` · `./listing-intake-contract.ts` ·
 *   `services/voice/voice-mutation-gateway.ts` (το πρότυπο)
 * @module services/listing-intake/listing-intake-client
 *
 * 🔑 Το `apiClient` βάζει μόνο του `Idempotency-Key` σε κάθε POST με JSON (ADR-853 Ε3): η αυτόματη επανάληψη του
 * πελάτη **δεν** ξαναπληρώνει μοντέλο.
 * 🔑 Η απάντηση είναι **υποψήφιες**· ο καλών τις περνά στο `listingIntakeProposalOf` μαζί με το `getValues()` (Φ1).
 */

import { API_ROUTES } from '@/config/domain-constants';
import { apiClient } from '@/lib/api/enterprise-api-client';

import type { ListingIntakeRequest, ListingIntakeResponse } from './listing-intake-contract';

export async function requestListingIntake(request: ListingIntakeRequest): Promise<ListingIntakeResponse> {
  return apiClient.post<ListingIntakeResponse>(API_ROUTES.OWNER_PROPERTIES.INTAKE, request);
}
