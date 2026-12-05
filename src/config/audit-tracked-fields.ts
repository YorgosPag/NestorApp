/**
 * Audit Trail — Tracked Fields Configuration
 *
 * Single source of truth for which fields are tracked per entity type.
 * Shared between client (diff computation) and server (validation).
 *
 * @module config/audit-tracked-fields
 * @enterprise ADR-195 — Entity Audit Trail
 */

import type { AuditFieldChange } from '@/types/audit-trail';
import {
  flattenForTracking as sharedFlattenForTracking,
  diffTrackedFields as sharedDiffTrackedFields,
  type TrackedFieldDef,
  legacyLabelMap,
} from '@/lib/audit/audit-diff';
import { formatAuditCoordinates } from '@/lib/audit/audit-coordinates';
import { formatCompanyPhotoCaption, formatCompanyPhotoFocalPoint } from '@/lib/contacts/company-photos';
import { AUDIT_VALUE_CATALOGS } from '@/config/audit-value-catalogs';
import { CONTACT_COLLECTION_IDENTITY } from '@/config/audit-collection-identity';
import {
  AUDIT_ADDRESS_TYPE_CATALOG,
  AUDIT_AREA_PARTS_CATALOG,
  AUDIT_LEGACY_KAD_TYPE_CATALOG,
  AUDIT_EMAIL_TYPE_CATALOG,
  AUDIT_ENERGY_CERTIFICATE_VALUE_CATALOGS,
  AUDIT_KAD_TYPE_CATALOG,
  AUDIT_PERSONA_TYPE_CATALOG,
  AUDIT_PHONE_TYPE_CATALOG,
  AUDIT_PROFESSIONAL_LICENCE_CATALOG,
  AUDIT_REGISTRY_AUTHORITY_CATALOG,
  AUDIT_LICENCE_GRADE_ITEM_CATALOGS,
  AUDIT_LICENCE_GRADE_SCOPE_CATALOG,
  AUDIT_PROPERTY_ATTRIBUTE_CATALOG,
  AUDIT_SOCIAL_MEDIA_TYPE_CATALOG,
  AUDIT_SOCIAL_PLATFORM_CATALOG,
  AUDIT_WEBSITE_TYPE_CATALOG,
} from '@/config/audit-value-vocabularies';
import {
  CATALOG_ASSET_TRACKED_FIELDS,
  CATALOG_ATTRIBUTE_GROUP_TRACKED_FIELDS,
  CATALOG_ATTRIBUTE_TRACKED_FIELDS,
  CATALOG_CATEGORY_TRACKED_FIELDS,
  CATALOG_FAMILY_TRACKED_FIELDS,
  CATALOG_MEASUREMENT_FAMILY_TRACKED_FIELDS,
  CATALOG_PRODUCT_MODEL_TRACKED_FIELDS,
  CATALOG_PRODUCT_TRACKED_FIELDS,
  CATALOG_SETTINGS_TRACKED_FIELDS,
  CATALOG_SUPPLIER_PROFILE_TRACKED_FIELDS,
  CATALOG_PRICE_LIST_TRACKED_FIELDS,
  CATALOG_PRICE_LIST_VERSION_TRACKED_FIELDS,
  CATALOG_PRICE_LIST_LINE_TRACKED_FIELDS,
  CATALOG_IMPORT_PROFILE_TRACKED_FIELDS,
  CATALOG_IMPORT_BATCH_TRACKED_FIELDS,
  CATALOG_IMPORT_PROPOSAL_TRACKED_FIELDS,
  CATALOG_IMPORT_LABEL_MEMORY_TRACKED_FIELDS,
  SUPPLIER_VERIFICATION_TRACKED_FIELDS,
  SUPPLIER_BRAND_CLAIM_TRACKED_FIELDS,
  CATALOG_DISCOUNT_GROUP_TRACKED_FIELDS,
  CATALOG_CUSTOMER_GROUP_TRACKED_FIELDS,
  CATALOG_CUSTOMER_ASSIGNMENT_TRACKED_FIELDS,
  CATALOG_DISCOUNT_CONDITION_TRACKED_FIELDS,
  CATALOG_PUBLICATION_RECIPE_TRACKED_FIELDS,
  CATALOG_PUBLICATION_RUN_TRACKED_FIELDS,
  CATALOG_EDITION_TRACKED_FIELDS,
  CATALOG_VISIBILITY_RULE_TRACKED_FIELDS,
  SUPPLY_RELATIONSHIP_TRACKED_FIELDS,
  SUPPLY_REQUEST_LINK_TRACKED_FIELDS,
} from '@/config/audit-tracked-fields-catalog';
import {
  SUBCONTRACT_CLAUSE_TRACKED_FIELDS,
  SUBCONTRACT_CLAUSE_VERSION_TRACKED_FIELDS,
  SUBCONTRACT_TRADE_TEMPLATE_TRACKED_FIELDS,
  SUBCONTRACT_AGREEMENT_TRACKED_FIELDS,
  SUBCONTRACT_AGREEMENT_REVISION_TRACKED_FIELDS,
} from '@/config/audit-tracked-fields-subcontracts';
import { BUILDING_OBJECTIVE_VALUE_FIELDS } from '@/lib/objective-value/building-objective-value-facts';
import {
  DISMISSED_COMMON_SPACE_SUGGESTIONS_FIELD,
  dismissedCommonSpaceSuggestionKeys,
} from '@/lib/common-spaces/common-space-suggestion-dismissals';
import { OBJECTIVE_VALUE_DECLARED_FIELDS } from '@/lib/objective-value/objective-value-declarations';
import { UNDECLARED_COMMON_CHARGES } from '@/lib/common-charges/common-charges';
import { UNDECLARED_ENERGY_CERTIFICATE, type EnergyCertificate } from '@/lib/energy-certificate/energy-certificate';
import { scheduledAvailability } from '@/lib/listings/availability-window';
import { readAvailabilityDeclaration } from '@/lib/listings/listing-availability';

// Re-export the SSoT type so consumers that already import from this file
// (the historical home of `*_TRACKED_FIELDS`) can keep their imports.
export type { TrackedFieldDef } from '@/lib/audit/audit-diff';

/** Narrow alias for the collection variant — one-liner so the per-entity maps stay readable. */
type CollectionDef = Extract<TrackedFieldDef, { kind: 'collection' }>;

/**
 * Merge a plain `field → label` registry with full-definition overrides.
 * Fields listed in `collections` take that definition as-is — a
 * `{ kind: 'collection', ... }`, or a scalar that needs more than a label
 * (e.g. a value projector); the remainder default to `{ kind: 'scalar', label }`.
 * This keeps the raw label maps compact while the richer definitions stay
 * colocated with the entity they describe (ADR-195 Phase 11).
 */
function mergeDefs(
  raw: Record<string, string>,
  collections: Record<string, TrackedFieldDef>,
): Record<string, TrackedFieldDef> {
  const out: Record<string, TrackedFieldDef> = {};
  for (const [field, label] of Object.entries(raw)) {
    out[field] = field in collections ? collections[field] : { kind: 'scalar', label };
  }
  for (const [field, def] of Object.entries(collections)) {
    if (!(field in out)) out[field] = def;
  }
  return out;
}

// ============================================================================
// PROPERTY TRACKED FIELDS (Centralized — previously in properties/[id]/route.ts)
// ============================================================================

/**
 * **Οι δηλώσεις της αντικειμενικής** (ADR-898 Φ3β) — ΕΝΑ μπλοκ για ιδιώτη ΚΑΙ εταιρεία, όπως ο τύπος. Παράγεται από τη
 * λίστα-πηγή των πεδίων: νέο δηλώσιμο πεδίο ⇒ ίχνος χωρίς δεύτερη γραμμή εδώ. Ετικέτες: `audit.fields.objectiveValueDeclarations.*`
 * (γενικό επίπεδο — ίδιες λέξεις και για τις δύο οντότητες).
 */
const OBJECTIVE_VALUE_TRACKED_FIELDS_RAW: Record<string, string> = Object.fromEntries(
  (['display', ...OBJECTIVE_VALUE_DECLARED_FIELDS] as const).map((field) => {
    const path = `objectiveValueDeclarations.${field}`;
    return [path, path];
  }),
);

/**
 * **Τα κοινόχρηστα** (ADR-777 §8.93) — ίδιο ιδίωμα με το από πάνω: ΕΝΑ μπλοκ για ιδιώτη ΚΑΙ εταιρεία, και τα
 * μονοπάτια **παράγονται** από το ίδιο το μπλοκ (`UNDECLARED_COMMON_CHARGES`): νέο πεδίο του ⇒ ίχνος χωρίς δεύτερη
 * γραμμή εδώ. Ετικέτες: `audit.fields.commonCharges.*`.
 */
const COMMON_CHARGES_TRACKED_FIELDS_RAW: Record<string, string> = Object.fromEntries(
  Object.keys(UNDECLARED_COMMON_CHARGES).map((field) => {
    const path = `commonCharges.${field}`;
    return [path, path];
  }),
);

/**
 * **Το ενεργειακό πιστοποιητικό** (ADR-777 §8.94) — ίδιο ιδίωμα: ΕΝΑ μπλοκ για ιδιώτη ΚΑΙ εταιρεία, μονοπάτια
 * **παραγόμενα** από το `UNDECLARED_ENERGY_CERTIFICATE`.
 *
 * ⚠️ **Το αναγνωριστικό ΔΕΝ είναι το μονοπάτι**, σε αντίθεση με τα δύο από πάνω: το `audit.fields.energy` είναι ήδη
 * **κείμενο** («Ενεργειακή κλάση» — η ετικέτα των παλιών γραμμών, που έγραφαν ολόκληρο το αντικείμενο), άρα δεν μπορεί
 * να γίνει και κόμβος. Οι ετικέτες ζουν στο `audit.fields.energyCertificate.*`.
 */
const ENERGY_CERTIFICATE_TRACKED_FIELDS_RAW: Record<string, string> = Object.fromEntries(
  Object.keys(UNDECLARED_ENERGY_CERTIFICATE).map((field) => [`energy.${field}`, `energyCertificate.${field}`]),
);

/**
 * ADR-195 (κ) — η ΖΩΝΤΑΝΗ ετικέτα των ίδιων πεδίων. Επειδή το αναγνωριστικό ≠ μονοπάτι, ο αναγνώστης δεν μπορούσε να
 * τη βρει (`audit.fields.energy` είναι κείμενο, όχι κόμβος) ⇒ έδειχνε το αποθηκευμένο `energyCertificate.class` ΩΣ
 * «αποσυρμένο πεδίο». Το `labelKey` διαβάζεται ΜΟΝΟ στην ανάγνωση: ο γραφέας γράφει ακόμη `label` (αμετάβλητο).
 */
const ENERGY_CERTIFICATE_FIELD_DEFS: Record<string, TrackedFieldDef> = Object.fromEntries(
  (Object.keys(UNDECLARED_ENERGY_CERTIFICATE) as (keyof EnergyCertificate)[]).map((field) => {
    const label = ENERGY_CERTIFICATE_TRACKED_FIELDS_RAW[`energy.${field}`];
    const enumCatalog = AUDIT_ENERGY_CERTIFICATE_VALUE_CATALOGS[field];
    return [`energy.${field}`, {
      kind: 'scalar', label, labelKey: `common-audit:audit.fields.${label}`, ...(enumCatalog ? { enumCatalog } : {}),
    }];
  }),
);

/**
 * Fields tracked for property audit trail (raw field → **field identifier**).
 *
 * ⚠️ **ΟΧΙ ετικέτες** — ADR-852 §4.6.1, διορθωμένο 2026-09-12. Αυτό το σχόλιο έγραφε
 * «raw field → Greek label» και **διαψευδόταν από το ίδιο του το περιεχόμενο**:
 * `name: 'name'`, `'commercial.askingPrice': 'commercial.askingPrice'`. Η τιμή γίνεται
 * `TrackedFieldDef.label` και γράφεται **αυτούσια** σε κάθε `AuditFieldChange` ⇒ το
 * **χρονικό** κανάλι του audit είναι σήμερα άδειο εδώ, όπως παντού στο έργο.
 *
 * 🔑 Ότι οι οθόνες CRM **δείχνουν** σωστές ετικέτες δεν το οφείλουν σε αυτόν τον πίνακα:
 * το οφείλουν στο **i18n** (`audit.fields.*`, 174 κλειδιά — το **ζωντανό** κανάλι). Γι'
 * αυτό το BIM σπάει και το CRM όχι, και γι' αυτό τα 133 κενά είναι **όντως** BIM.
 * *(Το ομόλογο σχόλιο του contact παρακάτω το έλεγε ήδη σωστά.)*
 */
