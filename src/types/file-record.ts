/**
 * =============================================================================
 * FILE RECORD - ENTERPRISE CANONICAL CONTRACT
 * =============================================================================
 *
 * 🏢 ENTERPRISE: Firestore document contract for the `files` collection.
 * This is the Source of Truth for file metadata - Storage holds binaries only.
 *
 * @module types/file-record
 * @enterprise ADR-709 - Immutable Storage Path · ADR-895 - File data residency (per-record placement)
 *   (το παλιό tag «ADR-031 Canonical File Storage» ήταν μπαγιάτικο: το ADR-031 είναι Undo/Redo)
 * @see local_ΔΙΚΑΙΩΜΑΤΑ.txt - Enterprise File Storage Architecture
 *
 * Architecture:
 * - Firebase Storage = binary files (IDs-only paths), in the bucket named by `storagePlacement`
 * - Firestore `files` = metadata, relationships, display names
 */

import type { FileStoragePlacement } from '@/lib/files/file-storage-placement';
import type { ImageColour } from '@/lib/images/image-colour';
import type { ImageDimensions } from '@/lib/images/image-dimensions';
import type { ImageFocalPoint } from '@/lib/images/image-focal-point';
import type { VideoFacts } from '@/lib/media/video-facts';
import type { PublishRaster } from '@/services/floorplans/publish-raster';
import type { FileMeasurementScale } from '@/lib/files/measurement-scale';
import type { CatalogRenditions } from '@/subapps/catalog/renditions/catalog-renditions';
import type { DocumentFacts } from '@/lib/document-validity/document-facts';
import type { ConfirmedPlotOutline } from '@/lib/terrain/plot-outline/plot-outline-confirmation';
import type { FileHandoverOrigin, FileHandoverProtocolOf } from '@/lib/property-handover/file-handover-origin';
import type { FileHandoverDecision } from '@/lib/property-handover/file-handover-decision';
import type {
  EntityType,
  FileDomain,
  FileCategory,
  FileClassification,
  FileStatus,
  FileLifecycleState,
  HoldType,
} from '@/config/domain-constants';
import type { DocumentClassifyAnalysis } from '@/schemas/ai-analysis';
import type { EvidenceDismissReason, EvidenceFieldKey, EvidenceRowKey } from '@/config/contact-document-evidence';

/**
 * ADR-950 §4.5 — μία «Αγνόηση» διαφοράς «έγγραφο ↔ επαφή» (σχήμα ADR-759 `FieldReconciliation` + αιτία).
 * Ισχύει **μόνο** όσο η κανονικοποιημένη τιμή του εγγράφου είναι ίδια με το `documentValueAtDecision`.
 */
export interface EvidenceDismissal {
  readonly row: EvidenceRowKey;
  /** Η κανονικοποιημένη τιμή του εγγράφου τη στιγμή της απόφασης (`evidenceValueKey`). */
  readonly documentValueAtDecision: string;
  readonly reason: EvidenceDismissReason;
  /** uid εκείνου που αποφάσισε. */
  readonly decidedBy: string;
  /** ISO. */
  readonly decidedAt: string;
}
/**
 * ADR-950 §10 — **διόρθωση ανάγνωσης**: ο άνθρωπος διάβασε ο ίδιος το έγγραφο για **μία** γραμμή του πίνακα. Είναι
 * δεύτερη ανάγνωση του εγγράφου, **όχι** εγγραφή στην επαφή· η ανάγνωση της μηχανής μένει ανέγγιχτη στο `ingestion`.
 */
export interface EvidenceCorrection {
  readonly row: EvidenceRowKey;
  /** Ό,τι είπε ο άνθρωπος, ανά πεδίο της γραμμής (διεύθυνση = έως 4 μέρη · μητρώο = αριθμός + εκδότης). */
  readonly values: Readonly<Partial<Record<EvidenceFieldKey, string>>>;
  /** Ό,τι είχε διαβάσει η **μηχανή** τη στιγμή της διόρθωσης (`machineReadingSignature`) — άλλαξε ⇒ ξανά προς κρίση. */
  readonly machineReadingAtCorrection: string;
  /** uid εκείνου που διόρθωσε. */
  readonly correctedBy: string;
  /** ISO. */
  readonly correctedAt: string;
}
import type {
  DisciplineCode,
  DocumentSeries,
  CdeReadReach,
  CdeState,
  SuitabilityCode,
} from '@/config/iso19650-constants';
// ADR-862 Φ0 — οι πράξεις που γεννούν την κατάσταση. Type-only ⇒ καμία εξάρτηση σε
// χρόνο εκτέλεσης, άρα ο αμοιβαίος δεσμός με το `types/container-access` (που δείχνει
// πίσω σε αυτόν τον τύπο) σβήνεται στη μεταγλώττιση — κανένας κύκλος αρχικοποίησης.
import type { ContainerActRecord } from '@/types/container-access';
// ADR-716 Φ5 — ΜΙΑ ονοματολογία μονάδων σε όλο το έργο (SSoT: `utils/scene-units`).
// Type-only import ⇒ μηδέν runtime εξάρτηση από το subapp (το ίδιο κάνει ήδη το StepUpload).
import type { SceneUnits } from '@/subapps/dxf-viewer/utils/scene-units';
// ADR-845 Ο-25 — ΕΝΑ σχήμα για το «από ποια έκδοση σχεδίου». Type-only ⇒ μηδέν runtime
// εξάρτηση· η ΚΡΙΣΗ («ισχύει ακόμα;») ζει εκεί, όχι εδώ.
import type { ModelSourceRevision } from '@/lib/listings/model-source-revisions';
import type { FloorplanRenderRecipe } from '@/lib/listings/floorplan-render-recipe';
// ADR-866 §5.2 — ο κάτοχος του αρχείου (εταιρεία Ή άνθρωπος). Type-only.
import type { FileCustody } from '@/lib/files/file-custody';
import type { CustodyKind } from '@/lib/workspace/custody-scope';

// ============================================================================
// 🏢 ENTERPRISE: FLOORPLAN PROCESSED DATA TYPES (ADR-033)
// ============================================================================
// Cached processed data for floorplan files (DXF, PDF).
// Original files remain in Storage - this is render-ready cached data.
// Pattern: Autodesk Viewer (DWG + preview), Google Docs (file + cached render)
// ============================================================================

/**
 * 🏢 ENTERPRISE: DXF Scene Entity
 * Represents a single CAD entity (line, polyline, circle, arc, text)
 */
export interface DxfSceneEntity {
  /** Entity type (line, polyline, circle, arc, text, etc.) */
  type: string;
  /** Layer name this entity belongs to */
  layer: string;
  /** Additional entity-specific properties */
  [key: string]: unknown;
}

/**
 * 🏢 ENTERPRISE: DXF Scene Layer
 * Represents a CAD layer with visibility and color
 */
export interface DxfSceneLayer {
  /** Layer name */
  name: string;
  /** Layer color (hex or CAD color index) */
  color?: string;
  /** Layer visibility */
  visible?: boolean;
  /** AutoCAD FREEZE (group 70 bit 0) — ο ΔΕΥΤΕΡΟΣ μηχανισμός απόκρυψης· κρίση μέσω `isLayerRenderable` (ADR-922 §3.6). */
  frozen?: boolean;
}

/**
 * 🏢 ENTERPRISE: DXF Scene Bounds
 * Bounding box of the entire drawing
 */
export interface DxfSceneBounds {
  min: { x: number; y: number };
  max: { x: number; y: number };
}

/**
 * 🏢 ENTERPRISE: Parsed DXF Scene Data
 * Complete parsed representation of a DXF file
 */
export interface DxfSceneData {
  /** All entities in the drawing */
  entities: DxfSceneEntity[];
  /** Layer definitions */
  layers: Record<string, DxfSceneLayer>;
  /** Drawing bounds for viewport calculations */
  bounds?: DxfSceneBounds;
}

/**
 * 🏢 ENTERPRISE: Floorplan file type discriminator
 */
export type FloorplanFileType = 'dxf' | 'pdf';

/**
 * 🏢 ENTERPRISE: Cached Processed Data for Floorplans
 *
 * Stored in FileRecord.processedData for floorplan files.
 * Eliminates re-parsing on every view while keeping original in Storage.
 *
 * ARCHITECTURE (Enterprise Pattern - Autodesk/Bentley):
 * - Firestore: Metadata only (~1KB) - paths, timestamps, stats
 * - Storage: Processed JSON file (~100KB-5MB) - actual scene data
 * - Client: Fetches JSON on-demand from Storage
 *
 * @enterprise ADR-033 - Floorplan Processing Pipeline
 */
export interface FloorplanProcessedData {
  /** File type discriminator */
  fileType: FloorplanFileType;

  // =========================================================================
  // 🏢 ENTERPRISE: STORAGE-BASED ARCHITECTURE (V2)
  // =========================================================================
  // Scene data is stored in Storage, NOT Firestore (prevents 1MB limit issues)
  // =========================================================================

