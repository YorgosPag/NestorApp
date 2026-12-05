// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/lib/images/image-focal-point.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:0ceb63160a0c7bf56d160293098cbce3b8a8e4ed3029453e0ee9b8d2e00b5cc2

/**
 * @fileoverview 🎯 **Ο ΚΙΝΗΤΗΡΑΣ ΤΟΥ ΑΥΤΟΜΑΤΟΥ ΣΗΜΕΙΟΥ ΕΣΤΙΑΣΗΣ** — στρατηγική `attention` του libvips (ADR-880 · ADR-957 §3.25 Β4).
 * @module lib/images/image-focal-point
 * @related services/listings/public-shelf-focal-point (δέσιμο εφαρμογής: ράφι · πρόταση επεξεργαστή) ·
 *          functions/storage/image-dimensions-onfinalize (δέσιμο Cloud Functions: γεγονός του asset στο ανέβασμα)
 *
 * 🔑 **ΕΝΑΣ κινητήρας, δύο runtimes** (ADR-874): ο ίδιος κώδικας τρέχει στην εφαρμογή και στα Cloud Functions. Γι' αυτό
 *    είναι **καθαρός**: το `sharp` **εγχέεται** (ίδιο ιδίωμα με το `readMetadata` του `stored-image-dimensions`) — τα
 *    δύο `package.json` το δηλώνουν σε διαφορετικό εύρος, άρα δεν μπαίνει στα `packages` της προβολής (CHECK 3.65).
 *    Μετακινήθηκε αυτούσιο από το `services/listings/public-shelf-focal-point`· **καμία** αλλαγή συμπεριφοράς.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔴 ΤΡΕΙΣ ΠΑΓΙΔΕΣ ΤΟΥ `attentionX/Y` — ΜΕΤΡΗΜΕΝΕΣ (sharp 0.35.3 · libvips 8.18.3, 2026-09-24)
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Το `info` του `toBuffer` δίνει όντως `attentionX/attentionY` *(«the focal point of the cropped
 * region»)*. Η αφελής χρήση όμως **λέει ψέματα** με τρεις τρόπους:
 *
 * 1. **JPEG ≠ PNG.** Με shrink-on-load οι συντεταγμένες βγαίνουν σε **άλλο** σύστημα από το
 *    κλιμακωμένο: ίδια εικόνα 1774×887, στόχος 128² → `864` σε JPEG, `216` σε PNG. Κανονικοποίηση
 *    με το «αναμενόμενο» μέγεθος θα έδινε `x = 1,69` — **έξω από την εικόνα**.
 * 2. **Επίπεδη εικόνα ⇒ `(0,0)`** — η πάνω-αριστερή γωνία, όχι «κανένα σήμα».
 * 3. **Καμία περικοπή ⇒ κανένα `attention`**: αν ο στόχος έχει την αναλογία της εικόνας, το πεδίο λείπει.
 *
 * ✅ **Η μέθοδος**: αποκωδικοποίηση σε **ωμό** buffer γνωστού μεγέθους (≤512 — καμία συμπίεση
 * ⇒ κανένα shrink-on-load στο δεύτερο βήμα), και `attention` σε στόχο **W × H/2** (πάντα περικοπή).
 * Το libvips υπολογίζει το σημείο **σε όλη την εικόνα** (μέγιστο θολωμένου χάρτη προσοχής), άρα η
 * περικοπή του ύψους **δεν** περιορίζει το `x`. Επαληθευμένο: JPEG ≡ PNG · κάθετη (0,69·0,19 για
 * θέμα στο 0,70·0,20) · τετράγωνη · οριζόντια · πραγματικός ήρωας → πάνω στο κτίριο.
 *
 * ⚠️ **ΔΕΝ ΠΕΤΑ ΠΟΤΕ.** Το σημείο εστίασης είναι **βελτίωση** της παρουσίασης· αποτυχία του δεν
 * επιτρέπεται να εμποδίσει δημοσίευση ή ανέβασμα. `null` ⇒ «κανένα σήμα» (ο αναγνώστης κόβει στο κέντρο).
 * ⚖️ **Πρόταση, όχι κρίση** (ADR-880 §6.3): ο άνθρωπος υπερισχύει πάντα (`resolvePhotoFocalPoint`).
 */

/** Σημείο κανονικοποιημένο: `x` από αριστερά, `y` από πάνω, ∈ [0,1] — δομικά ίδιο με το `PhotoFocalPoint`. */
export interface ImageFocalPoint {
  readonly x: number;
  readonly y: number;
}

/** Ό,τι επιστρέφει ο αγωγός για το ωμό αντίγραφο και για την περικοπή προσοχής (υποσύνολο του `OutputInfo`). */
interface FocalOutputInfo {
  readonly width: number;
  readonly height: number;
  readonly channels: 1 | 2 | 3 | 4;
  readonly attentionX?: number;
  readonly attentionY?: number;
}

interface FocalResizeOptions {
  readonly width?: number;
  readonly height?: number;
  readonly fit?: 'inside' | 'cover';
  readonly position?: 'attention';
  readonly withoutEnlargement?: boolean;
}

