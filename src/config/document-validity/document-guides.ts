/**
 * =============================================================================
 * Οδηγοί εγγράφων — «τι είναι · ποιος το βγάζει · πόσο ισχύει · πώς το παίρνω» (ADR-915 §47)
 * =============================================================================
 *
 * **Ο ΕΝΑΣ τόπος** όπου ένα είδος του μητρώου δηλώνει ότι έχει οδηγό για τον υπόχρεο. Ο οδηγός **δεν ξαναγράφει**
 * τίποτα που ήδη ξέρει ο κατάλογος: εκδότης (`issuer`), ισχύς ανά κατηγορία (`rule`), δημόσιος έλεγχος (`publicLookup`)
 * **παράγονται** από το `DOCUMENT_KIND_SPECS` — εδώ ζει μόνο **ποια** είδη έχουν οδηγό και η **πηγή** των βημάτων τους.
 *
 * 🔑 **Οι ενέργειες ΠΑΡΑΓΟΝΤΑΙ** ({@link documentGuideActions}) από τον ΕΝΑ κανόνα του «Επόμενου βήματος»
 *    (`documentObtainSteps`, ADR-915 §47.1): δημόσιος έλεγχος ⇒ **πρώτα** «έχετε ήδη σε ισχύ;» (πολλοί ιδιοκτήτες έχουν
 *    ήδη ΥΔΕ — δεν πληρώνουν ηλεκτρολόγο για κάτι που υπάρχει) · επαγγελματίας ⇒ **πρώτα ο γνωστός** σας, μετά «Βρες»
 *    φιλτραρισμένο στο **προσόν** · αρχή ⇒ το κουμπί της υπηρεσίας.
 * 🔑 **Η ισχύς λέγεται ανά κατηγορία, από το ισχύον καθεστώς** ({@link currentValidityByClassification}) — ποτέ «10 χρόνια»
 *    γραμμένο σε κείμενο: όταν αλλάξει η ΥΑ, αλλάζει μία γραμμή του `ELECTRICAL_REINSPECTION_REGIMES`.
 * ⛔ **Καμία ετικέτα εδώ** (N.11): τα κείμενα ζουν στα locales (`document-registry.json` → `guide`).
 * ⚠️ Το ΠΚΑ της επαλήθευσης κατοχής **δεν** είναι είδος του μητρώου λήξεων — ο οδηγός του μοιράζεται το **ίδιο κουτί**
 *    (`DocumentGuideFrame`) και το **ίδιο κουμπί υπηρεσίας** (`RegistryAuthorityLink`), όχι αυτόν τον κατάλογο.
 *
 * @module config/document-validity/document-guides
 * @see ADR-915 §47 — Οδηγός μόνιμης υποχρέωσης
 */

import { documentObtainSteps, type DocumentObtainStep } from '@/lib/document-validity/document-next-step';
import {
  DOCUMENT_CLASSIFICATIONS,
  documentKindSpec,
  type DocumentClassification,
  type DocumentKind,
  type ValidityRegime,
} from '@/config/document-validity/document-validity';

/** Τα είδη με οδηγό. Κλειστό σύνολο — νέο είδος δεν μεταγλωττίζεται στους χάρτες κειμένων χωρίς λέξεις. */
export const GUIDED_DOCUMENT_KINDS = ['electrical-installation'] as const satisfies readonly DocumentKind[];
export type GuidedDocumentKind = (typeof GUIDED_DOCUMENT_KINDS)[number];

/**
 * Η πηγή ενός οδηγού. ⚠️ Η **σειρά των βημάτων** ζει στα κλειδιά (`document-guide-labels.ts`, κυριολεκτικές τιμές: ο
 * στατικός επιλυτής της 3.34 λύνει μόνο αυτές) — εδώ μόνο από πού προέρχονται και πότε διαβάστηκαν.
 */
export interface DocumentGuideSpec {
  /** Πότε διαβάστηκαν οι πηγές των βημάτων — πηγή, όχι κείμενο διεπαφής (εξαίρεση N.11, όπως το `statute`). */
  readonly verifiedAt: string;
  readonly sources: readonly string[];
}

