/**
 * @fileoverview **Οι λέξεις του μητρώου λήξεων** — κάθε χάρτης δεμένος στη ρίζα του λεξιλογίου (ADR-915 Φ4γ).
 * @related lib/document-validity/document-registry.ts · lib/document-validity/document-registry-view.ts ·
 *   components/mandate/catalog/mandate-catalog-labels.ts (το ιδίωμα)
 * @module components/document-registry/document-registry-labels
 *
 * 🔑 **`Record<Ρίζα, …>`, ποτέ `Record<string, …>`** (CHECK 3.73): μια νέα κατάσταση, φίλτρο, είδος ή διαδικασία
 *    **δεν μεταγλωττίζεται** μέχρι να αποκτήσει λέξη — και εικονίδιο, για να αναγνωρίζεται χωρίς χρώμα (CHECK 3.41).
 *
 * 🔑 **Τα ονόματα εγγράφων ΔΕΝ ξαναγράφονται**: το ΠΕΑ ονομάζεται ήδη στον κατάλογο μεταβίβασης και η ταυτότητα κτιρίου
 *    στη νομιμότητα — το ίδιο έγγραφο, ένα όνομα. Το ίδιο και η πρόταση ασυμφωνίας της Α4.
 *
 * ⚠️ Κυριολεκτικά κλειδιά (template σε σταθερά module): ο γεννήτορας του route slice τα **λύνει** στατικά.
 */

import {
  CalendarCheck2,
  CalendarClock,
  CalendarSearch,
  CalendarX2,
  FileX2,
  History,
  type LucideIcon,
} from 'lucide-react';

import {
  ISSUER_QUALIFICATION_SPECS,
  type AuthorityService,
  type AuthorityServiceAction,
  type DocumentObligor,
  type IssuerAuthority,
  type IssuerQualification,
} from '@/config/document-validity/document-issuers';
import type { ProfessionalLicence } from '@/config/professional-licences';
import type { DocumentClassification, DocumentKind } from '@/config/document-validity/document-validity';
import type { ExpirySource } from '@/lib/document-validity/document-expiry';
import type { FactsDeclarationServiceRefusal } from '@/lib/document-validity/facts-declaration';
import type { RegistryRowState } from '@/lib/document-validity/document-registry';
import type { ObligorLeadBasis, ObligorUndesignatedReason } from '@/lib/document-validity/obligor-lead';
import type { InspectionContactRole } from '@/lib/document-validity/issuance-inspection-contact';
import type { RegistryPickerView } from '@/lib/document-validity/document-registry-view';
import type {
  DependentImpact,
  DocumentProcess,
  RequirementPolicy,
} from '@/lib/document-validity/document-requirement';
import type { StatsCardColor } from '@/components/property-management/dashboard/StatsCard';
import type { BadgeVariantProps } from '@/components/ui/badge';
import type { RegistrySource } from '@/services/document-registry/document-registry.types';

export const REGISTRY_NS = 'document-registry';
/** Τα namespaces των **δανεικών** ονομάτων (είδος εγγράφου · ασυμφωνία Α4).
 *  ⚠️ Οι καλούντες γράφουν `useTranslation([REGISTRY_NS, CONVEYANCE_NS, LEGALITY_NS])` ως **κυριολεκτικό πίνακα**: ο
 *     γεννήτορας του route slice διαβάζει στατικά το όρισμα — ένα spread θα άφηνε τα κλειδιά «χωρίς namespace». */
export const CONVEYANCE_NS = 'conveyance';
export const LEGALITY_NS = 'legality';
/** ADR-915 §21 — το όνομα της **άδειας** και της **αρχής** της ζουν μία φορά, στο namespace της βιτρίνας (`property-market`). */
export const PROPERTY_MARKET_NS = 'property-market';

const K = 'document-registry:';

