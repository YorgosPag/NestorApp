// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/lib/media/video-facts.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:f9acfd4ad75585286f277d77876a5df3c027e53ca05c968cd7d05b49808bc50f

/**
 * @fileoverview 🎬 **ΤΟ ΣΥΜΒΟΛΑΙΟ `FileRecord.videoFacts`** — τι μετρά ο server για κάθε βίντεο ISO-BMFF (ADR-957 §3.9 Φ3 Β2).
 * @module lib/media/video-facts
 * @related lib/media/mp4-boxes (`describeMp4` — ο αναγνώστης που ΣΥΜΜΟΡΦΩΝΕΤΑΙ) · lib/images/stored-image-dimensions
 *          (ο ΕΝΑΣ γραφέας) · types/file-record (`videoFacts`) · firestore.rules `measuredKeys()`
 *
 * 🔑 **Ρητό, όχι «ό,τι δίνει ο αναγνώστης»**: το σχήμα είναι συμβόλαιο της βάσης, των κανόνων και κάθε μελλοντικού
 *   αναγνώστη. Νέο πεδίο του `describeMp4` **δεν** περνά στη βάση: το `videoFactsOf` διαλέγει **ονομαστικά** τα κλειδιά
 *   του {@link VIDEO_FACT_KEYS}, και η άγκυρα (`video-facts.test.ts` Σ1) κοκκινίζει ώστε η προσθήκη να γίνει απόφαση.
 * 📏 **Μονάδες = του αναγνώστη, καμία μετατροπή** (όπως το `imageDimensions`): `durationSec` (double) — η ΜΙΑ μονάδα
 *   διάρκειας βίντεο του έργου (`PublishedVideoFile.durationSec`, ράφι, structured data). Το `durationMillis` του
 *   Drive/YouTube είναι τέχνημα του JSON int64-ως-string· στο Firestore δεν υπάρχει.
 * 🧭 **Τρεις καταστάσεις στην εγγραφή**: απόν = δεν μετρήθηκε · `null` = μετρήθηκε, δεν διαβάζεται ως βίντεο ISO-BMFF ·
 *   αντικείμενο = τα γεγονότα. Καμία sentinel τιμή (όχι `-1` όπως το Mux).
 * ⚡ **`fastStart` ΜΕΣΑ, αλλά δεν είναι κριτήριο αποδοχής**: η αγγελία δέχεται και μη-fast-start βίντεο και τα
 *   αναδιατάσσει στη δημοσίευση (`planFastStart`). Μένει επειδή βγαίνει δωρεάν από την ίδια ανάγνωση `moov` — η
 *   παράλειψη θα κόστιζε δεύτερη συμπλήρωση όλων των βίντεο τη μέρα που θα αποκτήσει καταναλωτή.
 * ⚠️ **Καθαρό** — προβάλλεται στα Cloud Functions (ADR-874, πύλη 3.93).
 */

import { mediaTypeOf } from '../images/image-dimensions';
import type { Mp4Description, VideoCodecFamily } from './mp4-boxes';

/** Ό,τι **είναι** ένα αποθηκευμένο βίντεο — περιγραφή, ποτέ κρίση αποδοχής. */
export interface VideoFacts {
  readonly codec: VideoCodecFamily;
  /** Δευτερόλεπτα (double), από το `mvhd`. */
  readonly durationSec: number;
  /** Pixel **όπως προβάλλονται** — κατακόρυφο βίντεο κινητού έχει ήδη αντιστραμμένα πλάτος/ύψος. */
  readonly width: number;
  readonly height: number;
  /** Το `moov` προηγείται των δειγμάτων ⇒ παίζει πριν κατέβει ολόκληρο. */
  readonly fastStart: boolean;
}

/** Τα κλειδιά του συμβολαίου — **κλειστό** σύνολο· ο μεταγλωττιστής απαιτεί να είναι **όλα** και **μόνο** αυτά. */
export const VIDEO_FACT_KEYS = ['codec', 'durationSec', 'width', 'height', 'fastStart'] as const satisfies readonly (keyof VideoFacts)[];

/** Μεταγλωττιστικός φράχτης: κλειδί του `VideoFacts` που λείπει από τη λίστα ⇒ σφάλμα τύπου εδώ. */
type MissingFactKey = Exclude<keyof VideoFacts, (typeof VIDEO_FACT_KEYS)[number]>;
const ALL_FACT_KEYS_LISTED: MissingFactKey extends never ? true : never = true;
void ALL_FACT_KEYS_LISTED;

/** Η περιγραφή του αναγνώστη **συμμορφώνεται** στο συμβόλαιο (σφάλμα τύπου αν αποκλίνει τύπος κοινού πεδίου). */
type ReaderDescription = Mp4Description['description'];

/** Περιγραφή ⇒ συμβόλαιο: **ονομαστική** επιλογή, ώστε νέο πεδίο του αναγνώστη να μη φτάσει σιωπηλά στη βάση. */
export function videoFactsOf(description: ReaderDescription): VideoFacts {
  const { codec, durationSec, width, height, fastStart } = description;
  return { codec, durationSec, width, height, fastStart };
}

/**
 * Οι τύποι βίντεο που μετριούνται — **ISO-BMFF** (`ftyp` + `moov`), τα `videoMime` των οικογενειών `mp4` και `mov` του
 * `lib/files/content-signature` (η άγκυρα Σ2 τα κρατά ίσα· το μητρώο δεν προβάλλεται, εξαρτάται από `config/`).
 * WebM/MKV (Matroska) **δεν** μετριούνται — ο αναγνώστης δεν τα διαβάζει ⇒ το πεδίο μένει απόν.
 */
export const ISO_BMFF_VIDEO_CONTENT_TYPES: readonly string[] = ['video/mp4', 'video/quicktime'];

/** `Video/MP4; codecs=…` ⇒ `video/mp4` — η ΙΔΙΑ κανονικοποίηση με το `isRasterImageContentType`. */
export function isIsoBmffVideoContentType(contentType: unknown): boolean {
  return typeof contentType === 'string' && ISO_BMFF_VIDEO_CONTENT_TYPES.includes(mediaTypeOf(contentType));
}

/** Συμφωνεί η αποθηκευμένη τιμή με τη μέτρηση; `null` συμφωνεί μόνο με `null` — ιδεμποτία του γραφέα. */
export function sameVideoFacts(stored: unknown, measured: VideoFacts | null): boolean {
  if (measured === null || stored === null || typeof stored !== 'object') return stored === measured;
  const record = stored as Readonly<Record<string, unknown>>;
  return VIDEO_FACT_KEYS.every((key) => record[key] === measured[key]);
}