const PROPERTY_TRACKED_FIELDS_RAW: Record<string, string> = {
  // Core fields
  name: 'name',
  type: 'type',
  status: 'status',
  floor: 'floor',
  floorKind: 'floorKind',
  area: 'area',
  price: 'price',
  description: 'description',
  buildingId: 'buildingId',
  projectId: 'projectId',
  // companyId intentionally omitted — it is the tenant isolation key and
  // never changes after creation. Tracking it produces noise (raw ID) with
  // no informational value for the property audit timeline.
  // Extended fields (from PropertyFieldsBlock)
  layout: 'layout',
  areas: 'areas',
  orientations: 'orientations',
  condition: 'condition',
  // ADR-777 §8.94 — ανά πεδίο του ΠΕΑ (ήταν ολόκληρο το αντικείμενο: «άλλαξε το energy», χωρίς να λέει τι).
  ...ENERGY_CERTIFICATE_TRACKED_FIELDS_RAW,
  finishes: 'finishes',
  interiorFeatures: 'interiorFeatures',
  securityFeatures: 'securityFeatures',
  systemsOverride: 'systemsOverride',
  // Commercial status (top-level)
  commercialStatus: 'commercialStatus',
  // ADR-864 §5.1 — ποιος βλέπει την αγγελία (αλλαγή κοινού = πράξη με ίχνος, Ε-3)
  marketingAudience: 'marketingAudience',
  // ADR-898 Φ3β-3 — οι δηλώσεις της αντικειμενικής: ίδιο μπλοκ, ίδιο ίχνος με τον ιδιώτη (CHECK 3.17).
  ...OBJECTIVE_VALUE_TRACKED_FIELDS_RAW,
  // ADR-777 §8.93 — τα κοινόχρηστα: ίδιο μπλοκ, ίδιο ίχνος με τον ιδιώτη.
  ...COMMON_CHARGES_TRACKED_FIELDS_RAW,
  // Commercial sub-fields (dot-notation — human-readable, no internal IDs)
  'commercial.askingPrice': 'commercial.askingPrice',
  // ADR-777 §8.60.18 — το ενοίκιο ήταν το ΜΟΝΟ ποσό της φόρμας χωρίς ίχνος στο ιστορικό.
  'commercial.rentPrice': 'commercial.rentPrice',
  'commercial.finalPrice': 'commercial.finalPrice',
  'commercial.reservationDeposit': 'commercial.reservationDeposit',
  'commercial.owners': 'commercialOwners',
  'commercial.reservationDate': 'commercial.reservationDate',
  'commercial.saleDate': 'commercial.saleDate',
};

// ============================================================================
// PROJECT TRACKED FIELDS
// ============================================================================

/**
 * Fields tracked for project audit trail (field → **field identifier**, όχι ετικέτα —
 * δες `PROPERTY_TRACKED_FIELDS_RAW` παραπάνω· ADR-852 §4.6.1, διορθωμένο 2026-09-12).
 *
 * Used by `/api/projects/[projectId]` PATCH handler via
 * `EntityAuditService.diffFields()` / `diffFieldsWithResolution()`.
 *
 * Explicit whitelist: internal fields (`updatedAt`, `updatedBy`, `_v`, cache
 * keys, …) are intentionally excluded so they don't produce ghost entries in
 * the per-project History tab.
 */
const PROJECT_TRACKED_FIELDS_RAW: Record<string, string> = {
  // ── Identity ──
  name: 'name',
  title: 'title',
  description: 'description',
  status: 'status',
  type: 'type',

  // ── Company links (ADR-232: linkedCompanyId is business entity, companyId is tenant) ──
  company: 'company',
  linkedCompanyId: 'linkedCompanyId',
  linkedCompanyName: 'linkedCompanyName',

  // ── Location ──
  // NOTE: `address` and `city` are legacy fields auto-derived from addresses[].isPrimary.
  // They are intentionally excluded from tracking to avoid duplicate audit entries
  // whenever an address is added/edited (the `addresses` collection field already
  // captures all changes with full sub-field detail).
  addresses: 'addresses',
  location: 'location',

  // ── Progress / financials ──
  progress: 'progress',
  totalValue: 'totalValue',
  totalArea: 'totalArea',
  budget: 'budget',

  // ── Timeline ──
  startDate: 'startDate',
  completionDate: 'completionDate',
  endDate: 'endDate',
  duration: 'duration',
  startYear: 'startYear',

  // ── Classification ──
  priority: 'priority',
  riskLevel: 'riskLevel',
  complexity: 'complexity',

  // ── Permits / legal ──
  buildingBlock: 'buildingBlock',
  protocolNumber: 'protocolNumber',
  licenseNumber: 'licenseNumber',
  issuingAuthority: 'issuingAuthority',
  issueDate: 'issueDate',

  // ── Feature flags ──
  hasPermits: 'hasPermits',
  hasFinancing: 'hasFinancing',
  isEcological: 'isEcological',
  hasSubcontractors: 'hasSubcontractors',
  isActive: 'isActive',
  hasIssues: 'hasIssues',

  // ── ADR-244: Landowners / bartex ──
  landowners: 'landowners',
  bartexPercentage: 'bartexPercentage',

  // ── ADR-186 §8b: Building Code (ΝΟΚ Phase 2) ──
  // Object-typed field; per-subkey changes surface as `buildingCode → JSON diff`.
  // Sub-field expansion can be added later via a TrackedFieldDef collection definition.
  buildingCode: 'buildingCode',
};

// ============================================================================
// CONTACT TRACKED FIELDS
// ============================================================================

/** Fields tracked for contact audit trail (raw field → field identifier) */
const CONTACT_TRACKED_FIELDS_RAW: Record<string, string> = {
  // ── Identity (shared) ──
  firstName: 'firstName',
  lastName: 'lastName',
  fatherName: 'fatherName',
  motherName: 'motherName',
  middleName: 'middleName',
  nickname: 'nickname',
  companyName: 'companyName',
  serviceName: 'serviceName',
  type: 'type',
  status: 'status',

  // ── Individual — Personal ──
  birthDate: 'birthDate',
  birthCountry: 'birthCountry',
  gender: 'gender',
  amka: 'amka',

  // ── Individual — Identity Documents ──
  documentType: 'documentType',
  documentIssuer: 'documentIssuer',
  documentNumber: 'documentNumber',
  documentIssueDate: 'documentIssueDate',
  documentExpiryDate: 'documentExpiryDate',

  // ── Tax / Legal ──
  vatNumber: 'vatNumber',
  taxOffice: 'taxOffice',
  idNumber: 'idNumber',
  profession: 'profession',

  // ── Individual — Professional ──
  specialty: 'specialty',
  employer: 'employer',
  employerId: 'employerId',
  position: 'position',
  department: 'department',
  workAddress: 'workAddress',
  workWebsite: 'workWebsite',
  escoLabel: 'escoLabel',
  iscoCode: 'iscoCode',
  escoSkills: 'escoSkills',
  licences: 'licences',

  // ── Individual — Family ──
  maritalStatus: 'maritalStatus',
  spouse: 'spouse',
  children: 'children',

  // ── Contact info (arrays — serialized to JSON for diff) ──
  emails: 'emails',
  phones: 'phones',
  websites: 'websites',
  socialMedia: 'socialMedia',

  // ── Address fields ──
  addresses: 'addresses',
  'customFields.companyAddresses': 'customFields.companyAddresses',

  // ── Categorization ──
  tags: 'tags',
  isFavorite: 'isFavorite',
  category: 'category',

  // ── Notes ──
  notes: 'notes',

  // ── Photos / Media ──
  // photoURL: excluded — derived from multiplePhotoURLs[0], not independent data
  multiplePhotoURLs: 'multiplePhotoURLs',
  companyPhotos: 'companyPhotos', // ADR-956 (α) — συλλογή εταιρείας (αυθεντία· το `multiplePhotoURLs` της εταιρείας = κάτοπτρο)
  logoURL: 'logoURL',
  representativePhotoURL: 'representativePhotoURL',

  // ── Company-specific ──
  legalForm: 'legalForm',
  companyType: 'companyType',
  legalName: 'legalName',
  tradeName: 'tradeName',
  companyPresentation: 'companyPresentation', // ADR-956 Δ10 — δημόσιο κείμενο ⇒ ιστορικό κάθε αλλαγής
  gemiNumber: 'gemiNumber',
  registrationNumber: 'registrationNumber',
  industry: 'industry',
  sector: 'sector',
  numberOfEmployees: 'numberOfEmployees',
  annualRevenue: 'annualRevenue',
  contactPersons: 'contactPersons',
  'customFields.activities': 'customFields.activities',
  'customFields.chamber': 'customFields.chamber',
  'customFields.activityCodeKAD': 'customFields.activityCodeKAD',
  'customFields.activityDescription': 'customFields.activityDescription',
  'customFields.activityType': 'customFields.activityType',
  'customFields.gemiStatus': 'customFields.gemiStatus',
  'customFields.gemiStatusDate': 'customFields.gemiStatusDate',
  'customFields.capitalAmount': 'customFields.capitalAmount',
  'customFields.currency': 'customFields.currency',
  'customFields.registrationDate': 'customFields.registrationDate',
  'customFields.lastUpdateDate': 'customFields.lastUpdateDate',
  'customFields.gemiDepartment': 'customFields.gemiDepartment',
  'customFields.prefecture': 'customFields.prefecture',
  'customFields.municipality': 'customFields.municipality',

  // ── Service-specific ──
  name: 'name',
  shortName: 'shortName',
  supervisionMinistry: 'supervisionMinistry',
  serviceType: 'serviceType',
  parentOrganization: 'parentOrganization',
  serviceCode: 'serviceCode',
  registryNumber: 'registryNumber',
  responsibleMinistry: 'responsibleMinistry',
  division: 'division',
  operatingHours: 'operatingHours',
  responsiblePersons: 'responsiblePersons',
  servicesProvided: 'servicesProvided',

  // ── Personas (ADR-121) ──
  personas: 'personas',
  personaTypes: 'personaTypes',

  // ── Παράγωγα ευρετήρια (ADR-944) ──
  emailKeys: 'emailKeys',
};

// Fields exclusive to a specific contact type — excluded from audit diffs
// for other types to prevent noise from form defaults (e.g. serviceType on individual).
const SERVICE_EXCLUSIVE: ReadonlySet<string> = new Set([
  'name', 'shortName', 'supervisionMinistry',
  'serviceType', 'serviceName', 'parentOrganization', 'serviceCode',
  'registryNumber', 'responsibleMinistry', 'division', 'operatingHours',
  'responsiblePersons', 'servicesProvided',
]);
// Note: 'name', 'shortName', 'supervisionMinistry' are already in SERVICE_EXCLUSIVE,
// so they're excluded from individual/company diffs via that set. They must NOT
// be added to COMPANY/INDIVIDUAL exclusives, otherwise they get excluded from
// service diffs as well (excludeSet for 'service' = COMPANY ∪ INDIVIDUAL).
const COMPANY_EXCLUSIVE: ReadonlySet<string> = new Set([
  'companyName', 'legalForm', 'companyType', 'legalName', 'tradeName', 'companyPresentation', 'companyPhotos',
  'gemiNumber', 'registrationNumber', 'industry', 'sector', 'numberOfEmployees',
  'annualRevenue', 'contactPersons',
  'customFields.activities', 'customFields.chamber',
  'customFields.activityCodeKAD', 'customFields.activityDescription',
  'customFields.activityType', 'customFields.gemiStatus', 'customFields.gemiStatusDate',
  'customFields.capitalAmount', 'customFields.currency', 'customFields.registrationDate',
  'customFields.lastUpdateDate', 'customFields.gemiDepartment',
  'customFields.prefecture', 'customFields.municipality',
]);
const INDIVIDUAL_EXCLUSIVE: ReadonlySet<string> = new Set([
  'firstName', 'lastName', 'fatherName', 'motherName', 'middleName',
  'birthDate', 'birthCountry', 'gender', 'amka',
  'documentType', 'documentIssuer', 'documentNumber',
  'documentIssueDate', 'documentExpiryDate',
  'specialty', 'employer', 'employerId', 'position', 'department',
  'workAddress', 'workWebsite', 'escoLabel', 'iscoCode', 'escoSkills', 'licences',
  'maritalStatus', 'spouse', 'children',
]);

// ============================================================================
// COLLECTION REGISTRIES (ADR-195 Phase 11 — key-based reconciliation)
// ============================================================================
//
// Any tracked field whose value is an array lives here. The audit diff
// engine reconciles by `keyBy` and emits per-item entries. Everything else
// falls through as scalar via `mergeDefs`.

const ADDRESS_TRACK_SUB_FIELDS: readonly string[] = [
  'type', 'isPrimary', 'label',
  'street', 'number', 'city', 'postalCode',
  'region', 'regionalUnit', 'country',
  'municipality', 'neighborhood',
  'blockSide', 'floor',
  // Η ΘΕΣΗ (ADR-332 D29): σύρσιμο πινέζας από άνθρωπο **και** ολοκλήρωση από τη μηχανή.
  'coordinates',
];

