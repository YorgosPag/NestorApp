/**
 * =============================================================================
 * DOMAIN CONSTANTS - ENTERPRISE SSoT
 * =============================================================================
 *
 * Centralized domain constants for the entire application.
 * NO hardcoded magic strings in handlers/stores - use these constants.
 *
 * @module config/domain-constants
 * @enterprise ADR-030 - Zero Hardcoded Values
 */

// ============================================================================
// BOT & SYSTEM IDENTITY
// ============================================================================

/**
 * Bot identity configuration
 * @enterprise Used consistently across all channels
 */
export const BOT_IDENTITY = {
  /** Internal identifier for bot messages */
  ID: 'bot',
  /** Display name shown in conversations */
  DISPLAY_NAME: 'Pagonis Bot',
  /** Bot type identifier */
  TYPE: 'bot',
} as const;

/**
 * System identity for automated actions
 */
export const SYSTEM_IDENTITY = {
  /** Internal identifier for system actions */
  ID: 'system',
  /** Identifier for automated ingestion processes */
  INGESTION_ID: 'system:ingestion',
  /** Η ολοκλήρωση εκκρεμών θέσεων διευθύνσεων μετά την αποθήκευση (ADR-332 D29) */
  ADDRESS_POSITION_ID: 'system:address-position',
  /** Η στοίβα ορόφων: στάθμες · ύψη · ειδικές στάθμες · δομικά στοιχεία που ακολουθούν (ADR-450/451/461) */
  FLOOR_STACK_ID: 'system:floor-stack',
  /** Το αντίγραφο ορόφου σε ό,τι φιλοξενεί: ακίνητα · θέσεις · αποθήκες (ADR-903 §6) */
  FLOOR_REF_ID: 'system:floor-ref',
  /** Ο βοηθός AI (εργαλεία · εντολές διαχειριστή · κουμπιά καναλιού) — γράφει **εκ μέρους** ανθρώπου (ADR-195) */
  AI_AGENT_ID: 'system:ai-agent',
  /** Η εισερχόμενη αλληλογραφία: επαφή από άγνωστο αποστολέα (ADR-195) */
  EMAIL_INBOUND_ID: 'system:email-inbound',
  /**
   * Ο διαχειριστής της καραντίνας μέσων καταλόγου στον χώρο συστήματος (ADR-934 §5.2.2 Μ-β7): γεννά και επαναφέρει τις
   * εγγραφές της. Ο άνθρωπος που ζήτησε τη λήψη γράφεται **μόνο** στο ίχνος — η εγγραφή δεν κρατά uid.
   */
  CATALOG_MEDIA_ID: 'system:catalog-media',
  /** Η αποδέσμευση της καραντίνας στον κάδο όταν καμία ανοιχτή παρτίδα δεν την κρατά (ADR-934 §5.2.2 Μ-β5) */
  CATALOG_MEDIA_RELEASE_ID: 'system:catalog-media-release',
  /** Display name for system messages */
  DISPLAY_NAME: 'System',
  /** System type identifier */
  TYPE: 'system',
} as const;

/**
 * Το **υποκείμενο που διαγράφηκε** (ΓΚΠΔ άρθρο 17 — ADR-936 Στάδιο 1): η τιμή που παίρνει κάθε πεδίο δράστη όταν ο
 * άνθρωπος σβήνεται από περιεχόμενο που **μένει** στην εταιρεία.
 *
 * 🔑 **Σταθερή, όχι ανά πρόσωπο**: ψευδώνυμο ανά άνθρωπο θα ξανασύνδεε τις πράξεις του μεταξύ τους = ψευδωνυμοποίηση,
 * που είναι **ακόμη** προσωπικό δεδομένο (EDPB). Οι τιμές είναι αυτές που ήδη γράφει το ίχνος — καμία αλλαγή στα παλιά.
 * ⚠️ Δεν είναι μηχανή: το `isSystemActorId` απαντά `false`.
 */
export const ERASED_SUBJECT = {
  ID: 'anonymized',
  DISPLAY_NAME: '[GDPR ANONYMIZED]',
} as const;

/** Η ταυτότητα της μηχανής: `system` ή `system:<διεργασία>`. */
export type SystemActorId = typeof SYSTEM_IDENTITY.ID | `${typeof SYSTEM_IDENTITY.ID}:${string}`;

/**
 * Είναι αυτός ο δράστης η **μηχανή**; — `system` ή οποιοδήποτε `system:<διεργασία>`.
 *
 * 🔑 Η απόφαση παίρνεται από την **ταυτότητα**, ποτέ από το εμφανιζόμενο όνομα: το όνομα είναι
 * στιγμιότυπο γραμμένο σε μία γλώσσα, η ταυτότητα είναι σταθερή.
 */
export function isSystemActorId(actorId: string | null | undefined): actorId is SystemActorId {
  return actorId === SYSTEM_IDENTITY.ID || (actorId?.startsWith(`${SYSTEM_IDENTITY.ID}:`) ?? false);
}

// ============================================================================
// PARTICIPANT ROLES
// ============================================================================

/**
 * Conversation participant roles
 * @enterprise Used in ConversationParticipant.role
 */
export const PARTICIPANT_ROLES = {
  /** External customer/user */
  CUSTOMER: 'customer',
  /** Internal support agent */
  AGENT: 'agent',
  /** Automated bot */
  BOT: 'bot',
  /** System automated actions */
  SYSTEM: 'system',
} as const;

export type ParticipantRole = typeof PARTICIPANT_ROLES[keyof typeof PARTICIPANT_ROLES];

// ============================================================================
// SENDER TYPES
// ============================================================================

/**
 * Message sender types
 * @enterprise Used in CanonicalMessage.senderType
 */
export const SENDER_TYPES = {
  /** External customer sending message */
  CUSTOMER: 'customer',
  /** Internal agent sending message */
  AGENT: 'agent',
  /** Bot automated response */
  BOT: 'bot',
  /** System notification/action */
  SYSTEM: 'system',
} as const;

export type SenderType = typeof SENDER_TYPES[keyof typeof SENDER_TYPES];

// ============================================================================
// ENTITY TYPES
// ============================================================================

/**
 * CRM entity types for linking
 * @enterprise Used in communications and conversations
 */
export const ENTITY_TYPES = {
  /** Lead entity */
  LEAD: 'lead',
  /** Contact entity */
  CONTACT: 'contact',
  /** Company entity */
  COMPANY: 'company',
  /** Project entity */
  PROJECT: 'project',
  /** Property entity */
  PROPERTY: 'property',
  /** Building entity */
  BUILDING: 'building',
  /** Floor entity */
  FLOOR: 'floor',
  /** Storage unit entity */
  STORAGE_UNIT: 'storage_unit',
  /** Parking spot entity */
  PARKING_SPOT: 'parking_spot',
  /** Storage entity */
  STORAGE: 'storage',
  /** Conversation entity (CRM communications — ADR-293) */
  CONVERSATION: 'conversation',
  /** Quote entity (procurement quote — ADR-327) */
  QUOTE: 'quote',
  /** Vendor invite (procurement portal invite — ADR-876 §5: link issue/revoke audit) */
  VENDOR_INVITE: 'vendor_invite',
  /** Material entity (procurement material catalog — ADR-330 Phase 4) */
  MATERIAL: 'material',
  /** Framework agreement entity (procurement multi-project vendor contract — ADR-330 Phase 5) */
  FRAMEWORK_AGREEMENT: 'framework_agreement',
  /** Private owner listing (`owner_properties`) — agency-held documents such as signed forms (ADR-864 §18 Δ1) */
  OWNER_PROPERTY: 'owner_property',
  /** Property dossier (`property_dossiers`) — ό,τι αφορά το σπίτι, πέρα από κάθε αγγελία· προσωπικός κάτοχος (ADR-866 Ε-1 · Φ1.1) */
  PROPERTY_DOSSIER: 'property_dossier',
  /**
   * Conveyance case (`conveyance_cases`) — έγγραφα που ο επαγγελματίας ετοιμάζει για την υπόθεση, στον **δικό του**
   * προσωπικό χώρο· φτάνουν στην υπόθεση **μόνο** με transmittal (ADR-901 §5.8.1 · Φ4.4)
   */
  CONVEYANCE_CASE: 'conveyance_case',
  /**
   * Μέσο καταλόγου (`catalog_assets`) — φωτογραφία · σχέδιο · τεκμήριο · BIM · βίντεο προϊόντος. Το κλειδί αποθήκευσης
   * κουβαλά μόνο αμετάβλητα (`catalog_asset:{assetId}`, ADR-709)· νέα έκδοση αρχείου = νέο `FileRecord` κάτω από το
   * **ίδιο** μέσο (ADR-923 §5.10 Δ9 · §5.10.3)
   */
  CATALOG_ASSET: 'catalog_asset',
  /** Το αρχείο-πηγή μιας παρτίδας εισαγωγής καταλόγου (`catalog_import_batches`): Excel · CSV · PDF (ADR-923 §5.5.1). */
  CATALOG_IMPORT_BATCH: 'catalog_import_batch',
  /**
   * **Περιεχόμενο** μέσου που κατέβηκε από διεύθυνση, σε καραντίνα (ADR-934 §5.2.2 Μ-β3). Κάτοχος = τα ίδια τα bytes
   * (`entityId` = sha256), όχι η παρτίδα ή η διεύθυνση: ίδιο αρχείο από δύο διευθύνσεις ή δύο παρτίδες = **ένα** αρχείο.
   * Δεν δένεται ποτέ απευθείας σε μέσο — στο Μ-δ γίνεται **αντίγραφο** στο αρχείο του μέσου (πρότυπο handover/tour).
   */
  CATALOG_MEDIA_CONTENT: 'catalog_media_content',
  /** Το έγγραφο ελέγχου προμηθευτή (`supplier_verifications`): Βεβαίωση Μητρώου ΑΑΔΕ, ADR-923 §5.13 Ε1γ. */
  SUPPLIER_VERIFICATION: 'supplier_verification',
  /** Η κατοχή μάρκας (`supplier_brand_claims`, ADR-923 §16). Η απόδειξη ζει στο ίδιο δοχείο με το έγγραφο ελέγχου. */
  SUPPLIER_BRAND_CLAIM: 'supplier_brand_claim',
  /**
   * Τραπεζικός λογαριασμός (`contacts/{cid}/bank_accounts/{bacc_…}`) — κάτοχος της **βεβαίωσης τράπεζας** (ADR-963 §4.10).
   * Το κλειδί αποθήκευσης κουβαλά μόνο το `bacc_…`, **ποτέ** IBAN. Ανέβασμα και διαγραφή μόνο από τον server
   * (`storage.rules`: κανένας πελάτης δεν γράφει/σβήνει κάτω από `entities/bank_account/`).
   */
  BANK_ACCOUNT: 'bank_account',
} as const;

export type EntityType = typeof ENTITY_TYPES[keyof typeof ENTITY_TYPES];

/**
 * 🏢 SSoT narrowing for {@link ENTITY_TYPES}. The list lives here, so the
 * predicate over it lives here too — it was previously re-implemented, byte for
 * byte, in THREE places (storage path validation + both enterprise-id migration
 * entry points). Three copies of `Object.values(ENTITY_TYPES).includes(...)`
 * cannot disagree today, but the fourth one written next month can.
 *
 * ⚠️ **This is not "is this a valid entity type" in the abstract.** It answers
 * exactly one question: *is this one of the platform's storage/ID entity types?*
 * The deletion guard governs a DIFFERENT, narrower set with a different spelling
 * (`parking` there vs `parking_spot` here) — see `isDeletableEntityType` in
 * `config/deletion-registry.ts`. Do not swap one for the other: each is a
 * security-relevant gate on its own surface (uploads vs deletions).
 *
 * The `Platform` in the name is doing real work, not decoration: the repo holds
 * THREE unrelated things called `EntityType` — this one, the deletion guard's,
 * and the DXF viewer's drawing primitives (`settings-core/types/state.ts`,
 * LINE/CIRCLE/…) — plus a TEK XML `isEntityType(record, expected)` that shares
 * only the letters. A guard named for its set is a guard that cannot be
 * imported by accident.
 */
export function isPlatformEntityType(value: unknown): value is EntityType {
  return (
    typeof value === 'string' &&
    (Object.values(ENTITY_TYPES) as readonly string[]).includes(value)
  );
}

/**
 * 🏢 SSoT — entity types a CAD/DXF file can be linked to (ADR-288 / ADR-240).
 *
 * The DXF save chain (wizard → DxfSaveContext → cad-file-mutation-gateway →
 * POST /api/cad-files → writeToFilesCollection) had this union written inline in
 * SIX places, and the zod schema's copy silently omitted `'project'`. Every
 * project-scoped scene therefore failed validation with 400 while the Storage
 * upload succeeded — the file survived, its metadata/version/audit trail did not.
 * One list, imported by all of them; the zod enum is derived from it, so a new
 * member can never again be added to the types but forgotten in the validator.
 *
 * Order is irrelevant; membership is the contract.
 */
