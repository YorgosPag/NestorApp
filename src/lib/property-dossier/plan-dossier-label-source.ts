/**
 * @fileoverview **Η ΑΠΟΦΑΣΗ ΤΗΣ ΜΕΤΑΠΤΩΣΗΣ «ΠΡΟΕΛΕΥΣΗ ΟΝΟΜΑΤΟΣ»** (ADR-866 §2.11.8) — καθαρή, ώστε να ελέγχεται με jest.
 * @related scripts/migrations/migrate-dossier-label-source.ts (ο καλών) · types/property-dossier (`applyListingTitle`)
 * @module lib/property-dossier/plan-dossier-label-source
 *
 * Φάκελοι πριν το §2.11.8 **δεν** έχουν `labelSource` — ο αναγνώστης τους λέει `human` (ασφαλές: ποτέ αντικατάσταση
 * ονόματος ανθρώπου). Η μετάπτωση δίνει σε καθέναν την **αληθινή** του προέλευση:
 *
 * | Τι βρίσκει | Τι γράφει |
 * |---|---|
 * | έχει ήδη `labelSource` | τίποτα |
 * | όνομα = placeholder (el **ή** en) και αγγελία με τίτλο | ο τίτλος + `listing` (το περιστατικό `pdos_f16d8eba…`) |
 * | όνομα = placeholder, καμία αγγελία | `placeholder` (θα πάρει τίτλο όταν γεννηθεί αγγελία) |
 * | όνομα = ο τίτλος της αγγελίας του | `listing` |
 * | οτιδήποτε άλλο | `human` — ⛔ ποτέ μαντεψιά υπέρ της αλλαγής ονόματος |
 */

import { isPropertyDossierLabelSource, propertyDossierLabelFrom, type PropertyDossierLabelSource } from '@/types/property-dossier';

export type DossierLabelSourcePlan =
  | { readonly kind: 'noop' }
  | {
      readonly kind: 'write';
      readonly fields: { readonly labelSource: PropertyDossierLabelSource; readonly label?: string };
      readonly why: 'placeholder-took-title' | 'placeholder-unlisted' | 'named-by-listing' | 'named-by-human';
    };

/**
 * @param stored — το έγγραφο του φακέλου
 * @param listingTitle — ο τίτλος της αγγελίας που δηλώνει τον φάκελο (`null` ⇒ καμία)
 * @param placeholders — τα προεπιλεγμένα ονόματα **όλων** των γλωσσών (από τα locale)
 */
export function planDossierLabelSource(
  stored: Readonly<Record<string, unknown>>,
  listingTitle: string | null,
  placeholders: ReadonlySet<string>,
): DossierLabelSourcePlan {
  if (isPropertyDossierLabelSource(stored.labelSource)) return { kind: 'noop' };
  const label = typeof stored.label === 'string' ? stored.label.trim() : '';
  const titled = listingTitle === null ? '' : propertyDossierLabelFrom(listingTitle);

  if (placeholders.has(label)) {
    return titled === ''
      ? { kind: 'write', fields: { labelSource: 'placeholder' }, why: 'placeholder-unlisted' }
      : { kind: 'write', fields: { labelSource: 'listing', label: titled }, why: 'placeholder-took-title' };
  }
  if (titled !== '' && label === titled) {
    return { kind: 'write', fields: { labelSource: 'listing' }, why: 'named-by-listing' };
  }
  return { kind: 'write', fields: { labelSource: 'human' }, why: 'named-by-human' };
}