/**
 * Οι διευθύνσεις έργου **και** κτιρίου στο ιστορικό — **ΕΝΑΣ** ορισμός.
 *
 * 🔑 Τον διαβάζουν και οι τρεις γραφείς: το PATCH του έργου, το PATCH του κτιρίου και η μηχανή
 * ολοκλήρωσης θέσης (`address-position-completion.ts`). Άρα μια αλλαγή θέσης διατυπώνεται
 * **ίδια** όποιος κι αν την έκανε — και η σύμπτυξη συνεδρίας μπορεί να τις συγκρίνει.
 *
 * ⚠️ Το `coordinates` είναι αντικείμενο `{lat, lng}`: χωρίς τον προβολέα, το `serializeScalar`
 * θα το έγραφε ως **ωμό JSON**. Τα `source` / `verifiedAt` / `geocodingMetadata` **δεν**
 * παρακολουθούνται: είναι προέλευση της θέσης, όχι η θέση — το ποιος την έβαλε το λέει ο δράστης.
 */
export const ADDRESS_COLLECTION_DEF: CollectionDef = {
  kind: 'collection',
  label: 'addresses',
  keyBy: 'id',
  labelFields: ['type', 'street', 'number'],
  trackSubFields: ADDRESS_TRACK_SUB_FIELDS,
  subFieldValues: { coordinates: formatAuditCoordinates },
  subFieldLabelScope: 'address',
  // ADR-195 (ζ) — ο τύπος διεύθυνσης έχει ΔΙΚΟ του λεξιλόγιο (όχι τον κατάλογο του ονόματος `type`).
  itemCatalogs: { type: AUDIT_ADDRESS_TYPE_CATALOG },
};

const PROJECT_COLLECTION_DEFS: Record<string, CollectionDef> = {
  addresses: ADDRESS_COLLECTION_DEF,
  landowners: {
    kind: 'collection',
    label: 'landowners',
    keyBy: 'contactId',
    labelFields: ['name'],
    // ADR-745 Φ3α: χωρίς το `acquisitionStatus` εδώ, το audit trail δεν καταγράφει
    // ΠΟΤΕ ποιος άλλαξε στάδιο κτήσης — σιωπηλό κενό ιστορικού, χωρίς σφάλμα.
    trackSubFields: ['name', 'landOwnershipPct', 'allocatedShares', 'acquisitionStatus'],
  },
  // ADR-917 Φ3β — οι γραμμές προϋπολογισμού ζουν στο `project_budget_lines`, όχι στο έγγραφο του έργου·
  // το ιστορικό τους όμως ανήκει στην καρτέλα του **έργου**, ως συλλογή με κλειδί τον κωδικό κόστους (Ζ8).
  // Γραφέας: `project-budget-lines.server.ts` (ο ΕΝΑΣ). Αρχειοθέτηση ⇒ `removed`.
  budgetLines: {
    kind: 'collection',
    label: 'budgetLines',
    keyBy: 'costCode',
    labelFields: ['costCode'],
    trackSubFields: ['amount', 'note'],
    subFieldLabelScope: 'budgetLine',
  },
  // ADR-917 Φ4 — οι κατανομές παραστατικών εξόδου ζουν στο `accounting_expense_documents`· η επίδρασή τους
  // στο κόστος ανήκει στο **έργο** ⇒ ιστορικό εδώ, μία γραμμή ανά (παραστατικό, κωδικός, PO).
  // Γραφέας: `expense-cost-allocations.server.ts` (ο ΕΝΑΣ). Αφαίρεση γραμμής ⇒ `removed`.
  expenseAllocations: {
    kind: 'collection',
    label: 'expenseAllocations',
    keyBy: 'key',
    labelFields: ['document', 'costCode', 'purchaseOrder'],
    trackSubFields: ['netAmount'],
    subFieldLabelScope: 'expenseAllocation',
  },
};

const CONTACT_COLLECTION_DEFS: Record<string, CollectionDef> = {
  emails: {
    kind: 'collection',
    ...CONTACT_COLLECTION_IDENTITY.emails,
    label: 'emails',
    trackSubFields: ['email', 'type', 'isPrimary', 'label'],
    itemCatalogs: { type: AUDIT_EMAIL_TYPE_CATALOG },
  },
  // ADR-944 — παράγωγο των `emails`: σωπαίνει όταν άλλαξαν και τα emails (`CONTACT_DERIVED_MIRRORS`), φαίνεται με
  // ετικέτα όταν άλλαξε μόνο του (συμπλήρωση / απόκλιση) — ποτέ ωμό «emailKeys».
  emailKeys: {
    kind: 'collection',
    ...CONTACT_COLLECTION_IDENTITY.emailKeys,
    label: 'emailKeys',
  },
  phones: {
    kind: 'collection',
    ...CONTACT_COLLECTION_IDENTITY.phones,
    label: 'phones',
    trackSubFields: ['number', 'type', 'isPrimary', 'label', 'countryCode'],
    itemCatalogs: { type: AUDIT_PHONE_TYPE_CATALOG },
  },
  websites: {
    kind: 'collection',
    ...CONTACT_COLLECTION_IDENTITY.websites,
    label: 'websites',
    trackSubFields: ['url', 'type', 'label'],
    itemCatalogs: { type: AUDIT_WEBSITE_TYPE_CATALOG },
  },
  socialMedia: {
    kind: 'collection',
    ...CONTACT_COLLECTION_IDENTITY.socialMedia,
    label: 'socialMedia',
    trackSubFields: ['platform', 'username', 'url', 'type', 'label'],
    itemCatalogs: { type: AUDIT_SOCIAL_MEDIA_TYPE_CATALOG, platform: AUDIT_SOCIAL_PLATFORM_CATALOG },
  },
  addresses: {
    kind: 'collection',
    ...CONTACT_COLLECTION_IDENTITY.addresses,
    label: 'addresses',
    trackSubFields: [
      'type', 'isPrimary', 'label',
      'street', 'number', 'city', 'postalCode',
      'region', 'country',
      'municipality', 'municipalityId', 'regionalUnit',
      'decentAdmin', 'majorGeo', 'settlement', 'settlementId',
      'community', 'municipalUnit',
    ],
    itemCatalogs: { type: AUDIT_ADDRESS_TYPE_CATALOG },
  },
  // ADR-195 (η) — η ΑΥΘΕΝΤΙΚΗ λίστα διευθύνσεων· το `addresses` είναι κάτοπτρό της (`CONTACT_DERIVED_MIRRORS`).
  'customFields.companyAddresses': {
    kind: 'collection',
    ...CONTACT_COLLECTION_IDENTITY['customFields.companyAddresses'],
    // Η ετικέτα ζει ΜΙΑ φορά, στο `CONTACT_TRACKED_FIELDS_RAW` (ωμή διαδρομή ως ετικέτα = κόκκινο CHECK 3.13).
    label: CONTACT_TRACKED_FIELDS_RAW['customFields.companyAddresses'],
    itemCatalogs: { type: AUDIT_ADDRESS_TYPE_CATALOG },
  },
  children: {
    kind: 'collection',
    ...CONTACT_COLLECTION_IDENTITY.children,
    label: 'children',
  },
  contactPersons: {
    kind: 'collection',
    ...CONTACT_COLLECTION_IDENTITY.contactPersons,
    label: 'contactPersons',
    trackSubFields: ['name', 'position', 'department', 'email', 'phone', 'isPrimary'],
  },
  tags: {
    kind: 'collection',
    ...CONTACT_COLLECTION_IDENTITY.tags,
    label: 'tags',
  },
  multiplePhotoURLs: {
    kind: 'collection',
    ...CONTACT_COLLECTION_IDENTITY.multiplePhotoURLs,
    label: 'multiplePhotoURLs',
  },
  // ADR-956 (α) — ταυτότητα = διεύθυνση (το `fileId` λείπει σε παλιές εγγραφές)· αλλαγή είδους/λεζάντας = αλλαγή στοιχείου.
  companyPhotos: {
    kind: 'collection',
    ...CONTACT_COLLECTION_IDENTITY.companyPhotos,
    label: 'companyPhotos',
    // ADR-957 §3.25 Β3 — το σημείο εστίασης (ADR-880) ως ταυτοτικό κείμενο, όχι ωμό JSON.
    trackSubFields: ['subject', 'caption', 'focalPoint'],
    subFieldValues: { caption: formatCompanyPhotoCaption, focalPoint: formatCompanyPhotoFocalPoint },
  },
  responsiblePersons: {
    kind: 'collection',
    ...CONTACT_COLLECTION_IDENTITY.responsiblePersons,
    label: 'responsiblePersons',
    trackSubFields: [
      'name', 'position', 'department', 'email', 'phone',
      'isPrimary', 'responsibilities', 'availableHours',
    ],
  },
  servicesProvided: {
    kind: 'collection',
    ...CONTACT_COLLECTION_IDENTITY.servicesProvided,
    label: 'servicesProvided',
  },
  personas: {
    kind: 'collection',
    ...CONTACT_COLLECTION_IDENTITY.personas,
    label: 'personas',
    itemCatalogs: { personaType: AUDIT_PERSONA_TYPE_CATALOG },
  },
  personaTypes: {
    kind: 'collection',
    ...CONTACT_COLLECTION_IDENTITY.personaTypes,
    label: 'personaTypes',
  },
  escoSkills: {
    kind: 'collection',
    ...CONTACT_COLLECTION_IDENTITY.escoSkills,
    label: 'escoSkills',
  },
  licences: {
    kind: 'collection',
    ...CONTACT_COLLECTION_IDENTITY.licences,
    label: 'licences',
    // ADR-915 §40.5 — «energy-inspector — ypen — 2600» → «Ενεργειακός επιθεωρητής — ΥΠΕΝ — 2600».
    // ADR-915 §40.7 — το υπο-πεδίο `grades` ({"buildings":"B"}) → «Κτίρια: Β΄ τάξη»: λέξεις κλειδιών + τιμών από τη ρίζα.
    subFieldLabelScope: 'licence',
    nestedKeyCatalog: AUDIT_LICENCE_GRADE_SCOPE_CATALOG,
    itemCatalogs: {
      licence: AUDIT_PROFESSIONAL_LICENCE_CATALOG,
      'attestation.registration.authority': AUDIT_REGISTRY_AUTHORITY_CATALOG,
      ...AUDIT_LICENCE_GRADE_ITEM_CATALOGS,
    },
  },
};

const PROPERTY_COLLECTION_DEFS: Record<string, CollectionDef> = {
  orientations: {
    kind: 'collection',
    label: 'orientations',
    keyBy: 'value',
  },
  interiorFeatures: {
    kind: 'collection',
    label: 'interiorFeatures',
    keyBy: 'value',
  },
  securityFeatures: {
    kind: 'collection',
    label: 'securityFeatures',
    keyBy: 'value',
  },
  'commercial.owners': {
    kind: 'collection',
    label: 'commercialOwners',
    keyBy: 'contactId',
    labelFields: ['name'],
    trackSubFields: ['name', 'ownershipPct', 'role', 'paymentPlanId'],
  },
};

// ============================================================================
// EXPORTED REGISTRIES (TrackedFieldDef discriminated union)
// ============================================================================

const PROPERTY_FIELD_DEFS: Record<string, TrackedFieldDef> = {
  // Το `status` ως όνομα πεδίου το κρατά ο κατάλογος του **έργου**· το ακίνητο έχει δικό του λεξιλόγιο.
  status: { kind: 'scalar', label: 'status', enumCatalog: AUDIT_VALUE_CATALOGS.propertyStatus },
  // ADR-195 (ζ) — τα ονόματα των κλειδιών των αντικειμένων: από το λεξιλόγιο, όχι από καθολικό πίνακα του μορφοποιητή.
  areas: { kind: 'scalar', label: 'areas', nestedKeyCatalog: AUDIT_AREA_PARTS_CATALOG },
  layout: { kind: 'scalar', label: 'layout', nestedKeyCatalog: AUDIT_PROPERTY_ATTRIBUTE_CATALOG },
  finishes: { kind: 'scalar', label: 'finishes', nestedKeyCatalog: AUDIT_PROPERTY_ATTRIBUTE_CATALOG },
  systemsOverride: { kind: 'scalar', label: 'systemsOverride', nestedKeyCatalog: AUDIT_PROPERTY_ATTRIBUTE_CATALOG },
  // ADR-919 §11 — «διαθέσιμο από»: σκαλί 1 του επιλυτή, υπερισχύει της υπόσχεσης του κτιρίου.
  availabilityDeclaration: { kind: 'scalar', label: 'availabilityDeclaration', value: formatAuditAvailabilityDeclaration },
};

/** Property audit registry — `field → TrackedFieldDef`. */
export const PROPERTY_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(PROPERTY_TRACKED_FIELDS_RAW, { ...PROPERTY_COLLECTION_DEFS, ...PROPERTY_FIELD_DEFS, ...ENERGY_CERTIFICATE_FIELD_DEFS });

// ============================================================================
// BUILDING TRACKED FIELDS (ADR-195 — creation diff for service-layer writes)
// ============================================================================