export const CAD_LINKABLE_ENTITY_TYPES = [
  ENTITY_TYPES.PROJECT,
  ENTITY_TYPES.BUILDING,
  ENTITY_TYPES.FLOOR,
  ENTITY_TYPES.PROPERTY,
] as const;

/** Entity type a CAD/DXF FileRecord may be linked to. Subset of {@link EntityType}. */
export type CadLinkableEntityType = typeof CAD_LINKABLE_ENTITY_TYPES[number];

/**
 * Fail-closed narrowing for values read back from Firestore (`FileRecord.entityType`
 * is a plain string there, and historical records may hold any {@link EntityType}).
 * A blind cast puts an unlinkable value into the save context, where the server
 * rejects the NEXT save with 400 — long after the bad value was written.
 */
export function isCadLinkableEntityType(value: unknown): value is CadLinkableEntityType {
  return (
    typeof value === 'string' &&
    (CAD_LINKABLE_ENTITY_TYPES as readonly string[]).includes(value)
  );
}

// ============================================================================
// FILE STORAGE CONSTANTS - ENTERPRISE CANONICAL
// ============================================================================

/**
 * 🏢 ENTERPRISE: File storage domains (business areas)
 * @enterprise Used in FileRecord.domain for organizing files by business function
 * @see local_ΔΙΚΑΙΩΜΑΤΑ.txt - Canonical File Storage System
 */
export const FILE_DOMAINS = {
  /** Administrative documents (contacts, HR, general) */
  ADMIN: 'admin',
  /** Construction-related files (blueprints, progress, permits) */
  CONSTRUCTION: 'construction',
  /** Sales-related files (contracts, offers, brochures) */
  SALES: 'sales',
  /** Accounting files (invoices, receipts, financial) */
  ACCOUNTING: 'accounting',
  /** Legal documents (contracts, agreements, legal) */
  LEGAL: 'legal',
  /** Brokerage documents (brokerage agreements, commissions) */
  BROKERAGE: 'brokerage',
  /** Financial documents (financial reports, statements) */
  FINANCIAL: 'financial',
  /**
   * 🏢 ENTERPRISE: Ingestion domain for external sources (Telegram, Email, WhatsApp)
   * @enterprise ADR-055 - Enterprise Attachment Ingestion System
   * Files in this domain are quarantined until classified and promoted to business entities
   */
  INGESTION: 'ingestion',
  /**
   * Κατάλογος προϊόντων προμηθευτή (ADR-923). Ξεχωριστό από το `SALES`: ένα φυλλάδιο κατασκευαστή δεν είναι έγγραφο
   * πώλησης της εταιρείας, και το ερώτημα «τα μέσα του καταλόγου» δεν πρέπει να κατεβάζει συμβόλαια.
   */
  CATALOG: 'catalog',
} as const;

export type FileDomain = typeof FILE_DOMAINS[keyof typeof FILE_DOMAINS];

/**
 * 🏢 ENTERPRISE: File categories (content types)
 * @enterprise Used in FileRecord.category for organizing files by type
 */
export const FILE_CATEGORIES = {
  /** Photos and images */
  PHOTOS: 'photos',
  /** Floor plans (PDF, DXF) */
  FLOORPLANS: 'floorplans',
  /** General documents (PDF, DOC) */
  DOCUMENTS: 'documents',
  /** Invoices and billing */
  INVOICES: 'invoices',
  /** Contracts and agreements */
  CONTRACTS: 'contracts',
  /** Audio recordings */
  AUDIO: 'audio',
  /** Video files */
  VIDEOS: 'videos',
  /** Technical drawings (CAD) */
  DRAWINGS: 'drawings',
  /** Permits and certifications */
  PERMITS: 'permits',
  /**
   * **3D μοντέλα (`.glb`)** — ADR-845 Φ4.2β/Βήμα Γ.
   *
   * 🔑 **Ξεχωριστό από το `DRAWINGS`, και δεν είναι προτίμηση**: το ερώτημα δημοσίευσης του
   * γραφείου *(`agency-media.reader`)* ρωτά `where('category','in',…)`. Με κοινό κάδο, ένα
   * `.dxf` και ένα `.glb` θα ήταν **η ίδια απάντηση σε δύο ερωτήσεις** — και ο αναγνώστης θα
   * κατέβαζε σχέδια για να τα πετάξει.
   *
   * ⚠️ **Ο ΔΗΜΟΣΙΟΣ ΤΥΠΟΣ ΥΛΙΚΟΥ ΔΕΝ ΖΕΙ ΕΔΩ.** Αυτός είναι ο **ιδιωτικός κάδος αρχείων**·
   * το *«τι υλικό είναι για τον κόσμο;»* το απαντά **αποκλειστικά** το `LISTING_MATERIAL_KINDS`
   * *(`lib/listings/listing-material.ts`)*. Δύο λεξιλόγια, δύο ερωτήσεις, καμία αντιστοίχιση 1:1.
   */
  MODELS: 'models',
  /**
   * **Πανοράματα 360° (equirectangular JPEG)** — ADR-884 Φ0.8.
   *
   * 🔑 **Ξεχωριστό από το `PHOTOS`, για τον ίδιο λόγο με το `MODELS`**: το πανόραμα είναι το **πρωτότυπο** μιας
   * λήψης περιήγησης (`TourCapture.originalFileId`), όχι φωτογραφία της γκαλερί. Σε κοινό κάδο, κάθε ερώτημα
   * «οι φωτογραφίες της αγγελίας» θα κατέβαζε 40 MB σφαίρες για να τις δείξει τεντωμένες.
   */
  PANORAMAS: 'panoramas',
} as const;

export type FileCategory = typeof FILE_CATEGORIES[keyof typeof FILE_CATEGORIES];

/**
 * 🏢 ENTERPRISE: File processing status
 * @enterprise Used in FileRecord.status for tracking upload state
 */
export const FILE_STATUS = {
  /** Upload pending/in progress */
  PENDING: 'pending',
  /** File ready and available */
  READY: 'ready',
  /** Upload or processing failed */
  FAILED: 'failed',
} as const;

export type FileStatus = typeof FILE_STATUS[keyof typeof FILE_STATUS];

/**
 * 🏢 ENTERPRISE: File sensitivity classifications
 * @enterprise Data governance — SAP/Google Drive pattern
 *
 * Levels:
 * - PUBLIC: Can be shared externally (e.g. marketing photos)
 * - INTERNAL: Default — visible within the company only
 * - CONFIDENTIAL: Restricted — legal, financial, sensitive contracts
 */
export const FILE_CLASSIFICATIONS = {
  PUBLIC: 'public',
  INTERNAL: 'internal',
  CONFIDENTIAL: 'confidential',
} as const;

export type FileClassification = typeof FILE_CLASSIFICATIONS[keyof typeof FILE_CLASSIFICATIONS];

// ============================================================================
// 🗑️ ENTERPRISE TRASH SYSTEM - LIFECYCLE MANAGEMENT
// ============================================================================
// 3-tier lifecycle pattern (Google Drive, Salesforce, Microsoft Purview):
// Active → Trashed → Archived → Purged
// ============================================================================

/**
 * 🏢 ENTERPRISE: File lifecycle states — ζουν στο φύλλο `./file-lifecycle-states` (προβάλλεται στα Cloud Functions,
 * ADR-874)· εδώ **ξαναεξάγονται**, δεν αντιγράφονται (ADR-899 §2.2).
 * @enterprise ADR-032 - Enterprise Trash System
 */
export { FILE_LIFECYCLE_STATES, type FileLifecycleState } from './file-lifecycle-states';

/**
 * 🏢 ENTERPRISE: Default retention policies (in days)
 * @enterprise Configurable per deployment, per category
 *
 * Examples from industry:
 * - Google Drive: 30 days in trash
 * - Salesforce: 15 days (extendable)
 * - Microsoft Purview: Configurable retention policies
 */
export const DEFAULT_RETENTION_POLICIES = {
  /** Days in trash before auto-purge eligibility */
  TRASH_RETENTION_DAYS: 30,
  /** Days to retain archived files (legal/compliance) */
  ARCHIVE_RETENTION_DAYS: 365 * 7, // 7 years for construction documents
  /** Grace period for restoration after purge request */
  PURGE_GRACE_PERIOD_DAYS: 7,
} as const;

/**
 * 🏢 ENTERPRISE: Trash retention by file category (Google Drive / SharePoint pattern)
 *
 * Short window for accidental-delete recovery. Distinct from archive retention.
 * After this period, the scheduled purge cron deletes from Storage + Firestore.
 */
export const TRASH_RETENTION_BY_CATEGORY: Record<FileCategory, number> = {
  [FILE_CATEGORIES.PHOTOS]: 30,
  [FILE_CATEGORIES.AUDIO]: 30,
  [FILE_CATEGORIES.VIDEOS]: 30,
  [FILE_CATEGORIES.DOCUMENTS]: 60,
  [FILE_CATEGORIES.DRAWINGS]: 90,
  [FILE_CATEGORIES.FLOORPLANS]: 90,
  [FILE_CATEGORIES.INVOICES]: 90,
  [FILE_CATEGORIES.CONTRACTS]: 90,
  [FILE_CATEGORIES.PERMITS]: 90,
  // 🔑 90 = η ζώνη των **παραδοτέων μελέτης** (`DRAWINGS`/`FLOORPLANS`), όχι των φωτογραφιών:
  //    ένα `.glb` παράγεται από την ίδια μελέτη και η ανάκτησή του κοστίζει το ίδιο.
  [FILE_CATEGORIES.MODELS]: 90,
  // Ίδια με τις φωτογραφίες: μια λήψη ξαναγίνεται — ένα παραδοτέο μελέτης όχι.
  [FILE_CATEGORIES.PANORAMAS]: 30,
};

/**
 * 🏢 ENTERPRISE: Archive retention by file category (legal/compliance)
 *
 * Used when files are explicitly archived (not trashed). Compliance-driven.
 * Construction/real estate specific long retention periods.
 */
export const ARCHIVE_RETENTION_BY_CATEGORY: Record<FileCategory, number> = {
  [FILE_CATEGORIES.PHOTOS]: 365 * 3,
  [FILE_CATEGORIES.FLOORPLANS]: 365 * 10,
  [FILE_CATEGORIES.DOCUMENTS]: 365 * 5,
  [FILE_CATEGORIES.INVOICES]: 365 * 10,
  [FILE_CATEGORIES.CONTRACTS]: 365 * 15,
  [FILE_CATEGORIES.AUDIO]: 365 * 3,
  [FILE_CATEGORIES.VIDEOS]: 365 * 3,
  [FILE_CATEGORIES.DRAWINGS]: 365 * 10,
  [FILE_CATEGORIES.PERMITS]: 365 * 20,
  // 🔑 10 χρόνια = **ίδια με τα `DRAWINGS`/`FLOORPLANS`**: το μοντέλο είναι η τρισδιάστατη
  //    έκφραση της **ίδιας** μελέτης, με το ίδιο βάρος τεκμηρίωσης (ADR-845 §6.3, Ε-3).
  [FILE_CATEGORIES.MODELS]: 365 * 10,
  // Ίδια με τις φωτογραφίες — **εκτός** από τη λήψη «πριν κλείσουν οι τοίχοι» (Φ7, ψηφιακό βιβλίο του σπιτιού),
  //   που θα κρατηθεί με δέσμευση (`hold`), όχι με μεγαλύτερη προεπιλογή για όλες.
  [FILE_CATEGORIES.PANORAMAS]: 365 * 3,
};

/**
 * 🏢 ENTERPRISE: Hold types for compliance
 * @enterprise Legal hold prevents deletion even after retention expires
 */
export const HOLD_TYPES = {
  /** No hold - normal lifecycle */
  NONE: 'none',
  /** Legal hold - eDiscovery, litigation */
  LEGAL: 'legal',
  /** Regulatory hold - compliance audit */
  REGULATORY: 'regulatory',
  /** Administrative hold - internal review */
  ADMIN: 'admin',
  /**
   * Record (Microsoft Purview «declare as record», ADR-916 Φ-Δ.6) — νομικό τεκμήριο: ούτε κάδος ούτε οριστική διαγραφή.
   * Το βάζει **μόνο** σύστημα στη γέννηση· **κανένας** άνθρωπος δεν το τοποθετεί ή το αίρει (`lib/files/file-hold.ts`).
   */
  RECORD: 'record',
} as const;

export type HoldType = typeof HOLD_TYPES[keyof typeof HOLD_TYPES];

/**
 * 🏢 ENTERPRISE: Photo upload purposes
 * @enterprise Used for naming context in photo uploads
 * @see ADR-031 - Canonical File Storage System
 */
export const PHOTO_PURPOSES = {
  /** Profile/representative photo */
  PROFILE: 'profile',
  /** ID card photo */
  ID: 'id',
  /** Other/general photo */
  OTHER: 'other',
} as const;

