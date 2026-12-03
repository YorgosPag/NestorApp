import type { ReactNode } from 'react';
import type { ContactType, PhoneInfo, EmailInfo, WebsiteInfo, SocialMediaInfo, CompanyContact } from '@/types/contacts';
import type { PersonaType } from '@/types/contacts/personas';
// 🔑 **ΑΠΟ ΤΟ ΚΑΝΟΝΙΚΟ SSoT (ADR-596), ΟΧΙ ΑΠΟ ΤΟ COMPONENT ΠΟΥ ΤΟ RE-EXPORT-ΑΡΕΙ.**
//    Το `MultiplePhotosUpload` εκθέτει τον ίδιο τύπο «for API stability», αλλά είναι
//    **οθόνη**: ένα αρχείο ΤΥΠΩΝ που δείχνει εκεί σέρνει ολόκληρο δέντρο UI μέσα σε κάθε
//    στατική κλειστότητα που το αγγίζει. Μετρημένο (ADR-841 §7 Α21, Φάση 2): ο γεννήτορας
//    του route slice **ΑΡΝΗΘΗΚΕ** διαδρομή που δεν έχει καμία σχέση με επαφές, επειδή αυτή
//    η γραμμή έφερνε 22 κλειδιά χωρίς namespace από `EnterprisePhotoUpload`.
import type { PhotoSlot } from '@/components/ui/multiple-photos/photo-slot-types';
import type { ContactAddressType } from '@/types/contacts/address-types';
import type { StoredAddressPosition } from '@/types/address-position';
import type { ContactLicence } from '@/types/contacts/contact-licences';
import { NO_LICENCE_DRAFTS, type LicenceDrafts } from '@/lib/professional/licence-drafts';
import type { KadCatalogVersion } from '@/lib/kad/kad-types';
import type { LocalizedText } from '@/i18n/localized-text';
import type { CompanyPhoto } from '@/lib/contacts/company-photos';

export interface AddNewContactDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onContactAdded: () => void;
  editContact?: Contact | null; // For edit mode
  onLiveChange?: (updatedContact: Contact) => void; // 🔥 NEW: For real-time preview
  /** Filter available contact types (default: all 3) */
  allowedContactTypes?: ContactType[];
  /** Personas to auto-activate on new contact creation */
  defaultPersonas?: PersonaType[];
  /**
   * Seed fields for a **new** contact, from a source the user did not type (ADR-759 Φ1).
   *
   * 🔑 **Why a prop and not a second form.** The first caller reads a surveyor's title block
   * from a DXF drawing; the next will read a ΓΕΜΗ response or a scanned document. Each of
   * those needs the same thing — the canonical contact form, already filled — and each would
   * otherwise grow its own compact form, its own validation and its own writer. One dialog,
   * one write path (`useContactSubmission` → `createContactWithPolicy`), one enterprise id.
   *
   * ⚠️ **Ignored in edit mode**, deliberately: an existing record is the source of truth and
   * an external reading must never overwrite it silently (ADR-745 §8 rule 2 — «η βάση κερδίζει
   * εξ ορισμού»).
   *
   * Applied **once per opening**, immediately after the form's own reset, and read through a
   * ref rather than an effect dependency — so an inline object literal here is safe and the
   * user's own corrections are never overwritten by a re-render. See `useContactDataLoader`,
   * which owns the form's initial state and carries the measurement behind both guards.
   */
  prefill?: Partial<ContactFormData>;
  /**
   * Rendered above the form when {@link prefill} is in play — the caller's chance to say
   * **what was seeded and what deserves a second look**.
   *
   * 🔴 Not decoration. A form that fills itself from a file and says nothing teaches the user
   * to press Save without reading, which is precisely what ADR-745 §8.1 forbids. The caller
   * owns this text because only the caller knows the provenance; the dialog owns the slot.
   */
  prefillNotice?: ReactNode;
  /**
   * Shell style. `dialog` (default) = centered modal; `sheet` = right-side
   * slide-over. Use `sheet` when nesting under another slide-over (e.g.
   * creating a Company while creating a Project) for consistent UX.
   */
  presentation?: 'dialog' | 'sheet';
}

// Import Contact type
import type { Contact } from '@/types/contacts';

/** Individual address types */
export type IndividualAddressType = 'home' | 'work' | 'vacation' | 'other';