  /**
   * 🏢 ENTERPRISE: Path to processed JSON in Storage
   * The actual scene data is stored here, NOT in Firestore
   * Format: {storagePath}.processed.json
   */
  processedDataPath?: string;

  /**
   * 🏢 ENTERPRISE: Download URL for processed JSON
   * Client fetches this URL to load the scene data
   */
  processedDataUrl?: string;

  /**
   * Μέγεθος του **επεξεργασμένου** JSON σε bytes — ποτέ στο `sizeBytes` του πάνω επιπέδου, που περιγράφει το
   * πρωτότυπο του `storagePath` (ADR-899 §9 θέμα 9).
   */
  processedDataSizeBytes?: number;

  // =========================================================================
  // METADATA (stored in Firestore - small footprint)
  // =========================================================================

  /**
   * Scene statistics (for UI display without loading full scene)
   */
  sceneStats?: {
    entityCount: number;
    layerCount: number;
    parseTimeMs: number;
  };

  /**
   * Drawing bounds for viewport calculations
   * Small enough to store in Firestore
   */
  bounds?: DxfSceneBounds;

  /**
   * @deprecated V1: Scene was stored directly in Firestore (caused 1MB limit issues)
   * V2: Scene is now stored in Storage at processedDataPath
   * Kept for backward compatibility with existing records
   */
  scene?: DxfSceneData;

  /**
   * Cached PDF thumbnail/preview URL
   * Only populated when fileType === 'pdf'
   * Can be a data URL or Storage URL to rendered preview
   */
  pdfPreviewUrl?: string;

  /**
   * PDF page dimensions (for aspect ratio calculations)
   * Only populated when fileType === 'pdf'
   */
  pdfDimensions?: {
    width: number;
    height: number;
  };

  /** Timestamp when data was processed (for cache invalidation) */
  processedAt: number;

  /** Original file size before compression (bytes) */
  originalSize?: number;

  /** Processed JSON file size (bytes) */
  processedSize?: number;

  /** Encoding used to decode the DXF file */
  encoding?: string;
}

/**
 * **Μετάβαση θέσης bytes** (ADR-895 Φ4 §7.5) — από πού ήρθαν τα bytes και πότε. Ιστορικό **και** εντολή καθαρισμού:
 * όσο λείπει το `sourceCleanedAt`, στον κάδο `from` υπάρχει ακόμη αντίγραφο στο `sourcePath` που πρέπει να φύγει.
 */
export interface FilePlacementTransition {
  /** Η θέση-πηγή (π.χ. `legacy-default`). */
  readonly from: FileStoragePlacement;
  /** Το μονοπάτι της πηγής — **δικό του** πεδίο, γιατί το purge μηδενίζει το `storagePath`. */
  readonly sourcePath: string;
  /** ISO — η στιγμή του CAS· από εδώ μετρά η χάρη πριν τον καθαρισμό. */
  readonly changedAt: string;
  /** ISO — πότε σβήστηκε η πηγή. Απόν ⇒ εκκρεμεί καθαρισμός. */
  readonly sourceCleanedAt?: string;
}

// ============================================================================
// CORE FILE RECORD CONTRACT
// ============================================================================

/**
 * 🏢 ENTERPRISE: Canonical FileRecord interface for Firestore boundary
 *
 * This interface defines the contract for documents in the `files` collection.
 * All file uploads MUST create a FileRecord as the source of truth.
 *
 * @example
 * ```typescript
 * const fileRecord: FileRecord = {
 *   id: 'file_abc123',
 *   companyId: 'company_xyz',
 *   projectId: 'project_456',
 *   entityType: 'contact',
 *   entityId: 'contact_789',
 *   domain: 'admin',
 *   category: 'photos',
 *   storagePath: 'companies/xyz/projects/456/entities/contact/789/domains/admin/categories/photos/files/abc123.jpg',
 *   displayName: 'Φωτογραφία Προφίλ - Γιώργος Παπαδόπουλος',
 *   originalFilename: 'IMG_20240115_photo.jpg',
 *   ext: 'jpg',
 *   contentType: 'image/jpeg',
 *   sizeBytes: 245760,
 *   status: 'ready',
 *   createdAt: Timestamp,
 *   createdBy: 'user_abc',
 * };
 * ```
 */
export interface FileRecord {
  /** Unique file identifier (generated) */
  id: string;

  // =========================================================================
  // TENANT & SCOPE (Multi-tenant support)
  // =========================================================================

  /** Company ID for tenant isolation (optional for system files) */
  companyId?: string;

  /**
   * **Προσωπικός κάτοχος** (ADR-866 §5.2) — το αρχείο ζει στο `files_personal` και το διαβάζει
   * μόνο αυτός ο άνθρωπος. **Ακριβώς ένα** από `companyId` / `userId` (`lib/files/file-custody`).
   * ⚠️ Ο κάτοχος, **όχι** ο δράστης (`createdBy`).
   */
  userId?: string;

  /** Project ID for project-scoped files (optional) */
  projectId?: string;

  // =========================================================================
  // ENTITY RELATIONSHIP
  // =========================================================================

  /**
   * Type of entity this file belongs to
   * @see ENTITY_TYPES in domain-constants.ts
   */
  entityType: EntityType;

  /** ID of the entity this file belongs to */
  entityId: string;

  // =========================================================================
  // CLASSIFICATION
  // =========================================================================

  /**
   * Business domain (admin, construction, sales, accounting)
   * @see FILE_DOMAINS in domain-constants.ts
   */
  domain: FileDomain;

  /**
   * Content category (photos, floorplans, documents, etc.)
   * @see FILE_CATEGORIES in domain-constants.ts
   */
  category: FileCategory;

  /**
   * Sensitivity classification (public, internal, confidential)
   * Used for access control and data governance.
   * @default 'internal'
   */
  classification?: FileClassification;

  /**
   * 🏆 **ΠΟΙΟ ΠΡΑΓΜΑ ΔΗΜΟΣΙΕΥΕΙ ΑΥΤΟ ΤΟ ΑΡΧΕΙΟ** — το *tag*, όχι το αρχείο (ADR-845 Ο-27).
   *
   * 🔴 **ΤΟ ΓΕΓΟΝΟΣ** *(μετρημένο στην παραγωγή, 2026-09-09)*: δεύτερη δημοσίευση του **ίδιου**
   * ορόφου έδωσε δεύτερη κάρτα δίπλα στην πρώτη, με **ταυτόσημη λεζάντα**. Τα δύο `files`
   * έγγραφα ήταν ίδια σε **κάθε** πεδίο πλην ταυτοποιητικού, μεγέθους και στιγμής — ακόμα και
   * το `originalFilename`. Δηλαδή **κανένα πεδίο δεν απαντούσε *«είναι αυτά τα δύο το ίδιο
   * πράγμα σε δύο στιγμές, ή δύο διαφορετικά πράγματα;»***.
   *
   * ```
   * ίδια τιμή   ⇒ ΕΚΔΟΧΕΣ    ⇒ το νεότερο ΔΙΑΔΕΧΕΤΑΙ το παλιό
   * άλλη τιμή   ⇒ ΠΑΡΑΛΛΑΓΕΣ ⇒ συνυπάρχουν, με ετικέτα που τις ξεχωρίζει
   * απουσία     ⇒ ΠΟΤΕ συγχώνευση — «δεν ξέρω» δεν σημαίνει «είναι το ίδιο»
   * ```
   *
   * 🌐 Είναι το **Information Container ID** του ISO 19650 *(`Originator`·`Volume/Level`·`Role`)*
   * πάνω στον μηχανισμό *«immutable content-addressed objects + **mutable named pointers**»*
   * του OCI/Git/IPFS: το δημόσιο ράφι **είναι ήδη** registry *(κλειδί = sha256 των καθαρισμένων
   * bytes)* και ο σβήστης του **είναι ήδη** garbage collector — έλειπε **το tag**.
   * ⚠️ Το **RESO DD 1.7** *(Zillow · Idealista)* δεν έχει καθόλου διαδοχή· γι' αυτό εκείνοι
   * **διαγράφουν** και χάνουν το «σήμερα vs μετά την ανακαίνιση».
   *
   * 🔑 **ΓΕΝΙΚΟ ΠΕΔΙΟ, ΕΙΔΙΚΟΙ ΠΑΡΑΓΩΓΟΙ.** Η ερώτηση δεν αφορά μόνο τα μοντέλα — οι κατόψεις
   * την έχουν κι εκείνες *(Ο-16, που τη λύνει σήμερα **μόνο** με πράξη πελάτη)*. Η **τιμή**
   * παράγεται ανά είδος: για μοντέλα από το `modelPublicationIdentityKey`, με πρόθεμα `model/`
   * ώστε δύο είδη να μη συγκρουστούν ποτέ κατά λάθος.
   *
   * ⛔ **ΠΟΤΕ χειρόγραφη τιμή, και ΠΟΤΕ όνομα ανθρώπου μέσα της.** Δες
   * `lib/listings/model-publication-identity` για το γιατί ο **υπογράφων** αποκλείστηκε ρητά:
   * είναι το λάθος του Figma που ονομάζει το ADR-769 *(«δένει με όνομα layer, και γι' αυτό
   * σπάει»)* — μια διόρθωση τυπογραφικού θα μετέτρεπε την **εκδοχή** σε **παραλλαγή**.
   *
   * ⚠️ **Απόν σε κάθε αρχείο που δεν δημοσιεύεται**, και αυτό είναι το σωστό: η ερώτηση δεν
   * έχει νόημα για ένα τιμολόγιο.
   */
  publicationIdentity?: string;