export type PhotoPurpose = typeof PHOTO_PURPOSES[keyof typeof PHOTO_PURPOSES];

/**
 * 🏢 ENTERPRISE: Floorplan upload purposes (centralized)
 * @enterprise Single source of truth for all floorplan purpose strings
 * @see ADR-031 - Canonical File Storage System
 * @see ADR-033 - Floorplan Processing Pipeline
 */
export const FLOORPLAN_PURPOSES = {
  /** Generic/legacy floorplan (fallback) */
  GENERAL: 'floorplan',
  /** Project-level general floorplan */
  PROJECT: 'project-floorplan',
  /** Building-level floorplan */
  BUILDING: 'building-floorplan',
  /** Storage architectural plan */
  STORAGE: 'storage-floorplan',
  /** Storage section drawing */
  STORAGE_SECTION: 'storage-section',
  /** Storage electrical plan */
  STORAGE_ELECTRICAL: 'storage-electrical',
  /** Storage plumbing plan */
  STORAGE_PLUMBING: 'storage-plumbing',
  /** Parking architectural plan */
  PARKING: 'parking-floorplan',
  /** Parking section drawing */
  PARKING_SECTION: 'parking-section',
  /** Parking electrical plan */
  PARKING_ELECTRICAL: 'parking-electrical',
  /** Parking plumbing plan */
  PARKING_PLUMBING: 'parking-plumbing',
  /** Floor architectural plan */
  FLOOR: 'floor-floorplan',
  /** Floor section drawing */
  FLOOR_SECTION: 'floor-section',
  /** Floor electrical plan */
  FLOOR_ELECTRICAL: 'floor-electrical',
  /** Floor plumbing plan */
  FLOOR_PLUMBING: 'floor-plumbing',
  /** Property architectural plan */
  PROPERTY: 'property-floorplan',
  /** Property section drawing */
  PROPERTY_SECTION: 'property-section',
  /** Property electrical plan */
  PROPERTY_ELECTRICAL: 'property-electrical',
  /** Property plumbing plan */
  PROPERTY_PLUMBING: 'property-plumbing',
} as const;

export type FloorplanPurpose = typeof FLOORPLAN_PURPOSES[keyof typeof FLOORPLAN_PURPOSES];

// ADR-293: DEPRECATION_MESSAGES, FILE_STORAGE_ERROR_MESSAGES, FILE_STORAGE_FLAGS,
// LEGACY_STORAGE_PATHS removed — legacy pipeline fully eliminated

/**
 * 🏢 ENTERPRISE: Photo upload purposes
 * @enterprise Type-safe purpose values for file naming
 * @see ADR-031 - Canonical File Storage System
 */
export const UPLOAD_PURPOSE = {
  /** Company logo */
  LOGO: 'logo',
  /** Representative/profile photo */
  REPRESENTATIVE: 'representative',
  /** Profile photo (alias for representative) */
  PROFILE: 'profile',
  /** ID document scan */
  ID_DOCUMENT: 'id-document',
  /** General/other purpose */
  OTHER: 'other',
} as const;

export type UploadPurpose = typeof UPLOAD_PURPOSE[keyof typeof UPLOAD_PURPOSE];

/**
 * 🏢 ENTERPRISE: Storage path segments (for buildStoragePath)
 * @enterprise ZERO hardcoded path strings - all segments from here
 */
export const STORAGE_PATH_SEGMENTS = {
  /** Root companies folder */
  COMPANIES: 'companies',
  /**
   * Root people folder — ο **προσωπικός** κάτοχος (ADR-866 §5.2). Ίδιο υπόλοιπο σχήμα με το
   * `companies/`: η ρίζα είναι η αμετάβλητη ταυτότητα του κατόχου, τίποτα άλλο.
   */
  PEOPLE: 'people',
  /** Projects subfolder */
  PROJECTS: 'projects',
  /** Entities subfolder */
  ENTITIES: 'entities',
  /** Domains subfolder */
  DOMAINS: 'domains',
  /** Categories subfolder */
  CATEGORIES: 'categories',
  /** Files subfolder */
  FILES: 'files',
} as const;

// ============================================================================
// 🚨 ENTERPRISE: NO HARDCODED LABELS IN CONSTANTS
// ============================================================================
// Labels/display names MUST come from i18n system, NOT from constants.
// Use: i18n.t('files:domains.admin'), i18n.t('files:categories.photos'), etc.
// See: src/i18n/locales/el/files.json, src/i18n/locales/en/files.json
// ADR-030: Zero Hardcoded Values - Labels only via centralized i18n
// ============================================================================

// ============================================================================
// MESSAGE STATUS VALUES
// ============================================================================

/**
 * Legacy message status values (for backward compatibility)
 * @enterprise Used in COMMUNICATIONS collection
 */
export const MESSAGE_STATUS = {
  /** Message received */
  RECEIVED: 'received',
  /** Message sent */
  SENT: 'sent',
  /** Message delivered */
  DELIVERED: 'delivered',
  /** Message read */
  READ: 'read',
  /** Message failed */
  FAILED: 'failed',
} as const;

export type MessageStatus = typeof MESSAGE_STATUS[keyof typeof MESSAGE_STATUS];

// ============================================================================
// PLATFORM IDENTIFIERS
// ============================================================================

/**
 * Platform identifiers for provider metadata
 * @enterprise Used in providerMetadata.platform
 */
export const PLATFORMS = {
  TELEGRAM: 'telegram',
  EMAIL: 'email',
  WHATSAPP: 'whatsapp',
  MESSENGER: 'messenger',
  INSTAGRAM: 'instagram',
  SMS: 'sms',
  WEB: 'web',
} as const;

export type Platform = typeof PLATFORMS[keyof typeof PLATFORMS];

// ============================================================================
// DEFAULT VALUES
// ============================================================================

/**
 * Default values for missing data
 * @enterprise Use these instead of inline strings
 */
export const DEFAULTS = {
  /** Default sender name when not provided */
  UNKNOWN_SENDER: 'Unknown',
  /** Default message content for media */
  MEDIA_MESSAGE_PLACEHOLDER: '[Media Message]',
  /** Default conversation subject */
  NO_SUBJECT: '(No Subject)',
} as const;

// ============================================================================
// API ROUTES (SSoT) — ADR-245: Zero Hardcoded Endpoints
// ============================================================================

/**
 * Centralized API routes registry — Single Source of Truth.
 *
 * Every client-side API call MUST use this object. Hardcoded `/api/…` strings
 * are PROHIBITED outside this file (see ADR-245).
 *
 * Pattern:
 *   - Static paths → string literal
 *   - Dynamic paths → arrow function returning template literal `as const`
 *
 * @see docs/centralized-systems/reference/adrs/ADR-245-api-routes-centralization.md
 */
