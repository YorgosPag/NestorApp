// Type definitions for contacts, decoupled from Firebase SDK.
import type { StoredAddressPosition } from '@/types/address-position';
import type { DeclaredOccupation } from '@/types/professional-identity';
import type { ContactNameReview } from '@/lib/contacts/contact-name-review';
import type { PhoneType } from '@/lib/contact/phone-type-vocabulary';
import type { LegalForm } from '@/lib/contact/legal-form-vocabulary';
import type { EmailType } from '@/lib/contact/email-type-vocabulary';
import type { WebsiteType } from '@/lib/contact/website-type-vocabulary';
import type { SocialMediaType, SocialPlatform } from '@/lib/contact/social-media-type-vocabulary';
import type { LocalizedText } from '@/i18n/localized-text';
import type { CompanyPhoto } from '@/lib/contacts/company-photos';

export type FirestoreishTimestamp = Date | { toDate: () => Date };

// Βασικοί τύποι επαφών
export type ContactType = 'individual' | 'company' | 'service';
export type ContactStatus = 'active' | 'inactive' | 'archived' | 'deleted';

// Βασικό interface για όλες τις επαφές
export interface BaseContact {
  id?: string;
  type: ContactType;
  isFavorite: boolean;
  status: ContactStatus;
  tags?: string[];
  notes?: string;
  customFields?: Record<string, unknown>;

  // 🗑️ Soft-delete lifecycle fields (ADR-191 pattern)
  /** Timestamp when the contact was soft-deleted (moved to trash) */
  deletedAt?: FirestoreishTimestamp;
  /** UID of the user who soft-deleted this contact */
  deletedBy?: string;
  /** Status before deletion — used by restore to return to correct state */
  previousStatus?: ContactStatus;

  createdAt: FirestoreishTimestamp;
  updatedAt: FirestoreishTimestamp;
  createdBy?: string;
  lastModifiedBy?: string;

  // 🏢 ENTERPRISE TENANT ISOLATION (ADR-029: Global Search v1)
  // Required for multi-tenant security and search indexing
  // Derived from createdBy user's companyId during creation
  // @see firestore.rules - contacts collection tenant-scoped reads
  /**
   * Company/Tenant ID for multi-tenant isolation.
   * Set automatically from creator's companyId during contact creation.
   * Required for: Firestore security rules, Global Search indexing
   */
  companyId?: string;
  // 🏢 ENTERPRISE: Common display properties for all contact types (2026-01-19)
  /** Computed display name - for UI consistency across contact types */
  name?: string;
  /** Display name alias (used in some API responses) */
  displayName?: string;
  /** First name (individuals) or primary contact name (companies/services) */
  firstName?: string;
  /** Last name (individuals) */
  lastName?: string;
  /** Company name (for company contacts) */
  companyName?: string;
  /** Service name (for service contacts) */
  serviceName?: string;
  // 🏢 ENTERPRISE: Photo/Logo URL properties for useContactSubmission (2026-01-19)
  /** Profile photo URL (for individuals) */
  photoURL?: string;
  /** Multiple photo URLs */
  multiplePhotoURLs?: string[];
  /** Logo URL (for companies/services) */
  logoURL?: string;

  // 🔍 ENTERPRISE: Denormalized persona types for Firestore querying (ADR-268 Q88)
  // Auto-synced from personas[].personaType when contact is saved.
  // SSoT: lives on BaseContact so all contact variants expose it for queries.
  personaTypes?: string[];

  /**
   * ADR-944 — τα email της επαφής ως **κλειδιά ερωτήματος** (πεζά + trim, μοναδικά, ταξινομημένα).
   * Παράγωγο, ΠΟΤΕ χειρόγραφο: το γράφει κάθε γραφέας μέσω `lib/contacts/contact-email-keys`.
   */
  emailKeys?: string[];