/**
 * Κοινά πεδία ταχυδρομικής διεύθυνσης — ό,τι γράφει ο ταχυδρόμος στον φάκελο.
 * Ξεχωριστά από τη διοικητική ιεραρχία, που είναι κρατική ταξινόμηση.
 */
export interface PostalAddressFields {
  street: string;
  number: string;
  postalCode: string;
  city: string;
  region?: string;
}

/**
 * Ελληνική διοικητική ιεραρχία (ΕΛΣΤΑΤ / Καλλικράτης) — auto-filled από το
 * `AddressWithHierarchy`.
 *
 * ⚠️ ΕΝΑ λεξιλόγιο για κάθε μορφή διεύθυνσης. Ήταν αντιγραμμένο αυτούσιο σε
 * `IndividualAddress` και `CompanyAddress`· κάθε νέο επίπεδο έπρεπε να προστεθεί
 * δύο φορές και μια ξεχασμένη προσθήκη περνούσε αθόρυβα.
 */
export interface GreekAdministrativeHierarchyFields {
  settlementId?: string | null;
  communityName?: string;
  municipalUnitName?: string;
  municipalityName?: string;
  municipalityId?: string | null;
  regionalUnitName?: string;
  regionName?: string;
  decentAdminName?: string;
  majorGeoName?: string;
}

/** Single individual address entry */
export interface IndividualAddress
  extends PostalAddressFields, GreekAdministrativeHierarchyFields {
  type: IndividualAddressType;
}

/**
 * Single company address entry.
 *
 * ADR-332 D27 Β-ΙΙ: η **θέση** (`StoredAddressPosition`) και η σταθερή **ταυτότητα** (`id`)
 * ζουν πλέον εδώ. Τη θέση την αποφασίζει ο **ένας** γραφέας του διακομιστή
 * (`/api/contacts/…/address-positions`)· ο πελάτης την κουβαλά, δεν την κρίνει.
 */
export interface CompanyAddress
  extends PostalAddressFields, GreekAdministrativeHierarchyFields, StoredAddressPosition {
  /**
   * Σταθερή ταυτότητα της εγγραφής — ο γραφέας θέσης ταιριάζει αποθηκευμένη ⇄ εισερχόμενη
   * **μόνο** με αυτό, ποτέ με τη θέση στον πίνακα. Προαιρετικό στον τύπο επειδή τα παλιά
   * έγγραφα δεν το έχουν· δίνεται στην πρώτη αποθήκευση (`EnterpriseContactSaver`).
   */
  id?: string;
  /**
   * Address semantic type (ADR-319 SSoT: `ContactAddressType`).
   * Wider than the legacy `headquarters | branch` pair so individuals can
   * pick `home`/`vacation`/`office` and companies can pick
   * `warehouse`/`showroom`/`factory`/... — `getAddressTypesForContact` in
   * `src/types/contacts/address-types.ts` returns the allowed set per
   * contact type.
   */
  type: ContactAddressType;
  /** Free-text label when `type === 'other'`. Ignored otherwise. */
  customLabel?: string;
  country?: string;
  /** Περιοχή / Συνοικία — ελεύθερο κείμενο, εκτός διοικητικής ιεραρχίας. */
  neighborhood?: string;
}

/** Η ρίζα του τύπου δραστηριότητας ΚΑΔ — λέξεις στο `forms:kad.types.*` (ADR-195 (ζ): το Ιστορικό τις ζητά από εκεί). */
export const KAD_ACTIVITY_TYPES = ['primary', 'secondary'] as const;

export type KadActivityType = (typeof KAD_ACTIVITY_TYPES)[number];

export function isKadActivityType(value: unknown): value is KadActivityType {
  return typeof value === 'string' && (KAD_ACTIVITY_TYPES as readonly string[]).includes(value);
}

/**
 * Η ΠΑΛΙΑ ορθογραφία του ίδιου λεξιλογίου (ADR-195 (ζ) 🏷️′ #2). Το ενικό κάτοπτρο
 * `activityType` (δίπλα στα `activityCodeKAD` / `activityDescription`) περιγράφει ΠΑΝΤΑ την
 * κύρια ΚΑΔ: η φόρμα γράφει `'main'` κάθε φορά που αλλάζουν οι δραστηριότητες. Η τιμή στη βάση
 * ΜΕΝΕΙ όπως είναι (πρακτική SAP: καμία σιωπηλή μετάπτωση)· η λέξη λύνεται ως ψευδώνυμο της
 * ρίζας, ώστε «main» και «primary» να λένε ΜΙΑ λέξη (`forms:kad.types.*`).
 */
