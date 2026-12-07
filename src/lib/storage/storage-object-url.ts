/**
 * =============================================================================
 * ΠΟΙΟ ΑΝΤΙΚΕΙΜΕΝΟ ΔΕΙΧΝΕΙ ΑΥΤΟ ΤΟ URL; — ο ΕΝΑΣ αναγνώστης (ADR-862 Φ0 Β8)
 * =============================================================================
 *
 * **Το ερώτημα**: *«Αυτή η συμβολοσειρά URL, σε ποιο **object name** του bucket
 * αντιστοιχεί;»* — και **μόνο** αυτό.
 *
 * ⚠️ **ΔΕΝ ρωτά «επιτρέπεται;»** (αυτό είναι ο `storage-path-custody`) και **δεν
 * ρωτά «είναι ασφαλές να το κατεβάσω;»** (αυτό είναι ο `validateFetchUrl` του
 * `lib/security/path-sanitizer`, ADR-252 AR-M3). **Τρία ερωτήματα, τρεις
 * απαντητές** — ο καλών τα αλυσοδένει, κανένας δεν ντύνεται τον άλλον.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * 🔴 ΓΙΑΤΙ ΧΡΕΙΑΣΤΗΚΕ — ΤΡΕΙΣ ΜΙΣΕΣ ΥΛΟΠΟΙΗΣΕΙΣ, ΚΑΜΙΑ ΠΛΗΡΗΣ
 * ─────────────────────────────────────────────────────────────────────────────
 * Μετρημένο 2026-09-16 — το ίδιο ερώτημα απαντιόταν σε **τρία** σημεία, κάθε ένα
 * για **ένα** σχήμα:
 *
 * | πού | σχήμα που ξέρει | τι δεν ξέρει |
 * |---|---|---|
 * | `lib/firebaseAdmin-storage.ts:34` | `storage.googleapis.com/{bucket}/…` | το `firebasestorage` σχήμα — **πετά** |
 * | `components/…/floorplan-pdf-renderer.ts:47` | `firebasestorage…/v0/b/{b}/o/{enc}` | client-side· δεν είναι εξαγόμενο |
 * | `api/admin/migrations/normalize-storage-paths:125` | αντικατάσταση **μέσα** στο URL | δεν εξάγει path |
 *
 * ⇒ Καμία δεν μπορούσε να γίνει ο φρουρός του `/api/download`, που δέχεται **ό,τι
 * URL κι αν έχει ο πελάτης στο χέρι**. Το να γραφόταν **τέταρτη** τοπική θα ήταν
 * ακριβώς ο N.18 *(«κεντρικοποιείς το Α και γράφεις Β+Γ ως δίδυμα»)*.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * 🔑 ΤΟ ΤΕΤΑΡΤΟ ΣΧΗΜΑ ΕΙΝΑΙ ΔΙΚΟ ΜΑΣ, ΚΑΙ ΕΙΝΑΙ ΤΟ ΠΙΟ ΣΗΜΑΝΤΙΚΟ
 * ─────────────────────────────────────────────────────────────────────────────
 * Το {@link buildProxyUrl} (σε αυτό το αρχείο, 2026-10-01 — πριν: `public-upload.service`)
 * παράγει `/api/storage/file/{encodedSegments}` — **same-origin**, και είναι η
 * μορφή που κουβαλούν τα νεότερα `downloadUrl`. Χωρίς αυτό το σχήμα, ο φρουρός θα
 * έλεγε «δεν αναγνωρίζω» για τα **δικά μας** URL.
 *
 * ⛔ **ΤΟ ΠΡΟΘΕΜΑ ΔΕΝ ΓΡΑΦΕΤΑΙ ΕΔΩ ΩΜΟ**: εισάγεται το ίδιο literal που παράγει ο
 * γραφέας, ώστε μια μετονομασία της διαδρομής να **σπάσει τη μεταγλώττιση** αντί
 * να αφήσει τον αναγνώστη να ψάχνει πρόθεμα που κανείς δεν γράφει πια.
 *
 * @module lib/storage/storage-object-url
 * @see lib/storage/storage-path-custody — «ποιανού είναι;»
 * @see lib/security/path-sanitizer — «είναι ασφαλές να το ζητήσω;» (SSRF)
 * @see services/storage-admin/public-upload.service — επανεξάγει τον γραφέα για τον διακομιστή
 */

