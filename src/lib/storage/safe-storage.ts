/**
 * =============================================================================
 * SAFE STORAGE - SSR-SAFE localStorage UTILITIES
 * =============================================================================
 *
 * Centralized, SSR-safe localStorage operations with error handling
 * and a key registry to prevent typos and scattered magic strings.
 *
 * @module lib/storage/safe-storage
 */

// ============================================================================
// STORAGE KEYS REGISTRY (Main App)
// ============================================================================

export const STORAGE_KEYS = {
  // Language / i18n
  PREFERRED_LANGUAGE: 'preferred-language',

  // Workspace = ΟΡΓΑΝΙΣΜΟΣ (ADR-032). ⚠️ ΔΕΝ είναι η «δουλειά» — βλ. ACTIVE_JOB.
  ACTIVE_WORKSPACE: 'nestor_active_workspace_id',

  // Job = ΔΟΥΛΕΙΑ (ADR-748 Ε6.στ/Π-9) — ο άξονας 3, ανεξάρτητος του οργανισμού.
  // Ε5.β: από όλη τη λογική των δουλειών αποθηκεύεται **μόνο** ποια ήταν ενεργή·
  // η λίστα των διαθέσιμων υπολογίζεται ΠΑΝΤΑ ζωντανά (Ε5.α — καμία αντιγραφή).
  ACTIVE_JOB: 'nestor_active_job',

  // ADR-748 Φάση 3.5α — «μου το πρότεινες, είπα όχι» (prefix — append uid).
  // ⚠️ Ανά **χρήστη**, όχι καθολικό: σε κοινό μηχάνημα η άρνηση του ενός δεν
  // κλείνει το στόμα της εφαρμογής για τον επόμενο. Ίδιο μοτίβο με το
  // AUTH_PROFILE_COMPLETE_PREFIX παρακάτω.
  // Γνωστό όριο: ζει **ανά συσκευή**, όπως ΟΛΟ το Ε5.β σήμερα (ACTIVE_JOB).
  // Η μετακίνηση σε λογαριασμό ανήκει στη Φάση 4 — μαζί, όχι μόνο του.
  JOB_SUGGESTION_DISMISSED_PREFIX: 'nestor_job_suggestion_dismissed_',

  // User type
  USER_TYPE: 'geo-alert-user-type',

  // Error tracking
  ERROR_TRACKING_OPT_OUT: 'geo_alert_error_tracking_opt_out',
  ERROR_TRACKING_CONSENT: 'geo_alert_error_tracking_consent',
  ERROR_LOG: 'geo_alert_errors',

  // Product tour (prefix — append tour ID)
  PRODUCT_TOUR_PREFIX: 'pagonis_tour_dismissed_',

  // Auth (prefix — append uid)
  AUTH_GIVEN_NAME_PREFIX: 'givenName_',
  AUTH_FAMILY_NAME_PREFIX: 'familyName_',
  AUTH_PROFILE_COMPLETE_PREFIX: 'profile_complete_',

  // Legacy user blob
  USER: 'user',

  // Social platform analytics (ADR-209 Phase 8)
  SOCIAL_PLATFORM_ANALYTICS: 'social_platform_analytics',

  // ADR-660 Sec.5.10 - the unfinished listing of an anonymous owner.
  // NOT per-uid (unlike AUTH_PROFILE_COMPLETE_PREFIX): the whole point is that this
  // is written BEFORE any uid exists. Declared limit, not an oversight - see
  // `lib/owner-property/owner-property-draft-memory.ts` for what that costs and why
  // it is acceptable here but would not be for anything already owned.
  OWNER_PROPERTY_DRAFT: 'nestor_owner_property_draft',

  // ADR-882 — το ιστορικό αναζητήσεων τόπου («Ιστορικό αναζητήσεων» κάτω από το πεδίο).
  // Ανά **συσκευή**, όχι ανά uid — και ΜΟΝΟ του ανώνυμου: ο συνδεδεμένος κρατά το ιστορικό
  // στον λογαριασμό (Φάση 2, Firestore) και ΠΟΤΕ εδώ, ώστε μετά την αποσύνδεση ο επόμενος
  // στην ίδια συσκευή να μη το βλέπει. Σχήμα με `version` — `lib/geo/recent-place-searches-device.ts`.
  RECENT_PLACE_SEARCHES: 'nestor_recent_place_searches',

  // ADR-860 §Ε3 — **sessionStorage**, όχι localStorage: «ανανέωσα ήδη αυτή την καρτέλα για την
  // έκδοση X». Ανά καρτέλα επίτηδες — μια άλλη καρτέλα που αποτυγχάνει έχει δικό της δικαίωμα
  // σε ΜΙΑ ανανέωση. Η τιμή είναι το deploymentId του server ⇒ βρόχος δομικά αδύνατος.
  CHUNK_RECOVERY_RELOADED_FOR: 'nestor_chunk_recovery_reloaded_for',

  // ADR-884 Φ2στ-γ Γ2 — το πλάτος (px) και η απόκρυψη της στήλης κατόψεων της περιήγησης 360°.
  // Ανά **συσκευή**, όχι ανά αγγελία: είναι ιδιότητα της οθόνης του επισκέπτη (ADR-724 §5.3 — τα CAD
  // θυμούνται px). Σχήμα με έκδοση στο όνομα — `components/spatial-tour/viewer/tour-viewer-layout-store.ts`.
  TOUR_PLAN_COLUMN: 'nestor:tour-plan-column:v1',

  // ADR-840 Σ3 (§7.8) — το πλάτος του επιθεωρητή της κάτοψης ακινήτων, ανά **συσκευή** (ιδιότητα της οθόνης, όχι του
  // ακινήτου — px όπως τα CAD). Σχήμα: `components/ui/resizable-column-store.ts`.
  PROPERTY_INSPECTOR_COLUMN: 'nestor:property-inspector-column:v1',

  // ADR-957 §3.20 — το πλάτος/κλείσιμο του πάνελ ιδιοτήτων του επεξεργαστή βίντεο, ανά **συσκευή** (ιδιότητα της
  // οθόνης, όχι του βίντεο ή του χρήστη — όπως Premiere/DaVinci workspaces). Σχήμα: `components/ui/resizable-column-store.ts`.
  VIDEO_EDITOR_INSPECTOR_COLUMN: 'nestor:video-editor-inspector-column:v1',

  // ADR-912 §12.19 — το πλάτος του panel λεπτομερειών δίπλα στο πλέγμα (επαφές · έργα · κτίρια · …), ανά **συσκευή**:
  // ένα για όλη την κλάση, όπως το side peek της Notion. Σχήμα: `components/ui/resizable-column-store.ts`.
  DETAILS_PEEK_COLUMN: 'nestor:details-peek-column:v1',

  // ADR-928 §5.23 — το πλάτος (px) της **φόρμας** στους επεξεργαστές υπεργολαβίας (συμφωνητικό · ρήτρα · πρότυπο) και
  // αν είναι κρυμμένη («Μόνο έγγραφο»). Ανά **συσκευή**, ένα για τους τρεις: ιδιότητα της οθόνης, όπως ο inspector του
  // Figma. Σχήμα: `components/ui/resizable-column-store.ts`.
  SUBCONTRACT_EDITOR_FORM_COLUMN: 'nestor:subcontract-editor-form-column:v1',

  // ADR-928 §5.25 — το ζουμ της σελίδας εγγράφου (prefix — append uid): ο **τρόπος** («Προσαρμογή στο πλάτος» ή
  // χειροκίνητο %), όχι μόνο ένα ποσοστό. Ανά **χρήστη και συσκευή**, όπως το Word (τελευταίο ζουμ) και το Acrobat
  // (προτιμήσεις εγκατάστασης): το σωστό ζουμ είναι ιδιότητα της **οθόνης**. Σχήμα: `document/document-zoom-preference.ts`.
  DOCUMENT_ZOOM_PREFIX: 'nestor:document-zoom:v1:',

  // ADR-923 §5.15.2 (Θ.2α-3) — το πλευρικό πάνελ του `PdfCanvasViewer`: ανοιχτό; ποια καρτέλα (μικρογραφίες ·
  // περιεχόμενα); Ανά **συσκευή**, ένα για κάθε έντυπο, όπως το Acrobat· το `/PageMode` του ίδιου του εγγράφου νικά στο
  // άνοιγμά του. Σχήμα: `components/file-manager/usePdfSidebar.ts`.
  PDF_VIEWER_SIDEBAR: 'nestor:pdf-viewer-sidebar:v1',

  // ADR-930 — η ταξινόμηση μέσα στις στήλες της ροής πωλήσεων, ανά **συσκευή/χρήστη** (`PipelineSort`). Δική του
  // προτίμηση του καθενός — ποτέ κοινή σειρά (η χειροκίνητη σειρά ενός θα χαλούσε των άλλων).
  PIPELINE_SORT: 'nestor:crm-pipeline-sort:v1',

  // ADR-930 §3.11 — ποιες στήλες της ροής πωλήσεων είναι συμπτυγμένες, ανά **συσκευή** (HubSpot: προσωπικό, δεν αλλάζει
  // τον πίνακα κανενός άλλου). Μόνο οι ΡΗΤΕΣ επιλογές `{ [στάδιο]: boolean }` — σχήμα: `ui/sortable/use-kanban-collapse.ts`.
  PIPELINE_COLUMNS: 'nestor:crm-pipeline-columns:v1',

  // ADR-915 §41.6 — ο τελευταίος άξονας ομαδοποίησης του μητρώου λήξεων (κατάσταση · ακίνητο · είδος), ανά **συσκευή**,
  // όπως η ταξινόμηση της ροής (Linear: οι επιλογές προβολής είναι προσωπικές). Ισχύει ΜΟΝΟ όταν η διεύθυνση δεν λέει
  // `?group=` — σύνδεσμος με ρητό άξονα νικά πάντα. Σχήμα: `hooks/document-registry/useRegistryAddress.ts`.
  REGISTRY_GROUPING: 'nestor:document-registry-grouping:v1',

  // ADR-894 — η εγγραφή συνεδρίας **αυτού του browser** (prefix — append uid). localStorage και όχι
  // sessionStorage, επίτηδες: μία εγγραφή ανά **συσκευή** (Google «Your devices»), όχι μία ανά καρτέλα —
  // το sessionStorage γεννούσε νέα συνεδρία (και αίτημα τοποθεσίας) σε κάθε καρτέλα.
  ACTIVE_SESSION_PREFIX: 'nestor_active_session_',
} as const;