export const LEGACY_KAD_ACTIVITY_TYPE_ALIASES = {
  main: 'primary',
  secondary: 'secondary',
} as const satisfies Readonly<Record<string, KadActivityType>>;

export type LegacyKadActivityType = keyof typeof LEGACY_KAD_ACTIVITY_TYPE_ALIASES;

/** Παλιά ορθογραφία; ΜΟΝΟ own-property — `constructor`/`toString` δεν είναι τιμές του λεξιλογίου. */
export function isLegacyKadActivityType(value: unknown): value is LegacyKadActivityType {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(LEGACY_KAD_ACTIVITY_TYPE_ALIASES, value);
}

/** Ελεύθερη τιμή (π.χ. όρισμα εργαλείου AI) → τύπος ΚΑΔ· δέχεται και την παλιά ορθογραφία, αλλιώς `fallback`. */
export function toKadActivityType(value: unknown, fallback: KadActivityType): KadActivityType {
  if (isKadActivityType(value)) return value;
  return isLegacyKadActivityType(value) ? LEGACY_KAD_ACTIVITY_TYPE_ALIASES[value] : fallback;
}

/** Αποθηκευμένη τιμή → παλιά ορθογραφία· άγνωστο/κενό ⇒ `'main'` (το κάτοπτρο είναι πάντα η κύρια ΚΑΔ). */
export function toLegacyKadActivityType(value: unknown): LegacyKadActivityType {
  return isLegacyKadActivityType(value) ? value : 'main';
}

/** Single KAD activity entry — primary or secondary */
export interface KadActivity {
  code: string;
  description: string;
  type: KadActivityType;
  activeFrom?: string;
  /**
   * Ο κατάλογος από τον οποίο επιλέχθηκε ο κωδικός. Απουσία ⇒ **ΚΑΔ 2008** (ο παλιός κατάλογος):
   * δείχνεται αυτούσιος με σήμα «απαιτεί αντιστοίχιση», ποτέ δεν ξαναγράφεται σιωπηλά.
   */
  catalog?: KadCatalogVersion;
}

export interface ContactFormData {
  type: ContactType;
  id?: string; // 🔥 CRITICAL: Contact ID for relationship management
  // Βασικά Στοιχεία Φυσικού Προσώπου
  firstName: string;
  lastName: string;
  fatherName: string;
  motherName: string;
  birthDate: string;
  birthCountry: string;
  gender: 'male' | 'female' | 'other' | '';
  amka: string;
  // Ταυτότητα & ΑΦΜ
  documentType: string;
  documentIssuer: string;
  documentNumber: string;
  documentIssueDate: string;
  documentExpiryDate: string;
  vatNumber: string;
  taxOffice: string;
  // Επικοινωνία & Socials (Legacy flat fields)
  email: string;
  phone: string;
  socialMedia: {
    facebook: string;
    instagram: string;
    linkedin: string;
    twitter: string;
  };

  // 🚀 DYNAMIC ARRAYS: Enterprise contact management
  phones?: PhoneInfo[];
  emails?: EmailInfo[];
  websites?: WebsiteInfo[];
  socialMediaArray?: SocialMediaInfo[];