  /**
   * 🏆 **ΑΠΟ ΠΟΙΑ ΕΚΔΟΣΗ ΣΧΕΔΙΟΥ ΠΑΡΗΧΘΗ ΑΥΤΟ** — η προέλευση, ως **αριθμός** (ADR-845 Ο-25).
   *
   * 🔴 **ΤΟ ΓΕΓΟΝΟΣ**: ο κάτοχος κοίταξε τη **δική του** αγγελία, είδε παλιό μοντέλο και
   * **χρειάστηκε να ρωτήσει άνθρωπο**. Το σύστημα ήξερε **και τους δύο** αριθμούς — το
   * `revision` της σκηνής και τη στιγμή της δημοσίευσης — και **δεν κρατούσε δεσμό**.
   *
   * ```
   * ίδιο revision   ⇒ ΙΣΧΥΕΙ    — το σχέδιο δεν έχει αποθηκευτεί ξανά από τότε
   * άλλο ή απόν     ⇒ ΜΠΑΓΙΑΤΙΚΟ
   * απουσία πεδίου  ⇒ ΔΕΝ ΞΕΡΩ  — ΠΟΤΕ «άρα ισχύει»
   * ```
   *
   * 🔴 **ΓΙΑΤΙ ΤΟ `revision` ΤΟΥ ΑΡΧΕΙΟΥ ΣΚΗΝΗΣ ΚΑΙ ΟΧΙ ΤΟ `_v` ΤΟΥ ΕΠΙΠΕΔΟΥ** *(μετρημένο
   * ζωντανά, 2026-09-09)*: στο ίδιο επίπεδο, την ίδια μέρα, `dxf_viewer_levels._v` **= 56**
   * ενώ `files[sceneFileId].revision` **= 5**. Το έγγραφο του επιπέδου **δεν έχει γεωμετρία**
   * *(name · order · visible · `bimRenderSettings`)* ⇒ **51 ψευδώς θετικά**. Το `revision` το
   * γράφει **μόνο** το `POST /api/cad-files` *(`newVersion = existingRevision + 1`)*, δηλαδή
   * **μόνο σε αποθήκευση σκηνής**. Μονότονο ⇒ **ακριβής ισότητα, ποτέ σύγκριση ρολογιών**.
   *
   * ⚠️ **Ο ΠΕΛΑΤΗΣ ΛΕΕΙ *ΠΟΙΑ*, Ο ΔΙΑΚΟΜΙΣΤΗΣ ΓΡΑΦΕΙ *ΠΟΙΟ REVISION*** — ίδια ραφή με το `at`
   * του δημόσιου σχήματος *(`timeCreated` του αντικειμένου, ποτέ ρολόι πελάτη)*. Ένα revision
   * που θα ερχόταν από τον πελάτη θα ήταν **ισχυρισμός του καλούντος**.
   *
   * ⛔ **ΔΕΝ ταξιδεύει ΠΟΤΕ στο δημόσιο έγγραφο ούτε στο GLB**: είναι ιδιωτικά `file_…`
   * αναγνωριστικά, και το `LISTING_MODEL_SOURCE_REF` τα απορρίπτει ονομαστικά *(«ιδιωτικό
   * κλειδί σε ανώνυμο επισκέπτη, για μηδενικό όφελος»)*. Ο επισκέπτης βλέπει ό,τι
   * δημοσιεύτηκε· ο **κάτοχος** μαθαίνει αν άλλαξε.
   *
   * 🔑 **Πίνακας, γιατί ένα μοντέλο εύρους `all-floors` παράγεται από ΠΟΛΛΑ σχέδια.**
   * Για `active-floor` έχει **ένα** στοιχείο — και αυτό είναι πληροφορία, όχι ειδική περίπτωση.
   */
  sourceRevisions?: readonly ModelSourceRevision[];

  /**
   * **Πώς αποδόθηκε αυτή η εικόνα από το σχέδιο** (ADR-909 Α6) — μόνο στην **παραγόμενη** κάτοψη.
   *
   * 🔑 Προφίλ ορατότητας με έκδοση, κάδρο σε συντεταγμένες σχεδίου, διαστάσεις, ύφος. Το γράφει
   * **μόνο** η πόρτα `POST /api/properties/{id}/floorplan`, στο ίδιο `set()` με τη γέννηση.
   * Απουσία = «δεν παρήχθη από το σχέδιο» — ποτέ «άγνωστη συνταγή».
   */
  renderRecipe?: FloorplanRenderRecipe;

  // =========================================================================
  // STORAGE REFERENCE
  // =========================================================================

  /**
   * Full path in Firebase Storage (IDs only, no Greek names)
   * Generated by buildStoragePath()
   */
  storagePath: string;

  /**
   * **Σε ποιον κάδο ζουν τα bytes** (ADR-895 Α1). Απόν ⇒ `legacy-default` (κανονικός κάδος).
   * Γράφεται στη γέννηση, αλλάζει ΜΟΝΟ με CAS της μετάβασης. Διαβάζεται ΜΟΝΟ μέσω
   * `server/files/file-record-bucket` (`fileRecordBucket(record)`) — ποτέ `getAdminBucket()` για bytes αρχείου.
   */
  storagePlacement?: FileStoragePlacement;

  /**
   * **Η τελευταία μετάβαση θέσης** (ADR-895 Φ4 §7.5) — γράφεται στο ΙΔΙΟ CAS με το `storagePlacement`.
   * Είναι ο **δείκτης καθαρισμού** της πηγής και επιβιώνει του purge/GDPR (που μηδενίζει `storagePath`):
   * χωρίς αυτόν, αντίγραφο στον παλιό κάδο θα έμενε για πάντα χωρίς κανέναν να το δείχνει.
   */
  placementTransition?: FilePlacementTransition;

  /**
   * **Διαστάσεις της εικόνας όπως τη βλέπει ο θεατής** — μετά τον προσανατολισμό EXIF (ADR-899 §3.7). Μόνο raster
   * εικόνες. Ο ΕΝΑΣ γραφέας: ο storage-finalize trigger (`functions/storage/image-dimensions-onfinalize`, Admin SDK)·
   * ο client **δεν** το γράφει (`firestore.rules`). Απόν ⇒ «δεν μετρήθηκε» — διαβάζεται **μόνο** μέσω
   * `imageDimensionsOf` (`lib/images/image-dimensions`), ποτέ επινοημένη αναλογία.
   */
  imageDimensions?: ImageDimensions;

  /**
   * 🎨 **Το χρώμα της εικόνας όπως το δηλώνει το αρχείο** — χρωματικός τύπος (RGB/CMYK/γκρι), κανάλια, διαφάνεια, bit,
   * δηλωμένη πυκνότητα (ppi) και όνομα του ενσωματωμένου προφίλ ICC (ADR-923 §5.10.3). Από την **ίδια** ανάγνωση με το
   * `imageDimensions` και τον ίδιο γραφέα (finalize trigger · συμπλήρωση)· ο client **δεν** το γράφει (`measuredKeys()`).
   * ⚠️ Η πυκνότητα είναι **δήλωση**, όχι ποιότητα: αν αρκεί για εκτύπωση το κρίνει η έκδοση, στο τυπωμένο μέγεθος (Δ10).
   */
  imageColour?: ImageColour;

  /**
   * 🎯 **Το αυτόματο σημείο εστίασης της εικόνας** — γεγονός του **asset**, όχι της χρήσης (ADR-957 §3.25 Β4 · ADR-880 §4.2
   * ανατροπή). Από τον **ίδιο** γραφέα και την ίδια ανάγνωση με το `imageDimensions` (finalize trigger · συμπλήρωση), με
   * τον κινητήρα `lib/images/image-focal-point`· ο client **δεν** το γράφει (`measuredKeys()`).
   * Τρεις καταστάσεις: **απόν** = δεν ρωτήθηκε · **`null`** = ρωτήθηκε, κανένα σήμα · σημείο ∈ [0,1]². Είναι **πρόταση**:
   * η ανθρώπινη δήλωση της χρήσης (π.χ. `CompanyPhoto.focalPoint`) υπερισχύει πάντα (`resolvePhotoFocalPoint`).
   * Διαβάζεται **μόνο** μέσω `readPhotoFocalPoint` (`lib/listings/photo-focal-point`).
   */
  imageFocalPoint?: ImageFocalPoint | null;

