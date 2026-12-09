// ============================================================================
// FILE UPLOAD CONFIGURATION
// ============================================================================

/**
 * Enterprise File Upload Configuration
 *
 * Κεντρικοποιημένες ρυθμίσεις για file upload functionality.
 * Extracted από useEnterpriseFileUpload για reusability.
 */

// ============================================================================
// TYPES & INTERFACES
// ============================================================================

export type FileType = 'image' | 'video' | 'pdf' | 'document' | 'model' | 'bank-attestation' | 'any';
export type UploadPurpose = 'photo' | 'logo' | 'document' | 'floorplan' | 'avatar' | 'representative' | 'business-card';

export interface FileTypeConfig {
  mimeTypes: string[];
  extensions: string[];
  maxSize: number;
  errorMessage: string;
}

export interface PurposeConfig {
  label: string;
  description: string;
}

// ============================================================================
// FILE TYPE CONFIGURATIONS
// ============================================================================

/**
 * Configuration για κάθε file type
 * Περιλαμβάνει MIME types, extensions, size limits και error messages
 */
export const FILE_TYPE_CONFIG: Record<FileType, FileTypeConfig> = {
  image: {
    mimeTypes: ['image/jpeg', 'image/png', 'image/gif', 'image/webp'],
    extensions: ['.jpg', '.jpeg', '.png', '.gif', '.webp'],
    maxSize: 5 * 1024 * 1024, // 5MB
    errorMessage: 'Επιλέξτε μόνο αρχεία εικόνας (JPG, PNG, GIF, WebP)'
  },
  video: {
    mimeTypes: ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-msvideo', 'video/x-ms-wmv', 'video/avi'],
    extensions: ['.mp4', '.webm', '.mov', '.avi', '.wmv'],
    maxSize: 200 * 1024 * 1024, // 200MB - Enterprise video limit
    errorMessage: 'Επιλέξτε μόνο αρχεία βίντεο (MP4, WebM, MOV, AVI, WMV)'
  },
  pdf: {
    mimeTypes: ['application/pdf'],
    extensions: ['.pdf'],
    maxSize: 20 * 1024 * 1024, // 20MB
    errorMessage: 'Επιλέξτε μόνο αρχεία PDF'
  },
  document: {
    mimeTypes: ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    extensions: ['.pdf', '.doc', '.docx'],
    maxSize: 10 * 1024 * 1024, // 10MB
    errorMessage: 'Επιλέξτε αρχεία PDF, DOC ή DOCX'
  },
  /**
   * **3D μοντέλο glTF-binary** — ADR-845 Φ4.2β/Βήμα Γ.
   *
   * 🔑 **Υπάρχει για να ΜΗΝ πέφτει το `.glb` στο `any`.** Ως σήμερα ένα `.glb` πέρναγε από το
   * `detectFileType` ως `'any'`, δηλαδή **καμία** επικύρωση MIME/επέκτασης: ένα οτιδήποτε
   * μετονομασμένο σε `.glb` γινόταν δεκτό. Η καταγραφή εδώ είναι **καταφατικό λεξιλόγιο**
   * *(«τι δέχομαι»)*, ποτέ άρνηση — το μάθημα της Φ4.1.
   *
   * ⚠️ **`maxSize` = 50 MB, ΤΟ ΙΔΙΟ με το `any` που ίσχυε ήδη**: η προσθήκη αλλάζει **μόνο**
   * το *τι* γίνεται δεκτό, **όχι** το πόσο — μηδέν αλλαγή συμπεριφοράς μεγέθους. Το
   * πραγματικό ταβάνι της δημοσίευσης *(< 5 MB)* το επιβάλλει **μόνο** ο διακομιστής, **μετά**
   * το meshopt *(ADR-845 §6.2.2: «ένα όριο στον πελάτη είναι ευχή»)*.
   */
  model: {
    mimeTypes: ['model/gltf-binary'],
    extensions: ['.glb'],
    maxSize: 50 * 1024 * 1024, // 50MB — ίδιο με το `any`, βλ. παραπάνω
    errorMessage: 'Επιλέξτε αρχείο 3D μοντέλου (GLB)'
  },
  /**
   * **Βεβαίωση τράπεζας** για τραπεζικό λογαριασμό — ADR-963 §4.10 (Adyen: PDF/JPG/PNG).
   *
   * 🔑 Η ΜΙΑ δήλωση ορίου/τύπων: τη διαβάζει ο server (`bank-account-attestation-file.server`, που κρίνει τα **bytes**
   * με το `content-signature`, ποτέ τη δήλωση του browser) **και** η οθόνη (`buildAcceptString(['bank-attestation'])`).
   * Δεν επιστρέφεται ποτέ από το `detectFileType` — είναι σκοπός, όχι οικογένεια. Το `errorMessage` είναι κλειδί i18n:
   * η άρνηση φτάνει στον browser ως `AttestationFileRejectedError` και μεταφράζεται από τον πίνακα αρνήσεων (N.11).
   */
  'bank-attestation': {
    mimeTypes: ['application/pdf', 'image/jpeg', 'image/png'],
    extensions: ['.pdf', '.jpg', '.jpeg', '.png'],
    maxSize: 10 * 1024 * 1024, // 10MB
    errorMessage: 'banking:refusals.attestationFileRejected'
  },
  any: {
    mimeTypes: [],
    extensions: [],
    maxSize: 50 * 1024 * 1024, // 50MB
    errorMessage: 'Μη έγκυρος τύπος αρχείου'
  }
};

// ============================================================================
// PURPOSE CONFIGURATIONS
// ============================================================================