import { API_ROUTES } from '@/config/domain-constants';
import {
  FILE_STORAGE_PLACEMENT_LEGACY,
  FILE_STORAGE_PLACEMENT_QUERY_PARAM,
  type FileStoragePlacement,
} from '@/lib/files/file-storage-placement';
import {
  FILE_PREVIEW_FALLBACK_WIDTH,
  FILE_PREVIEW_WIDTH_QUERY_PARAM,
  deliveredPreviewWidth,
  effectivePreviewWidth,
  previewWidthsFor,
} from '@/lib/files/file-preview-ladder';
import type { ImageDimensions } from '@/lib/images/image-dimensions';
import { storageEmulatorOrigin } from '@/lib/storage/storage-emulator';

// =============================================================================
// Ο ΓΡΑΦΕΑΣ — object name → same-origin proxy URL
// =============================================================================

/**
 * **Το same-origin proxy URL ενός αντικειμένου** — ο ΕΝΑΣ γραφέας του σχήματος `internal-proxy`.
 *
 * 🔑 **Ζει ΕΔΩ, δίπλα στον αναγνώστη του** (2026-10-01): ήταν στο `public-upload.service`, που είναι
 * `server-only` ⇒ ο πελάτης **δεν** μπορούσε να παραγάγει το URL εγγραφής χωρίς `downloadUrl` (seed/παλιές
 * εγγραφές) και η κεφαλίδα ακινήτου έδειχνε εικονίδιο αντί για τις φωτογραφίες. Ένα module κατέχει πλέον το
 * σχήμα **και προς τις δύο κατευθύνσεις** — η άγκυρα round-trip ελέγχει ότι δεν αποκλίνουν. Το
 * `public-upload.service` το **επανεξάγει**: μηδενική αλλαγή στον διακομιστή.
 *
 * ADR-895: η θέση bytes (`storagePlacement`) μπαίνει στο URL **μόνο** όταν δεν είναι legacy — έτσι κάθε URL πριν το
 * ADR-895 μένει έγκυρο αυτολεξεί, και ο proxy διαβάζει από τον σωστό κάδο χωρίς ανάγνωση βάσης.
 */
export function buildProxyUrl(storagePath: string, placement: FileStoragePlacement = FILE_STORAGE_PLACEMENT_LEGACY): string {
  const encoded = storagePath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  const base = `${API_ROUTES.STORAGE_FILE}/${encoded}`;
  return placement === FILE_STORAGE_PLACEMENT_LEGACY
    ? base
    : `${base}?${FILE_STORAGE_PLACEMENT_QUERY_PARAM}=${encodeURIComponent(placement)}`;
}

/** Μία βαθμίδα της κλίμακας με το URL της. */
export interface ProxyImagePreviewRung {
  readonly width: number;
  readonly src: string;
}

/** Ό,τι χρειάζεται ένα `<img>` για προεπισκόπηση: ένα `src` εφεδρείας και ολόκληρη η κλίμακα. */
export interface ProxyImagePreview {
  readonly src: string;
  readonly srcSet: string;
  /**
   * Η κλίμακα ως δεδομένα (αύξουσα) — για όποιον διαλέγει βαθμίδα **ο ίδιος** (zoom του πάνελ προεπισκόπησης,
   * `filePreviewWidthFor`) αντί να το αφήσει στο `sizes` του browser. Το `srcSet` **παράγεται** από αυτήν.
   */
  readonly ladder: readonly ProxyImagePreviewRung[];
  /**
   * Οι διαστάσεις του πρωτοτύπου (θεατή) — `null` = άγνωστες ⇒ ολόκληρη η κλίμακα (ADR-899 §3.7). Το **πλάτος** έκοψε
   * την κλίμακα· όποιος διαλέγει βαθμίδα μόνος του (zoom) το περνά στο `filePreviewWidthFor`, και με την **αναλογία**
   * υπολογίζει τι **ζωγραφίζεται** στο κουτί (`containedWidth`) αντί να υποθέσει ολόκληρο το κουτί (§9 Ε2β).
   * ⚠️ Ένα πεδίο, όχι `intrinsicWidth` + `intrinsicHeight`: δύο παράλληλα nullable μπορούν να διαφωνήσουν.
   */
  readonly dimensions: ImageDimensions | null;
}