export const REGISTRY_KEYS = {
  title: `${K}page.title`,
  lead: `${K}page.lead`,
  asOf: `${K}page.asOf`,
  loading: `${K}load.loading`,
  error: `${K}load.error`,
  retry: `${K}load.retry`,
  tallyHeading: `${K}tally.heading`,
  groupCount: `${K}group.count`,
  filterLabel: `${K}filter.label`,
  filterOption: `${K}filter.option`,
  filterEmpty: `${K}filter.empty`,
  property: `${K}row.property`,
  propertyNone: `${K}row.propertyNone`,
  propertyUnnamed: `${K}row.propertyUnnamed`,
  document: `${K}row.document`,
  declared: `${K}row.declared`,
  attested: `${K}row.attested`,
  fileUnnamed: `${K}row.fileUnnamed`,
  expiry: `${K}row.expiry`,
  expiryUnknown: `${K}row.expiryUnknown`,
  /** ADR-915 §33 — αρχείο που υπόσχεται το είδος, χωρίς δηλωμένες/αναγνωσμένες ημερομηνίες. */
  undeclared: `${K}row.undeclared`,
  daysLeft: `${K}row.daysLeft`,
  daysAgo: `${K}row.daysAgo`,
  state: `${K}row.state`,
  supersededBy: `${K}row.supersededBy`,
  openDocuments: `${K}row.openDocuments`,
  missingDocument: `${K}row.missingDocument`,
  discrepancy: 'conveyance:dialogs.expiryDiscrepancy',
  dependentsHeading: `${K}dependents.heading`,
  missingHeading: `${K}dependents.missingHeading`,
  dependentsNone: `${K}dependents.none`,
  signingOn: `${K}dependents.signingOn`,
  upkeepDeclaredOn: `${K}dependents.upkeepDeclaredOn`,
  continuous: `${K}dependents.continuous`,
  unscheduled: `${K}dependents.unscheduled`,
  /** `undetermined` επειδή λείπει η **μέρα**, όχι η λήξη — το `IMPACT_LABEL_KEYS.undetermined` λέει «η λήξη». */
  undeterminedDay: `${K}dependents.undeterminedDay`,
  blockingNow: `${K}dependents.blockingNow`,
  openProperty: `${K}dependents.openProperty`,
  openListing: `${K}dependents.openListing`,
  truncatedTitle: `${K}truncated.title`,
  truncatedBody: `${K}truncated.body`,
  emptyTitle: `${K}empty.title`,
  emptyHint: `${K}empty.hint`,
  emptyAction: `${K}empty.openProperties`,
  scopeNote: `${K}scope.note`,
  unscopedListings: `${K}scope.unscopedListings`,
} as const;

/**
 * Η κατάσταση γραμμής: εικονίδιο (κανάλι **πέρα** από το χρώμα, CHECK 3.41) · τόνος κάρτας · σήμα.
 * ⚠️ Τα κλειδιά λέξης/εξήγησης ζουν σε **επίπεδους** χάρτες ({@link REGISTRY_STATE_LABEL_KEYS}): το `t(look.label)`
 *    (δύο βήματα πρόσβασης) δεν λύνεται στατικά από τον γεννήτορα του route slice — μετρημένο.
 */
export interface RegistryStateLook {
  readonly icon: LucideIcon;
  readonly tone: StatsCardColor;
  readonly badge: NonNullable<BadgeVariantProps['variant']>;
}

export const REGISTRY_STATE_LOOK: Readonly<Record<RegistryRowState, RegistryStateLook>> = {
  expired: { icon: CalendarX2, tone: 'red', badge: 'error' },
  missing: { icon: FileX2, tone: 'red', badge: 'error' },
  expiring: { icon: CalendarClock, tone: 'orange', badge: 'warning' },
  'expiry-unknown': { icon: CalendarSearch, tone: 'yellow', badge: 'warning' },
  valid: { icon: CalendarCheck2, tone: 'green', badge: 'success' },
  superseded: { icon: History, tone: 'gray', badge: 'outline' },
};

export const REGISTRY_STATE_LABEL_KEYS: Readonly<Record<RegistryRowState, string>> = {
  expired: `${K}state.expired`,
  missing: `${K}state.missing`,
  expiring: `${K}state.expiring`,
  'expiry-unknown': `${K}state.expiry-unknown`,
  valid: `${K}state.valid`,
  superseded: `${K}state.superseded`,
};

export const REGISTRY_STATE_HINT_KEYS: Readonly<Record<RegistryRowState, string>> = {
  expired: `${K}stateHint.expired`,
  missing: `${K}stateHint.missing`,
  expiring: `${K}stateHint.expiring`,
  'expiry-unknown': `${K}stateHint.expiry-unknown`,
  valid: `${K}stateHint.valid`,
  superseded: `${K}stateHint.superseded`,
};