export const API_ROUTES = {
  // ── Auth ──────────────────────────────────────────────────────────────
  AUTH: {
    SESSION: '/api/auth/session',
    /** ADR-894 — `POST` «αυτός ο browser είναι ενεργός» · `DELETE ?keep=` ανάκληση όλων των άλλων. */
    ACTIVE_SESSIONS: '/api/auth/active-sessions',
    /** ADR-894 — `DELETE ?reason=` ανάκληση **μίας** συσκευής του ίδιου χρήστη. */
    ACTIVE_SESSION: (sessionId: string) => `/api/auth/active-sessions/${encodeURIComponent(sessionId)}` as const,
    MFA_ENROLL_COMPLETE: '/api/auth/mfa/enroll/complete',
    /** ADR-851 — email επαναφοράς από το δικό μας mailer (δημόσιο, πάντα `202`). */
    PASSWORD_RESET: '/api/auth/password-reset',
    /** ADR-851 — email επιβεβαίωσης του ίδιου του καλούντα (ID token, χωρίς claims). */
    EMAIL_VERIFICATION: '/api/auth/email-verification',
    /** ADR-660 §6 — η κατάσταση του **δικού μου** αιτήματος ένταξης (ID token, χωρίς claims). */
    WORKSPACE_ACCESS_STATE: '/api/auth/workspace-access-request',
  },

  // ── Admin ─────────────────────────────────────────────────────────────
  ADMIN: {
    ENSURE_USER_PROFILE: '/api/admin/ensure-user-profile',
    SETUP_CONFIG: '/api/admin/setup-admin-config',
    OPERATOR_INBOX: '/api/admin/operator-inbox',
    /** ADR-868 — έγκριση/απόρριψη μηνύματος AI Inbox (σώμα: `{ decision }`· ταυτότητα από το σύνορο). */
    AI_INBOX_TRIAGE: (communicationId: string) =>
      `/api/admin/ai-inbox/communications/${encodeURIComponent(communicationId)}/triage` as const,
    SEARCH_BACKFILL: '/api/admin/search-backfill',
    /** ADR-881 — εικόνες ήρωα: `GET` κατάσταση + ιστορικό · `POST` νέα έκδοση (αρχεία ή μόνο εστίαση). */
    LANDING_HEROES: '/api/admin/landing-heroes',
    /** ADR-881 — δημοσίευση/επαναφορά (σώμα: `{ page, revisionId | null }`). */
    LANDING_HEROES_PUBLISH: '/api/admin/landing-heroes/publish',
    SEED_PARKING: '/api/admin/seed-parking',
    SET_USER_CLAIMS: '/api/admin/set-user-claims',
    /** ADR-660 §6 — απόρριψη αιτήματος ένταξης (σώμα: `{ uid }`, περιορισμένη στον χώρο). */
    WORKSPACE_ACCESS_REQUEST_DENY: '/api/admin/workspace-access-requests/deny',
    ROLE_MANAGEMENT: {
      USERS: '/api/admin/role-management/users',
      USER_STATUS: (uid: string) => `/api/admin/role-management/users/${uid}/status` as const,
      USER_ROLE: (uid: string) => `/api/admin/role-management/users/${uid}/role` as const,
      USER_PERMISSION_SETS: (uid: string) => `/api/admin/role-management/users/${uid}/permission-sets` as const,
      /** ADR-892 — `GET` προεπισκόπηση · `POST` αφαίρεση από το γραφείο (ο λογαριασμός μένει). */
      USER_MEMBERSHIP: (uid: string) => `/api/admin/role-management/users/${uid}/membership` as const,
      PROJECT_MEMBERS: '/api/admin/role-management/project-members',
      AUDIT_LOG: '/api/admin/role-management/audit-log',
      AUDIT_LOG_EXPORT: '/api/admin/role-management/audit-log/export',
    },
    BACKUP: {
      FULL: '/api/admin/backup/full',
      INCREMENTAL: '/api/admin/backup/incremental',
      STATUS: '/api/admin/backup/status',
      LIST: '/api/admin/backup/list',
      CONFIG: '/api/admin/backup/config',
    },
    RESTORE: {
      EXECUTE: '/api/admin/restore',
      PREVIEW: '/api/admin/restore/preview',
      STATUS: '/api/admin/restore/status',
    },
  },

  // ── Companies ─────────────────────────────────────────────────────────
  COMPANIES: {
    LIST: '/api/companies',
    /** ADR-841 §7 Α23 — η νομική ταυτότητα απέναντι στο ΓΕΜΗ (GET κρίση · POST επαλήθευση). */
    REGISTRY_VERIFICATION: '/api/companies/registry-verification',
    /** ADR-841 §7 Α23 Φ3.2 Γ — «Υιοθέτηση επωνυμίας ΓΕΜΗ» (POST, CAS με `expectedLegalName`). */
    REGISTRY_LEGAL_NAME: '/api/companies/registry-verification/legal-name',
  },

  // ── Χώροι εργασίας (ADR-787 Κ-2) ──────────────────────────────────────
  // ⚠️ «Σε ποιους χώρους ανήκω;» απαντιέται ΜΟΝΟ από τον διακομιστή — ποτέ με
  //    ερώτημα του πελάτη πάνω στα μέλη: μια σάρωση όλων των γραφείων είναι
  //    απαρίθμηση, που το ADR-787 Ε-5 §4 #1 απαγορεύει ρητά.
  WORKSPACES: {
    MINE: '/api/workspaces',
    /**
     * ADR-892 Φ3 — «η ΔΙΚΗ μου θέση σε ΑΥΤΟ το γραφείο»: `GET` προεπισκόπηση · `POST` αποχώρηση.
     * Ο χώρος είναι ο ζητούμενος (κεφαλίδα, κριμένη στο σύνορο), ο στόχος ο ίδιος ο καλών — ποτέ το σώμα.
     */
    MY_MEMBERSHIP: '/api/workspaces/membership',
  },

  // ── Προσκλήσεις χώρου εργασίας (ADR-853) ──────────────────────────────
  // ⛔ **ΟΧΙ μέσα στο `ADMIN`**, παρότι τις καλεί η κονσόλα διαχείρισης: οι διαδρομές
  //    είναι `/api/workspace-invitations/*`, **όχι** `/api/admin/*`. Η ομαδοποίηση εδώ
  //    ακολουθεί τη **διεύθυνση**, όχι τον καλούντα — αλλιώς η σταθερά ονομάζει δρόμο
  //    διαφορετικό από τον φάκελο που τον εξυπηρετεί, και ο επόμενος τον ψάχνει αλλού.
  //
  // 🔑 **ΚΑΜΙΑ `RESEND`, ΚΑΙ ΕΙΝΑΙ ΑΠΟΦΑΣΗ** (§7.1 · §7.3): η επαναποστολή είναι **το ίδιο
  //    `ISSUE` ξανά** με το ίδιο email — γεννά **νέο** token με νέα λήξη και ανακαλεί την
  //    προηγούμενη στην **ίδια** συναλλαγή (`supersededCount: 1`). Δεύτερη διαδρομή θα
  //    άφηνε ζωντανό τον παλιό σύνδεσμο, δηλαδή **δύο** κλειδιά για μία πόρτα.
  WORKSPACE_INVITATIONS: {
    /** Έκδοση **και** επαναποστολή — δες παραπάνω γιατί είναι η ίδια πράξη. */
    ISSUE: '/api/workspace-invitations',
    REVOKE: (invitationId: string) =>
      `/api/workspace-invitations/${encodeURIComponent(invitationId)}/revoke` as const,
    /** Η πράξη του προσκεκλημένου· το token ταξιδεύει στο **σώμα** (RFC 6819 §5.1.5). */
    REDEEM: '/api/workspace-invitations/redeem',
    /**
     * Η όψη **πριν** την απόφαση — δημόσια, μόνο με token.
     *
     * ⚠️ **Κωδικοποιείται**, και το μάθημα είναι μετρημένο (άγκυρα Σ2 της Φ5): το ωμό
     * `a+b/c=d` **δεν επιβιώνει** σε διεύθυνση. Ο κατασκευαστής δεν επιτρέπεται να
     * εξαρτάται από τη σημερινή αλφάβητο του `signed-token`.
     */
    PREVIEW: (token: string) =>
      `/api/workspace-invitations/preview/${encodeURIComponent(token)}` as const,
  },

  // ── Χωρική περιήγηση — ροή φωτογράφου (ADR-884 Κ3α) ─────────────────────
  // 🔑 Η περιήγηση βρίσκεται από τη **ρίζα** (είδος + id αγγελίας), **ποτέ** από `tourId` του πελάτη (Φ0.1).
  //    Κάθε τμήμα κωδικοποιείται — ο κατασκευαστής δεν εξαρτάται από το αλφάβητο των ids.
  SPATIAL_TOURS: {
    CAPTURE_INVITATIONS: (kind: string, subjectId: string) =>
      `/api/spatial-tours/${encodeURIComponent(kind)}/${encodeURIComponent(subjectId)}/capture-invitations` as const,
    CAPTURE_INVITATION_REVOKE: (kind: string, subjectId: string, invitationId: string) =>
      `/api/spatial-tours/${encodeURIComponent(kind)}/${encodeURIComponent(subjectId)}/capture-invitations/${encodeURIComponent(invitationId)}/revoke` as const,
    CAPTURE_GRANTS: (kind: string, subjectId: string) =>
      `/api/spatial-tours/${encodeURIComponent(kind)}/${encodeURIComponent(subjectId)}/capture-grants` as const,
    CAPTURE_GRANT_REVOKE: (kind: string, subjectId: string, granteeUid: string) =>
      `/api/spatial-tours/${encodeURIComponent(kind)}/${encodeURIComponent(subjectId)}/capture-grants/${encodeURIComponent(granteeUid)}/revoke` as const,
    UPLOADS: (kind: string, subjectId: string) =>
      `/api/spatial-tours/${encodeURIComponent(kind)}/${encodeURIComponent(subjectId)}/uploads` as const,
    UPLOADS_FINALIZE: (kind: string, subjectId: string) =>
      `/api/spatial-tours/${encodeURIComponent(kind)}/${encodeURIComponent(subjectId)}/uploads/finalize` as const,
    CAPTURES: (kind: string, subjectId: string) =>
      `/api/spatial-tours/${encodeURIComponent(kind)}/${encodeURIComponent(subjectId)}/captures` as const,
    /** ADR-884 Φ2β/Φ2δ — τοποθέτηση/αφαίρεση λήψης, βελάκι, αποσύνδεση (μόνο ο υπεύθυνος). */
    GRAPH: (kind: string, subjectId: string) =>
      `/api/spatial-tours/${encodeURIComponent(kind)}/${encodeURIComponent(subjectId)}/graph` as const,
    /** ADR-884 Φ2στ-β — οι κατόψεις του ακινήτου που μπορεί να πάρει η περιήγηση (μόνο ο υπεύθυνος). */
    FLOORPLANS: (kind: string, subjectId: string) =>
      `/api/spatial-tours/${encodeURIComponent(kind)}/${encodeURIComponent(subjectId)}/floorplans` as const,
    /** Η πράξη του φωτογράφου· το token ταξιδεύει στο **σώμα** (RFC 6819 §5.1.5). */
    REDEEM: '/api/spatial-tours/capture-invitations/redeem',
    // ── Θέαση (ADR-884 Κ3β) ──
    SETTINGS: (kind: string, subjectId: string) =>
      `/api/spatial-tours/${encodeURIComponent(kind)}/${encodeURIComponent(subjectId)}/settings` as const,
    ACCESS_REQUESTS: (kind: string, subjectId: string) =>
      `/api/spatial-tours/${encodeURIComponent(kind)}/${encodeURIComponent(subjectId)}/access-requests` as const,
    ACCESS_REQUEST_REVOKE: (kind: string, subjectId: string, requesterUid: string) =>
      `/api/spatial-tours/${encodeURIComponent(kind)}/${encodeURIComponent(subjectId)}/access-requests/${encodeURIComponent(requesterUid)}/revoke` as const,
    MY_ACCESS: (kind: string, subjectId: string) =>
      `/api/spatial-tours/${encodeURIComponent(kind)}/${encodeURIComponent(subjectId)}/my-access` as const,
    VIEW_SESSION: (kind: string, subjectId: string) =>
      `/api/spatial-tours/${encodeURIComponent(kind)}/${encodeURIComponent(subjectId)}/view-session` as const,
    /** Η πόρτα **χωρίς ταυτότητα** (μόνο `public`/σύνδεσμος) — καλείται πάντα με `PUBLIC_REQUEST`. */
    VIEW_SESSION_PUBLIC: (kind: string, subjectId: string) =>
      `/api/spatial-tours/${encodeURIComponent(kind)}/${encodeURIComponent(subjectId)}/view-session/public` as const,
    /**
     * Η ρίζα **μίας** περιήγησης — το `Path` του cookie θέασης. ⚠️ ΟΧΙ η ρίζα μέσων: τότε ο browser δεν το έστελνε
     * στο αδελφό `…/view-session`, η συνεδρία δεν έβλεπε ποτέ «ίδια επίσκεψη» και κάθε reload μετρούσε (2026-09-26).
     */
    ROOT: (kind: string, subjectId: string) =>
      `/api/spatial-tours/${encodeURIComponent(kind)}/${encodeURIComponent(subjectId)}` as const,
    /** Η ρίζα των μέσων — κάθε πλακίδιο ελέγχει **μόνο** την υπογραφή του κουπονιού. */
    MEDIA_ROOT: (kind: string, subjectId: string) =>
      `/api/spatial-tours/${encodeURIComponent(kind)}/${encodeURIComponent(subjectId)}/media` as const,
    /** ADR-904 Κ9 — η βαθμονομημένη κάτοψη `contentHash` για τη λήψη (ταυτότητα, ίδιος κριτής με το ανέβασμα). */
    CAPTURE_PLAN: (kind: string, subjectId: string, contentHash: string) =>
      `/api/spatial-tours/${encodeURIComponent(kind)}/${encodeURIComponent(subjectId)}/capture-plans/${encodeURIComponent(contentHash)}` as const,
    /** Δημόσιο: «έχει αυτή η αγγελία περιήγηση που φαίνεται, και πού βρίσκομαι εγώ;» */
    LISTING_PRESENCE: (listingId: string) =>
      `/api/spatial-tours/listings/${encodeURIComponent(listingId)}/presence` as const,
  },

  // ── Projects ──────────────────────────────────────────────────────────
  PROJECTS: {
    LIST: '/api/projects/list',
    BY_ID: (id: string) => `/api/projects/${id}` as const,
    /** ADR-926 Κ7 — τι επιτρέπεται στον θεατή σε αυτό το έργο, από τον κριτή του διακομιστή */
    VIEWER_CAPABILITIES: (id: string) => `/api/projects/${encodeURIComponent(id)}/viewer-capabilities` as const,
    BY_COMPANY: (companyId: string) => `/api/projects/by-company/${companyId}` as const,
    CUSTOMERS: (projectId: string) => `/api/projects/${projectId}/customers` as const,
    STRUCTURE: (projectId: string) => `/api/projects/structure/${projectId}` as const,
    PAYMENT_REPORT: (projectId: string) => `/api/projects/${projectId}/payment-report` as const,
    /** ADR-917 Φ2 — budget vs actual from source documents (BOQ + purchase orders) */
    COST_LEDGER: (projectId: string) => `/api/projects/${encodeURIComponent(projectId)}/cost-ledger` as const,
    /** ADR-330 §5.1 S3.2 — buyout: every counted BOQ line with its PO / open-RFQ coverage */
    BUYOUT: (projectId: string) => `/api/projects/${encodeURIComponent(projectId)}/buyout` as const,
    /** ADR-917 Φ3β — the project's budget lines (soft cost + allowances): list */
    BUDGET_LINES: (projectId: string) => `/api/projects/${encodeURIComponent(projectId)}/budget-lines` as const,
    /** ADR-917 Φ3β — ONE budget line per (project, cost code): set / archive */
    BUDGET_LINE: (projectId: string, costCode: string) =>
      `/api/projects/${encodeURIComponent(projectId)}/budget-lines/${encodeURIComponent(costCode)}` as const,
    IMPACT_PREVIEW: (projectId: string) => `/api/projects/${projectId}/impact-preview` as const,
    ADDRESS_IMPACT_PREVIEW: (projectId: string) => `/api/projects/${projectId}/address-impact-preview` as const,
    OWNERSHIP_IMPACT_PREVIEW: (projectId: string) => `/api/projects/${projectId}/ownership-impact-preview` as const,
    LANDOWNERS_SAVE_PREVIEW: (projectId: string) => `/api/projects/${projectId}/landowners-save-preview` as const,
    ENGINEER_IMPACT_PREVIEW: (projectId: string) => `/api/projects/${projectId}/engineer-impact-preview` as const,
    BROKER_TERMINATE_PREVIEW: (projectId: string) => `/api/projects/${projectId}/broker-terminate-preview` as const,
    TRASH: '/api/projects/trash',
  },

  PROCUREMENT: {
    LIST: '/api/procurement',
    BY_ID: (poId: string) => `/api/procurement/${poId}` as const,
    ACTION: (poId: string, action: string) => `/api/procurement/${poId}?action=${action}` as const,
    /** ADR-267 Phase C — rank the POs an expense document may bill against (ADR-917 Φ4 wires it to the UI) */
    INVOICE_MATCH: '/api/procurement/invoice-match',
    SHARE: (poId: string) => `/api/procurement/${poId}/share` as const,
    EMAIL: (poId: string) => `/api/procurement/${poId}/email` as const,
    PDF: (poId: string) => `/api/procurement/${poId}/pdf` as const,
    AGREEMENTS: '/api/procurement/agreements',
    AGREEMENT_BY_ID: (agreementId: string) => `/api/procurement/agreements/${agreementId}` as const,
    MATERIALS: '/api/procurement/materials',
    MATERIAL_BY_ID: (materialId: string) => `/api/procurement/materials/${materialId}` as const,
    SUPPLIER_METRICS: '/api/procurement/supplier-metrics',
    SUPPLIER_COMPARISON: '/api/procurement/supplier-metrics/comparison',
  },

  // ── RFQs (ADR-327) ────────────────────────────────────────────────────
  RFQS: {
    /** `PATCH` — ρυθμίσεις του αιτήματος (π.χ. §8.5 Β κλείδωμα ποσότητας/μονάδας) */
    BY_ID: (rfqId: string) => `/api/rfqs/${rfqId}` as const,
  },

  // ── Quotes (ADR-327) ──────────────────────────────────────────────────
  QUOTES: {
    /** `PATCH` — π.χ. §8.5 Γ δέσιμο σε επαφή (`vendorContactId`) */
    BY_ID: (quoteId: string) => `/api/quotes/${quoteId}` as const,
    /** `PUT` — κάλυψη κενού του PM ανά γραμμή RFQ (§8.5 bid leveling «plug») */
    LEVELING_PLUGS: (quoteId: string) => `/api/quotes/${quoteId}/leveling-plugs` as const,
  },

  // ── Buildings ─────────────────────────────────────────────────────────
  BUILDINGS: {
    LIST: '/api/buildings',
    BY_ID: (id: string) => `/api/buildings/${id}` as const,
    CONSTRUCTION_PHASES: (buildingId: string) => `/api/buildings/${buildingId}/construction-phases` as const,
    CONSTRUCTION_BASELINES: (buildingId: string) => `/api/buildings/${buildingId}/construction-baselines` as const,
    CONSTRUCTION_RESOURCE_ASSIGNMENTS: (buildingId: string) => `/api/buildings/${buildingId}/construction-resource-assignments` as const,
    CUSTOMERS: (buildingId: string) => `/api/buildings/${buildingId}/customers` as const,
    MILESTONES: (buildingId: string) => `/api/buildings/${buildingId}/milestones` as const,
    /** ADR-898 Φ4 — η αντικειμενική κάθε μονάδας, υπολογισμένη κατά την ανάγνωση (τίποτα αποθηκευμένο) */
    OBJECTIVE_VALUES: (buildingId: string) => `/api/buildings/${buildingId}/objective-values` as const,
    /** ADR-898 §20 — χώροι μονάδων του κτιρίου σε άλλο κτίριο (αναφορές) και χωρίς κτίριο, για τις καρτέλες χώρων */
    SPACE_RELATIONS: (buildingId: string) => `/api/buildings/${buildingId}/space-relations` as const,
    /** ADR-284 §3.3 Phase 3b — atomic link to Project (orphan fix) */
    LINK_PROJECT: (buildingId: string) => `/api/buildings/${buildingId}/link-project` as const,
    /** ADR-308 pattern — Soft-delete trash view */
    TRASH: '/api/buildings/trash',
  },

  // ── Floors ────────────────────────────────────────────────────────────
  FLOORS: {
    LIST: '/api/floors',
    BY_ID: (id: string) => `/api/floors/${id}` as const,
    /** ADR-907 §11.10 — δήλωση κάτοψης ορόφου: ανάγνωση (`GET`) · υπογραφή (`POST`) · άρση (`DELETE`). */
    FLOOR_PLATE: (floorId: string) => `/api/floors/${floorId}/floor-plate` as const,
  },

  // ── DXF Levels (ADR-286) ──────────────────────────────────────────────
  DXF_LEVELS: {
    LIST: '/api/dxf-levels',
  },

  // ── DXF Dimension Styles (ADR-362 Phase F4) ───────────────────────────
  DXF_DIMENSION_STYLES: {
    LIST: '/api/dxf-dimension-styles',
  },

  // ── CAD Files (ADR-288) ───────────────────────────────────────────────
  CAD_FILES: {
    LIST: '/api/cad-files',
  },

  // ── Share links (ADR-315 · ADR-884 Φ0.12 — whole lifecycle on the server) ──
  SHARES: {
    CREATE: '/api/shares',
    RESOLVE: '/api/shares/resolve',
    DOWNLOAD: '/api/shares/download',
    REVOKE: (shareId: string) => `/api/shares/${encodeURIComponent(shareId)}/revoke`,
    // ADR-315 §5 — διαχείριση ενεργών συνδέσμων
    LIST: (entityType: string, entityId: string) =>
      `/api/shares?entityType=${encodeURIComponent(entityType)}&entityId=${encodeURIComponent(entityId)}`,
    REVOKE_ALL: '/api/shares/revoke-all',
    UPDATE: (shareId: string) => `/api/shares/${encodeURIComponent(shareId)}`,
  },

  // ── DXF Overlay Items (ADR-289) ───────────────────────────────────────
  DXF_OVERLAY_ITEMS: {
    LIST: '/api/dxf-overlay-items',
  },

  // ── Floorplan Overlays (ADR-340 Phase 8 — multi-kind SSoT) ────────────
  FLOORPLAN_OVERLAYS: {
    LIST: '/api/floorplan-overlays',
  },

  // ── Floorplan Backgrounds (ADR-340) ───────────────────────────────────
  FLOORPLAN_BACKGROUNDS: {
    /** ADR-929 Φ3 — ανάγνωση κάτοψης (multipart: όψη + τμήματα). */
    PLAN_READING: (id: string) => `/api/floorplan-backgrounds/${id}/plan-reading` as const,
    /** ADR-929 Φ5.3α — προέλεγχος: εκτίμηση + υπόλοιπο πριν την αποστολή, χωρίς εικόνα. */
    PLAN_READING_PREFLIGHT: (id: string) => `/api/floorplan-backgrounds/${id}/plan-reading/preflight` as const,
  },

  // ── Properties ────────────────────────────────────────────────────────
  PROPERTIES: {
    LIST: '/api/properties',
    CREATE: '/api/properties/create',
    BY_ID: (id: string) => `/api/properties/${id}` as const,
    IMPACT_PREVIEW: (propertyId: string) => `/api/properties/${propertyId}/impact-preview` as const,
    HIERARCHY: (propertyId: string) => `/api/properties/${propertyId}/hierarchy` as const,
    ACTIVITY: (propertyId: string) => `/api/properties/${propertyId}/activity` as const,
    PAYMENT_PLAN: (propertyId: string) => `/api/properties/${propertyId}/payment-plan` as const,
    PAYMENTS: (propertyId: string) => `/api/properties/${propertyId}/payments` as const,
    INSTALLMENTS: (propertyId: string) => `/api/properties/${propertyId}/payment-plan/installments` as const,
    LOAN: (propertyId: string) => `/api/properties/${propertyId}/payment-plan/loan` as const,
    LOANS: (propertyId: string) => `/api/properties/${propertyId}/payment-plan/loans` as const,
    CHEQUES: (propertyId: string) => `/api/properties/${propertyId}/cheques` as const,
    /** ADR-845 Φ4.2β/Βήμα Γ — ανέβασμα 3D μοντέλου *(bytes + δήλωση, μία εγγραφή)*. */
    MODEL: (propertyId: string) => `/api/properties/${propertyId}/model` as const,
    /** ADR-909 Β1 — δημοσίευση κάτοψης **από το σχέδιο** *(PNG + `levelId` + συνταγή, μία αίτηση)*. */
    FLOORPLAN: (propertyId: string) => `/api/properties/${propertyId}/floorplan` as const,
    /** ADR-920 Β3α — το τοπογραφικό της αγγελίας οικοπέδου *(πηγή JSON + δήλωση Δ2, μία αίτηση)*. */
    TERRAIN: (propertyId: string) => `/api/properties/${encodeURIComponent(propertyId)}/terrain` as const,
    /** ADR-920 — εισαγωγή ΠΕΑ στο ακίνητο του γραφείου (ίδιο HTTP με το `PROPERTY_DOSSIERS.ENERGY_CERTIFICATE_IMPORT`). */
    ENERGY_CERTIFICATE_IMPORT: (propertyId: string) =>
      `/api/properties/${encodeURIComponent(propertyId)}/energy-certificate-import` as const,
    /** ADR-845 §7.17 Α5β — «συμφωνεί η δημόσια αγγελία με το τρέχον υλικό;» (`GET`) · ενημέρωση τώρα (`POST`). */
    LISTING_MEDIA: (propertyId: string) => `/api/properties/${propertyId}/listing-media` as const,
    /** ADR-916 §5.5 · §5.15 — η καρτέλα «Παράδοση»: παραδόσεις με την κρίση τους + αρχεία κριμένα (`GET`). */
    HANDOVER: (propertyId: string) => `/api/properties/${encodeURIComponent(propertyId)}/handover` as const,
    /** ADR-916 §5.17 Φ-Δ.3 — «Νέα πρόσκληση» από το γραφείο (`POST`, supersede από τον ΙΔΙΟ γραφέα). */
    HANDOVER_INVITATION: (propertyId: string) => `/api/properties/${encodeURIComponent(propertyId)}/handover/invitation` as const,
    /** ADR-916 §5.18 Φ-Δ.4 — απόφαση γραφείου ανά αρχείο: «παραδίδεται» / «μένει εσωτερικό» / «αυτόματα» (`POST`). */
    HANDOVER_FILE_DECISION: (propertyId: string) => `/api/properties/${encodeURIComponent(propertyId)}/handover/file-decision` as const,
    /** ADR-916 §5.19 Φ-Δ.5 — «Ανάκληση παράδοσης» όταν η πώληση έπεσε μετά την ολοκλήρωση (`POST`, μη αναστρέψιμη). */
    HANDOVER_WITHDRAWAL: (propertyId: string) => `/api/properties/${encodeURIComponent(propertyId)}/handover/withdrawal` as const,
    /** ADR-916 §5.23 Φ-Δ.7γ — κλείσιμο γραμμής παράδοσης χωρίς πλήρες αποτύπωμα (`POST`, μη αναστρέψιμο). */
    HANDOVER_LINE_CLOSURE: (propertyId: string) => `/api/properties/${encodeURIComponent(propertyId)}/handover/line-closure` as const,
    TRASH: '/api/properties/trash',
    /** ADR-329 §3.9 — λίστα αρχείου (ίδιες γραμμές με τον κάδο, άλλη κατάσταση) */
    ARCHIVED: '/api/properties/archived',
  },

  // ── Αγγελίες ιδιοκτήτη (`owner_properties`, ADR-777) ───────────────────
  OWNER_PROPERTIES: {
    LIST: '/api/owner-properties',
    /** Ο κατάλογος εντολών του γραφείου (ADR-777). */
    BROKERED: '/api/owner-properties/brokered',
    /** Στατιστικά του χαρτοφυλακίου του ιδιοκτήτη. */
    STATS: '/api/owner-properties/stats',
    /** ADR-960 Φ2 — προσυμπλήρωση αγγελίας από κείμενο/φωνή (υποψήφιες τιμές, τίποτα δεν γράφεται). */
    INTAKE: '/api/owner-properties/intake',
    /** ADR-900 §3.8 — απόδειξη κυριότητας. */
    OWNERSHIP_VERIFICATION: (ownerPropertyId: string) =>
      `/api/owner-properties/${encodeURIComponent(ownerPropertyId)}/ownership-verification` as const,
    /** ADR-900 §3.8.2 — απόσυρση της εκκρεμούς αίτησης (ρητή πράξη, όχι το `DELETE` της αποδέσμευσης). */
    OWNERSHIP_VERIFICATION_WITHDRAW: (ownerPropertyId: string) =>
      `/api/owner-properties/${encodeURIComponent(ownerPropertyId)}/ownership-verification/withdraw` as const,
    /** Υπογεγραμμένος σύνδεσμος ενός τεκμηρίου εντολής. */
    MANDATE_EVIDENCE: (ownerPropertyId: string, evidenceId: string) =>
      `/api/owner-properties/${encodeURIComponent(ownerPropertyId)}/mandate-evidence/${encodeURIComponent(evidenceId)}` as const,
    /** ADR-835 §20 — ημερολόγιο διαμονών. */
    STAY_CALENDAR: (ownerPropertyId: string) =>
      `/api/owner-properties/${encodeURIComponent(ownerPropertyId)}/stay-calendar` as const,
    /** ADR-835 §22 — κανάλια διαμονών. */
    STAY_CHANNELS: (ownerPropertyId: string) =>
      `/api/owner-properties/${encodeURIComponent(ownerPropertyId)}/stay-channels` as const,
    /** ADR-920 Β4.3+5 — το τοπογραφικό στον φάκελο του ιδιοκτήτη (ίδιο συμβόλαιο με το `PROPERTIES.TERRAIN`). */
    TERRAIN: (ownerPropertyId: string) => `/api/owner-properties/${encodeURIComponent(ownerPropertyId)}/terrain` as const,
  },

  // ── Property dossiers (ADR-866 — ο φάκελος ακινήτου του ιδιώτη) ──────
  PROPERTY_DOSSIERS: {
    /** ADR-777 §8.94.11 — εισαγωγή ΠΕΑ στον φάκελο, κατά τη δημιουργία ΚΑΙ την επεξεργασία της αγγελίας. */
    ENERGY_CERTIFICATE_IMPORT: (dossierId: string) =>
      `/api/property-dossiers/${encodeURIComponent(dossierId)}/energy-certificate-import` as const,
  },

  // ── Parking ───────────────────────────────────────────────────────────
  PARKING: {
    LIST: '/api/parking',
    BY_ID: (id: string) => `/api/parking/${id}` as const,
    /** ADR-281 pattern — Soft-delete trash view */
    TRASH: '/api/parking/trash',
  },

  // ── Storages ──────────────────────────────────────────────────────────
  STORAGES: {
    LIST: '/api/storages',
    BY_ID: (id: string) => `/api/storages/${id}` as const,
    /** ADR-281 pattern — Soft-delete trash view */
    TRASH: '/api/storages/trash',
  },

  // ── Common spaces (ADR-931) ────────────────────────────────────────
  COMMON_SPACES: {
    LIST: '/api/common-spaces',
    BY_ID: (id: string) => `/api/common-spaces/${id}` as const,
    /** ADR-281 pattern — Soft-delete trash view */
    TRASH: '/api/common-spaces/trash',
  },

  // ── Spaces (cross-type) ────────────────────────────────────────────
  SPACES: {
    BATCH_RESOLVE: '/api/spaces/batch-resolve',
  },

  // ── Contacts ──────────────────────────────────────────────────────────
  CONTACTS: {
    BY_ID: (id: string) => `/api/contacts/${id}` as const,
    PROPERTIES: (contactId: string) => `/api/contacts/${contactId}/properties` as const,
    /**
     * Τι κατέχει **κάθε** επαφή του μισθωτή — δύο αριθμοί ανά ιδιοκτήτη, χωρίς
     * παράμετρο (ADR-842 §7.6.13). Αδελφή της {@link PROPERTIES}, σε άλλη κλίμακα:
     * εκείνη απαντά «τι κατέχει **αυτή**», αυτή «ποιοι κατέχουν **πόσα**».
     */
    OWNER_PROPERTY_STATS: '/api/contacts/owner-property-stats',
    /** Εύρεση-ή-δημιουργία επαφής προμηθευτή: ΑΦΜ → email → όνομα → νέα (ADR-327 §8.5 Γ) */
    RESOLVE: '/api/contacts/resolve',
    SEARCH_INDIVIDUALS: '/api/contacts/search-individuals',
    SEARCH_FOR_SHARE: '/api/contacts/search-for-share',
    IDENTITY_IMPACT_PREVIEW: (id: string) => `/api/contacts/${id}/identity-impact-preview` as const,
    COMPANY_IDENTITY_IMPACT_PREVIEW: (id: string) => `/api/contacts/${id}/company-identity-impact-preview` as const,
    SERVICE_IDENTITY_IMPACT_PREVIEW: (id: string) => `/api/contacts/${id}/service-identity-impact-preview` as const,
    /** ADR-332 D27 Β-ΙΙ — λύνει τις θέσεις διευθύνσεων υπάρχουσας επαφής, **χωρίς εγγραφή**. */
    ADDRESS_POSITIONS: (id: string) => `/api/contacts/${id}/address-positions` as const,
    /** Η ίδια ερώτηση για **νέα** επαφή (δεν υπάρχει ακόμη έγγραφο). */
    NEW_ADDRESS_POSITIONS: '/api/contacts/address-positions',
    RESTORE: (id: string) => `/api/contacts/${id}/restore` as const,
    PERMANENT_DELETE: (id: string) => `/api/contacts/${id}/permanent-delete` as const,
    CHANNELS: (contactId: string) => `/api/contacts/${contactId}/channels` as const,
    /** ADR-963 §4.10 — βεβαίωση τράπεζας λογαριασμού επαφής: POST ανέβασμα (multipart) · DELETE απόσυρση. */
    BANK_ACCOUNT_ATTESTATION: (contactId: string, accountId: string) =>
      `/api/contacts/${encodeURIComponent(contactId)}/bank-accounts/${encodeURIComponent(accountId)}/attestation` as const,
    /** ADR-963 §4.10 — GET βραχύβιος υπογεγραμμένος σύνδεσμος της βεβαίωσης (με ίχνος ανοίγματος). */
    BANK_ACCOUNT_ATTESTATION_URL: (contactId: string, accountId: string) =>
      `/api/contacts/${encodeURIComponent(contactId)}/bank-accounts/${encodeURIComponent(accountId)}/attestation/url` as const,
    LINK_CHANNEL: (contactId: string) => `/api/contacts/${contactId}/link-channel` as const,
    /** ADR-915 §40 — ο λογαριασμός πίσω από την επαφή: τι ανέλαβε, τι δήλωσε ο ίδιος (παραγόμενο από συμμετοχές). */
    PROFESSIONAL_LINK: (contactId: string) => `/api/contacts/${contactId}/professional-link` as const,
    /** ADR-915 §40.6 — υιοθέτηση της δήλωσης του ίδιου στην επαφή (CAS, η δήλωση ξαναδιαβάζεται στον server). */
    ADOPT_DECLARED_CREDENTIAL: (contactId: string) => `/api/contacts/${contactId}/adopt-declared-credential` as const,
    /** ADR-915 §40.9 — «Υιοθέτηση ονόματος από τον λογαριασμό». */
    ADOPT_ACCOUNT_NAME: (contactId: string) => `/api/contacts/${contactId}/adopt-account-name` as const,
    /** ADR-249 — πόσα αποκανονικοποιημένα αντίγραφα του ονόματος θα ενημερωθούν (μόνο ανάγνωση). */
    NAME_CASCADE_PREVIEW: (contactId: string) => `/api/contacts/${contactId}/name-cascade-preview` as const,
    /** ADR-915 §40.7 Φ2 — «Έλεγχος στο μητρώο» της άδειας (GET = κρίση από τα αποθηκευμένα · POST = ρωτά το μητρώο). */
    LICENCE_REGISTRY_CHECK: (contactId: string, licence: string) =>
      `/api/contacts/${contactId}/licences/${licence}/registry-check` as const,
    /** ADR-948 §8 — «Έλεγχος στο ΓΕΜΗ» της επαφής-εταιρείας (GET = κρίση από τα αποθηκευμένα · POST = ρωτά το ΓΕΜΗ). */
    REGISTRY_CHECK: (contactId: string) => `/api/contacts/${contactId}/registry-check` as const,
  },

  // ── Trash (SSOT Soft-Delete — ADR-281) ─────────────────────────────────
  TRASH: {
    RESTORE: (entityType: string, entityId: string) =>
      `/api/trash/${entityType}/${entityId}/restore` as const,
    PERMANENT_DELETE: (entityType: string, entityId: string) =>
      `/api/trash/${entityType}/${entityId}/permanent-delete` as const,
    /** ADR-329 §3.9 — αρχειοθέτηση (η έξοδος όταν η διαγραφή μπλοκάρεται από αναφορές) */
    ARCHIVE: (entityType: string, entityId: string) =>
      `/api/trash/${entityType}/${entityId}/archive` as const,
    /** ADR-329 §3.9 — επαναφορά από το αρχείο */
    UNARCHIVE: (entityType: string, entityId: string) =>
      `/api/trash/${entityType}/${entityId}/unarchive` as const,
  },

  /** ADR-930 — ευκαιρίες πώλησης (CRM pipeline). `STAGE` = ο ΕΝΑΣ γραφέας του σταδίου (σύρσιμο, φόρμα, αναίρεση). */
  OPPORTUNITIES: {
    LIST: '/api/opportunities',
    BY_ID: (id: string) => `/api/opportunities/${encodeURIComponent(id)}` as const,
    STAGE: (id: string) => `/api/opportunities/${encodeURIComponent(id)}/stage` as const,
    /** ADR-930 §3.8 — ο ΕΝΑΣ γραφέας του κατόχου: GET υποψήφιοι · POST μεταβίβαση με CAS. */
    OWNER: (id: string) => `/api/opportunities/${encodeURIComponent(id)}/owner` as const,
  },

  // ── Contracts ─────────────────────────────────────────────────────────
  CONTRACTS: {
    LIST: '/api/contracts',
    BY_ID: (id: string) => `/api/contracts/${id}` as const,
    TRANSITION: (id: string) => `/api/contracts/${id}/transition` as const,
    PROFESSIONALS: (id: string) => `/api/contracts/${id}/professionals` as const,
  },

  /** ADR-901 Φ1 — υπόθεση μεταβίβασης: κατάλογος δικαιολογητικών (GET/POST ανά ακίνητο · PATCH εντολή) */
  CONVEYANCE_CASES: {
    LIST: '/api/conveyance-cases',
    BY_ID: (id: string) => `/api/conveyance-cases/${id}` as const,
    // ADR-901 Φ2 — οι θέσεις επαγγελματιών της υπόθεσης (οικοδεσπότης): λίστα + πρόταση · ανάκληση.
    ENGAGEMENTS: (id: string) => `/api/conveyance-cases/${id}/engagements` as const,
    ENGAGEMENT_REVOKE: (id: string, engagementId: string) =>
      `/api/conveyance-cases/${id}/engagements/${engagementId}/revoke` as const,
    // ADR-901 Φ3 — ακύρωση της εκκρεμούς πρόσκλησης με email μιας θέσης.
    INVITATION_REVOKE: (id: string, role: string) => `/api/conveyance-cases/${id}/invitations/${role}/revoke` as const,
    // ADR-901 Φ4.4 — ο οικοδεσπότης ανοίγει τεκμήριο του καταλόγου (και ό,τι του στάλθηκε) — POST: γράφει ίχνος.
    CASE_FILE: (id: string, fileId: string) => `/api/conveyance-cases/${id}/files/${fileId}` as const,
    // ADR-901 Φ4.5 — «Ζήτησε έγγραφο»: ο οικοδεσπότης ζητά γραμμές του καταλόγου από όποιον τις οφείλει.
    DOCUMENT_REQUESTS: (id: string) => `/api/conveyance-cases/${id}/document-requests` as const,
    // ADR-915 §20 — «Ανάγνωση από το έγγραφο»: ο οικοδεσπότης ζητά ανάγνωση του αρχείου που ελέγχει.
    DOCUMENT_TEXT: (id: string) => `/api/conveyance-cases/${id}/document-text` as const,
  },

  // ── ADR-862 Φ1 · ADR-901 Φ2 — «Οι υποθέσεις μου» (ο επαγγελματίας, μέσω της συμμετοχής του) ──
  ENGAGEMENTS: {
    MINE: '/api/engagements',
    RESPOND: (engagementId: string) => `/api/engagements/${engagementId}/respond` as const,
    CASE: (engagementId: string) => `/api/engagements/${engagementId}/case` as const,
    // ADR-901 Φ4 — άνοιγμα/λήψη τεκμηρίου (POST: γράφει ίχνος) · το ίχνος της υπόθεσης όπως το βλέπει ο επαγγελματίας.
    CASE_FILE: (engagementId: string, fileId: string) => `/api/engagements/${engagementId}/files/${fileId}` as const,
    CASE_ACTIVITY: (engagementId: string) => `/api/engagements/${engagementId}/activity` as const,
    // ADR-901 Φ4.4 — transmittal: αποστολή έκδοσης δικού μου αρχείου · απόσυρση.
    CONTRIBUTIONS: (engagementId: string) => `/api/engagements/${engagementId}/contributions` as const,
    CONTRIBUTION_WITHDRAW: (engagementId: string, contributionId: string) =>
      `/api/engagements/${engagementId}/contributions/${contributionId}/withdraw` as const,
    // ADR-901 Φ4.5 — «Στείλε τη νέα έκδοση στους ίδιους» (ο server διαλέγει την κεφαλή της στοίβας) · «Ζήτησε έγγραφο».
    CONTRIBUTION_REISSUE: (engagementId: string, contributionId: string) =>
      `/api/engagements/${engagementId}/contributions/${contributionId}/reissue` as const,
    DOCUMENT_REQUESTS: (engagementId: string) => `/api/engagements/${engagementId}/document-requests` as const,
    // ADR-915 §45.20 Φ6γ — ο μηχανικός ζητά νέα ημερομηνία παράδοσης (το γραφείο απαντά).
    ISSUANCE_DELIVERY_CHANGE: (engagementId: string) => `/api/engagements/${engagementId}/issuance/delivery-change` as const,
    // ADR-943 Φ5α — ο μηχανικός δηλώνει «έγινε η αυτοψία» (ανοίγει το παράθυρο αντίρρησης της προκαταβολής).
    ISSUANCE_START_WORK: (engagementId: string) => `/api/engagements/${engagementId}/issuance/start-work` as const,
    // ADR-943 Φ5δ — ο μηχανικός καταγράφει τον ΜΑΡΚ του παραστατικού της προκαταβολής.
    ISSUANCE_ADVANCE_RECEIPT: (engagementId: string) => `/api/engagements/${engagementId}/issuance/advance-receipt` as const,
    // ADR-901 Φ3 — η εξαργύρωση πρόσκλησης με email (ο επαγγελματίας, από `/case-invite/[token]`).
    INVITATION_REDEEM: '/api/engagement-invitations/redeem',
  },

  // ── Παράδοση φακέλου στον αγοραστή (ADR-916 Φ-Β) ──────────────────────
  PROPERTY_HANDOVER_INVITATIONS: {
    // Η αποδοχή/άρνηση από `/handover-invite/[token]` — token σε σώμα, ποτέ σε URL.
    REDEEM: '/api/property-handover-invitations/redeem',
  },
  // ADR-916 Φ-Γ2 Σ6 — η δημόσια πόρτα επαλήθευσης: `GET` με το sha256 του PDF (ποτέ τα bytes) ως `?sha256=`.
  HANDOVER_PROTOCOLS: {
    VERIFICATION: (protocolId: string) => `/api/handover-protocols/${encodeURIComponent(protocolId)}/verification` as const,
  },

  // ── Sales ─────────────────────────────────────────────────────────────
  SALES: {
    ACCOUNTING_EVENT: (propertyId: string) => `/api/sales/${propertyId}/accounting-event` as const,
    APPURTENANCE_SYNC: (propertyId: string) => `/api/sales/${propertyId}/appurtenance-sync` as const,
  },

  // ── Files & Floorplans ────────────────────────────────────────────────
  FILES: {
    CLASSIFY: '/api/files/classify',
    /** Η **διαβάθμιση** (public · internal · confidential) — ΟΧΙ η ταξινόμηση AI του `CLASSIFY` (ADR-845 §7.17). */
    CLASSIFICATION: '/api/files/classification',
    /** Κάδος / επαναφορά **εταιρικών** αρχείων — πράξη διακομιστή (ADR-845 §7.17 Α2). */
    TRASH: '/api/files/trash',
    BATCH_DOWNLOAD: '/api/files/batch-download',
    ARCHIVE: '/api/files/archive',
    PROPAGATE_ENTITY_RENAME: '/api/files/propagate-entity-rename',
    /** ADR-950 §4.5 — μόνιμη «Αγνόηση» / αναίρεση διαφοράς εγγράφου ↔ επαφής (ο ΕΝΑΣ γραφέας είναι ο διακομιστής). */
    EVIDENCE_DISMISSALS: (fileId: string) => `/api/files/${encodeURIComponent(fileId)}/evidence-dismissals` as const,
    /** ADR-950 §10 — διόρθωση ανάγνωσης (ο άνθρωπος διαβάζει ο ίδιος τη γραμμή). */
    EVIDENCE_CORRECTIONS: (fileId: string) => `/api/files/${encodeURIComponent(fileId)}/evidence-corrections` as const,
  },
  DOWNLOAD: '/api/download',
  /**
   * Ο auth-gated proxy αντικειμένων Storage — **πρόθεμα**, όχι πλήρες URL.
   *
   * 🔑 Το literal ζούσε **μόνο** μέσα στο `buildProxyUrl`
   * (`services/storage-admin/public-upload.service.ts`), δηλαδή ο **παραγωγός** το
   * ήξερε και κανένας **αναγνώστης** δεν μπορούσε να το ζητήσει. Το Β8 χρειάστηκε
   * να το **αναγνωρίσει** (`lib/storage/storage-object-url`), οπότε μετακόμισε εδώ:
   * ένα literal, δύο αναγνώστες — μετονομασία της διαδρομής σπάει τη μεταγλώττιση
   * και στις δύο πλευρές (ADR-862 Φ0 Β8).
   */
  STORAGE_FILE: '/api/storage/file',
  FLOORPLANS: {
    PROCESS: '/api/floorplans/process',
    SCENE: (fileId: string) => `/api/floorplans/scene?fileId=${fileId}` as const,
  },

  // ── Accounting (subapp) ───────────────────────────────────────────────
  ACCOUNTING: {
    INVOICES: {
      LIST: '/api/accounting/invoices',
      // ADR-ACC-010 §2.1.1 — κάρτες σύνοψης πάνω σε ΟΛΗ την εμβέλεια των φίλτρων της λίστας (ίδιες παράμετροι με το LIST)
      SUMMARY: '/api/accounting/invoices/summary',
      BY_ID: (id: string) => `/api/accounting/invoices/${id}` as const,
      SEND_EMAIL: (id: string) => `/api/accounting/invoices/${id}/send-email` as const,
    },
    JOURNAL: '/api/accounting/journal',
    // ADR-ACC-010 §2.1.1 — κάρτες σύνοψης πάνω σε ΟΛΗ την εμβέλεια των φίλτρων της λίστας (ίδιες παράμετροι)
    JOURNAL_SUMMARY: '/api/accounting/journal/summary',
    // ADR-ACC-010 §2.1.1 Φ8 — ο ΕΝΑΣ αντιλογισμός (storno) εγγραφής· διαγραφή εγγραφής δεν υπάρχει
    JOURNAL_REVERSAL: (id: string) => `/api/accounting/journal/${id}/reversal` as const,
    VAT: { SUMMARY: '/api/accounting/vat/summary' },
    TAX: {
      ESTIMATE: '/api/accounting/tax/estimate',
      DASHBOARD: '/api/accounting/tax/dashboard',
    },
    BANK: {
      TRANSACTIONS: '/api/accounting/bank/transactions',
      TRANSACTIONS_SUMMARY: '/api/accounting/bank/transactions/summary',
      IMPORT: '/api/accounting/bank/import',
      CANDIDATES: '/api/accounting/bank/candidates',
      MATCH: '/api/accounting/bank/match',
      MATCH_BATCH: '/api/accounting/bank/match-batch',
      RECONCILE: '/api/accounting/bank/reconcile',
    },
    REPORTS: '/api/accounting/reports',
    DOCUMENTS: {
      LIST: '/api/accounting/documents',
      BY_ID: (id: string) => `/api/accounting/documents/${id}` as const,
      /** ADR-917 Φ4 — the document's cost allocation (project + cost code) and its proposal from a PO */
      COST_ALLOCATIONS: (id: string) => `/api/accounting/documents/${encodeURIComponent(id)}/cost-allocations` as const,
    },
    SETUP: {
      BASE: '/api/accounting/setup',
      PRESETS: '/api/accounting/setup/presets',
    },
    CATEGORIES: {
      LIST: '/api/accounting/categories',
      BY_ID: (id: string) => `/api/accounting/categories/${id}` as const,
    },
    // ADR-ACC-008 §2 · ADR-ACC-018 §15 — λογαριασμοί ΤΗΣ εταιρείας (συμφωνία τράπεζας + οδηγίες πληρωμής τιμολογίων)
    BANK_ACCOUNTS: {
      LIST: '/api/accounting/bank-accounts',
      BY_ID: (id: string) => `/api/accounting/bank-accounts/${encodeURIComponent(id)}` as const,
      REACTIVATE: (id: string) => `/api/accounting/bank-accounts/${encodeURIComponent(id)}/reactivate` as const,
      // ADR-963 §4.5.1 — GET προεπισκόπηση · POST διαγραφή (οριστική ή αρχειοθέτηση)
      REMOVAL: (id: string) => `/api/accounting/bank-accounts/${encodeURIComponent(id)}/removal` as const,
      // ADR-963 §4.10 — POST ανέβασμα (multipart) · DELETE απόσυρση βεβαίωσης τράπεζας
      ATTESTATION: (id: string) => `/api/accounting/bank-accounts/${encodeURIComponent(id)}/attestation` as const,
      // ADR-963 §4.10 — GET βραχύβιος υπογεγραμμένος σύνδεσμος της βεβαίωσης (με ίχνος ανοίγματος)
      ATTESTATION_URL: (id: string) => `/api/accounting/bank-accounts/${encodeURIComponent(id)}/attestation/url` as const,
    },
    APY_CERTIFICATES: {
      LIST: '/api/accounting/apy-certificates',
      // ADR-ACC-020 — προεπισκόπηση υπολογισμού (GET · ?customerId&fiscalYear)· το POST του LIST τρέχει τον ίδιο υπολογισμό
      DRAFT: '/api/accounting/apy-certificates/draft',
      BY_ID: (id: string) => `/api/accounting/apy-certificates/${id}` as const,
      SEND_EMAIL: (id: string) => `/api/accounting/apy-certificates/${id}/send-email` as const,
    },
    FIXED_ASSETS: '/api/accounting/assets',
    FIXED_ASSETS_SUMMARY: '/api/accounting/assets/summary',
    // ADR-ACC-010 §2.1.1 Φ5 — αποσβέσεις χρήσης: GET προεπισκόπηση · POST καταχώριση · POST αναίρεση
    DEPRECIATION_RUN: '/api/accounting/assets/depreciation-run',
    DEPRECIATION_REVERSAL: '/api/accounting/assets/depreciation-run/reversal',
    EFKA: { SUMMARY: '/api/accounting/efka/summary' },
    // ADR-ACC-010 §2.1.1 Φ9-Β — λογιστικές χρήσεις: GET λίστα · POST άνοιγμα χρήσης · PATCH κλείσιμο/κλείδωμα/επαναφορά
    FISCAL_PERIODS: {
      LIST: '/api/accounting/fiscal-periods',
      BY_ID: (periodId: string) => `/api/accounting/fiscal-periods/${encodeURIComponent(periodId)}` as const,
    },
  },

  // ── Messages & Conversations ──────────────────────────────────────────
  MESSAGES: {
    PIN: '/api/messages/pin',
    EDIT: '/api/messages/edit',
    DELETE: '/api/messages/delete',
    REACTIONS: (messageId: string) => `/api/messages/${messageId}/reactions` as const,
  },
  CONVERSATIONS: {
    LIST: '/api/conversations',
    MESSAGES: (conversationId: string) => `/api/conversations/${conversationId}/messages` as const,
    SEND: (conversationId: string) => `/api/conversations/${conversationId}/send` as const,
  },
  /**
   * ADR-867 — **μηνύματα ανάμεσα σε συνεργάτες** (χώρος ↔ χώρος). ⚠️ ΞΕΧΩΡΙΣΤΑ από τα `MESSAGES` /
   * `CONVERSATIONS` του omnichannel (ADR-029): άλλο μοντέλο ορατότητας, άλλη πόρτα (`withNetworkDoor`).
   */
  NETWORK: {
    THREADS: '/api/network/threads',
    /** ADR-867 Β9γ — τα **συμφραζόμενα** μιας συνομιλίας (πλευρά · ομάδα · αντικείμενο). */
    THREAD: (threadId: string) => `/api/network/threads/${threadId}` as const,
    AWAY: '/api/network/away',
    MESSAGES: (threadId: string) => `/api/network/threads/${threadId}/messages` as const,
    MESSAGE: (threadId: string, messageId: string) =>
      `/api/network/threads/${threadId}/messages/${messageId}` as const,
    RETRACTION: (threadId: string, messageId: string) =>
      `/api/network/threads/${threadId}/messages/${messageId}/retraction` as const,
    READ: (threadId: string) => `/api/network/threads/${threadId}/read` as const,
    MUTE: (threadId: string) => `/api/network/threads/${threadId}/mute` as const,
    FOLLOW: (threadId: string) => `/api/network/threads/${threadId}/follow` as const,
    PRESENCE: (threadId: string) => `/api/network/threads/${threadId}/presence` as const,
    PEOPLE: (threadId: string) => `/api/network/threads/${threadId}/people` as const,
    ACT_TEAM: (teamId: string) => `/api/network/act-teams/${teamId}` as const,
  },

  // ── Notifications ─────────────────────────────────────────────────────
  NOTIFICATIONS: {
    LIST: '/api/notifications',
    DISPATCH: '/api/notifications/dispatch',
    ERROR_REPORT: '/api/notifications/error-report',
    READ: '/api/notifications/read',
    // ⛔ `PREFERENCES` ΑΦΑΙΡΕΘΗΚΕ (2026-09-21): αποθήκη-φάντασμα. Η ζώνη/γλώσσα του ανθρώπου
    //    ζει στο `user_notification_settings/{uid}` (→ `hooks/useUserTimeZone`).
    PROFESSIONAL_ASSIGNED: '/api/notifications/professional-assigned',
  },

  // ── Financial Intelligence ────────────────────────────────────────────
  FINANCIAL_INTELLIGENCE: {
    PORTFOLIO: '/api/financial-intelligence/portfolio',
    DEBT_MATURITY: '/api/financial-intelligence/debt-maturity',
    BUDGET_VARIANCE: '/api/financial-intelligence/budget-variance',
    QUERY: '/api/financial-intelligence/query',
  },
  ECB: {
    FORWARD_RATES: '/api/ecb/forward-rates',
  },

  // ── Interest Calculator ───────────────────────────────────────────────
  EURIBOR: {
    RATES: '/api/euribor/rates',
    REFRESH: '/api/euribor/refresh',
  },
  SETTINGS: {
    BANK_SPREADS: '/api/settings/bank-spreads',
  },
  CALCULATOR: {
    COST: '/api/calculator/cost',
  },

  // ── Attendance ────────────────────────────────────────────────────────
  ATTENDANCE: {
    QR_GENERATE: '/api/attendance/qr/generate',
    QR_VALIDATE: '/api/attendance/qr/validate',
    CHECK_IN: '/api/attendance/check-in',
    GEOFENCE: '/api/attendance/geofence',
  },
  IKA: {
    ATTENDANCE_EVENTS: '/api/ika/attendance-events',
    EMPLOYMENT_RECORDS: '/api/ika/employment-records',
    EMPLOYMENT_RECORD_APD_STATUS: (recordId: string) => `/api/ika/employment-records/${recordId}/apd-status` as const,
    EFKA_DECLARATION: (projectId: string) => `/api/projects/${projectId}/efka-declaration` as const,
    WORKER_INSURANCE_CLASS: (contactId: string) => `/api/ika/workers/${contactId}/insurance-class` as const,
    /** ADR-307: impact preview before saving global ΕΦΚΑ labor compliance config */
    LABOR_COMPLIANCE_SAVE_PREVIEW: '/api/ika/labor-compliance-save-preview',
  },

  // ── Communications ────────────────────────────────────────────────────
  COMMUNICATIONS: {
    EMAIL: '/api/communications/email',
    EMAIL_PROPERTY_SHARE: '/api/communications/email/property-share/',
    SHARE_TO_CHANNEL: '/api/communications/share-to-channel',
  },

  // ── Voice & Calendar ──────────────────────────────────────────────────
  VOICE: {
    TRANSCRIBE: '/api/voice/transcribe',
    COMMAND: '/api/voice/command',
    POLISH: '/api/voice/polish',
  },
  CALENDAR: {
    PARSE_EVENT: '/api/calendar/parse-event',
  },

  // ── Relationships ─────────────────────────────────────────────────────
  RELATIONSHIPS: {
    CREATE: '/api/relationships/create',
    REMOVE: '/api/relationships/remove',
    HIERARCHY: '/api/relationships/hierarchy',
    CHILDREN: '/api/relationships/children',
    PARENT: '/api/relationships/parent',
    VALIDATE_INTEGRITY: '/api/relationships/validate-integrity',
    CASCADE_DELETE: '/api/relationships/cascade-delete',
    AUDIT_TRAIL: '/api/relationships/audit-trail',
  },

  // ── Projects ───────────────────────────────────────────────────────────
  PROJECTS_BOOTSTRAP: {
    BOOTSTRAP: '/api/projects/bootstrap',
  },
  AUDIT_TRAIL: {
    RECORD: '/api/audit-trail/record',
    BY_ENTITY: (entityType: string, entityId: string) => `/api/audit-trail/${entityType}/${entityId}` as const,
    GLOBAL: '/api/audit-trail/global',
  },

  // ── Org Structure (ADR-326) ───────────────────────────────────────────
  ORG_STRUCTURE: '/api/org-structure',

  // ── Λογότυπο του χώρου (ADR-ACC-018 §17) ─────────────────────────────
  COMPANY_BRAND_LOGO: '/api/companies/brand-logo',
  /** Ιστορικό εκδόσεων + «Επαναφορά» (ADR-951 §4.4). */
  COMPANY_BRAND_LOGO_VERSIONS: '/api/companies/brand-logo/versions',

  // ── Η επαφή του χώρου (ADR-951) ──────────────────────────────────────
  COMPANY_SELF_CONTACT: '/api/companies/self-contact',
  /** Προεπισκόπηση «τρέχον λογότυπο ↔ εικόνα της επαφής» πριν τη σύνδεση (ADR-951 §4.4). */
  COMPANY_SELF_CONTACT_LOGO_PREVIEW: '/api/companies/self-contact/logo-preview',
  /** Η ταυτότητα της επιχείρησης άλλαξε στην επαφή — ανανέωση όσων παράγονται από αυτήν (ADR-964). */
  COMPANY_SELF_CONTACT_IDENTITY_CHANGED: '/api/companies/self-contact/identity-changed',
  /** Ποια επαφή είναι ο χώρος + το λογότυπο που δείχνει — για κάθε οθόνη επαφών (ADR-951 §4.8). */
  COMPANY_IDENTITY: '/api/companies/identity',
  /**
   * **Δημόσια, αμετάβλητη** διεύθυνση μιας έκδοσης λογοτύπου (ADR-951 §4.11) — βιτρίνα web, email, κάθε ανώνυμος.
   * Αδιαφανές κλειδί `fileId` (πρότυπο Stripe file links): το id του χώρου δεν φαίνεται ποτέ. Συναρμολογείται
   * **μόνο** από το `lib/company/brand-logo-public-url`.
   */
  PUBLIC_BRAND_LOGO: (fileId: string) => `/api/public/brand-logo/${encodeURIComponent(fileId)}` as const,

  // ── Επεξεργασία AI ανά εταιρεία (ADR-929 Δ15 #1) ─────────────────────
  AI_PROCESSING_SETTINGS: '/api/settings/ai-processing',

  // ── Misc ──────────────────────────────────────────────────────────────
  UPLOAD: { PHOTO: '/api/upload/photo' },
  SEARCH: '/api/search',
  ENTERPRISE_IDS: { MIGRATE: '/api/enterprise-ids/migrate' },
  NAVIGATION: { COMPANY: '/api/navigation/company' },
  ENTITY_CODE: { SUGGEST: '/api/entity-code/suggest' },
  DELETION_GUARD: {
    CHECK: (entityType: string, entityId: string) => `/api/deletion-guard/${entityType}/${entityId}` as const,
  },
  LINK_REMOVAL_GUARD: {
    CHECK: (linkId: string) => `/api/link-removal-guard/${linkId}` as const,
  },
  GEOCODING: '/api/geocoding',
  DXF_AI: { COMMAND: '/api/dxf-ai/command', MATCH: '/api/dxf-ai/match' },

  // ── Entity Activity (generic) ─────────────────────────────────────────
  ENTITY_ACTIVITY: (entityType: string, entityId: string) => {
    const plural = entityType.endsWith('y')
      ? `${entityType.slice(0, -1)}ies`
      : `${entityType}s`;
    return `/api/${plural}/${entityId}/activity` as const;
  },
} as const;

