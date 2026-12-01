/**
 * @fileoverview **Η εικόνα δημοσίευσης ενός σχεδίου ως subject μικρογραφίας** — ο ΕΝΑΣ μετασχηματισμός
 * «εγγραφή DXF/PDF με `publishRaster: ready` ⇒ το PNG του server, με μετρημένες διαστάσεις».
 * @module components/shared/files/publish-raster-thumbnail
 * @related ADR-922 (εικόνα δημοσίευσης) · ADR-899 §4.1 (παράγωγα του server) · ADR-955 Δ17
 *
 * 🏆 **Πρακτική Google Drive / Dropbox / Autodesk Docs**: η μικρογραφία ενός σχεδίου είναι **παράγωγο του server**,
 * ποτέ απόδοση του πρωτοτύπου στον browser ανά γραμμή λίστας. Το παράγωγο υπάρχει ήδη (ADR-922) και είναι
 * **ακριβώς** ό,τι θα δει ο κόσμος (ο ίδιος κριτής `publishRasterPathOf` με τον γραφέα της βιτρίνας).
 *
 * 🔑 Το subject **δεν** έχει `downloadUrl`: τα bytes έρχονται από τη διαδρομή του **ενός** γραφέα (`buildProxyUrl`),
 * με τον ίδιο κριτή κατόχου με το πρωτότυπο. Είναι PNG ⇒ η κλίμακα `?w=` του server στο μέγεθος του κουτιού.
 *
 * Καταναλωτές: `FileThumbnail` (λίστες αρχείων) · `dossierMediaView` (φόρμα/κάρτες φακέλου).
 * ⚠️ **Καθαρό module** — κανένα React, κανένα I/O.
 */

import { canonicalMimeForFilename, extractExtension } from '@/config/file-types/classification-registry';
import { publishRasterPathOf, type PublishRaster } from '@/services/floorplans/publish-raster';
import type { FileThumbnailSubject } from './file-thumbnail-sources';

/** Εγγραφή που **μπορεί** να έχει εικόνα δημοσίευσης — δομικό, το ικανοποιεί κάθε `FileRecord`. */
export interface PublishRasterThumbnailSource extends FileThumbnailSubject {
  readonly publishRaster?: PublishRaster;
}

/** **Το PNG δημοσίευσης ως subject** — ή `null` όταν δεν είναι έτοιμο (ή η εγγραφή δεν είναι σχέδιο). */
export function publishRasterThumbnailSubjectOf(record: PublishRasterThumbnailSource): FileThumbnailSubject | null {
  const state = record.publishRaster;
  if (state?.status !== 'ready') return null;
  const rasterPath = publishRasterPathOf({
    ext: record.ext ?? undefined,
    storagePath: record.storagePath ?? undefined,
    publishRaster: state,
  });
  if (rasterPath === null) return null;
  return {
    storagePath: rasterPath,
    storagePlacement: record.storagePlacement,
    contentType: canonicalMimeForFilename(rasterPath),
    ext: extractExtension(rasterPath),
    imageDimensions: { width: state.width, height: state.height },
    downloadUrl: null,
  };
}
