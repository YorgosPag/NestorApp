/**
 * =============================================================================
 * ΠΟΙΟ URL ΔΕΙΧΝΕΙ ΑΥΤΟ ΤΟ ΑΡΧΕΙΟ; — ο ΕΝΑΣ αναγνώστης του πελάτη
 * =============================================================================
 *
 * **Το ερώτημα**: *«Έχω ένα `FileRecord` στο χέρι — με ποιο URL ζητώ τα bytes του για να τα
 * **δείξω**;»* — και **μόνο** αυτό.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * 🔴 ΓΙΑΤΙ ΧΡΕΙΑΣΤΗΚΕ — ΜΕΤΡΗΜΕΝΟ 2026-10-01
 * ─────────────────────────────────────────────────────────────────────────────
 * Κάθε αναγνώστης έγραφε `file.downloadUrl` — **36 αρχεία / 92 σημεία**. Αλλά το `downloadUrl` είναι
 * **παράγωγο** του `storagePath` (+ `storagePlacement`), όχι αλήθεια: εγγραφές από seed, παλιές ροές ή
 * διορθώσεις στο χέρι **δεν το έχουν**, ενώ τα bytes **υπάρχουν**. Μετρημένο: το ακίνητο
 * `prop_48a7caf6…` έχει **2** έτοιμες φωτογραφίες (2,0 MB / 3,3 MB στο Storage) χωρίς `downloadUrl` ⇒ η
 * κεφαλίδα έδειχνε εικονίδιο-σπίτι και η καρτέλα «Φωτογραφίες» τις **έκρυβε**.
 *
 * 🏆 **Πρακτική GCS / Figma / Zillow CDN**: η βάση κρατά το **όνομα του αντικειμένου**· το URL είναι
 * **συνάρτηση** του ονόματος. Εδώ η συνάρτηση υπάρχει ήδη — ο **ένας** γραφέας `buildProxyUrl` — και ο
 * αναγνώστης απλώς **τον ρωτά**. Κανένας δεύτερος builder.
 *
 * ⚠️ **ΔΕΝ ρωτά «επιτρέπεται;»**: αυτό το κρίνει ο proxy (`/api/storage/file`, μισθωτής από το μονοπάτι).
 * Μια πρόβλεψη εδώ θα ήταν **δεύτερος κριτής**, ελεύθερος να διαφωνήσει με τον πρώτο (μάθημα
 * `storage-path-custody`). Ο αναγνώστης λέει **ποιο** URL· ο proxy λέει **αν**.
 *
 * 🔒 **Η μία ερώτηση που ΚΑΝΕΙ (ADR-963 §4.10)**: *«υπάρχει γενικό URL για αυτό το μονοπάτι;»* — και τη ρωτά τον **ΕΝΑ**
 * κριτή διαδρομής ({@link isServedOnlyByOwnDoor} → `storagePathCustody`), όχι δική του πρόβλεψη. Διαδρομή `server-only`
 * (π.χ. βεβαίωση τράπεζας) **δεν** σερβίρεται ποτέ από τον proxy, για κανέναν· ένα URL προς αυτόν θα ήταν σίγουρο 403.
 * Πρότυπο Stripe: αρχείο σκοπού `identity_document` δεν έχει `url`· τα bytes δίνονται μόνο από τη δική του πόρτα
 * (βραχύβιος σύνδεσμος με ίχνος).
 *
 * 🔑 **Ονομασμένη έκβαση, ποτέ σιωπηλό `undefined`**: «δεν υπάρχει μονοπάτι» (π.χ. μετά από purge) και
 * «άγνωστη θέση bytes» (ADR-895 — ποτέ μαντεψιά κάδου) είναι **διαφορετικές** αιτίες, με διαφορετικό log.
 *
 * ⚠️ **Καθαρό module** — κανένα I/O, κανένα React· εισάγεται από πελάτη και διακομιστή.
 *
 * @module lib/files/file-display-url
 * @see lib/storage/storage-object-url — ο γραφέας (`buildProxyUrl`) και ο αντίστροφος αναγνώστης
 * @see lib/files/file-storage-placement — η θέση bytes (ADR-895)
 */

