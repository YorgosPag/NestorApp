/**
 * @fileoverview Ο ΕΝΑΣ αναγνώστης των ΚΑΔ μιας επαφής εταιρείας — φύλλο χωρίς βαριές εξαρτήσεις
 * @description Ζούσε μέσα στο `companyMapper`, που φέρνει μαζί του τον `contactMapper` και τους αναγνώστες
 *   διευθύνσεων (κατάλογος χωρών). Η ταυτότητα επιχείρησης (`@/lib/company/company-identity`, ADR-964) τον ζητά
 *   και από διαδρομές server (`company-profile-record.server`) που φτάνουν σε δημόσιες σελίδες — η εισαγωγή του
 *   mapper έβαζε ~35 κλειδιά `common:countries.*` στο σύγχρονο i18n τεσσάρων άσχετων διαδρομών (CHECK 3.34).
 *   Εδώ μένει ΜΟΝΟ η ανάγνωση· ο mapper τον εισάγει από εδώ.
 *
 * @module utils/contactForm/fieldMappers/company-activities
 * @see ADR-964 · ADR-744 (shell slice)
 */

import type { CompanyContact } from '@/types/contacts';
import type { KadActivity } from '@/types/ContactFormTypes';
import { isNonEmptyArray } from '@/lib/type-guards';

/** Extended company contact with custom fields access */
export interface ExtendedCompanyContact extends CompanyContact {
  customFields?: Record<string, unknown>;
}

/**
 * Get value from contact object or customFields
 * Tries root level first, then customFields
 */
export function getContactValue(contact: ExtendedCompanyContact, fieldName: string): string {
  const rootValue = (contact as unknown as Record<string, unknown>)[fieldName];
  if (rootValue) return rootValue as string;

  const customValue = contact.customFields?.[fieldName];
  return typeof customValue === 'string' ? customValue : '';
}

/**
 * Resolve activities array from Firestore contact.
 * Reads `customFields.activities[]` first; falls back to legacy singular fields.
 *
 * 🔑 Ο ΕΝΑΣ αναγνώστης των ΚΑΔ μιας επαφής — τον ζητά και η ταυτότητα επιχείρησης
 * (`@/lib/company/company-identity`): ό,τι δείχνει η καρτέλα «Δραστηριότητες & ΚΑΔ»
 * είναι ό,τι δείχνει η Ρύθμιση Επιχείρησης και ό,τι παγώνει το παραστατικό.
 */
export function resolveActivities(contact: ExtendedCompanyContact): KadActivity[] {
  // Primary: customFields.activities
  const stored = contact.customFields?.activities;
  if (isNonEmptyArray(stored)) {
    return stored as KadActivity[];
  }

  // Secondary fallback: root-level activities (legacy data from EnterpriseContactSaver)
  const rootActivities = (contact as unknown as Record<string, unknown>).activities;
  if (isNonEmptyArray(rootActivities)) {
    return rootActivities as KadActivity[];
  }

  // Tertiary fallback: build from legacy singular fields
  const code = getContactValue(contact, 'activityCodeKAD');
  if (code) {
    return [{
      code,
      description: getContactValue(contact, 'activityDescription'),
      type: 'primary',
    }];
  }

  return [];
}
