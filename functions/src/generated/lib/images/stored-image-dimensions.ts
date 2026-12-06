// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/lib/images/stored-image-dimensions.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:cb79c0c8cac5b73a1c7a9f521c8f096866a789b397cd06ef64993d56fc2aae2b

/**
 * @fileoverview 🧭 **Ο ΓΡΑΦΕΑΣ ΔΙΑΣΤΑΣΕΩΝ ΚΑΙ ΧΡΩΜΑΤΟΣ, ΧΩΡΙΣ I/O** — «πόσο μεγάλη είναι η εικόνα σε αυτό το αντικείμενο,
 *   σε ποιον χρωματικό χώρο, και ανήκει η μέτρηση στην εγγραφή;» (ADR-899 §3.7 · ADR-923 §5.10.3).
 * @module lib/images/stored-image-dimensions
 * @related functions/storage/image-dimensions-onfinalize (στο ανέβασμα) · app/api/admin/backfill-image-dimensions
 *          (συμπλήρωση) — **οι δύο καλούντες του ίδιου πυρήνα**, μόνο το I/O τους διαφέρει.
 *
 * 🏆 **Πρακτική Cloudinary / Firebase «Resize Images»**: μέτρηση **στην εισαγωγή**, από το ίδιο το σύστημα αποθήκευσης.
 *   🔑 **Πιο φθηνά**: διαβάζεται **μόνο η κεφαλίδα** (128 KiB — το sharp διαβάζει το μέγεθος χωρίς αποκωδικοποίηση).
 *   Ολόκληρο αρχείο μόνο όταν η κεφαλίδα δεν αρκεί (JPEG με τεράστιο EXIF/XMP πριν το SOF · TIFF με IFD στο τέλος).
 * 🔒 **Η μέτρηση ΑΝΗΚΕΙ σε ένα αντικείμενο**: η εγγραφή παίρνει διαστάσεις **μόνο** αν δείχνει **αυτό** το αντικείμενο
 *   (`storagePath` = όνομα). Μικρογραφία `{id}.png_thumb.png` που μοιάζει με το αρχείο `{id}` **δεν** περνά.
 * 🎨 **Ένας αναγνώστης, δύο απαντήσεις** (ADR-923 §5.10.3): το ίδιο `metadata()` δίνει διαστάσεις **και** χρώμα
 *   (`image-colour.ts`). Δεύτερη ανάγνωση για το χρώμα θα διπλασίαζε το I/O και θα μπορούσε να διαφωνήσει για τη γενιά.
 *   ⚠️ **Μετρημένο 2026-10-26**: ένα CMYK JPEG με ενσωματωμένο προφίλ (~650–960 KB) **δεν** διαβάζεται από κεφαλίδα
 *   128 KiB (`premature end of JPEG`) ⇒ ο δρόμος «ολόκληρο αν η κεφαλίδα δεν αρκεί» είναι **ο** δρόμος του CMYK.
 * 🎯 **Και το σημείο εστίασης** (ADR-957 §3.25 Β4): γεγονός του **asset**, από τον ίδιο γραφέα, στην ίδια transaction
 *   και την ίδια ιδεμποτία (`probeImageFocalPoint` · `imageFactsRecordUpdate` · `dimensionsRecordVerdict`). Θέλει
 *   ολόκληρο το αντικείμενο (αποκωδικοποίηση, όχι κεφαλίδα) — μετρημένο 2026-12-05: 4 παράλληλα JPEG 6000×4000 / 17MB
 *   σε 0,7s με +14MB, PNG 6000×4000 +101MB, JPEG 12000×8000 / 71MB 2,5s +49MB. Το βάρος είναι το **κατέβασμα**, όχι η
 *   αποκωδικοποίηση (το `inside 512` κάνει shrink-on-load).
 * 🎬 **Και τα βίντεο** (ADR-957 §3.9 Φ3 Β2): `probeVideoFacts` περιγράφει ένα MP4/QuickTime μέσω του `describeMp4`
 *   (μόνο `ftyp` + `moov`, με εύρη) στο ρητό συμβόλαιο `lib/media/video-facts`· η ίδια κρίση ιδιοκτησίας
 *   (`ownershipVerdict`), η ίδια ιδεμποτία. Ο ΕΝΑΣ γραφέας — όχι δεύτερος δίπλα του.
 * ⚠️ **Καθαρό, χωρίς Node/React**: προβάλλεται στα Cloud Functions (ADR-874)· το `sharp` **εγχέεται**.
 */