export type StorageKeyValue = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS];

// ============================================================================
// SSR-SAFE HELPERS
// ============================================================================

/**
 * Is `localStorage` usable right now? (SSR, private mode, disabled storage, locked quota.)
 *
 * Exported because it is the ONE question every storage wrapper must ask first, and the answer
 * cannot differ per wrapper. It used to exist as a byte-identical private copy in
 * `src/subapps/dxf-viewer/utils/storage-utils.ts` — two probes, one truth (surfaced by CHECK
 * 3.28 / N.18 on 2026-07-29).
 *
 * ⓘ The probe is a real write+remove, not a feature check: Safari private mode exposes
 * `localStorage` and throws only on write. That is why this cannot be reduced to
 * `typeof localStorage !== 'undefined'`.
 */
export function isStorageAvailable(area: StorageArea = 'local'): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const storage = storageFor(area);
    const test = '__storage_test__';
    storage.setItem(test, test);
    storage.removeItem(test);
    return true;
  } catch {
    return false;
  }
}

/**
 * ADR-860 §Ε3 — **`sessionStorage` με τον ΙΔΙΟ probe**, όχι δεύτερο. Το πρώτο δικαίωμα ανάγνωσης
 * `sessionStorage` στο repo θα γεννούσε αλλιώς αντίγραφο του `isStorageAvailable` — ακριβώς η
 * απόκλιση που το CHECK 3.28 έπιασε στο `dxf-viewer/utils/storage-utils.ts`.
 */
