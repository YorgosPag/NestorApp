'use client';

/**
 * **Η φωτογραφία του επεξεργαστή — από πού έρχεται και πότε** (ADR-880).
 *
 * 🔑 **Δύο προελεύσεις, μία ένωση**:
 * - `file` — υπάρχει `FileRecord` ⇒ τα bytes έρχονται από τον **φρουρούμενο** δρόμο
 *   (`downloadFileByIdWithPolicy`: μισθωτής + ορατότητα δοχείου, ADR-862 Φ0 Β8 — «το id νικά»), ποτέ από το
 *   μόνιμο `downloadUrl`. Μετρημένο 24/09: δημοσιευμένες φωτογραφίες γραφείου **χωρίς** `downloadUrl` έκρυβαν
 *   το χειριστήριο — ακριβώς εκείνες που ο κόσμος βλέπει.
 * - `storage` — παλιό `media[]` του ιδιώτη, μόνο μονοπάτι Storage (κανένα `FileRecord`).
 * - `guarded-path` — **γνωστή ιδιωτική διαδρομή εικόνας** που δεν είναι τα bytes του ίδιου του `FileRecord` (ADR-897 §Φ3.1):
 *   η κάτοψη DXF/PDF του φακέλου δείχνεται από το **PNG δημοσίευσης** της (ADR-922 §3.13), την **ίδια** εικόνα που
 *   παραλαμβάνει το ράφι. Διαβάζεται από τον **φρουρούμενο proxy** (`fileDisplayUrl` χωρίς `downloadUrl` →
 *   `/api/storage/file/…`, κριτής `isOwnStorageCustody`) — ποτέ `getDownloadURL` (μόνιμο token URL που παρακάμπτει τον proxy).
 *
 * ⚠️ **Οκνηρά, μία φορά**: η λήψη γίνεται στο πρώτο άνοιγμα του διαλόγου και κρατιέται ως το unmount· μετά από
 * **αποτυχία**, το επόμενο άνοιγμα ξαναδοκιμάζει. Μια λίστα 24 φωτογραφιών δεν κατεβάζει τίποτα για ένα κουμπί.
 *
 * 🔴 **Τρεις καταστάσεις, όχι δύο**: αποτυχία = `failed`, **ποτέ** ατέρμονο «φορτώνει». Σειρά απαντήσεων και
 * unmount ανήκουν στο SSoT `useAsyncData` (ADR-223).
 *
 * @module components/listings/focal-point/use-photo-source
 */

import { useEffect, useRef } from 'react';

import { useAsyncData } from '@/hooks/useAsyncData';
import { ownerPropertyMediaUrl } from '@/hooks/owner-property/useOwnerPropertyMedia';
import { fileDisplayUrl } from '@/lib/files/file-display-url';
import { createModuleLogger } from '@/lib/telemetry';
import type { CustodyKind } from '@/lib/workspace/custody-scope';
import { downloadFileByIdWithPolicy } from '@/services/filesystem/file-mutation-gateway';

const logger = createModuleLogger('use-photo-source');

/** Από πού διαβάζεται η φωτογραφία. */
export type FocalPointPhoto =
  | { readonly kind: 'file'; readonly fileId: string; readonly custody: CustodyKind }
  | { readonly kind: 'storage'; readonly storagePath: string }
  | { readonly kind: 'guarded-path'; readonly storagePath: string; readonly storagePlacement?: unknown };

export type PhotoSource =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly src: string }
  | { readonly kind: 'failed' };

const LOADING: PhotoSource = { kind: 'loading' };
const FAILED: PhotoSource = { kind: 'failed' };

function keyOf(photo: FocalPointPhoto): string {
  switch (photo.kind) {
    case 'file': return `file:${photo.custody}:${photo.fileId}`;
    case 'storage': return `storage:${photo.storagePath}`;
    case 'guarded-path': return `guarded:${photo.storagePath}`;
  }
}

/** Η διαδρομή του φρουρούμενου proxy — άγνωστη θέση ή κενή διαδρομή ⇒ αποτυχία, ποτέ ατέρμονο «φορτώνει». */
function guardedPathUrl(photo: Extract<FocalPointPhoto, { kind: 'guarded-path' }>): string {
  const url = fileDisplayUrl({ storagePath: photo.storagePath, storagePlacement: photo.storagePlacement, downloadUrl: null });
  if (url === null) throw new Error('guarded-path: no proxy URL for this storage path/placement');
  return url;
}

async function resolvePhoto(photo: FocalPointPhoto): Promise<string> {
  switch (photo.kind) {
    case 'storage': return ownerPropertyMediaUrl(photo.storagePath);
    case 'guarded-path': return guardedPathUrl(photo);
    case 'file': return URL.createObjectURL(await downloadFileByIdWithPolicy(photo.fileId, photo.custody));
  }
}

/** Το `objectURL` κρατά το blob ζωντανό — ανακαλείται όταν αντικατασταθεί ή φύγει το component. */
function useRevokeObjectUrl(url: string | null): void {
  useEffect(() => () => {
    if (url?.startsWith('blob:')) URL.revokeObjectURL(url);
  }, [url]);
}

export function usePhotoSource(open: boolean, photo: FocalPointPhoto): PhotoSource {
  const key = keyOf(photo);
  const loadedKey = useRef<string | null>(null);
  const lazy = useAsyncData<{ readonly key: string; readonly src: string }>({
    fetcher: async () => ({ key, src: await resolvePhoto(photo) }),
    deps: [key],
    enabled: open && loadedKey.current !== key,
    onError: (message) => logger.warn('Η φωτογραφία του επεξεργαστή δεν φορτώθηκε', { message }),
  });
  const ready = lazy.data?.key === key ? lazy.data.src : null;
  if (ready !== null) loadedKey.current = key;
  useRevokeObjectUrl(lazy.data?.src ?? null);

  if (ready !== null) return { kind: 'ready', src: ready };
  return lazy.error === null ? LOADING : FAILED;
}
