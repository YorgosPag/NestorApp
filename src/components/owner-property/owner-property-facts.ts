/**
 * @fileoverview **Οι λέξεις ταυτότητας ενός ακινήτου** — είδος · εμβαδόν · υπνοδωμάτια · τόπος · κατάσταση αγοράς.
 * @related ADR-946 §3.5 · ADR-842 §7.6.12 (`typeUnknown`) · ADR-777 §8.33 (κριτής αγοράς)
 * @module components/owner-property/owner-property-facts
 *
 * 🔑 **ΜΙΑ γραφή, τρεις αναγνώστες**: η κάρτα της λίστας (`OwnerPropertyCard`), η σύνοψη της ενότητας «Βασικά
 *    στοιχεία» (`owner-listing-section-entries`) και η επικεφαλίδα της σελίδας (`OwnerPropertyHeader`). Πριν, η
 *    γραμμή «Οικόπεδο · 1200 τ.μ.» ήταν γραμμένη δύο φορές και οι λέξεις κατάστασης ζούσαν κλειδωμένες στην κάρτα.
 * 🔑 Κάθε λέξη είναι **ξεχωριστή** συνάρτηση, γιατί κάθε αναγνώστης συνθέτει **διαφορετική** σειρά (η κάρτα βάζει
 *    όροφο και πόρτα ανάμεσα· η επικεφαλίδα τον τόπο). Η ένωση γίνεται **πάντα** με `joinOwnerPropertyFacts`.
 * 🔑 Κάθε λέξη ζητά **μόνο το πεδίο της** (`Pick`), ώστε να τη διαβάζει και το **προσχέδιο της φόρμας**
 *    (`OwnerPropertyDraft`) — ο έλεγχος πριν από την καταχώρηση (ADR-959) λέει τις ίδιες λέξεις με την κάρτα.
 */

import { PROPERTY_TYPE_I18N_KEYS } from '@/constants/property-types';
import type { Translate } from '@/i18n/hooks/useTranslation';
import type { OwnerMarketStanding, OwnerProperty } from '@/types/owner-property';

const K = 'property-market:offer';

/**
 * Το είδος — ή η **δηλωμένη** άγνοιά του.
 *
 * 🔴 ADR-842 §7.6.12 / §8 #11: έγραφε `isCanonicalPropertyType(...) ? t(...) : property.type`, δηλαδή για μη κανονική
 * τιμή τύπωνε την **ωμή** αποθηκευμένη συμβολοσειρά. Πλέον ο τύπος **δεν** επιτρέπει τέτοια τιμή: το σύνορο την
 * κανονικοποίησε ή έδωσε `null`. 🔑 **Και το `null` ΕΜΦΑΝΙΖΕΤΑΙ, δεν κρύβεται** — είναι οθόνη του **κατόχου**, του
 * μόνου που μπορεί να διορθώσει το είδος (η δημόσια προβολή κάνει το αντίθετο: δεν δημοσιεύεται).
 */
export function ownerPropertyTypeFact(property: Pick<OwnerProperty, 'type'>, t: Translate): string {
  return property.type === null
    ? t(`${K}.card.typeUnknown`)
    : t(`properties-enums:${PROPERTY_TYPE_I18N_KEYS[property.type]}`);
}

/** «1200 τ.μ.» — `null` ⇒ δεν δηλώθηκε (η πληρότητα το λέει χωριστά). */
export function ownerPropertyAreaFact(property: Pick<OwnerProperty, 'areaSqm'>, t: Translate): string | null {
  return property.areaSqm === null ? null : t(`${K}.card.area`, { area: property.areaSqm });
}

/** «2 υπνοδωμάτια» (πληθυντικός ICU). */
export function ownerPropertyBedroomsFact(property: Pick<OwnerProperty, 'bedrooms'>, t: Translate): string | null {
  return property.bedrooms === null ? null : t(`${K}.card.bedrooms`, { count: property.bedrooms });
}

/** Ο τόπος **όπως τον δήλωσε** ο κάτοχος — `null` ⇒ δεν δηλώθηκε· ο κάθε αναγνώστης αποφασίζει αν το λέει. */
export function ownerPropertyPlaceFact(property: Pick<OwnerProperty, 'place'>): string | null {
  return property.place.kind === 'declared' ? property.place.label : null;
}

/** «Οικόπεδο · 1200 τ.μ. · Εγνατίας 147» — τα απόντα πέφτουν, ποτέ διπλή τελεία ή τελεία στην άκρη. */
export function joinOwnerPropertyFacts(facts: readonly (string | null)[]): string {
  return facts.filter((fact): fact is string => fact !== null && fact !== '').join(' · ');
}

/**
 * **Η λέξη της κατάστασης** — από τον κριτή της αγοράς (`ownerMarketStandingOf`), ποτέ από το ωμό `lifecycle` (Ν11):
 * μια `listed` αγγελία χωρίς εντολή σε ισχύ **δεν** είναι «Στην αγορά». Πίνακας, όχι υπολογισμένο κλειδί.
 */
export const OWNER_MARKET_STANDING_KEY: Readonly<Record<OwnerMarketStanding, string>> = {
  'on-market': `${K}.lifecycle.listed`,
  withdrawn: `${K}.lifecycle.withdrawn`,
  'no-live-mandate': `${K}.lifecycle.noLiveMandate`,
};