import { imageColourOf, sameImageColour, type ImageColour, type RawColourMetadata } from './image-colour';
import type { ImageFocalPoint } from './image-focal-point';
import { orientedDimensions, type ImageDimensions } from './image-dimensions';
import { describeMp4, type ByteSource } from '../media/mp4-boxes';
import { sameVideoFacts, videoFactsOf, type VideoFacts } from '../media/video-facts';

/** Πόσα bytes κεφαλίδας αρκούν σε κάθε κοινή φωτογραφία/κάτοψη (μετρημένο 2026-10-02: 6/6 με 128 KiB). */
export const IMAGE_HEADER_PROBE_BYTES = 128 * 1024;

/** Πάνω από αυτό **δεν** κατεβαίνει ολόκληρο για μέτρηση — ίδιο όριο με την προεπισκόπηση (ADR-899 §3.4). */
export const IMAGE_PROBE_MAX_BYTES = 50 * 1024 * 1024;

/** Ό,τι δίνει ο αναγνώστης μεταδεδομένων (`sharp().metadata()`) — **ωμές** διαστάσεις + EXIF Orientation + χρώμα. */
export interface RawImageMetadata extends RawColourMetadata {
  readonly width?: number;
  readonly height?: number;
  readonly orientation?: number;
}

/**
 * Ό,τι μετρά ο αναγνώστης για **ένα** αντικείμενο. `colour: null` = ο αναγνώστης δεν είπε χώρο/κανάλια.
 * 🎯 `focalPoint` (ADR-957 §3.25 Β4) — **τρεις** καταστάσεις, ποτέ δύο: απόν = **δεν ρωτήθηκε** (π.χ. πάνω από το όριο
 * bytes) · `null` = ρωτήθηκε, **κανένα σήμα** · σημείο = η πρόταση του κινητήρα. Η διάκριση κρατά την ιδεμποτία: ό,τι
 * ρωτήθηκε δεν ξαναρωτιέται, ό,τι δεν ρωτήθηκε δεν «διαφωνεί».
 */
export interface ImageRasterFacts {
  readonly dimensions: ImageDimensions;
  readonly colour: ImageColour | null;
  readonly focalPoint?: ImageFocalPoint | null;
}

/** Ο αναγνώστης μεταδεδομένων — εγχέεται (`(bytes) => sharp(bytes).metadata()`). */
export type ImageMetadataReader = (bytes: Uint8Array) => Promise<RawImageMetadata>;

/** Η ανάγνωση **καρφωμένης γενιάς** του αντικειμένου — `null` = δεν υπάρχει πια (overwrite/διαγραφή). */
export interface StoredImageReader {
  /** Μέγεθος σε bytes, αν το ξέρει ο καλών (μεταδεδομένα αντικειμένου). */
  readonly size: number | null;
  /** Τα πρώτα `byteCount` bytes. */
  readonly readHeader: (byteCount: number) => Promise<Uint8Array | null>;
  readonly readWhole: () => Promise<Uint8Array | null>;
}

/**
 * **Bytes ⇒ διαστάσεις θεατή + χρώμα** — η ΜΙΑ διαδρομή «αναγνώστης μεταδεδομένων → προσανατολισμός». Ποτέ δεν πετά:
 * κομμένη κεφαλίδα / άγνωστη μορφή ⇒ `null`.
 */
