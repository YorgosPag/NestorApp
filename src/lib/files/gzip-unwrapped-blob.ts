/**
 * @fileoverview **Τα bytes ενός αρχείου χωρίς το περιτύλιγμα gzip** — ο ΕΝΑΣ αποσυμπιεστής του browser για αρχεία που
 * αποθηκεύτηκαν gzip χωρίς `Content-Encoding` (πρωτότυπο DXF · σκηνή `gzip-json`, ADR-922 §3.10).
 * @related lib/dxf-scene/scene-payload-kind (`isGzipHead`, η υπογραφή) · components/shared/files/media/floorplan-scene-bytes
 *   (ο αναγνώστης σκηνής) · lib/terrain/survey-import/dossier-file-survey-input (ο αναγνώστης τοπογραφικού, ADR-866 §2.15 Φ3)
 * @module lib/files/gzip-unwrapped-blob
 *
 * 🔑 Μεταφέρθηκε (όχι αντιγράφηκε) από το `floorplan-scene-bytes` όταν απέκτησε δεύτερο καταναλωτή: ο αναγνώστης
 *   τοπογραφικού δεν πρέπει να σέρνει τον αγωγό σκηνής DXF για μια αποσυμπίεση.
 */

import pako from 'pako';

import { isGzipHead } from '@/lib/dxf-scene/scene-payload-kind';

/**
 * Χωρίς αυτό, ένα συμπιεσμένο DXF κρινόταν `unknown` ⇒ «σφάλμα σκηνής» μέχρι να τελειώσει η επεξεργασία στον server, και
 * ο αναγνώστης τοπογραφικού θα το έβλεπε ως «μη υποστηριζόμενο».
 */
export async function unwrappedBlob(blob: Blob): Promise<Blob> {
  if (!isGzipHead(new Uint8Array(await blob.slice(0, 2).arrayBuffer()))) return blob;
  return new Blob([pako.ungzip(new Uint8Array(await blob.arrayBuffer()))]);
}
