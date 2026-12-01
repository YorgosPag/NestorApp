/**
 * @fileoverview 📷 **ΤΙ ΞΕΡΕΙ Η ΙΔΙΑ Η ΦΩΤΟΓΡΑΦΙΑ ΓΙΑ ΤΗ ΛΗΨΗ ΤΗΣ** — οπτικό πεδίο και πυξίδα από το EXIF (ADR-897 Φ5).
 * @related lib/listings/photo-capture-spot (`horizontalFovFromExif` — η μία αριθμητική) · api/files/[fileId]/capture-facts
 * @module services/listings/photo-capture-facts
 *
 * 🏆 **Ο κώνος με το ΠΡΑΓΜΑΤΙΚΟ πλάτος του φακού** — η Zillow/3DVista/Kuula δείχνουν σταθερό κώνο. Εδώ ο επεξεργαστής
 *   προτείνει πεδίο από το `FocalLengthIn35mmFormat`, διορθωμένο για **όρθια** φωτογραφία (μετά τον προσανατολισμό EXIF).
 * ⚠️ **Πυξίδα = μόνο πρόταση**: μέσα σε κτίριο το μαγνητόμετρο αποκλίνει (οπλισμός, συσκευές) — τεκμηριωμένο. Επιστρέφεται
 *   με το **σύστημα αναφοράς** του (`true` / `magnetic`) και ποτέ δεν αποθηκεύεται χωρίς ανθρώπινη επιβεβαίωση.
 * 🔒 **Ιδιωτικότητα**: διαβάζεται **μόνο** η κατεύθυνση (`pick`) — **ποτέ** γεωγραφικό πλάτος/μήκος. Η απάντηση δεν περιέχει
 *   τίποτα που να εντοπίζει το σπίτι.
 * 🛰️ **ADR-897 §3.14 — κάθετη λήψη (drone)**: από το XMP της DJI (`drone-dji:`) διαβάζονται **μόνο** κλίση/κατεύθυνση
 *   gimbal και **σχετικό** ύψος — ⛔ ποτέ `GpsLatitude`/`GpsLongitude`/`AbsoluteAltitude`, που η DJI γράφει **στον ίδιο** χώρο
 *   ονομάτων. Το XMP αναλύεται ολόκληρο από το `exifr`, άρα το φίλτρο της ιδιωτικότητας είναι **η έξοδος**: αυτή η
 *   συνάρτηση επιστρέφει ρητά τρία αριθμητικά πεδία, τίποτε άλλο. Κλίση ≈ −90° ⇒ **πρόταση** «από ψηλά», ποτέ απόφαση.
 * ⚠️ Ποτέ δεν πετά: μεταδεδομένα που λείπουν ή δεν διαβάζονται ⇒ `null` («δεν ξέρουμε»), όχι προεπιλογή.
 */

import exifr from 'exifr';

import { degToRad, normalizeAngleDeg } from '@/lib/geometry/angle';
import { isPortraitDimensions } from '@/lib/images/image-dimensions';
import { isNadirPitch } from '@/lib/listings/photo-capture-footprint';
import { horizontalFovFromExif } from '@/lib/listings/photo-capture-spot';
import { readImageDimensions } from '@/server/images/image-metadata';
import { isPlainRecord } from '@/lib/type-guards';

export type CompassReference = 'true' | 'magnetic';

export interface PhotoCaptureFacts {
  /** Οριζόντιο πεδίο όπως το βλέπει ο θεατής — `null` χωρίς `FocalLengthIn35mmFormat`. */
  readonly fovRad: number | null;
  /** Κατεύθυνση πυξίδας (0 = βορράς, δεξιόστροφα) — `null` όταν η συσκευή δεν την έγραψε. */
  readonly compass: { readonly headingRad: number; readonly reference: CompassReference } | null;
  /** Ύψος/πλάτος **όπως τη βλέπει ο θεατής** — η αναλογία του αποτυπώματος (§3.14). `null` ⇒ άγνωστες διαστάσεις. */
  readonly aspect: number | null;
  /**
   * 🛰️ §3.14 — η φωτογραφία **λέει** ότι τραβήχτηκε κάθετα από ψηλά (κλίση gimbal ≈ −90°). `null` ⇒ δεν το λέει.
   * `yawRad` = πυξίδα της πάνω πλευράς (0 = βορράς, δεξιόστροφα) · `altitudeM` = ύψος **πάνω από το σημείο απογείωσης**.
   */
  readonly overhead: { readonly yawRad: number | null; readonly altitudeM: number | null } | null;
}