  /**
   * 🎬 **Τι είναι το βίντεο** — codec (οικογένεια) · διάρκεια σε **δευτερόλεπτα** · διαστάσεις όπως προβάλλονται · fast start
   * (ADR-957 §3.9 Φ3 Β2). Μόνο ISO-BMFF (`video/mp4` · `video/quicktime`)· WebM/MKV μένουν απόντα. Ο **ίδιος** γραφέας
   * με το `imageDimensions` (finalize trigger · συμπλήρωση), μέσω του `describeMp4` — **περιγραφή, όχι αποδοχή**: ένα VP9
   * καταγράφεται ως `vp9`. Ο client **δεν** το γράφει (`measuredKeys()`). Το σχήμα είναι **ρητό συμβόλαιο**
   * (`lib/media/video-facts`), όχι «ό,τι δίνει ο αναγνώστης».
   * Τρεις καταστάσεις: **απόν** = δεν μετρήθηκε · **`null`** = μετρήθηκε, δεν διαβάζεται ως βίντεο · αντικείμενο = γεγονότα.
   */
  videoFacts?: VideoFacts | null;

  /**
   * 🧬 **Το αποτύπωμα περιεχομένου** — SHA-256 **όλων** των bytes του αρχείου, 64 lowercase hex (ADR-899 §3.7.4).
   * **Μετρημένο στον server** (finalize trigger `onContentHashFinalize` · συμπλήρωση), για **κάθε** αρχείο, κάθε μεγέθους —
   * πρακτική Dropbox `content_hash` / Drive `md5Checksum`. Ο client **δεν** το γράφει (`measuredKeys()`). Το ίδιο σχήμα με
   * το `object-sha256.server` (ADR-916): ο τρίτος το επαληθεύει με `sha256sum`. Ανάγνωση **μόνο** μέσω
   * `contentSha256Of` (`lib/files/stored-content-sha256`): άκυρο σχήμα ⇒ `null`, ποτέ «ίδιο» με τίποτα.
   * ⚠️ **ΔΕΝ** είναι το αδρανές `hash` παρακάτω (γραφόμενο από τον browser, κανείς δεν το διαβάζει).
   */
  contentSha256?: string;

  /**
   * 🗂️ **Οι αποδόσεις ενός μέσου καταλόγου** (ADR-923 §5.10.3) — web (sRGB, 2048) και εκτύπωση (ο χώρος της πηγής,
   * πλήρης ανάλυση), με την έκδοση της συνταγής και ό,τι **μετρήθηκε** στην έξοδο. Μόνο αρχεία με κάτοχο `catalog_asset`.
   * Ο ΕΝΑΣ γραφέας: `server/catalog/catalog-asset-renditions.server` (Admin SDK)· ο client **δεν** το γράφει
   * (`measuredKeys()`). Οι διαδρομές βγαίνουν από το μητρώο συνοδευτικών, ποτέ από εδώ.
   */
  catalogRenditions?: CatalogRenditions;

  /**
   * 🖼️ **Η εικόνα δημοσίευσης ενός σχεδίου** (ADR-922 · §3.13) — η κατάσταση του παραγώγου (`ready` με διαστάσεις · `failed`
   * με αιτία). Μόνο DXF και PDF. Ο ΕΝΑΣ γραφέας: `services/floorplans/publish-raster.service` (Admin SDK)· ο client **δεν**
   * το γράφει (`firestore.rules` → `measuredKeys()`). Απόν ⇒ «δεν ζητήθηκε ακόμη». Διαβάζεται **μόνο** μέσω
   * `publishRasterPathOf` — η διαδρομή του PNG βγαίνει από το μητρώο συνοδευτικών, ποτέ από εδώ.
   */
  publishRaster?: PublishRaster;

  /**
   * 📏 **Η κλίμακα μέτρησης μιας κάτοψης PDF / εικόνας** (ADR-340 §3.13 · ADR-897 §3.12) — ανά σελίδα, στον **χώρο της
   * πηγής** (μέτρα ανά πλάτος σελίδας / αρχικής εικόνας), ώστε να επιβιώνει κάθε νέα απόδοση. Κοινή για τον επεξεργαστή
   * θέσεων λήψης και τον θεατή του γραφείου. Ο ΕΝΑΣ γραφέας: `server/files/file-measurement-scale.server` (Admin SDK)· ο
   * client **δεν** το γράφει (`measuredKeys()`). Διαβάζεται **μόνο** μέσω `readFileMeasurementScale` /
   * `resolveMeasurementScale`.
   */
  measurementScale?: FileMeasurementScale;

  /**
   * 🗺️ **Το επιβεβαιωμένο περίγραμμα οικοπέδου** (ADR-920 §14.11 Ζ3) — μόνο στο σχέδιο του τοπογράφου στον φάκελο
   * (`publicationIdentity: 'terrain/plot-drawing'`): ο δακτύλιος που **βρήκε ο server σε αυτά τα bytes**, με την προέλευσή
   * του, και που ο άνθρωπος επιβεβαίωσε. Ο ΕΝΑΣ γραφέας: η πόρτα εδάφους του ιδιοκτήτη (Admin SDK)· ο client **δεν** το
   * γράφει (`firestore.rules` → `measuredKeys()`). Διαβάζεται **μόνο** μέσω `readConfirmedPlotOutline`.
   */
  plotOutline?: ConfirmedPlotOutline;

  /**
   * **Τα γεγονότα του εγγράφου** — είδος, έκδοση, τυπωμένη λήξη (ADR-915 Φ3 · Α3). Ακίνητο, μεταβίβαση και αγγελία
   * **διαβάζουν** από εδώ αντί να ξαναρωτούν τον άνθρωπο.
   *
   * ⛔ **ΕΝΑΣ γραφέας**: `server/files/document-facts-writer` (Admin SDK)· ο πελάτης **δεν** το γράφει (`firestore.rules`
   * `documentFactsUnchanged`). Γράφεται **χωρίς** `updatedAt`: το αποτύπωμα του ελέγχου μεταβίβασης το περιέχει.
   * 🔑 **Ανήκει στην ΕΚΔΟΣΗ** (σε αυτό το `fileId`), **ποτέ** δεν περνά στον διάδοχο — νέο ΠΕΑ = νέες ημερομηνίες.
   * Απόν ⇒ «δεν ξέρουμε»· διαβάζεται **μόνο** μέσω `readDocumentFacts` (`lib/document-validity/document-facts`).
   */
  documentFacts?: DocumentFacts;

  /**
   * **Η προέλευση παράδοσης** (ADR-916 Φ-Γ1 · Π2) — μόνο στα αντίγραφα που παρέδωσε η κατασκευάστρια στον φάκελο του
   * αγοραστή. ⛔ Γράφεται **μόνο** στη γέννηση από τον εκτελεστή της παράδοσης· ο πελάτης δεν το αγγίζει
   * (`handoverOriginUnchanged`). Διαβάζεται **μόνο** μέσω `readFileHandoverOrigin`.
   */
  handoverOrigin?: FileHandoverOrigin;

  /**
   * **Το σημάδι Πρωτοκόλλου παράδοσης** (ADR-916 Φ-Γ2 Σ4) — μόνο στα δύο αντίτυπα του σφραγισμένου PDF. ⛔ Γράφεται
   * **μόνο** στη γέννηση από τον γραφέα του πρωτοκόλλου (ίδιος φρουρός κανόνα με το `handoverOrigin`). Διαβάζεται
   * **μόνο** μέσω `readFileHandoverProtocolOf`. Κάνει την κρίση παράδοσης να **μην** το ξαναπαραδώσει (βρόχος).
   */
  handoverProtocolOf?: FileHandoverProtocolOf;

  /**
   * **Η απόφαση παράδοσης του γραφείου** (ADR-916 §5.18 Φ-Δ.4) — «παραδίδεται» / «μένει εσωτερικό», με αιτιολογία.
   * ⛔ Γράφεται **μόνο** από τον γραφέα της απόφασης (`handoverDecisionUnchanged`). Διαβάζεται **μόνο** μέσω
   * `readFileHandoverDecision`. Ανά **έκδοση**: νέα έκδοση γεννιέται χωρίς αυτήν.
   */
  handoverDecision?: FileHandoverDecision;

  /**
   * Download URL from Firebase Storage (populated after upload)
   * @optional - May not be present for pending files
   */
  downloadUrl?: string;

  // =========================================================================
  // DISPLAY & ORIGINAL INFO
  // =========================================================================

  /**
   * Human-readable display name (Greek/any language)
   * Used in UI and exports, NOT in storage path
   */
  displayName: string;

  /**
   * User-provided description / notes about the file
   * Optional — editable at any time after upload
   */
  description?: string;

  /**
   * Original filename as uploaded by user
   * Preserved for reference/download
   */
  originalFilename: string;

  // =========================================================================
  // FILE METADATA
  // =========================================================================