// ============================================================================
// AUTH EVENTS (SSoT)
// ============================================================================

/**
 * Centralized auth-related browser events.
 */
export const AUTH_EVENTS = {
  /** Request a server session cookie refresh */
  REFRESH_SESSION: 'auth:refresh-session',
} as const;

// ============================================================================
// UI CONSTANTS
// ============================================================================

/**
 * 🏢 ENTERPRISE: Radix Select "Clear" Value
 * @enterprise Used for "no selection" / "clear selection" options in Radix Select
 *
 * CRITICAL: Radix Select FORBIDS <SelectItem value="" />
 * The Select component can have value="" to show placeholder,
 * but SelectItem MUST have a non-empty value.
 *
 * Pattern:
 * 1. <SelectItem value={SELECT_CLEAR_VALUE}>No selection</SelectItem>
 * 2. In onValueChange: if (value === SELECT_CLEAR_VALUE) setDraft(undefined)
 * 3. In Save: never persist SELECT_CLEAR_VALUE - convert to null/undefined
 *
 * @see https://www.radix-ui.com/primitives/docs/components/select
 */
export const SELECT_CLEAR_VALUE = '__clear__' as const;

/**
 * Helper to check if a value is the clear sentinel
 * @param value - Value to check
 * @returns true if value is the clear sentinel
 */
