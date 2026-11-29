'use client';

/**
 * @fileoverview **Ζητά την εικόνα δημοσίευσης για κάθε σχέδιο (DXF · PDF) του φακέλου που δεν την έχει** (ADR-922 · §3.13).
 * @module hooks/owner-property/usePublishRasterRequests
 *
 * 🔑 **Αμέσως μετά το ανέβασμα, χωρίς κανένα κλικ**: η ζωντανή λίστα φέρνει το νέο σχέδιο ⇒ αυτός ο hook το βλέπει
 * χωρίς έκβαση ⇒ ζητά. Το ίδιο πιάνει και σχέδιο που ανέβηκε **αλλού** (σελίδα του φακέλου) πριν ανοίξει η φόρμα —
 * το πρότυπο «ζήτα ⇒ φτιάχνεται» των Box Representations, χωρίς δεύτερο trigger στο Storage.
 *
 * ⚠️ **Μία αίτηση ανά αρχείο ανά ζωή της φόρμας** (N.7.2 #3): ο διακομιστής είναι ιδεμπότητος, αλλά κάθε απόδοση
 * σέρνει bytes και CPU. Η έκβαση γυρίζει από τον ακροατή· όσο λείπει, η οθόνη λέει «Ετοιμάζεται…».
 */

import React from 'react';

import { needsPublishRaster } from '@/services/floorplans/publish-raster';
import { requestPublishRaster } from '@/services/filesystem/publish-raster.client';
import { FILE_STATUS } from '@/config/domain-constants';
import type { FileRecord } from '@/types/file-record';

/** Ό,τι χρειάζεται η απόφαση από ένα αρχείο. */
type RasterRequestCandidate = Pick<FileRecord, 'id' | 'ext' | 'status' | 'storagePath' | 'publishRaster'>;

export function usePublishRasterRequests(files: readonly RasterRequestCandidate[]): void {
  const requested = React.useRef(new Set<string>());

  React.useEffect(() => {
    for (const file of files) {
      if (file.status !== FILE_STATUS.READY || !needsPublishRaster(file)) continue;
      if (requested.current.has(file.id)) continue;
      requested.current.add(file.id);
      // Ο φάκελος είναι **πάντα** προσωπικό διαμέρισμα (ADR-866 §5.2) — το είδος ταξιδεύει, ποτέ ο κάτοχος.
      void requestPublishRaster(file.id, 'personal');
    }
  }, [files]);
}