  /** File extension without dot (jpg, pdf, dxf, etc.) */
  ext: string;

  /** MIME type (image/jpeg, application/pdf, etc.) */
  contentType: string;

  /** File size in bytes (populated after finalize) */
  sizeBytes?: number;

  // =========================================================================
  // STATUS & LIFECYCLE
  // =========================================================================

  /**
   * Current file status
   * @see FILE_STATUS in domain-constants.ts
   */
  status: FileStatus;

  // =========================================================================
  // AUDIT FIELDS
  // =========================================================================

  /** Creation timestamp (Firestore Timestamp or ISO string) */
  createdAt: Date | string;

  /** User ID who created this file */
  createdBy: string;

  /** Display name of uploader (denormalized at upload time — no Firestore lookup needed) */
  uploaderName?: string;

  /** Last update timestamp */
  updatedAt?: Date | string;

  // =========================================================================
  // OPTIONAL ADVANCED FIELDS
  // =========================================================================

  /** Content hash for deduplication (optional) */
  hash?: string;

  /** Version/revision number for versioned files */
  revision?: number;

  /**
   * 🏢 ENTERPRISE: Entry point ID used during upload
   * @see UPLOAD_ENTRY_POINTS in upload-entry-points.ts
   */
  entryPointId?: string;

  /**
   * 🏢 ENTERPRISE: Purpose/descriptor for file filtering
   * e.g., "profile", "front", "signed", "project-floorplan", "parking-floorplan"
   * Used for filtering files within the same category by specific purpose
   */
  purpose?: string;

  /**
   * 🏢 ENTERPRISE: Level floor ID for multi-level unit floorplans (ADR-236 Phase 3)
   * Links a unit floorplan file to a specific floor/level of a multi-level unit (e.g., maisonette).
   * References a floor document ID. When present, enables per-level floorplan tabs.
   * Omitted for single-level units or legacy uploads.
   */
  levelFloorId?: string;

  /**
   * 🏢 ENTERPRISE: Hierarchy labels — denormalized at upload time (SAP/Procore pattern).
   * Human-readable names captured when the file is created.
   * Enables zero-query tree building in the file manager.
   */
  projectLabel?: string;

  /**
   * 🏢 ENTERPRISE: Building label — denormalized at upload time.
   * Only set for floor-scoped files (entityType='floor').
   */
  buildingLabel?: string;

  /**
   * 🏢 ENTERPRISE: Thumbnail preview URL (generated at upload time)
   * Small PNG image (~300x200px) stored in Firebase Storage.
   * Used for file card previews in FilesList and galleries.
   */
  thumbnailUrl?: string;

  /**
   * 🏢 ENTERPRISE: Virtual folder ID (ADR-191 Phase 4.4)
   * References a document in file_folders collection.
   * null = root level (no folder assigned)
   */
  folderId?: string | null;

  // =========================================================================
  // 🏢 ENTERPRISE: INGESTION SOURCE TRACKING (ADR-055)
  // =========================================================================
  // For files received from external sources (Telegram, Email, WhatsApp)
  // Enables traceability and deduplication
  // =========================================================================

  /**
   * 🏢 ENTERPRISE: External source metadata
   * Tracks where this file originated from (Telegram, Email, WhatsApp, etc.)
   * Used for:
   * - Traceability: trace file back to original conversation/message
   * - Deduplication: fileUniqueId for Telegram prevents re-processing same file
   * - Audit: complete chain of custody from source to classification
   *
   * @enterprise ADR-055 - Enterprise Attachment Ingestion System
   */
  source?: {
    /** Source type (telegram, email, whatsapp, web-form, etc.) */
    type: 'telegram' | 'email' | 'whatsapp' | 'web-form' | 'api';
    /** Chat/conversation ID from source platform */
    chatId?: string;
    /** Message ID from source platform */
    messageId?: string;
    /** User ID from source platform (sender) */
    fromUserId?: string;
    /** Telegram file_unique_id for deduplication (stable across bots/time) */
    fileUniqueId?: string;
    /** Telegram file_id for download (may change) */
    fileId?: string;
    /** Original sender display name */
    senderName?: string;
    /** Timestamp when received from source */
    receivedAt?: Date | string;
  };

  /**
   * 🏢 ENTERPRISE: Ingestion state for quarantine/classification workflow
   * Only present for files in INGESTION domain
   *
   * State machine:
   * - received: File uploaded, awaiting scan
   * - scanned: Passed security scan, awaiting classification
   * - classified: User has assigned to business entity, ready for promotion
   *
   * @enterprise ADR-055 - Enterprise Attachment Ingestion System
   */
  ingestion?: {
    /** Current ingestion state */
    state: 'received' | 'scanned' | 'classifying' | 'classified' | 'classification_failed';
    /** When state last changed */
    stateChangedAt?: Date | string;
    /** Security scan result (if scanned) */
    scanResult?: {
      passed: boolean;
      scannedAt: Date | string;
      scannerVersion?: string;
      threats?: string[];
    };
    /** AI document classification (if available) */
    analysis?: DocumentClassifyAnalysis;
  };

  /**
   * ADR-950 §4.5 — οι **μόνιμες** «Αγνοήσεις» διαφορών «έγγραφο ↔ επαφή». Τις γράφει **μόνο** ο διακομιστής
   * (`/api/files/[fileId]/evidence-dismissals`). Μία ανά γραμμή· δεμένη στην **τιμή του εγγράφου** τη στιγμή
   * της απόφασης (σχήμα ADR-759 `FieldReconciliation`): νέα ανάγνωση με άλλη τιμή ⇒ η απόφαση **ξανανοίγει**.
   */
  evidenceDismissals?: readonly EvidenceDismissal[];

  /**
   * ADR-950 §10 — οι **διορθώσεις ανάγνωσης** του ανθρώπου. Τις γράφει **μόνο** ο διακομιστής
   * (`/api/files/[fileId]/evidence-corrections`). Μία ανά γραμμή· η σύγκριση τις διαβάζει **πάνω** από την ανάγνωση
   * της μηχανής, ώστε «Καταχώριση» / «Αποδοχή» να δουλεύουν με την τιμή του ανθρώπου.
   */
  evidenceCorrections?: readonly EvidenceCorrection[];

  // =========================================================================
  // 🏢 ENTERPRISE: CLASSIFICATION AUDIT (ADR-055)
  // =========================================================================
  // When a file is promoted from INGESTION to a business entity,
  // we track who classified it and when for audit trail
  // =========================================================================

  /**
   * 🏢 ENTERPRISE: Classification audit fields
   * Populated when file is promoted from INGESTION to business entity
   *
   * @enterprise ADR-055 - Enterprise Attachment Ingestion System
   */
  classifiedAt?: Date | string;

  /** User who classified/promoted this file */
  classifiedBy?: string;

  /**
   * Original ingestion path before promotion
   * Kept for audit trail - shows where file was before classification
   */
  originalIngestionPath?: string;

  // =========================================================================
  // 🏢 ENTERPRISE: PROCESSED DATA - FLOORPLAN CACHING (ADR-033)
  // =========================================================================
  // For floorplan files (DXF, PDF), we cache processed data to avoid
  // re-parsing on every view. Original file remains in Storage as SSoT.
  // Pattern: Google Docs (file + cached render), Autodesk (DWG + preview)
  // =========================================================================

  /**
   * 🏢 ENTERPRISE: Cached processed data for special file types
   *
   * Used for floorplans (DXF/PDF) to cache parsed scene data.
   * Original file remains in Storage - this is just a cached representation.
   *
   * @enterprise ADR-033 - Floorplan Processing Pipeline
   */
  processedData?: FloorplanProcessedData;

  /**
   * 🏢 ENTERPRISE: Floorplan processing lock state (ADR-033)
   *
   * Replaces in-memory Set mutex — Firestore field is cross-instance safe on Vercel.
   * Set atomically via runTransaction before processing starts.
   * - 'processing': lock held by an active serverless invocation
   * - 'done': processedData is available
   * - 'error': last attempt failed; next request resets to 'processing'
   */
  processingStatus?: 'idle' | 'processing' | 'done' | 'error';

  /**
   * ADR-716 Φ5 — Η **ρητή** ετυμηγορία του μηχανικού για τις μονάδες αυτού του σχεδίου.
   *
   * Η μονάδα δεν είναι γεγονός της στιγμής εισαγωγής — είναι **ιδιότητα του συνδέσμου**:
   * τρεις από τις πέντε διαδρομές ανάγνωσης ξανα-διαβάζουν το DXF από το Storage πολύ
   * αργότερα (άλλη συνεδρία, άλλο μηχάνημα, ακόμη και ο server), όπου δεν υπάρχει κανείς
   * να ρωτηθεί. Ίδιο δίδαγμα με το `UnitFactor` του xref στον AutoCAD και το CAD Link
   * instance του Revit.
   *
   * Γράφεται **μόνο** όταν ο χρήστης επέλεξε ρητά (σκαλί 0 «explicit» της σκάλας
   * τεκμηρίων). Ό,τι αποφασίζει αυτόματα η σκάλα είναι ντετερμινιστικά επαναπαραγώγιμο
   * από το ίδιο το αρχείο, άρα ΔΕΝ αποθηκεύεται — η **ύπαρξη** του πεδίου ΕΙΝΑΙ η
   * βεβαιότητα. Απόν = «αποφάσισε η σκάλα τεκμηρίων».
   *
   * Καταναλώνεται στο **parse-time** ως `unitsOverride` (→ `applyCanonicalMmScale`),
   * ΠΟΤΕ στο render-time: μετά το ADR-462 η γεωμετρία είναι ήδη ψημένη σε mm.
   *
   * @see docs/centralized-systems/reference/adrs/ADR-716-geodetic-unit-identification-dxf-import.md §7
   */
  userDrawingUnits?: SceneUnits;

