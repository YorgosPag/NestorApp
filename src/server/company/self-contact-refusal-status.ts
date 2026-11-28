import 'server-only';

/**
 * @fileoverview **Η ΜΙΑ αντιστοίχιση «άρνηση επαφής του χώρου → HTTP status»** (ADR-951) — για τα routes
 *   `/api/companies/self-contact` και `/api/companies/self-contact/logo-preview`.
 * @module server/company/self-contact-refusal-status
 *
 * Οι αρνήσεις κατάστασης (σύγκρουση) ⇒ **409**· οι αρνήσεις εισόδου (μη επεξεργάσιμο) ⇒ **422**.
 */

import type { SelfContactRefusal } from '@/types/company-self-contact';

const CONFLICT_REFUSALS: ReadonlySet<SelfContactRefusal> = new Set(['already-linked', 'contact-inactive', 'tax-id-taken']);

export function selfContactRefusalStatus(refusal: SelfContactRefusal): 409 | 422 {
  return CONFLICT_REFUSALS.has(refusal) ? 409 : 422;
}