/** Το URL ενός παραγώγου — πάνω στο {@link buildProxyUrl}, ποτέ δεύτερη συναρμολόγηση μονοπατιού. */
function buildProxyPreviewUrl(storagePath: string, placement: FileStoragePlacement, width: number): string {
  const original = buildProxyUrl(storagePath, placement);
  const separator = original.includes('?') ? '&' : '?';
  return `${original}${separator}${FILE_PREVIEW_WIDTH_QUERY_PARAM}=${width}`;
}

/**
 * **Προεπισκόπηση ιδιωτικού αρχείου** ως `src` + `srcset` (ADR-899 §3.6). Ο browser διαλέγει πλάτος
 * από τα `sizes` του `<img>`· ο proxy παράγει **μόνο** πλάτη της κλίμακας.
 *
 * 🔑 Το {@link storageObjectFromUrl} κόβει το query ⇒ ένα URL παραγώγου διαβάζεται πίσω στο
 * **ίδιο** αντικείμενο με το πρωτότυπο (άγκυρα roundtrip).
 * 📐 **Με γνωστές διαστάσεις πρωτοτύπου** (`dimensions`, ADR-899 §3.7) η κλίμακα σταματά στην **πρώτη** βαθμίδα που το
 * καλύπτει: κανένα `srcset` δεν υπόσχεται pixel που δεν υπάρχουν, και ο browser δεν ζητά ποτέ δεύτερο κλειδί για ίδια bytes.
 * Ο descriptor της βαθμίδας αυτής είναι το **πλάτος του πρωτοτύπου** (`deliveredPreviewWidth`), όχι το `w` του αιτήματος.
 */
export function buildProxyPreview(
  storagePath: string,
  placement: FileStoragePlacement = FILE_STORAGE_PLACEMENT_LEGACY,
  dimensions: ImageDimensions | null = null,
): ProxyImagePreview {
  const intrinsicWidth = dimensions?.width ?? null;
  const ladder = previewWidthsFor(intrinsicWidth).map((width) => ({
    width,
    src: buildProxyPreviewUrl(storagePath, placement, width),
  }));
  const fallbackWidth = effectivePreviewWidth(FILE_PREVIEW_FALLBACK_WIDTH, intrinsicWidth);
  return {
    src: buildProxyPreviewUrl(storagePath, placement, fallbackWidth),
    // Descriptor = ό,τι **παραδίδεται** (ποτέ μεγέθυνση), όχι ό,τι ζητείται — αλλιώς το `<img>` μικραίνει (§9 Ε7).
    srcSet: ladder.map((rung) => `${rung.src} ${deliveredPreviewWidth(rung.width, intrinsicWidth)}w`).join(', '),
    ladder,
    dimensions,
  };
}

// =============================================================================
// Η ΕΚΒΑΣΗ
// =============================================================================

/**
 * Τι κατάλαβε ο αναγνώστης. **Ονομασμένη ένωση, ποτέ `string | null`.**
 *
 * ⚠️ Ένα `null` θα ισοπέδωνε τρία **διαφορετικά** πράγματα: «δεν είναι καν URL»,
 * «είναι URL αλλά άλλου παρόχου», «είναι σωστός πάροχος με ακατάληπτη μορφή». Ο
 * καλών χρειάζεται να τα ξεχωρίσει: το δεύτερο είναι **απόπειρα**, το τρίτο είναι
 * **δικό μας σφάλμα** — και το log τους δεν πρέπει να είναι το ίδιο.
 */