/** Fields tracked for building audit trail (raw field → field identifier) */
const BUILDING_TRACKED_FIELDS_RAW: Record<string, string> = {
  // Identity
  name: 'name',
  code: 'code',
  description: 'description',
  status: 'status',
  category: 'category',
  projectId: 'projectId',
  // Location — `address`/`city` excluded (legacy derived fields, tracked via `addresses` collection)
  addresses: 'addresses',
  // Metrics
  totalArea: 'totalArea',
  builtArea: 'builtArea',
  floors: 'floors',
  units: 'units',
  totalValue: 'totalValue',
  progress: 'progress',
  // Timeline
  startDate: 'startDate',
  completionDate: 'completionDate',
  constructionYear: 'constructionYear',
  // Company links
  company: 'company',
  linkedCompanyId: 'linkedCompanyId',
  // ADR-898 Φ4 — τα γεγονότα της αντικειμενικής, από τη λίστα-πηγή (ετικέτες: `audit.fields.objectiveValueFacts.*`)
  ...Object.fromEntries(
    BUILDING_OBJECTIVE_VALUE_FIELDS.map((field) => {
      const path = `objectiveValueFacts.${field}`;
      return [path, path];
    }),
  ),
};

/**
 * Ο δεσμός του κτιρίου προς το επίπεδο Α (`placeRef: {landId, buildingId}`, ADR-777 §14.5) ως τιμή ιστορικού.
 *
 * 🔑 Γράφεται η **ταυτότητα** (`landId` ή `landId/buildingId`), όχι όνομα: ο αναγνώστης του επιπέδου Α
 * (`public-place-read.service.ts`) κρίνει **ύπαρξη**, δεν εκθέτει όνομα τόπου — και ένα όνομα θα ήταν
 * στιγμιότυπο που δεν ξεχωρίζει δύο οικόπεδα στην ίδια οδό. `null` ⇒ ο δεσμός δεν υπάρχει (άρση).
 */
/**
 * Η δήλωση διαθεσιμότητας (ADR-919 §11) ως τιμή ιστορικού: `2027-07-01…2027-09-30 (quarter · declared)`.
 *
 * 🔑 Το **διάστημα** από τον ΕΝΑ κατασκευαστή (`scheduledAvailability`), όχι η άγκυρα: δύο άγκυρες του ίδιου τριμήνου
 * είναι η ίδια υπόσχεση και δεν πρέπει να γράφουν «αλλαγή». Η προέλευση μένει, γιατί «το ενέκρινε άνθρωπος από
 * πρόταση» και «το δήλωσε» είναι διαφορετικά γεγονότα. `null` ⇒ ανάκληση.
 */
function formatAuditAvailabilityDeclaration(value: unknown): string | null {
  const declaration = readAvailabilityDeclaration(value);
  if (declaration === null) return null;
  const availability = scheduledAvailability(declaration.value.precision, declaration.value.anchor);
  if (availability.kind !== 'scheduled') return null;
  const { start, end } = availability.window;
  return `${start}…${end} (${availability.precision} · ${declaration.provenance})`;
}

function formatAuditPlaceRef(value: unknown): string | null {
  if (value === null || typeof value !== 'object') return null;
  const { landId, buildingId } = value as { landId?: unknown; buildingId?: unknown };
  if (typeof landId !== 'string' || landId === '') return null;
  return typeof buildingId === 'string' && buildingId !== '' ? `${landId}/${buildingId}` : landId;
}

const BUILDING_COLLECTION_DEFS: Record<string, TrackedFieldDef> = {
  addresses: ADDRESS_COLLECTION_DEF,
  // Αλλαγή δεσμού αλλάζει **ποιο πράγμα είναι** κάθε αγγελία του κτιρίου — δεν γίνεται να μην αφήνει ίχνος.
  placeRef: { kind: 'scalar', label: 'placeRef', value: formatAuditPlaceRef },
  // ADR-919 §11 — η δημόσια υπόσχεση παράδοσης: δημόσια δέσμευση, άρα ποιος/πότε την άλλαξε μένει πάντα.
  completionDeclaration: { kind: 'scalar', label: 'completionDeclaration', value: formatAuditAvailabilityDeclaration },
  // ADR-931 §6.2 — ποιος απέρριψε/επανέφερε ποια πρόταση κοινόχρηστου (κλειδιά `<κατηγορία>@<όροφος|building>`· το
  // ποιος/πότε της γραμμής ιστορικού είναι ήδη η απόφαση — τα `dismissedBy/At` μένουν εκτός διαφοράς).
  [DISMISSED_COMMON_SPACE_SUGGESTIONS_FIELD]: {
    kind: 'scalar',
    label: DISMISSED_COMMON_SPACE_SUGGESTIONS_FIELD,
    value: (value) => dismissedCommonSpaceSuggestionKeys(value).join(', ') || null,
  },
};

/** Building audit registry — `field → TrackedFieldDef`. */
export const BUILDING_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(BUILDING_TRACKED_FIELDS_RAW, BUILDING_COLLECTION_DEFS);

// ============================================================================
// FLOOR TRACKED FIELDS
// ============================================================================

const FLOOR_TRACKED_FIELDS_RAW: Record<string, string> = {
  name: 'name',
  number: 'number',
  buildingId: 'buildingId',
  projectId: 'projectId',
  units: 'units',
  elevation: 'elevation',
  // Το PATCH τα γράφει (`FLOOR_UPDATE_FIELDS`) — χωρίς αυτά, αλλαγή είδους ή ύψους δεν άφηνε γραμμή.
  kind: 'kind',
  height: 'height',
};

const FLOOR_FIELD_DEFS: Record<string, TrackedFieldDef> = {
  // Ο κατάλογος τιμών δηλώνεται **ανά οντότητα**: το `kind` ως όνομα πεδίου το έχουν και 15+ οντότητες
  // BIM με άλλο λεξιλόγιο. Η ΙΔΙΑ εγγραφή με το `floorKind` των φιλοξενούμενων — ένα λεξιλόγιο, μία λέξη.
  kind: { kind: 'scalar', label: 'kind', enumCatalog: AUDIT_VALUE_CATALOGS.floorKind },
};

/** Floor audit registry — `field → TrackedFieldDef`. */
export const FLOOR_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(FLOOR_TRACKED_FIELDS_RAW, FLOOR_FIELD_DEFS);

// ============================================================================
// STORAGE TRACKED FIELDS
// ============================================================================

/**
 * ADR-777 §8.60.18 — τα εμπορικά πεδία που δηλώνει ο επεξεργαστής ενός **χώρου** (θέση ·
 * αποθήκη): διάθεση και τιμή ανά ρόλο. **Μία** δήλωση για τους δύο, όπως ένα είναι το
 * `SPACE_COMMERCIAL_UPDATE_FIELDS` που τα γράφει.
 *
 * 🧹 Αντικατέστησε το `monthlyRent` της θέσης στάθμευσης: πεδίο που **δεν υπήρχε** σε κανέναν
 * τύπο, mapper ή διαδρομή — ιστορικό για κάτι που δεν γραφόταν ποτέ.
 */
const SPACE_COMMERCIAL_TRACKED_FIELDS_RAW: Record<string, string> = {
  commercialStatus: 'commercialStatus',
  'commercial.askingPrice': 'commercial.askingPrice',
  'commercial.rentPrice': 'commercial.rentPrice',
};

/**
 * ADR-777 §8.60.20 — η λειτουργική κατάσταση του χώρου (ίδιο λεξιλόγιο με τα ακίνητα). Το
 * `status` μένει: είναι πλέον ο κύκλος ζωής (`active` · `deleted`) και τον γράφει ο κάδος.
 */
const SPACE_OPERATIONAL_TRACKED_FIELDS_RAW: Record<string, string> = {
  operationalStatus: 'operationalStatus',
};

/**
 * ADR-898 §19 — η θέση του χώρου κατά την ΠΟΛ.1149/1994 (άρθ. 6 §4 · 7 §4), όταν τη δηλώνει ο άνθρωπος: ποιος είπε
 * «αυτή η αποθήκη μπαίνει από τον δρόμο» αλλάζει ποσό — ίχνος, όπως κάθε δήλωση της αντικειμενικής.
 */
const SPACE_OBJECTIVE_VALUE_TRACKED_FIELDS_RAW: Record<string, string> = {
  objectiveValuePosition: 'objectiveValuePosition',
};

const STORAGE_TRACKED_FIELDS_RAW: Record<string, string> = {
  name: 'name',
  type: 'type',
  status: 'status',
  ...SPACE_OPERATIONAL_TRACKED_FIELDS_RAW,
  buildingId: 'buildingId',
  floor: 'floor',
  floorKind: 'floorKind',
  area: 'area',
  code: 'code',
  projectId: 'projectId',
  ...SPACE_COMMERCIAL_TRACKED_FIELDS_RAW,
  ...SPACE_OBJECTIVE_VALUE_TRACKED_FIELDS_RAW,
};

/** Storage audit registry — `field → TrackedFieldDef`. */
export const STORAGE_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(STORAGE_TRACKED_FIELDS_RAW, {});

// ============================================================================
// COMMON SPACE TRACKED FIELDS (ADR-931) — χωρίς εμπορικά: ΑΚ 1117, δεν μεταβιβάζεται
// ============================================================================

const COMMON_SPACE_TRACKED_FIELDS_RAW: Record<string, string> = {
  name: 'name',
  category: 'category',
  legalNature: 'legalNature',
  exclusiveUsePropertyIds: 'exclusiveUsePropertyIds',
  status: 'status',
  ...SPACE_OPERATIONAL_TRACKED_FIELDS_RAW,
  buildingId: 'buildingId',
  floor: 'floor',
  floorKind: 'floorKind',
  area: 'area',
  // ADR-931 Β1 — εμβαδόν από την κάτοψη (server) + η πηγή της ενεργής τιμής (άνθρωπος).
  drawnArea: 'drawnArea',
  areaSource: 'areaSource',
  code: 'code',
  projectId: 'projectId',
  description: 'description',
  notes: 'notes',
};

/** Common space audit registry — `field → TrackedFieldDef`. */
export const COMMON_SPACE_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(COMMON_SPACE_TRACKED_FIELDS_RAW, {});

// ============================================================================
// PARKING TRACKED FIELDS
// ============================================================================

const PARKING_TRACKED_FIELDS_RAW: Record<string, string> = {
  number: 'number',
  type: 'type',
  status: 'status',
  ...SPACE_OPERATIONAL_TRACKED_FIELDS_RAW,
  buildingId: 'buildingId',
  floor: 'floor',
  floorKind: 'floorKind',
  code: 'code',
  projectId: 'projectId',
  area: 'area',
  ...SPACE_COMMERCIAL_TRACKED_FIELDS_RAW,
  ...SPACE_OBJECTIVE_VALUE_TRACKED_FIELDS_RAW,
};

/** Parking audit registry — `field → TrackedFieldDef`. */
export const PARKING_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(PARKING_TRACKED_FIELDS_RAW, {});

// ============================================================================
// BIM TRACKED FIELDS — wall / column / slab / beam / opening (ADR-363 §5.17)
// ============================================================================
//
// Coordinate-heavy fields (start/end/position/outline/polylineVertices/...)
// are intentionally OUT. They produce noise (xyz triples) every grip drag,
// and the entity_audit_trail is a human-readable history — not a geometry log.
// The dimensional intent lives in width/depth/height/thickness/etc., which
// IS tracked.

const WALL_TRACKED_FIELDS_RAW: Record<string, string> = {
  kind: 'kind',
  layerId: 'layerId',
  category: 'category',
  height: 'height',
  thickness: 'thickness',
  flip: 'flip',
  material: 'material',
  measurementLength: 'measurementLength',
  startBevel: 'startBevel',
  endBevel: 'endBevel',
  storeyId: 'storeyId',
  offsetFromStorey: 'offsetFromStorey',
  baseBinding: 'baseBinding',
  topBinding: 'topBinding',
  baseOffset: 'baseOffset',
  topOffset: 'topOffset',
  unconnectedHeight: 'unconnectedHeight',
  // `dna` is an object (totalThickness + layers[]) — serialized as JSON scalar.
  // Per-layer diffing would need a collection def; deferred until BIM history
  // surfaces require it.
  dna: 'dna',
  // ADR-396 v2 Φάση 4 — ETICS classification override (Στρ.3). Scalar string
  // 'exterior'|'interior' (undefined=auto).
  envelopeFunction: 'envelopeFunction',
};

export const WALL_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(WALL_TRACKED_FIELDS_RAW, {});

const COLUMN_TRACKED_FIELDS_RAW: Record<string, string> = {
  kind: 'kind',
  layerId: 'layerId',
  anchor: 'anchor',
  width: 'width',
  depth: 'depth',
  height: 'height',
  rotation: 'rotation',
  material: 'material',
  catalogProfile: 'catalogProfile',
  storeyId: 'storeyId',
  offsetFromStorey: 'offsetFromStorey',
  baseBinding: 'baseBinding',
  topBinding: 'topBinding',
  baseOffset: 'baseOffset',
  topOffset: 'topOffset',
  unconnectedHeight: 'unconnectedHeight',
  // Variant overrides serialized as JSON scalars.
  lshape: 'lshape',
  tshape: 'tshape',
  polygon: 'polygon',
  ishape: 'ishape',
  // ADR-396 P7 Part B — ETICS exterior insulation layer (Z1). Object
  // (materialId+thickness_m+zone) serialized as JSON scalar, mirror wall `dna`.
  envelopeLayer: 'envelopeLayer',
  // ADR-396 v2 Φάση 4 — ETICS classification override (Στρ.3). Scalar string.
  envelopeFunction: 'envelopeFunction',
};