export const DOCUMENT_GUIDE_SPECS: Readonly<Record<GuidedDocumentKind, DocumentGuideSpec>> = {
  // ΔΕΔΔΗΕ, «Υπεύθυνη Δήλωση Εγκαταστάτη (ΥΔΕ)» (HTTP 200, 2026-12-01): «με ευθύνη αδειούχου Ηλεκτρολόγου
  // Εγκαταστάτη» · υποβάλλονται «αποκλειστικά και μόνο ψηφιακά» στα «Αιτήματα Εξυπηρέτησης» (my.deddie.gr) · ο
  // ηλεκτρολόγος υπογράφει ψηφιακά, ο ιδιοκτήτης υπογράφει ψηφιακά μέσω gov.gr · συνυποβάλλονται μονογραμμικά σχέδια
  // και πρωτόκολλα ελέγχου. Εφαρμογή ελέγχου: «τα 11 πρώτα ψηφία του αριθμού παροχής». ⛔ Καμία σελίδα δεν αναφέρει
  // τέλος ή ρυθμισμένη τιμή ⇒ δεν λέμε ποσό, μόνο «αμοιβή του ηλεκτρολόγου».
  'electrical-installation': {
    verifiedAt: '2026-12-01',
    sources: [
      'https://www.deddie.gr/el/aitimata-exypiretisis/ypefthyni-dilosi-egkatastati-yde/',
      'https://apps.deddie.gr/LicensedElectricianCertification/',
      'ΥΑ 101195/17.9.2021 (ΦΕΚ Β\' 4654/2021) άρθρο 4 · Παράρτημα ΙΙ',
    ],
  },
};

/** Έχει αυτό το είδος οδηγό; — στένεμα τύπου για τους καταναλωτές (κάρτα μόνιμης υποχρέωσης). */
export function isGuidedDocumentKind(kind: DocumentKind): kind is GuidedDocumentKind {
  return Object.prototype.hasOwnProperty.call(DOCUMENT_GUIDE_SPECS, kind);
}

/** Μία ενέργεια του οδηγού — κλειστή ένωση: ο δημόσιος έλεγχος **και** οι ενέργειες απόκτησης του ΕΝΟΣ κανόνα. */
export type DocumentGuideAction =
  | { readonly kind: 'check-existing'; readonly url: string }
  | DocumentObtainStep;

/**
 * Οι ενέργειες με τη σειρά του πολίτη: πρώτα «το έχω ήδη;», μετά «ποιος το βγάζει» — **ο ίδιος** κανόνας με το «Επόμενο
 * βήμα» (`documentObtainSteps`, ADR-915 §47.1): επαγγελματίας ⇒ πρώτα ο **γνωστός**, μετά ο κατάλογος.
 */
export function documentGuideActions(kind: GuidedDocumentKind): readonly DocumentGuideAction[] {
  const { publicLookup } = documentKindSpec(kind);
  const check: readonly DocumentGuideAction[] = publicLookup === null ? [] : [{ kind: 'check-existing', url: publicLookup.url }];
  return [...check, ...documentObtainSteps(kind)];
}

/** Η ισχύς μιας κατηγορίας, σε μήνες ημερολογίου (ο νόμος μετρά έτη). */
export interface ClassifiedValidity {
  readonly classification: DocumentClassification;
  readonly months: number;
}

type ClassifiedKind = keyof typeof DOCUMENT_CLASSIFICATIONS;

function isClassifiedKind(kind: DocumentKind): kind is ClassifiedKind & DocumentKind {
  return Object.prototype.hasOwnProperty.call(DOCUMENT_CLASSIFICATIONS, kind);
}

/** Το καθεστώς που ισχύει **σήμερα** = αυτό με την πιο πρόσφατη ημέρα έναρξης (`from: null` = το παλαιότερο). */
function currentRegime(regimes: readonly ValidityRegime[]): ValidityRegime | null {
  return regimes.reduce<ValidityRegime | null>((latest, regime) => {
    if (latest === null) return regime;
    if (regime.from === null) return latest;
    return latest.from === null || regime.from > latest.from ? regime : latest;
  }, null);
}

/**
 * Η **μέγιστη** ισχύς ανά κατηγορία για νέο έγγραφο σήμερα — `null` όταν ο κανόνας του είδους δεν είναι κατηγοριοποιημένος.
 * Μέγιστη, όχι εγγυημένη: ο συντάκτης μπορεί να τυπώσει μικρότερη (ΥΑ 101195/2021 Παράρτημα ΙΙ παρ. 4).
 */
export function currentValidityByClassification(kind: DocumentKind): readonly ClassifiedValidity[] | null {
  const { rule } = documentKindSpec(kind);
  if (rule.kind !== 'printed' || rule.ceiling.kind !== 'classified-months' || !isClassifiedKind(kind)) return null;
  const regime = currentRegime(rule.ceiling.regimes);
  if (regime === null) return null;
  return DOCUMENT_CLASSIFICATIONS[kind].map((classification) => ({ classification, months: regime.months[classification] }));
}