const NO_FACTS: PhotoCaptureFacts = { fovRad: null, compass: null, aspect: null, overhead: null };
const EXIF_TAGS = ['FocalLengthIn35mmFormat', 'GPSImgDirection', 'GPSImgDirectionRef'];
/** Οι ετικέτες XMP της DJI που διαβάζονται — η λίστα **είναι** η πολιτική ιδιωτικότητας του XMP (δες την επικεφαλίδα). */
export const DRONE_XMP_TAGS = ['GimbalPitchDegree', 'GimbalYawDegree', 'FlightYawDegree', 'RelativeAltitude'] as const;
/** Πάνω από αυτό το ύψος η τιμή δεν είναι πτήση φωτογράφισης ακινήτου (όριο EU 120 m + περιθώριο) ⇒ αγνοείται. */
const MAX_RELATIVE_ALTITUDE_M = 500;

/** Διαστάσεις **όπως τις βλέπει ο θεατής** — από το ΕΝΑ SSoT (μετά τον προσανατολισμό EXIF, ADR-899 §3.7). */
async function viewedDimensions(bytes: Buffer): Promise<{ readonly width: number; readonly height: number } | null> {
  const dimensions = await readImageDimensions(bytes);
  return dimensions !== null && dimensions.width > 0 && dimensions.height > 0 ? dimensions : null;
}

/** Η DJI γράφει τις τιμές ως κείμενο (`"-90.00"`, `"+12.30"`)· το `exifr` άλλοτε τις δίνει αριθμούς. */
function finiteOf(value: unknown): number | null {
  const number = typeof value === 'string' ? Number(value.trim()) : value;
  return typeof number === 'number' && Number.isFinite(number) ? number : null;
}

/** Το `exifr` δίνει τον χώρο ονομάτων είτε επίπεδο είτε κάτω από `drone-dji` — όπως το GPano (`panorama-facts`). */
function droneTagsOf(tags: Record<string, unknown>): Record<string, unknown> {
  const nested = tags['drone-dji'];
  return isPlainRecord(nested) ? nested : tags;
}

/** Κάθετη λήψη; — και, αν ναι, πυξίδα της πάνω πλευράς + σχετικό ύψος. Ποτέ συντεταγμένες. */
function overheadOf(tags: Record<string, unknown>): PhotoCaptureFacts['overhead'] {
  const drone = droneTagsOf(tags);
  const pitch = finiteOf(drone.GimbalPitchDegree);
  if (!isNadirPitch(pitch === null ? null : degToRad(pitch))) return null;
  const yaw = finiteOf(drone.GimbalYawDegree) ?? finiteOf(drone.FlightYawDegree);
  const altitude = finiteOf(drone.RelativeAltitude);
  return {
    yawRad: yaw === null ? null : degToRad(normalizeAngleDeg(yaw)),
    altitudeM: altitude !== null && altitude > 0 && altitude <= MAX_RELATIVE_ALTITUDE_M ? altitude : null,
  };
}

function compassOf(tags: Record<string, unknown>): PhotoCaptureFacts['compass'] {
  const degrees = tags.GPSImgDirection;
  if (typeof degrees !== 'number' || !Number.isFinite(degrees) || degrees < 0 || degrees >= 360) return null;
  return { headingRad: degToRad(degrees), reference: tags.GPSImgDirectionRef === 'M' ? 'magnetic' : 'true' };
}

/** Τα στοιχεία λήψης από τα bytes — ποτέ δεν πετά. */
export async function readPhotoCaptureFacts(bytes: Buffer): Promise<PhotoCaptureFacts> {
  try {
    const [parsed, dimensions] = await Promise.all([
      exifr.parse(bytes, {
        tiff: true, exif: true, gps: true, xmp: true, icc: false, iptc: false, pick: [...EXIF_TAGS, ...DRONE_XMP_TAGS],
      }),
      viewedDimensions(bytes),
    ]);
    const tags = isPlainRecord(parsed) ? parsed : {};
    return {
      fovRad: dimensions === null ? null : horizontalFovFromExif(tags.FocalLengthIn35mmFormat, isPortraitDimensions(dimensions)),
      compass: compassOf(tags),
      aspect: dimensions === null ? null : dimensions.height / dimensions.width,
      overhead: overheadOf(tags),
    };
  } catch {
    return NO_FACTS;
  }
}
