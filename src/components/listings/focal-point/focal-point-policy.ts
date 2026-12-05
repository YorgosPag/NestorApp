/**
 * **Τι σημαίνει «κανείς δεν δήλωσε» και πού θα κοπεί η φωτογραφία** — η δήλωση του οικοδεσπότη του χειριστηρίου
 * σημείου εστίασης (ADR-880 §οικοδεσπότες · ADR-957 §3.25 Β3).
 *
 * @module components/listings/focal-point/focal-point-policy
 *
 * 🔑 **ΜΙΑ σημασία του `null` ανά οικοδεσπότη, ΔΗΛΩΜΕΝΗ — ποτέ υπονοούμενη** (πρότυπο Cloudinary/Sanity: ένα
 *    χειριστήριο, η πολιτική έρχεται από όποιον το φιλοξενεί):
 *    - `auto-fallback` (αγγελία · φάκελος ιδιώτη · παλιό `media[]`): `null` = **αυτόματο** — το ράφι υπολογίζει το
 *      σημείο στη δημοσίευση. Η «Εφαρμογή» χωρίς άγγιγμα δίνει `null`, ώστε το αυτόματο να μην παγώνει ως ανθρώπινο.
 *      Η εταιρεία (ADR-957 §3.25 Β4): `null` = το **αυτόματο του asset** (`FileRecord.imageFocalPoint`, γραμμένο στο
 *      ανέβασμα από τον ίδιο κινητήρα).
 *    - `declared-only` (κανένας οικοδεσπότης σήμερα· ήταν η εταιρεία πριν τη Β4): `null` = **κέντρο** — κανείς δεν
 *      υπολογίζει τίποτα αργότερα. Η «Εφαρμογή» δίνει **ό,τι φαίνεται** (και την πρόταση όταν δεν αγγίχτηκε)· αλλιώς
 *      «βλέπω την πρόταση → Εφαρμογή → κέντρο» θα ήταν σιωπηλό ψέμα.
 * 🔑 **Τα κείμενα από την επιφάνεια** (`FocalPointSurfaceKind`), όχι από την πολιτική — βλ. παρακάτω.
 * 🔑 **Πλαίσια προεπισκόπησης από τον οικοδεσπότη**: η αγγελία κόβεται στην κάρτα (`LISTING_PHOTO_FRAMES`, η
 *    προεπιλογή)· το Reel στα σχήματά του (`REEL_ASPECT_CHOICES`). Πλαίσιο με `adaptiveMinKept` προεπισκοπείται με
 *    την **ίδια** απόφαση του ζωγράφου (`coverKeptFraction`): λίγο κράτημα ⇒ ολόκληρη η εικόνα, όχι ψεύτικο κόψιμο.
 */

import { photoPositionClass } from '@/components/search-results/listing-photo-position-class';
import type { FrameAspect, PhotoFocalPoint } from '@/lib/listings/photo-focal-point';
import { coverKeptFraction } from '@/lib/media/video-composer';

/** Δες την κεφαλίδα. Απόν ⇒ `auto-fallback` (οι υπάρχοντες οικοδεσπότες μένουν ίδιοι). */
export type FocalPointPolicy = 'auto-fallback' | 'declared-only';

export const DEFAULT_FOCAL_POINT_POLICY: FocalPointPolicy = 'auto-fallback';

/**
 * **Πού κόβεται η φωτογραφία** — αποφασίζει τα **κείμενα** του διαλόγου (κάρτα αγγελίας · σχήμα βίντεο), **όχι** τη σημασία
 * του `null` (εκείνη είναι η πολιτική). Δύο άξονες, γιατί η εταιρεία είναι `auto-fallback` **και** βίντεο (ADR-957 §3.25 Β4):
 * δεμένα σε έναν, θα της έλεγαν «κάθε κάρτα» και «υπολογίζεται κατά τη δημοσίευση». Απόν ⇒ `listing`.
 */
export type FocalPointSurfaceKind = 'listing' | 'video';

export const DEFAULT_FOCAL_POINT_SURFACE: FocalPointSurfaceKind = 'listing';

/**
 * «Το αυτόματο σημείο υπολογίζεται κατά τη δημοσίευση» — αληθές **μόνο** στην αγγελία με αυτόματο (το ράφι το ξαναϋπολογίζει).
 * Αλλού, χωρίς πρόταση και χωρίς δήλωση, η φωτογραφία κεντράρεται.
 */
export function autoComputedOnPublish(policy: FocalPointPolicy, surface: FocalPointSurfaceKind): boolean {
  return policy === 'auto-fallback' && surface === 'listing';
}

/** Ένα πλαίσιο προεπισκόπησης, με λεζάντα ήδη μεταφρασμένη από τον οικοδεσπότη (ο ξέρει το namespace του). */
export interface FocalPointPreviewFrame {
  readonly id: string;
  readonly aspect: FrameAspect;
  /** Literal κλάση Tailwind αναλογίας (ο compiler διαβάζει, δεν εκτελεί). */
  readonly aspectClass: string;
  /** Literal κλάση πλάτους — ένα κάθετο 9:16 σε όλο το πλάτος θα γέμιζε τον διάλογο. */
  readonly widthClass: string;
  readonly label: string;
  /** Το κατώφλι του `fit: 'adaptive'` — απόν ⇒ πάντα `cover`. */
  readonly adaptiveMinKept?: number;
}

/** Μέγεθος της φορτωμένης εικόνας (ίδιο σχήμα με το `ImageSize` της επιφάνειας). */
interface PixelSize {
  readonly width: number;
  readonly height: number;
}

/** Η κλάση προσαρμογής της μικρογραφίας — η ίδια απόφαση με τον ζωγράφο του βίντεο. */
export function previewFitClass(frame: FocalPointPreviewFrame, size: PixelSize, point: PhotoFocalPoint): string {
  const keepsEnough = frame.adaptiveMinKept === undefined
    || coverKeptFraction(size, frame.aspect) >= frame.adaptiveMinKept;
  return keepsEnough ? `object-cover ${photoPositionClass(size, frame.aspect, point)}` : 'object-contain bg-muted';
}

/** Τι επιστρέφει η «Εφαρμογή» — η ΜΙΑ απόφαση, ανά πολιτική. */
export function appliedFocalPoint(
  policy: FocalPointPolicy,
  shown: PhotoFocalPoint,
  touched: boolean,
  declared: PhotoFocalPoint | null,
): PhotoFocalPoint | null {
  if (policy === 'declared-only') return shown;
  return touched || declared !== null ? shown : null;
}