  // 🏢 ENTERPRISE: Extended display properties (2026-01-20)
  /** Trade name / Commercial name (for companies) */
  tradeName?: string;
  /** Legal name (full official name for companies) */
  legalName?: string;
  /** Multiple photos array (for gallery-style display) */
  multiplePhotos?: Array<{
    id: string;
    url: string;
    thumbnailUrl?: string;
    caption?: string;
    isProfile?: boolean;
  }>;
  /** Social media accounts array (for DynamicContactArrays compatibility) */
  socialMediaArray?: Array<{
    platform: 'facebook' | 'twitter' | 'linkedin' | 'instagram' | 'youtube' | 'github' | 'other';
    username: string;
    url?: string;
    label?: string;
  }>;
}

// Interface για Φυσικά Πρόσωπα
export interface IndividualContact extends BaseContact, DeclaredOccupation {
  type: 'individual';

  // 👤 Βασικά Στοιχεία
  firstName: string;
  lastName: string;
  /**
   * ADR-884 §9.1 Α1 — το όνομα ήρθε **ενιαίο** από λογαριασμό και δεν διασπάστηκε με υπόθεση. Υπάρχει μόνο όσο δεν το
   * επιβεβαίωσε άνθρωπος (`ContactNameReviewNotice`)· `null` στην ενημέρωση ⇒ διαγραφή πεδίου.
   */
  nameReview?: ContactNameReview | null;
  fatherName?: string;        // Πατρώνυμο
  motherName?: string;        // Μητρώνυμο
  middleName?: string;        // Μεσαίο όνομα (legacy)
  nickname?: string;          // Παρατσούκλι

  birthDate?: string;         // Ημερομηνία Γέννησης (ISO string)
  birthCountry?: string;      // Χώρα Γέννησης
  gender?: 'male' | 'female' | 'other';  // Φύλο
  amka?: string;             // ΑΜΚΑ

  // 💳 Ταυτότητα & ΑΦΜ
  documentType?: 'identity_card' | 'passport' | 'drivers_license' | 'other';
  documentIssuer?: string;    // Εκδούσα Αρχή
  documentNumber?: string;    // Αριθμός Εγγράφου
  documentIssueDate?: string; // Ημερομηνία Έκδοσης (ISO string)
  documentExpiryDate?: string; // Ημερομηνία Λήξης (ISO string)
  vatNumber?: string;         // ΑΦΜ (Φυσικού Προσώπου)
  taxOffice?: string;         // ΔΟΥ

  // Legacy fields (for backward compatibility)
  dateOfBirth?: Date;         // Deprecated: use birthDate
  nationality?: string;       // Deprecated: use birthCountry
  idNumber?: string;         // Deprecated: use documentNumber
  taxNumber?: string;        // Deprecated: use vatNumber
  socialSecurityNumber?: string; // Deprecated: use amka

  // 💼 Επαγγελματικά Στοιχεία
  // ⚠️ Το `profession` ΔΕΝ δηλώνεται εδώ — κληρονομείται από το `DeclaredOccupation`
  //    μαζί με τα escoUri/escoLabel/iscoCode, γιατί τα τέσσερα είναι ΕΝΑ πράγμα
  //    και ταξίδευαν χωριστά (ADR-798 Φάση 1). Δες `@/types/professional-identity`.
  specialty?: string;         // Ειδικότητα
  employer?: string;          // Επιχείρηση/Εργοδότης
  employerId?: string;        // ID σύνδεσης με Company contact (ADR-177)
  position?: string;          // Θέση/Ρόλος
  workAddress?: string;       // Διεύθυνση Εργασίας
  workWebsite?: string;       // Ιστοσελίδα Επαγγελματικού Προφίλ

  // 🇪🇺 ESCO Professional Classification (ADR-132) — profession · escoUri ·
  //    escoLabel · iscoCode κληρονομούνται από το `DeclaredOccupation`
  //    (`@/types/professional-identity`). ΜΗΝ τα ξαναδηλώσεις εδώ: μέχρι τις
  //    2026-08-24 ήταν δεύτερη, ανεξάρτητη δήλωση των ίδιων πεδίων, και αυτό το
  //    αρχείο ΔΕΝ εισήγαγε καθόλου από το `esco-types.ts` (ADR-749 / ADR-798 §3).