export type StorageObjectRef =
  | {
      readonly outcome: 'object';
      /** Το object name **όπως ζει στο bucket**, αποκωδικοποιημένο, χωρίς αρχική κάθετο. */
      readonly storagePath: string;
      /** Ποιο σχήμα το έδωσε — για παρατηρησιμότητα, ποτέ για απόφαση. */
      readonly scheme: StorageUrlScheme;
      /**
       * Το bucket **όπως το δηλώνει το URL**, όπου το σχήμα το φέρει.
       *
       * 🔑 Ο καλών οφείλει να το **συγκρίνει** με το δικό του: ένα URL που δείχνει
       * σε **άλλο** bucket με σωστό path θα περνούσε αλλιώς τον φρουρό μισθωτή και
       * θα κατέβαζε ξένο αντικείμενο. `null` για το same-origin σχήμα, που εξ
       * ορισμού αφορά **το** bucket μας.
       */
      readonly bucket: string | null;
    }
  | { readonly outcome: 'unreadable'; readonly why: StorageUrlGap };

/** Τα σχήματα που κουβαλούν τα `downloadUrl` αυτού του έργου (τέσσερα στην παραγωγή + ο εξομοιωτής). */
export type StorageUrlScheme =
  /** `https://firebasestorage.googleapis.com/v0/b/{bucket}/o/{encoded}?alt=media&token=…` */
  | 'firebase-download-token'
  /** `https://storage.googleapis.com/{bucket}/{path}` */
  | 'gcs-public'
  /** `https://storage.cloud.google.com/{bucket}/{path}` */
  | 'gcs-console'
  /** `/api/storage/file/{encodedSegments}` — **δικό μας**, same-origin */
  | 'internal-proxy'
  /**
   * `http://localhost:9199/v0/b/{bucket}/o/{encoded}?alt=media&token=…` — ο εξομοιωτής Storage, ίδια μορφή διαδρομής με
   * το `firebase-download-token` — **ή** `http://localhost:9199/{bucket}/{path}` (μορφή GCS, δημόσιο ράφι). Αναγνωρίζεται **ΜΟΝΟ** όταν είναι ανοιχτή η σημαία του εξομοιωτή (`lib/storage/storage-emulator`).
   */
  | 'firebase-emulator';

/** Γιατί δεν διαβάστηκε. **Κλειστό σύνολο.** */
export type StorageUrlGap =
  /** Κενό, ή δεν αναλύεται καν ως URL/διαδρομή. */
  | 'not-a-url'
  /** Αναλύεται, αλλά ο host δεν είναι κανένας από τους γνωστούς. */
  | 'unknown-provider'
  /** Σωστός πάροχος, μορφή που δεν ταιριάζει στο σχήμα του (π.χ. λείπει το `/o/`). */
  | 'malformed-for-scheme';

// =============================================================================
// ΤΑ ΣΧΗΜΑΤΑ, ΩΣ ΔΕΔΟΜΕΝΑ
// =============================================================================

/** `/api/storage/file` — **από τη σταθερά**, ποτέ ωμό literal (βλ. κεφαλίδα). */
const PROXY_PREFIX = `${API_ROUTES.STORAGE_FILE}/`;

/**
 * Host → πώς διαβάζεται η διαδρομή του.
 *
 * 🔑 `Record<string, …>` με **ακριβή** ονόματα host: ο έλεγχος είναι `===`, ποτέ
 * `includes`. ⚠️ **Μετρημένο 2026-09-16**: το `api/download:82` και το
 * `batch-download:153` έγραφαν `hostname.includes(domain)` ⇒ το
 * `firebasestorage.googleapis.com.<κακόβουλο>.gr` **περνούσε** και τα δύο. Ένας
 * πίνακας με κλειδί το πλήρες όνομα **δεν μπορεί** να έχει αυτό το σφάλμα.
 */
const HOST_SCHEME: Readonly<Record<string, StorageUrlScheme>> = {
  'firebasestorage.googleapis.com': 'firebase-download-token',
  'storage.googleapis.com': 'gcs-public',
  'storage.cloud.google.com': 'gcs-console',
};