  /**
   * **Οι διευθύνσεις της επαφής — το ΜΟΝΟ δοχείο** (ADR-332 §D30 Φάση 2). Θέση 0 = έδρα /
   * κατοικία / κεντρική υπηρεσία (ADR-319), για κάθε είδος επαφής. Ανάγνωση `selectContactHq`,
   * εγγραφή `commitHq` (`components/contacts/dynamic/contact-hq-state`).
   *
   * ⛔ Εδώ ζούσαν και επίπεδα πεδία έδρας (`street`, `streetNumber`, `city`, `postalCode`,
   * `settlement`, `neighborhood`, 8 επίπεδα ιεραρχίας, `hqAddressCountry`, `primaryAddressType`,
   * `primaryAddressCustomLabel`) — δεύτερο δοχείο που επτά γραφείς συγχρόνιζαν με το χέρι, και η
   * αιτία απωλειών στην αποθήκευση. **ΜΗΝ τα ξαναπροσθέσεις**: η έδρα έχει ένα σπίτι.
   */
  companyAddresses?: CompanyAddress[];
  /** Multi-address array for individuals (home, work, vacation, other) */
  individualAddresses?: IndividualAddress[];
  // Επαγγελματικά
  profession: string;
  specialty: string;
  employer: string;
  employerId: string;         // ID σύνδεσης με Company contact (ADR-177)
  position: string;
  workAddress: string;
  workWebsite: string;
  // 🇪🇺 ESCO Professional Classification (ADR-132)
  escoUri: string;
  escoLabel: string;
  iscoCode: string;
  // 🇪🇺 ESCO Skills (ADR-132)
  escoSkills: Array<{ uri: string; label: string }>;
  // 🪪 Άδειες (ADR-915 §40.5): οι αποθηκευμένες (κρατούν την προέλευση) + η κατάσταση επεξεργασίας
  licences: ContactLicence[];
  licenceDrafts: LicenceDrafts;
  // Εταιρεία
  companyName: string;
  companyVatNumber: string;
  // Υπηρεσία - Στοιχεία από ΓΕΜΗ
  serviceName: string;
  serviceType: 'ministry' | 'tax_office' | 'municipality' | 'public_organization' | 'other';
  // Service Config Support - Generic name field για service-config compatibility
  name: string;
  // Βασικά Στοιχεία Δημόσιας Υπηρεσίας (Service Config)
  shortName: string; // Συντομογραφία
  category: string; // Κατηγορία Φορέα
  supervisionMinistry: string; // Εποπτεύον Υπουργείο
  // Διοικητικά Στοιχεία (Service Config)
  legalStatus: string; // Νομικό Καθεστώς
  establishmentLaw: string; // Νόμος Ίδρυσης
  headTitle: string; // Τίτλος Προϊσταμένου
  headName: string; // Όνομα Προϊσταμένου
  // Γενικά Στοιχεία ΓΕΜΗ (basicInfo)
  gemiNumber: string;
  serviceVatNumber: string;
  serviceTaxOffice: string;
  serviceTitle: string;
  tradeName: string; // Διακριτικός Τίτλος
  /** ADR-956 Δ10 — «Παρουσίαση εταιρείας» (βιογραφικό), ανά ανθρώπινη γλώσσα. ΟΧΙ το `notes` (εσωτερικές σημειώσεις). */
  companyPresentation: LocalizedText;
  /** ADR-956 (α) — συλλογή φωτογραφιών εταιρείας (είδος + λεζάντα ανά φωτογραφία· η πρώτη = εξώφυλλο). */
  companyPhotos: CompanyPhoto[];
  legalForm: CompanyContact['legalForm'] | '';
  gemiStatus: string;
  gemiStatusDate: string;
  chamber: string; // Επιμελητήριο / Τ.Υ. ΓΕΜΗ
  isBranch: boolean; // Υποκατάστημα ένδειξη
  registrationMethod: string; // Τρόπος Εγγραφής
  // Πρόσθετα από ΓΕΜΗ API
  registrationDate: string;
  lastUpdateDate: string;
  gemiDepartment: string; // Τοπική υπηρεσία ΓΕΜΗ
  prefecture: string; // Νομός
  activityCodeKAD: string; // ΚΑΔ κωδικός (legacy singular)
  activityDescription: string; // Περιγραφή δραστηριότητας (legacy singular)
  activityType: LegacyKadActivityType; // Κύρια/Δευτερεύουσα (legacy singular) — ψευδώνυμο του KadActivityType
  /** Multi-KAD activities array — primary + secondary */
  activities?: KadActivity[];
  activityValidFrom: string;
  activityValidTo: string;
  // Κεφάλαιο (capital)
  capitalAmount: string;
  currency: string;
  extraordinaryCapital: string; // Εξωλογιστικά / Εγγυητικά
  // Στοιχεία Φορέα
  serviceCode: string;
  parentMinistry: string;
  serviceCategory: string;
  officialWebsite: string;
  // Επικοινωνία Υπηρεσίας (Contact Section)
  fax: string;
  website: string;
  // Υπηρεσίες Φορέα (Services Section)
  mainResponsibilities: string;
  citizenServices: string;
  onlineServices: string;
  serviceHours: string;
  // Διεύθυνση Έδρας
  serviceAddress: {
    street: string;
    number: string;
    postalCode: string;
    city: string;
  };
  // Εκπρόσωποι/Υπεύθυνοι (representatives)
  representatives: {
    name: string;
    role: string;
    email: string;
    phone: string;
    taxNumber: string;
    taxOffice: string;
  }[];
  // Μετοχική σύνθεση (shareholders)
  shareholders: {
    shareholderName: string;
    shareholderType: 'individual' | 'legal';
    idNumber: string;
    taxNumber: string;
    shareType: string;
    quantity: string;
    percentage: string;
    nominalValue: string;
  }[];
  // Υποκαταστήματα (branches)
  branches: {
    address: {
      street: string;
      number: string;
      postalCode: string;
      city: string;
    };
    status: string;
    establishedDate: string;
  }[];
  // Έγγραφα ΓΕΜΗ (documents)
  documents: {
    announcementDocs: {
      publishDate: string;
      organ: string;
      subject: string;
      attachment: string;
    }[];
    registrationDocs: {
      code: string;
      downloadLink: string;
      subject: string;
    }[];
  };
  // Αποφάσεις Οργάνων (decisions)
  decisions: {
    decisionDate: string;
    organType: string;
    subject: string;
    protocolNumber: string;
    summary: string;
  }[];
  // Ανακοινώσεις (announcements)
  announcements: {
    announcementDate: string;
    issuePaper: string;
    summary: string;
    announcementFile: string;
  }[];
  // Λογότυπο
  logoFile: File | null;
  logoPreview: string;
  logoURL?: string; // Upload URL for stored logo
  logoFileName?: string; // Custom filename για λογότυπο
  // Φωτογραφία
  photoFile: File | null;
  photoPreview: string;
  photoURL?: string; // Upload URL for stored photo
  photoFileName?: string; // Custom filename για φωτογραφία εκπροσώπου
  // Πολλαπλές Φωτογραφίες (μέχρι 6 για Individual)
  multiplePhotos: PhotoSlot[];
  // Επιλεγμένη φωτογραφία προφίλ (για Individual - index από multiplePhotos)
  selectedProfilePhotoIndex?: number;