  // =========================================================================
  // 🔗 ENTITY LINKING - Cross-entity file references (ADR file-linking)
  // =========================================================================

  /**
   * 🏢 ENTERPRISE: Entity linking — ένα αρχείο εμφανίζεται σε πολλαπλές οντότητες
   * χωρίς duplicate στο storage. Format: '{entityType}:{entityId}'
   *
   * Παράδειγμα: Αρχείο ανεβασμένο στο Project, εμφανίζεται και στα Buildings:
   * linkedTo: ['building:bld_A', 'building:bld_B']
   *
   * Query: Firestore array-contains για αναζήτηση linked αρχείων
   */
  linkedTo?: string[];

  // =========================================================================
  // 🗑️ ENTERPRISE TRASH SYSTEM - LIFECYCLE FIELDS
  // =========================================================================
  // 3-tier lifecycle: Active → Trashed → Archived → Purged
  // @enterprise ADR-032 - Enterprise Trash System
  // =========================================================================

  /**
   * Current lifecycle state
   * @default 'active' for new files
   * @see FILE_LIFECYCLE_STATES in domain-constants.ts
   */
  lifecycleState?: FileLifecycleState;

  // -------------------------------------------------------------------------
  // TRASH FIELDS (when lifecycleState === 'trashed')
  // -------------------------------------------------------------------------

  /** Soft delete flag (legacy compatibility + Firestore query optimization) */
  isDeleted?: boolean;

  /** When file was moved to trash */
  trashedAt?: Date | string;

  /** User who moved file to trash */
  trashedBy?: string;

  /**
   * 📒 **Η τελευταία γραμμή ΔΡΑΣΤΗΡΙΟΤΗΤΑΣ που γράφτηκε ΜΑΖΙ με αλλαγή αυτού του αρχείου**
   * (ADR-866 §2.6.11 Ε-Φ0-4). Ο κανόνας του `files_personal` αρνείται κάδο · επαναφορά ·
   * μετονομασία αν **δεν** δείχνει σε **νέα** γραμμή του προσωπικού βιβλίου, γραμμένη στην **ίδια**
   * ατομική δέσμη — και ο κανόνας της γραμμής αρνείται γραμμή που **δεν** αντιστοιχεί στην αλλαγή.
   * Δηλαδή η δραστηριότητα ούτε πλαστογραφείται ούτε παραλείπεται.
   *
   * @see services/file-record/file-activity-commit — ο ΕΝΑΣ γραφέας της
   */
  lastActivityId?: string;

  /**
   * When file becomes eligible for permanent deletion
   * Calculated: trashedAt + retentionDays
   * @enterprise Server-side scheduler checks this field
   */
  purgeAt?: Date | string;

  /**
   * 🌐 ISO 19650 §10.2 — **ο ΔΙΑΔΟΧΟΣ** αυτού του αρχείου.
   *
   * Παρόν ⇔ το αρχείο έφυγε επειδή **αντικαταστάθηκε**, όχι επειδή διαγράφηκε. Το πρότυπο
   * λέει ότι ένα superseded έγγραφο είναι «μη χρησιμοποιήσιμο» — ΟΧΙ «ανύπαρκτο»: ο
   * αναγνώστης πρέπει να μπορεί να **βρει τη νεότερη έκδοση**. Χωρίς αυτόν τον δείκτη η
   * κατάσταση `cdeState: 'SUPERSEDED'` λέει «κάτι το αντικατέστησε» και δεν λέει **τι**.
   *
   * 🔴 ΓΙΑΤΙ ΥΠΑΡΧΕΙ (ADR-845 Ο-16, 2026-09-09): κάθε συνδρομητής του `FILE_TRASHED`
   * έβλεπε την αντικατάσταση κάτοψης ως **απώλεια** και καθάριζε τον καμβά που η ίδια η
   * εισαγωγή μόλις είχε γεμίσει. Η διάκριση «αντικαταστάθηκε» vs «χάθηκε» ΔΕΝ είναι
   * κοσμητική — είναι η διαφορά ανάμεσα σε «δείξε τη νέα» και «δείξε τίποτα».
   *
   * @see supersedeFileRecord — η ΜΙΑ πόρτα που το γράφει
   */
  supersededByFileId?: string;

  /**
   * ♻️ **Η ΠΡΟΕΛΕΥΣΗ ΜΙΑΣ ΕΠΑΝΑΦΟΡΑΣ** — από ποια παλιά έκδοση αντιγράφηκαν τα bytes
   * (ADR-862 Φ0, «Ορισμός ως τρέχουσας»). Όπως στο Box/SharePoint, η επαναφορά είναι
   * **νέα** έκδοση στην κορυφή — αυτό το πεδίο λέει «η v4 είναι η v2 ξανά».
   * **Απουσία** = γνήσια νέα μεταφόρτωση. Το γράφει **μόνο** η γέννηση του διαδόχου.
   */
  promotedFromFileId?: string;

  /** Πότε αντικαταστάθηκε (συνοδεύει το {@link supersededByFileId}). */
  supersededAt?: Date | string;

  // -------------------------------------------------------------------------
  // RETENTION & HOLD FIELDS (compliance/legal)
  // -------------------------------------------------------------------------

  /**
   * Retention policy end date
   * File cannot be purged before this date (even if purgeAt passed)
   * @enterprise For regulatory compliance (tax records, legal documents)
   */
  retentionUntil?: Date | string;

  /**
   * Hold type preventing deletion
   * @see HOLD_TYPES in domain-constants.ts
   * @enterprise Legal/regulatory holds block purge regardless of purgeAt
   */
  hold?: HoldType;

  /**
   * Who placed the hold
   * @enterprise Audit trail for compliance
   */
  holdPlacedBy?: string;

  /**
   * When hold was placed
   * @enterprise Audit trail for compliance
   */
  holdPlacedAt?: Date | string;

  /**
   * Reason for hold (free text)
   * @enterprise Documentation for legal/compliance
   */
  holdReason?: string;

  /**
   * Who released the most recent hold (ADR-864 §21 — kept after release as evidence)
   * @enterprise Audit trail for compliance
   */
  holdReleasedBy?: string;

  /** When the most recent hold was released */
  holdReleasedAt?: Date | string;

  /**
   * ADR-916 Φ-Δ.7α · ADR-864 §21.11 — the proofs (`phdl_*` handover ledger rows without sha256) that still need these
   * bytes as their source generation. Silent, multi-holder, system-only (`file-preservation.service.ts`); blocks
   * permanent deletion while non-empty (`isPreserved`), never the trash.
   */
  preservedFor?: readonly string[];

  // -------------------------------------------------------------------------
  // ARCHIVE FIELDS (when lifecycleState === 'archived')
  // -------------------------------------------------------------------------

  /** When file was archived */
  archivedAt?: Date | string;

  /** User who archived the file */
  archivedBy?: string;

  /** Reason for archival */
  archiveReason?: string;

  // -------------------------------------------------------------------------
  // LEGACY COMPATIBILITY (deprecated, use trashedAt/trashedBy)
  // -------------------------------------------------------------------------

  /**
   * @deprecated Use trashedAt instead
   * Kept for backward compatibility with existing queries
   */
  deletedAt?: Date | string;

  /**
   * @deprecated Use trashedBy instead
   * Kept for backward compatibility with existing queries
   */
  deletedBy?: string;

  // =========================================================================
  // 🌐 ISO 19650 METADATA — ADR-373 (Phase 1: Schema + AI auto-fill)
  // =========================================================================
  // 5 optional fields populated automatically by AI vision enricher.
  // Storage path UNCHANGED (ADR-293 preserved 100%).
  // Backward-compatible: existing FileRecords have all 5 = undefined/null.
  // Phase 2 will add UI for manual override + virtual folder view.
  // =========================================================================

  /**
   * 🌐 ISO 19650-2 §5.1.7 — Discipline code (single letter)
   * 13 codes: core 8 (A/S/M/E/K/H/N/X) + extended 5 (T/L/P/F/D).
   * Auto-filled by AI classifier; fallback derived από `purpose` → study group.
   * Manual override via file detail dialog (Phase 2).
   * @see ADR-373 §D1 + §"Resolved Decisions" OQ1
   */
  disciplineCode?: DisciplineCode;

