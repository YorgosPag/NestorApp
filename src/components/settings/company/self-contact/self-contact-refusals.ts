/**
 * @fileoverview **Οι αρνήσεις της επαφής του χώρου στον browser** — ο ΕΝΑΣ έλεγχος σχήματος και η ΜΙΑ αντιστοίχιση σε
 *   κλειδιά i18n (ADR-951). Κοινά για τη σύνδεση (`useSelfContact`) και την προεπισκόπηση (`useLogoChoicePreview`).
 * @module components/settings/company/self-contact/self-contact-refusals
 */

import type { SelfContactRefusal } from '@/types/company-self-contact';

/** Οι αρνήσεις που λέγονται σε μία γραμμή — το `tax-id-taken` έχει δική του επιβεβαίωση. */
export type PlainSelfContactRefusal = Exclude<SelfContactRefusal, 'tax-id-taken'>;

export const SELF_CONTACT_REFUSAL_KEY: Readonly<Record<PlainSelfContactRefusal, string>> = {
  'contact-not-found': 'orgStructure.selfContact.refusal.contactNotFound',
  'not-a-company': 'orgStructure.selfContact.refusal.notACompany',
  'contact-inactive': 'orgStructure.selfContact.refusal.contactInactive',
  'already-linked': 'orgStructure.selfContact.refusal.alreadyLinked',
  'contact-image-unavailable': 'orgStructure.selfContact.refusal.contactImageUnavailable',
  'contact-image-refused': 'orgStructure.selfContact.refusal.contactImageRefused',
  'profile-nameless': 'orgStructure.selfContact.refusal.profileNameless',
};

const PLAIN_REFUSALS: ReadonlySet<unknown> = new Set(Object.keys(SELF_CONTACT_REFUSAL_KEY));

export const isPlainSelfContactRefusal = (value: unknown): value is PlainSelfContactRefusal => PLAIN_REFUSALS.has(value);

/** Η κατονομασμένη άρνηση ενός σώματος σφάλματος του server, ή `null`. */
export function plainRefusalOf(errorBody: unknown): PlainSelfContactRefusal | null {
  if (typeof errorBody !== 'object' || errorBody === null) return null;
  const refusal: unknown = (errorBody as { readonly refusal?: unknown }).refusal;
  return isPlainSelfContactRefusal(refusal) ? refusal : null;
}