export type StorageArea = 'local' | 'session';

function storageFor(area: StorageArea): Storage {
  return area === 'session' ? window.sessionStorage : window.localStorage;
}

// ============================================================================
// PUBLIC API
// ============================================================================

/**
 * SSR-safe localStorage.getItem with JSON deserialization and fallback.
 * For plain strings, pass a string fallback. For objects/arrays, the value
 * is automatically JSON.parsed.
 */
export function safeGetItem(key: string, fallback: string): string;
export function safeGetItem<T>(key: string, fallback: T): T;
export function safeGetItem<T>(key: string, fallback: T): T {
  if (!isStorageAvailable()) return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;

    // If fallback is a string, return raw string (no JSON parsing)
    if (typeof fallback === 'string') return raw as T;

    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/**
 * SSR-safe localStorage.setItem with automatic JSON serialization for non-strings.
 * Returns true on success, false on failure (SSR, quota exceeded, etc.).
 */
export function safeSetItem(key: string, value: unknown): boolean {
  if (!isStorageAvailable()) return false;
  try {
    const serialized = typeof value === 'string' ? value : JSON.stringify(value);
    localStorage.setItem(key, serialized);
    return true;
  } catch {
    return false;
  }
}

/**
 * SSR-safe localStorage.removeItem.
 * Returns true on success, false on failure.
 */
export function safeRemoveItem(key: string): boolean {
  if (!isStorageAvailable()) return false;
  try {
    localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

/**
 * SSR-safe `sessionStorage.getItem` — **μόνο strings** (καμία ανάγκη για JSON σήμερα).
 * `null` όταν λείπει **ή** όταν ο χώρος δεν είναι διαθέσιμος: ο καλών δεν μπορεί να ξεχωρίσει τα
 * δύο, και γι' αυτό το `safeSessionSetItem` επιστρέφει `boolean`.
 */
export function safeSessionGetItem(key: string): string | null {
  if (!isStorageAvailable('session')) return null;
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

/** SSR-safe `sessionStorage.setItem`. `true` **μόνο** αν η εγγραφή έγινε πραγματικά. */
export function safeSessionSetItem(key: string, value: string): boolean {
  if (!isStorageAvailable('session')) return false;
  try {
    window.sessionStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/**
 * SSR-safe bulk removal of every key sharing a prefix. Returns how many were removed.
 *
 * Exists so that "forget an entire namespace" (a versioned key family such as
 * `nestor:floating-panel-geometry:v1:*`) does not require raw `localStorage` enumeration at
 * the call site — this module is the ONE place allowed to touch `localStorage` directly, and
 * a second access path would be exactly the duplication the module exists to prevent.
 *
 * ⚠️ Iterates over a **snapshot** of the key list: removing while walking `localStorage.key(i)`
 * shifts the remaining indices, which silently skips every other match.
 */
export function safeRemoveItemsByPrefix(prefix: string): number {
  if (!isStorageAvailable() || prefix.length === 0) return 0;
  try {
    const matches: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key !== null && key.startsWith(prefix)) matches.push(key);
    }
    for (const key of matches) localStorage.removeItem(key);
    return matches.length;
  } catch {
    return 0;
  }
}