  // 🇪🇺 ESCO Skills (ADR-132)
  // Multi-select skills from EU ESCO taxonomy — optional, backward compatible
  escoSkills?: Array<{
    uri: string;     // ESCO skill URI (empty string for free-text skills)
    label: string;   // Cached skill label
  }>;

  // 🪪 Άδειες επιπλέον του επαγγέλματος, με προέλευση (ADR-915 §40.5) — ΑΔΕΙΑ ≠ ΕΠΑΓΓΕΛΜΑ
  licences?: import('./contact-licences').ContactLicence[];

  // Legacy professional fields (for backward compatibility)
  jobTitle?: string;         // Deprecated: use position
  company?: string;          // Deprecated: use employer
  department?: string;       // Keep for department within employer

  // 📞 Στοιχεία επικοινωνίας
  emails?: EmailInfo[];
  phones?: PhoneInfo[];
  addresses?: AddressInfo[];
  websites?: WebsiteInfo[];
  socialMedia?: SocialMediaInfo[];

  // 👨‍👩‍👧‍👦 Οικογενειακή κατάσταση
  maritalStatus?: 'single' | 'married' | 'divorced' | 'widowed';
  spouse?: string;
  children?: string[];

  // 📷 Φωτογραφίες
  photoURL?: string;
  multiplePhotoURLs?: string[]; // Πολλαπλές φωτογραφίες (έως 5)

  // 🎭 ENTERPRISE: Contact Persona System (ADR-121)
  // SAP Business Partner pattern: role-based dynamic fields
  // Each persona activates conditional sections with role-specific fields
  personas?: import('./personas').PersonaData[];
}

// Interface για Νομικά Πρόσωπα (Εταιρείες)
export interface CompanyContact extends BaseContact {
  type: 'company';
  // Βασικά στοιχεία εταιρείας
  companyName: string;
  legalName?: string;
  tradeName?: string;
  /**
   * ADR-923 §5.13 Ε6γ — ο **χώρος της πλατφόρμας** που είναι αυτή η εταιρεία (προμηθευτής από τη βιτρίνα).
   * Τίθεται **μόνο** από τον διακομιστή, στη γέννηση της επαφής (`resolvePlatformCompanyContact`), και ισχύει
   * **μόνο** όταν το id της επαφής είναι το ντετερμινιστικό του ζεύγους (αγοραστής, προμηθευτής) — ένα πεδίο σε
   * άλλη καρτέλα δεν αποδεικνύει τίποτα (`isPlatformCompanyContact`). Καμία διεύθυνση email δεν αντιγράφεται εδώ.
   */
  platformCompanyId?: string;

  // Νομικά στοιχεία
  /** Κωδικός της ρίζας (ADR-948 §8 · CHECK 3.73) — παλαιά αποθηκευμένη τιμή διαβάζεται με `canonicalLegalForm`. */
  legalForm?: LegalForm;
  vatNumber: string; // ΑΦΜ
  registrationNumber?: string; // ΓΕΜΗ
  taxOffice?: string; // ΔΟΥ
  
  // Πληροφορίες εταιρείας
  industry?: string;
  sector?: string;
  numberOfEmployees?: number;
  annualRevenue?: number;
  /**
   * ADR-956 Δ10 — **«Παρουσίαση εταιρείας»** (βιογραφικό): δημόσιο κείμενο για τη βιτρίνα και το βίντεο εταιρείας,
   * ανά ανθρώπινη γλώσσα (`LocalizedText`, όπως το «About» του LinkedIn και η περιγραφή του Google Business Profile).
   * ⚠️ ΟΧΙ το `notes`: εκείνο είναι εσωτερικές σημειώσεις και δεν διαβάζεται ποτέ δημόσια.
   */
  companyPresentation?: LocalizedText;
  /**
   * ADR-956 (α) — **συλλογή φωτογραφιών εταιρείας** (γραφεία · εργοτάξια · ομάδα · μηχανήματα · έργα): είδος + πολύγλωσση
   * λεζάντα ανά φωτογραφία, η πρώτη = εξώφυλλο. Το `multiplePhotoURLs` της εταιρείας είναι **παράγωγο** αυτής.
   * ⛔ Ποτέ λογότυπο ή φωτογραφία εκπροσώπου — εκείνα ζουν στα `logoURL` / `photoURL`.
   */
  companyPhotos?: CompanyPhoto[];
  // Στοιχεία επικοινωνίας
  emails?: EmailInfo[];
  phones?: PhoneInfo[];
  addresses?: AddressInfo[];
  websites?: WebsiteInfo[];
  socialMedia?: SocialMediaInfo[];
  