export const REGISTRY_VIEW_LABEL_KEYS: Readonly<Record<RegistryPickerView, string>> = {
  all: `${K}filter.all`,
  'renewal-due': `${K}filter.renewal-due`,
  missing: `${K}filter.missing`,
  'within-window': `${K}filter.within-window`,
  blocking: `${K}filter.blocking`,
  'expiry-unknown': `${K}filter.expiry-unknown`,
  discrepancy: `${K}filter.discrepancy`,
};

export const DOCUMENT_KIND_LABEL_KEYS: Readonly<Record<DocumentKind, string>> = {
  'energy-certificate': 'conveyance:items.energy_certificate.label',
  'building-identity': 'legality:kind.building-identity',
  // ADR-915 §14 — ίδια ονόματα με τις γραμμές του καταλόγου μεταβίβασης: ένα κλειδί, μία ετικέτα.
  'tax-clearance': 'conveyance:items.seller_tax_clearance.label',
  'insurance-clearance': 'conveyance:items.seller_insurance_clearance.label',
  'enfia-certificate': 'conveyance:items.seller_enfia_certificate.label',
  // ADR-915 §32 — δεν είναι γραμμή του καταλόγου μεταβίβασης: το όνομα ζει στο μητρώο.
  'electrical-installation': `${K}kind.electrical-installation`,
};

/** ADR-915 §18 — «Εκδίδει / Το φέρνει»: κάθε χάρτης δεμένος στο κλειστό σύνολο του `document-issuers.ts`. */
export const ISSUER_KEYS = {
  heading: `${K}issuer.heading`,
  obligorHeading: `${K}issuer.obligorHeading`,
  registered: `${K}issuer.registered`,
  selfService: `${K}issuer.selfService`,
  /** ADR-915 §25 — «Το φέρνει: Ο ιδιοκτήτης · <όνομα>»: οι καταστάσεις του ονόματος (`registry-obligors.ts`). */
  obligorPeople: `${K}issuer.obligorPeople`,
  obligorNone: `${K}issuer.obligorNone`,
  obligorUnnamed: `${K}issuer.obligorUnnamed`,
  obligorUnavailable: `${K}issuer.obligorUnavailable`,
  obligorMore: `${K}issuer.obligorMore`,
} as const;

export const ISSUER_QUALIFICATION_LABEL_KEYS: Readonly<Record<IssuerQualification, string>> = {
  'civil-engineer': `${K}issuer.qualification.civil-engineer`,
  architect: `${K}issuer.qualification.architect`,
  'surveyor-engineer': `${K}issuer.qualification.surveyor-engineer`,
  'spatial-planner': `${K}issuer.qualification.spatial-planner`,
  'civil-sub-engineer': `${K}issuer.qualification.civil-sub-engineer`,
  'civil-engineer-tei': `${K}issuer.qualification.civil-engineer-tei`,
  // Προσόν-άδεια ⇒ το ΟΝΟΜΑ ΤΗΣ ΑΔΕΙΑΣ, ένα κλειδί (`PROFESSIONAL_LICENCE_SPECS.nameKey` — άγκυρα ισότητας στο test).
  'energy-inspector-registered': 'property-market:licences.energyInspector.name',
  // ADR-915 §34: άδεια (Περιφερειακή Ενότητα), όχι ειδικότητα ⇒ το όνομα της άδειας, όπως ο επιθεωρητής.
  'electrical-installer': 'property-market:licences.electricalInstaller.name',
};

/**
 * Σε ποιο μητρώο είναι γραμμένη κάθε άδεια — το όνομα της ΑΡΧΗΣ (`REGISTRY_AUTHORITY_PRESENTATION[authority].nameKey`).
 * ⚠️ Κυριολεκτικό κλειδί και όχι αναφορά: ο τεμαχιστής του CHECK 3.34 λύνει `t(TABLE[x])` μόνο για πίνακα του ίδιου
 *    module· η ισότητα με την πηγή κλειδώνεται με άγκυρα.
 */
