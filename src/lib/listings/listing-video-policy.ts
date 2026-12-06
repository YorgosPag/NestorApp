/**
 * @fileoverview **ΤΙ ΒΙΝΤΕΟ ΔΕΧΕΤΑΙ ΜΙΑ ΑΓΓΕΛΙΑ** — οι τρεις αριθμοί και η μία μορφή, γραμμένα **μία** φορά.
 * @related ADR-907 §10 (Φάση 4) · lib/media/mp4-boxes · storage.rules (`isListingVideoUpload`)
 * @module lib/listings/listing-video-policy
 *
 * 🔑 **ΚΑΘΑΡΟ MODULE, ΚΑΙ ΕΙΝΑΙ Ο ΛΟΓΟΣ ΥΠΑΡΞΗΣ ΤΟΥ**: την ίδια πολιτική τη ρωτούν **τρεις** — ο browser του εκδότη
 * πριν ανεβάσει ένα byte, ο κριτής «φεύγει ως βίντεο;» και ο ψήστης του δημόσιου ραφιού. Τρεις αντιγραφές του
 * «120» θα ήταν τρεις ευκαιρίες η οθόνη να πει «δεκτό» και ο διακομιστής «όχι».
 *
 * ⚠️ **Το `storage.rules` γράφει τα 100 MB και το `video/mp4` ΞΑΝΑ, αναγκαστικά** — η γλώσσα των κανόνων δεν εισάγει
 * TypeScript. Εκεί είναι **ποσόστωση χώρου**· εδώ είναι το **κριτήριο αποδοχής**. Αλλαγή εδώ χωρίς αλλαγή εκεί
 * (και ανάπτυξη, CHECK 3.86) αφήνει το ανέβασμα να αποτύχει με `storage/unauthorized`.
 */

import { codecAcceptanceRefusal, type CodecFamilyRefusal, type Mp4Limits } from '@/lib/media/mp4-boxes';
import type { FileRecord } from '@/types/file-record';

/**
 * Η **μία** μορφή που φεύγει στο κοινό. Το MIME είναι ό,τι **δήλωσε** ο browser· το αν τα bytes **είναι** MP4/H.264
 * το κρίνει ο αναγνώστης κουτιών πάνω στα ίδια τα bytes — ποτέ αυτή η συμβολοσειρά.
 */
export const LISTING_VIDEO_CONTENT_TYPE = 'video/mp4';

/** 100 MB και 2 λεπτά — η απόφαση προϊόντος της Φάσης 4, στη μορφή που ζητά ο αναγνώστης κουτιών. */
export const LISTING_VIDEO_LIMITS: Mp4Limits = {
  maxBytes: 100 * 1024 * 1024,
  maxDurationSec: 120,
};

/**
 * **Ένα** βίντεο ανά αγγελία.
 *
 * ⚠️ Δεν είναι δεύτερο όριο δίπλα στο `PUBLISHED_MEDIA_LIMIT` (που η Α14.4 απαγορεύει): εκείνο μετρά **πόσα αρχεία**
 * φεύγουν συνολικά, αυτό λέει ότι **ένα** από αυτά μπορεί να είναι βίντεο. Το βίντεο μετρά **και** στο συνολικό.
 */
export const LISTING_VIDEO_MAX_COUNT = 1;

/**
 * **Τι κάνει η επιλογή με βίντεο που ΞΕΡΟΥΜΕ ότι ο ψήστης θα αρνηθεί** — απόφαση προϊόντος (ADR-957 §3.9 Φ3 Β4).
 *
 * `'exclude'` ⇒ δεν πιάνει τη μία θέση βίντεο· την παίρνει το επόμενο έγκυρο. Ο Zillow/Idealista απορρίπτουν στο
 * ανέβασμα· εμείς δεν μεταγλωττίζουμε, άρα ένα HEVC στη θέση θα δημοσίευε αγγελία **χωρίς** βίντεο ενώ έγκυρο υπήρχε.
 * Η αιτία δεν χάνεται: ο ίδιος {@link knownListingVideoRefusal} την ονομάζει για την οθόνη.
 * `'warn'` ⇒ επιλέγεται όπως πριν τον Β4 (ο ψήστης αρνείται αργότερα). ⚠️ Τη διαβάζει **μόνο** ο κριτής
 * `isDeliverableListingVideo`· η άγκυρα `listing-video-known-refusal.test.ts` εκτελεί και τις δύο τιμές.
 */
export const LISTING_VIDEO_KNOWN_REFUSAL: 'exclude' | 'warn' = 'exclude';

/**
 * **Ξέρουμε ήδη, χωρίς bytes, ότι ο ψήστης θα αρνηθεί αυτό το βίντεο;** — η αιτία με το όνομά της, ή `null`.
 *
 * Διαβάζει το `FileRecord.videoFacts` (ο ΕΝΑΣ γραφέας: trigger + συμπλήρωση) και ρωτά την **ίδια** κρίση με τον ψήστη
 * (`codecAcceptanceRefusal`). Απόν (δεν μετρήθηκε) **ή** `null` (δεν διαβάζεται ως ISO-BMFF) ⇒ `null`: αποφασίζει ο
 * ψήστης, όπως πριν. ⚠️ Λέει μόνο **«σίγουρα όχι»**, ποτέ «σίγουρα ναι» — προφίλ, ήχος, όρια μένουν στα bytes.
 */
export function knownListingVideoRefusal(file: Pick<FileRecord, 'videoFacts'>): CodecFamilyRefusal | null {
  const facts = file.videoFacts;
  return facts === undefined || facts === null ? null : codecAcceptanceRefusal(facts.codec);
}
