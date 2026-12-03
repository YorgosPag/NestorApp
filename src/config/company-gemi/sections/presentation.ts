/**
 * COMPANY PRESENTATION SECTION — «Παρουσίαση εταιρείας» (ADR-956 Δ10)
 *
 * Το δημόσιο βιογραφικό της εταιρείας, **χωριστά** από τα νομικά στοιχεία ΓΕΜΗ — όπως το «About» του LinkedIn και η
 * «Περιγραφή» του Google Business Profile. Ανά ανθρώπινη γλώσσα (`LocalizedText`). Το αποδίδει ο section-level renderer
 * `presentation` (`ContactCompanyPresentation`)· εδώ δεν δηλώνονται πεδία.
 *
 * ⚠️ ΟΧΙ το `notes` — εκείνο είναι εσωτερικές σημειώσεις και δεν διαβάζεται ποτέ δημόσια.
 */

import { SectionConfig } from '../core/field-types';

/** Η ταυτότητα της καρτέλας — ίδια με το κλειδί του renderer της. */
export const COMPANY_PRESENTATION_SECTION_ID = 'presentation' as const;

/**
 * Ανώτατο μήκος ανά γλώσσα: όσο το «About» μιας εταιρικής σελίδας LinkedIn (2.000 χαρακτήρες — πηγές τρίτων, συνεπείς
 * μεταξύ τους, ADR-956 Δ10).
 */
export const COMPANY_PRESENTATION_MAX_LENGTH = 2000;

/**
 * Οι χαρακτήρες που φαίνονται πριν το «περισσότερα» (Google Business Profile ~250) — και ο «γάντζος» του βίντεο
 * (ADR-956 Δ14). Η φόρμα το λέει ρητά στον χρήστη.
 */
export const COMPANY_PRESENTATION_HOOK_LENGTH = 250;

export const presentationSection: SectionConfig = {
  id: COMPANY_PRESENTATION_SECTION_ID,
  title: 'sections.companyPresentation', // i18n key
  icon: 'file-text',
  description: 'sectionDescriptions.companyPresentation', // i18n key
  order: 1.5, // αμέσως μετά τα Βασικά Στοιχεία (το «About» είναι η δεύτερη καρτέλα στο LinkedIn)
  fields: [],
};