const unreadable = (why: StorageUrlGap): StorageObjectRef => ({ outcome: 'unreadable', why });

/**
 * `/v0/b/{bucket}/o/{encodedPath}` → `{ bucket, path }`.
 *
 * ⚠️ Το `{encodedPath}` είναι **ένα** τμήμα με percent-encoded κάθετες, όπως το
 * παράγει το `getDownloadURL()`. Γι' αυτό το `(.+)` και όχι split σε `/`.
 */
function readFirebasePath(
  pathname: string,
  scheme: 'firebase-download-token' | 'firebase-emulator' = 'firebase-download-token',
): StorageObjectRef {
  const match = /^\/v0\/b\/([^/]+)\/o\/(.+)$/.exec(pathname);
  if (match === null) return unreadable('malformed-for-scheme');

  return {
    outcome: 'object',
    storagePath: decodeURIComponent(match[2]),
    scheme,
    bucket: match[1],
  };
}

/**
 * **Είναι η προέλευση του εξομοιωτή Storage;** — `origin` (σχήμα + host + θύρα) με αυστηρό `===`, όπως ο πίνακας host.
 *
 * 🔑 **Έξω από τον {@link HOST_SCHEME}, επίτηδες**: εκείνος είναι στατικός και η άγκυρα SSRF τον διασταυρώνει με το
 *    `ALLOWED_FETCH_DOMAINS`. Ο εξομοιωτής είναι ενεργός μόνο όταν η σημαία είναι ανοιχτή (`storageEmulatorOrigin()`
 *    ⇒ `null` στην παραγωγή), οπότε στην παραγωγή ένα `http://localhost:9199/…` μένει `unknown-provider`.
 */
function isStorageEmulatorOrigin(parsed: URL): boolean {
  const origin = storageEmulatorOrigin();
  return origin !== null && parsed.origin === origin;
}