import {
  buildProxyPreview,
  buildProxyUrl,
  storageObjectFromUrl,
  type ProxyImagePreview,
} from '@/lib/storage/storage-object-url';

import { imageDimensionsOf, type ImageDimensions } from '@/lib/images/image-dimensions';
import { storagePathCustody } from '@/lib/storage/storage-path-custody';

import { isPreviewableContentType } from './file-preview-ladder';

import { fileStoragePlacementOf, isFileStoragePlacement } from './file-storage-placement';

/** Ό,τι χρειάζεται από μια εγγραφή — **δομικό**, ώστε να το ικανοποιεί κάθε `FileRecord` ή προβολή του. */
export interface FileDisplayUrlSubject {
  readonly downloadUrl?: string | null;
  readonly storagePath?: string | null;
  readonly storagePlacement?: unknown;
  /** Ο τύπος των bytes — αποφασίζει αν υπάρχει προεπισκόπηση (ADR-899). */
  readonly contentType?: string | null;
  /** Διαστάσεις θεατή από τον γραφέα του ανεβάσματος (ADR-899 §3.7) — ωμή τιμή, διαβάζεται με `imageDimensionsOf`. */
  readonly imageDimensions?: unknown;
}

/** Γιατί δεν βγήκε URL. **Κλειστό σύνολο.** */
export type FileDisplayUrlGap =
  /** Ούτε `downloadUrl` ούτε `storagePath` — π.χ. εγγραφή μετά από purge/GDPR. */
  | 'no-storage-path'
  /** Το `storagePlacement` έχει τιμή εκτός λεξιλογίου (ADR-895) — ο κάδος **δεν** μαντεύεται. */
  | 'unknown-placement'
  /** Η διαδρομή είναι `server-only` (ADR-963 §4.10) — τα bytes δίνονται μόνο από τη δική τους πόρτα, ποτέ από τον proxy. */
  | 'own-door-only';

export type FileDisplayUrl =
  | {
      readonly kind: 'url';
      readonly url: string;
      /**
       * `stored` = το `downloadUrl` της εγγραφής · `derived` = παράχθηκε από το `storagePath` (δεν υπήρχε `downloadUrl`) ·
       * `realigned` = υπήρχε `downloadUrl`, αλλά ονόμαζε **άλλο αντικείμενο** από το `storagePath` ⇒ παράχθηκε από
       * το `storagePath` (ADR-899 §9 θέμα 9). Για παρατηρησιμότητα.
       */
      readonly origin: 'stored' | 'derived' | 'realigned';
      /**
       * Παράγωγα κατ' απαίτηση (`src` + `srcset`, ADR-899) — `null` όταν ο τύπος δεν προεπισκοπείται
       * ή δεν υπάρχει μονοπάτι. Ανεξάρτητο από το `downloadUrl`: ό,τι έχει όνομα αντικειμένου έχει κλίμακα.
       * Το `url` μένει **το αρχείο** (λήψη/άνοιγμα)· το `preview` είναι **η εικόνα που δείχνεται**.
       */
      readonly preview: ProxyImagePreview | null;
      /** Διαστάσεις θεατή **μόνο** όταν μετρήθηκαν — ποτέ επινοημένη αναλογία (ADR-899 §3.7). */
      readonly dimensions: ImageDimensions | null;
    }
  | { readonly kind: 'unavailable'; readonly why: FileDisplayUrlGap };

const nonEmpty = (value: string | null | undefined): value is string =>
  typeof value === 'string' && value.trim().length > 0;

/**
 * **Ονομάζει το αποθηκευμένο URL άλλο αντικείμενο από το `storagePath`;**
 *
 * 🔴 ADR-899 §9 θέμα 9 — μετρημένο 2026-10-05: σε **13 από τις 14** εγγραφές CAD το `downloadUrl` δείχνει στο
 * **παράγωγο** (`….scene.json`, το γράφει το autosave του DXF Viewer) ενώ το `storagePath` δείχνει στο **πρωτότυπο**
 * (`….dxf`)· σε **0 από τις 22** υπόλοιπες. Η εγγραφή είναι **το αρχείο** — άρα την ταυτότητα των bytes τη λέει το
 * `storagePath` (αυτό διαβάζει και ο διακομιστής στη λήψη), και ένα URL που ονομάζει κάτι άλλο είναι URL **συνοδευτικού**.
 *
 * ⚠️ Ρωτά **αντικείμενο**, ποτέ `ext === 'dxf'`: η κλάση είναι «δύο πεδία που διαφωνούν», όχι «ένας τύπος αρχείου».
 * URL που ο **ένας** αντίστροφος αναγνώστης δεν καταλαβαίνει (παλιό URL τρίτου) **δεν** κρίνεται — μένει ως έχει.
 */
