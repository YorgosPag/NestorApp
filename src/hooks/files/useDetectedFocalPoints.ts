'use client';

/**
 * @fileoverview 🎯 **Τα αυτόματα σημεία εστίασης μιας ομάδας αρχείων** — `FileRecord.imageFocalPoint`, γεγονός του asset
 *   που γράφει ο finalize trigger (ADR-957 §3.25 Β4 · ADR-880 §4.2 ανατροπή).
 * @module hooks/files/useDetectedFocalPoints
 * @related lib/listings/photo-focal-point (`readPhotoFocalPoint` · `resolvePhotoFocalPoint`) ·
 *          features/video-studio/company/useCompanyReel (ο πρώτος καταναλωτής)
 *
 * 🔑 **Ανάγνωση μέσα από το σύνορο**: `FileRecordService.getFileRecord` (`getDoc` → `normalizeFileRecord`, ADR-862 · CHECK
 *    3.74)· **όχι** λίστα (`files` θέλει φράχτη ορατότητας, CHECK 3.87 Κ5). Ο κανόνας `get` δίνει τα αρχεία του χώρου.
 * 🔑 **Πρόταση, όχι κρίση**: ό,τι επιστρέφει εδώ περνά **πάντα** από `resolvePhotoFocalPoint(δήλωση, αυτόματο)` — ο
 *    άνθρωπος υπερισχύει. Αρχείο που δεν διαβάζεται / δεν ρωτήθηκε / χωρίς σήμα ⇒ **απουσία** από τον χάρτη (⇒ κέντρο).
 * 🔑 **Κλειδωμένο αποτέλεσμα** (ίδιο ιδίωμα με το `useTimelineAssets`, ADR-957 Μ4): απάντηση για **άλλη** ομάδα αρχείων
 *    δεν επιστρέφεται ποτέ — όσο φορτώνει, ο χάρτης είναι κενός.
 */

import { useEffect, useMemo, useState } from 'react';

import { readPhotoFocalPoint, type PhotoFocalPoint } from '@/lib/listings/photo-focal-point';
import { createModuleLogger } from '@/lib/telemetry';
import { FileRecordService } from '@/services/file-record.service';

const logger = createModuleLogger('useDetectedFocalPoints');

/** `fileId → αυτόματο σημείο` — μόνο όσα έχουν σήμα. */
type DetectedFocalPoints = ReadonlyMap<string, PhotoFocalPoint>;

const NONE: DetectedFocalPoints = new Map();

interface KeyedPoints {
  readonly key: string;
  readonly points: DetectedFocalPoints;
}

async function detectedPointOf(fileId: string): Promise<readonly [string, PhotoFocalPoint] | null> {
  try {
    const point = readPhotoFocalPoint((await FileRecordService.getFileRecord(fileId))?.imageFocalPoint);
    return point === null ? null : [fileId, point];
  } catch (error) {
    // Το σημείο είναι βελτίωση: αρχείο που δεν διαβάζεται κόβεται στο κέντρο, δεν ρίχνει το βίντεο.
    logger.warn('Detected focal point unavailable', { data: { fileId }, error });
    return null;
  }
}

/** Τα αυτόματα σημεία των `fileIds` (σειρά και διπλότυπα αδιάφορα). Κενός χάρτης όσο φορτώνει. */
export function useDetectedFocalPoints(fileIds: readonly string[]): DetectedFocalPoints {
  const key = useMemo(() => [...new Set(fileIds)].sort().join('|'), [fileIds]);
  const [result, setResult] = useState<KeyedPoints | null>(null);

  useEffect(() => {
    if (key === '') return;
    let cancelled = false;
    Promise.all(key.split('|').map(detectedPointOf)).then((entries) => {
      if (cancelled) return;
      const found = entries.filter((entry): entry is readonly [string, PhotoFocalPoint] => entry !== null);
      setResult({ key, points: new Map(found) });
    });
    return () => {
      cancelled = true;
    };
  }, [key]);

  return result !== null && result.key === key ? result.points : NONE;
}