/** **Το υποσύνολο του `sharp.Sharp` που χρησιμοποιεί ο κινητήρας** — δομικό, ώστε κάθε runtime να δίνει το δικό του `sharp`. */
interface FocalPipeline {
  clone(): FocalPipeline;
  rotate(): FocalPipeline;
  resize(options: FocalResizeOptions): FocalPipeline;
  resize(width: number, height: number, options: FocalResizeOptions): FocalPipeline;
  removeAlpha(): FocalPipeline;
  toColourspace(colourspace: string): FocalPipeline;
  raw(options: { depth: 'uchar' }): FocalPipeline;
  toBuffer(options: { resolveWithObject: true }): Promise<{ data: Uint8Array; info: FocalOutputInfo }>;
}

/** Ο κατασκευαστής αγωγού — το ίδιο το `sharp` του runtime. */
type FocalSharp = (
  input: Uint8Array,
  options: { failOn: 'error' } | { raw: { width: number; height: number; channels: 1 | 2 | 3 | 4 } },
) => FocalPipeline;

/** Ο δεκτής της αποτυχίας (το δέσιμο της εφαρμογής καταγράφει· τα Functions σιωπούν — το σημείο είναι βελτίωση). */
type FocalFailureReport = (error: unknown) => void;

/** Οι δύο είσοδοι του κινητήρα. */
interface FocalPointDetector {
  /**
   * **Το σημείο προσοχής ενός αγωγού ΗΔΗ στραμμένου** (`.rotate()` έχει εφαρμοστεί). Δέχεται **αγωγό**, όχι bytes, ώστε
   * ο καθαριστής να το ρωτήσει πάνω στην **ίδια** αποκωδικοποίηση που θα κωδικοποιήσει.
   */
  readonly detectFocalPoint: (pipeline: FocalPipeline) => Promise<ImageFocalPoint | null>;
  /** **Από bytes** — στρέφει κατά EXIF εδώ, **μία** φορά. */
  readonly detectFocalPointInBytes: (bytes: Uint8Array) => Promise<ImageFocalPoint | null>;
}

/**
 * **Η ακμή του ωμού αντιγράφου εργασίας.** Το libvips δουλεύει τον χάρτη προσοχής σε ~1/8
 * ⇒ στα 512 η ανάλυση είναι ~1/64 της εικόνας — πολύ πιο λεπτή από το βήμα 5% της απόδοσης.
 * Και το κόστος είναι ~1MB μνήμης, όσο κι αν είναι μεγάλο το πρωτότυπο του χρήστη.
 */
const WORKING_EDGE_PX = 512;

/** Κάτω από αυτό δεν υπάρχει περιθώριο περικοπής — ούτε νόημα εστίασης. */
const MIN_WORKING_EDGE_PX = 8;

/** Τρία δεκαδικά: σταθερό μεταδεδομένο (ντετερμινισμός) και ακρίβεια 0,1% — άφθονη. */
const PRECISION = 1000;

function normalised(value: number, extent: number): number {
  const fraction = Math.min(1, Math.max(0, value / extent));
  return Math.round(fraction * PRECISION) / PRECISION;
}

/** Το δεύτερο βήμα: περικοπή W × H/2 πάνω στο ωμό αντίγραφο ⇒ `attentionX/Y` στο **δικό του** σύστημα. */
async function attentionOfRaw(sharp: FocalSharp, data: Uint8Array, raw: FocalOutputInfo): Promise<ImageFocalPoint | null> {
  const { width, height, channels } = raw;
  const { info } = await sharp(data, { raw: { width, height, channels } })
    .resize(width, Math.floor(height / 2), { fit: 'cover', position: 'attention' })
    .toBuffer({ resolveWithObject: true });

  const { attentionX, attentionY } = info;
  if (attentionX === undefined || attentionY === undefined) return null;
  // Παγίδα 2: ο χάρτης προσοχής δεν βρήκε τίποτα ⇒ η γωνία. «Κανένα σήμα», όχι «πάνω αριστερά».
  if (attentionX === 0 && attentionY === 0) return null;

  return { x: normalised(attentionX, width), y: normalised(attentionY, height) };
}

/** **Ο κινητήρας, δεμένος στο `sharp` ενός runtime.** */
export function focalPointDetector(sharp: FocalSharp, report?: FocalFailureReport): FocalPointDetector {
  const detectFocalPoint = async (pipeline: FocalPipeline): Promise<ImageFocalPoint | null> => {
    try {
      const { data, info } = await pipeline
        .clone()
        .resize({ width: WORKING_EDGE_PX, height: WORKING_EDGE_PX, fit: 'inside', withoutEnlargement: true })
        .removeAlpha()
        .toColourspace('srgb')
        .raw({ depth: 'uchar' })
        .toBuffer({ resolveWithObject: true });

      if (info.width < MIN_WORKING_EDGE_PX || info.height < MIN_WORKING_EDGE_PX) return null;
      return await attentionOfRaw(sharp, data, info);
    } catch (error) {
      report?.(error);
      return null;
    }
  };

  const detectFocalPointInBytes = async (bytes: Uint8Array): Promise<ImageFocalPoint | null> => {
    if (bytes.length === 0) return null;
    try {
      return await detectFocalPoint(sharp(bytes, { failOn: 'error' }).rotate());
    } catch {
      return null;
    }
  };

  return { detectFocalPoint, detectFocalPointInBytes };
}