  // 🔥 ENTERPRISE UPLOAD STATE TRACKING (για synchronization)
  // Internal tracking fields - ΔΕΝ αποθηκεύονται στη βάση
  _isLogoUploading?: boolean;    // Logo upload in progress
  _isPhotoUploading?: boolean;   // Representative photo upload in progress
  _forceDeleteLogo?: number;     // Timestamp για force logo deletion state reset

  // Κοινά
  notes: string;

  // 🏢 ENTERPRISE: Properties from Contact type for union compatibility (2026-01-20)
  /** Contact status */
  status?: 'active' | 'inactive' | 'archived';
  /** Favorite flag */
  isFavorite?: boolean;
  /** Creation timestamp */
  createdAt?: Date | string;
  /** Update timestamp */
  updatedAt?: Date | string;

  // 🏢 ENTERPRISE: ΓΕΜΗ properties shortcuts/aliases (2026-01-20)
  /** ΑΦΜ - Greek tax number (alias for vatNumber for GEMI API compatibility) */
  afm?: string;
  /** Distinctive title / Trading name */
  distintiveTitle?: string;
  /** KAD code for activity classification */
  kadCode?: string;
  /** Capital amount */
  capital?: string | number;
  /** Extra-balance capital / Guarantees */
  extrabalanceCapital?: string | number;

  // 🎭 ENTERPRISE: Contact Persona System (ADR-121)
  /** Active persona types for this individual contact */
  activePersonas: PersonaType[];
  /** Persona-specific field data, keyed by PersonaType */
  personaData: Partial<Record<PersonaType, Record<string, string | number | null>>>;

  /**
   * ADR-326 Phase 5 — Embedded org chart for L2 CompanyContact only.
   * Edited via ContactOrgStructureTab; persisted with the contact document.
   */
  orgStructure?: import('@/types/org/org-structure').OrgStructure | null;
}