function storedUrlNamesAnotherObject(downloadUrl: string, storagePath: string): boolean {
  const named = storageObjectFromUrl(downloadUrl);
  return named.outcome === 'object' && named.storagePath !== storagePath;
}

/**
 * **Δίνονται τα bytes αυτού του μονοπατιού ΜΟΝΟ από τη δική τους πόρτα;** — η απάντηση του ΕΝΑ κριτή διαδρομής
 * (`server-only`), ποτέ τοπική πρόβλεψη. Τη ρωτούν ο αναγνώστης (καμία εμφάνιση) **και** ο γραφέας της εγγραφής
 * (κανένα `downloadUrl` που θα ήταν σίγουρο 403).
 */
export function isServedOnlyByOwnDoor(storagePath: string | null | undefined): boolean {
  return nonEmpty(storagePath) && storagePathCustody(storagePath).kind === 'server-only';
}

/**
 * **Με ποιο URL δείχνεται αυτό το αρχείο;**
 *
 * 0. Διαδρομή `server-only` ⇒ ονομασμένη απουσία, **πριν** από κάθε αποθηκευμένο URL (εγγραφή που γράφτηκε πριν
 *    κλείσει η πόρτα κρατά ακόμη URL προς τον proxy).
 * 1. Αποθηκευμένο `downloadUrl` που **δεν διαφωνεί** με το `storagePath` ⇒ αυτό, αυτούσιο (μπορεί να είναι και
 *    παλιό URL τρίτου — δεν ξαναγράφεται).
 * 2. Αλλιώς `storagePath` ⇒ το proxy URL του **ενός** γραφέα, με τη θέση bytes της εγγραφής (`derived` όταν δεν
 *    υπήρχε `downloadUrl`, `realigned` όταν υπήρχε και ονόμαζε άλλο αντικείμενο).
 * 3. Αλλιώς ονομασμένη απουσία.
 */
export function fileDisplayUrlOf(record: FileDisplayUrlSubject): FileDisplayUrl {
  if (isServedOnlyByOwnDoor(record.storagePath)) return { kind: 'unavailable', why: 'own-door-only' };
  const placement = record.storagePlacement;
  const knownPlacement = placement === undefined || placement === null || isFileStoragePlacement(placement);
  const dimensions = imageDimensionsOf(record.imageDimensions);
  const preview =
    nonEmpty(record.storagePath) && knownPlacement && isPreviewableContentType(record.contentType)
      ? buildProxyPreview(record.storagePath, fileStoragePlacementOf(record), dimensions)
      : null;

  const stored = nonEmpty(record.downloadUrl) ? record.downloadUrl : null;
  const disagrees =
    stored !== null && nonEmpty(record.storagePath) && storedUrlNamesAnotherObject(stored, record.storagePath);
  if (stored !== null && !disagrees) return { kind: 'url', url: stored, origin: 'stored', preview, dimensions };
  if (!nonEmpty(record.storagePath)) return { kind: 'unavailable', why: 'no-storage-path' };
  if (!knownPlacement) return { kind: 'unavailable', why: 'unknown-placement' };
  return {
    kind: 'url',
    url: buildProxyUrl(record.storagePath, fileStoragePlacementOf(record)),
    origin: disagrees ? 'realigned' : 'derived',
    preview,
    dimensions,
  };
}

/** Συντόμευση για οθόνες: το URL ή `null` — ⚠️ μόνο όπου η αιτία της απουσίας δεν αλλάζει τι δείχνεται. */
export function fileDisplayUrl(record: FileDisplayUrlSubject): string | null {
  const resolved = fileDisplayUrlOf(record);
  return resolved.kind === 'url' ? resolved.url : null;
}