export async function imageRasterFactsIn(bytes: Uint8Array, readMetadata: ImageMetadataReader): Promise<ImageRasterFacts | null> {
  try {
    const metadata = await readMetadata(bytes);
    const dimensions = orientedDimensions(metadata.width, metadata.height, metadata.orientation);
    return dimensions === null ? null : { dimensions, colour: imageColourOf(metadata) };
  } catch {
    // Κεφαλίδα κομμένη πριν το SOF / άγνωστη μορφή ⇒ «δεν ξέρουμε ακόμη», ποτέ σφάλμα προς τα πάνω.
    return null;
  }
}

/** **Bytes ⇒ διαστάσεις θεατή** — για όποιον δεν χρειάζεται το χρώμα (ίδιος αναγνώστης, ίδια κρίση). */
export async function imageDimensionsIn(bytes: Uint8Array, readMetadata: ImageMetadataReader): Promise<ImageDimensions | null> {
  return (await imageRasterFactsIn(bytes, readMetadata))?.dimensions ?? null;
}

/**
 * **Διαστάσεις + χρώμα για ένα αποθηκευμένο αντικείμενο** — κεφαλίδα πρώτα, ολόκληρο μόνο αν χρειαστεί και
 * επιτρέπεται. `null` = δεν μετρήθηκε (αντικείμενο που χάθηκε, μη αποκωδικοποιήσιμο, πολύ μεγάλο).
 */
export async function probeImageRaster(
  object: StoredImageReader,
  readMetadata: ImageMetadataReader,
): Promise<ImageRasterFacts | null> {
  const header = await object.readHeader(IMAGE_HEADER_PROBE_BYTES);
  if (header === null) return null;
  const fromHeader = await imageRasterFactsIn(header, readMetadata);
  if (fromHeader !== null) return fromHeader;
  // Η κεφαλίδα ήταν ήδη όλο το αρχείο — δεύτερη ανάγνωση θα έδινε τα ίδια bytes.
  if (header.byteLength < IMAGE_HEADER_PROBE_BYTES) return null;
  if (object.size === null || object.size > IMAGE_PROBE_MAX_BYTES) return null;
  const whole = await object.readWhole();
  return whole === null ? null : imageRasterFactsIn(whole, readMetadata);
}

/** Ο κινητήρας σημείου εστίασης — εγχέεται (`focalPointDetector(sharp).detectFocalPointInBytes`). */
type ImageFocalPointReader = (bytes: Uint8Array) => Promise<ImageFocalPoint | null>;

/**
 * 🎯 **Το σημείο εστίασης ενός αποθηκευμένου αντικειμένου** (ADR-957 §3.25 Β4 · ADR-880 §4.2 ανατροπή) — θέλει
 * αποκωδικοποίηση **όλης** της εικόνας, άρα **ολόκληρο** το αντικείμενο, μέσα στο ίδιο όριο με τη μέτρηση.
 * `undefined` = **δεν ρωτήθηκε** (άγνωστο/υπερβολικό μέγεθος, αντικείμενο που χάθηκε) · `null` = κανένα σήμα.
 * Ποτέ δεν πετά: το σημείο είναι βελτίωση, δεν εμποδίζει τη μέτρηση των διαστάσεων.
 */
export async function probeImageFocalPoint(
  object: Pick<StoredImageReader, 'size' | 'readWhole'>,
  detect: ImageFocalPointReader,
): Promise<ImageFocalPoint | null | undefined> {
  if (object.size === null || object.size > IMAGE_PROBE_MAX_BYTES) return undefined;
  try {
    const whole = await object.readWhole();
    return whole === null ? undefined : await detect(whole);
  } catch {
    return undefined;
  }
}

/** Ό,τι χρειάζεται από την εγγραφή για να κριθεί η γραφή — δομικό. */
export interface DimensionsRecordSnapshot {
  readonly storagePath?: unknown;
  readonly imageDimensions?: unknown;
  readonly imageColour?: unknown;
  readonly imageFocalPoint?: unknown;
  readonly videoFacts?: unknown;
}

