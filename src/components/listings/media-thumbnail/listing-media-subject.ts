/**
 * @fileoverview **ΑΠΟ ΠΟΥ ΕΡΧΟΝΤΑΙ ΤΑ BYTES ΜΙΑΣ ΓΡΑΜΜΗΣ ΥΛΙΚΟΥ ΤΟΥ ΙΔΙΩΤΗ** — το subject της μικρογραφίας και της μεγέθυνσης.
 * @related ADR-866 §2.12 · ADR-899 §4.1 · lib/files/file-display-url · api/storage/file (isOwnStorageCustody)
 * @module components/listings/media-thumbnail/listing-media-subject
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔴 ΓΙΑΤΙ ΧΩΡΙΣ `downloadUrl` — Ο ΦΡΟΥΡΟΥΜΕΝΟΣ ΔΡΟΜΟΣ, ΟΧΙ Η ΜΟΝΙΜΗ ΑΔΕΙΑ
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Ο `fileDisplayUrlOf` προτιμά το αποθηκευμένο `downloadUrl`, το **μόνιμο token URL** του Firebase. Εκείνο
 * **παρακάμπτει** τους κανόνες, και ο φρουρός του είναι ο proxy `/api/download?url=`. Ο proxy όμως είναι **μόνο
 * εταιρικός** (`caller.custody !== 'company'` ⇒ 400). Ο φάκελος του ιδιώτη ζει σε `custody: { userId }`, οπότε κάθε
 * PDF του θα έσπαγε μέσα στην προεπισκόπηση.
 *
 * Χωρίς `downloadUrl`, ο **ίδιος** αναγνώστης παράγει τη διαδρομή του **ενός** γραφέα (`buildProxyUrl` →
 * `/api/storage/file/…`). Εκεί ο κριτής είναι το `isOwnStorageCustody`: ο άνθρωπος βλέπει **μόνο** ό,τι του ανήκει,
 * χωρίς νέα πόρτα γύρω από τους κριτές Storage. Είναι η ίδια αρχή με την εστίαση του φακέλου
 * (`use-dossier-focal-point-slot`): *«ποτέ από το `downloadUrl`»*.
 *
 * 🔑 **Το παλιό `media[]`** (ADR-841 Α2.7) δεν έχει `FileRecord`, άρα ούτε `contentType`. Χωρίς τύπο δεν υπάρχει
 * παράγωγο, και η μικρογραφία θα κατέβαζε **ολόκληρο** το πρωτότυπο ανά γραμμή. Ο τύπος βγαίνει από το **ένα**
 * μητρώο τύπων αρχείων (`canonicalMimeForFilename`), όχι από λίστα γραμμένη εδώ.
 *
 * ⚠️ **Καθαρό module** — κανένα React, κανένα I/O.
 */

import { canonicalMimeForFilename, extractExtension } from '@/config/file-types/classification-registry';
import type { FileThumbnailSubject } from '@/components/shared/files/file-thumbnail-sources';
import { fileStoragePlacementOf, isFileStoragePlacement } from '@/lib/files/file-storage-placement';
import { buildProxyUrl, storageObjectFromUrl } from '@/lib/storage/storage-object-url';
import { publishRasterPathOf, type PublishRasterCandidate } from '@/services/floorplans/publish-raster';

/** Ό,τι χρειάζονται μικρογραφία **και** μεγέθυνση — δομικό, το ικανοποιεί κάθε `FileRecord`. */
export interface ListingMediaSubject extends FileThumbnailSubject {
  /** Ο τύπος των bytes — αποφασίζει φωτογραφία ⇄ σχέδιο και προεπισκόπηση. */
  readonly contentType?: string | null;
}