  // Υπεύθυνοι επικοινωνίας
  contactPersons?: ContactPerson[];

  // Λογότυπο
  logoURL?: string;

  // 🏢 ENTERPRISE: Representative photo for company (2026-01-20)
  /** Representative photo URL for company primary contact */
  representativePhotoURL?: string;

  /**
   * ADR-326 Phase 5 — Embedded org chart for L2 CompanyContact.
   * Optional: tenants opt in per-supplier/customer.
   * `userId` on members MUST be null at L2 (server enforces, G8).
   */
  orgStructure?: import('@/types/org/org-structure').OrgStructure | null;
}

// Interface για Δημόσιες Υπηρεσίες
export interface ServiceContact extends BaseContact {
  type: 'service';
  // Βασικά στοιχεία υπηρεσίας
  serviceName: string;
  serviceType: 'ministry' | 'tax_office' | 'municipality' | 'public_organization' | 'other';
  parentOrganization?: string;
  
  // Κωδικοί και μητρώα
  serviceCode?: string;
  registryNumber?: string;
  
  // Πληροφορίες υπηρεσίας
  department?: string;
  division?: string;
  responsibleMinistry?: string;
  
  // Ωράριο λειτουργίας
  operatingHours?: OperatingHours;
  
  // Στοιχεία επικοινωνίας
  emails?: EmailInfo[];
  phones?: PhoneInfo[];
  addresses?: AddressInfo[];
  websites?: WebsiteInfo[];
  
  // Αρμόδιοι
  responsiblePersons?: ResponsiblePerson[];
  
  // Παρεχόμενες υπηρεσίες
  servicesProvided?: string[];
  
  // Λογότυπο
  logoURL?: string;
}

// Auxiliary Types
export interface EmailInfo {
  email: string;
  /** Ρίζα `EmailType` (`invoice`/`notification` = δρομολόγηση οργανογράμματος, ADR-326 Phase 4) · ADR-327 §8.5.4: εταιρεία/υπηρεσία γράφουν `general/info/…`, που ο παλιός τύπος δεν ήξερε. */
  type: EmailType;
  isPrimary: boolean;
  label?: string;
}

export interface PhoneInfo {
  number: string;
  /** Ρίζα `PhoneType` (`internal` = PBX, ADR-326 Phase 4) · ADR-327 §8.5.4: εταιρεία/υπηρεσία γράφουν `main/department/…`, που ο παλιός τύπος δεν ήξερε. */
  type: PhoneType;
  isPrimary: boolean;
  label?: string;
  countryCode?: string;
  // Εσωτερικό / extension (PBX internal number). Optional free text.
  extension?: string;
}

/**
 * Το **παράγωγο** `addresses[]` (ADR-332 D15). ADR-332 D27 Β-ΙΙ: κουβαλά την ταυτότητα και
 * ολόκληρη τη θέση της αυθεντικής εγγραφής (`CompanyAddress`) — ως τότε είχε `coordinates`
 * με **0 γραφείς**, και χωρίς `geocodingMetadata` η ακρίβεια θα χανόταν στη μεταφορά.
 */