  /**
   * 🌐 ISO 19650 — Document series (100..900).
   * 9 series: 100=Plans, 200=Elevations, 300=Sections, 400=Details,
   * 500=Schedules, 600=Landscape, 700=Structural, 800=MEP, 900=As-Built.
   * Auto-detected by AI from drawing content.
   * @see ADR-373 §"Resolved Decisions" OQ3
   */
  documentSeries?: DocumentSeries;

  /**
   * 🌐 ISO 19650-2 — Revision tag matching REVISION_CODE_REGEX.
   * Pattern: (P|T|C|R|AB) + 2 digits. Examples: P01, T02, C03, R10, AB99.
   * @see ADR-373 §"Resolved Decisions" OQ2
   */
  revisionCode?: string;

  /**
   * 🌐 BS 1192:2007+A2 §8 — Suitability code (authorization status).
   * IFA = Issued for Approval, IFR = Issued for Review,
   * IFC = Issued for Construction, ASB = As-Built.
   * Orthogonal to `revisionCode` (separate BS 1192 field, per OQ2 decision).
   * Auto-filled by AI classifier; manual override via file detail dialog (Phase 2).
   * @see ADR-373 §"Resolved Decisions" OQ2
   */
  suitabilityCode?: SuitabilityCode;

  /**
   * 🌐 ISO 19650-1 §10.2 — Common Data Environment workflow state.
   * ORTHOGONAL to `lifecycleState` (which is data-retention state).
   * WIP / SHARED / PUBLISHED / SUPERSEDED.
   * `SUPERSEDED` chosen over `ARCHIVED` for disambiguation with
   * `lifecycleState.archived`.
   *
   * ─────────────────────────────────────────────────────────────────────────
   * 🔴 **ΑΠΟ ΤΗ Φ0 ΤΟΥ ADR-862 ΑΥΤΟ ΤΟ ΠΕΔΙΟ ΦΡΟΥΡΕΙ — ΚΑΙ ΕΙΝΑΙ ΠΡΟΒΟΛΗ**
   * ─────────────────────────────────────────────────────────────────────────
   * Η **αλήθεια** είναι οι τέσσερις πράξεις παρακάτω ({@link cdeShare} ·
   * {@link cdeSeal} · {@link cdeRelease} · {@link cdeWithdrawal}). Το πεδίο
   * υπάρχει ως **αποθηκευμένη προβολή** τους για **έναν** λόγο: ο κανόνας
   * Firestore **δεν επιτρέπεται** να κάνει `get()` *(«rules are not filters» —
   * αξιολογούνται μία φορά ανά ερώτημα έναντι του δυνητικού συνόλου)*, άρα η
   * δεύτερη γραμμή άμυνας χρειάζεται την κατάσταση **μέσα στο ίδιο έγγραφο**.
   *
   * 🔑 **Η ΔΕΥΤΕΡΗ ΑΛΗΘΕΙΑ ΕΙΝΑΙ ΜΗ ΚΕΡΔΟΦΟΡΑ, ΟΧΙ ΑΠΑΓΟΡΕΥΜΕΝΗ**: ο
   * θεματοφύλακας (`lib/files/file-record-read`) **ξαναπαράγει** την κατάσταση
   * από τις πράξεις και τη **συγκρίνει** με αυτό το πεδίο· διαφωνία ⇒
   * `unreadable` ⇒ **άρνηση**. Δηλαδή χειρόγραφη αλλαγή σε `'PUBLISHED'` δεν
   * δίνει ορατότητα — δίνει κλειστή πόρτα (ADR-749 με μηχανισμό, όχι με υπόσχεση).
   *
   * ⛔ **ΕΝΑΣ ΓΡΑΦΕΑΣ**: `services/iso19650/container-transitions.ts`. Ο AI
   * enricher **έπαψε** να το γράφει (Φ0 Β2) — εξουσιοδότηση από πιθανοτική έξοδο
   * είναι εξουσιοδότηση που κανείς δεν υπέγραψε.
   *
   * ⚠️ **Απουσία σημαίνει «γραμμένο πριν τη Φ0» — ΟΧΙ `WIP`, ΟΧΙ `PUBLISHED`.**
   * Διατηρεί τη σημερινή ορατότητα μέσα στο γραφείο και δεν αποκαλύπτει τίποτα
   * προς τα έξω. Μετρημένο 2026-09-16: **35 από 35** ζωντανά αρχεία.
   *
   * @see ADR-373 §"Resolved Decisions" OQ4 — το λεξιλόγιο
   * @see ADR-787 Κ-4 / ADR-862 Φ0 — γιατί έγινε φρουρός
   */
  cdeState?: CdeState;

  /**
   * 🌐 Η **ΟΜΑΔΑ ΕΡΓΑΣΙΑΣ** (ISO 19650 *task team*) που κρατά αυτό το δοχείο.
   *
   * Το πρότυπο ορίζει το WIP αυτολεξεί ως *«information being developed by its
   * originator or task team, **not visible to or accessible by anyone else**»* —
   * άρα η ορατότητα του WIP κρίνεται από **αυτό**, όχι από τον ρόλο.
   *
   * ⛔ **ΠΟΤΕ παραγόμενο από το {@link disciplineCode}**: εκείνο το γράφει AI με
   * `aiConfidence`. Μια λάθος ταξινόμηση θα **κλείδωνε έξω τον δημιουργό** ή θα
   * **διέρρεε** ημιτελή μελέτη.
   *
   * ⚠️ **Ο ρόλος λέει «τι μπορεί», η ομάδα «τίνος είναι»**: δύο στατικοί από δύο
   * γραφεία έχουν τον **ίδιο** ρόλο και **διαφορετικό** WIP.
   *
   * **Απουσία** = «γραμμένο πριν τη Φ0» (συνοδεύει την απουσία του `cdeState`),
   * ⛔ **ποτέ** «καμία ομάδα» και ⛔ **ποτέ** «όλες οι ομάδες».
   */
  cdeTeamId?: string;

  /**
   * 🔒 **Ο ΦΡΑΧΤΗΣ ΤΟΥ ΚΑΝΟΝΑ** — προβολή της φάσης (ADR-862 Φ0 Β11).
   *
   * Υπάρχει **μόνο** επειδή το Firestore κρίνει τα `list` από τα φίλτρα του ερωτήματος
   * («rules are not filters»). Την παράγει **μόνο** το `readReachFor`, τη γράφουν η
   * γέννηση και ο γραφέας κατάστασης, και ο θεματοφύλακας την ξαναπαράγει και συγκρίνει.
   * ⛔ **ΠΟΤΕ** απόφαση ορατότητας από αυτήν — κρίνει ο `decideContainerAccess`.
   * **Απουσία** = πριν τη μετανάστευση του Β11 ⇒ ο κανόνας `get` τη διαβάζει ως `tenant`.
   */
  cdeReadReach?: CdeReadReach;

  /**
   * 📤 **Η ΠΑΡΑΔΟΣΗ** — η μετάβαση `WIP → SHARED`.
   *
   * 🔑 Το ADR-787 Α5 το ονομάζει: *«η μετάβαση WIP → SHARED **ΕΙΝΑΙ** η παράδοση»* —
   * χωρίς αποστολή, χωρίς αντίγραφο. Ο αρχιτέκτονας δεν **στέλνει**· αλλάζει
   * κατάσταση.
   */
  cdeShare?: ContainerActRecord;

  /**
   * ✍️ **ΣΚΑΛΟΠΑΤΙ 1 — Η ΣΦΡΑΓΙΔΑ ΤΟΥ ΔΗΜΙΟΥΡΓΟΥ** *(ADR-862 Ε-12)*.
   *
   * 🔴 **ΝΟΜΙΚΗ ΠΡΑΞΗ, ΑΝΑΝΤΙΚΑΤΑΣΤΑΤΗ**: μόνο ο σφραγίζων μελετητής πιστοποιεί
   * ότι το σχέδιο είναι κατασκευάσιμο. **Κανείς** δεν το κάνει για λογαριασμό του —
   * **ούτε** ο οικοδεσπότης, **ούτε** ο `super_admin`. Είναι το μοναδικό σημείο
   * της πλατφόρμας όπου ο ρόλος παράκαμψης **δεν αρκεί**.
   */
  cdeSeal?: ContainerActRecord;

  /**
   * 🏗️ **ΣΚΑΛΟΠΑΤΙ 2 — Η ΑΠΕΛΕΥΘΕΡΩΣΗ ΤΟΥ ΣΥΝΤΟΝΙΣΤΗ** *(ISO 19650 CRA)*.
   *
   * Το `SHARED → PUBLISHED` το εξουσιοδοτεί ο συντονιστής, γιατί **μόνο αυτός**
   * ξέρει αν οι μελέτες συμφωνούν **μεταξύ τους**.
   *
   * ⚠️ Ισχύει **μόνο** όταν δείχνει στην **ίδια** {@link revision} με τη
   * {@link cdeSeal} — αλλιώς «σφράγισα την P01, δημοσιεύτηκε η P02».
   */
  cdeRelease?: ContainerActRecord;

