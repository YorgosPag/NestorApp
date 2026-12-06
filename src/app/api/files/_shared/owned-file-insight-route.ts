/**
 * =============================================================================
 * ΜΙΑ ΑΠΑΝΤΗΣΗ ΥΠΟΛΟΓΙΣΜΕΝΗ ΑΠΟ ΤΑ BYTES ΕΝΟΣ ΑΡΧΕΙΟΥ — ΧΩΡΙΣ ΝΑ ΦΥΓΟΥΝ ΤΑ BYTES
 * =============================================================================
 * `GET /api/files/{fileId}/<insight>` — η αλυσίδα **λήψης** (ταυτότητα → κάτοχος → ορατότητα δοχείου → bytes, όλα στο
 * `loadOwnedFileBytes`) και μετά **μία** καθαρή συνάρτηση πάνω στα bytes. Η απάντηση είναι το αποτέλεσμα, ποτέ τα bytes.
 *
 * @module api/files/_shared/owned-file-insight-route
 *
 * 🔑 **Εξήχθη τη μέρα που ήρθε ο ΔΕΥΤΕΡΟΣ** (ADR-897 Φ5, `capture-facts`, μετά το `focal-point` του ADR-880): ίδιος
 *   σκελετός, ίδια σειρά φρουρών, ίδια 404/503 — διαφέρει **μόνο** το «τι υπολογίζω» και το σχήμα της απάντησης.
 * 🔴 **ΜΟΝΟ Ο ΧΕΙΡΙΣΤΗΣ, ΠΟΤΕ ΟΙ ΦΡΟΥΡΟΙ**: κάθε `route.ts` γράφει **ρητά** `withHeavyRateLimit(withFileCustodyAuth(…))`.
 *   Οι πύλες (CHECK 3.78 · 3.92 · …) διαβάζουν το `route.ts` **στατικά** — ένα εργοστάσιο που έκρυβε τους φρουρούς θα
 *   έκανε τη διαδρομή να φαίνεται «αδήλωτη» ενώ προστατεύεται, δηλαδή θα τύφλωνε την πύλη.
 * 🔒 **Κάθε άρνηση είναι το ίδιο 404** (όχι μαντείο ύπαρξης) — ίδιο συμβόλαιο με τη `download`.
 */

import { NextRequest, NextResponse } from 'next/server';

import { getErrorMessage } from '@/lib/error-utils';

import { authorityUnavailableResponse, fileNotFoundResponse, type FileSegment } from './container-route-responses';
import { recordHasDeliverableBytes } from './deliverable-record';
import type { FileCustodyCaller } from './file-custody-route';
import {
  deliverRecordBytes,
  loadOwnedFileBytes,
  loadOwnedFileRecord,
  type FileBytesRecord,
  type OwnedFileBytes,
  type OwnedFileBytesQuery,
} from './owned-file-bytes';

/** Ίδια ικανότητα με τη `download`: για να υπολογίσεις κάτι από τα bytes, **βλέπεις** τα bytes. */
export const OWNED_FILE_VIEW_ACTION = 'dxf:files:view';

export interface OwnedFileInsight<T> {
  /** Το όνομα της πράξης στο ίχνος της αλυσίδας (π.χ. `'focal-point'`). */
  readonly action: string;
  /** Η συνάρτηση πάνω στα bytes — αν πετάξει, 500. */
  readonly compute: (bytes: Buffer) => Promise<T>;
  /** Πώς τυλίγεται το αποτέλεσμα στο σώμα της απάντησης — το συμβόλαιο του κάθε καταναλωτή. */
  readonly toBody: (result: T) => Record<string, unknown>;
  /**
   * Προαιρετικό: η απάντηση **ήδη γραμμένη στο έγγραφο** (ADR-880 §6 #4 — `FileRecord.imageFocalPoint`). Καλείται
   * **μετά** τους φρουρούς και τον έλεγχο «παραδοτέο;»· `undefined` ⇒ «δεν ξέρει» ⇒ κατεβαίνουν τα bytes και τρέχει το
   * `compute`, όπως πριν. Χωρίς αυτό η διαδρομή μένει ακριβώς η παλιά (`loadOwnedFileBytes`).
   */
  readonly fromRecord?: (record: FileBytesRecord) => T | undefined;
}

/** Ό,τι χρειάζεται ο χειριστής: άρνηση/βλάβη · απάντηση από το έγγραφο · ή bytes για το `compute`. */
type InsightInput<T> =
  | Exclude<OwnedFileBytes, { readonly outcome: 'bytes' }>
  | { readonly outcome: 'known'; readonly value: T }
  | { readonly outcome: 'bytes'; readonly buffer: Buffer };

/**
 * Φρουροί **πρώτα** (`loadOwnedFileRecord`), μετά «παραδοτέο;», μετά το έγγραφο, και **μόνο** αν εκείνο δεν ξέρει, τα bytes.
 * ⚠️ Η ΙΔΙΑ σειρά με το `loadOwnedFileBytes` — η μόνη διαφορά είναι ότι η λήψη μπορεί να μη χρειαστεί.
 */
async function loadInsightInput<T>(
  query: OwnedFileBytesQuery,
  fromRecord: OwnedFileInsight<T>['fromRecord'],
): Promise<InsightInput<T>> {
  if (fromRecord === undefined) return loadOwnedFileBytes(query);
  const owned = await loadOwnedFileRecord(query);
  if (owned.outcome !== 'record') return owned;
  if (!recordHasDeliverableBytes(owned.data)) return { outcome: 'refused' };
  const known = fromRecord(owned.data);
  if (known !== undefined) return { outcome: 'known', value: known };
  return deliverRecordBytes(owned.data, query.fileId);
}

/** Ο χειριστής `GET` — ο καλών τον τυλίγει **ρητά** με όριο ρυθμού και αλυσίδα κατοχής. */
export function ownedFileInsightHandler<T>(insight: OwnedFileInsight<T>) {
  return async function handleGet(
    _request: NextRequest,
    caller: FileCustodyCaller,
    segment?: FileSegment,
  ): Promise<NextResponse> {
    const fileId = segment ? (await segment.params).fileId : undefined;
    if (!fileId) return NextResponse.json({ error: 'Missing fileId' }, { status: 400 });

    try {
      const query = { fileId, caller, action: insight.action, capability: OWNED_FILE_VIEW_ACTION };
      const result = await loadInsightInput(query, insight.fromRecord);
      if (result.outcome === 'unavailable') return authorityUnavailableResponse();
      if (result.outcome === 'refused') return fileNotFoundResponse();
      const value = result.outcome === 'known' ? result.value : await insight.compute(result.buffer);
      const body = insight.toBody(value);
      return NextResponse.json(body, { status: 200, headers: { 'Cache-Control': 'private, max-age=3600' } });
    } catch (error) {
      return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
    }
  };
}