export const COLUMN_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(COLUMN_TRACKED_FIELDS_RAW, {});

// ADR-406 — point-based MEP fixture (light fixture first).
// ADR-408 — τα ΚΟΙΝΑ πεδία κάθε point-based MEP σώματος (fixture/panel/manifold/radiator/boiler/
// water-heater). Ένα SSoT· κάθε entity κάνει spread + προσθέτει τα δικά του (N.18: μηδέν clone
// αντί για 6× copy-paste του ίδιου προθέματος). Η σειρά κλειδιών δεν επηρεάζει το diff — μόνο τη
// σειρά εμφάνισης στο delete audit (cosmetic).
const MEP_POINT_BODY_TRACKED_FIELDS_RAW: Record<string, string> = {
  kind: 'kind',
  layerId: 'layerId',
  shape: 'shape',
  width: 'width',
  length: 'length',
  bodyHeightMm: 'bodyHeightMm',
  mountingElevationMm: 'mountingElevationMm',
  rotation: 'rotation',
  material: 'material',
  storeyId: 'storeyId',
  hostId: 'hostId',
};

const MEP_FIXTURE_TRACKED_FIELDS_RAW: Record<string, string> = {
  ...MEP_POINT_BODY_TRACKED_FIELDS_RAW,
};

export const MEP_FIXTURE_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(MEP_FIXTURE_TRACKED_FIELDS_RAW, {});

// ADR-410 — mesh-based CC0 furniture (chair first).
const FURNITURE_TRACKED_FIELDS_RAW: Record<string, string> = {
  kind: 'kind',
  layerId: 'layerId',
  assetId: 'assetId',
  widthMm: 'widthMm',
  depthMm: 'depthMm',
  heightMm: 'heightMm',
  mountingElevationMm: 'mountingElevationMm',
  rotationDeg: 'rotationDeg',
  scaleOverride: 'scaleOverride',
  material: 'material',
  storeyId: 'storeyId',
  hostId: 'hostId',
};

export const FURNITURE_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(FURNITURE_TRACKED_FIELDS_RAW, {});

// ADR-683 Φ3β — baked mesh imported from a collaborator's glTF.
// Οι `measured*` διαστάσεις παρακολουθούνται αν και ΔΕΝ επεξεργάσιμες: αλλαγή τους σημαίνει ότι ο
// συνεργάτης έστειλε άλλη γεωμετρία (κατάσταση C του §5) — ακριβώς το είδος γεγονότος που το
// ιστορικό πρέπει να δείχνει. Το `storagePath`/`uploadId` δείχνουν ΠΟΙΟ αρχείο το παρήγαγε.
const IMPORTED_MESH_TRACKED_FIELDS_RAW: Record<string, string> = {
  kind: 'kind',
  layerId: 'layerId',
  nodeName: 'nodeName',
  uploadId: 'uploadId',
  sourceFileName: 'sourceFileName',
  storagePath: 'storagePath',
  measuredWidthMm: 'measuredWidthMm',
  measuredDepthMm: 'measuredDepthMm',
  measuredHeightMm: 'measuredHeightMm',
  // ADR-683 Φ3.1 — τα δύο μεγέθη που τροφοδοτούν την προμέτρηση. Το `measuredVolumeM3` αλλάζει από
  // `null` σε αριθμό (ή αντίστροφα) όταν ο συνεργάτης κλείσει/ανοίξει το κέλυφος — γεγονός που
  // μεταβάλλει ΠΟΙΕΣ μονάδες κοστολόγησης επιτρέπονται, άρα οφείλει να φαίνεται στο ιστορικό.
  measuredSurfaceAreaM2: 'measuredSurfaceAreaM2',
  measuredVolumeM3: 'measuredVolumeM3',
  mountingElevationMm: 'mountingElevationMm',
  rotationDeg: 'rotationDeg',
  storeyId: 'storeyId',
};

export const IMPORTED_MESH_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(IMPORTED_MESH_TRACKED_FIELDS_RAW, {});

// ADR-684 Φ4-C — παραμετρικό στερεό. Το `shape` (nested union: kind + διαστάσεις) track-άρεται
// ολόκληρο: κάθε αλλαγή σχήματος/διάστασης σειριοποιείται (serializeScalar → JSON) → μία εγγραφή
// ιστορικού. Το `structuralRole` είναι το κρίσιμο BOQ-metadata (δομικό↔διακοσμητικό αλλάζει την
// προμέτρηση), οπότε οφείλει να φαίνεται στο ιστορικό.
const GENERIC_SOLID_TRACKED_FIELDS_RAW: Record<string, string> = {
  kind: 'kind',
  layerId: 'layerId',
  shape: 'shape',
  rotationDeg: 'rotationDeg',
  mountingElevationMm: 'mountingElevationMm',
  material: 'material',
  structuralRole: 'structuralRole',
  storeyId: 'storeyId',
};

export const GENERIC_SOLID_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(GENERIC_SOLID_TRACKED_FIELDS_RAW, {});

// ADR-415 — pure-vector 2D floorplan symbol (WC/sanitary first).
const FLOORPLAN_SYMBOL_TRACKED_FIELDS_RAW: Record<string, string> = {
  category: 'category',
  kind: 'kind',
  layerId: 'layerId',
  assetId: 'assetId',
  widthMm: 'widthMm',
  depthMm: 'depthMm',
  rotationDeg: 'rotationDeg',
  storeyId: 'storeyId',
  hostId: 'hostId',
};

export const FLOORPLAN_SYMBOL_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(FLOORPLAN_SYMBOL_TRACKED_FIELDS_RAW, {});

// ADR-408 — logical MEP system (electrical circuit first; geometry-less). The
// `members` array serializes as a JSON scalar (mirror slab `slope`).
const MEP_SYSTEM_TRACKED_FIELDS_RAW: Record<string, string> = {
  systemType: 'systemType',
  name: 'name',
  systemClassification: 'systemClassification',
  sourceEntityId: 'sourceEntityId',
  sourceConnectorId: 'sourceConnectorId',
  members: 'members',
  ratedVoltage: 'ratedVoltage',
  poles: 'poles',
};

export const MEP_SYSTEM_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(MEP_SYSTEM_TRACKED_FIELDS_RAW, {});

// ADR-408 Φ3 — point-based electrical panel (circuit source).
const ELECTRICAL_PANEL_TRACKED_FIELDS_RAW: Record<string, string> = {
  ...MEP_POINT_BODY_TRACKED_FIELDS_RAW,
};

export const ELECTRICAL_PANEL_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(ELECTRICAL_PANEL_TRACKED_FIELDS_RAW, {});

// ADR-408 Φ12 — point-based plumbing manifold (συλλέκτης, pipe-network source).
const MEP_MANIFOLD_TRACKED_FIELDS_RAW: Record<string, string> = {
  ...MEP_POINT_BODY_TRACKED_FIELDS_RAW,
  outletCount: 'outletCount',
  inletDiameterMm: 'inletDiameterMm',
  outletDiameterMm: 'outletDiameterMm',
};

export const MEP_MANIFOLD_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(MEP_MANIFOLD_TRACKED_FIELDS_RAW, {});

// ADR-408 Εύρος Β — heating radiator audited fields.
const MEP_RADIATOR_TRACKED_FIELDS_RAW: Record<string, string> = {
  ...MEP_POINT_BODY_TRACKED_FIELDS_RAW,
  connectorDiameterMm: 'connectorDiameterMm',
  thermalOutputW: 'thermalOutputW',
};

export const MEP_RADIATOR_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(MEP_RADIATOR_TRACKED_FIELDS_RAW, {});

// ADR-408 Εύρος Β #2 — heating boiler audited fields.
const MEP_BOILER_TRACKED_FIELDS_RAW: Record<string, string> = {
  ...MEP_POINT_BODY_TRACKED_FIELDS_RAW,
  connectorDiameterMm: 'connectorDiameterMm',
  thermalOutputW: 'thermalOutputW',
  systemClassification: 'systemClassification',
};

export const MEP_BOILER_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(MEP_BOILER_TRACKED_FIELDS_RAW, {});

// ADR-408 — DHW water heater (αντλία θερμότητας / ηλεκτρικός/αερίου θερμοσίφωνας) audited fields.
// Mirrors MEP_BOILER_TRACKED_FIELDS + adds `tankCapacityL` (nominal storage volume in litres).
const MEP_WATER_HEATER_TRACKED_FIELDS_RAW: Record<string, string> = {
  ...MEP_POINT_BODY_TRACKED_FIELDS_RAW,
  connectorDiameterMm: 'connectorDiameterMm',
  thermalOutputW: 'thermalOutputW',
  systemClassification: 'systemClassification',
  // Water-heater-specific: nominal storage capacity in litres (absent on boiler).
  tankCapacityL: 'tankCapacityL',
};

export const MEP_WATER_HEATER_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(MEP_WATER_HEATER_TRACKED_FIELDS_RAW, {});

// ADR-408 Εύρος Β #3 — underfloor radiant heating loop (area-based hydronic terminal).
const MEP_UNDERFLOOR_TRACKED_FIELDS_RAW: Record<string, string> = {
  kind: 'kind',
  layerId: 'layerId',
  pipeSpacingMm: 'pipeSpacingMm',
  edgeClearanceMm: 'edgeClearanceMm',
  patternType: 'patternType',
  entrySide: 'entrySide',
  screedOffsetMm: 'screedOffsetMm',
  connectorDiameterMm: 'connectorDiameterMm',
  thermalOutputW: 'thermalOutputW',
  name: 'name',
  floorId: 'floorId',
};

export const MEP_UNDERFLOOR_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(MEP_UNDERFLOOR_TRACKED_FIELDS_RAW, {});

// ADR-408 Φ8 — unified linear MEP segment (duct + pipe).
const MEP_SEGMENT_TRACKED_FIELDS_RAW: Record<string, string> = {
  domain: 'domain',
  sectionKind: 'sectionKind',
  layerId: 'layerId',
  width: 'width',
  height: 'height',
  diameter: 'diameter',
  wallThickness: 'wallThickness',
  centerlineElevationMm: 'centerlineElevationMm',
  material: 'material',
  storeyId: 'storeyId',
};

export const MEP_SEGMENT_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(MEP_SEGMENT_TRACKED_FIELDS_RAW, {});

// ADR-408 Φ11 — auto pipe fitting (junction element).
const MEP_FITTING_TRACKED_FIELDS_RAW: Record<string, string> = {
  domain: 'domain',
  kind: 'kind',
  junctionKey: 'junctionKey',
  centerlineElevationMm: 'centerlineElevationMm',
  primaryDiameterMm: 'primaryDiameterMm',
  secondaryDiameterMm: 'secondaryDiameterMm',
  elbowStyle: 'elbowStyle',
  storeyId: 'storeyId',
};

export const MEP_FITTING_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(MEP_FITTING_TRACKED_FIELDS_RAW, {});

// ADR-407 — standalone path-based railing.
const RAILING_TRACKED_FIELDS_RAW: Record<string, string> = {
  layerId: 'layerId',
  totalHeightMm: 'totalHeightMm',
  baseElevationMm: 'baseElevationMm',
  storeyId: 'storeyId',
};

export const RAILING_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(RAILING_TRACKED_FIELDS_RAW, {});

// ADR-417 — parametric pitched roof (footprint ⊥ type). Coordinate-heavy
// `outline`/`edges` are intentionally OUT (per-vertex/per-edge slope triples
// produce noise every grip drag). `dna` is the layered build-up object — JSON
// scalar, mirror wall/slab `dna`.
const ROOF_TRACKED_FIELDS_RAW: Record<string, string> = {
  layerId: 'layerId',
  thickness: 'thickness',
  basePivotZ: 'basePivotZ',
  slopeUnit: 'slopeUnit',
  material: 'material',
  dna: 'dna',
  storeyId: 'storeyId',
  offsetFromStorey: 'offsetFromStorey',
  // ADR-417 Φ2b — eave detailing (type-level scalars). `overhangMm` lives per-edge
  // inside `edges` (untracked, parity with `slope` — noise every grip drag).
  fasciaMaterial: 'fasciaMaterial',
  soffitMaterial: 'soffitMaterial',
  fasciaHeightMm: 'fasciaHeightMm',
  soffitMode: 'soffitMode',
};

export const ROOF_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(ROOF_TRACKED_FIELDS_RAW, {});