export const LICENCE_REGISTRY_LABEL_KEYS: Readonly<Record<ProfessionalLicence, string>> = {
  'energy-inspector': 'property-market:registries.ypen.name',
  'electrical-installer': 'property-market:registries.regionalAuthority.name',
};

/** Ένας μεταφραστής, όποιος κι αν είναι — το `t` της οθόνης ή το `createBundleTranslate` του διακομιστή (email, §28). */
export type LabelTranslate = (key: string, params?: Record<string, string>) => string;

/**
 * Το όνομα ενός προσόντος — με το μητρώο, όταν είναι άδεια. Ένα σημείο για τη γραμμή «Ποιος το εκδίδει», τον διάλογο
 * ανάθεσης (§27) **και** το email προς τον ιδιοκτήτη (§28): ό,τι λέει η οθόνη, το λέει και το μήνυμα.
 */
export function qualificationText(t: LabelTranslate, qualification: IssuerQualification): string {
  const label = t(ISSUER_QUALIFICATION_LABEL_KEYS[qualification]);
  const spec = ISSUER_QUALIFICATION_SPECS[qualification];
  if (spec.kind === 'occupation') return label;
  return t(ISSUER_KEYS.registered, { qualification: label, registry: t(LICENCE_REGISTRY_LABEL_KEYS[spec.licence]) });
}

export const ISSUER_AUTHORITY_LABEL_KEYS: Readonly<Record<IssuerAuthority, string>> = {
  aade: `${K}issuer.authority.aade`,
  efka: `${K}issuer.authority.efka`,
  ypen: `${K}issuer.authority.ypen`,
  ktimatologio: `${K}issuer.authority.ktimatologio`,
};

export const OBLIGOR_LABEL_KEYS: Readonly<Record<DocumentObligor, string>> = {
  owner: `${K}issuer.obligor.owner`,
};

/** «Τον ορίζει …» — πλήρης πρόταση ανά υπόχρεο (ποτέ συναρμολόγηση άρθρου/πτώσης από κομμάτια). */
export const APPOINTED_BY_LABEL_KEYS: Readonly<Record<DocumentObligor, string>> = {
  owner: `${K}issuer.appointedBy.owner`,
};

/** ADR-915 §45.15 — η ιδιότητα του υπευθύνου αυτοψίας: ο ΙΔΙΟΣ κατάλογος για το πάνελ, τον χώρο και το ιστορικό. */
export const INSPECTION_ROLE_LABEL_KEYS: Readonly<Record<InspectionContactRole, string>> = {
  owner: `${K}issuance.inspectionRole.owner`,
  manager: `${K}issuance.inspectionRole.manager`,
  tenant: `${K}issuance.inspectionRole.tenant`,
  technical: `${K}issuance.inspectionRole.technical`,
  other: `${K}issuance.inspectionRole.other`,
};

/** ADR-915 §26 — ο ΕΝΑΣ υπεύθυνος των εγγράφων ακινήτου με πολλούς ιδιοκτήτες (`obligor-lead.ts`). */
export const LEAD_KEYS = {
  role: `${K}issuer.lead.role`,
  stale: `${K}issuer.lead.stale`,
  coOwners: `${K}issuer.lead.coOwners`,
  coOwnersHeading: `${K}issuer.lead.coOwnersHeading`,
  onePerProperty: `${K}issuer.lead.onePerProperty`,
  onePerPropertyUndesignated: `${K}issuer.lead.onePerPropertyUndesignated`,
  saving: `${K}issuer.lead.saving`,
} as const;

/** Γιατί αυτός — δεμένο στο κλειστό σύνολο `OBLIGOR_LEAD_BASES`. */
export const LEAD_BASIS_KEYS: Readonly<Record<ObligorLeadBasis, string>> = {
  explicit: `${K}issuer.lead.basis.explicit`,
  sole: `${K}issuer.lead.basis.sole`,
  'majority-share': `${K}issuer.lead.basis.majority-share`,
  'contract-principal': `${K}issuer.lead.basis.contract-principal`,
};

/** Γιατί κανείς — δεμένο στο κλειστό σύνολο `OBLIGOR_UNDESIGNATED_REASONS`. */
export const LEAD_UNDESIGNATED_KEYS: Readonly<Record<ObligorUndesignatedReason, string>> = {
  'no-majority': `${K}issuer.lead.undesignated.no-majority`,
  'unknown-shares': `${K}issuer.lead.undesignated.unknown-shares`,
};

