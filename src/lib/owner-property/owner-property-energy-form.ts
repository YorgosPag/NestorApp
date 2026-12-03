/**
 * @fileoverview **ΤΟ ΠΕΑ ΣΤΗ ΦΟΡΜΑ ΤΟΥ ΚΑΤΟΧΟΥ** — το μπλοκ, αυτούσιο, ανάμεσα σε φόρμα και προσχέδιο (ADR-777 §8.94.11).
 * @related lib/energy-certificate/energy-certificate.ts (τύπος · αναγνώστης · πύλη `energyAnswerPublishable`) ·
 *   lib/owner-property/owner-property-form-values.ts (απλώνει το σχήμα) ·
 *   components/owner-property/form/OwnerPropertyEnergyField.tsx (η οθόνη)
 * @module lib/owner-property/owner-property-energy-form
 *
 * 🔑 **Καμία δεύτερη αναπαράσταση**: η φόρμα κρατά το **ίδιο** `EnergyCertificate` με το έγγραφο και τη φόρμα του
 * γραφείου, και κάθε αλλαγή είναι `applyEnergyCertificatePatch` — ο ίδιος κανόνας «κλάση ⇄ απουσία αποκλείονται».
 *
 * 🔑 **Γιατί χωριστό αρχείο** (ίδιο σκεπτικό με το `owner-property-pets-form.ts`): η γέφυρα έχει δική της ευθύνη, και
 * το `owner-property-form-values.ts` απλώς απλώνει το σχήμα.
 */

import {
  UNDECLARED_ENERGY_CERTIFICATE,
  readEnergyCertificate,
  storedEnergyCertificateSchema,
  type EnergyCertificate,
} from '@/lib/energy-certificate/energy-certificate';
import type { EnergyCertificateImportSubject } from '@/lib/energy-certificate/pea-import-outcome';
import { optionalNumberSchema } from '@/lib/forms/form-primitives';

/** Το πεδίο της φόρμας — περνά από τον ΕΝΑΝ αναγνώστη, όπως στον server. */
export const energyFormShape = {
  energy: storedEnergyCertificateSchema,
};

/** Κενή φόρμα: τίποτα δηλωμένο — η ερώτηση τίθεται, δεν απαντιέται εκ των προτέρων. */
export const EMPTY_ENERGY_FORM: { readonly energy: EnergyCertificate } = {
  energy: UNDECLARED_ENERGY_CERTIFICATE,
};

/** Έγγραφο → φόρμα (επεξεργασία). Παλιό έγγραφο χωρίς μπλοκ ⇒ «τίποτα δηλωμένο». */
export function energyFormOf(property: { readonly energy?: unknown }): { readonly energy: EnergyCertificate } {
  return { energy: readEnergyCertificate(property.energy) };
}

/**
 * **Τι συγκρίνει η «Συμπλήρωση από ΠΕΑ»** (ADR-777 §8.94.11): το ΠΕΑ και το εμβαδόν **όπως είναι τώρα στη φόρμα**.
 * Το εμβαδόν περνά από τον ΙΔΙΟ κανονικοποιητή με την πληκτρολόγηση (`optionalNumberSchema`: κενό ⇒ `null`, ποτέ `0`)·
 * μη θετικό ⇒ `null` («δεν το ξέρουμε»), γιατί σύγκριση εμβαδού με το μηδέν δεν λέει τίποτα.
 */
export function energyImportSubjectOf(values: {
  readonly energy?: unknown;
  readonly areaSqm?: unknown;
}): EnergyCertificateImportSubject {
  const parsed = optionalNumberSchema.safeParse(values.areaSqm);
  const area = parsed.success ? parsed.data : null;
  return { current: readEnergyCertificate(values.energy), areaSqm: area !== null && area > 0 ? area : null };
}