const SLAB_TRACKED_FIELDS_RAW: Record<string, string> = {
  kind: 'kind',
  layerId: 'layerId',
  levelElevation: 'levelElevation',
  heightOffsetFromLevel: 'heightOffsetFromLevel',
  thickness: 'thickness',
  geometryType: 'geometryType',
  reinforcement: 'reinforcement',
  material: 'material',
  storeyId: 'storeyId',
  offsetFromStorey: 'offsetFromStorey',
  // `slope` is a nested object (direction/angle/pivotEdge) — JSON scalar.
  slope: 'slope',
  // ADR-396 P7 Part B — ETICS exterior insulation layer (Z2 πιλοτή / Z3 δώμα).
  // Object serialized as JSON scalar, mirror wall `dna`.
  envelopeLayer: 'envelopeLayer',
};

export const SLAB_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(SLAB_TRACKED_FIELDS_RAW, {});

const BEAM_TRACKED_FIELDS_RAW: Record<string, string> = {
  kind: 'kind',
  layerId: 'layerId',
  width: 'width',
  depth: 'depth',
  topElevation: 'topElevation',
  zOffset: 'zOffset',
  material: 'material',
  supportType: 'supportType',
  sectionType: 'sectionType',
  profileDesignation: 'profileDesignation',
  storeyId: 'storeyId',
  offsetFromStorey: 'offsetFromStorey',
  // ADR-396 P7 Part B — ETICS exterior insulation layer (Z1). JSON scalar.
  envelopeLayer: 'envelopeLayer',
  // ADR-396 v2 Φάση 4 — ETICS classification override (Στρ.3). Scalar string.
  envelopeFunction: 'envelopeFunction',
};

export const BEAM_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(BEAM_TRACKED_FIELDS_RAW, {});

// ADR-436 — substructure footing (pad/strip/tie-beam, IfcFooting). Discriminated
// union by `kind`. Coordinate-heavy `position`/`start`/`end` are intentionally
// OUT (xyz triples → noise every grip drag). Dimensional intent
// (width/length/thicknessMm/topElevationMm/rotation) IS tracked. `stepped`/
// `sloped` are nested pad-profile objects → JSON scalar (mirror column lshape).
const FOUNDATION_TRACKED_FIELDS_RAW: Record<string, string> = {
  kind: 'kind',
  layerId: 'layerId',
  topElevationMm: 'topElevationMm',
  thicknessMm: 'thicknessMm',
  width: 'width',
  length: 'length',
  rotation: 'rotation',
  anchor: 'anchor',
  profile: 'profile',
  material: 'material',
  catalogProfile: 'catalogProfile',
  storeyId: 'storeyId',
  offsetFromStorey: 'offsetFromStorey',
  // Pad vertical-profile variant blocks serialized as JSON scalars.
  stepped: 'stepped',
  sloped: 'sloped',
};

export const FOUNDATION_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(FOUNDATION_TRACKED_FIELDS_RAW, {});

const OPENING_TRACKED_FIELDS_RAW: Record<string, string> = {
  kind: 'kind',
  layerId: 'layerId',
  wallId: 'wallId',
  offsetFromStart: 'offsetFromStart',
  width: 'width',
  height: 'height',
  sillHeight: 'sillHeight',
  frameWidth: 'frameWidth',
  handing: 'handing',
  openDirection: 'openDirection',
  material: 'material',
  glazingPanes: 'glazingPanes',
  mark: 'mark',
  markIsManual: 'markIsManual',
  tagVisible: 'tagVisible',
  // ADR-396 P7 Part B — ETICS reveal insulation (Z4 περβάζια). JSON scalar.
  revealInsulation: 'revealInsulation',
};

export const OPENING_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(OPENING_TRACKED_FIELDS_RAW, {});

const SLAB_OPENING_TRACKED_FIELDS_RAW: Record<string, string> = {
  kind: 'kind',
  layerId: 'layerId',
  slabId: 'slabId',
  elevationOverride: 'elevationOverride',
  multiStoreyStackGroupId: 'multiStoreyStackGroupId',
  fireRating: 'fireRating',
  material: 'material',
  sceneUnits: 'sceneUnits',
  // `outline` (Polygon3D coords) is intentionally OUT — coord triples
  // produce noise every grip drag.
};

export const SLAB_OPENING_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(SLAB_OPENING_TRACKED_FIELDS_RAW, {});

const STAIR_TRACKED_FIELDS_RAW: Record<string, string> = {
  kind: 'kind',
  layerId: 'layerId',
  // Dimensional intent (scalar)
  rise: 'rise',
  tread: 'tread',
  nosing: 'nosing',
  nosingSide: 'nosingSide',
  width: 'width',
  stepCount: 'stepCount',
  totalRise: 'totalRise',
  totalRun: 'totalRun',
  pitch: 'pitch',
  // Structure / code semantics
  structureType: 'structureType',
  riserType: 'riserType',
  codeProfile: 'codeProfile',
  nokSubType: 'nokSubType',
  antiskidNosing: 'antiskidNosing',
  adaContrastStrip: 'adaContrastStrip',
  cutPlaneHeight: 'cutPlaneHeight',
  occupancyLoad: 'occupancyLoad',
  // Walkline / direction
  walklineOffset: 'walklineOffset',
  upDirection: 'upDirection',
  // Tread labelling
  treadNumberStart: 'treadNumberStart',
  treadLabelDisplay: 'treadLabelDisplay',
  treadLabelEveryN: 'treadLabelEveryN',
  treadLabelRestartPerFlight: 'treadLabelRestartPerFlight',
  treadLabelHeight: 'treadLabelHeight',
  // Storey FK
  storeyId: 'storeyId',
  offsetFromStorey: 'offsetFromStorey',
  // Nested objects serialized as JSON scalars (per wall.dna / column.lshape pattern).
  variant: 'variant',
  multiStoryConfig: 'multiStoryConfig',
  stringerParams: 'stringerParams',
  materials: 'materials',
  handrails: 'handrails',
  // `basePoint` / `direction` / `perTreadOverrides` intentionally OUT
  // (coord triples + would explode payload per-tread).
};

export const STAIR_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(STAIR_TRACKED_FIELDS_RAW, {});

/**
 * ADR-412 Φ5 — BIM family type (Revit Type) tracked fields. The audit snapshot
 * flattens `{ name, ...typeParams }`, so `name` + the wall type-level params
 * (`category`/`thickness`/`material`/`dna`) are tracked. `dna` is an object
 * (totalThickness + layers[]) serialized as a JSON scalar — same pattern as
 * `WALL_TRACKED_FIELDS.dna`.
 */
const BIM_FAMILY_TYPE_TRACKED_FIELDS_RAW: Record<string, string> = {
  name: 'name',
  category: 'category',
  // ADR-412 — slab family types discriminate the build-up by `kind` (the slab
  // analogue of wall `category`); track it so slab-type edits diff meaningfully.
  kind: 'kind',
  thickness: 'thickness',
  material: 'material',
  dna: 'dna',
  // ADR-421 SLICE C — opening family types carry nominal dimensions + glazing/
  // fire-rating on the TYPE; track them so opening-type edits diff meaningfully.
  width: 'width',
  height: 'height',
  frameWidth: 'frameWidth',
  glazingPanes: 'glazingPanes',
  fireRating: 'fireRating',
};

export const BIM_FAMILY_TYPE_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(BIM_FAMILY_TYPE_TRACKED_FIELDS_RAW, {});

// ============================================================================
// ADR-852 ΕΡΓΑΣΙΑ Β — οι τρεις οντότητες που ΕΓΡΑΦΑΝ ιστορικό ΧΩΡΙΣ μητρώο
// ============================================================================

/**
 * 🔴 **ΓΙΑΤΙ ΜΠΗΚΑΝ (ADR-852 §4.8).** Και οι τρεις γράφουν **ήδη** στο Firestore μέσω
 * απευθείας `EntityAuditService.recordChange`, χτίζοντας το `changes[]` **με το χέρι** —
 * άρα ο δρομολογητής επέστρεφε `null` και ο reader δεν είχε **ποτέ** περιγραφέα γι' αυτές.
 * Δύο από αυτές (`text_template`, `custom_dictionary_entry`) κουβαλούσαν **ωμά ελληνικά
 * μέσα σε `.ts`** ως ετικέτες, δηλαδή κείμενο που **δεν μεταφραζόταν ποτέ** στα αγγλικά.
 *
 * 🔑 **Η ετικέτα ΔΕΝ έρχεται από εδώ** — έρχεται από το i18n
 * (`audit.fields.{οντότητα}.{πεδίο}`, βήμα 2 του `resolveFieldLabel`), όπως και για τις
 * **8** υπάρχουσες φωλιές. Οι τιμές παρακάτω είναι **field identifiers**, ακριβώς όπως
 * και στα άλλα 30 μητρώα (ADR-852 §4.6.1 — «το `label === field` είναι το κενό, όχι
 * στιγμιότυπο»). ⚠️ **ΜΗΝ προσθέσεις `labelKey`**: το κλειδί **παράγεται** από
 * `entityType`+`field`· ρητή δήλωση θα ήταν **δεύτερη απάντηση** στο ίδιο ερώτημα, που
 * μπορεί να διαφωνήσει — σχήμα CHECK 3.59. Καμία από τις 8 φωλιές δεν το κάνει.
 */
const COMPANY_TRACKED_FIELDS_RAW: Record<string, string> = {
  name: 'name',
  contactId: 'contactId',
  status: 'status',
  plan: 'plan',
  createdBy: 'createdBy',
};

/** Company audit registry — τα 5 πεδία του `buildCreationChanges` (ADR-210). */
export const COMPANY_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(COMPANY_TRACKED_FIELDS_RAW, {});

/**
 * `text_template` (ADR-651 Φάση Θ). Το `content.paragraphs` είναι **dot-notation**: το
 * `content` είναι βαθύ AST και η υπηρεσία καταγράφει **σύνοψη** (πλήθος παραγράφων), όχι
 * το δέντρο. Το i18n το ακολουθεί με φωλιά-σε-φωλιά — ίδιο πρότυπο με το
 * `audit.fields.property.commercial.*`.
 */
const TEXT_TEMPLATE_TRACKED_FIELDS_RAW: Record<string, string> = {
  name: 'name',
  category: 'category',
  scope: 'scope',
  placeholders: 'placeholders',
  'content.paragraphs': 'content.paragraphs',
};

export const TEXT_TEMPLATE_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(TEXT_TEMPLATE_TRACKED_FIELDS_RAW, {});

/** `custom_dictionary_entry` (ADR-344 — προσωπικό λεξικό ορθογραφίας). */
const CUSTOM_DICTIONARY_ENTRY_TRACKED_FIELDS_RAW: Record<string, string> = {
  term: 'term',
  language: 'language',
};

export const CUSTOM_DICTIONARY_ENTRY_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(CUSTOM_DICTIONARY_ENTRY_TRACKED_FIELDS_RAW, {});

/**
 * 🎯 ADR-864 Φ1β — `owner_property`: η αγγελία ιδιοκτήτη (ιδιώτη **ή** γραφείου).
 *
 * 🔑 **Κάθε πεδίο που συντάσσει ο άνθρωπος** (`OwnerPropertyDraft`) **+** οι δύο πράξεις
 * διάθεσης (`lifecycle` · `marketingAudience`). Πρότυπο Salesforce Field History / ιστορικό
 * τιμής Zillow: ο κάτοχος βλέπει **τι** άλλαξε, **πότε**, **από ποιον** — και την **τιμή ανά
 * διάθεση**, όχι μια συνολική «άλλαξε η αγγελία».
 *
 * ⚠️ **ΔΕΝ παρακολουθούνται, επίτηδες**: `place.point` (συντεταγμένες — ο άνθρωπος βλέπει
 * τη διεύθυνση `place.label`, και ένα ζεύγος αριθμών στο ιστορικό είναι θόρυβος) · οι
 * χρονοσφραγίδες των διαθέσεων (παράγωγα) · `mandates` (το βιβλίο της εντολής είναι η
 * **έκδοση συναίνεσης** του ADR-861, όχι αυτό) · `publication` / `mandatesExpireAt`
 * (παράγωγα του συστήματος).
 *
 * ⚠️ **`media.kind` εκτός, προσωρινά**: το `kind` είναι **καθολικό** όνομα πεδίου που ήδη
 * χρησιμοποιούν ~10 BIM οντότητες με **άλλο** λεξιλόγιο. Ο κατάλογος ανά πεδίο
 * (`TrackedFieldDef.enumCatalog`) διαβάζεται πλέον από τον αναγνώστη (2026-10-05) — αλλά μόνο για
 * **πεδία**, όχι για **υπο-πεδία** συλλογής, και το `media.kind` είναι υπο-πεδίο. Ωμό `floorplan`
 * στο ιστορικό δεν είναι επαγγελματικό — μπαίνει όταν ο κατάλογος φτάσει και στα υπο-πεδία.
 */