/** ADR-915 §26 — ο διάλογος «Ορισμός υπευθύνου». */
export const LEAD_PICKER_KEYS = {
  set: `${K}leadPicker.set`,
  change: `${K}leadPicker.change`,
  title: `${K}leadPicker.title`,
  description: `${K}leadPicker.description`,
  legend: `${K}leadPicker.legend`,
  automatic: `${K}leadPicker.automatic`,
  automaticHint: `${K}leadPicker.automaticHint`,
  share: `${K}leadPicker.share`,
  cancel: `${K}leadPicker.cancel`,
  save: `${K}leadPicker.save`,
  saving: `${K}leadPicker.saving`,
} as const;

/**
 * Άρνηση του διακομιστή → μήνυμα (`REFUSAL_STATUS` του route). Άγνωστος κωδικός / δίκτυο ⇒ `failed`.
 * ⚠️ Τα κλειδιά-κωδικοί είναι ίδιοι με του route — η ισότητα κλειδώνεται με άγκυρα στο test.
 */
export const LEAD_PICKER_REFUSAL_CODES = ['NOT_AN_OWNER', 'OWNERS_UNKNOWN', 'NOT_FOUND'] as const;
export type LeadPickerRefusalCode = (typeof LEAD_PICKER_REFUSAL_CODES)[number];

export const LEAD_PICKER_ERROR_KEYS: Readonly<Record<LeadPickerRefusalCode | 'failed', string>> = {
  failed: `${K}leadPicker.error.failed`,
  NOT_AN_OWNER: `${K}leadPicker.error.notAnOwner`,
  OWNERS_UNKNOWN: `${K}leadPicker.error.ownersUnknown`,
  NOT_FOUND: `${K}leadPicker.error.notFound`,
};

/** ADR-915 §24 — «Επόμενο βήμα»: ενέργειες που παράγονται από τον εκδότη (`document-next-step.ts`). */
export const NEXT_STEP_KEYS = {
  heading: `${K}nextStep.heading`,
  findProfessional: `${K}nextStep.findProfessional`,
  findProfessionalNear: `${K}nextStep.findProfessionalNear`,
  findProfessionalAnywhere: `${K}nextStep.findProfessionalAnywhere`,
  selfService: `${K}nextStep.selfService`,
  selfServiceLookup: `${K}nextStep.selfServiceLookup`,
  selfServiceHint: `${K}nextStep.selfServiceHint`,
  opensInNewTab: `${K}nextStep.opensInNewTab`,
} as const;

/** Η ετικέτα του κουμπιού ανά πράξη της υπηρεσίας (ADR-949 Α-1) — ολική: νέα πράξη δεν μεταγλωττίζεται χωρίς λέξη. */
export const SELF_SERVICE_ACTION_KEYS: Readonly<Record<AuthorityServiceAction, string>> = {
  // Ωμά κλειδιά (όχι `NEXT_STEP_KEYS.…`): ο στατικός επιλυτής της 3.34 λύνει πίνακες με κυριολεκτικές τιμές.
  issue: `${K}nextStep.selfService`,
  lookup: `${K}nextStep.selfServiceLookup`,
};

/** Η διαδρομή μέσα στην πύλη της αρχής — μία ανά υπηρεσία· η πηγή της ζει στο `AUTHORITY_SERVICE_SPECS.pathSource`. */
export const SELF_SERVICE_PATH_KEYS: Readonly<Record<AuthorityService, string>> = {
  'aade-tax-clearance': `${K}nextStep.path.aade-tax-clearance`,
  'aade-enfia-certificate': `${K}nextStep.path.aade-enfia-certificate`,
  'efka-insurance-clearance': `${K}nextStep.path.efka-insurance-clearance`,
  'aade-e9': `${K}nextStep.path.aade-e9`,
  'aade-enfia-assessment': `${K}nextStep.path.aade-enfia-assessment`,
  'ypen-e-adeies-search': `${K}nextStep.path.ypen-e-adeies-search`,
  'ktimatologio-pka': `${K}nextStep.path.ktimatologio-pka`,
};