  /**
   * ↩️ **Η ΑΠΟΣΥΡΣΗ** ⇒ `SUPERSEDED`. **ΠΟΤΕ εξαφάνιση.**
   *
   * Πρότυπο *«Obsolete»* του Procore και κατάσταση *Archived* του ISO 19650: το
   * αποσυρθέν φεύγει **αμέσως** από τα μάτια του συνεργείου, αλλά **η ιστορία
   * μένει**. Υλοποίηση ως διαγραφή = μετάλλαξη (δ) της άγκυρας Α17.
   */
  cdeWithdrawal?: ContainerActRecord;

  /**
   * 🌐 ISO 19650 — Building short code matching BUILDING_CODE_REGEX.
   * Different from `buildingLabel` (UI display): code = sortable/exportable.
   * Composite pattern: main + optional suffix (Κ1, Κ12, Κ1-Α, Κ1-Β1, A-1).
   * @see ADR-373 §"Resolved Decisions" OQ5
   */
  buildingCode?: string;

  /**
   * 🤖 ISO 19650 metadata source audit.
   * Tracks whether the 5 fields above were filled by AI / derivation / user.
   * Populated by `iso19650-enricher` post-finalize hook.
   * @see ADR-373 §D1 + §D5
   */
  iso19650Source?: {
    /** How the metadata was populated */
    filledBy: 'ai' | 'derived' | 'user' | 'skipped';
    /** AI provider identifier (e.g. 'openai-gpt-4o-mini') */
    aiProvider?: string;
    /** AI confidence score 0..1 */
    aiConfidence?: number;
    /** 1-sentence Greek reasoning (or skip rationale) */
    aiReasoning?: string;
    /** Estimated AI call cost in USD (gpt-4o-mini vision proxy) */
    aiCostUsd?: number;
    /** When this audit record was written */
    filledAt: Date | string;
    /** User ID who manually overrode AI suggestion (Phase 2) */
    overriddenBy?: string;
    /** When the override happened */
    overriddenAt?: Date | string;
  };
}

// ============================================================================
// INPUT TYPES (for creating FileRecords)
// ============================================================================

/**
 * Input for creating a pending FileRecord (Step A of upload flow)
 *
 * 🏢 ENTERPRISE: displayName is NOT accepted as raw input.
 * Instead, provide "naming context" and the system generates displayName centrally.
 * This enforces single naming authority (ADR-031).
 */
export type CreateFileRecordInput = FileCustody & CreateFileRecordCoordinates;

/**
 * Η είσοδος γέννησης **χωρίς** τον κάτοχο — ο κάτοχος (`{ companyId }` ή `{ userId }`) μπαίνει με
 * το {@link CreateFileRecordInput} (ADR-866 §5.2). Οι υπάρχοντες καλούντες με `companyId` δεν αλλάζουν.
 */
export interface CreateFileRecordCoordinates {
  /**
   * Προαιρετικό override του fileId για **idempotent** μεταφόρτωση.
   *
   * Όταν δίνεται ντετερμινιστικό id (`generateDeterministicFileId`), δεύτερη
   * κλήση με το ίδιο αρχείο/θέση γράφει στο ΙΔΙΟ `files/{fileId}` και στο ΙΔΙΟ
   * storage path (το path εμπεριέχει το fileId) → φυσικά αδύνατο το διπλότυπο.
   * Αν παραλειφθεί, η συμπεριφορά είναι όπως πάντα (τυχαίο enterprise id).
   */
  fileId?: string;
  /** Project ID for project scope */
  projectId?: string;
  /** Entity type this file belongs to */
  entityType: EntityType;
  /** Entity ID this file belongs to */
  entityId: string;
  /** Business domain */
  domain: FileDomain;
  /** Content category */
  category: FileCategory;

  // =========================================================================
  // NAMING CONTEXT (used to generate displayName centrally)
  // =========================================================================

  /**
   * Human-readable entity label (e.g., "Γιώργος Παπαδόπουλος", "Κτίριο Α")
   * Used by central naming builder to generate displayName
   */
  entityLabel?: string;

  /**
   * Purpose/descriptor (e.g., "profile", "front", "signed", "draft")
   * Used by central naming builder
   */
  purpose?: string;

  /**
   * Additional descriptors (e.g., ["1ος Όροφος", "Διαμέρισμα 1"])
   * Used by central naming builder
   */
  descriptors?: string[];

  /**
   * Date when file was created/occurred (for naming)
   */
  occurredAt?: Date;

  /**
   * Revision number if versioned file
   */
  revision?: number;

  /**
   * 🏢 ENTERPRISE: Custom title για "Άλλο Έγγραφο" (ΤΕΛΕΙΩΤΙΚΗ ΕΝΤΟΛΗ)
   * When provided, replaces category+purpose in display name
   */
  customTitle?: string;

  /**
   * 🏢 ENTERPRISE: Level floor ID for multi-level unit floorplans (ADR-236 Phase 3)
   * Links an uploaded unit floorplan to a specific floor/level.
   */
  levelFloorId?: string;

  /**
   * 🔗 ENTERPRISE: Cross-entity visibility — parent entity links
   * Format: '{entityType}:{entityId}' (e.g., 'floor:flr_xxx', 'building:bld_xxx')
   * Enables a unit floorplan to appear in floor/building views via getLinkedFiles()
   */
  linkedTo?: string[];

  /**
   * ADR-716 Φ5 — η **ρητή** επιλογή μονάδων του μηχανικού για αυτό το DXF.
   * Δίνεται ΜΟΝΟ όταν ο χρήστης επέλεξε ρητά· απόν ⇒ αποφασίζει η σκάλα τεκμηρίων.
   * @see FileRecord.userDrawingUnits
   */
  userDrawingUnits?: SceneUnits;

  // =========================================================================
  // FILE METADATA
  // =========================================================================

  /** Original filename from upload */
  originalFilename: string;
  /** File extension */
  ext?: string;
  /** MIME type */
  contentType: string;
  /** User creating the file */
  createdBy: string;

  /** Display name of uploader (denormalized at upload time) */
  uploaderName?: string;
}

/**
 * Result from creating a pending FileRecord
 */
export interface CreateFileRecordResult {
  /** Generated file ID */
  fileId: string;
  /** Generated storage path */
  storagePath: string;
  /** Display name for UI */
  displayName: string;
  /** The created FileRecord */
  fileRecord: FileRecord;
}

/**
 * Input for finalizing a FileRecord (Step C of upload flow)
 */
export interface FinalizeFileRecordInput {
  /** File ID to finalize */
  fileId: string;
  /**
   * **Σε ποιο διαμέρισμα ζει** (ADR-866 §2.6.8 Β4) — υποχρεωτικό: η οριστικοποίηση παίρνει μόνο
   * `fileId`, και ο μεταγλωττιστής πρέπει να βρει κάθε καλούντα. Ποτέ «δοκίμασε και τις δύο».
   */
  custody: CustodyKind;
  /** File size in bytes */
  sizeBytes: number;
  /** Download URL from Storage */
  downloadUrl: string;
  /** Content hash (optional) */
  hash?: string;
  /** Thumbnail preview URL (optional — generated at upload time for DXF/PDF) */
  thumbnailUrl?: string;
}

// ============================================================================
// QUERY TYPES
// ============================================================================

/**
 * Parameters for querying FileRecords
 */
export interface FileRecordQuery {
  /** Filter by company */
  companyId?: string;
  /** Filter by project */
  projectId?: string;
  /** Filter by entity type */
  entityType?: EntityType;
  /** Filter by entity ID */
  entityId?: string;
  /** Filter by domain */
  domain?: FileDomain;
  /** Filter by category */
  category?: FileCategory;
  /** Filter by status */
  status?: FileStatus;
  /** Include soft-deleted files */
  includeDeleted?: boolean;
  /** Maximum results */
  limit?: number;
  /** Pagination cursor */
  startAfter?: string;
}

// ============================================================================
// TYPE GUARDS
// ============================================================================

/**
 * Type guard to check if an object is a valid FileRecord
 */
export function isFileRecord(obj: unknown): obj is FileRecord {
  if (typeof obj !== 'object' || obj === null) return false;

  const record = obj as Partial<FileRecord>;

  return (
    typeof record.id === 'string' &&
    typeof record.entityType === 'string' &&
    typeof record.entityId === 'string' &&
    typeof record.domain === 'string' &&
    typeof record.category === 'string' &&
    typeof record.storagePath === 'string' &&
    typeof record.displayName === 'string' &&
    typeof record.originalFilename === 'string' &&
    typeof record.ext === 'string' &&
    typeof record.contentType === 'string' &&
    typeof record.status === 'string' &&
    typeof record.createdBy === 'string'
  );
}
