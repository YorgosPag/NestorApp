'use client';

/**
 * 📏 **Τα γεγονότα κλίμακας ΕΝΟΣ αρχείου, ζωντανά** — για οθόνες που ξέρουν μόνο το `fileId` (ADR-340 §3.13 Β).
 *
 * Η κλίμακα ζει **μόνο** στο `FileRecord.measurementScale` (ο ΕΝΑΣ γραφέας: `drawing-scale.server`). Όπου ο φιλοξενούμενος
 * φορτώνει ήδη ολόκληρο το έγγραφο (`useEntityFiles`, realtime) δεν χρειάζεται τίποτα άλλο. Όπου όμως κρατά ένα
 * **στιγμιότυπο** (η κάτοψη ορόφου έρχεται από ανάγνωση μίας φοράς με κρυφή μνήμη module), η κλίμακα θα πάλιωνε: μετά από
 * βαθμονόμηση και επιστροφή στην καρτέλα θα φαινόταν η παλιά. Αυτό το hook είναι ο **ένας** ζωντανός αναγνώστης για εκείνες.
 *
 * Κρατά **μόνο** ό,τι χρειάζεται η μέτρηση: την κλίμακα και τα γεγονότα σελίδας PDF (`publishRaster`). Ίδιο έγγραφο ⇒ ίδιο
 * αντικείμενο (φρουρός ισότητας ADR-361), άρα η αισιόδοξη τιμή του `useFileMeasurementScale` δεν ακυρώνεται χωρίς λόγο.
 *
 * @module hooks/files/useLiveFileScaleFacts
 */

import { useEffect, useState } from 'react';

import { createModuleLogger } from '@/lib/telemetry';
import { firestoreQueryService } from '@/services/firestore/firestore-query.service';
import type { FileRecord } from '@/types/file-record';

const logger = createModuleLogger('useLiveFileScaleFacts');

export type FileScaleFacts = Pick<FileRecord, 'measurementScale' | 'publishRaster'>;

interface Snapshot {
  readonly fileId: string;
  readonly facts: FileScaleFacts | null;
}

/** `null` όσο φορτώνει, όταν το αρχείο δεν υπάρχει, ή για `fileId === null`. Απάντηση για ΑΛΛΟ αρχείο δεν επιστρέφεται ποτέ. */
export function useLiveFileScaleFacts(fileId: string | null): FileScaleFacts | null {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);

  useEffect(() => {
    if (fileId === null) return;
    return firestoreQueryService.subscribeDoc<FileRecord>(
      'FILES',
      fileId,
      (doc) => setSnapshot({
        fileId,
        facts: doc === null ? null : { measurementScale: doc.measurementScale, publishRaster: doc.publishRaster },
      }),
      (error) => {
        logger.error('File scale subscription error', { error, data: { fileId } });
        setSnapshot({ fileId, facts: null });
      },
    );
  }, [fileId]);

  return snapshot !== null && snapshot.fileId === fileId ? snapshot.facts : null;
}