export interface AddressInfo extends StoredAddressPosition {
  /** Η ταυτότητα της αυθεντικής εγγραφής — ώστε η ανακατασκευή από το παράγωγο να την κρατά. */
  id?: string;
  street: string;
  number?: string;
  city: string;
  postalCode: string;
  region?: string;
  country: string;
  type: 'home' | 'work' | 'billing' | 'shipping' | 'other';
  isPrimary: boolean;
  label?: string;
  // Administrative Hierarchy fields
  municipality?: string;
  municipalityId?: string | null;
  regionalUnit?: string;
  decentAdmin?: string;
  majorGeo?: string;
  settlement?: string;
  settlementId?: string | null;
  community?: string;
  municipalUnit?: string;
  /**
   * Περιοχή / Συνοικία — ελεύθερο κείμενο κάτω από τον οικισμό (π.χ. «Κέντρο»).
   * Δεν ανήκει στη διοικητική ιεραρχία (ΕΛΣΤΑΤ/Καλλικράτης): είναι καθημερινός
   * τοπωνυμικός προσδιορισμός. Ίδιο όνομα πεδίου με το `ProjectAddress.neighborhood`
   * ώστε να υπάρχει ΕΝΑ λεξιλόγιο διευθύνσεων σε όλη την εφαρμογή.
   */
  neighborhood?: string;
}

export interface WebsiteInfo {
  url: string;
  /** Ρίζα `WebsiteType` (ADR-327 §8.5.4) — εταιρεία `corporate/eshop…`, υπηρεσία `official/eServices…`. */
  type: WebsiteType;
  label?: string;
}

export interface SocialMediaInfo {
  /** Ρίζα `SocialPlatform` (ADR-327 §8.5.4). */
  platform: SocialPlatform;
  username: string;
  url?: string;
  /** Ρίζα `SocialMediaType` (ADR-327 §8.5.4). */
  type?: SocialMediaType;
  label?: string;
}

export interface ContactPerson {
  name: string;
  position?: string;
  department?: string;
  email?: string;
  phone?: string;
  isPrimary: boolean;
}

export interface ResponsiblePerson extends ContactPerson {
  responsibilities?: string[];
  availableHours?: string;
  /** L3 comms upgrade (ADR-326 Phase 4): replaces inherited single-string email/phone */
  emails: EmailInfo[];
  phones: PhoneInfo[];
}

/**
 * Backward-compat mapper: wraps legacy single-string email/phone fields
 * (from pre-Phase-4 Firestore docs) into the new EmailInfo[]/PhoneInfo[] arrays.
 */
export function normalizeResponsiblePersonComms(
  raw: Omit<ResponsiblePerson, 'emails' | 'phones'> & {
    emails?: EmailInfo[];
    phones?: PhoneInfo[];
    email?: string;
    phone?: string;
  }
): ResponsiblePerson {
  const emails: EmailInfo[] =
    raw.emails && raw.emails.length > 0
      ? raw.emails
      : raw.email
      ? [{ email: raw.email, type: 'work', isPrimary: true }]
      : [];
  const phones: PhoneInfo[] =
    raw.phones && raw.phones.length > 0
      ? raw.phones
      : raw.phone
      ? [{ number: raw.phone, type: 'work', isPrimary: true }]
      : [];
  return { ...raw, emails, phones } as ResponsiblePerson;
}

export interface OperatingHours {
  monday?: DayHours;
  tuesday?: DayHours;
  wednesday?: DayHours;
  thursday?: DayHours;
  friday?: DayHours;
  saturday?: DayHours;
  sunday?: DayHours;
  exceptions?: string[]; // Για αργίες κλπ
}

export interface DayHours {
  isOpen: boolean;
  openTime?: string;
  closeTime?: string;
  breakStart?: string;
  breakEnd?: string;
}

// Union type για όλες τις επαφές
export type Contact = IndividualContact | CompanyContact | ServiceContact;

// Type guards
export function isIndividualContact(contact: Contact): contact is IndividualContact {
  return contact.type === 'individual';
}

export function isCompanyContact(contact: Contact): contact is CompanyContact {
  return contact.type === 'company';
}

export function isServiceContact(contact: Contact): contact is ServiceContact {
  return contact.type === 'service';
}