/** Τα πεδία που γράφει η μέτρηση στην εγγραφή — **ένα** σημείο για trigger και συμπλήρωση. */
export function imageFactsRecordUpdate(measured: ImageRasterFacts): {
  readonly imageDimensions: ImageDimensions;
  readonly imageColour?: ImageColour;
  readonly imageFocalPoint?: ImageFocalPoint | null;
} {
  return {
    imageDimensions: measured.dimensions,
    ...(measured.colour === null ? {} : { imageColour: measured.colour }),
    // «Δεν ρωτήθηκε» δεν γράφεται ποτέ — αλλιώς ένα πολύ μεγάλο αρχείο θα έσβηνε σημείο που μετρήθηκε άλλοτε.
    ...(measured.focalPoint === undefined ? {} : { imageFocalPoint: measured.focalPoint }),
  };
}

/**
 * Η ετυμηγορία για την εγγραφή — **ονομασμένη**, για log και άγκυρα:
 * - `write` · `already-recorded` (ιδεμποτία: ίδια τιμή ⇒ καμία γραφή, κανένα νέο trigger)
 * - `no-record` (Admin γραφείς γράφουν την εγγραφή **μετά** το ανέβασμα — τη γεμίζει η συμπλήρωση· ο server βρίσκει
 *   τις διαστάσεις στο metadata του αντικειμένου)
 * - `not-this-object` (η εγγραφή δείχνει **άλλο** αντικείμενο — συνοδευτικό, παλιά θέση, αντικατάσταση)
 */
export type DimensionsRecordVerdict = 'write' | 'already-recorded' | 'no-record' | 'not-this-object';

export function dimensionsRecordVerdict(
  record: DimensionsRecordSnapshot | null,
  objectName: string,
  measured: ImageRasterFacts,
): DimensionsRecordVerdict {
  const ownership = ownershipVerdict(record, objectName);
  if (ownership !== null) return ownership;
  return sameDimensions(record.imageDimensions, measured.dimensions)
    && colourRecorded(record.imageColour, measured.colour)
    && focalPointRecorded(record.imageFocalPoint, measured.focalPoint)
    ? 'already-recorded'
    : 'write';
}

/** Ανήκει η μέτρηση στην εγγραφή; — η ΜΙΑ κρίση ιδιοκτησίας, κοινή σε εικόνα και βίντεο. `null` = ναι, κρίνε την τιμή. */
function ownershipVerdict(
  record: DimensionsRecordSnapshot | null,
  objectName: string,
): Extract<DimensionsRecordVerdict, 'no-record' | 'not-this-object'> | null {
  if (record === null) return 'no-record';
  return record.storagePath === objectName ? null : 'not-this-object';
}

function sameDimensions(stored: unknown, measured: ImageDimensions): boolean {
  if (stored === null || typeof stored !== 'object') return false;
  const { width, height } = stored as { readonly width?: unknown; readonly height?: unknown };
  return width === measured.width && height === measured.height;
}

/** Χρώμα που δεν μετρήθηκε δεν «διαφωνεί» — αλλιώς κάθε εικόνα χωρίς χώρο θα ξαναγραφόταν σε κάθε γεγονός. */
function colourRecorded(stored: unknown, measured: ImageColour | null): boolean {
  return measured === null || sameImageColour(measured, stored);
}

/** Σημείο που δεν ρωτήθηκε δεν «διαφωνεί»· ρωτημένο συμφωνεί μόνο με την **ίδια** απάντηση (και το «κανένα σήμα»). */
function focalPointRecorded(stored: unknown, measured: ImageFocalPoint | null | undefined): boolean {
  if (measured === undefined) return true;
  if (measured === null || stored === null || typeof stored !== 'object') return stored === measured;
  const { x, y } = stored as { readonly x?: unknown; readonly y?: unknown };
  return x === measured.x && y === measured.y;
}