/**
 * **Η μικρογραφία του ανεβάσματος, από τον φρουρούμενο proxy** — ή `null`.
 *
 * 🔴 ADR-866 §2.13 (μετρημένο 2026-12-01): το `thumbnailUrl` είναι κι αυτό **μόνιμο token URL** του Firebase· όσο περνούσε
 * αυτούσιο, η «φρουρούμενη» εγγραφή έδειχνε τη μικρογραφία της **γύρω** από τον κριτή κατόχου. Το αντικείμενο το ονομάζει
 * το ίδιο το URL (ο ΕΝΑΣ αντίστροφος αναγνώστης) — κανένα μαντεμένο `_thumb`. URL που δεν διαβάζεται ⇒ `null`, ποτέ αυτούσιο.
 */
function guardedThumbnailUrlOf(record: ListingMediaSubject): string | null {
  const stored = record.thumbnailUrl;
  if (typeof stored !== 'string' || stored.trim() === '') return null;
  const named = storageObjectFromUrl(stored);
  if (named.outcome !== 'object') return null;
  const placement = record.storagePlacement;
  if (placement !== undefined && placement !== null && !isFileStoragePlacement(placement)) return null;
  return buildProxyUrl(named.storagePath, fileStoragePlacementOf(record));
}

/** **Εγγραφή φακέλου** ⇒ ίδιο subject, χωρίς τις μόνιμες άδειες: τα bytes (και η μικρογραφία) μόνο από τον φρουρούμενο proxy. */
export function guardedMediaSubject(record: ListingMediaSubject): ListingMediaSubject {
  return { ...record, downloadUrl: null, thumbnailUrl: guardedThumbnailUrlOf(record) };
}

/** Από πού δείχνεται μια εγγραφή φακέλου: τα ίδια της τα bytes, ή η εικόνα δημοσίευσης του σχεδίου (DXF · PDF). */
export interface DossierMediaView {
  readonly subject: ListingMediaSubject;
  readonly source: 'record' | 'publish-raster';
}

/**
 * **Εγγραφή φακέλου ⇒ τι δείχνεται.** Το DXF και το PDF δείχνουν **την εικόνα δημοσίευσης** (ADR-922 · §3.13), όταν είναι έτοιμη.
 *
 * 🔴 Γιατί όχι η `.thumbnail.png` του DXF: τη γεννά το `onDxfProcessedFinalize` **μόνο** αφού ανοίξει το σχέδιο
 *    στον DXF Viewer (`.dxf.processed.json`). Ένα DXF που ανέβηκε από τη φόρμα δεν ανοίγει ποτέ εκεί, άρα δεν έχει
 *    μικρογραφία (μετρημένο 2026-11-29: 2/2 DXF του φακέλου χωρίς `thumbnailUrl`, και τα 2 με `publishRaster: ready`).
 * 🔑 Η εικόνα δημοσίευσης είναι **ακριβώς ό,τι θα δει ο κόσμος** (ο ίδιος κριτής `publishRasterPathOf` με τον
 *    γραφέα της βιτρίνας), ζει δίπλα στο πρωτότυπο ως συνοδευτικό, και περνά από τον **ίδιο** proxy και κριτή
 *    κατόχου. Είναι PNG με μετρημένες διαστάσεις ⇒ παράγωγο του server στο μέγεθος του κουτιού.
 */
export function dossierMediaView(record: ListingMediaSubject & PublishRasterCandidate): DossierMediaView {
  const rasterPath = publishRasterPathOf(record);
  if (rasterPath === null || record.publishRaster?.status !== 'ready') {
    return { subject: guardedMediaSubject(record), source: 'record' };
  }
  const { width, height } = record.publishRaster;
  return {
    subject: {
      storagePath: rasterPath,
      storagePlacement: record.storagePlacement,
      contentType: canonicalMimeForFilename(rasterPath),
      ext: extractExtension(rasterPath),
      imageDimensions: { width, height },
      downloadUrl: null,
    },
    source: 'publish-raster',
  };
}

/** **Στοιχείο του παλιού `media[]`** ⇒ subject από τη διαδρομή, με τύπο από το μητρώο. */
export function legacyMediaSubject(item: { readonly storagePath: string }): ListingMediaSubject {
  return {
    storagePath: item.storagePath,
    contentType: canonicalMimeForFilename(item.storagePath),
    ext: extractExtension(item.storagePath),
    downloadUrl: null,
  };
}
