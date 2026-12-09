/**
 * @module services/contacts/contact-save-consequences
 * @enterprise ADR-249 (name cascade) · ADR-964 (ενιαία ταυτότητα επιχείρησης)
 *
 * **Ό,τι ακολουθεί την αποθήκευση μιας επαφής** — παρενέργειες που δεν μπλοκάρουν τον άνθρωπο (N.7.2 #6):
 * - **όνομα**: άλλαξε το εμφανιζόμενο όνομα ⇒ διαδίδεται στις συνδεδεμένες οντότητες (ADR-249)·
 * - **ταυτότητα επιχείρησης**: άλλαξε πεδίο από το οποίο **παράγονται** αντίγραφα (επωνυμία, ΓΕΜΗ, έδρα) ⇒ ο
 *   διακομιστής ανανεώνει ό,τι παράγεται, **αν** η επαφή είναι η επαφή του χώρου (ADR-964). Ο διακομιστής κρίνει
 *   ποια επαφή είναι ο χώρος και ξαναδιαβάζει την τρέχουσα κατάσταση — ο πελάτης μόνο ειδοποιεί.
 *
 * Αποτυχία ⇒ γραμμή `warn`· η αλήθεια (η επαφή) έχει ήδη γραφτεί και η επόμενη αποθήκευση το ξαναπροσπαθεί.
 */

import { apiClient } from '@/lib/api/enterprise-api-client';
import { API_ROUTES } from '@/config/domain-constants';
import { getErrorMessage } from '@/lib/error-utils';
import { createModuleLogger } from '@/lib/telemetry';
import type { ContactFormData } from '@/types/ContactFormTypes';

const logger = createModuleLogger('ContactSaveConsequences');

/** Τα πεδία της φόρμας επαφής από τα οποία **παράγονται** αντίγραφα της ταυτότητας επιχείρησης (ADR-964). */
const IDENTITY_SOURCE_FIELDS: readonly (keyof ContactFormData)[] = ['companyName', 'gemiNumber', 'companyAddresses'];

function touchesCompanyIdentity(diff: Partial<ContactFormData>): boolean {
  return IDENTITY_SOURCE_FIELDS.some((field) => diff[field] !== undefined);
}

export function runContactSaveConsequences(
  contactId: string,
  diff: Partial<ContactFormData>,
  oldName: string,
  newName: string,
): void {
  if (oldName !== newName && newName.length > 0) {
    apiClient.post(`/api/contacts/${contactId}/name-cascade`, { newDisplayName: newName }).catch((error: unknown) => {
      logger.warn('Contact name cascade failed', { contactId, error: getErrorMessage(error) });
    });
  }
  if (touchesCompanyIdentity(diff)) {
    apiClient.post(API_ROUTES.COMPANY_SELF_CONTACT_IDENTITY_CHANGED, { contactId }).catch((error: unknown) => {
      logger.warn('Company identity consequences failed', { contactId, error: getErrorMessage(error) });
    });
  }
}