/** ADR-915 §14 — από πού ήρθε η λήξη· `floor` = το εγγυημένο κατώτατο («τουλάχιστον έως»), όχι η πραγματική λήξη. */
export const EXPIRY_SOURCE_LABEL_KEYS: Readonly<Record<ExpirySource, string>> = {
  rule: `${K}row.sourceRule`,
  printed: `${K}row.sourcePrinted`,
  floor: `${K}row.sourceFloor`,
};

export const PROCESS_LABEL_KEYS: Readonly<Record<DocumentProcess, string>> = {
  conveyance: `${K}dependents.conveyance`,
  'listing-publication': `${K}dependents.listing-publication`,
  'property-upkeep': `${K}dependents.property-upkeep`,
};

export const IMPACT_LABEL_KEYS: Readonly<Record<DependentImpact, string>> = {
  stops: `${K}dependents.stops`,
  unaffected: `${K}dependents.unaffected`,
  undetermined: `${K}dependents.undetermined`,
  absent: `${K}dependents.absent`,
};

export const POLICY_LABEL_KEYS: Readonly<Record<RequirementPolicy, string>> = {
  block: `${K}dependents.block`,
  warn: `${K}dependents.warn`,
};

export const TRUNCATED_SOURCE_KEYS: Readonly<Record<RegistrySource, string>> = {
  files: `${K}truncated.files`,
  declared: `${K}truncated.declared`,
  cases: `${K}truncated.cases`,
  'owner-properties': `${K}truncated.owner-properties`,
  listings: `${K}truncated.listings`,
  'issuance-assignments': `${K}truncated.issuance-assignments`,
  'undeclared-files': `${K}truncated.undeclared-files`,
  'upkeep-declarations': `${K}truncated.upkeep-declarations`,
  'company-properties': `${K}truncated.company-properties`,
};

/** ADR-915 §33 — «Συμπλήρωση στοιχείων» εγγράφου από το μητρώο. */
export const FACTS_DECLARATION_KEYS = {
  declare: `${K}factsDeclaration.declare`,
  correct: `${K}factsDeclaration.correct`,
  title: `${K}factsDeclaration.title`,
  description: `${K}factsDeclaration.description`,
  classificationLegend: `${K}factsDeclaration.classificationLegend`,
  classificationUnknown: `${K}factsDeclaration.classificationUnknown`,
  classificationSuggested: `${K}factsDeclaration.classificationSuggested`,
  cancel: `${K}factsDeclaration.cancel`,
  save: `${K}factsDeclaration.save`,
  saving: `${K}factsDeclaration.saving`,
  saved: `${K}factsDeclaration.saved`,
} as const;

/**
 * Η κατηγορία όπως τη γράφει ο εκδότης (ADR-915 §32 — σήμερα μόνο η ΥΔΕ: Α/Β/Γ). Νέα κατηγορία στο
 * `DOCUMENT_CLASSIFICATIONS` δεν μεταγλωττίζεται χωρίς ετικέτα εδώ.
 */
export const CLASSIFICATION_LABEL_KEYS: Readonly<Record<DocumentClassification, string>> = {
  A: `${K}factsDeclaration.classification.A`,
  B: `${K}factsDeclaration.classification.B`,
  C: `${K}factsDeclaration.classification.C`,
};

/** Κάθε άρνηση (του κριτή ή του διακομιστή) λέει **γιατί**· `failed` = δίκτυο / άγνωστος κωδικός. */
export const FACTS_DECLARATION_ERROR_KEYS: Readonly<Record<FactsDeclarationServiceRefusal | 'failed', string>> = {
  failed: `${K}factsDeclaration.error.failed`,
  absent: `${K}factsDeclaration.error.absent`,
  'kind-not-promised': `${K}factsDeclaration.error.kindNotPromised`,
  'not-this-object': `${K}factsDeclaration.error.notThisObject`,
  outranked: `${K}factsDeclaration.error.outranked`,
  empty: `${K}factsDeclaration.error.empty`,
  'invalid-date': `${K}factsDeclaration.error.invalidDate`,
  'not-printed': `${K}factsDeclaration.error.notPrinted`,
  'validity-before-issue': `${K}factsDeclaration.error.validityBeforeIssue`,
  'classification-invalid': `${K}factsDeclaration.error.classificationInvalid`,
};