export function isSelectClearValue(value: string | undefined | null): value is typeof SELECT_CLEAR_VALUE {
  return value === SELECT_CLEAR_VALUE;
}

/**
 * The STORED value of a select when its options do NOT offer it, else `null` (empty = no value).
 * Radix renders an empty trigger for a value with no matching `SelectItem` — the human sees
 * «nothing» while a value is stored, and may replace it unknowingly. Every caller answers this
 * ONE question here and then decides only HOW to label the extra option (ADR-372 §8.5 b1:
 * root labels · ADR-948 §8: the raw value). Never an empty trigger, never a silent rewrite.
 */
export function storedValueOutsideOptions(
  options: ReadonlyArray<{ value: string }> | undefined,
  stored: string | undefined,
): string | null {
  if (!stored) return null;
  return options?.some((option) => option.value === stored) ? null : stored;
}

/**
 * Conversation preview length for lastMessage.content
 * @enterprise Used in conversation list views
 */
export const CONVERSATION_PREVIEW_LENGTH = 100;

// ============================================================================
// INBOX UI CONSTANTS - EPIC Δ
// ============================================================================

/**
 * Inbox polling intervals
 * @enterprise Near-realtime updates without WebSocket
 */
export const INBOX_POLL_MS = 15000; // 15 seconds for inbox list
export const THREAD_POLL_MS = 5000; // 5 seconds for active thread