export const initialFormData: ContactFormData = {
  type: 'individual',
  // Βασικά Στοιχεία
  firstName: '',
  lastName: '',
  fatherName: '',
  motherName: '',
  birthDate: '',
  birthCountry: '',
  gender: '',
  amka: '',
  // Ταυτότητα & ΑΦΜ
  documentType: '',
  documentIssuer: '',
  documentNumber: '',
  documentIssueDate: '',
  documentExpiryDate: '',
  vatNumber: '',
  taxOffice: '',
  // Επικοινωνία & Socials (Legacy)
  email: '',
  phone: '',
  socialMedia: {
    facebook: '',
    instagram: '',
    linkedin: '',
    twitter: '',
  },

  // 🚀 DYNAMIC ARRAYS: Enterprise contact management
  phones: [],
  emails: [],
  websites: [],
  socialMediaArray: [],

  companyAddresses: [],
  // Επαγγελματικά
  profession: '',
  specialty: '',
  employer: '',
  employerId: '',
  position: '',
  workAddress: '',
  workWebsite: '',
  // 🇪🇺 ESCO Professional Classification (ADR-132)
  escoUri: '',
  escoLabel: '',
  iscoCode: '',
  // 🇪🇺 ESCO Skills (ADR-132)
  escoSkills: [],
  // 🪪 Άδειες (ADR-915 §40.5)
  licences: [],
  licenceDrafts: NO_LICENCE_DRAFTS,
  // Εταιρεία
  companyName: '',
  companyVatNumber: '',
  // Υπηρεσία - Στοιχεία από ΓΕΜΗ
  serviceName: '',
  serviceType: 'other',
  // Service Config Support
  name: '',
  // Βασικά Στοιχεία Δημόσιας Υπηρεσίας (Service Config)
  shortName: '',
  category: '',
  supervisionMinistry: '',
  // Διοικητικά Στοιχεία (Service Config)
  legalStatus: '',
  establishmentLaw: '',
  headTitle: '',
  headName: '',
  // Γενικά Στοιχεία ΓΕΜΗ (basicInfo)
  gemiNumber: '',
  serviceVatNumber: '',
  serviceTaxOffice: '',
  serviceTitle: '',
  tradeName: '',
  companyPresentation: {},
  companyPhotos: [],
  legalForm: '',
  gemiStatus: '',
  gemiStatusDate: '',
  chamber: '',
  isBranch: false,
  registrationMethod: '',
  // Πρόσθετα από ΓΕΜΗ API
  registrationDate: '',
  lastUpdateDate: '',
  gemiDepartment: '',
  prefecture: '',
  activityCodeKAD: '',
  activityDescription: '',
  activityType: 'main',
  activities: [],
  activityValidFrom: '',
  activityValidTo: '',
  // Κεφάλαιο (capital)
  capitalAmount: '',
  currency: '',
  extraordinaryCapital: '',
  // Στοιχεία Φορέα
  serviceCode: '',
  parentMinistry: '',
  serviceCategory: '',
  officialWebsite: '',
  // Επικοινωνία Υπηρεσίας (Contact Section)
  fax: '',
  website: '',
  // Υπηρεσίες Φορέα (Services Section)
  mainResponsibilities: '',
  citizenServices: '',
  onlineServices: '',
  serviceHours: '',
  // Διεύθυνση Έδρας
  serviceAddress: {
    street: '',
    number: '',
    postalCode: '',
    city: '',
  },
  // Εκπρόσωποι/Υπεύθυνοι (representatives)
  representatives: [],
  // Μετοχική σύνθεση (shareholders)
  shareholders: [],
  // Υποκαταστήματα (branches)
  branches: [],
  // Έγγραφα ΓΕΜΗ (documents)
  documents: {
    announcementDocs: [],
    registrationDocs: []
  },
  // Αποφάσεις Οργάνων (decisions)
  decisions: [],
  // Ανακοινώσεις (announcements)
  announcements: [],
  // Λογότυπο
  logoFile: null,
  logoPreview: '',
  logoURL: '',
  // Φωτογραφία
  photoFile: null,
  photoPreview: '',
  photoURL: '',
  // Πολλαπλές Φωτογραφίες (μέχρι 6 για Individual)
  multiplePhotos: [],
  // Επιλεγμένη φωτογραφία προφίλ (default: 0 = πρώτη φωτογραφία)
  selectedProfilePhotoIndex: undefined,
  // Κοινά
  notes: '',

  // 🎭 Persona System (ADR-121)
  activePersonas: [],
  personaData: {},
};