/**
 * Configuration για κάθε upload purpose
 * Περιλαμβάνει labels και descriptions για UI
 */
export const PURPOSE_CONFIG: Record<UploadPurpose, PurposeConfig> = {
  photo: {
    label: 'Φωτογραφία',
    description: 'Κάντε κλικ ή σύρετε φωτογραφία εδώ'
  },
  logo: {
    label: 'Λογότυπο',
    description: 'Κάντε κλικ ή σύρετε λογότυπο εδώ'
  },
  document: {
    label: 'Έγγραφο',
    description: 'Κάντε κλικ ή σύρετε έγγραφο εδώ'
  },
  floorplan: {
    label: 'Κάτοψη',
    description: 'Κάντε κλικ ή σύρετε αρχείο κάτοψης εδώ'
  },
  avatar: {
    label: 'Φωτογραφία Προφίλ',
    description: 'Κάντε κλικ ή σύρετε φωτογραφία προφίλ εδώ'
  },
  representative: {
    label: 'Φωτογραφία Εκπροσώπου',
    description: 'Κάντε κλικ ή σύρετε φωτογραφία εκπροσώπου εδώ'
  },
  'business-card': {
    label: 'Επαγγελματική Κάρτα',
    description: 'Κάντε κλικ ή σύρετε επαγγελματική κάρτα εδώ'
  }
};

// ============================================================================
// CONSTANTS
// ============================================================================

/**
 * Default file upload limits
 */
export const UPLOAD_LIMITS = {
  DEFAULT_MAX_SIZE: 5 * 1024 * 1024, // 5MB
  MAX_FILE_SIZE: 50 * 1024 * 1024,   // 50MB
  /**
   * «Άδειο» = 0 bytes — ο μόνος πήχης κάτω ορίου (ADR-054 §min-size · ADR-920 §13.10).
   * Πάνω από το άδειο, το αν ένα αρχείο «λέει κάτι» το κρίνει ο αναγνώστης του από το ΠΕΡΙΕΧΟΜΕΝΟ, όχι πήχης bytes:
   * ένα έγκυρο τοπογραφικό 117 σημείων είναι 728 bytes. Ίδιο με τους servers (`file.size === 0`) και το Uppy
   * (`restrictions.minFileSize` = `null`). Ήταν 1024 ⇒ απέρριπτε σιωπηλά μικρά έγκυρα αρχεία.
   */
  MIN_FILE_SIZE: 1,
  /**
   * 🏢 ENTERPRISE: Telegram Bot API technical constraint (NOT policy)
   * @see https://core.telegram.org/bots/api#getfile
   *
   * This is a TECHNICAL LIMITATION of Telegram's getFile API, not a policy decision.
   * Files > 20MB require alternative download methods (local bot server).
   *
   * POLICY should come from FILE_TYPE_CONFIG[type].maxSize
   * This constant is provided as DOCUMENTATION/REFERENCE only.
   *
   * @deprecated Use FILE_TYPE_CONFIG[type].maxSize for policy decisions.
   *             This constant documents API constraint, not policy.
   */
  TELEGRAM_API_CONSTRAINT: 20 * 1024 * 1024, // 20MB - Telegram getFile limit
} as const;

/**
 * Upload phases for progress tracking
 */
export const UPLOAD_PHASES = {
  VALIDATION: 'validation',
  UPLOAD: 'upload',
  PROCESSING: 'processing',
  COMPLETE: 'complete'
} as const;

export type UploadPhase = typeof UPLOAD_PHASES[keyof typeof UPLOAD_PHASES];

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * 🏢 ENTERPRISE: Build accept string from file type configurations
 * Eliminates hardcoded accept strings in components
 *
 * @param types - Array of file types to accept
 * @returns Accept string for HTML input element (e.g., "image/*,.pdf,.doc,.docx")
 */
export function buildAcceptString(types: FileType[]): string {
  const mimeTypes = new Set<string>();
  const extensions = new Set<string>();

  types.forEach(type => {
    const config = FILE_TYPE_CONFIG[type];
    config.mimeTypes.forEach(mime => mimeTypes.add(mime));
    config.extensions.forEach(ext => extensions.add(ext));
  });

  // Combine mime types and extensions
  return [...Array.from(mimeTypes), ...Array.from(extensions)].join(',');
}

/**
 * 🏢 ENTERPRISE: Get default accept string for documents
 * Common use case: images + PDFs + Office documents
 */
export const DEFAULT_DOCUMENT_ACCEPT = buildAcceptString(['image', 'pdf', 'document']);

/**
 * 🏢 ENTERPRISE: Get default accept string for photos only
 * Use for photo galleries, profile pictures
 */
export const DEFAULT_PHOTO_ACCEPT = buildAcceptString(['image']);

/**
 * 🏢 ENTERPRISE: Get default accept string for videos only
 * Use for video galleries, project videos
 */
export const DEFAULT_VIDEO_ACCEPT = buildAcceptString(['video']);


/**
 * 🏢 ENTERPRISE: Accept string for floorplans (DXF, PDF, images, Tekton .tek)
 * Use for construction floorplans and technical drawings.
 * ADR-526 Φ4: `.tek,.txt` mirrors the ribbon picker (`DxfViewerDialogs` accept)
 * so Tekton files (incl. `.tek.txt` exports) reach the Wizard upload step; the
 * real gatekeeper is `isTekFileName` inside `detectFloorplanFormat`.
 */
export const FLOORPLAN_ACCEPT = '.dxf,.pdf,.png,.jpg,.jpeg,.webp,.tek,.txt,application/pdf,application/dxf,image/vnd.dxf,image/png,image/jpeg,image/webp';