/**
 * Inbox pagination defaults
 * @enterprise Optimized for performance
 */
export const INBOX_PAGE_SIZE = 20;
export const MESSAGES_PAGE_SIZE = 50;

/**
 * UI display limits
 * @enterprise Consistent truncation across components
 */
export const MESSAGE_PREVIEW_LENGTH = 120;

// ============================================================================
// MULTI-LEVEL PROPERTY DETECTION (ADR-236)
// ============================================================================

/**
 * 🏢 ENTERPRISE: Property types that can span multiple floors
 * SSoT for multi-level detection — includes both canonical English
 * codes and legacy Greek values for backward compatibility.
 *
 * @since ADR-236 — Multi-Level Property Management
 */
export const MULTI_LEVEL_CAPABLE_TYPES: ReadonlySet<string> = new Set([
  // Canonical English codes
  'maisonette',       // Μεζονέτα
  'penthouse',        // Ρετιρέ
  'loft',             // Loft
  'shop',             // Κατάστημα
  'hall',             // Αίθουσα
  'detached_house',   // Μονοκατοικία
  'villa',            // Βίλα
  // Legacy Greek values (backward compat)
  'Μεζονέτα',
  'Κατάστημα',
]);

/**
 * Types that are ALWAYS multi-level (≥2 levels required by definition).
 * When user selects one of these, system auto-creates 2 levels.
 */