// ---------------------------------------------------------------------------
// 🎬 Βίντεο ISO-BMFF — ADR-957 §3.9 Φ3 Β2: ο ΙΔΙΟΣ γραφέας, η ΙΔΙΑ ιδιοκτησία, άλλος αναγνώστης
// ---------------------------------------------------------------------------

/** Ανάγνωση εύρους της **καρφωμένης γενιάς** — `null` = το αντικείμενο δεν υπάρχει πια. */
export interface StoredVideoReader {
  /** Μέγεθος σε bytes· άγνωστο ⇒ το βίντεο **δεν** μετριέται (ο αναγνώστης κουτιών χρειάζεται το τέλος του αρχείου). */
  readonly size: number | null;
  readonly readRange: (start: number, length: number) => Promise<Uint8Array | null>;
}

/** Το αντικείμενο χάθηκε στη μέση της ανάγνωσης — «δεν μετρήθηκε», ποτέ «δεν διαβάζεται». */
class StoredObjectGone extends Error {}

function byteSourceOf(object: StoredVideoReader, size: number): ByteSource {
  return {
    size,
    async read(start, length) {
      // Ποτέ αίτημα πέρα από το τέλος: ο κάδος απαντά 416, όχι «λιγότερα bytes».
      const end = Math.min(start + length, size);
      if (start >= end) return new Uint8Array(0);
      const bytes = await object.readRange(start, end - start);
      if (bytes === null) throw new StoredObjectGone();
      return bytes;
    },
  };
}

/**
 * 🎬 **Τι είναι το αποθηκευμένο βίντεο** (`describeMp4` — περιγραφή, **όχι** αποδοχή: ένα VP9 περιγράφεται). Διαβάζει
 * μόνο τη δομή (`ftyp` + `moov` ≤ 16 MiB), ποτέ τα δείγματα.
 * `VideoFacts` = μετρήθηκε · `null` = μετρήθηκε, δεν διαβάζεται ως βίντεο (ονομασμένη άρνηση) · `undefined` = **δεν**
 * μετρήθηκε (άγνωστο μέγεθος, αντικείμενο που χάθηκε). Σφάλμα I/O **ανεβαίνει**: ο καλών ξαναδοκιμάζει, ποτέ ψευδές `null`.
 */
export async function probeVideoFacts(object: StoredVideoReader): Promise<VideoFacts | null | undefined> {
  if (object.size === null) return undefined;
  try {
    const result = await describeMp4(byteSourceOf(object, object.size));
    return result.ok ? videoFactsOf(result.description) : null;
  } catch (error) {
    if (error instanceof StoredObjectGone) return undefined;
    throw error;
  }
}

/** Το πεδίο που γράφει η μέτρηση βίντεο — **ένα** σημείο για trigger και συμπλήρωση. */
export function videoFactsRecordUpdate(measured: VideoFacts | null): { readonly videoFacts: VideoFacts | null } {
  return { videoFacts: measured };
}

/** Η ετυμηγορία για βίντεο — ίδια ιδιοκτησία με τις εικόνες· `null` καταγράφεται μία φορά και μετά δεν ξαναγράφεται. */
export function videoFactsRecordVerdict(
  record: DimensionsRecordSnapshot | null,
  objectName: string,
  measured: VideoFacts | null,
): DimensionsRecordVerdict {
  const ownership = ownershipVerdict(record, objectName);
  if (ownership !== null) return ownership;
  // Ρητή δήλωση, ΟΧΙ φρουρός που προστατεύει: το `sameVideoFacts(undefined, …)` δίνει ήδη `false`, άρα το «απόν» γράφεται
  // και χωρίς αυτόν (μετάλλαξη M5 = ισοδύναμη, 2026-12-06). Μένει για να διαβάζεται η τριπλή κατάσταση εδώ, όχι στο συγκριτή.
  return record !== null && record.videoFacts !== undefined && sameVideoFacts(record.videoFacts, measured)
    ? 'already-recorded'
    : 'write';
}