/** `/{bucket}/{path…}` → `{ bucket, path }` — τα δύο σχήματα «ωμού» GCS. */
function readGcsPath(pathname: string, scheme: StorageUrlScheme): StorageObjectRef {
  const withoutLeadingSlash = pathname.replace(/^\//, '');
  const separator = withoutLeadingSlash.indexOf('/');
  if (separator <= 0 || separator === withoutLeadingSlash.length - 1) {
    return unreadable('malformed-for-scheme');
  }

  return {
    outcome: 'object',
    storagePath: decodeURIComponent(withoutLeadingSlash.slice(separator + 1)),
    scheme,
    bucket: withoutLeadingSlash.slice(0, separator),
  };
}

/**
 * Ο εξομοιωτής σερβίρει **δύο** μορφές διαδρομής στην ίδια προέλευση: `/v0/b/{b}/o/{enc}` (Firebase, κρίνεται από κανόνες)
 * και `/{b}/{path}` (GCS — ό,τι γράφει το `publicShelfUrl` για το δημόσιο ράφι, ADR-841 §7 Α12). Συμμετρία γραφέα/αναγνώστη.
 */
function readEmulatorPath(pathname: string): StorageObjectRef {
  return pathname.startsWith('/v0/b/')
    ? readFirebasePath(pathname, 'firebase-emulator')
    : readGcsPath(pathname, 'firebase-emulator');
}

/**
 * `/api/storage/file/{seg}/{seg}/…` → το object name.
 *
 * ⚠️ Εδώ οι κάθετες είναι **πραγματικές** και κάθε τμήμα είναι χωριστά
 * κωδικοποιημένο (`buildProxyUrl`), άρα η αποκωδικοποίηση γίνεται **ανά τμήμα** —
 * ένα σκέτο `decodeURIComponent` σε όλο το υπόλοιπο θα ήταν σωστό κατά τύχη και
 * λάθος για όνομα αρχείου που περιέχει `%2F`.
 */
function readProxyPath(pathname: string): StorageObjectRef {
  // Η παράμετρος θέσης (`?placement=`) δεν είναι μέρος του object name — κόβεται πριν την ανάγνωση.
  const rest = pathname.slice(PROXY_PREFIX.length).split('?')[0];
  if (rest.length === 0) return unreadable('malformed-for-scheme');

  return {
    outcome: 'object',
    storagePath: rest.split('/').map(decodeURIComponent).join('/'),
    scheme: 'internal-proxy',
    bucket: null,
  };
}

// =============================================================================
// Ο ΑΝΑΓΝΩΣΤΗΣ
// =============================================================================

/**
 * **Ποιο αντικείμενο δείχνει αυτό το URL;** — καθαρή συνάρτηση, κανένα I/O.
 *
 * @param rawUrl Απόλυτο URL **ή** same-origin διαδρομή (`/api/storage/file/…`).
 *
 * @example
 * const ref = storageObjectFromUrl(url);
 * if (ref.outcome !== 'object') return refuse();
 * if (judgeStorageCustody(ref.storagePath, caller) !== 'own-company') return notFound();
 */
export function storageObjectFromUrl(rawUrl: string): StorageObjectRef {
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0) {
    return unreadable('not-a-url');
  }
  const trimmed = rawUrl.trim();

  // ── Δικό μας, same-origin ──────────────────────────────────────────────────
  // Ελέγχεται **πρώτο** και χωρίς `new URL()`: είναι σχετική διαδρομή, άρα ο
  // κατασκευαστής θα πετούσε.
  if (trimmed.startsWith(PROXY_PREFIX)) {
    return readProxyPath(trimmed);
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return unreadable('not-a-url');
  }

  if (isStorageEmulatorOrigin(parsed)) return readEmulatorPath(parsed.pathname);

  const scheme = HOST_SCHEME[parsed.hostname.toLowerCase()];
  if (scheme === undefined) return unreadable('unknown-provider');

  switch (scheme) {
    case 'firebase-download-token':
    case 'firebase-emulator':
      return readFirebasePath(parsed.pathname, scheme);
    case 'gcs-public':
    case 'gcs-console':
      return readGcsPath(parsed.pathname, scheme);
    case 'internal-proxy':
      // Δεν παράγεται από τον πίνακα host — το same-origin σχήμα κόπηκε παραπάνω.
      return unreadable('malformed-for-scheme');
  }
}

/**
 * ⚠️ **Εξάγεται ΜΟΝΟ για την άγκυρα** (διασταύρωση με τη λίστα του
 * `ALLOWED_FETCH_DOMAINS` του `path-sanitizer`: *«ξέρει ο αναγνώστης κάθε host που
 * ο φρουρός SSRF επιτρέπει;»*).
 *
 * ⛔ Καμία απόφαση δεν διαβάζει αυτόν τον πίνακα — την παίρνει ο
 * {@link storageObjectFromUrl}.
 */
export const STORAGE_URL_HOSTS = HOST_SCHEME;

/**
 * **Ένα URL αρχείου σε μορφή που ο browser μπορεί να κάνει `fetch()`** — παλιές εγγραφές κρατούν
 * `firebasestorage…/v0/b/{b}/o/{enc}`, που αποτυγχάνει σε CORS· ξαναγράφεται στο same-origin proxy.
 *
 * 🔑 Ήταν τοπικό `resolveStorageUrl` στο `floorplan-pdf-renderer` με **ωμό** πρόθεμα διαδρομής και **δικό** του regex
 * (N.0.2, 2026-10-02 — ADR-899 §4.1): τώρα ο αναγνώστης και ο γραφέας αυτού του module. Κάθε άλλο σχήμα μένει
 * αυτούσιο — ιδίως το `internal-proxy`, που μπορεί να φέρει `?placement=` (ADR-895) και **δεν** ξαναχτίζεται.
 */
export function sameOriginFetchUrlOf(url: string): string {
  const ref = storageObjectFromUrl(url);
  return ref.outcome === 'object' && ref.scheme === 'firebase-download-token' ? buildProxyUrl(ref.storagePath) : url;
}