export const ALWAYS_MULTI_LEVEL_TYPES: ReadonlySet<string> = new Set([
  'maisonette', 'penthouse', 'loft',
]);

/**
 * Types that CAN be multi-level but user must confirm.
 * System asks "does this unit span multiple floors?" before creating levels.
 */
export const OPTIONALLY_MULTI_LEVEL_TYPES: ReadonlySet<string> = new Set([
  'shop', 'hall',
]);

/**
 * Check if a property type supports multi-level floors.
 * @param type — PropertyType value (canonical or legacy)
 */
export function isMultiLevelCapableType(type: string | undefined | null): boolean {
  if (!type) return false;
  return MULTI_LEVEL_CAPABLE_TYPES.has(type);
}

/** Check if a property type is ALWAYS multi-level (auto-create levels). */
export function isAlwaysMultiLevelType(type: string | undefined | null): boolean {
  if (!type) return false;
  return ALWAYS_MULTI_LEVEL_TYPES.has(type);
}

/** Check if a property type is OPTIONALLY multi-level (ask user). */
export function isOptionallyMultiLevelType(type: string | undefined | null): boolean {
  if (!type) return false;
  return OPTIONALLY_MULTI_LEVEL_TYPES.has(type);
}

// ============================================================================
// PARKING/STORAGE ALLOCATION METADATA SCHEMA
// ============================================================================

/**
 * 🏢 ENTERPRISE: Parking/Storage Allocation Metadata Schema
 * Used with Associations system for linking parking/storage to units
 *
 * @enterprise Phase 2 - Uses existing Associations system (ADR-032)
 * @created 2026-01-23
 *
 * IMPORTANT: LinkedSpace interface remains as VIEW/DTO only
 * Actual persistence is through Associations with this metadata schema
 */

/**
 * Inclusion types for parking/storage allocations
 */
export const SPACE_INCLUSION_TYPES = {
  /** Included with unit sale/rent */
  INCLUDED: 'included',
  /** Available as optional purchase/rent */
  OPTIONAL: 'optional',
  /** Separately rented */
  RENTED: 'rented',
} as const;

export type SpaceInclusionType = typeof SPACE_INCLUSION_TYPES[keyof typeof SPACE_INCLUSION_TYPES];

/**
 * Space types for allocations
 */
export const ALLOCATION_SPACE_TYPES = {
  PARKING: 'parking',
  STORAGE: 'storage',
} as const;

export type AllocationSpaceType = typeof ALLOCATION_SPACE_TYPES[keyof typeof ALLOCATION_SPACE_TYPES];

/**
 * Metadata schema for parking/storage allocations
 * Used in ContactLink.metadata when linking spaces to units
 */
export interface ParkingStorageAllocationMetadata {
  /** Type of space being allocated */
  spaceType: AllocationSpaceType;

  /** How many spaces allocated */
  quantity: number;

  /** How the space is included with the unit */
  inclusion: SpaceInclusionType;

  /** Human-readable allocation code (e.g., "P-101", "S-42") */
  allocationCode?: string;

  /** Additional notes about the allocation */
  allocationNotes?: string;
}

/**
 * Standard reason codes for parking/storage allocations
 * @enterprise NO hardcoded labels - use i18n keys in UI
 */
export const ALLOCATION_REASONS = {
  STANDARD: 'standard',
  UPGRADE: 'upgrade',
  TEMPORARY: 'temporary',
  EXCHANGE: 'exchange',
} as const;

export type AllocationReasonCode = typeof ALLOCATION_REASONS[keyof typeof ALLOCATION_REASONS];