const OWNER_PROPERTY_TRACKED_FIELDS_RAW: Record<string, string> = {
  title: 'title',
  type: 'type',
  areaSqm: 'areaSqm',
  floor: 'floor',
  // ADR-900 §8 #2 (2β.2) — η στάθμη είναι αριθμός + είδος· η πόρτα είναι δήλωση του κατόχου (ιδιωτική, ορατή σε αυτόν).
  floorKind: 'floorKind',
  unitNumber: 'unitNumber',
  bedrooms: 'bedrooms',
  'place.label': 'place.label',
  lifecycle: 'lifecycle',
  marketingAudience: 'marketingAudience',
  // ADR-898 Φ3β — οι δηλώσεις της αντικειμενικής και η απόκρυψη (ποιος και πότε, CHECK 3.17) — ΚΟΙΝΕΣ με την εταιρεία.
  ...OBJECTIVE_VALUE_TRACKED_FIELDS_RAW,
  // ADR-777 §8.93 — τα κοινόχρηστα — ΚΟΙΝΑ με την εταιρεία.
  ...COMMON_CHARGES_TRACKED_FIELDS_RAW,
  // ADR-777 §8.94 — το ενεργειακό πιστοποιητικό — ΚΟΙΝΟ με την εταιρεία.
  ...ENERGY_CERTIFICATE_TRACKED_FIELDS_RAW,
};

const OWNER_PROPERTY_COLLECTION_DEFS: Record<string, CollectionDef> = {
  // Ταυτότητα διάθεσης = `id` (`offr_*`), ΟΧΙ θέση στον πίνακα — η θέση δεν είναι ταυτότητα.
  offers: {
    kind: 'collection',
    label: 'offers',
    keyBy: 'id',
    labelFields: ['kind'],
    // ADR-195 (ζ) — το υπο-πεδίο ρωτά ΜΟΝΟ τον δηλωμένο κατάλογο (ήταν σιωπηρά ο κατάλογος του ονόματος `lifecycle`).
    itemCatalogs: { lifecycle: AUDIT_VALUE_CATALOGS.lifecycle },
    trackSubFields: [
      'lifecycle',
      'askingPrice',
      'finalPrice',
      'rentPrice',
      'percentage',
      'nightlyRate',
      'minNights',
      'maxGuests',
    ],
  },
  // Ταυτότητα αρχείου = `storagePath` (το `fileName` είναι ό,τι το ονόμασε ο άνθρωπος).
  media: {
    kind: 'collection',
    label: 'media',
    keyBy: 'storagePath',
    labelFields: ['fileName'],
    trackSubFields: ['published'],
  },
};

/** Owner-property audit registry — `field → TrackedFieldDef` (ADR-864 Φ1β). */
export const OWNER_PROPERTY_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(OWNER_PROPERTY_TRACKED_FIELDS_RAW, { ...OWNER_PROPERTY_COLLECTION_DEFS, ...ENERGY_CERTIFICATE_FIELD_DEFS });

/**
 * 🗂️ ADR-866 Φ1.1 — `property_dossier`: ο φάκελος του ακινήτου.
 *
 * 🔑 **Κάθε πεδίο που συντάσσει ο άνθρωπος** (`PropertyDossierDraft`: `label` · `type`) **+** ο κύκλος
 * ζωής (αρχειοθέτηση/επαναφορά ⇒ `status_changed`). ⚠️ Ο **κάτοχος** (`userId`) **δεν** είναι πεδίο
 * ιστορικού: η μεταβίβαση (Φ4) θα γραφτεί ως **δική της** πράξη, με ποιος → ποιον, όχι ως διαφορά πεδίου.
 */
const PROPERTY_DOSSIER_TRACKED_FIELDS_RAW: Record<string, string> = {
  label: 'label',
  type: 'type',
  lifecycle: 'lifecycle',
  // ADR-866 §2.13.2 — «Ορισμός ως εξώφυλλο» / «Επαναφορά αυτόματου» είναι πράξη του ανθρώπου ⇒ έχει ίχνος.
  coverFileId: 'coverFileId',
};

/** Property-dossier audit registry — `field → TrackedFieldDef` (ADR-866 Φ1.1). */
export const PROPERTY_DOSSIER_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(PROPERTY_DOSSIER_TRACKED_FIELDS_RAW, {});

/**
 * 🧑‍🔧 ADR-945 Δ4β — `owner_professional`: ο επαγγελματίας του ιδιώτη («οι επαγγελματίες μου»).
 *
 * 🔑 Ό,τι δηλώνει ο άνθρωπος (`OwnerProfessionalInput`: όνομα · email · τηλέφωνο). Το email δεν αλλάζει ποτέ (είναι η
 * ταυτότητα), άρα φαίνεται **μόνο** στη γέννηση. ⚠️ Η διεκδίκηση από γραφείο (`claimedCompanyId`, Φ4) **δεν** είναι πεδίο
 * εδώ: θα γραφτεί ως **δική της** πράξη, με ποιος → ποιον, όπως η μεταβίβαση φακέλου.
 */
const OWNER_PROFESSIONAL_TRACKED_FIELDS_RAW: Record<string, string> = {
  name: 'name',
  email: 'email',
  phone: 'phone',
};

/** Owner-professional audit registry — `field → TrackedFieldDef` (ADR-945 Δ4β). */
export const OWNER_PROFESSIONAL_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(OWNER_PROFESSIONAL_TRACKED_FIELDS_RAW, {});

/** Ο παραλήπτης μιας παράδοσης ως τιμή ιστορικού — το uid που δέθηκε (ADR-916 Φ-Β)· ποτέ ωμό JSON. */
function formatAuditHandoverRecipient(value: unknown): string | null {
  if (typeof value !== 'object' || value === null) return null;
  const { userId } = value as { readonly userId?: unknown };
  return typeof userId === 'string' && userId !== '' ? userId : null;
}

/**
 * Το Πρωτόκολλο μιας παράδοσης ως τιμή ιστορικού — `r{αναθεώρηση} · {phpr_…}` (ADR-916 Φ-Γ2 Σ4)· ποτέ ωμό JSON.
 * Η αναθεώρηση μπροστά: στο ιστορικό «r1 → r2» διαβάζεται αμέσως ως συμπλήρωση, το id τεκμηριώνει **ποιο** έγγραφο.
 */
function formatAuditHandoverProtocol(value: unknown): string | null {
  if (typeof value !== 'object' || value === null) return null;
  const { protocolId, revision } = value as { readonly protocolId?: unknown; readonly revision?: unknown };
  return typeof protocolId === 'string' && protocolId !== '' && typeof revision === 'number' ? `r${revision} · ${protocolId}` : null;
}

/**
 * Η πρόσκληση μιας παράδοσης ως τιμή ιστορικού — η **ταυτότητα** (`phin_…`) ή `no-address` (ADR-916 Φ-Δ.3)· 🔒 **ποτέ** το
 * email του αγοραστή. Η τηλεμετρία αποστολής (`delivery` · προσπάθειες · υπενθύμιση) **δεν** αλλάζει την τιμή ⇒ καμία γραμμή.
 */
function formatAuditHandoverInvitation(value: unknown): string | null {
  if (typeof value !== 'object' || value === null) return null;
  const { status, invitationId } = value as { readonly status?: unknown; readonly invitationId?: unknown };
  if (status === 'no-address') return 'no-address';
  return typeof invitationId === 'string' && invitationId !== '' ? invitationId : null;
}

/**
 * Η ανάκληση μιας παράδοσης ως τιμή ιστορικού — η **αιτιολογία** του γραφείου (ADR-916 Φ-Δ.5 / Ο22). Δρών και στιγμή
 * είναι ήδη η ταυτότητα της γραμμής (`performedBy` · χρονοσφραγίδα) — δεύτερη φορά στην τιμή θα ήταν θόρυβος. 🔒 Το βιβλίο
 * είναι της εταιρείας (`ledger: company`), άρα η αιτιολογία μένει στο γραφείο (Δ10). Η τηλεμετρία της ειδοποίησης
 * (`notice` · προσπάθειες) **δεν** αλλάζει την τιμή ⇒ καμία γραμμή.
 */
function formatAuditHandoverWithdrawal(value: unknown): string | null {
  if (typeof value !== 'object' || value === null) return null;
  const { reason } = value as { readonly reason?: unknown };
  return typeof reason === 'string' && reason !== '' ? reason : null;
}

/**
 * Property-handover audit registry (ADR-916 §5.2). Μόνο ο **κύκλος ζωής**: ο παραλήπτης και το ακίνητο είναι
 * η ταυτότητα της παράδοσης (αμετάβλητα), και η ολοκλήρωση γράφεται **μαζί** με τη μετάβαση σε `ready`.
 */
export const PROPERTY_HANDOVER_TRACKED_FIELDS: Record<string, TrackedFieldDef> = {
  lifecycle: { kind: 'scalar', label: 'lifecycle', enumCatalog: AUDIT_VALUE_CATALOGS.propertyHandoverLifecycle },
  // ADR-916 Φ-Β — «ο αγοραστής αποδέχτηκε»: ο λογαριασμός που δέθηκε (ταυτότητα, όχι περιγραφή — βλ. `value`).
  recipient: { kind: 'scalar', label: 'recipient', value: formatAuditHandoverRecipient },
  // ADR-916 Φ-Γ2 Σ4 — «εκδόθηκε (νέα αναθεώρηση του) Πρωτοκόλλου»: πράξη με νομικό βάρος, άρα ίχνος — αντίθετα με την
  // τεχνική πρόοδο της αντιγραφής, που ίχνος δεν αφήνει.
  protocol: { kind: 'scalar', label: 'protocol', value: formatAuditHandoverProtocol },
  // ADR-916 Φ-Δ.3 — «εκδόθηκε νέα πρόσκληση» (συστήματος **ή** γραφείου): ποιος, πότε, ποια αντικατέστησε ποια.
  invitation: { kind: 'scalar', label: 'invitation', value: formatAuditHandoverInvitation },
  // ADR-916 Φ-Δ.5 / Ο22 — «το γραφείο ανακάλεσε την παράδοση»: πράξη με νομικό βάρος, άρα ίχνος με την αιτιολογία.
  withdrawal: { kind: 'scalar', label: 'withdrawal', value: formatAuditHandoverWithdrawal },
};

/** Project audit registry — `field → TrackedFieldDef`. */
export const PROJECT_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(PROJECT_TRACKED_FIELDS_RAW, PROJECT_COLLECTION_DEFS);

/** Βαθμωτά της επαφής που θέλουν περισσότερα από ετικέτα — ADR-195 (ζ): ο ΚΑΔ αποθηκεύεται ως πίνακας αντικειμένων. */
const CONTACT_FIELD_DEFS: Record<string, TrackedFieldDef> = {
  'customFields.activities': {
    kind: 'scalar',
    // Η ετικέτα ζει ΜΙΑ φορά, στο `CONTACT_TRACKED_FIELDS_RAW` (λύνεται από το `common-audit`).
    label: CONTACT_TRACKED_FIELDS_RAW['customFields.activities'],
    itemCatalogs: { type: AUDIT_KAD_TYPE_CATALOG },
  },
  // Ζωντανός έλεγχος 29/10: «Τύπος Δραστηριότητας: — → main» — η λέξη υπήρχε, κανείς δεν την είχε δηλώσει.
  'customFields.activityType': {
    kind: 'scalar',
    label: CONTACT_TRACKED_FIELDS_RAW['customFields.activityType'],
    enumCatalog: AUDIT_LEGACY_KAD_TYPE_CATALOG,
  },
  // ADR-915 §40.7 Φ2 — «Έλεγχος στο μητρώο»: ΔΕΝ είναι πεδίο του εγγράφου· τη γραμμή τη γράφει ο διακομιστής μετά από
  // απάντηση της αρχής. Τιμή = οι τάξεις του μητρώου ({"buildings":"A","heating":"none",…}) ⇒ «Κτίρια: Α΄ τάξη, …».
  registryCheck: {
    kind: 'scalar',
    label: 'registryCheck',
    nestedKeyCatalog: AUDIT_LICENCE_GRADE_SCOPE_CATALOG,
    itemCatalogs: AUDIT_LICENCE_GRADE_ITEM_CATALOGS,
  },
  // ADR-948 §8 — «Έλεγχος στο ΓΕΜΗ»: ΔΕΝ είναι πεδίο του εγγράφου· τη γραμμή τη γράφει ο διακομιστής μόνο όταν το ΓΕΜΗ
  // απάντησε και η απάντηση αποθηκεύτηκε. Τιμή = ο Αρ. ΓΕΜΗ που απάντησε (ψηφία — καμία λέξη, κανένας κατάλογος).
  gemiRegistryCheck: { kind: 'scalar', label: 'gemiRegistryCheck' },
};

/** Contact audit registry — `field → TrackedFieldDef`. */
export const CONTACT_TRACKED_FIELDS: Record<string, TrackedFieldDef> =
  mergeDefs(CONTACT_TRACKED_FIELDS_RAW, { ...CONTACT_COLLECTION_DEFS, ...CONTACT_FIELD_DEFS });

// ============================================================================
// QUOTE TRACKED FIELDS (ADR-327 §8.5.4 — η κατάσταση με το ΔΙΚΟ της λεξιλόγιο)
// ============================================================================

