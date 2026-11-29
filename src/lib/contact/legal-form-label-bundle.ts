/**
 * @fileoverview Η **ετικέτα** μιας νομικής μορφής ⇒ ο κωδικός της (ADR-948 §8) — η ανάγνωση που κάνει η Odoo
 * στις επιλογές (`ir_fields._str_to_selection`: κωδικός **ή** ετικέτα **ή** οποιαδήποτε μετάφρασή της).
 * @module lib/contact/legal-form-label-bundle
 *
 * 🔴 **ΓΙΑΤΙ ΥΠΑΡΧΕΙ (2026-11-29, μετρημένο ζωντανά)**: αποθηκευμένο `legalForm: 'Συνεταιρισμός'` (η ελληνική
 * ετικέτα του `syndicate`) διαβαζόταν ως «άγνωστο». Η φόρμα το έδειχνε **δύο** φορές στη λίστα, μία ως επιλογή του
 * λεξιλογίου και μία ως αποθηκευμένη τιμή εκτός επιλογών (ADR-001), και δεν θεραπευόταν ποτέ σε κωδικό.
 *
 * 🚪 **Μόνο στο σύνορο εισόδου** (`legalFormFromHumanText`), όπως και η Odoo: εκείνη αντιστοιχίζει ετικέτες μόνο στην
 * εισαγωγή, ενώ το πεδίο κρατά πάντα το κλειδί. Η κανονική ανάγνωση (`canonicalLegalForm`) φορτώνεται και από το
 * κέλυφος και **δεν** πρέπει να φέρει locale JSON εκεί (CHECK 3.34, ADR-744: μετρημένο, 8 διαδρομές).
 *
 * 🔑 **Οι ετικέτες ΔΕΝ ξαναγράφονται εδώ**: διαβάζονται από τα ίδια κλειδιά (`VOCAB_LEGAL_FORMS`) πάνω στα ίδια locale
 * JSON με την UI, μέσω του `createBundleTranslate` (πρότυπο `uom-label-bundle` / `floor-label-bundle`), για **κάθε**
 * ανθρώπινη γλώσσα (`HUMAN_LANGUAGES`). Μια νέα μετάφραση ή γλώσσα αναγνωρίζεται χωρίς αλλαγή σε αυτό το αρχείο.
 *
 * Πέρα από την Odoo, που συγκρίνει μόνο με `.lower()`:
 * - η σύγκριση περνά από την κανονικοποίηση της αναζήτησης (`normalizeSearchText`: πεζά, χωρίς τόνους, τελικό σίγμα,
 *   κενά), άρα το «ΣΥΝΕΤΑΙΡΙΣΜΟΣ» και το «συνεταιρισμος» αναγνωρίζονται κι αυτά·
 * - ετικέτα που καταλήγει σε **δύο** κωδικούς δεν αναγνωρίζεται καθόλου: ⇒ `null`, ποτέ μαντεψιά (η Odoo κρατά την
 *   πρώτη που βρίσκει)·
 * - ό,τι δεν ταιριάζει δεν απορρίπτεται: ο καλών κρατά την ωμή τιμή (η Odoo πετά σφάλμα εισαγωγής).
 */

import elForms from '@/i18n/locales/el/forms.json';
import enForms from '@/i18n/locales/en/forms.json';
import { createBundleTranslate, type BundleTranslate } from '@/i18n/bundle-translate';
import { HUMAN_LANGUAGES, type HumanLanguage } from '@/i18n/languages';
import { VOCAB_LEGAL_FORMS } from '@/config/vocabulary/options/company';
import { normalizeSearchText } from '@/lib/search/search';
import { canonicalLegalForm, type LegalForm } from './legal-form-vocabulary';

/** Το namespace όπου λύνονται τα κλειδιά `options.legalForms.*` του `VOCAB_LEGAL_FORMS`. */
const FORMS_NAMESPACE = 'forms';

/** Μόνο το υποδέντρο που χρειάζεται: η ανάγνωση δεν κουβαλά ολόκληρο το `forms.json`. */
const TRANSLATORS: Readonly<Record<HumanLanguage, BundleTranslate>> = {
  el: createBundleTranslate(
    { [FORMS_NAMESPACE]: { options: { legalForms: elForms.options.legalForms } } },
    FORMS_NAMESPACE,
    'el',
  ),
  en: createBundleTranslate(
    { [FORMS_NAMESPACE]: { options: { legalForms: enForms.options.legalForms } } },
    FORMS_NAMESPACE,
    'en',
  ),
};

/** `κανονικοποιημένη ετικέτα (κάθε γλώσσα) → κωδικός`· οι αμφίσημες ετικέτες λείπουν. */
function buildLabelIndex(): ReadonlyMap<string, LegalForm> {
  const index = new Map<string, LegalForm>();
  const ambiguous = new Set<string>();
  for (const language of HUMAN_LANGUAGES) {
    for (const { value, label: key } of VOCAB_LEGAL_FORMS) {
      const text = TRANSLATORS[language](key);
      if (text === key) continue; // κλειδί χωρίς μετάφραση επιστρέφει τον εαυτό του: δεν είναι ετικέτα
      const normalized = normalizeSearchText(text);
      const prior = index.get(normalized);
      if (prior !== undefined && prior !== value) ambiguous.add(normalized);
      else index.set(normalized, value);
    }
  }
  for (const normalized of ambiguous) index.delete(normalized);
  return index;
}

let labelIndex: ReadonlyMap<string, LegalForm> | null = null;

/** Ο κωδικός της ρίζας του οποίου η ετικέτα (σε οποιαδήποτε γλώσσα) είναι το `raw`, ή `null`. */
function legalFormFromLabel(raw: string): LegalForm | null {
  labelIndex ??= buildLabelIndex();
  return labelIndex.get(normalizeSearchText(raw)) ?? null;
}

/**
 * **Το σύνορο εισόδου** (το αντίστοιχο του `_str_to_selection` της Odoo): κείμενο που έγραψε ή αποθήκευσε άνθρωπος ⇒
 * κωδικός της ρίζας, ή `null`. Σειρά: κωδικός → παλαιό ψευδώνυμο (`canonicalLegalForm`) → ετικέτα σε οποιαδήποτε
 * γλώσσα. Το καλούν **μόνο** όσοι δέχονται κείμενο ανθρώπου: η φόρτωση της φόρμας (αυτο-θεραπεία στην επόμενη
 * αποθήκευση), η μετάπτωση της βάσης, η είσοδος του AI. Ό,τι ήδη διαβάστηκε εδώ είναι κωδικός, άρα οι υπόλοιπες
 * αναγνώσεις αρκούνται στο `canonicalLegalForm`, που δεν φέρνει locale JSON στο κέλυφος (CHECK 3.34).
 */
export function legalFormFromHumanText(raw: unknown): LegalForm | null {
  const canonical = canonicalLegalForm(raw);
  if (canonical !== null || typeof raw !== 'string') return canonical;
  const trimmed = raw.trim();
  return trimmed === '' ? null : legalFormFromLabel(trimmed);
}