/** Η ετικέτα πεδίου `status` λύνεται ήδη· ο κατάλογος τιμών είναι της **προσφοράς** (όχι του έργου). */
export const QUOTE_TRACKED_FIELDS: Record<string, TrackedFieldDef> = {
  status: { kind: 'scalar', label: 'status', enumCatalog: AUDIT_VALUE_CATALOGS.quoteStatus },
  // ADR-327 §8.5 Γ — ποιος είναι ο προμηθευτής (σάρωση → επαφή · «Άλλαξε σε …»). Ξένο κλειδί: ο γραφέας
  // (`updateQuote`) δίνει το όνομα με `ownedContactNameResolver` ⇒ id στην τιμή + στιγμιότυπο ονόματος στην ετικέτα.
  vendorContactId: { kind: 'scalar', label: 'vendorContactId' },
};

/**
 * ADR-930 — η ευκαιρία πώλησης. Το `status` ΔΕΝ παρακολουθείται: παράγεται από το στάδιο, άρα θα ήταν διπλή
 * γραμμή για το ίδιο γεγονός. Ούτε τα `stageChangedAt` / `lastActivity` / `wonDate` (χρονοσφραγίδες της ίδιας πράξης).
 */
export const OPPORTUNITY_TRACKED_FIELDS: Record<string, TrackedFieldDef> = {
  stage: { kind: 'scalar', label: 'stage', enumCatalog: AUDIT_VALUE_CATALOGS.opportunityStage },
  probability: { kind: 'scalar', label: 'probability' },
  estimatedValue: { kind: 'scalar', label: 'estimatedValue' },
  closedAt: { kind: 'scalar', label: 'closedAt' },
  lostReason: { kind: 'scalar', label: 'lostReason', enumCatalog: AUDIT_VALUE_CATALOGS.opportunityLostReason },
  lostReasonNote: { kind: 'scalar', label: 'lostReasonNote' },
  reopenCount: { kind: 'scalar', label: 'reopenCount' },
  // ADR-930 §3.8 — ο κάτοχος: ο γραφέας (`opportunity-owner-transfer.server.ts`) δίνει το ΟΝΟΜΑ με επιλυτή ⇒ uid στην
  // τιμή + στιγμιότυπο ονόματος στην ετικέτα. Το σημείωμα παράδοσης γράφεται μαζί του.
  assignedTo: { kind: 'scalar', label: 'assignedTo' },
  ownerHandoffNote: { kind: 'scalar', label: 'ownerHandoffNote' },
  expectedCloseDate: { kind: 'scalar', label: 'expectedCloseDate' },
  // ADR-930 §3.10 — ΚΑΘΕ πεδίο της πόρτας πεδίων (`OPPORTUNITY_EDITABLE_FIELDS`) αφήνει ίχνος· χωρίς όριο πεδίων
  // (Salesforce Field History: 20). Η επαφή είναι ξένο κλειδί: ο γραφέας δίνει το ΟΝΟΜΑ με `ownedContactNameResolver`.
  title: { kind: 'scalar', label: 'title' },
  contactId: { kind: 'scalar', label: 'contactId' },
  fullName: { kind: 'scalar', label: 'fullName' },
  email: { kind: 'scalar', label: 'email' },
  phone: { kind: 'scalar', label: 'phone' },
  notes: { kind: 'scalar', label: 'notes' },
  nextAction: { kind: 'scalar', label: 'nextAction' },
  nextActionDate: { kind: 'scalar', label: 'nextActionDate' },
  source: { kind: 'scalar', label: 'source', enumCatalog: AUDIT_VALUE_CATALOGS.opportunitySource },
  campaign: { kind: 'scalar', label: 'campaign' },
  referredBy: { kind: 'scalar', label: 'referredBy' },
};

/**
 * Return the tracked-fields registry for a given `AuditEntityType`, or `null`
 * if no registry exists.
 *
 * Used by `createEntity()` (`entity-creation.service.ts`) to populate the
 * `changes` array on `action: 'created'` audit entries, so the History tab
 * shows the initial values of tracked fields.
 */
export function getTrackedFieldsForEntityAuditType(
  type: string | null,
): Record<string, TrackedFieldDef> | null {
  switch (type) {
    case 'building':
      return BUILDING_TRACKED_FIELDS;
    case 'floor':
      return FLOOR_TRACKED_FIELDS;
    case 'property':
      return PROPERTY_TRACKED_FIELDS;
    case 'quote':
      return QUOTE_TRACKED_FIELDS;
    case 'opportunity':
      return OPPORTUNITY_TRACKED_FIELDS;
    case 'project':
      return PROJECT_TRACKED_FIELDS;
    case 'contact':
      return CONTACT_TRACKED_FIELDS;
    case 'storage':
      return STORAGE_TRACKED_FIELDS;
    case 'common_space':
      return COMMON_SPACE_TRACKED_FIELDS;
    case 'parking':
      return PARKING_TRACKED_FIELDS;
    case 'wall':
      return WALL_TRACKED_FIELDS;
    case 'column':
      return COLUMN_TRACKED_FIELDS;
    case 'mep-fixture':
      return MEP_FIXTURE_TRACKED_FIELDS;
    case 'mep-system':
      return MEP_SYSTEM_TRACKED_FIELDS;
    case 'electrical-panel':
      return ELECTRICAL_PANEL_TRACKED_FIELDS;
    case 'mep-manifold':
      return MEP_MANIFOLD_TRACKED_FIELDS;
    case 'mep-radiator':
      return MEP_RADIATOR_TRACKED_FIELDS;
    case 'mep-boiler':
      return MEP_BOILER_TRACKED_FIELDS;
    case 'mep-water-heater':
      return MEP_WATER_HEATER_TRACKED_FIELDS;
    case 'mep-underfloor':
      return MEP_UNDERFLOOR_TRACKED_FIELDS;
    case 'mep-segment':
      return MEP_SEGMENT_TRACKED_FIELDS;
    case 'mep-fitting':
      return MEP_FITTING_TRACKED_FIELDS;
    case 'railing':
      return RAILING_TRACKED_FIELDS;
    case 'roof':
      return ROOF_TRACKED_FIELDS;
    case 'floorplan-symbol':
      return FLOORPLAN_SYMBOL_TRACKED_FIELDS;
    case 'slab':
      return SLAB_TRACKED_FIELDS;
    case 'beam':
      return BEAM_TRACKED_FIELDS;
    case 'foundation':
      return FOUNDATION_TRACKED_FIELDS;
    case 'opening':
      return OPENING_TRACKED_FIELDS;
    case 'slab-opening':
      return SLAB_OPENING_TRACKED_FIELDS;
    case 'stair':
      return STAIR_TRACKED_FIELDS;
    case 'bim_family_type':
      return BIM_FAMILY_TYPE_TRACKED_FIELDS;
    // ADR-852 §4.8 — οι τρεις που ΕΓΡΑΦΑΝ ιστορικό χωρίς μητρώο.
    case 'company':
      return COMPANY_TRACKED_FIELDS;
    case 'text_template':
      return TEXT_TEMPLATE_TRACKED_FIELDS;
    case 'custom_dictionary_entry':
      return CUSTOM_DICTIONARY_ENTRY_TRACKED_FIELDS;
    // ADR-864 Φ1β — η πρώτη οντότητα βιβλίου `custody`.
    case 'owner_property':
      return OWNER_PROPERTY_TRACKED_FIELDS;
    // ADR-866 Φ1.1 — η δεύτερη οντότητα βιβλίου `custody`.
    case 'property_dossier':
      return PROPERTY_DOSSIER_TRACKED_FIELDS;
    // ADR-945 Δ4β — η τρίτη οντότητα βιβλίου `custody`.
    case 'owner_professional':
      return OWNER_PROFESSIONAL_TRACKED_FIELDS;
    // ADR-916 §5.2 — η παράδοση φακέλου από πώληση (βιβλίο `company`).
    case 'property_handover':
      return PROPERTY_HANDOVER_TRACKED_FIELDS;
    // ADR-923 §5.9 — το σχήμα του καταλόγου προμηθευτή (βιβλίο `company`).
    case 'catalog_attribute':
      return CATALOG_ATTRIBUTE_TRACKED_FIELDS;
    case 'catalog_attribute_group':
      return CATALOG_ATTRIBUTE_GROUP_TRACKED_FIELDS;
    case 'catalog_measurement_family':
      return CATALOG_MEASUREMENT_FAMILY_TRACKED_FIELDS;
    case 'catalog_category':
      return CATALOG_CATEGORY_TRACKED_FIELDS;
    case 'catalog_family':
      return CATALOG_FAMILY_TRACKED_FIELDS;
    case 'catalog_product_model':
      return CATALOG_PRODUCT_MODEL_TRACKED_FIELDS;
    case 'catalog_product':
      return CATALOG_PRODUCT_TRACKED_FIELDS;
    case 'catalog_asset':
      return CATALOG_ASSET_TRACKED_FIELDS;
    case 'catalog_settings':
      return CATALOG_SETTINGS_TRACKED_FIELDS;
    case 'catalog_supplier_profile':
      return CATALOG_SUPPLIER_PROFILE_TRACKED_FIELDS;
    // ADR-923 §5.11 «3β» — οι τιμοκατάλογοι (βιβλίο `company`).
    case 'catalog_price_list':
      return CATALOG_PRICE_LIST_TRACKED_FIELDS;
    case 'catalog_price_list_version':
      return CATALOG_PRICE_LIST_VERSION_TRACKED_FIELDS;
    case 'catalog_price_list_line':
      return CATALOG_PRICE_LIST_LINE_TRACKED_FIELDS;
    case 'catalog_discount_group':
      return CATALOG_DISCOUNT_GROUP_TRACKED_FIELDS;
    case 'catalog_customer_group':
      return CATALOG_CUSTOMER_GROUP_TRACKED_FIELDS;
    case 'catalog_customer_assignment':
      return CATALOG_CUSTOMER_ASSIGNMENT_TRACKED_FIELDS;
    case 'catalog_discount_condition':
      return CATALOG_DISCOUNT_CONDITION_TRACKED_FIELDS;
    case 'catalog_import_profile':
      return CATALOG_IMPORT_PROFILE_TRACKED_FIELDS;
    case 'catalog_import_batch':
      return CATALOG_IMPORT_BATCH_TRACKED_FIELDS;
    case 'catalog_import_proposal':
      return CATALOG_IMPORT_PROPOSAL_TRACKED_FIELDS;
    case 'catalog_import_label_memory':
      return CATALOG_IMPORT_LABEL_MEMORY_TRACKED_FIELDS;
    case 'supplier_brand_claim':
      return SUPPLIER_BRAND_CLAIM_TRACKED_FIELDS;
    case 'supplier_verification':
      return SUPPLIER_VERIFICATION_TRACKED_FIELDS;
    case 'catalog_publication_recipe':
      return CATALOG_PUBLICATION_RECIPE_TRACKED_FIELDS;
    case 'catalog_publication_run':
      return CATALOG_PUBLICATION_RUN_TRACKED_FIELDS;
    case 'catalog_edition':
      return CATALOG_EDITION_TRACKED_FIELDS;
    case 'catalog_visibility_rule':
      return CATALOG_VISIBILITY_RULE_TRACKED_FIELDS;
    case 'supply_relationship':
      return SUPPLY_RELATIONSHIP_TRACKED_FIELDS;
    case 'supply_request_link':
      return SUPPLY_REQUEST_LINK_TRACKED_FIELDS;
    case 'subcontract_clause':
      return SUBCONTRACT_CLAUSE_TRACKED_FIELDS;
    case 'subcontract_clause_version':
      return SUBCONTRACT_CLAUSE_VERSION_TRACKED_FIELDS;
    case 'subcontract_trade_template':
      return SUBCONTRACT_TRADE_TEMPLATE_TRACKED_FIELDS;
    case 'subcontract_agreement':
      return SUBCONTRACT_AGREEMENT_TRACKED_FIELDS;
    case 'subcontract_agreement_revision':
      return SUBCONTRACT_AGREEMENT_REVISION_TRACKED_FIELDS;
    default:
      return null;
  }
}


// ============================================================================
// SHARED DIFF HELPERS — Wrappers over `@/lib/audit/audit-diff`
// ============================================================================

/**
 * Flatten a document using TrackedFieldDef map format (wraps audit-diff SSoT via legacyLabelMap adapter).
 */
export function flattenForTrackingDef(
  doc: Record<string, unknown>,
  trackedFields: Record<string, TrackedFieldDef>,
): Record<string, unknown> {
  return sharedFlattenForTracking(doc, legacyLabelMap(trackedFields));
}

/**
 * Compute field-level diffs between old and new document states.
 * Client-safe wrapper over the shared diff engine.
 */
export function computeEntityDiff(
  oldDoc: Record<string, unknown>,
  newDoc: Record<string, unknown>,
  trackedFields: Record<string, TrackedFieldDef>,
): AuditFieldChange[] {
  return sharedDiffTrackedFields(oldDoc, newDoc, trackedFields);
}
